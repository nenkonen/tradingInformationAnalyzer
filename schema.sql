CREATE TABLE IF NOT EXISTS open_trades (
  ticker TEXT PRIMARY KEY,
  name TEXT,
  price TEXT,
  signal TEXT,
  analysis TEXT,
  sheet_name TEXT,
  direction TEXT CHECK (direction IN ('Long', 'Short')),
  entry_price REAL NOT NULL,
  opened_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS trade_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ticker TEXT,
  name TEXT,
  signal TEXT,
  analysis TEXT,
  sheet_name TEXT,
  direction TEXT,
  entry_price REAL,
  closed_price REAL,
  result_percent REAL,
  opened_at TEXT,
  closed_at TEXT
);

CREATE TABLE IF NOT EXISTS uploads (
  id TEXT PRIMARY KEY,
  file_name TEXT,
  uploaded_at TEXT,
  sheets TEXT
);

CREATE TABLE IF NOT EXISTS considerations (
  ticker TEXT PRIMARY KEY,
  name TEXT,
  price TEXT,
  signal TEXT,
  analysis TEXT,
  sheet_name TEXT,
  considered_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS upload_stocks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  upload_id TEXT NOT NULL REFERENCES uploads(id),
  file_name TEXT,
  uploaded_at TEXT,
  sheet_name TEXT,
  ticker TEXT,
  name TEXT,
  price TEXT,
  signal TEXT,
  analysis TEXT
);
