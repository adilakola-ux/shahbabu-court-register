// Paste this into https://script.google.com (signed in as adilakola@gmail.com)
// Deploy -> New deployment -> Web app -> Execute as: Me -> Who has access: Anyone
// Copy the Web App URL and put it in dist/blogger-loader.html (or data/feed-config.json).

const FEED_FILE_NAME = 'shahbabu_register_feed.json';
const FOLDER_ID = '1G5qubEWacCfvX5KtGVprzSb13hwhiUJE';

function doGet(e) {
  const folder = DriveApp.getFolderById(FOLDER_ID);
  const files = folder.getFilesByName(FEED_FILE_NAME);
  if (!files.hasNext()) {
    return ContentService
      .createTextOutput(JSON.stringify({ error: 'Feed file not found yet' }))
      .setMimeType(ContentService.MimeType.JSON);
  }
  const jsonText = files.next().getBlob().getDataAsString('UTF-8');
  // Support both JSON and JSONP (?callback=...) so Blogger can load it with zero CORS issues
  const cb = e && e.parameter && e.parameter.callback;
  if (cb && /^[a-zA-Z0-9_.$]+$/.test(cb)) {
    return ContentService
      .createTextOutput(cb + '(' + jsonText + ');')
      .setMimeType(ContentService.MimeType.JAVASCRIPT);
  }
  return ContentService
    .createTextOutput(jsonText)
    .setMimeType(ContentService.MimeType.JSON);
}
