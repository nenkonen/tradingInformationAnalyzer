(() => {
  const fileInput = document.getElementById('file-input');
  const uploadStatus = document.getElementById('upload-status');

  const listView = document.getElementById('list-view');
  const uploadListEl = document.getElementById('upload-list');
  const emptyMessage = document.getElementById('empty-message');

  const sheetView = document.getElementById('sheet-view');
  const sheetViewTitle = document.getElementById('sheet-view-title');
  const sheetButtonsEl = document.getElementById('sheet-buttons');
  const backToList = document.getElementById('back-to-list');

  const tableView = document.getElementById('table-view');
  const tableViewTitle = document.getElementById('table-view-title');
  const tableBody = document.getElementById('stocks-table-body');
  const backToSheets = document.getElementById('back-to-sheets');

  let uploads = [];
  let currentRecord = null;
  let openTradeTickers = new Set();
  let consideredTickers = new Set();

  const dateFormatter = new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  function showView(view) {
    [listView, sheetView, tableView].forEach((v) => {
      v.hidden = v !== view;
    });
  }

  function getField(row, candidates) {
    const keys = Object.keys(row);
    for (const candidate of candidates) {
      const key = keys.find((k) => k.toLowerCase().replace(/\s+/g, '') === candidate.toLowerCase().replace(/\s+/g, ''));
      if (key) return row[key];
    }
    return '';
  }

  function signalClass(value) {
    const v = String(value || '').toLowerCase();
    if (v.includes('bearish')) return v.includes('slightly') ? 'signal slightly-bearish' : 'signal bearish';
    if (v.includes('bullish')) return v.includes('slightly') ? 'signal slightly-bullish' : 'signal bullish';
    return 'signal neutral';
  }

  function openTradingView(ticker) {
    if (!ticker) return;
    const url = `https://www.tradingview.com/chart/?symbol=${encodeURIComponent(ticker)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  }

  async function fetchUploads() {
    const res = await fetch('/api/uploads');
    if (!res.ok) throw new Error('Failed to load uploads');
    uploads = await res.json();
    renderUploadList();
  }

  function renderUploadList() {
    uploadListEl.innerHTML = '';
    emptyMessage.hidden = uploads.length > 0;

    uploads.forEach((upload) => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'upload-card';
      card.innerHTML = `
        <div class="upload-card-main">
          <span class="upload-card-date">${dateFormatter.format(new Date(upload.uploadedAt))}</span>
          <span class="upload-card-file">${escapeHtml(upload.fileName)}</span>
        </div>
        <span class="upload-card-arrow">&rarr;</span>
      `;
      card.addEventListener('click', () => openUpload(upload.id));
      uploadListEl.appendChild(card);
    });
  }

  async function openUpload(id) {
    const res = await fetch(`/api/uploads/${id}`);
    if (!res.ok) throw new Error('Failed to load upload');
    currentRecord = await res.json();

    sheetViewTitle.textContent = dateFormatter.format(new Date(currentRecord.uploadedAt));
    sheetButtonsEl.innerHTML = '';
    Object.keys(currentRecord.sheets).forEach((sheetName) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'nav-button sheet-btn';
      btn.textContent = sheetName;
      btn.addEventListener('click', () => openSheet(sheetName));
      sheetButtonsEl.appendChild(btn);
    });

    showView(sheetView);
  }

  function makeCell(value, className) {
    const td = document.createElement('td');
    if (className) td.className = className;
    td.textContent = value ?? '';
    return td;
  }

  function makeConsiderCell(stock) {
    const td = document.createElement('td');
    td.className = 'star-cell';

    const btn = document.createElement('button');
    btn.type = 'button';
    const isOpen = !!stock.ticker && openTradeTickers.has(stock.ticker);
    const isConsidered = !!stock.ticker && consideredTickers.has(stock.ticker);
    btn.className = 'consider-toggle' + (isConsidered || isOpen ? ' considered' : '');
    btn.textContent = '🔖';
    btn.disabled = !stock.ticker || isOpen || isConsidered;
    btn.title = !stock.ticker
      ? 'No ticker to trade'
      : isOpen
        ? 'Open trade — close it from Current Trades'
        : isConsidered
          ? 'Already added to Trade Consideration'
          : 'Add to Trade Consideration';
    btn.stockData = stock;

    td.appendChild(btn);
    return td;
  }

  async function addToConsideration(btn) {
    const stock = btn.stockData;
    btn.disabled = true;
    try {
      const res = await fetch('/api/considerations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(stock),
      });
      if (!res.ok) throw new Error('Failed to add to Trade Consideration');
      consideredTickers.add(stock.ticker);
      btn.classList.add('considered');
      btn.title = 'Already added to Trade Consideration';
    } catch (err) {
      console.error(err);
      btn.disabled = false;
    }
  }

  tableBody.addEventListener('click', (e) => {
    const btn = e.target.closest('.consider-toggle');
    if (!btn || btn.disabled) return;
    addToConsideration(btn);
  });

  async function loadOpenTrades() {
    const res = await fetch('/api/trades');
    if (!res.ok) return;
    const list = await res.json();
    openTradeTickers = new Set(list.map((t) => t.ticker));
  }

  async function loadConsiderations() {
    const res = await fetch('/api/considerations');
    if (!res.ok) return;
    const list = await res.json();
    consideredTickers = new Set(list.map((c) => c.ticker));
  }

  function openSheet(sheetName) {
    const rows = currentRecord.sheets[sheetName] || [];
    tableViewTitle.textContent = sheetName;
    tableBody.innerHTML = '';

    rows.forEach((row) => {
      const ticker = String(getField(row, ['Stock Tick', 'Ticker']) || '').trim();
      const name = getField(row, ['Stocks Name', 'Stock Name', 'Name']);
      const price = getField(row, ['Price']);
      const signal = getField(row, ['Bearish/Bullish', 'Signal']);
      const analysis = getField(row, ['Analysis']);
      const stock = { ticker: ticker.toUpperCase(), name, price, signal, analysis, sheetName };

      const tr = document.createElement('tr');
      tr.appendChild(makeConsiderCell(stock));
      tr.appendChild(makeCell(ticker, 'ticker-cell'));
      tr.appendChild(makeCell(name));
      tr.appendChild(makeCell(price));

      const signalTd = document.createElement('td');
      const signalSpan = document.createElement('span');
      signalSpan.className = signalClass(signal);
      signalSpan.textContent = signal ?? '';
      signalTd.appendChild(signalSpan);
      tr.appendChild(signalTd);

      tr.appendChild(makeCell(analysis, 'analysis-cell'));

      if (stock.ticker) {
        tr.classList.add('clickable-row');
        tr.addEventListener('click', (e) => {
          if (e.target.closest('.star-cell')) return;
          showStockModal(stock);
        });
      }

      tableBody.appendChild(tr);
    });

    showView(tableView);
  }

  async function showStockModal(stock) {
    const result = await window.openInfoModal({
      title: stock.ticker,
      rows: [
        { label: 'Name', value: stock.name },
        { label: 'Price', value: stock.price },
        { label: 'Signal', value: stock.signal, className: signalClass(stock.signal) },
        { label: 'Analysis', value: stock.analysis },
      ],
    });
    if (result === 'chart') openTradingView(stock.ticker);
  }

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, (c) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    }[c]));
  }

  async function handleFileUpload(file) {
    const formData = new FormData();
    formData.append('file', file);

    uploadStatus.textContent = 'Uploading...';
    uploadStatus.className = 'upload-status';

    try {
      const res = await fetch('/api/uploads', { method: 'POST', body: formData });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Upload failed');

      uploadStatus.textContent = `Uploaded ${data.fileName}`;
      uploadStatus.className = 'upload-status success';
      await fetchUploads();
      showView(listView);
    } catch (err) {
      uploadStatus.textContent = err.message;
      uploadStatus.className = 'upload-status error';
    }
  }

  fileInput.addEventListener('change', () => {
    const file = fileInput.files[0];
    if (file) handleFileUpload(file);
    fileInput.value = '';
  });

  backToList.addEventListener('click', () => showView(listView));
  backToSheets.addEventListener('click', () => showView(sheetView));

  Promise.all([fetchUploads(), loadOpenTrades(), loadConsiderations()]).catch(() => {
    emptyMessage.textContent = 'Could not load uploads. Please refresh the page.';
    emptyMessage.hidden = false;
  });
})();
