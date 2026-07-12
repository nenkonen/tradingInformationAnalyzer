const express = require('express');
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const ExcelJS = require('exceljs');

const app = express();
const PORT = process.env.PORT || 3000;

const DATA_DIR = path.join(__dirname, 'data', 'uploads');
const OPEN_TRADES_FILE = path.join(__dirname, 'data', 'open-trades.json');
const HISTORY_FILE = path.join(__dirname, 'data', 'trade-history.json');
const DIRECTIONS = ['Long', 'Short'];
fs.mkdirSync(DATA_DIR, { recursive: true });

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

function readJsonFile(filePath) {
  if (!fs.existsSync(filePath)) return [];
  return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
}

function writeJsonFile(filePath, list) {
  fs.writeFileSync(filePath, JSON.stringify(list));
}

function computeResultPercent(direction, entryPrice, closedPrice) {
  const diffRatio = direction === 'Short'
    ? (entryPrice - closedPrice) / entryPrice
    : (closedPrice - entryPrice) / entryPrice;
  return Math.round(diffRatio * 100 * 100) / 100;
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
    const record = {
      id,
      fileName: req.file.originalname,
      uploadedAt: new Date().toISOString(),
      sheets,
    };

    fs.writeFileSync(path.join(DATA_DIR, `${id}.json`), JSON.stringify(record));
    res.json({
      id: record.id,
      fileName: record.fileName,
      uploadedAt: record.uploadedAt,
      sheetNames: Object.keys(sheets),
    });
  });
});

app.get('/api/uploads', (req, res) => {
  const files = fs.readdirSync(DATA_DIR).filter((f) => f.endsWith('.json'));
  const records = files.map((f) => {
    const record = JSON.parse(fs.readFileSync(path.join(DATA_DIR, f), 'utf-8'));
    return {
      id: record.id,
      fileName: record.fileName,
      uploadedAt: record.uploadedAt,
      sheetNames: Object.keys(record.sheets),
    };
  });
  records.sort((a, b) => new Date(b.uploadedAt) - new Date(a.uploadedAt));
  res.json(records);
});

app.get('/api/uploads/:id', (req, res) => {
  if (!isValidId(req.params.id)) {
    return res.status(400).json({ error: 'Invalid id' });
  }
  const filePath = path.join(DATA_DIR, `${req.params.id}.json`);
  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: 'Not found' });
  }
  const record = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
  res.json(record);
});

app.get('/api/trades', (req, res) => {
  const list = readJsonFile(OPEN_TRADES_FILE);
  list.sort((a, b) => new Date(b.openedAt) - new Date(a.openedAt));
  res.json(list);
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

  const list = readJsonFile(OPEN_TRADES_FILE).filter((t) => t.ticker !== key);
  list.push(record);
  writeJsonFile(OPEN_TRADES_FILE, list);
  res.json(record);
});

app.post('/api/trades/:ticker/close', (req, res) => {
  const key = String(req.params.ticker || '').trim().toUpperCase();
  const closedPrice = Number(req.body && req.body.closedPrice);
  if (!Number.isFinite(closedPrice) || closedPrice <= 0) {
    return res.status(400).json({ error: 'Closed price must be a positive number' });
  }

  const openTrades = readJsonFile(OPEN_TRADES_FILE);
  const trade = openTrades.find((t) => t.ticker === key);
  if (!trade) {
    return res.status(404).json({ error: 'Open trade not found' });
  }

  const historyRecord = {
    ticker: trade.ticker,
    name: trade.name,
    signal: trade.signal,
    analysis: trade.analysis,
    sheetName: trade.sheetName,
    direction: trade.direction,
    entryPrice: trade.entryPrice,
    closedPrice,
    resultPercent: computeResultPercent(trade.direction, trade.entryPrice, closedPrice),
    openedAt: trade.openedAt,
    closedAt: new Date().toISOString(),
  };

  writeJsonFile(OPEN_TRADES_FILE, openTrades.filter((t) => t.ticker !== key));
  const history = readJsonFile(HISTORY_FILE);
  history.push(historyRecord);
  writeJsonFile(HISTORY_FILE, history);

  res.json(historyRecord);
});

app.get('/api/trade-history', (req, res) => {
  const list = readJsonFile(HISTORY_FILE);
  list.sort((a, b) => new Date(b.closedAt) - new Date(a.closedAt));
  res.json(list);
});

app.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
});
