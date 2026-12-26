// Makes the light WebP versions of a photo. The original is only ever read.
const path = require('path');
const fs = require('fs/promises');
const sharp = require('sharp');

// js/photos.js relies on the same names and sizes to build its srcset.
const VERSIONS = {
  small: { resize: { height: 320 }, quality: 72 },
  medium: { resize: { height: 640 }, quality: 72 },
  large: { resize: { width: 2048, height: 2048, fit: 'inside' }, quality: 78 },
};

function versionPath(dir, id, version) {
  return path.join(dir, `${id}-${version}.webp`);
}

// Size of the photo once the EXIF rotation is applied.
async function readSize(source) {
  const { width, height, orientation } = await sharp(source).metadata();
  return orientation >= 5 ? { width: height, height: width } : { width, height };
}

// sharp converts to sRGB and drops all the metadata (GPS included) by default.
async function makeVersions(source, id, dir) {
  await fs.mkdir(dir, { recursive: true });
  for (const [version, { resize, quality }] of Object.entries(VERSIONS)) {
    const target = versionPath(dir, id, version);
    const temp = `${target}.tmp`;
    await sharp(source)
      .rotate()
      .resize({ ...resize, withoutEnlargement: true })
      .webp({ quality, effort: 6 })
      .toFile(temp);
    await fs.rename(temp, target);
  }
}

module.exports = { VERSIONS, versionPath, readSize, makeVersions };
