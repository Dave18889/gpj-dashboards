// Parsing logic for the 2027 Stock Tracker sheet.
//
// Layout: one tab, header row starting "STATUS", then every region stacked
// underneath. Each region has a coloured region-header row (region only, no
// supplier), then one row per supplier + item, with "Total" rows after each
// supplier and a "Summary" supplier block at the end of the region.
// Columns are looked up by header name, so they can be reordered or added
// to in the sheet without breaking this.

const norm = (h) => (h || '').toString().replace(/\s+/g, ' ').trim().toLowerCase();
const toNum = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const toStr = (v) => (v === null || v === undefined ? '' : String(v).trim());

function parseTracker(rows) {
  if (!rows || rows.length === 0) return [];
  const headerIdx = rows.findIndex((r) => norm(r && r[0]) === 'status');
  if (headerIdx < 0) return [];
  const header = rows[headerIdx].map(norm);
  const col = (...names) => {
    for (const n of names) {
      const i = header.indexOf(n);
      if (i >= 0) return i;
    }
    return -1;
  };

  const c = {
    status: col('status'),
    year: col('year'),
    region: col('region'),
    supplier: col('supplier'),
    item: col('item'),
    forecastQty: col('forecast quantity'),
    remaining: col('remaining stock'),
    unitPrice: col('forecast unit price'),
    forecastTotal: col('forecast total'),
    invoiceCurrency: col('invoice currency'),
    pegTotal: col('forecast total at peg rate'),
    regionCurrency: col('region currency'),
    notes: col('notes'),
  };
  const get = (row, key) => (c[key] >= 0 ? row[c[key]] : undefined);

  const out = [];
  for (let i = headerIdx + 1; i < rows.length; i++) {
    const row = rows[i] || [];
    const region = toStr(get(row, 'region'));
    const supplier = toStr(get(row, 'supplier'));
    const item = toStr(get(row, 'item'));
    if (!region || !supplier || !item) continue; // region header rows / spacer rows
    if (supplier.toLowerCase() === 'summary') continue; // region summary rows
    if (/^(total|net total|gross total|tax)\b/i.test(item)) continue; // subtotal / tax rows

    out.push({
      region: region.toUpperCase(),
      supplier,
      item,
      status: toStr(get(row, 'status')) || null,
      forecastQty: toNum(get(row, 'forecastQty')),
      remainingStock: toNum(get(row, 'remaining')),
      unitPrice: toNum(get(row, 'unitPrice')),
      forecastTotal: toNum(get(row, 'forecastTotal')),
      invoiceCurrency: toStr(get(row, 'invoiceCurrency')) || null,
      regionCurrency: toStr(get(row, 'regionCurrency')) || null,
      notes: toStr(get(row, 'notes')) || null,
    });
  }
  return out;
}

// Peg rates tab: rows of [currency code, "XXX to USD", rate].
function parsePegRates(rows) {
  const rates = {};
  (rows || []).forEach((r) => {
    const code = toStr(r && r[0]).toUpperCase();
    const rate = toNum(r && r[2]);
    if (/^[A-Z]{3}$/.test(code) && rate) rates[code] = rate;
  });
  if (!rates.USD) rates.USD = 1;
  return rates;
}

module.exports = { parseTracker, parsePegRates };
