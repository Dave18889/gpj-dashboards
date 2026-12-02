// Shared Google Sheets API access for the 2027 Stock Forecast.
// The 2027 tracker is a single tab (all regions stacked, one row per
// supplier + item) plus a peg-rates tab used for currency conversion.
try {
  require('dotenv').config();
} catch (e) {
  // dotenv not installed / not needed (e.g. running on Vercel) — ignore.
}

const API_KEY = process.env.GOOGLE_API_KEY;
const SPREADSHEET_ID = process.env.SPREADSHEET_ID_STOCK_2027;
// Tab names can be overridden in Vercel if they're ever renamed in the sheet.
const TRACKER_TAB = process.env.STOCK_2027_TRACKER_TAB || '2027 Stock Tracker';
const PEG_TAB = process.env.STOCK_2027_PEG_TAB || '2026 PEG RATES';

const RANGES = [`'${TRACKER_TAB}'!A1:Z800`, `'${PEG_TAB}'!A1:C60`];

const CACHE_TTL_MS = 15 * 1000;
let cached = null;
let cachedAt = 0;

async function fetchAll() {
  if (!API_KEY || !SPREADSHEET_ID) {
    throw new Error(
      'Missing GOOGLE_API_KEY or SPREADSHEET_ID_STOCK_2027. Set them in .env locally, or in your Vercel project\'s Environment Variables.'
    );
  }

  if (cached && Date.now() - cachedAt < CACHE_TTL_MS) {
    return cached;
  }

  const rangeParams = RANGES.map((r) => `ranges=${encodeURIComponent(r)}`).join('&');
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${SPREADSHEET_ID}/values:batchGet?${rangeParams}&valueRenderOption=UNFORMATTED_VALUE&key=${API_KEY}`;

  const res = await fetch(url);
  if (!res.ok) {
    const body = await res.text();
    throw new Error(
      `Sheets API error (${res.status}). Check the sheet is shared as "Anyone with the link – Viewer" and has tabs named "${TRACKER_TAB}" and "${PEG_TAB}". Details: ${body}`
    );
  }
  const json = await res.json();
  const valueRanges = json.valueRanges || [];

  const result = {
    tracker: valueRanges[0]?.values || [],
    pegRates: valueRanges[1]?.values || [],
  };

  cached = result;
  cachedAt = Date.now();
  return result;
}

module.exports = { fetchAll };
