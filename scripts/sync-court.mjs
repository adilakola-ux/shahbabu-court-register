import fs from 'node:fs';
import path from 'node:path';
import https from 'node:https';
import crypto from 'node:crypto';

const ROOT = path.resolve(import.meta.dirname, '..');
const DATA_DIR = path.join(ROOT, 'data');
const PDF_DIR = path.join(ROOT, 'pdfs');
const DOCS_ORDERS_DIR = path.join(ROOT, 'docs', 'orders');
const REG_PATH = path.join(DATA_DIR, 'register.json');
const MAP_PATH = path.join(DATA_DIR, 'pdf-map.json');
const CFG_PATH = path.join(DATA_DIR, 'feed-config.json');

fs.mkdirSync(DOCS_ORDERS_DIR, { recursive: true });

const agent = new https.Agent({ secureOptions: crypto.constants.SSL_OP_LEGACY_SERVER_CONNECT });

function httpReq(url, method = 'GET', headers = {}, body = null, binary = false, redirects = 5) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const opts = {
      hostname: u.hostname,
      path: u.pathname + u.search,
      method,
      agent,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) ShahBabuRegisterSync/1.0',
        ...headers
      }
    };
    if (body) opts.headers['Content-Length'] = Buffer.byteLength(body);
    const req = https.request(opts, res => {
      if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location && redirects > 0) {
        res.resume();
        const nextUrl = new URL(res.headers.location, url).toString();
        return resolve(httpReq(nextUrl, 'GET', headers, null, binary, redirects - 1));
      }
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => {
        const buf = Buffer.concat(chunks);
        resolve({
          status: res.statusCode,
          headers: res.headers,
          body: binary ? buf : buf.toString('utf8')
        });
      });
    });
    req.on('error', reject);
    req.setTimeout(25000, () => req.destroy(new Error('Request timeout')));
    if (body) req.write(body);
    req.end();
  });
}

function decodeHtml(s) {
  return String(s || '')
    .replace(/&#0*39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripTags(s) {
  return decodeHtml(String(s || '').replace(/<[^>]+>/g, ' '));
}

function cleanVal(v) {
  const s = stripTags(v);
  return (!s || s === '—' || s === '--' || s === '-' || s === 'N/A') ? '' : s;
}

function istDateStr(offsetDays = 0, sep = '/') {
  const now = new Date(Date.now() + 5.5 * 3600 * 1000 + offsetDays * 86400 * 1000);
  const dd = String(now.getUTCDate()).padStart(2, '0');
  const mm = String(now.getUTCMonth() + 1).padStart(2, '0');
  const yyyy = now.getUTCFullYear();
  return `${dd}${sep}${mm}${sep}${yyyy}`;
}

function parseCaseHtml(html) {
  const out = { st: '', next: '', last: '', disp: '', stage: '', coram: '', orders: [], lst: [] };

  // Extract label/value pairs from case details cards/tables
  const grabField = (labels) => {
    for (const lbl of labels) {
      const re = new RegExp(`>${lbl}<\\/(?:th|td|label|span|div|strong|b)>\\s*(?:<[^>]+>\\s*)*([^<]{1,200})`, 'i');
      const m = html.match(re);
      if (m) {
        const v = cleanVal(m[1]);
        if (v) return v;
      }
      // Also try table row pattern: <td>Label</td><td>Value</td>
      const re2 = new RegExp(`<(?:th|td)[^>]*>\\s*${lbl}\\s*<\\/(?:th|td)>\\s*<td[^>]*>([\\s\\S]*?)<\\/td>`, 'i');
      const m2 = html.match(re2);
      if (m2) {
        const v = cleanVal(m2[1]);
        if (v) return v;
      }
    }
    return '';
  };

  out.st = grabField(['Status', 'Case Status']);
  out.next = grabField(['Next Listing Date', 'Next Date']);
  out.last = grabField(['Last Date', 'Last Listing Date']);
  out.disp = grabField(['Disposal Date', 'Disposed Date', 'Decision Date']);
  out.stage = grabField(['Stage']);
  out.coram = grabField(['Last Coram', 'Coram']);

  // Parse Orders/Judgments table
  const ordSec = html.match(/id="cnr_CaseNoOrders"[\s\S]*?<\/table>/i);
  if (ordSec) {
    const tbody = ordSec[0].match(/<tbody[^>]*>([\s\S]*?)<\/tbody>/i);
    if (tbody) {
      const rows = tbody[1].match(/<tr[^>]*>[\s\S]*?<\/tr>/gi) || [];
      for (const row of rows) {
        if (/No orders found/i.test(row)) continue;
        const cells = [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map(m => m[1]);
        if (cells.length >= 4) {
          const sr = parseInt(stripTags(cells[0]), 10) || 0;
          const coram = stripTags(cells[1]);
          const date = stripTags(cells[2]);
          const docLabel = stripTags(cells[3]);
          const hrefM = (cells[4] || '').match(/href=["']([^"']+)["']/i);
          const pdfUrl = hrefM ? decodeHtml(hrefM[1]) : '';
          if (date) out.orders.push({ sr, coram, date, docLabel, pdfUrl });
        }
      }
    }
  }

  // Parse Listing Details table
  const lstSec = html.match(/id="cnr_CaseNoListing"[\s\S]*?<\/table>/i);
  if (lstSec) {
    const rows = lstSec[0].match(/<tr[^>]*>[\s\S]*?<\/tr>/gi) || [];
    for (const row of rows) {
      if (/No records found|Listing Date/i.test(row)) continue;
      const cells = [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map(m => stripTags(m[1]));
      if (cells.length >= 4 && cells[1]) {
        out.lst.push([cells[1], cells[2], cells[3]]);
      }
    }
  }

  return out;
}

async function main() {
  const register = JSON.parse(fs.readFileSync(REG_PATH, 'utf8'));
  const pdfMap = JSON.parse(fs.readFileSync(MAP_PATH, 'utf8'));

  const cookieMap = {};
  const addCookies = (sc) => (sc || []).forEach(c => {
    const kv = c.split(';')[0];
    const eq = kv.indexOf('=');
    if (eq > 0) cookieMap[kv.slice(0, eq).trim()] = kv.slice(eq + 1).trim();
  });
  const cookieStr = () => Object.entries(cookieMap).map(([k, v]) => `${k}=${v}`).join('; ');

  console.log('1. Switching to Nagpur Bench (bench=N)...');
  const b = await httpReq('https://bombayhighcourt.gov.in/bhc/bench/change?bench=N', 'GET', {}, null, false, 0);
  addCookies(b.headers['set-cookie']);

  const page = await httpReq('https://bombayhighcourt.gov.in/bhc/casestatus/casenumber', 'GET', { Cookie: cookieStr() });
  addCookies(page.headers['set-cookie']);
  const token = (page.body.match(/name="_token"\s+value="([^"]+)"/) || [])[1] || '';
  const formHtml = (page.body.match(/id="getCaseStatusByCNR"[\s\S]*?<\/form>/) || [''])[0];
  const formSecret = (formHtml.match(/name="form_secret"\s+value="([^"]+)"/) || [])[1] || '';
  if (!token || !formSecret) throw new Error('Could not obtain CSRF token or form_secret from bombayhighcourt.gov.in');

  // Check active cases
  const activeCases = register.cases.filter(c => !c.dsp && c.cnr);
  console.log(`2. Checking ${activeCases.length} active cases via CNR...`);

  let updatedCases = 0;
  let newlyDisposed = 0;
  let newOrdersCount = 0;
  let nextBaseIdx = register.orders.length;

  for (const c of activeCases) {
    try {
      const res = await httpReq('https://bombayhighcourt.gov.in/bhc/casestatus/CNR', 'POST', {
        Cookie: cookieStr(),
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        'X-Requested-With': 'XMLHttpRequest',
        'Referer': 'https://bombayhighcourt.gov.in/bhc/casestatus/casenumber'
      }, new URLSearchParams({ _token: token, form_secret: formSecret, cnrinp: c.cnr }).toString());

      const json = JSON.parse(res.body);
      if (!json.status || !json.page) {
        console.log(`  [WARN] ${c.c} (${c.cnr}): ${json.message || 'empty response'}`);
        continue;
      }

      const parsed = parseCaseHtml(json.page);
      let changed = false;

      if (parsed.st && parsed.st !== c.st) { c.st = parsed.st; changed = true; }
      if (parsed.stage && parsed.stage !== c.stage) { c.stage = parsed.stage; changed = true; }
      if (parsed.coram && parsed.coram !== c.coram) { c.coram = parsed.coram; changed = true; }
      if (parsed.last && parsed.last !== c.last) { c.last = parsed.last; changed = true; }

      const isDisposedNow = /dispos|dismiss|withdrawn|allowed|decided/i.test(parsed.st) || !!parsed.disp;
      if (isDisposedNow && !c.dsp) {
        c.dsp = true;
        c.disp = parsed.disp || parsed.last || istDateStr(0, '/');
        c.next = '';
        newlyDisposed++;
        changed = true;
        console.log(`  [DISPOSED] ${c.c} -> ${c.st} (${c.disp})`);
      } else if (!c.dsp && parsed.next && parsed.next !== c.next) {
        c.next = parsed.next;
        changed = true;
        console.log(`  [NEXT DATE] ${c.c} -> ${c.next}`);
      }

      if (parsed.lst.length > (c.lst || []).length) {
        c.lst = parsed.lst;
        changed = true;
      }

      // Check for new orders
      const existingOrders = register.orders.filter(o => o.c === c.c);
      for (const ord of parsed.orders) {
        const exists = existingOrders.some(o => o.d === ord.date && (o.sr === ord.sr || o.lab === ord.docLabel));
        if (!exists) {
          const oid = `b${nextBaseIdx++}`;
          const isJ = /judg/i.test(ord.docLabel);
          const isF = /final|dispos/i.test(ord.docLabel) || isDisposedNow;
          const k = isJ ? 'J' : isF ? 'F' : 'I';

          let pdfSaved = false;
          if (ord.pdfUrl) {
            try {
              const pdfRes = await httpReq(ord.pdfUrl, 'GET', { Cookie: cookieStr() }, null, true);
              if (pdfRes.status === 200 && pdfRes.body.slice(0, 4).toString() === '%PDF') {
                const safeCase = c.c.replace(/\//g, '_');
                const safeDate = ord.date.replace(/\//g, '-');
                const fileName = `${safeCase} - ${String(ord.sr).padStart(2, '0')} - ${safeDate} - ${ord.docLabel.replace(/[<>:"/\\|?*]/g, '_')}.pdf`;
                const outName = `${oid}__${fileName}`;
                const urlSafeName = `${oid}__${safeCase}_${ord.sr}_${safeDate}.pdf`;
                fs.mkdirSync(PDF_DIR, { recursive: true });
                fs.writeFileSync(path.join(PDF_DIR, outName), pdfRes.body);
                fs.writeFileSync(path.join(DOCS_ORDERS_DIR, urlSafeName), pdfRes.body);
                let pagesBase = '';
                if (fs.existsSync(CFG_PATH)) {
                  try { pagesBase = JSON.parse(fs.readFileSync(CFG_PATH, 'utf8')).githubPagesUrl || ''; } catch {}
                }
                const relUrl = pagesBase ? `${pagesBase.replace(/\/$/, '')}/orders/${urlSafeName}` : `orders/${urlSafeName}`;
                pdfMap[oid] = { file: outName, name: fileName, driveId: '', viewUrl: relUrl, downloadUrl: relUrl };
                pdfSaved = true;
              }
            } catch (e) {
              console.log(`  [PDF ERR] ${c.c} ${ord.date}: ${e.message}`);
            }
          }

          register.orders.push({
            c: c.c,
            sr: ord.sr,
            d: ord.date,
            lab: ord.docLabel || 'Order',
            j: ord.coram,
            k,
            pdf: pdfSaved ? 1 : 0,
            txt: ''
          });
          newOrdersCount++;
          changed = true;
          console.log(`  [NEW ORDER] ${c.c} (${ord.date}) - ${ord.docLabel} [PDF saved: ${pdfSaved}]`);
        }
      }

      if (changed) updatedCases++;
    } catch (err) {
      console.log(`  [ERR] ${c.c}: ${err.message}`);
    }
  }

  // 3. Check Causelist for today & tomorrow (Nagpur Bench)
  console.log('3. Checking Nagpur Bench Causelist for SHAHBABU (today & tomorrow)...');
  const upcoming = [];
  try {
    const clPage = await httpReq('https://bombayhighcourt.gov.in/bhc/causelistFinal', 'GET', { Cookie: cookieStr() });
    addCookies(clPage.headers['set-cookie']);
    const clToken = (clPage.body.match(/name="_token"\s+value="([^"]+)"/) || [])[1] || token;
    const clForm = (clPage.body.match(/class="case-status-form-party"[\s\S]*?<\/form>/) || [''])[0];
    const clSecret = (clForm.match(/name="form_secret"\s+value="([^"]+)"/) || [])[1] || '';

    for (const offset of [0, 1]) {
      const dt = istDateStr(offset, '-');
      const clRes = await httpReq('https://bombayhighcourt.gov.in/bhc/get-cause-list-by-partyname-final', 'POST', {
        Cookie: cookieStr(),
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        'X-Requested-With': 'XMLHttpRequest',
        'Referer': 'https://bombayhighcourt.gov.in/bhc/causelistFinal'
      }, new URLSearchParams({
        _token: clToken,
        form_secret: clSecret,
        m_juris: 'N',
        Party_Name: 'SHAHBABU',
        party_date: dt
      }).toString());

      try {
        const clJson = JSON.parse(clRes.body);
        if (clJson.status && clJson.page && !/no record|not found/i.test(stripTags(clJson.page))) {
          const cleanPage = clJson.page.replace(/<!--[\s\S]*?-->/g, '');
          const benchM = cleanPage.match(/<h3[^>]*>([\s\S]*?)<\/h3>/i);
          const boardM = cleanPage.match(/<h4[^>]*>([\s\S]*?)<\/h4>/i);
          const benchName = benchM ? stripTags(benchM[1]) : 'Nagpur Bench';
          const boardName = boardM ? stripTags(boardM[1]) : 'Daily Main';

          let currentStage = '';
          const rows = cleanPage.match(/<tr[^>]*>[\s\S]*?<\/tr>/gi) || [];
          for (let ri = 0; ri < rows.length; ri++) {
            const row = rows[ri];
            const h5 = row.match(/<h5[^>]*>([\s\S]*?)<\/h5>/i);
            if (h5) {
              currentStage = stripTags(h5[1]).replace(/\s*-\s*$/, '').trim();
              continue;
            }
            const regM = row.match(/data-reg-no=["']([^"']+)["']/i);
            const tds = [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map(m => stripTags(m[1]));
            if (regM || (tds.length >= 2 && /\b[A-Z]{2,5}\s*[\/\-]\s*\d+\s*[\/\-]\s*\d{4}\b/.test(tds[1]))) {
              const rawCase = regM ? regM[1] : (tds[1].match(/\b[A-Z]{2,5}\s*[\/\-]\s*\d+\s*[\/\-]\s*\d{4}\b/) || [''])[0];
              const norm = rawCase.replace(/\s+/g, '').replace(/-/g, '/');
              const clNo = tds[0] || '';
              let remark = '';
              if (ri + 1 < rows.length && /colspan=["']?4["']?/i.test(rows[ri + 1]) && !/<h5/i.test(rows[ri + 1])) {
                remark = stripTags(rows[ri + 1]);
              }
              const item = {
                date: dt.replace(/-/g, '/'),
                caseNo: norm,
                clNo,
                bench: benchName,
                board: boardName,
                stage: currentStage,
                remark
              };
              upcoming.push(item);
              const c = register.cases.find(x => x.c === norm);
              if (c && !c.dsp) {
                c.next = item.date;
              }
            }
          }
        }
      } catch {}
    }
  } catch (e) {
    console.log('  [Causelist warn]', e.message);
  }

  // Filter out causelist entries whose order for that date is already recorded,
  // and if tomorrow's causelist is published, show only the latest upcoming date.
  const tomorrowStr = istDateStr(1, '/');
  let filteredUpcoming = upcoming.filter(u =>
    !register.orders.some(o => o.c === u.caseNo && o.d === u.date)
  );
  if (filteredUpcoming.some(u => u.date === tomorrowStr)) {
    filteredUpcoming = filteredUpcoming.filter(u => u.date === tomorrowStr);
  }

  const nowIst = new Date(Date.now() + 5.5 * 3600 * 1000);
  const syncStamp = `${String(nowIst.getUTCDate()).padStart(2, '0')}/${String(nowIst.getUTCMonth() + 1).padStart(2, '0')}/${nowIst.getUTCFullYear()} ${String(nowIst.getUTCHours()).padStart(2, '0')}:${String(nowIst.getUTCMinutes()).padStart(2, '0')} IST`;

  register.meta = {
    bench: 'Nagpur Bench',
    courtUrl: 'https://bombayhighcourt.gov.in/bhc/',
    lastCourtSync: new Date().toISOString(),
    lastCourtSyncDisplay: syncStamp,
    lastCauselistDate: istDateStr(1, '/'),
    upcomingListed: filteredUpcoming
  };

  fs.writeFileSync(REG_PATH, JSON.stringify(register));
  fs.writeFileSync(MAP_PATH, JSON.stringify(pdfMap, null, 2));

  console.log(`\nSync complete at ${syncStamp}:`);
  console.log(`- Active cases checked: ${activeCases.length}`);
  console.log(`- Cases updated: ${updatedCases} (Newly disposed: ${newlyDisposed})`);
  console.log(`- New orders downloaded: ${newOrdersCount}`);
  console.log(`- Causelist hits (today/tomorrow): ${upcoming.length}`);
}

main().catch(err => {
  console.error('Sync failed:', err);
  process.exit(1);
});
