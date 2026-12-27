// The photo admin: npm run photos. Only for me, only on this computer.
const http = require('http');
const path = require('path');
const fs = require('fs/promises');
const { createWriteStream, createReadStream } = require('fs');
const { pipeline } = require('stream/promises');
const { spawn } = require('child_process');
const sharp = require('sharp');
const { exiftool } = require('exiftool-vendored');
const L = require('./library');
const { VERSIONS, versionPath, readSize, makeVersions } = require('./images');
const r2 = require('./r2');
const { getChanges, publish } = require('./publish');

try { process.loadEnvFile(path.join(L.PATHS.root, '.env')); } catch { /* no .env, no R2 */ }

const { PATHS, NO_FOLDER } = L;
const FORMATS = { jpeg: '.jpg', png: '.png', tiff: '.tif' };
const TEXT_FIELDS = ['title', 'place', 'camera', 'film'];
const MAX_UPLOAD = 1024 * 1024 * 1024;
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif',
  '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.ttf': 'font/ttf', '.otf': 'font/otf',
};

let library;
let port;

class UserError extends Error {}

// One change at a time, so two requests never write over each other.
let queue = Promise.resolve();
function inTurn(task) {
  const result = queue.then(task);
  queue = result.catch(() => {});
  return result;
}

// Work on a copy: if anything fails the library stays as it was.
async function change(edit) {
  const next = structuredClone(library);
  const result = await edit(next);
  const used = new Set(next.photos.map(p => p.folder));
  next.folders = next.folders.filter(f => used.has(f.id));
  await L.saveLibrary(next);
  library = next;
  await L.syncSite(library);
  return result;
}

function find(lib, id) {
  const photo = lib.photos.find(p => p.id === id);
  if (!photo) throw new UserError('This photo is not in the library any more, reload the page.');
  return photo;
}

function getState() {
  const live = L.publishedFolders(library);
  const all = L.orderedFolders(library, library.photos);
  const rank = folder => {
    const i = live.findIndex(f => f.id === folder.id);
    return i < 0 ? live.length : i;
  };
  all.sort((a, b) => (a.id === NO_FOLDER.id) - (b.id === NO_FOLDER.id) || rank(a) - rank(b));
  return {
    folders: all.map(folder => ({
      id: folder.id,
      name: folder.name,
      handOrdered: Boolean(folder.photoOrder),
      handCovers: Boolean(folder.covers && folder.covers.length),
      covers: L.pickCovers({ ...folder, photos: folder.photos.filter(p => p.published) }),
      photos: folder.photos.map(({ sha256, ...photo }) => ({ ...photo, hasFile: Boolean(photo.file) })),
    })),
    foldersHandOrdered: Boolean(library.folderOrder),
    r2Missing: r2.missingSettings(),
  };
}


/* ---- adding photos ---- */

function cleanFileName(name) {
  const clean = path.basename(String(name).replace(/\\/g, '/')).normalize('NFC')
    .replace(/[\u0000-\u001f\u007f:]/g, '').replace(/^\.+/, '').slice(-120);
  return path.parse(clean).name || 'photo';
}

async function readFileDate(file) {
  const tags = await exiftool.read(file, { readArgs: ['-DateTimeOriginal'] }).catch(() => ({}));
  const date = tags.DateTimeOriginal;
  if (!date || !date.year) return undefined;
  return [date.year, date.month, date.day].map(n => String(n).padStart(2, '0')).join('-');
}

async function addPhoto(req, name) {
  await fs.mkdir(PATHS.incoming, { recursive: true });
  await fs.mkdir(PATHS.originals, { recursive: true });
  const temp = path.join(PATHS.incoming, `${Date.now()}-${Math.random().toString(36).slice(2)}`);
  try {
    let size = 0;
    await pipeline(req, async function* (chunks) {
      for await (const chunk of chunks) {
        size += chunk.length;
        if (size > MAX_UPLOAD) throw new UserError('This file is over 1 GB, that is too much.');
        yield chunk;
      }
    }, createWriteStream(temp));

    const { format } = await sharp(temp).metadata().catch(() => ({}));
    if (!FORMATS[format]) throw new UserError('This format is not supported. Use a JPEG, PNG or TIFF.');

    return await inTurn(async () => {
      const sha256 = await L.sha256(temp);
      const twin = library.photos.find(p => p.sha256 === sha256);
      if (twin) throw new UserError(`Already in the library: ${twin.title || twin.id}`);

      const base = cleanFileName(name);
      const id = L.uniqueId(base, new Set(library.photos.map(p => p.id)));
      let file = base + FORMATS[format];
      for (let n = 2; await L.exists(path.join(PATHS.originals, file)); n++) file = `${base}-${n}${FORMATS[format]}`;

      const photo = {
        id, published: false, file, sha256, exifDate: await readFileDate(temp), ...await readSize(temp),
      };
      await makeVersions(temp, id, PATHS.web).catch(() => {
        throw new UserError('This file looks damaged, it could not be read to the end.');
      });
      await fs.rename(temp, path.join(PATHS.originals, file));
      await change(lib => { lib.photos.push(photo); });
      return { id };
    });
  } finally {
    await fs.rm(temp, { force: true });
  }
}


/* ---- everything else the page can ask ---- */

function checkDate(date) {
  if (!date) return;
  const match = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/.exec(date);
  const [, year, month = '01', day = '01'] = match || [];
  const real = match && new Date(`${year}-${month}-${day}T00:00:00Z`);
  if (!real || Number.isNaN(real.getTime()) || real.toISOString().slice(0, 10) !== `${year}-${month}-${day}`) {
    throw new UserError('Write the date like 2026, 2026-01 or 2026-01-19.');
  }
}

function folderNamed(lib, name) {
  const wanted = name.toLowerCase();
  if (wanted === NO_FOLDER.name.toLowerCase()) return undefined;
  let folder = lib.folders.find(f => f.name.toLowerCase() === wanted);
  if (!folder) {
    folder = { id: L.uniqueId(name, new Set([...lib.folders.map(f => f.id), NO_FOLDER.id])), name };
    lib.folders.push(folder);
  }
  return folder.id;
}

// The id is in the address of the photo. It follows the title until the photo is
// published for the first time, then it never changes.
async function fixId(lib, photo) {
  if (photo.fixedId) return;
  const others = new Set(lib.photos.filter(p => p !== photo).map(p => p.id));
  const id = L.uniqueId(photo.title || photo.id, others);
  if (id !== photo.id) {
    for (const version of Object.keys(VERSIONS)) {
      await fs.copyFile(versionPath(PATHS.web, photo.id, version), versionPath(PATHS.web, id, version));
    }
    for (const folder of lib.folders) {
      for (const list of [folder.covers, folder.photoOrder]) {
        if (list && list.includes(photo.id)) list[list.indexOf(photo.id)] = id;
      }
    }
    photo.id = id;
  }
  photo.fixedId = true;
}

const actions = {
  edit: ({ ids, fields }) => change(lib => {
    const text = name => String(fields[name]).trim().replace(/\s+/g, ' ').slice(0, 300) || undefined;
    if ('date' in fields) checkDate(text('date'));
    for (const id of ids) {
      const photo = find(lib, id);
      for (const name of [...TEXT_FIELDS, 'date']) if (name in fields) photo[name] = text(name);
      if ('folder' in fields) photo.folder = text('folder') && folderNamed(lib, text('folder'));
      else if (photo.place && 'place' in fields && !photo.folder) photo.folder = folderNamed(lib, photo.place.split(',')[0].trim() || photo.place);
    }
  }),

  status: async ({ ids, published }) => {
    const renamed = [];
    await change(async lib => {
      for (const id of ids) {
        const photo = find(lib, id);
        if (published) await fixId(lib, photo);
        photo.published = Boolean(published);
        renamed.push(photo.id);
      }
    });
    return { ids: renamed };
  },

  folder: ({ id, name, covers }) => change(lib => {
    let folder = lib.folders.find(f => f.id === id);
    if (!folder && id === NO_FOLDER.id) throw new UserError('Photos without a folder always go in Somewhere.');
    if (!folder) throw new UserError('This folder does not exist any more, reload the page.');
    if (name !== undefined) {
      const clean = String(name).trim().replace(/\s+/g, ' ').slice(0, 100);
      if (!clean) throw new UserError('A folder needs a name.');
      if (lib.folders.some(f => f !== folder && f.name.toLowerCase() === clean.toLowerCase()) || clean.toLowerCase() === 'somewhere') {
        throw new UserError(`There is already a folder called ${clean}.`);
      }
      folder.name = clean;
    }
    if (covers !== undefined) {
      if (covers) folder.covers = covers.slice(0, 3).map(c => find(lib, c).id);
      else delete folder.covers;
    }
  }),

  // An empty order goes back to the newest first.
  order: ({ folder: id, ids }) => change(lib => {
    if (id === undefined) {
      if (ids) lib.folderOrder = ids.map(String);
      else delete lib.folderOrder;
      return;
    }
    const folder = lib.folders.find(f => f.id === id);
    if (!folder) throw new UserError('Put these photos in a folder to change their order.');
    if (ids) folder.photoOrder = ids.map(p => find(lib, p).id);
    else delete folder.photoOrder;
  }),

  delete: async ({ ids }) => {
    const keys = [];
    for (const id of ids) {
      const photo = find(library, id);
      const box = path.join(PATHS.trash, `${new Date().toISOString().replace(/[:.]/g, '-')}-${id}`);
      await fs.mkdir(box, { recursive: true });
      await fs.writeFile(path.join(box, 'photo.json'), JSON.stringify(photo, null, 2));
      await change(lib => { lib.photos = lib.photos.filter(p => p.id !== id); });
      if (photo.file) {
        await fs.rename(path.join(PATHS.originals, photo.file), path.join(box, photo.file)).catch(error => {
          if (error.code !== 'ENOENT') throw error;
        });
      }
      for (const version of Object.keys(VERSIONS)) await fs.rm(versionPath(PATHS.web, id, version), { force: true });
      if (photo.original) keys.push(photo.original);
    }
    return { keys };
  },

  send: async ({ id }) => {
    const photo = find(library, id);
    if (!photo.published) throw new UserError('Publish the photo first, drafts stay on this computer.');
    if (!photo.file) throw new UserError('The original file is not on this computer.');
    const key = await r2.sendOriginal(path.join(PATHS.originals, photo.file), photo.id);
    await change(lib => {
      lib.originalsUrl = process.env.R2_PUBLIC_URL;
      find(lib, id).original = key;
    });
  },

  unsend: async ({ key }) => {
    if (typeof key !== 'string' || !/^[a-z0-9-]+\.[a-z]+$/.test(key)) throw new UserError('Unknown file.');
    await r2.deleteOriginal(key);
    await change(lib => { lib.photos.forEach(p => { if (p.original === key) delete p.original; }); });
  },

  changes: () => getChanges(library),
  publish: ({ message, token }) => publish(library, String(message || ''), token),
};


/* ---- http ---- */

function sendJson(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body ?? {}));
}

async function sendFile(res, file) {
  const stat = await fs.stat(file).catch(() => null);
  if (!stat || !stat.isFile()) { res.writeHead(404); res.end('Not found'); return; }
  res.writeHead(200, {
    'Content-Type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream',
    'Content-Length': stat.size,
    'Cache-Control': 'no-cache',
  });
  await pipeline(createReadStream(file), res).catch(() => {});
}

// Files of one folder only, never anything above it.
function inside(folder, name) {
  const file = path.resolve(folder, `./${name}`);
  return file.startsWith(folder + path.sep) ? file : null;
}

// Another website open in my browser must not be able to talk to the admin.
function isAllowed(req) {
  const hosts = [`127.0.0.1:${port}`, `localhost:${port}`];
  if (!hosts.includes(req.headers.host)) return false;
  const { origin } = req.headers;
  if (origin && !hosts.some(host => origin === `http://${host}`)) return false;
  if (req.method === 'POST' && !origin) return false;
  const site = req.headers['sec-fetch-site'];
  return !site || site === 'same-origin' || site === 'none';
}

async function readJson(req) {
  let text = '';
  for await (const chunk of req) {
    text += chunk;
    if (text.length > 1e6) throw new UserError('Request too long.');
  }
  return JSON.parse(text || '{}');
}

const PUBLIC = /^(index\.html|favicon\.ico|apple-touch-icon\.png|(projects|photos|role|blog|contact|pages|css|js|fonts|images)\/.+)$/;

async function handle(req, res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  if (!isAllowed(req)) { res.writeHead(403); res.end('Forbidden'); return; }

  const url = new URL(req.url, `http://127.0.0.1:${port}`);
  const address = decodeURIComponent(url.pathname);

  if (req.method === 'POST') {
    if (address === '/api/upload') return sendJson(res, 200, await addPhoto(req, url.searchParams.get('name') || ''));
    const name = address.replace(/^\/api\//, '');
    if (!Object.hasOwn(actions, name)) return sendJson(res, 404, { error: 'Unknown action' });
    const body = await readJson(req);
    if ('ids' in body && body.ids !== null && !Array.isArray(body.ids)) throw new UserError('Unknown photos.');
    return sendJson(res, 200, await inTurn(() => actions[name](body)));
  }
  if (req.method !== 'GET') { res.writeHead(405); res.end(); return; }

  if (address === '/') return sendFile(res, path.join(__dirname, 'admin.html'));
  if (address === '/admin.css' || address === '/admin.js') return sendFile(res, path.join(__dirname, address));
  if (address === '/api/state') return sendJson(res, 200, getState());

  let file = null;
  if (address.startsWith('/web/')) file = inside(PATHS.web, address.slice(5));
  if (address.startsWith('/preview/')) {
    let wanted = path.posix.normalize(address.slice(9));
    if (wanted === './' || wanted === '.') wanted = 'index.html';
    else if (wanted.endsWith('/')) wanted += 'index.html';
    if (PUBLIC.test(wanted)) file = inside(PATHS.root, wanted);
  }
  if (!file) { res.writeHead(404); res.end('Not found'); return; }
  return sendFile(res, file);
}

function openBrowser(url) {
  if (process.env.NO_OPEN) return;
  const [command, args] = process.platform === 'darwin' ? ['open', [url]]
    : process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]]
    : ['xdg-open', [url]];
  spawn(command, args, { stdio: 'ignore', detached: true }).on('error', () => {}).unref();
}

async function start() {
  library = await L.loadLibrary();
  await fs.rm(PATHS.incoming, { recursive: true, force: true }); // imports that were cut
  if (!await L.exists(PATHS.library)) await L.saveLibrary(library);
  await L.syncSite(library);

  const server = http.createServer((req, res) => {
    handle(req, res).catch(error => {
      if (!(error instanceof UserError)) console.error(error.message);
      if (res.headersSent) return res.destroy();
      sendJson(res, error instanceof UserError ? 400 : 500, { error: error.message });
    });
  });
  server.on('error', error => {
    console.error(error.code === 'EADDRINUSE'
      ? `Port ${port} is taken, the admin is probably already open: http://127.0.0.1:${port}`
      : error.message);
    process.exit(1);
  });
  port = Number(process.env.PORT) || 4321;
  server.listen(port, '127.0.0.1', () => {
    const url = `http://127.0.0.1:${port}/`;
    console.log(`Photo admin: ${url}\nCtrl+C to stop.`);
    openBrowser(url);
  });
  const stop = () => inTurn(() => exiftool.end()).finally(() => process.exit(0));
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}

start().catch(error => {
  console.error(error.message);
  process.exit(1);
});
