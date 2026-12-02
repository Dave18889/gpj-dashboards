const { fetchAll } = require('../../lib/stock2027/sheets');
const { parseTracker, parsePegRates } = require('../../lib/stock2027/parse');

module.exports = async (req, res) => {
  try {
    const data = await fetchAll();
    const items = parseTracker(data.tracker);
    const pegRates = parsePegRates(data.pegRates);
    if (items.length === 0) {
      throw new Error('No item rows found — check the tracker tab still has a header row starting "STATUS".');
    }
    res.status(200).json({ items, pegRates, updatedAt: new Date().toISOString() });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
};
