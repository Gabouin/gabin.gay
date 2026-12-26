// Sends the originals to Cloudflare R2. The keys come from .env and stay here.
const path = require('path');
const fs = require('fs/promises');
const os = require('os');
const { AwsClient } = require('aws4fetch');
const { exiftool } = require('exiftool-vendored');

const NEEDED = ['R2_ACCOUNT_ID', 'R2_BUCKET', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_PUBLIC_URL'];
const TYPES = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.tif': 'image/tiff', '.tiff': 'image/tiff' };

function missingSettings() {
  return NEEDED.filter(name => !(process.env[name] || '').trim());
}

function request(method, key, options = {}) {
  const missing = missingSettings();
  if (missing.length) throw new Error(`R2 is not set up, .env needs: ${missing.join(', ')}`);
  const endpoint = process.env.R2_ENDPOINT || `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`;
  const client = new AwsClient({
    accessKeyId: process.env.R2_ACCESS_KEY_ID,
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
    service: 's3',
    region: 'auto',
    retries: 2,
  });
  return client.fetch(`${endpoint}/${process.env.R2_BUCKET}/${encodeURIComponent(key)}`, { method, ...options });
}

async function expectOk(response, action) {
  if (response.ok) return;
  const code = (await response.text()).match(/<Code>([^<]+)/);
  throw new Error(`R2 refused to ${action} (${response.status}${code ? `, ${code[1]}` : ''})`);
}

// Copies a photo without its position. Only the metadata is rewritten, the image
// itself is not compressed again, and the source file is never touched.
async function copyWithoutGps(source, target) {
  await fs.copyFile(source, target);
  await exiftool.write(target, {}, { writeArgs: ['-gps*=', '-gps:all=', '-xmp:geotag=', '-overwrite_original'] });
  const tags = await exiftool.readRaw(target, { readArgs: ['-G1', '-a'] });
  const left = Object.keys(tags).filter(tag => /gps|geotag/i.test(tag));
  if (left.length) throw new Error(`the GPS position could not be removed (${left.join(', ')}), nothing was sent`);
}

async function sendOriginal(source, id) {
  const extension = path.extname(source).toLowerCase();
  const key = `${id}${extension === '.jpeg' ? '.jpg' : extension}`;
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'photo-'));
  try {
    const copy = path.join(folder, key);
    await copyWithoutGps(source, copy);
    const body = await fs.readFile(copy);
    await expectOk(await request('PUT', key, {
      body,
      headers: {
        'Content-Type': TYPES[extension] || 'application/octet-stream',
        'Content-Disposition': `attachment; filename="${key}"`,
      },
    }), 'store the photo');

    const check = await request('HEAD', key);
    if (!check.ok || Number(check.headers.get('content-length')) !== body.length) {
      throw new Error('the photo on R2 is not complete, try again');
    }
    return key;
  } finally {
    await fs.rm(folder, { recursive: true, force: true });
  }
}

async function deleteOriginal(key) {
  await expectOk(await request('DELETE', key), 'delete the photo');
}

module.exports = { missingSettings, copyWithoutGps, sendOriginal, deleteOriginal };
