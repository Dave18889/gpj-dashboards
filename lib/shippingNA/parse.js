// Parsing logic for the "Gartner NA Shipping Estimates" sheet. A single
// flat table: a header row (found dynamically by matching "Conference" in
// some column, not a fixed position), one row per conference code, ending
// at a "TOTAL" row (used only as a sanity check — the real total is
// recomputed from the itemized rows, same defensive approach used
// elsewhere in this project since sheet-provided totals have proven
// unreliable before).

function normalizeHeader(h) {
  return (h || '').toString().replace(/\s+/g, ' ').trim();
}

function parseShipping(rows) {
  if (!rows || rows.length === 0) return { items: [], sheetTotal: null };

  const headerIdx = rows.findIndex((r) => r.some((c) => normalizeHeader(c) === 'Conference'));
  if (headerIdx < 0) return { items: [], sheetTotal: null };

  const header = rows[headerIdx].map(normalizeHeader);
  const col = (name) => header.indexOf(name);

  const confCol = col('Conference');
  const actual2025Col = col('2025 ACTUALS');
  const originalCol = col('Original Shipping Estimate');
  const updatedCol = col('Updated Shipping Estimate/Actual');
  const deltaCol = col('Delta');

  const toNum = (v) => (typeof v === 'number' ? v : null);

  const items = [];
  let sheetTotal = null;

  for (let i = headerIdx + 1; i < rows.length; i++) {
    const row = rows[i];
    if (!row || !row[confCol]) continue;
    const code = String(row[confCol]).trim();

    if (code.toUpperCase() === 'TOTAL') {
      sheetTotal = {
        actual2025: toNum(row[actual2025Col]),
        originalEstimate: toNum(row[originalCol]),
        updatedEstimate: toNum(row[updatedCol]),
        delta: toNum(row[deltaCol]),
      };
      continue;
    }

    items.push({
      code,
      actual2025: toNum(row[actual2025Col]),
      originalEstimate: toNum(row[originalCol]),
      updatedEstimate: toNum(row[updatedCol]),
      delta: toNum(row[deltaCol]),
    });
  }

  return { items, sheetTotal };
}

module.exports = { parseShipping };

// --- 2027 tab: one row per region + conference, with a header row
// containing "2027 Conference". Columns are matched by header name.
// Region TOTAL rows and the grand total are skipped — totals are
// recomputed on the dashboard from the itemized rows.
function parseShipping2027(rows) {
  if (!rows || rows.length === 0) return { items: [], inrToUsd: null };

  // Peg rate label sits somewhere in the top rows, with the rate in the next cell.
  let inrToUsd = null;
  rows.slice(0, 5).forEach((r) => {
    (r || []).forEach((c, i) => {
      if (/INR to USD/i.test(String(c || '')) && typeof r[i + 1] === 'number') inrToUsd = r[i + 1];
    });
  });

  const headerIdx = rows.findIndex((r) => (r || []).some((c) => normalizeHeader(c) === '2027 Conference'));
  if (headerIdx < 0) return { items: [], inrToUsd };
  const header = rows[headerIdx].map((h) => normalizeHeader(h).toLowerCase());
  const col = (name) => header.indexOf(name.toLowerCase());
  const c = {
    region: col('Region'),
    code: col('2027 Conference'),
    prevCode: col('2026 Conference'),
    prevShipping: col('2026 Shipping'),
    basis: col('2026 Basis'),
    estimate: col('2027 Estimate'),
    currency: col('Currency'),
    estimateUSD: col('2027 Estimate (USD)'),
    source: col('Source'),
  };
  const toNum = (v) => (typeof v === 'number' ? v : null);
  const toStr = (v) => (v === null || v === undefined ? '' : String(v).trim());

  const items = [];
  for (let i = headerIdx + 1; i < rows.length; i++) {
    const row = rows[i] || [];
    const region = toStr(row[c.region]).toUpperCase();
    const code = toStr(row[c.code]);
    if (!region || !code || /TOTAL/.test(region)) continue;
    items.push({
      region,
      code,
      prevCode: toStr(row[c.prevCode]) || null,
      prevShipping: toNum(row[c.prevShipping]),
      basis: toStr(row[c.basis]) || null,
      estimate: toNum(row[c.estimate]),
      currency: toStr(row[c.currency]) || 'USD',
      estimateUSD: toNum(row[c.estimateUSD]),
      source: toStr(row[c.source]) || null,
    });
  }
  return { items, inrToUsd };
}

module.exports.parseShipping2027 = parseShipping2027;
