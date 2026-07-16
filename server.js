const express = require('express');
const path = require('path');
const multer = require('multer');
const ExcelJS = require('exceljs');
const db = require('./db');
const { flattenSheetsToStockRows } = require('./uploadStocks');

const app = express();
const PORT = process.env.PORT || 3000;

const DIRECTIONS = ['Long', 'Short'];

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const allowedExtensions = ['.xlsx', '.xls'];
    const ext = path.extname(file.originalname).toLowerCase();
    if (!allowedExtensions.includes(ext)) {
      return cb(new Error('Only .xlsx or .xls files are allowed'));
    }
    cb(null, true);
  },
});

const SHEET_LABEL_RULES = [
  { match: /above.*200.*50/i, label: 'Above 200 and 50' },
  { match: /(bellow|below).*200.*50.*20/i, label: 'Bellow 200 and 50 and above 20' },
];

function labelForSheet(name, index) {
  const rule = SHEET_LABEL_RULES.find((r) => r.match.test(name));
  if (rule) return rule.label;
  return name || `Sheet ${index + 1}`;
}

function cellToValue(cell) {
  if (cell == null) return '';
  if (typeof cell === 'object') {
    if (cell.text != null) return cell.text;
    if (cell.richText) return cell.richText.map((rt) => rt.text).join('');
    if (cell.result != null) return cell.result;
    if (cell instanceof Date) return cell.toISOString();
  }
  return cell;
}

async function worksheetToRows(worksheet) {
  const rows = [];
  let headers = [];
  worksheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
    const values = row.values.slice(1);
    if (rowNumber === 1) {
      headers = values.map((v) => String(cellToValue(v) ?? '').trim());
      return;
    }
    const record = {};
    headers.forEach((header, i) => {
      if (!header) return;
      record[header] = cellToValue(values[i]);
    });
    if (Object.values(record).some((v) => v !== '' && v != null)) {
      rows.push(record);
    }
  });
  return rows;
}

function isValidId(id) {
  return /^[0-9]+$/.test(id);
}

function computeResultPercent(direction, entryPrice, closedPrice) {
  const diffRatio = direction === 'Short'
    ? (entryPrice - closedPrice) / entryPrice
    : (closedPrice - entryPrice) / entryPrice;
  return Math.round(diffRatio * 100 * 100) / 100;
}

function openTradeRowToJson(row) {
  return {
    ticker: row.ticker,
    name: row.name,
    price: row.price,
    signal: row.signal,
    analysis: row.analysis,
    sheetName: row.sheet_name,
    direction: row.direction,
    entryPrice: Number(row.entry_price),
    openedAt: row.opened_at,
  };
}

function considerationRowToJson(row) {
  return {
    ticker: row.ticker,
    name: row.name,
    price: row.price,
    signal: row.signal,
    analysis: row.analysis,
    sheetName: row.sheet_name,
    consideredAt: row.considered_at,
  };
}

function historyRowToJson(row) {
  return {
    ticker: row.ticker,
    name: row.name,
    signal: row.signal,
    analysis: row.analysis,
    sheetName: row.sheet_name,
    direction: row.direction,
    entryPrice: Number(row.entry_price),
    closedPrice: Number(row.closed_price),
    resultPercent: Number(row.result_percent),
    openedAt: row.opened_at,
    closedAt: row.closed_at,
  };
}

const insertOpenTradeStmt = db.prepare(`
  INSERT INTO open_trades (ticker, name, price, signal, analysis, sheet_name, direction, entry_price, opened_at)
  VALUES (@ticker, @name, @price, @signal, @analysis, @sheetName, @direction, @entryPrice, @openedAt)
  ON CONFLICT(ticker) DO UPDATE SET
    name = excluded.name, price = excluded.price, signal = excluded.signal,
    analysis = excluded.analysis, sheet_name = excluded.sheet_name,
    direction = excluded.direction, entry_price = excluded.entry_price,
    opened_at = excluded.opened_at
`);

const insertHistoryStmt = db.prepare(`
  INSERT INTO trade_history (ticker, name, signal, analysis, sheet_name, direction, entry_price, closed_price, result_percent, opened_at, closed_at)
  VALUES (@ticker, @name, @signal, @analysis, @sheetName, @direction, @entryPrice, @closedPrice, @resultPercent, @openedAt, @closedAt)
`);

const insertConsiderationStmt = db.prepare(`
  INSERT INTO considerations (ticker, name, price, signal, analysis, sheet_name, considered_at)
  VALUES (@ticker, @name, @price, @signal, @analysis, @sheetName, @consideredAt)
  ON CONFLICT(ticker) DO UPDATE SET
    name = excluded.name, price = excluded.price, signal = excluded.signal,
    analysis = excluded.analysis, sheet_name = excluded.sheet_name
`);

const insertUploadStockStmt = db.prepare(`
  INSERT INTO upload_stocks (upload_id, file_name, uploaded_at, sheet_name, ticker, name, price, signal, analysis)
  VALUES (@uploadId, @fileName, @uploadedAt, @sheetName, @ticker, @name, @price, @signal, @analysis)
`);

function closeTradeTxn(key, closedPrice) {
  db.exec('BEGIN');
  try {
    const trade = db.prepare('SELECT * FROM open_trades WHERE ticker = ?').get(key);
    if (!trade) {
      db.exec('ROLLBACK');
      return null;
    }
    db.prepare('DELETE FROM open_trades WHERE ticker = ?').run(key);

    const openTrade = openTradeRowToJson(trade);
    const historyRecord = {
      ticker: openTrade.ticker,
      name: openTrade.name,
      signal: openTrade.signal,
      analysis: openTrade.analysis,
      sheetName: openTrade.sheetName,
      direction: openTrade.direction,
      entryPrice: openTrade.entryPrice,
      closedPrice,
      resultPercent: computeResultPercent(openTrade.direction, openTrade.entryPrice, closedPrice),
      openedAt: openTrade.openedAt,
      closedAt: new Date().toISOString(),
    };
    insertHistoryStmt.run(historyRecord);
    db.exec('COMMIT');
    return historyRecord;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

app.post('/api/uploads', (req, res) => {
  upload.single('file')(req, res, async (err) => {
    if (err) {
      return res.status(400).json({ error: err.message });
    }
    if (!req.file) {
      return res.status(400).json({ error: 'No file uploaded' });
    }

    let workbook;
    try {
      workbook = new ExcelJS.Workbook();
      await workbook.xlsx.load(req.file.buffer);
    } catch (e) {
      return res.status(400).json({ error: 'Could not read the uploaded file. Is it a valid Excel file?' });
    }

    const sheets = {};
    for (let i = 0; i < workbook.worksheets.length; i++) {
      const worksheet = workbook.worksheets[i];
      const label = labelForSheet(worksheet.name, i);
      sheets[label] = await worksheetToRows(worksheet);
    }

    const id = Date.now().toString();
    const fileName = req.file.originalname;
    const uploadedAt = new Date().toISOString();

    db.prepare('INSERT INTO uploads (id, file_name, uploaded_at, sheets) VALUES (?, ?, ?, ?)')
      .run(id, fileName, uploadedAt, JSON.stringify(sheets));

    for (const row of flattenSheetsToStockRows(id, fileName, uploadedAt, sheets)) {
      insertUploadStockStmt.run(row);
    }

    res.json({
      id,
      fileName,
      uploadedAt,
      sheetNames: Object.keys(sheets),
    });
  });
});

app.get('/api/uploads', (req, res) => {
  const rows = db.prepare('SELECT id, file_name, uploaded_at, sheets FROM uploads ORDER BY uploaded_at DESC').all();
  const records = rows.map((row) => ({
    id: row.id,
    fileName: row.file_name,
    uploadedAt: row.uploaded_at,
    sheetNames: Object.keys(JSON.parse(row.sheets || '{}')),
  }));
  res.json(records);
});

app.get('/api/uploads/:id', (req, res) => {
  if (!isValidId(req.params.id)) {
    return res.status(400).json({ error: 'Invalid id' });
  }
  const row = db.prepare('SELECT * FROM uploads WHERE id = ?').get(req.params.id);
  if (!row) {
    return res.status(404).json({ error: 'Not found' });
  }
  res.json({
    id: row.id,
    fileName: row.file_name,
    uploadedAt: row.uploaded_at,
    sheets: JSON.parse(row.sheets),
  });
});

app.get('/api/considerations', (req, res) => {
  const rows = db.prepare('SELECT * FROM considerations ORDER BY considered_at DESC').all();
  res.json(rows.map(considerationRowToJson));
});

app.post('/api/considerations', (req, res) => {
  const { ticker, name, price, signal, analysis, sheetName } = req.body || {};
  const key = String(ticker || '').trim().toUpperCase();
  if (!key) {
    return res.status(400).json({ error: 'Ticker is required' });
  }

  const record = {
    ticker: key,
    name: name != null ? String(name) : '',
    price: price != null ? price : '',
    signal: signal != null ? String(signal) : '',
    analysis: analysis != null ? String(analysis) : '',
    sheetName: sheetName != null ? String(sheetName) : '',
    consideredAt: new Date().toISOString(),
  };

  insertConsiderationStmt.run(record);
  res.json(record);
});

app.delete('/api/considerations/:ticker', (req, res) => {
  const key = String(req.params.ticker || '').trim().toUpperCase();
  const result = db.prepare('DELETE FROM considerations WHERE ticker = ?').run(key);
  if (result.changes === 0) {
    return res.status(404).json({ error: 'Consideration not found' });
  }
  res.json({ ticker: key });
});

app.get('/api/trades', (req, res) => {
  const rows = db.prepare('SELECT * FROM open_trades ORDER BY opened_at DESC').all();
  res.json(rows.map(openTradeRowToJson));
});

app.post('/api/trades', (req, res) => {
  const { ticker, name, price, signal, analysis, sheetName, direction, entryPrice } = req.body || {};
  const key = String(ticker || '').trim().toUpperCase();
  if (!key) {
    return res.status(400).json({ error: 'Ticker is required' });
  }
  if (!DIRECTIONS.includes(direction)) {
    return res.status(400).json({ error: 'Direction must be Long or Short' });
  }
  const entry = Number(entryPrice);
  if (!Number.isFinite(entry) || entry <= 0) {
    return res.status(400).json({ error: 'Entry price must be a positive number' });
  }

  const record = {
    ticker: key,
    name: name != null ? String(name) : '',
    price: price != null ? price : '',
    signal: signal != null ? String(signal) : '',
    analysis: analysis != null ? String(analysis) : '',
    sheetName: sheetName != null ? String(sheetName) : '',
    direction,
    entryPrice: entry,
    openedAt: new Date().toISOString(),
  };

  insertOpenTradeStmt.run(record);
  res.json(record);
});

app.post('/api/trades/:ticker/close', (req, res) => {
  const key = String(req.params.ticker || '').trim().toUpperCase();
  const closedPrice = Number(req.body && req.body.closedPrice);
  if (!Number.isFinite(closedPrice) || closedPrice <= 0) {
    return res.status(400).json({ error: 'Closed price must be a positive number' });
  }

  const historyRecord = closeTradeTxn(key, closedPrice);
  if (!historyRecord) {
    return res.status(404).json({ error: 'Open trade not found' });
  }
  res.json(historyRecord);
});

app.get('/api/trade-history', (req, res) => {
  const rows = db.prepare('SELECT * FROM trade_history ORDER BY closed_at DESC').all();
  res.json(rows.map(historyRowToJson));
});

app.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
});
