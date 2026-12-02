const DATA_URL = '/api/stock2027/data';
const REFRESH_MS = 60 * 1000;
const OVERAGE_KEY = 'gpj_stock2027_badge_overage_pct';
const DEFAULT_OVERAGE = 10;

// Sheet region name -> tab label, in the same order as the T&E dashboards.
const REGION_ORDER = ['NA', 'BRAZIL', 'EMEA', 'INDIA', 'APAC', 'JAPAN'];
const REGION_LABEL = { BRAZIL: 'LATAM' };
const ITEMS_TAB = '__ITEMS__';

const CURRENCY_SYMBOL = { USD: '$', GBP: '£', AUD: 'A$', INR: '₹', EUR: '€', BRL: 'R$', JPY: '¥' };

let ITEMS = [];
let PEG = { USD: 1 };
let REGIONS = [];
let currentTab = null;
let showUSD = false;
let overagePct = loadOverage();

const $ = (id) => document.getElementById(id);

// ---------- helpers
function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}
function regionLabel(r) { return REGION_LABEL[r] || r; }
function fmtInt(n) {
  if (n === null || n === undefined || Number.isNaN(n)) return '<span class="muted">—</span>';
  return Math.round(n).toLocaleString('en-US');
}
function fmtMoney(n, code, decimals = 0) {
  if (n === null || n === undefined || Number.isNaN(n)) return '<span class="muted">—</span>';
  const sym = CURRENCY_SYMBOL[code] || (code ? code + ' ' : '');
  return sym + n.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}
function loadOverage() {
  try {
    const v = parseFloat(localStorage.getItem(OVERAGE_KEY));
    return Number.isFinite(v) && v >= 0 ? v : DEFAULT_OVERAGE;
  } catch (e) {
    return DEFAULT_OVERAGE;
  }
}
function saveOverage(v) {
  try { localStorage.setItem(OVERAGE_KEY, String(v)); } catch (e) { /* storage unavailable — just won't persist */ }
}

function isBadge(item) { return /hard card|badge/i.test(item); }
function isNLR(row) { return (row.status || '').toLowerCase() === 'no longer required'; }
function statusClass(s) { return (s || '').toLowerCase().replace(/\s+/g, '-'); }

// Convert an amount from one currency to another via the sheet's X-to-USD peg rates.
function convert(amount, from, to) {
  if (amount === null || amount === undefined) return null;
  if (!from || !to || from === to) return amount;
  const rf = PEG[from], rt = PEG[to];
  if (!rf || !rt) return null;
  return (amount * rf) / rt;
}

// The core calculation for one sheet row.
function compute(row) {
  const badge = isBadge(row.item);
  const overage = badge ? overagePct / 100 : 0;
  const forecast = row.forecastQty;
  const withOverage = forecast === null ? null : Math.ceil(forecast * (1 + overage) - 1e-9);
  const overageQty = forecast === null ? null : withOverage - forecast;
  const remaining = row.remainingStock;
  const required = withOverage === null ? null : Math.max(0, withOverage - (remaining || 0));

  // Order cost in the invoice currency: total required × unit price. Rows with no
  // quantity (e.g. a lump-sum shipping line) fall back to the sheet's own total.
  let invoiceCost = null;
  if (required !== null && row.unitPrice !== null) invoiceCost = required * row.unitPrice;
  else if (forecast === null && row.forecastTotal) invoiceCost = row.forecastTotal;

  const inv = row.invoiceCurrency || row.regionCurrency;
  const displayCurrency = showUSD ? 'USD' : row.regionCurrency;
  const cost = invoiceCost === null ? null : convert(invoiceCost, inv, displayCurrency);
  return { ...row, badge, overagePctApplied: badge ? overagePct : 0, withOverage, overageQty, required, cost, displayCurrency, nlr: isNLR(row) };
}

function regionCurrency(region) {
  if (showUSD) return 'USD';
  const r = ITEMS.find((i) => i.region === region && i.regionCurrency);
  return r ? r.regionCurrency : 'USD';
}

// ---------- data
async function loadData() {
  try {
    const res = await fetch(DATA_URL);
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
    ITEMS = json.items || [];
    PEG = json.pegRates || { USD: 1 };
    REGIONS = REGION_ORDER.filter((r) => ITEMS.some((i) => i.region === r))
      .concat([...new Set(ITEMS.map((i) => i.region))].filter((r) => !REGION_ORDER.includes(r)));
    if (!currentTab) currentTab = REGIONS[0];
    $('liveDot').className = 'live-dot';
    $('subtitleText').textContent =
      `${REGIONS.length} regions · ${ITEMS.length} item lines · updated ${new Date(json.updatedAt || Date.now()).toLocaleTimeString()}`;
    renderAll();
  } catch (err) {
    $('liveDot').className = 'live-dot error';
    $('subtitleText').textContent = `Could not load live data — ${err.message}`;
    console.error(err);
  }
}

// ---------- rendering
function renderAll() {
  renderTabs();
  renderPresets();
  if (currentTab === ITEMS_TAB) renderItemsView();
  else renderRegionView(currentTab);
}

function renderTabs() {
  const el = $('tabs');
  el.innerHTML = '';
  REGIONS.concat([ITEMS_TAB]).forEach((r) => {
    const btn = document.createElement('button');
    btn.className = 'tab' + (r === currentTab ? ' active' : '');
    if (r === ITEMS_TAB) {
      btn.innerHTML = 'All Items';
    } else {
      const n = ITEMS.filter((i) => i.region === r && !isNLR(i) && i.item !== 'Shipping').length;
      btn.innerHTML = `${esc(regionLabel(r))} <span class="count">${n}</span>`;
    }
    btn.onclick = () => { currentTab = r; $('searchInput').value = ''; renderAll(); };
    el.appendChild(btn);
  });
}

function renderPresets() {
  const el = $('overagePresets');
  el.innerHTML = '';
  [0, 5, 10, 15, 20].forEach((p) => {
    const b = document.createElement('button');
    b.textContent = p + '%';
    b.className = p === overagePct ? 'active' : '';
    b.onclick = () => setOverage(p);
    el.appendChild(b);
  });
  if (document.activeElement !== $('overageInput')) $('overageInput').value = overagePct;
}

function setOverage(v) {
  overagePct = Math.max(0, Math.min(200, v));
  saveOverage(overagePct);
  renderAll();
}

function filterTerm() { return $('searchInput').value.trim().toLowerCase(); }
function matches(row, term) {
  return !term || row.item.toLowerCase().includes(term) || row.supplier.toLowerCase().includes(term) || (row.status || '').toLowerCase().includes(term);
}

function statCards(cards) {
  $('summary').innerHTML = cards.map((c) => `
    <div class="stat-card">
      <div class="stat-value">${c.value}</div>
      <div class="stat-label">${c.label}</div>
    </div>`).join('');
}

function renderRegionView(region) {
  const term = filterTerm();
  const all = ITEMS.filter((i) => i.region === region).map(compute);
  const live = all.filter((r) => !r.nlr);
  const cur = regionCurrency(region);
  const badges = live.filter((r) => r.badge);
  const sum = (arr, k) => arr.reduce((s, r) => s + (r[k] || 0), 0);
  const toOrder = live.filter((r) => r.item !== 'Shipping' && (r.required || 0) > 0 && (r.status || '').toLowerCase() !== 'ordered').length;

  statCards([
    { value: fmtInt(sum(badges, 'forecastQty')), label: 'Badges — attendee forecast' },
    { value: fmtInt(sum(badges, 'required')), label: `Badges — total required (${overagePct}% overage)` },
    { value: fmtMoney(sum(live, 'cost'), cur), label: `Order cost (${cur})` },
    { value: toOrder, label: 'Item lines still to order' },
  ]);

  const shown = all.filter((r) => matches(r, term));
  const suppliers = [...new Set(shown.map((r) => r.supplier))];
  const content = $('content');
  content.innerHTML = '';
  const list = document.createElement('div');
  list.className = 'supplier-list';

  suppliers.forEach((sup) => {
    const rows = shown.filter((r) => r.supplier === sup);
    const liveRows = rows.filter((r) => !r.nlr);
    const card = document.createElement('div');
    card.className = 'supplier-card';
    const supCost = sum(liveRows, 'cost');
    card.innerHTML = `
      <div class="supplier-head">
        <div class="supplier-name">${esc(sup)}</div>
        <div class="supplier-meta">${liveRows.length} line${liveRows.length === 1 ? '' : 's'} · <b>${fmtMoney(supCost, cur)}</b> order cost</div>
      </div>
      <div class="table-scroll">
        <table>
          <thead><tr>
            <th>Item</th><th>Status</th>
            <th class="num">Forecast</th><th class="num">Overage</th><th class="num">Remaining</th>
            <th class="num req">Total required</th><th class="num">Unit price</th><th class="num">Order cost</th>
          </tr></thead>
          <tbody>
            ${rows.map((r) => `
              <tr class="${r.nlr ? 'nlr' : ''}">
                <td>${esc(r.item)}${r.badge ? '<span class="badge-tag">Badge</span>' : ''}</td>
                <td>${r.status ? `<span class="status-pill ${statusClass(r.status)}">${esc(r.status)}</span>` : '<span class="muted">—</span>'}</td>
                <td class="num">${fmtInt(r.forecastQty)}</td>
                <td class="num over">${r.badge && r.forecastQty !== null ? `+${fmtInt(r.overageQty)} <span class="muted">(${r.overagePctApplied}%)</span>` : '<span class="muted">—</span>'}</td>
                <td class="num">${fmtInt(r.remainingStock)}</td>
                <td class="num req">${fmtInt(r.required)}</td>
                <td class="num">${r.unitPrice === null ? '<span class="muted">—</span>' : fmtMoney(r.unitPrice, r.invoiceCurrency || r.regionCurrency, 2)}</td>
                <td class="num">${r.nlr ? '<span class="muted">—</span>' : fmtMoney(r.cost, r.displayCurrency)}</td>
              </tr>`).join('')}
            <tr class="total-row">
              <td colspan="7">Total</td>
              <td class="num">${fmtMoney(supCost, cur)}</td>
            </tr>
          </tbody>
        </table>
      </div>`;
    list.appendChild(card);
  });
  content.appendChild(list);

  $('emptyState').style.display = shown.length === 0 ? 'block' : 'none';
  $('resultCount').textContent = `${shown.length} of ${all.length} lines`;
}

// Item categories for the all-regions roll-up, in display order.
function itemGroup(item) {
  if (isBadge(item)) return 'Badges';
  if (/lanyard|wristband/i.test(item)) return 'Lanyards & wristbands';
  if (/^canon/i.test(item)) return 'Canon printer consumables';
  if (/swiftcolor|printer|maintenance|print head|blade|saturation/i.test(item)) return 'SwiftColor printer consumables';
  return 'Other';
}
const GROUP_ORDER = ['Badges', 'SwiftColor printer consumables', 'Canon printer consumables', 'Lanyards & wristbands', 'Other'];

function buildItemRollup() {
  const rows = ITEMS.filter((i) => !isNLR(i) && i.item !== 'Shipping').map(compute);
  const map = new Map();
  rows.forEach((r) => {
    if (!map.has(r.item)) map.set(r.item, { item: r.item, group: itemGroup(r.item), byRegion: {}, forecast: 0, remaining: 0, required: 0 });
    const g = map.get(r.item);
    if (r.required !== null) g.byRegion[r.region] = (g.byRegion[r.region] || 0) + r.required;
    g.forecast += r.forecastQty || 0;
    g.remaining += r.remainingStock || 0;
    g.required += r.required || 0;
  });
  return [...map.values()].sort((a, b) =>
    GROUP_ORDER.indexOf(a.group) - GROUP_ORDER.indexOf(b.group) || a.item.localeCompare(b.item));
}

function renderItemsView() {
  const term = filterTerm();
  const all = buildItemRollup();
  const shown = all.filter((g) => !term || g.item.toLowerCase().includes(term) || g.group.toLowerCase().includes(term));
  const badges = all.filter((g) => g.group === 'Badges');
  const totalCostUSD = ITEMS.filter((i) => !isNLR(i)).map(compute)
    .reduce((s, r) => s + ((showUSD ? r.cost : convert(r.cost, r.displayCurrency, 'USD')) || 0), 0);

  statCards([
    { value: fmtInt(badges.reduce((s, g) => s + g.forecast, 0)), label: 'Badges — attendee forecast (all regions)' },
    { value: fmtInt(badges.reduce((s, g) => s + g.required, 0)), label: `Badges — total required (${overagePct}% overage)` },
    { value: fmtMoney(totalCostUSD, 'USD'), label: 'Global order cost (USD, incl. shipping)' },
    { value: all.length, label: 'Distinct items' },
  ]);

  let lastGroup = null;
  const colCount = REGIONS.length + 4;
  const body = shown.map((g) => {
    let groupRow = '';
    if (g.group !== lastGroup) {
      lastGroup = g.group;
      groupRow = `<tr class="group-row"><td colspan="${colCount}">${esc(g.group)}</td></tr>`;
    }
    return groupRow + `
      <tr>
        <td>${esc(g.item)}</td>
        ${REGIONS.map((r) => `<td class="num">${g.byRegion[r] === undefined ? '<span class="muted">—</span>' : fmtInt(g.byRegion[r])}</td>`).join('')}
        <td class="num">${fmtInt(g.forecast)}</td>
        <td class="num">${fmtInt(g.remaining)}</td>
        <td class="num req">${fmtInt(g.required)}</td>
      </tr>`;
  }).join('');

  $('content').innerHTML = `
    <div class="supplier-card">
      <div class="supplier-head">
        <div class="supplier-name">Total required for order, by region</div>
        <div class="supplier-meta">Badge rows include the <b>${overagePct}%</b> overage</div>
      </div>
      <div class="table-scroll">
        <table class="items-table">
          <thead><tr>
            <th>Item</th>
            ${REGIONS.map((r) => `<th class="num">${esc(regionLabel(r))}</th>`).join('')}
            <th class="num">Forecast</th><th class="num">Remaining</th><th class="num req">Total required</th>
          </tr></thead>
          <tbody>${body}</tbody>
        </table>
      </div>
    </div>`;

  $('emptyState').style.display = shown.length === 0 ? 'block' : 'none';
  $('resultCount').textContent = `${shown.length} of ${all.length} items`;
}

// ---------- CSV export
function downloadCSV(filename, headers, rows) {
  const escCsv = (v) => {
    const s = v === null || v === undefined ? '' : String(v);
    return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  const lines = [headers.map(escCsv).join(',')].concat(rows.map((r) => r.map(escCsv).join(',')));
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

$('exportBtn').onclick = () => {
  if (currentTab === ITEMS_TAB) {
    const all = buildItemRollup();
    downloadCSV(`stock-2027-all-items-${overagePct}pct-overage.csv`,
      ['Group', 'Item', ...REGIONS.map((r) => `${regionLabel(r)} required`), 'Forecast', 'Remaining', 'Total required'],
      all.map((g) => [g.group, g.item, ...REGIONS.map((r) => g.byRegion[r] ?? ''), g.forecast, g.remaining, g.required]));
  } else {
    const rows = ITEMS.filter((i) => i.region === currentTab).map(compute);
    downloadCSV(`stock-2027-${regionLabel(currentTab)}-${overagePct}pct-overage.csv`,
      ['Region', 'Supplier', 'Item', 'Status', 'Forecast', 'Overage %', 'Overage qty', 'Remaining', 'Total required', 'Unit price', 'Invoice currency', 'Order cost', 'Cost currency'],
      rows.map((r) => [regionLabel(r.region), r.supplier, r.item, r.status || '', r.forecastQty ?? '', r.overagePctApplied,
        r.overageQty ?? '', r.remainingStock ?? '', r.required ?? '', r.unitPrice ?? '', r.invoiceCurrency || '',
        r.nlr || r.cost === null ? '' : Math.round(r.cost * 100) / 100, r.displayCurrency || '']));
  }
};

// ---------- controls
$('overageInput').addEventListener('input', (e) => {
  const v = parseFloat(e.target.value);
  if (Number.isFinite(v)) setOverage(v);
});
$('searchInput').addEventListener('input', renderAll);
$('refreshBtn').onclick = loadData;
$('usdToggle').onclick = () => {
  showUSD = !showUSD;
  $('usdToggle').classList.toggle('active', showUSD);
  $('usdToggle').textContent = showUSD ? 'Show native currencies' : 'Show in USD';
  renderAll();
};

loadData();
setInterval(loadData, REFRESH_MS);
