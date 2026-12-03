const { fetchRows, fetchRows2027 } = require('../../lib/shippingNA/sheets');
const { parseShipping, parseShipping2027 } = require('../../lib/shippingNA/parse');

// Best-effort lookup of full conference names from a T&E Forecast sheet's
// regional tabs. Every conference there is written as "Full name (CODE)",
// so any cell matching that pattern gives a code -> name pair. If the fetch
// fails for any reason, the shipping data still renders with just the codes —
// this is a nice-to-have enrichment, not a dependency.
async function fetchConferenceNames(spreadsheetId, tabs) {
  const API_KEY = process.env.GOOGLE_API_KEY;
  if (!API_KEY || !spreadsheetId) return {};
  try {
    const ranges = tabs.map((t) => `ranges=${encodeURIComponent(`'${t}'!A1:N500`)}`).join('&');
    const url = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values:batchGet?${ranges}&valueRenderOption=UNFORMATTED_VALUE&key=${API_KEY}`;
    const res = await fetch(url);
    if (!res.ok) return {};
    const json = await res.json();
    const nameByCode = {};
    (json.valueRanges || []).forEach((vr) => {
      (vr.values || []).forEach((row) => {
        (row || []).forEach((cell) => {
          const m = /^(.{4,}?)\s*\(([A-Za-z0-9]{3,12})\)\s*$/.exec(String(cell || '').trim());
          if (m && !nameByCode[m[2].toUpperCase()]) nameByCode[m[2].toUpperCase()] = m[1].trim();
        });
      });
    });
    return nameByCode;
  } catch (e) {
    console.error('Conference name lookup failed (non-fatal):', e.message);
    return {};
  }
}

module.exports = async (req, res) => {
  try {
    const [rows, names2026, names2027, year2027] = await Promise.all([
      fetchRows(),
      fetchConferenceNames(process.env.SPREADSHEET_ID_2026, ['NA']),
      fetchConferenceNames(process.env.SPREADSHEET_ID_2027, ['NA', 'INDIA']),
      // The 2027 tab is optional: if it's missing or unreadable, the 2026 view still works.
      fetchRows2027().then(parseShipping2027).catch((e) => ({ items: [], inrToUsd: null, error: e.message })),
    ]);
    const { items, sheetTotal } = parseShipping(rows);

    const enriched = items.map((i) => ({
      ...i,
      name: names2026[i.code.toUpperCase()] || null,
    }));

    const items2027 = year2027.items.map((i) => ({
      ...i,
      name: names2027[i.code.toUpperCase()] || (i.prevCode && names2026[i.prevCode.toUpperCase()]) || null,
    }));

    res.status(200).json({
      items: enriched,
      sheetTotal,
      year2027: { items: items2027, inrToUsd: year2027.inrToUsd, error: year2027.error || null },
      updatedAt: new Date().toISOString(),
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
};
