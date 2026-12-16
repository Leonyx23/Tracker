// Speicherung lokal im Browser (localStorage). Kein Server, keine Konten.
// Der Schlüssel behält den früheren App-Namen, damit vorhandene Daten erhalten bleiben.
const KEY = 'dranbleiben.v1';

export function emptyState() {
  return {
    version: 1,
    habits: [],
    groups: [],
    logs: {},
    challenges: [],
    timers: {},
    notified: {},
    settings: { theme: 'dark', reminders: false },
  };
}

export function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return emptyState();
    return { ...emptyState(), ...JSON.parse(raw) };
  } catch {
    return emptyState();
  }
}

export function save(state) {
  localStorage.setItem(KEY, JSON.stringify(state));
}

export function uid() {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}

export function validateImport(data) {
  if (!data || typeof data !== 'object') throw new Error('Keine gültige Datei');
  for (const k of ['habits', 'groups', 'logs', 'challenges']) {
    if (!(k in data)) throw new Error(`Feld „${k}" fehlt`);
  }
  if (!Array.isArray(data.habits) || !Array.isArray(data.groups) || !Array.isArray(data.challenges)) {
    throw new Error('Unerwartetes Format');
  }
  return { ...emptyState(), ...data, timers: {}, notified: {} };
}
