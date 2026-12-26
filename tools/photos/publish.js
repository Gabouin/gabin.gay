// What changed since the last commit, and the commit + push of the gallery.
const { execFile } = require('child_process');
const { promisify } = require('util');
const crypto = require('crypto');
const { PATHS, parseData, renderData } = require('./library');

const run = promisify(execFile);
const FILES = ['js/photos-data.js', 'images/photos'];

async function git(...args) {
  try {
    const { stdout } = await run('git', args, {
      cwd: PATHS.root,
      maxBuffer: 64 * 1024 * 1024,
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
    });
    return stdout.trim();
  } catch (error) {
    throw new Error((error.stderr || error.message).trim());
  }
}

const quiet = (...args) => git(...args).catch(() => '');
const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const label = photo => photo.title || photo.id;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function describe(before, after) {
  const old = new Map(before.photos.map(p => [p.id, p]));
  const now = new Map(after.photos.map(p => [p.id, p]));
  const added = after.photos.filter(p => !old.has(p.id));
  const removed = before.photos.filter(p => !now.has(p.id));
  const lines = [];

  added.forEach(p => lines.push(`New photo: ${label(p)}`));
  removed.forEach(p => lines.push(`Removed photo: ${label(p)}`));
  let edited = 0;
  for (const photo of after.photos) {
    const previous = old.get(photo.id);
    if (!previous) continue;
    const fields = [...new Set([...Object.keys(previous), ...Object.keys(photo)])]
      .filter(key => previous[key] !== photo[key]);
    if (!fields.length) continue;
    edited++;
    lines.push(`Edited photo: ${label(photo)} (${fields.join(', ')})`);
  }

  const oldFolders = new Map(before.photoFolders.map(f => [f.id, f]));
  const newFolders = after.photoFolders.map(f => f.id);
  for (const folder of after.photoFolders) {
    const previous = oldFolders.get(folder.id);
    if (!previous) { lines.push(`New folder: ${folder.name}`); continue; }
    if (previous.name !== folder.name) lines.push(`Renamed folder: ${previous.name} is now ${folder.name}`);
    if (!same(previous.covers, folder.covers)) lines.push(`New covers: ${folder.name}`);
    const inBoth = (list, other) => list.filter(p => p.folder === folder.id && other.get(p.id)?.folder === folder.id).map(p => p.id);
    if (!same(inBoth(before.photos, now), inBoth(after.photos, old))) lines.push(`New photo order: ${folder.name}`);
  }
  before.photoFolders.filter(f => !newFolders.includes(f.id)).forEach(f => lines.push(`Removed folder: ${f.name}`));
  const kept = before.photoFolders.map(f => f.id).filter(id => newFolders.includes(id));
  if (!same(kept, newFolders.filter(id => oldFolders.has(id)))) lines.push('New folder order');
  if (before.photoOriginals !== after.photoOriginals) lines.push(`Address of the originals: ${after.photoOriginals || 'none'}`);

  let message = 'update the photo album';
  if (added.length && !removed.length) message = added.length === 1 ? 'add a photo in the album' : `add ${count(added.length, 'photo')} in the album`;
  else if (removed.length && !added.length && !edited) message = `remove ${count(removed.length, 'photo')} from the album`;
  return { lines, message };
}

async function getChanges(library) {
  const branch = await quiet('symbolic-ref', '--short', 'HEAD');
  const status = await git('status', '--porcelain', '--untracked-files=all', '--', ...FILES);
  const committed = await quiet('show', `HEAD:${FILES[0]}`);
  const before = committed ? parseData(committed) : { photoOriginals: '', photoFolders: [], photos: [] };
  const data = renderData(library);
  const { lines, message } = describe(before, parseData(data));
  if (status && !lines.length) lines.push('Photo files changed');

  const upstream = branch && await quiet('rev-parse', '--verify', '-q', `refs/remotes/origin/${branch}`);
  const waiting = await quiet('log', '--format=%h %s', upstream ? `origin/${branch}..HEAD` : 'origin/HEAD..HEAD');
  return {
    branch,
    lines: status ? lines : [],
    files: status ? status.split('\n').length : 0,
    message,
    waiting: waiting ? waiting.split('\n') : [],
    // What I confirm must be what is sent.
    token: crypto.createHash('sha256').update([branch, status, data, waiting].join('\0')).digest('hex'),
  };
}

async function publish(library, message, token) {
  const changes = await getChanges(library);
  if (changes.token !== token) throw new Error('Something changed since you opened this list, check it again.');
  if (!changes.branch) throw new Error('Git is not on a branch, nothing was done.');
  if (!changes.lines.length && !changes.waiting.length) throw new Error('There is nothing to publish.');
  if (changes.lines.length && !message.trim()) throw new Error('The commit message is empty.');

  await git('fetch', 'origin');
  const remote = `refs/remotes/origin/${changes.branch}`;
  if (await quiet('rev-parse', '--verify', '-q', remote)) {
    const behind = Number(await git('rev-list', '--count', `HEAD..${remote}`));
    if (behind) throw new Error(`The branch ${changes.branch} is ${count(behind, 'commit')} behind GitHub. Pull first, nothing was done.`);
  }

  if (changes.lines.length) {
    await git('add', '--', ...FILES);
    // With paths, git commit leaves out anything else I may have staged.
    await git('commit', '-m', message.trim(), '--', ...FILES);
  }
  try {
    await git('push', 'origin', `HEAD:refs/heads/${changes.branch}`);
  } catch (error) {
    throw new Error(`The commit is saved here but the push failed:\n${error.message}`);
  }
  await git('fetch', 'origin').catch(() => {});
  return { commit: await git('log', '-1', '--format=%h %s'), branch: changes.branch };
}

module.exports = { getChanges, publish };
