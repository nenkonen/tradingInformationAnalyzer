(() => {
  const table = document.getElementById('history-table');
  const tbody = document.getElementById('history-table-body');
  const emptyMessage = document.getElementById('empty-message');

  const dateFormatter = new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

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
    tr.appendChild(makeCell(trade.closedPrice));

    const resultTd = document.createElement('td');
    const resultSpan = document.createElement('span');
    const isPositive = Number(trade.resultPercent) >= 0;
    resultSpan.className = 'result-percent ' + (isPositive ? 'positive' : 'negative');
    resultSpan.textContent = `${isPositive ? '+' : ''}${trade.resultPercent}%`;
    resultTd.appendChild(resultSpan);
    tr.appendChild(resultTd);

    tr.appendChild(makeCell(trade.closedAt ? dateFormatter.format(new Date(trade.closedAt)) : ''));

    if (trade.ticker) {
      tr.classList.add('clickable-row');
      tr.addEventListener('click', () => showHistoryModal(trade));
    }

    return tr;
  }

  async function showHistoryModal(trade) {
    const isPositive = Number(trade.resultPercent) >= 0;
    const result = await window.openInfoModal({
      title: trade.ticker,
      rows: [
        { label: 'Name', value: trade.name },
        { label: 'Direction', value: trade.direction, className: directionClass(trade.direction) },
        { label: 'Entry Price', value: trade.entryPrice },
        { label: 'Closed Price', value: trade.closedPrice },
        {
          label: 'Result',
          value: `${isPositive ? '+' : ''}${trade.resultPercent}%`,
          className: 'result-percent ' + (isPositive ? 'positive' : 'negative'),
        },
        { label: 'Closed', value: trade.closedAt ? dateFormatter.format(new Date(trade.closedAt)) : '' },
      ],
    });
    if (result === 'chart') openTradingView(trade.ticker);
  }

  function updateEmptyState() {
    const hasRows = tbody.children.length > 0;
    table.hidden = !hasRows;
    emptyMessage.hidden = hasRows;
  }

  async function loadHistory() {
    try {
      const res = await fetch('/api/trade-history');
      if (!res.ok) throw new Error('Failed to load trade history');
      const list = await res.json();
      tbody.innerHTML = '';
      list.forEach((trade) => tbody.appendChild(renderRow(trade)));
      updateEmptyState();
    } catch (err) {
      table.hidden = true;
      emptyMessage.textContent = 'Could not load trade history. Please refresh the page.';
      emptyMessage.hidden = false;
    }
  }

  loadHistory();
})();
