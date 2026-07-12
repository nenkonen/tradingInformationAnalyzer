(() => {
  const table = document.getElementById('current-trades-table');
  const tbody = document.getElementById('current-trades-body');
  const emptyMessage = document.getElementById('empty-message');

  const dateFormatter = new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  function formatOpenedAt(openedAt) {
    return openedAt ? dateFormatter.format(new Date(openedAt)) : '';
  }

  function signalClass(value) {
    const v = String(value || '').toLowerCase();
    if (v.includes('bearish')) return v.includes('slightly') ? 'signal slightly-bearish' : 'signal bearish';
    if (v.includes('bullish')) return v.includes('slightly') ? 'signal slightly-bullish' : 'signal bullish';
    return 'signal neutral';
  }

  function directionClass(direction) {
    return 'direction-badge ' + (String(direction).toLowerCase() === 'short' ? 'short' : 'long');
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

  async function closeTrade(trade, tr, btn) {
    const values = await window.openFormModal({
      title: `Close trade — ${trade.ticker}`,
      fields: [{ name: 'closedPrice', label: 'Closed price', type: 'number', step: '0.01', min: '0' }],
      okLabel: 'OK',
    });
    if (!values) return;

    btn.disabled = true;
    try {
      const res = await fetch(`/api/trades/${encodeURIComponent(trade.ticker)}/close`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ closedPrice: values.closedPrice }),
      });
      if (!res.ok) throw new Error('Failed to close trade');
      tr.remove();
      updateEmptyState();
    } catch (err) {
      console.error(err);
      btn.disabled = false;
    }
  }

  function renderRow(trade) {
    const tr = document.createElement('tr');

    tr.appendChild(makeCell(trade.ticker, 'ticker-cell'));
    tr.appendChild(makeCell(trade.name));

    const directionTd = document.createElement('td');
    const directionSpan = document.createElement('span');
    directionSpan.className = directionClass(trade.direction);
    directionSpan.textContent = trade.direction || '';
    directionTd.appendChild(directionSpan);
    tr.appendChild(directionTd);

    tr.appendChild(makeCell(trade.entryPrice));
    tr.appendChild(makeCell(formatOpenedAt(trade.openedAt)));

    const signalTd = document.createElement('td');
    const signalSpan = document.createElement('span');
    signalSpan.className = signalClass(trade.signal);
    signalSpan.textContent = trade.signal || '';
    signalTd.appendChild(signalSpan);
    tr.appendChild(signalTd);

    tr.appendChild(makeCell(trade.analysis, 'analysis-cell'));

    const actionTd = document.createElement('td');
    actionTd.className = 'action-cell';
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'close-trade-btn';
    closeBtn.textContent = 'Close Trade';
    closeBtn.addEventListener('click', () => closeTrade(trade, tr, closeBtn));
    actionTd.appendChild(closeBtn);
    tr.appendChild(actionTd);

    if (trade.ticker) {
      tr.classList.add('clickable-row');
      tr.addEventListener('click', (e) => {
        if (e.target.closest('.action-cell')) return;
        showTradeModal(trade);
      });
    }

    return tr;
  }

  async function showTradeModal(trade) {
    const result = await window.openInfoModal({
      title: trade.ticker,
      rows: [
        { label: 'Name', value: trade.name },
        { label: 'Direction', value: trade.direction, className: directionClass(trade.direction) },
        { label: 'Entry Price', value: trade.entryPrice },
        { label: 'Opened', value: formatOpenedAt(trade.openedAt) },
        { label: 'Signal', value: trade.signal, className: signalClass(trade.signal) },
        { label: 'Analysis', value: trade.analysis },
      ],
    });
    if (result === 'chart') openTradingView(trade.ticker);
  }

  function updateEmptyState() {
    const hasRows = tbody.children.length > 0;
    table.hidden = !hasRows;
    emptyMessage.hidden = hasRows;
  }

  async function loadOpenTrades() {
    try {
      const res = await fetch('/api/trades');
      if (!res.ok) throw new Error('Failed to load open trades');
      const list = await res.json();
      tbody.innerHTML = '';
      list.forEach((trade) => tbody.appendChild(renderRow(trade)));
      updateEmptyState();
    } catch (err) {
      table.hidden = true;
      emptyMessage.textContent = 'Could not load open trades. Please refresh the page.';
      emptyMessage.hidden = false;
    }
  }

  loadOpenTrades();
})();
