const INDEX_KEY = 'uxray:history';
const MAX_ENTRIES = 20;
const reportKey = (id) => `uxray:report:${id}`;

export function listHistory() {
  try {
    const entries = JSON.parse(localStorage.getItem(INDEX_KEY));
    return Array.isArray(entries) ? entries : [];
  } catch {
    return [];
  }
}

export function saveReport(report) {
  const entry = { id: report.id, url: report.url, date: report.analyzedAt, score: report.overallScore };
  const entries = [entry, ...listHistory().filter((e) => e.id !== report.id)];
  try {
    for (const old of entries.slice(MAX_ENTRIES)) localStorage.removeItem(reportKey(old.id));
    localStorage.setItem(reportKey(report.id), JSON.stringify(report));
    localStorage.setItem(INDEX_KEY, JSON.stringify(entries.slice(0, MAX_ENTRIES)));
  } catch {
    // Storage full or disabled: history is optional, the report is still shown.
  }
}

export function loadReport(id) {
  try {
    return JSON.parse(localStorage.getItem(reportKey(id)));
  } catch {
    return null;
  }
}

export function clearHistory() {
  for (const entry of listHistory()) localStorage.removeItem(reportKey(entry.id));
  localStorage.removeItem(INDEX_KEY);
}
