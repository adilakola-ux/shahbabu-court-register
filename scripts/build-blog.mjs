import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const ROOT = path.resolve(import.meta.dirname, '..');
const SRC_HTML = path.join(ROOT, 'source', 'ShahBabu_Court_Register.html');
const DATA_DIR = path.join(ROOT, 'data');
const DIST_DIR = path.join(ROOT, 'dist');
const DOCS_DIR = path.join(ROOT, 'docs');
fs.mkdirSync(DIST_DIR, { recursive: true });
fs.mkdirSync(DOCS_DIR, { recursive: true });

const register = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'register.json'), 'utf8'));
const pdfMap = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'pdf-map.json'), 'utf8'));

// Read template CSS/JS from source HTML if present, otherwise from saved template files
const TPL_DIR = path.join(ROOT, 'templates');
fs.mkdirSync(TPL_DIR, { recursive: true });
let styleTag = '';
let appTag = '';
if (fs.existsSync(SRC_HTML)) {
  const srcHtml = fs.readFileSync(SRC_HTML, 'utf8');
  const styleStart = srcHtml.indexOf('<style id="sbcr-style">');
  const styleEnd = srcHtml.indexOf('</style>', styleStart) + '</style>'.length;
  styleTag = srcHtml.slice(styleStart, styleEnd);
  const appStart = srcHtml.indexOf('<script id="sbcr-app">') >= 0
    ? srcHtml.indexOf('<script id="sbcr-app">')
    : srcHtml.lastIndexOf('<script>', srcHtml.lastIndexOf('</body>'));
  const appEnd = srcHtml.indexOf('</script>', appStart) + '</script>'.length;
  appTag = srcHtml.slice(appStart, appEnd);
  if (!appTag.startsWith('<script id="sbcr-app">')) {
    appTag = appTag.replace('<script>', '<script id="sbcr-app">');
  }
  fs.writeFileSync(path.join(TPL_DIR, 'style.html'), styleTag, 'utf8');
  fs.writeFileSync(path.join(TPL_DIR, 'app.html'), appTag, 'utf8');
} else {
  styleTag = fs.readFileSync(path.join(TPL_DIR, 'style.html'), 'utf8');
  appTag = fs.readFileSync(path.join(TPL_DIR, 'app.html'), 'utf8');
}

// Add styling for the top court-sync remark banner & detailed causelist cards
const syncCss = `
#sbcr .sync-bar{background:var(--warnbg);border:1px solid var(--gold);color:var(--ink);border-radius:10px;padding:10px 14px;margin:12px 0 0;font-size:13px;display:flex;flex-direction:column;gap:8px}
#sbcr .sync-top{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap}
#sbcr .sync-bar b{color:var(--brand)}
#sbcr .cl-list{display:flex;flex-direction:column;gap:6px;border-top:1px dashed var(--gold);padding-top:8px}
#sbcr .cl-item{background:var(--paper);border:1px solid var(--line);border-left:4px solid var(--imp);border-radius:8px;padding:8px 11px;font-size:12.5px;display:flex;flex-direction:column;gap:3px}
#sbcr .cl-item .cl-head{display:flex;flex-wrap:wrap;gap:6px 10px;align-items:center}
#sbcr .cl-item .cl-no{background:var(--impbg);color:var(--imp);font-weight:700;padding:1px 8px;border-radius:99px;font-size:12px}
#sbcr .cl-item .cl-rem{color:var(--muted);font-style:italic}
`;
styleTag = styleTag.replace('</style>', syncCss + '</style>');

// CSS already extracted above

// Build attachment map for Drive links so View + Download work in Blogger
const extra = JSON.parse(JSON.stringify(register.extra || {}));
extra.att = extra.att || {};
for (const [oid, info] of Object.entries(pdfMap)) {
  if (info.viewUrl || info.downloadUrl) {
    extra.att[oid] = {
      link: info.viewUrl || info.downloadUrl,
      dl: info.downloadUrl || info.viewUrl,
      file: false,
      name: info.name,
      t: Date.now()
    };
  }
}

// Inject sync remark banner into shell() right below stats, and add theme toggle + detailed clickable causelist
const metaJson = JSON.stringify(register.meta || {}).replace(/</g, '\\u003c');
const renderSyncHelper = `function sbSyncHtml(m){m=m||{};var up=m.upcomingListed||[];var h='<div class="sync-top"><span><b>Court Website Sync:</b> Updated as per <a href="https://bombayhighcourt.gov.in/bhc/" target="_blank" rel="noopener">Bombay High Court (Nagpur Bench)</a> up to <b>'+E(m.lastCourtSyncDisplay||'Offline')+'</b></span>'+(up.length?'<span class="chip imp">'+up.length+' listed on Causelist · Updated '+E(m.lastCourtSyncDisplay||'')+'</span>':'')+'</div>';if(up.length){h+='<div class="cl-list">';up.forEach(function(u){h+='<div class="cl-item"><div class="cl-head">'+(u.clNo?'<span class="cl-no">CL. No. '+E(u.clNo)+'</span>':'')+'<a class="cn" data-case="'+E(u.caseNo)+'">'+E(u.caseNo)+'</a><span class="chip warn">'+E(u.date)+'</span>'+(u.board?'<span class="chip blue">'+E(u.board)+'</span>':'')+(u.stage?'<span class="chip">'+E(u.stage)+'</span>':'')+'</div>'+(u.bench?'<div><b>Bench / Court:</b> '+E(u.bench)+'</div>':'')+(u.remark?'<div class="cl-rem">'+E(u.remark)+'</div>':'')+'</div>';});h+='</div>';}return h;}`;
const syncBannerHtml = `'<div class="sync-bar" id="sbSyncBar">'+sbSyncHtml(window.SB_META)+'</div>'+`;

appTag = appTag.replace(
  `function shell(){`,
  `${renderSyncHelper}\nfunction shell(){`
);
appTag = appTag.replace(
  `'<nav class="tabs">`,
  `${syncBannerHtml}\n '<nav class="tabs">`
);

// Add Light/Dark theme toggle button next to Edit mode button in header
appTag = appTag.replace(
  `<button class="tog" id="sbEdit"`,
  `<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><button class="tog" id="sbTheme" title="Switch Light / Dark theme">\\u263d Theme</button><button class="tog" id="sbEdit"`
).replace(
  `Edit mode: Off</button>`,
  `Edit mode: Off</button></div>`
);

// Wire theme toggle click handler
appTag = appTag.replace(
  `if(t.closest('#sbEdit')){setEdit(!EDIT);render();return;}`,
  `if(t.closest('#sbTheme')){var cur=ROOT.getAttribute('data-theme')||(window.matchMedia&&window.matchMedia('(prefers-color-scheme:dark)').matches?'dark':'light');var nxt=cur==='dark'?'light':'dark';ROOT.setAttribute('data-theme',nxt);lsSet('sbcr-theme',nxt);return;}\n if(t.closest('#sbEdit')){setEdit(!EDIT);render();return;}`
);

// Restore saved theme on boot
appTag = appTag.replace(
  `shell();`,
  `shell();var th=lsGet('sbcr-theme');if(th)ROOT.setAttribute('data-theme',th);`
);

// Replace raw Unicode symbols with JS escapes so Blogger HTML editor never entity-encodes them
appTag = appTag.replace(/✎/g, '\\u270e').replace(/⬇/g, '\\u2b07');

// Enhance orderRow to show BOTH Open PDF (View) and Download PDF when Drive link is present
appTag = appTag.replace(
  `:(att&&(att.link||att.file)?'<button class="btn sm" data-pdf="'+o.id+'">Open PDF</button>':''))`,
  `:(att&&(att.link||att.file)?'<button class="btn sm" data-pdf="'+o.id+'">Open PDF</button>'+(att.dl?'<a class="btn sm" href="'+E(att.dl)+'" target="_blank" rel="noopener">\\u2b07 Download PDF</a>':''):''))`
);

if (!appTag.includes('id="sbSyncBar"')) throw new Error('Failed to inject sbSyncBar into shell()');
if (!appTag.includes('att.dl')) throw new Error('Failed to inject Download PDF button into orderRow()');

// Expose SB_RELOAD so live JSONP feed updates re-render the page automatically
appTag = appTag.replace(
  'gunzipB64(baseEl.textContent.trim()).then(function(s){',
  'window.SB_RELOAD=function(){var syncEl=document.getElementById("sbSyncBar");if(syncEl&&window.SB_META){syncEl.innerHTML=sbSyncHtml(window.SB_META);}var raw=document.getElementById("sbcr-base").textContent.trim();if(!raw)return;gunzipB64(raw).then(function(s){BASE=JSON.parse(s);TXT=BASE.texts;TXTL=TXT.map(function(x){return x.toLowerCase();});try{var ex=document.getElementById("sbcr-extra");EMB=normX(ex?JSON.parse(ex.textContent||"{}"):{});}catch(e){EMB=emptyX();}rebuild();stats();render();});};\nif(!baseEl.textContent.trim()){$("#sbMain").innerHTML="<div class=\\"empty\\">Loading latest court records…</div>";if(window.__SB_PENDING_FEED){window.__sbFeedCb(window.__SB_PENDING_FEED);}}else\ngunzipB64(baseEl.textContent.trim()).then(function(s){'
);

// Compress base data (cases, orders, links, texts, branches)
const basePayload = {
  branches: register.branches,
  cases: register.cases,
  orders: register.orders,
  links: register.links,
  texts: register.texts
};
const baseB64 = zlib.gzipSync(Buffer.from(JSON.stringify(basePayload), 'utf8')).toString('base64');
const extraJson = JSON.stringify(extra).replace(/</g, '\\u003c');

const bloggerParts = [
  styleTag,
  '<div id="sbcr"></div>',
  `<script>window.SB_META=${metaJson};</script>`,
  `<script type="text/plain" id="sbcr-base">${baseB64}</script>`,
  `<script type="application/json" id="sbcr-extra">${extraJson}</script>`,
  appTag
].join('\n');

const fullHtml = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ShahBabu Court Case Register</title><style>body{margin:0;background:#f5efe4}@media (prefers-color-scheme:dark){body{background:#16120e}}</style></head><body>
${bloggerParts}
</body></html>`;

fs.writeFileSync(path.join(DIST_DIR, 'blogger-code.html'), bloggerParts, 'utf8');
fs.writeFileSync(path.join(DIST_DIR, 'ShahBabu_Court_Register_Updated.html'), fullHtml, 'utf8');

// Also write compact JSON feed for Google Drive + Apps Script auto-refresh on Blogger
const feedObj = {
  meta: register.meta || {},
  baseB64,
  extra
};
fs.writeFileSync(path.join(DIST_DIR, 'shahbabu_register_feed.json'), JSON.stringify(feedObj), 'utf8');

// Write Blogger loader (prefers GitHub Pages feed.js if configured, else Apps Script Web App URL)
let feedUrl = '';
const cfgPath = path.join(DATA_DIR, 'feed-config.json');
if (fs.existsSync(cfgPath)) {
  try {
    const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    feedUrl = cfg.githubFeedJsUrl || cfg.webAppUrl || '';
  } catch {}
}
const loaderScript = `<script>
(function(){
  var URL=${JSON.stringify(feedUrl)};
  if(!URL)return;
  window.__sbFeedCb=function(d){
    try{
      if(!window.SB_RELOAD){window.__SB_PENDING_FEED=d;return;}
      if(d&&d.meta)window.SB_META=d.meta;
      var b=document.getElementById('sbcr-base'),e=document.getElementById('sbcr-extra');
      if(d&&d.baseB64&&b)b.textContent=d.baseB64;
      if(d&&d.extra&&e)e.textContent=JSON.stringify(d.extra);
      window.SB_RELOAD();
    }catch(err){}
  };
  var s=document.createElement('script');
  s.src=URL+(URL.indexOf('?')>=0?'&':'?')+(URL.indexOf('script.google.com')>=0?'callback=__sbFeedCb&_=':'_=')+Date.now();
  s.async=false;
  document.head.appendChild(s);
})();
</script>`;
const bloggerAuto = [
  styleTag,
  '<div id="sbcr"></div>',
  `<script>window.SB_META=${metaJson};</script>`,
  `<script type="text/plain" id="sbcr-base">${baseB64}</script>`,
  `<script type="application/json" id="sbcr-extra">${extraJson}</script>`,
  loaderScript,
  appTag
].join('\n');
fs.writeFileSync(path.join(DIST_DIR, 'blogger-auto.html'), bloggerAuto, 'utf8');

const bloggerShell = [
  styleTag,
  '<div id="sbcr"></div>',
  `<script>window.SB_META=${metaJson};</script>`,
  '<script type="text/plain" id="sbcr-base"></script>',
  '<script type="application/json" id="sbcr-extra">{}</script>',
  loaderScript,
  appTag
].join('\n');
fs.writeFileSync(path.join(DIST_DIR, 'blogger-shell.html'), bloggerShell, 'utf8');

// Build full-page Blogger Theme XML so https://shahbabucourtregister.blogspot.com/ opens directly without clicking a post
const cssInner = styleTag.replace(/^<style[^>]*>/, '').replace(/<\/style>$/, '');
const loaderInner = loaderScript.replace(/^<script>/, '').replace(/<\/script>$/, '');
const appInner = appTag.replace(/^<script[^>]*>/, '').replace(/<\/script>$/, '');

const escXml = s => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const seoCaseItems = (register.cases || []).map(c =>
  `<li><b>${escXml(c.c)}</b> (${escXml(c.tf || c.t || '')}) - ${escXml(c.dsp ? 'Disposed' : 'Pending')}${c.school ? ' - ' + escXml(c.school) : ''}</li>`
).join('');
const jsonLd = JSON.stringify({
  '@context': 'https://schema.org',
  '@type': 'WebSite',
  name: 'ShahBabu Court Case Register',
  alternateName: ['ShahBabu Education Society Patur High Court Register', 'ShahBabu Court Register'],
  url: 'https://shahbabucourtregister.blogspot.com/',
  description: 'High Court Case Register for ShahBabu Education Society, Patur at Bombay High Court, Nagpur Bench. Live case status, daily causelist, judgments and order PDFs.',
  publisher: {
    '@type': 'Organization',
    name: 'ShahBabu Education Society, Patur'
  }
}).replace(/</g, '\\u003c');

const bloggerThemeXml = `<?xml version="1.0" encoding="UTF-8" ?>
<!DOCTYPE html>
<html b:version='2' expr:dir='data:blog.languageDirection' xmlns='http://www.w3.org/1999/xhtml' xmlns:b='http://www.google.com/2005/gml/b' xmlns:data='http://www.google.com/2005/gml/data' xmlns:expr='http://www.google.com/2005/gml/expr'>
<head>
  <meta charset='utf-8'/>
  <meta content='width=device-width,initial-scale=1' name='viewport'/>
  <title><data:blog.pageTitle/></title>
  <meta content='index, follow' name='robots'/>
  <meta content='ShahBabu Education Society, Patur - High Court Case Register (Bombay High Court, Nagpur Bench). Live case status, daily causelist, judgments and downloadable order PDFs.' name='description'/>
  <meta content='ShahBabu Court Case Register, ShahBabu Education Society Patur, Bombay High Court Nagpur Bench, Court Case Status, High Court Orders' name='keywords'/>
  <meta content='ShahBabu Court Case Register - Bombay High Court (Nagpur Bench)' property='og:title'/>
  <meta content='Live High Court case status, daily Nagpur Bench causelist, judgments, and order PDFs for ShahBabu Education Society, Patur.' property='og:description'/>
  <meta content='website' property='og:type'/>
  <link href='https://shahbabucourtregister.blogspot.com/' rel='canonical'/>
  <script type='application/ld+json'>${jsonLd}</script>
  <b:skin><![CDATA[
    body{margin:0;background:#f5efe4}
    @media (prefers-color-scheme:dark){body{background:#16120e}}
    ${cssInner}
  ]]></b:skin>
</head>
<body>
  <div id='sbcr'></div>
  <noscript>
    <h1>ShahBabu Education Society, Patur - High Court Case Register (Bombay High Court, Nagpur Bench)</h1>
    <p>Live register of Writ Petitions, Contempt Petitions, Civil Applications, daily causelist, judgments, and downloadable order PDFs for ShahBabu Education Society, Patur at Bombay High Court, Nagpur Bench.</p>
    <h2>Registered Cases and Petitions</h2>
    <ul>${seoCaseItems}</ul>
  </noscript>
  <div style='display:none'>
    <b:section id='main' showaddelement='no'/>
  </div>
  <script type='text/javascript'>
  //<![CDATA[
  window.SB_META=${metaJson};
  //]]>
  </script>
  <script id='sbcr-base' type='text/plain'></script>
  <script id='sbcr-extra' type='application/json'>{}</script>
  <script type='text/javascript'>
  //<![CDATA[
  ${loaderInner}
  //]]>
  </script>
  <script id='sbcr-app' type='text/javascript'>
  //<![CDATA[
  ${appInner}
  //]]>
  </script>
</body>
</html>`;
fs.writeFileSync(path.join(DIST_DIR, 'blogger-theme.xml'), bloggerThemeXml, 'utf8');

// Also write GitHub Pages files (docs/index.html, docs/feed.js, docs/feed.json)
fs.writeFileSync(path.join(DOCS_DIR, 'index.html'), fullHtml, 'utf8');
const feedJsonStr = JSON.stringify(feedObj);
fs.writeFileSync(path.join(DOCS_DIR, 'feed.json'), feedJsonStr, 'utf8');
fs.writeFileSync(path.join(DOCS_DIR, 'feed.js'), `window.__sbFeedCb&&window.__sbFeedCb(${feedJsonStr});`, 'utf8');

console.log('Built dist/blogger-code.html size:', (Buffer.byteLength(bloggerParts) / 1024).toFixed(1), 'KB');
console.log('Built dist/blogger-auto.html size:', (Buffer.byteLength(bloggerAuto) / 1024).toFixed(1), 'KB');
console.log('Built dist/blogger-shell.html size:', (Buffer.byteLength(bloggerShell) / 1024).toFixed(1), 'KB');
console.log('Built dist/blogger-theme.xml size:', (Buffer.byteLength(bloggerThemeXml) / 1024).toFixed(1), 'KB');
console.log('Built dist/shahbabu_register_feed.json size:', (Buffer.byteLength(JSON.stringify(feedObj)) / 1024).toFixed(1), 'KB');
console.log('Built dist/ShahBabu_Court_Register_Updated.html size:', (Buffer.byteLength(fullHtml) / 1024).toFixed(1), 'KB');
