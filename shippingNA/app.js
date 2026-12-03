const REFRESH_MS = 30 * 1000;
const DATA_URL = '/api/shippingNA/data';

document.getElementById('refreshBtn').addEventListener('click', loadAll);

let DATA = null;
let currentYear = location.hash === '#2027' ? '2027' : '2026';

function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

document.querySelectorAll('.year-tab').forEach((btn) => {
  btn.addEventListener('click', () => {
    currentYear = btn.dataset.year;
    history.replaceState(null, '', currentYear === '2027' ? '#2027' : '#2026');
    render();
  });
});

function setStatus(kind, text) {
  document.getElementById('liveDot').className = 'live-dot' + (kind === 'error' ? ' error' : '');
  document.getElementById('subtitleText').textContent = text;
}

function fmtMoney(n) {
  if (n === null || n === undefined) return '<span class="muted">—</span>';
  return '$' + Number(n).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function deltaCell(delta) {
  if (delta === null || delta === undefined) return '<td class="delta-cell muted">—</td>';
  const cls = delta > 0 ? 'over' : 'under';
  const sign = delta > 0 ? '+' : '';
  return `<td class="delta-cell ${cls}">${sign}${fmtMoney(delta)}</td>`;
}

function renderSummary(items, computedTotal) {
  const el = document.getElementById('summaryRow');
  const overCount = items.filter((i) => i.delta !== null && i.delta > 0).length;
  const underCount = items.filter((i) => i.delta !== null && i.delta < 0).length;
  const deltaClass = computedTotal.delta > 0 ? 'warn' : computedTotal.delta < 0 ? 'good' : '';

  el.innerHTML = `
    <div class="stat-card">
      <div class="stat-value">${fmtMoney(computedTotal.originalEstimate)}</div>
      <div class="stat-label">Total original estimate</div>
    </div>
    <div class="stat-card">
      <div class="stat-value">${fmtMoney(computedTotal.updatedEstimate)}</div>
      <div class="stat-label">Total updated estimate / actual</div>
    </div>
    <div class="stat-card">
      <div class="stat-value ${deltaClass}">${computedTotal.delta > 0 ? '+' : ''}${fmtMoney(computedTotal.delta)}</div>
      <div class="stat-label">Total delta</div>
    </div>
    <div class="stat-card">
      <div class="stat-value">${overCount} / ${underCount}</div>
      <div class="stat-label">Conferences over / under estimate</div>
    </div>
  `;
}

function renderTable(items, computedTotal) {
  const body = document.getElementById('shippingBody');
  if (!items || items.length === 0) {
    body.innerHTML = '<tr><td colspan="5" class="loading">No data found.</td></tr>';
    return;
  }

  const rows = items
    .map(
      (i) => `
    <tr>
      <td class="item-col">
        <span class="conf-code">${i.code}</span>
        ${i.name ? `<span class="conf-name">${i.name}</span>` : ''}
      </td>
      <td>${fmtMoney(i.actual2025)}</td>
      <td>${fmtMoney(i.originalEstimate)}</td>
      <td>${fmtMoney(i.updatedEstimate)}</td>
      ${deltaCell(i.delta)}
    </tr>`
    )
    .join('');

  const totalRow = `
    <tr class="total-row">
      <td class="item-col">Total</td>
      <td>${fmtMoney(computedTotal.actual2025)}</td>
      <td>${fmtMoney(computedTotal.originalEstimate)}</td>
      <td>${fmtMoney(computedTotal.updatedEstimate)}</td>
      ${deltaCell(computedTotal.delta)}
    </tr>`;

  body.innerHTML = rows + totalRow;
}

function computeTotal(items) {
  return items.reduce(
    (acc, i) => {
      if (i.actual2025 !== null) acc.actual2025 += i.actual2025;
      if (i.originalEstimate !== null) acc.originalEstimate += i.originalEstimate;
      if (i.updatedEstimate !== null) acc.updatedEstimate += i.updatedEstimate;
      if (i.delta !== null) acc.delta += i.delta;
      return acc;
    },
    { actual2025: 0, originalEstimate: 0, updatedEstimate: 0, delta: 0 }
  );
}

function render() {
  document.querySelectorAll('.year-tab').forEach((b) => b.classList.toggle('active', b.dataset.year === currentYear));
  document.getElementById('view2026').style.display = currentYear === '2026' ? 'block' : 'none';
  document.getElementById('view2027').style.display = currentYear === '2027' ? 'block' : 'none';
  if (!DATA) return;
  if (currentYear === '2027') {
    render2027(DATA.year2027 || { items: [] });
  } else {
    const items = DATA.items || [];
    const computedTotal = computeTotal(items);
    renderSummary(items, computedTotal);
    renderTable(items, computedTotal);
  }
}

// ---------- 2027 view
const REGION_LABEL = { NA: 'North America', INDIA: 'India' };
const SYMBOL = { USD: '$', INR: '\u20b9', GBP: '\u00a3', EUR: '\u20ac', AUD: 'A$', BRL: 'R$', JPY: '\u00a5' };

function fmtCur(n, cur, decimals) {
  if (n === null || n === undefined) return '<span class="muted">\u2014</span>';
  const d = decimals ?? (cur === 'USD' ? 2 : 0);
  return (SYMBOL[cur] || cur + ' ') + Number(n).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
}

function basisPill(basis) {
  if (!basis) return '<span class="muted">\u2014</span>';
  const b = basis.toLowerCase();
  const cls = b.startsWith('actual') ? 'actual' : b.startsWith('estimate') ? 'estimate' : 'none';
  return `<span class="basis-pill ${cls}">${esc(basis)}</span>`;
}

function render2027(year) {
  const items = year.items || [];
  const view = document.getElementById('view2027');
  const summary = document.getElementById('summaryRow');

  if (items.length === 0) {
    summary.innerHTML = '';
    view.innerHTML = `<div class="error-box">No 2027 data found${year.error ? ` \u2014 ${esc(year.error)}` : ''}. Check the sheet still has a tab named "2027" with a "2027 Conference" header.</div>`;
    return;
  }

  const regions = [...new Set(items.map((i) => i.region))];
  const byRegion = (r) => items.filter((i) => i.region === r);
  const sum = (arr, k) => arr.reduce((s, i) => s + (i[k] || 0), 0);
  const grandUSD = sum(items, 'estimateUSD');
  const fromActuals = items.filter((i) => (i.basis || '').toLowerCase().startsWith('actual')).length;

  const regionCards = regions.map((r) => {
    const rows = byRegion(r);
    const cur = rows[0].currency;
    const local = sum(rows, 'estimate');
    const usd = sum(rows, 'estimateUSD');
    return `
      <div class="stat-card">
        <div class="stat-value">${fmtCur(local, cur, 0)}</div>
        <div class="stat-label">${esc(REGION_LABEL[r] || r)} \u2014 ${rows.length} conferences</div>
        ${cur !== 'USD' ? `<div class="stat-sub">\u2248 ${fmtCur(usd, 'USD', 0)}</div>` : ''}
      </div>`;
  }).join('');

  summary.innerHTML = regionCards + `
    <div class="stat-card">
      <div class="stat-value">${fmtCur(grandUSD, 'USD', 0)}</div>
      <div class="stat-label">2027 total (USD)</div>
    </div>
    <div class="stat-card">
      <div class="stat-value">${fromActuals} / ${items.length}</div>
      <div class="stat-label">Estimates based on 2026 actuals</div>
    </div>`;

  view.innerHTML = regions.map((r) => {
    const rows = byRegion(r);
    const cur = rows[0].currency;
    const showUSD = cur !== 'USD';
    const totalLocal = sum(rows, 'estimate');
    const totalPrev = sum(rows, 'prevShipping');
    const body = rows.map((i) => {
      const diff = i.estimate !== null && i.prevShipping !== null ? i.estimate - i.prevShipping : null;
      const diffCell = diff === null
        ? '<td class="muted">\u2014</td>'
        : Math.abs(diff) < 0.005
          ? '<td class="muted">same</td>'
          : `<td class="delta-cell ${diff > 0 ? 'over' : 'under'}">${diff > 0 ? '+' : '\u2212'}${fmtCur(Math.abs(diff), cur)}</td>`;
      return `
        <tr>
          <td class="item-col">
            <span class="conf-code">${esc(i.code)}</span>
            ${i.name ? `<span class="conf-name">${esc(i.name)}</span>` : ''}
          </td>
          <td class="left">
            <span class="prev-code">${esc(i.prevCode || '')}</span>${basisPill(i.basis)}
            ${i.source ? `<span class="source-note">${esc(i.source)}</span>` : ''}
          </td>
          <td>${fmtCur(i.prevShipping, cur)}</td>
          <td><b>${fmtCur(i.estimate, cur)}</b></td>
          ${diffCell}
          ${showUSD ? `<td>${fmtCur(i.estimateUSD, 'USD')}</td>` : ''}
        </tr>`;
    }).join('');
    // Only compare rows that have both a 2026 figure and a 2027 estimate.
    const totalDiff = rows.reduce((s, i) => (i.estimate !== null && i.prevShipping !== null ? s + i.estimate - i.prevShipping : s), 0);
    return `
      <div class="region-heading">${esc(REGION_LABEL[r] || r)}<span class="sub">${rows.length} conferences \u00b7 ${cur}</span></div>
      <div class="table-scroll">
        <table>
          <thead><tr>
            <th class="item-col">2027 Conference</th>
            <th class="item-col">Based on (2026)</th>
            <th>2026 Shipping</th>
            <th>2027 Estimate</th>
            <th>vs 2026</th>
            ${showUSD ? '<th>2027 (USD)</th>' : ''}
          </tr></thead>
          <tbody>
            ${body}
            <tr class="total-row">
              <td class="item-col">Total</td>
              <td></td>
              <td>${fmtCur(totalPrev, cur)}</td>
              <td>${fmtCur(totalLocal, cur)}</td>
              ${Math.abs(totalDiff) < 0.005 ? '<td class="muted">same</td>' : `<td class="delta-cell ${totalDiff > 0 ? 'over' : 'under'}">${totalDiff > 0 ? '+' : '\u2212'}${fmtCur(Math.abs(totalDiff), cur)}</td>`}
              ${showUSD ? `<td>${fmtCur(sum(rows, 'estimateUSD'), 'USD')}</td>` : ''}
            </tr>
          </tbody>
        </table>
      </div>`;
  }).join('');
}

async function loadAll() {
  setStatus('', 'Loading latest data\u2026');
  try {
    const res = await fetch(DATA_URL);
    const json = await res.json();
    if (!res.ok) {
      throw new Error(json.error || `HTTP ${res.status}`);
    }

    DATA = json;
    render();

    const time = new Date(json.updatedAt || Date.now()).toLocaleTimeString();
    setStatus('live', `Live \u00b7 updated ${time}`);
  } catch (err) {
    console.error(err);
    setStatus('error', `Could not load data \u2014 ${err.message}`);
    document.getElementById('shippingBody').innerHTML =
      `<tr><td colspan="5"><div class="error-box">Couldn't load data: ${err.message}. Check the deployment's environment variables and that the sheet is shared appropriately.</div></td></tr>`;
  }
}

loadAll();
setInterval(loadAll, REFRESH_MS);
