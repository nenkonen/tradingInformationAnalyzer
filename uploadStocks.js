function flattenSheetsToStockRows(uploadId, fileName, uploadedAt, sheets) {
  const rows = [];
  for (const [sheetName, stockRows] of Object.entries(sheets)) {
    for (const stock of stockRows) {
      rows.push({
        uploadId,
        fileName,
        uploadedAt,
        sheetName,
        ticker: stock['Stock Tick'] != null ? String(stock['Stock Tick']) : '',
        name: stock['Stocks Name'] != null ? String(stock['Stocks Name']) : '',
        price: stock['Price'] != null ? String(stock['Price']) : '',
        signal: stock['Bearish/Bullish'] != null ? String(stock['Bearish/Bullish']) : '',
        analysis: stock['Analysis'] != null ? String(stock['Analysis']) : '',
      });
    }
  }
  return rows;
}

module.exports = { flattenSheetsToStockRows };
