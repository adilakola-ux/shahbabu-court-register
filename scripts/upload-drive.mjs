import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const ROOT = path.resolve(import.meta.dirname, '..');
const DATA_DIR = path.join(ROOT, 'data');
const PDF_DIR = path.join(ROOT, 'pdfs');
const MAP_PATH = path.join(DATA_DIR, 'pdf-map.json');
const FOLDER_META = path.join(DATA_DIR, 'drive-folder.json');

const { folderId } = JSON.parse(fs.readFileSync(FOLDER_META, 'utf8'));
const pdfMap = JSON.parse(fs.readFileSync(MAP_PATH, 'utf8'));
const entries = Object.entries(pdfMap).filter(([, v]) => !v.driveId && v.file);

console.log(`Using Google Drive folder ID: ${folderId}`);
console.log(`Pending PDFs to upload: ${entries.length}`);

const sleep = ms => new Promise(r => setTimeout(r, ms));
let done = 0;
let failed = 0;

async function uploadOne([oid, info]) {
  const filePath = path.join(PDF_DIR, info.file);
  if (!fs.existsSync(filePath)) return;

  for (let attempt = 1; attempt <= 5; attempt++) {
    try {
      const { stdout } = await execFileAsync('gdrive', ['mutate', 'upload', filePath, '--parent', folderId, '--json'], {
        encoding: 'utf8',
        maxBuffer: 10 * 1024 * 1024
      });
      let id = '';
      try {
        const obj = JSON.parse(stdout);
        id = obj.id || obj.Id || '';
      } catch {
        const m = stdout.match(/ID:\s*([A-Za-z0-9_-]+)/i) || stdout.match(/"id"\s*:\s*"([^"]+)"/i);
        id = m ? m[1] : '';
      }
      if (!id) throw new Error('Could not parse file ID from: ' + stdout.slice(0, 200));
      info.driveId = id;
      info.viewUrl = `https://drive.google.com/file/d/${id}/view`;
      info.downloadUrl = `https://drive.google.com/uc?export=download&id=${id}`;
      done++;
      if (done % 20 === 0) {
        fs.writeFileSync(MAP_PATH, JSON.stringify(pdfMap, null, 2));
        console.log(`Uploaded ${done}/${entries.length}...`);
      }
      await sleep(350);
      return;
    } catch (e) {
      const msg = (e.stderr || e.message || '');
      if (/403|429|Quota exceeded|Rate Limit/i.test(msg) && attempt < 5) {
        const wait = attempt * 15000;
        console.log(`Rate limit hit on ${oid}, waiting ${wait / 1000}s (attempt ${attempt})...`);
        await sleep(wait);
        continue;
      }
      failed++;
      console.error(`Failed ${oid} (${info.file}):`, msg.slice(0, 250));
      return;
    }
  }
}

(async () => {
  for (const item of entries) {
    await uploadOne(item);
  }
  fs.writeFileSync(MAP_PATH, JSON.stringify(pdfMap, null, 2));
  console.log(`Upload complete! Uploaded ${done}, Failed ${failed}.`);
})();
