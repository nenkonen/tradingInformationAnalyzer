const fs = require('fs');
const path = require('path');
const db = require('../db');

const DATA_DIR = path.join(__dirname, '..', 'data');
const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
const OPEN_TRADES_FILE = path.join(DATA_DIR, 'open-trades.json');
const HISTORY_FILE = path.join(DATA_DIR, 'trade-history.json');

function readJsonFile(filePath) {
  if (!fs.existsSync(filePath)) return [];
  return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
}

function migrateOpenTrades() {
  const trades = readJsonFile(OPEN_TRADES_FILE);
  const stmt = db.prepare(`
    INSERT INTO open_trades (ticker, name, price, signal, analysis, sheet_name, direction, entry_price, opened_at)
    VALUES (@ticker, @name, @price, @signal, @analysis, @sheetName, @direction, @entryPrice, @openedAt)
    ON CONFLICT(ticker) DO UPDATE SET
      name = excluded.name, price = excluded.price, signal = excluded.signal,
      analysis = excluded.analysis, sheet_name = excluded.sheet_name,
      direction = excluded.direction, entry_price = excluded.entry_price,
      opened_at = excluded.opened_at
  `);
  for (const t of trades) stmt.run(t);
  console.log(`Migrated ${trades.length} open trade(s).`);
}

function migrateTradeHistory() {
  const history = readJsonFile(HISTORY_FILE);
  const stmt = db.prepare(`
    INSERT INTO trade_history (ticker, name, signal, analysis, sheet_name, direction, entry_price, closed_price, result_percent, opened_at, closed_at)
    VALUES (@ticker, @name, @signal, @analysis, @sheetName, @direction, @entryPrice, @closedPrice, @resultPercent, @openedAt, @closedAt)
  `);
  for (const h of history) stmt.run(h);
  console.log(`Migrated ${history.length} trade history record(s).`);
}

function migrateUploads() {
  if (!fs.existsSync(UPLOADS_DIR)) {
    console.log('Migrated 0 upload(s).');
    return;
  }
  const files = fs.readdirSync(UPLOADS_DIR).filter((f) => f.endsWith('.json'));
  const stmt = db.prepare('INSERT OR IGNORE INTO uploads (id, file_name, uploaded_at, sheets) VALUES (?, ?, ?, ?)');
  for (const f of files) {
    const record = JSON.parse(fs.readFileSync(path.join(UPLOADS_DIR, f), 'utf-8'));
    stmt.run(record.id, record.fileName, record.uploadedAt, JSON.stringify(record.sheets));
  }
  console.log(`Migrated ${files.length} upload(s).`);
}

migrateOpenTrades();
migrateTradeHistory();
migrateUploads();
db.close();
