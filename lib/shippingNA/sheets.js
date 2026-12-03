// Shared Google Sheets API access for the Shipping tracker
// ("Gartner NA Shipping Estimates" sheet). The 2026 data lives on the
// "Sheet1" tab; the 2027 estimates (NA + India) live on the "2027" tab.
try {
  require('dotenv').config();
} catch (e) {
  // dotenv not installed / not needed (e.g. running on Vercel) — ignore.
}

const API_KEY = process.env.GOOGLE_API_KEY;
const SPREADSHEET_ID = process.env.SPREADSHEET_ID_SHIPPING_NA;

const SHEET_RANGE = `'Sheet1'!A1:H60`;
const SHEET_RANGE_2027 = `'${process.env.SHIPPING_2027_TAB || '2027'}'!A1:J120`;

const CACHE_TTL_MS = 15 * 1000;
const cache = {};

async function fetchRange(range) {
  if (!API_KEY || !SPREADSHEET_ID) {
    throw new Error(
      'Missing GOOGLE_API_KEY or SPREADSHEET_ID_SHIPPING_NA. Set them in .env locally, or in your Vercel project\'s Environment Variables.'
    );
  }

  const hit = cache[range];
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.rows;

  const url = `https://sheets.googleapis.com/v4/spreadsheets/${SPREADSHEET_ID}/values/${encodeURIComponent(
    range
  )}?valueRenderOption=UNFORMATTED_VALUE&key=${API_KEY}`;

  const res = await fetch(url);
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Sheets API error (${res.status}) reading ${range}: ${body}`);
  }
  const json = await res.json();
  const rows = json.values || [];

  cache[range] = { rows, at: Date.now() };
  return rows;
}

const fetchRows = () => fetchRange(SHEET_RANGE);
const fetchRows2027 = () => fetchRange(SHEET_RANGE_2027);

module.exports = { fetchRows, fetchRows2027 };
