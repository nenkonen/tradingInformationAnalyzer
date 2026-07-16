(() => {
  const table = document.getElementById('consideration-table');
  const tbody = document.getElementById('consideration-table-body');
  const emptyMessage = document.getElementById('empty-message');

  let openTradeTickers = new Set();

  function signalClass(value) {
    const v = String(value || '').toLowerCase();
    if (v.includes('bearish')) return v.includes('slightly') ? 'signal slightly-bearish' : 'signal bearish';
    if (v.includes('bullish')) return v.includes('slightly') ? 'signal slightly-bullish' : 'signal bullish';
    return 'signal neutral';
  }

  function makeCell(value, className) {
    const td = document.createElement('td');
    if (className) td.className = className;
    td.textContent = value ?? '';
    return td;
  }

  function openTradingView(ticker) {
    if (!ticker) return;
    const url = `https://www.tradingview.com/chart/?symbol=${encodeURIComponent(ticker)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  }

  function makeStarCell(stock) {
    const td = document.createElement('td');
    td.className = 'star-cell';

    const btn = document.createElement('button');
    btn.type = 'button';
    const isOpen = !!stock.ticker && openTradeTickers.has(stock.ticker);
    btn.className = 'star-toggle' + (isOpen ? ' starred' : '');
    btn.textContent = '★';
    btn.disabled = !stock.ticker || isOpen;
    btn.title = !stock.ticker
      ? 'No ticker to trade'
      : isOpen
        ? 'Open trade — close it from Current Trades'
        : 'Open a trade for this stock';
    btn.stockData = stock;

    td.appendChild(btn);
    return td;
  }

  async function openNewTrade(btn, tr) {
    const stock = btn.stockData;
    const values = await window.openFormModal({
      title: `New trade — ${stock.ticker}`,
      fields: [
        { name: 'direction', label: 'Direction', type: 'select', options: ['Long', 'Short'] },
        { name: 'entryPrice', label: 'Entry price', type: 'number', step: '0.01', min: '0' },
      ],
      okLabel: 'OK',
    });
    if (!values) return;

    btn.disabled = true;
    try {
      const res = await fetch('/api/trades', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...stock, direction: values.direction, entryPrice: values.entryPrice }),
      });
      if (!res.ok) throw new Error('Failed to open trade');
      openTradeTickers.add(stock.ticker);

      await fetch(`/api/considerations/${encodeURIComponent(stock.ticker)}`, { method: 'DELETE' });
      tr.remove();
      updateEmptyState();
    } catch (err) {
      console.error(err);
      btn.disabled = false;
    }
  }

  tbody.addEventListener('click', (e) => {
    const btn = e.target.closest('.star-toggle');
    if (!btn || btn.disabled) return;
    openNewTrade(btn, btn.closest('tr'));
  });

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

  function renderRow(stock) {
    const tr = document.createElement('tr');
    tr.appendChild(makeStarCell(stock));
    tr.appendChild(makeCell(stock.ticker, 'ticker-cell'));
    tr.appendChild(makeCell(stock.name));
    tr.appendChild(makeCell(stock.price));

    const signalTd = document.createElement('td');
    const signalSpan = document.createElement('span');
    signalSpan.className = signalClass(stock.signal);
    signalSpan.textContent = stock.signal ?? '';
    signalTd.appendChild(signalSpan);
    tr.appendChild(signalTd);

    tr.appendChild(makeCell(stock.analysis, 'analysis-cell'));

    if (stock.ticker) {
      tr.classList.add('clickable-row');
      tr.addEventListener('click', (e) => {
        if (e.target.closest('.star-cell')) return;
        showStockModal(stock);
      });
    }

    return tr;
  }

  function updateEmptyState() {
    const hasRows = tbody.children.length > 0;
    table.hidden = !hasRows;
    emptyMessage.hidden = hasRows;
  }

  async function loadOpenTrades() {
    const res = await fetch('/api/trades');
    if (!res.ok) return;
    const list = await res.json();
    openTradeTickers = new Set(list.map((t) => t.ticker));
  }

  async function loadConsiderations() {
    try {
      const res = await fetch('/api/considerations');
      if (!res.ok) throw new Error('Failed to load considerations');
      const list = await res.json();
      tbody.innerHTML = '';
      list.forEach((stock) => tbody.appendChild(renderRow(stock)));
      updateEmptyState();
    } catch (err) {
      table.hidden = true;
      emptyMessage.textContent = 'Could not load Trade Consideration list. Please refresh the page.';
      emptyMessage.hidden = false;
    }
  }

  loadOpenTrades().then(loadConsiderations);
})();
