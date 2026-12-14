import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const DATA_DIR = path.join(ROOT, 'data');
const buf = fs.readFileSync(path.join(DATA_DIR, 'drive-existing.json'));
const text = (buf[0] === 0xff && buf[1] === 0xfe)
  ? buf.slice(2).toString('utf16le')
  : buf.toString('utf8').replace(/^\uFEFF/, '');

const ex = JSON.parse(text);
const files = Array.isArray(ex) ? ex : (ex.files || []);
const mapPath = path.join(DATA_DIR, 'pdf-map.json');
const map = JSON.parse(fs.readFileSync(mapPath, 'utf8'));

const byName = {};
for (const f of files) {
  byName[f.name] = f.id;
}

let matched = 0;
for (const [, v] of Object.entries(map)) {
  const id = byName[v.file] || byName[v.name];
  if (id && !v.driveId) {
    v.driveId = id;
    v.viewUrl = `https://drive.google.com/file/d/${id}/view`;
    v.downloadUrl = `https://drive.google.com/uc?export=download&id=${id}`;
    matched++;
  }
}

fs.writeFileSync(mapPath, JSON.stringify(map, null, 2));
const rem = Object.values(map).filter(v => !v.driveId && v.file).length;
console.log(`Existing in Drive: ${files.length}, Matched: ${matched}, Remaining to upload: ${rem}`);
