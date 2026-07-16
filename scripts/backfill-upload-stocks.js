const db = require('../db');
const { flattenSheetsToStockRows } = require('../uploadStocks');

const uploads = db.prepare('SELECT id, file_name, uploaded_at, sheets FROM uploads').all();

db.exec('DELETE FROM upload_stocks');

const insertStmt = db.prepare(`
  INSERT INTO upload_stocks (upload_id, file_name, uploaded_at, sheet_name, ticker, name, price, signal, analysis)
  VALUES (@uploadId, @fileName, @uploadedAt, @sheetName, @ticker, @name, @price, @signal, @analysis)
`);

let count = 0;
for (const u of uploads) {
  const sheets = JSON.parse(u.sheets);
  for (const row of flattenSheetsToStockRows(u.id, u.file_name, u.uploaded_at, sheets)) {
    insertStmt.run(row);
    count++;
  }
}

console.log(`Backfilled ${count} stock row(s) across ${uploads.length} upload(s).`);
db.close();
