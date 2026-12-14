import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const ROOT = path.resolve(import.meta.dirname, '..');
const SRC_HTML = path.join(ROOT, 'source', 'ShahBabu_Court_Register.html');
const DATA_DIR = path.join(ROOT, 'data');
const PDF_DIR = path.join(ROOT, 'pdfs');

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(PDF_DIR, { recursive: true });

const html = fs.readFileSync(SRC_HTML, 'utf8');

function extractTag(id) {
  const marker = `id="${id}"`;
  const idx = html.indexOf(marker);
  if (idx < 0) return '';
  const start = html.indexOf('>', idx) + 1;
  const end = html.indexOf('</script>', start);
  return html.slice(start, end).trim();
}

// 1. Extract base gzipped JSON
const baseB64 = extractTag('sbcr-base');
const baseData = JSON.parse(zlib.gunzipSync(Buffer.from(baseB64, 'base64')).toString('utf8'));

// 2. Extract extra JSON
let extra = {};
try {
  const extraRaw = extractTag('sbcr-extra');
  if (extraRaw) extra = JSON.parse(extraRaw);
} catch {}

// 3. Extract embedded PDFs
const pdfsRaw = extractTag('sbcr-pdfs');
const pdfs = pdfsRaw ? JSON.parse(pdfsRaw) : {};
const pdfMap = {};
let pdfCount = 0;

for (const [oid, entry] of Object.entries(pdfs)) {
  const safeName = (entry.n || `${oid}.pdf`).replace(/[<>:"/\\|?*]/g, '_');
  const outName = `${oid}__${safeName}`;
  fs.writeFileSync(path.join(PDF_DIR, outName), Buffer.from(entry.d, 'base64'));
  pdfMap[oid] = { file: outName, name: entry.n || safeName, driveId: '', viewUrl: '', downloadUrl: '' };
  pdfCount++;
}

// Save register.json (without giant base64 PDFs)
const register = {
  meta: {
    bench: 'Nagpur Bench',
    courtUrl: 'https://bombayhighcourt.gov.in/bhc/',
    lastCourtSync: '',
    lastCauselistDate: '',
    upcomingListed: [],
    note: 'Offline register imported'
  },
  branches: baseData.branches || [],
  cases: baseData.cases || [],
  orders: baseData.orders || [],
  links: baseData.links || [],
  texts: baseData.texts || [],
  extra
};

fs.writeFileSync(path.join(DATA_DIR, 'register.json'), JSON.stringify(register));
fs.writeFileSync(path.join(DATA_DIR, 'pdf-map.json'), JSON.stringify(pdfMap, null, 2));

console.log(`Extracted ${register.cases.length} cases, ${register.orders.length} orders, ${pdfCount} PDFs.`);
