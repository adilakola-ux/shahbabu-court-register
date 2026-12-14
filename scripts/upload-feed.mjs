import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = path.resolve(import.meta.dirname, '..');
const FEED_PATH = path.join(ROOT, 'dist', 'shahbabu_register_feed.json');
const { folderId } = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'drive-folder.json'), 'utf8'));
const FEED_NAME = 'shahbabu_register_feed.json';

function sleepSync(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function gdriveRetry(args) {
  for (let attempt = 1; attempt <= 6; attempt++) {
    try {
      return execFileSync('gdrive', args, { encoding: 'utf8', maxBuffer: 10 * 1024 * 1024 });
    } catch (e) {
      const msg = (e.stderr || e.message || '');
      if (/403|429|Quota exceeded|Rate Limit/i.test(msg) && attempt < 6) {
        console.log(`Rate limit hit on feed upload, waiting ${attempt * 15}s...`);
        sleepSync(attempt * 15000);
        continue;
      }
      throw e;
    }
  }
}

const search = gdriveRetry(['readonly', 'search', '--parent-id', folderId, '--name-contains', FEED_NAME, '--json']);
const existing = JSON.parse(search || '[]').find(f => f.name === FEED_NAME);

if (existing) {
  try {
    gdriveRetry(['mutate', 'update', existing.id, FEED_PATH]);
    console.log('Updated existing feed file on Google Drive:', existing.id);
    process.exit(0);
  } catch (e) {
    console.log('In-place update fallback:', e.message);
  }
}

const out = gdriveRetry(['mutate', 'upload', FEED_PATH, '--parent', folderId, '--json']);
console.log('Uploaded feed file to Google Drive:', out.trim());
