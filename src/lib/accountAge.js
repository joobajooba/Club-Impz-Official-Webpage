const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// How long ago someone joined, from their join date ("2026-12-23"): "3 days", "2 months", "1 year 4 months".
export function accountAge(joined, now = new Date()) {
  const [y, m, d] = joined.split('-').map(Number);
  let months = (now.getUTCFullYear() - y) * 12 + (now.getUTCMonth() + 1 - m);
  if (now.getUTCDate() < d) months--; // this month's anniversary hasn't come yet
  if (months < 1) {
    const days = Math.floor((now - Date.UTC(y, m - 1, d)) / 86400000);
    return days < 1 ? 'New today' : plural(days, 'day');
  }
  const years = Math.floor(months / 12);
  return [years && plural(years, 'year'), months % 12 && plural(months % 12, 'month')].filter(Boolean).join(' ');
}
