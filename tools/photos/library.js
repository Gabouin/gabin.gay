// The photo library: everything I know about my photos, drafts included, lives in
// photos-library/library.json (never committed). js/photos-data.js is generated
// from it and only contains what is published.
const path = require('path');
const fs = require('fs/promises');
const crypto = require('crypto');
const vm = require('vm');
const { VERSIONS, versionPath, makeVersions } = require('./images');

const rootDir = path.resolve(__dirname, '..', '..');
const libraryDir = path.join(rootDir, 'photos-library');

const PATHS = {
  root: rootDir,
  library: path.join(libraryDir, 'library.json'),
  originals: path.join(libraryDir, 'originals'),
  web: path.join(libraryDir, 'web'),
  incoming: path.join(libraryDir, 'incoming'),
  trash: path.join(libraryDir, 'trash'),
  published: path.join(rootDir, 'images', 'photos'),
  data: path.join(rootDir, 'js', 'photos-data.js'),
};

const NO_FOLDER = { id: 'somewhere', name: 'Somewhere' };

// library.photos is kept in the order the photos were added.
// photoOrder, folderOrder and covers only exist when I chose them by hand.
async function loadLibrary() {
  try {
    return JSON.parse(await fs.readFile(PATHS.library, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return rebuildLibrary();
    throw error;
  }
}

function parseData(source) {
  return vm.runInNewContext(`${source}\n;({ photoOriginals, photoFolders, photos })`, {}, { timeout: 1000 });
}

// On a new computer photos-library/ isn't there: start again from what is
// published. The drafts and the original files can't be guessed.
async function rebuildLibrary() {
  const source = await fs.readFile(PATHS.data, 'utf8').catch(() => '');
  if (!source) return { version: 1, folders: [], photos: [] };
  const data = JSON.parse(JSON.stringify(parseData(source)));
  return {
    version: 1,
    originalsUrl: data.photoOriginals,
    folderOrder: data.photoFolders.map(f => f.id),
    folders: data.photoFolders.map(f => ({
      ...f, photoOrder: data.photos.filter(p => p.folder === f.id).map(p => p.id),
    })),
    photos: data.photos.map(p => ({ ...p, published: true, fixedId: true })),
  };
}

// Write next to the file then rename, so a crash never leaves half a file.
async function writeSafely(file, content, backup) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  if (backup) {
    await fs.copyFile(file, backup).catch(error => {
      if (error.code !== 'ENOENT') throw error;
    });
  }
  const temp = `${file}.tmp`;
  await fs.writeFile(temp, content);
  await fs.rename(temp, file);
}

function saveLibrary(library) {
  return writeSafely(PATHS.library, JSON.stringify(library, null, 2) + '\n', `${PATHS.library}.bak`);
}

async function sha256(file) {
  return crypto.createHash('sha256').update(await fs.readFile(file)).digest('hex');
}

function slugify(text) {
  return text
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'photo';
}

function uniqueId(text, taken) {
  const base = slugify(text);
  let id = base;
  for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
  return id;
}

// Newest first, photos without a date last. Array.sort is stable, so photos
// with the same date stay in the order they were added.
function newestFirst(a, b) {
  return (b.date || '').localeCompare(a.date || '');
}

// Follow the hand-made order; ids it doesn't know yet go first, like new photos do.
function applyOrder(items, order) {
  if (!order) return items;
  const rank = new Map(order.map((id, i) => [id, i]));
  return [...items].sort((a, b) => (rank.get(a.id) ?? -1) - (rank.get(b.id) ?? -1));
}

// Folders in display order, each with its photos in display order.
function orderedFolders(library, photos) {
  const known = library.folders.some(f => f.id === NO_FOLDER.id)
    ? library.folders
    : [...library.folders, NO_FOLDER];

  const folders = known
    .map(folder => {
      const inside = photos.filter(p => (p.folder || NO_FOLDER.id) === folder.id).sort(newestFirst);
      return { ...folder, photos: applyOrder(inside, folder.photoOrder) };
    })
    .filter(folder => folder.photos.length > 0);

  // Same rule for the folders: the one with the newest photo first.
  const firstAdded = folder => Math.min(...folder.photos.map(p => library.photos.indexOf(p)));
  const newest = folder => [...folder.photos].sort(newestFirst)[0];
  folders.sort((a, b) => newestFirst(newest(a), newest(b)) || firstAdded(a) - firstAdded(b));

  const ordered = applyOrder(folders, library.folderOrder);
  return [
    ...ordered.filter(f => f.id !== NO_FOLDER.id),
    ...ordered.filter(f => f.id === NO_FOLDER.id),
  ];
}

function publishedFolders(library) {
  return orderedFolders(library, library.photos.filter(p => p.published));
}

// The covers I chose, then the first photos of the folder to make a pile of 3.
function pickCovers(folder) {
  const ids = folder.photos.map(p => p.id);
  const chosen = (folder.covers || []).filter(id => ids.includes(id));
  return [...new Set([...chosen, ...ids])].slice(0, 3);
}

function formatEntry(entry) {
  const lines = Object.entries(entry)
    .filter(([, value]) => value !== undefined && value !== '' && value !== null)
    .map(([key, value]) => {
      const text = Array.isArray(value)
        ? `[${value.map(v => JSON.stringify(v)).join(', ')}]`
        : JSON.stringify(value);
      return `    ${key}: ${text},`;
    });
  return `  {\n${lines.join('\n')}\n  },`;
}

// Where the originals can be downloaded, with a / at the end. Empty without R2.
function originalsUrl(library) {
  const url = (process.env.R2_PUBLIC_URL || library.originalsUrl || '').trim();
  return url && url.replace(/\/*$/, '/');
}

function renderData(library) {
  const folders = publishedFolders(library);

  const base = originalsUrl(library);

  const folderEntries = folders.map(folder => ({
    id: folder.id, name: folder.name, covers: pickCovers(folder),
  }));

  const photoEntries = folders.flatMap(folder => folder.photos.map(p => ({
    id: p.id,
    folder: folder.id,
    title: p.title,
    place: p.place,
    date: p.date,
    camera: p.camera,
    film: p.film,
    width: p.width,
    height: p.height,
    original: base ? p.original : undefined,
  })));

  return `// Generated by the photo admin (npm run photos), better not to edit it by hand.
// The order here is the order on the page.
const photoOriginals = ${JSON.stringify(base)};

const photoFolders = [
${folderEntries.map(formatEntry).join('\n')}
];

const photos = [
${photoEntries.map(formatEntry).join('\n')}
];
`;
}

function exists(file) {
  return fs.access(file).then(() => true, () => false);
}

// Makes js/photos-data.js and images/photos/ match the library. Safe to run again
// after a crash. Every light version also stays in photos-library/web/.
async function syncSite(library) {
  await fs.mkdir(PATHS.web, { recursive: true });
  await fs.mkdir(PATHS.published, { recursive: true });
  const wanted = new Set();
  for (const photo of library.photos.filter(p => p.published)) {
    for (const version of Object.keys(VERSIONS)) {
      const kept = versionPath(PATHS.web, photo.id, version);
      const live = versionPath(PATHS.published, photo.id, version);
      wanted.add(path.basename(live));
      if (!await exists(kept) && !await exists(live)) {
        if (!photo.file) throw new Error(`The images of ${photo.id} are missing, get images/photos/ back from Git.`);
        await makeVersions(path.join(PATHS.originals, photo.file), photo.id, PATHS.web);
      }
      if (!await exists(kept)) await copySafely(live, kept);
      if (!await exists(live)) await copySafely(kept, live);
    }
  }
  await writeSafely(PATHS.data, renderData(library), path.join(libraryDir, 'photos-data.js.bak'));

  for (const file of await fs.readdir(PATHS.published)) {
    if (/\.webp(\.tmp)?$/.test(file) && !wanted.has(file)) await fs.unlink(path.join(PATHS.published, file));
  }
}

async function copySafely(from, to) {
  await fs.copyFile(from, `${to}.tmp`);
  await fs.rename(`${to}.tmp`, to);
}

module.exports = {
  PATHS, NO_FOLDER, loadLibrary, saveLibrary, parseData, sha256, exists,
  slugify, uniqueId, orderedFolders, publishedFolders, pickCovers,
  originalsUrl, renderData, syncSite,
};
