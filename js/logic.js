// Reine Logik ohne DOM: Datum, Wiederholung, Fortschritt, Serien, Statistik, Challenges.
// Datumsschlüssel sind lokale Tage im Format YYYY-MM-DD.

export const pad = (n) => String(n).padStart(2, '0');

export function dateKey(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function parseKey(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d, 12); // Mittag: keine Sommerzeit-Sprünge
}

export function addDays(key, n) {
  const d = parseKey(key);
  d.setDate(d.getDate() + n);
  return dateKey(d);
}

export function diffDays(a, b) {
  return Math.round((parseKey(b) - parseKey(a)) / 86400000);
}

// 0 = Montag … 6 = Sonntag
export function weekday(key) {
  return (parseKey(key).getDay() + 6) % 7;
}

export function weekStart(key) {
  return addDays(key, -weekday(key));
}

export function getLog(logs, habitId, key) {
  return (logs[habitId] && logs[habitId][key]) || null;
}

export function targetOf(habit) {
  if (habit.type === 'check') return 1;
  if (habit.type === 'checklist') return Math.max(1, (habit.steps || []).length);
  return Math.max(1, Number(habit.target) || 1);
}

export function valueOf(habit, log) {
  if (!log) return 0;
  if (habit.type === 'checklist') return (log.steps || []).filter(Boolean).length;
  return Number(log.v) || 0;
}

export function isDone(habit, log) {
  if (!log) return false;
  if (log.s === 'done') return true;
  if (log.s === 'failed' || log.s === 'skipped') return false;
  return valueOf(habit, log) >= targetOf(habit);
}

export function progress(habit, log) {
  if (isDone(habit, log)) return 1;
  return Math.min(1, valueOf(habit, log) / targetOf(habit));
}

function lastDoneBefore(habit, logs, key) {
  const hl = logs[habit.id] || {};
  let best = null;
  for (const k of Object.keys(hl)) {
    if (k < key && isDone(habit, hl[k]) && (!best || k > best)) best = k;
  }
  return best;
}

export function weekDoneCount(habit, logs, key) {
  const start = weekStart(key);
  let c = 0;
  for (let i = 0; i < 7; i++) if (isDone(habit, getLog(logs, habit.id, addDays(start, i)))) c++;
  return c;
}

// Ist die Gewohnheit an diesem Tag geplant?
export function isDue(habit, key, logs = {}) {
  if (habit.archived) return false;
  if (habit.start && key < habit.start) return false;
  const s = habit.schedule || { kind: 'daily' };
  switch (s.kind) {
    case 'weekdays':
      return (s.days || []).includes(weekday(key));
    case 'perWeek':
      return true; // flexibel: jeden Tag sichtbar, Ziel zählt pro Woche
    case 'everyN': {
      const n = Math.max(1, Number(s.n) || 1);
      const last = lastDoneBefore(habit, logs, key);
      if (!last) return true;
      return diffDays(last, key) >= n;
    }
    default:
      return true;
  }
}

// Für die Heute-Ansicht: zählt der Tag als „erledigt / nichts mehr zu tun"?
export function isSatisfied(habit, key, logs) {
  if (isDone(habit, getLog(logs, habit.id, key))) return true;
  const s = habit.schedule || {};
  if (s.kind === 'perWeek') return weekDoneCount(habit, logs, key) >= (Number(s.n) || 1);
  return false;
}

// Serie in Tagen (bzw. Wochen bei perWeek). Heute offen bricht die Serie nicht.
export function streak(habit, logs, today) {
  const s = habit.schedule || {};
  if (s.kind === 'perWeek') {
    const n = Number(s.n) || 1;
    let wk = weekStart(today);
    let count = weekDoneCount(habit, logs, wk) >= n ? 1 : 0;
    wk = addDays(wk, -7);
    while (weekDoneCount(habit, logs, wk) >= n && (!habit.start || addDays(wk, 6) >= habit.start)) {
      count++;
      wk = addDays(wk, -7);
    }
    return count;
  }
  let count = 0;
  let key = today;
  const todayLog = getLog(logs, habit.id, today);
  if (!isDone(habit, todayLog)) key = addDays(today, -1);
  else { count = 1; key = addDays(today, -1); }
  for (let i = 0; i < 3660; i++) {
    if (habit.start && key < habit.start) break;
    const log = getLog(logs, habit.id, key);
    if (isDone(habit, log)) count++;
    else if (log && log.s === 'skipped') { /* überspringen: Serie hält */ }
    else if (s.kind === 'everyN') {
      // Zwischentage sind nicht fällig: nur brechen, wenn der Abstand zu groß ist
      const last = lastDoneBefore(habit, logs, addDays(key, 1));
      if (!last || diffDays(last, key) >= (Number(s.n) || 1)) break;
    } else if (isDue(habit, key, logs)) break;
    key = addDays(key, -1);
  }
  return count;
}

export function bestStreak(habit, logs, today) {
  const hl = logs[habit.id] || {};
  const keys = Object.keys(hl).filter((k) => isDone(habit, hl[k])).sort();
  let best = 0;
  for (const k of keys) {
    // Serie, die an Tag k endet
    const v = streak(habit, logs, k);
    if (v > best) best = v;
  }
  return Math.max(best, streak(habit, logs, today));
}

// Erfüllungsquote im Zeitraum [from, to]; übersprungene Tage zählen nicht mit.
export function completionRate(habit, logs, from, to) {
  const s = habit.schedule || {};
  if (habit.start && from < habit.start) from = habit.start;
  if (from > to) return null;
  if (s.kind === 'perWeek') {
    const n = Number(s.n) || 1;
    let got = 0, want = 0;
    for (let wk = weekStart(from); wk <= to; wk = addDays(wk, 7)) {
      got += Math.min(n, weekDoneCount(habit, logs, wk));
      want += n;
    }
    return want ? got / want : null;
  }
  let done = 0, due = 0;
  for (let k = from; k <= to; k = addDays(k, 1)) {
    const log = getLog(logs, habit.id, k);
    if (isDone(habit, log)) { done++; due++; continue; }
    if (log && log.s === 'skipped') continue;
    if (s.kind === 'everyN') continue; // nur Erledigungen zählen, siehe unten
    if (isDue(habit, k, logs) && k < to) due++;
    else if (k === to && isDue(habit, k, logs) && log && log.s === 'failed') due++;
  }
  if (s.kind === 'everyN') {
    const n = Number(s.n) || 1;
    const expected = Math.max(1, Math.ceil((diffDays(from, to) + 1) / n));
    return Math.min(1, done / expected);
  }
  return due ? done / due : null;
}

// Challenge: an jedem Tag müssen alle fälligen Gewohnheiten erledigt (oder übersprungen) sein.
export function challengeStatus(ch, habits, logs, today) {
  const hs = habits.filter((h) => ch.habitIds.includes(h.id));
  let passed = 0;
  let failedOn = null;
  for (let i = 0; i < ch.days; i++) {
    const k = addDays(ch.start, i);
    if (k > today) break;
    const ok = hs.every((h) => {
      const log = getLog(logs, h.id, k);
      if (log && log.s === 'skipped') return true;
      return isSatisfied(h, k, logs) || !isDue(h, k, logs);
    });
    if (ok) passed++;
    else if (k < today) { failedOn = k; break; }
  }
  const state = passed >= ch.days ? 'won' : failedOn ? 'failed' : 'running';
  return { passed, state, failedOn };
}

// Kalenderdatei (iCalendar, RFC 5545) mit einem wiederkehrenden Termin + Alarm pro Gewohnheit mit Uhrzeit.
// Zeiten ohne Zeitzone („floating"): der Kalender nimmt die Ortszeit des Geräts.
const BYDAY = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'];

function icsEscape(s) {
  return String(s).replace(/\\/g, '\\\\').replace(/;/g, '\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

function icsFold(line) {
  const enc = new TextEncoder();
  if (enc.encode(line).length <= 75) return line;
  const out = [];
  let cur = '';
  for (const ch of line) {
    const limit = out.length ? 74 : 75; // Folgezeilen beginnen mit einem Leerzeichen
    if (enc.encode(cur + ch).length > limit) { out.push(cur); cur = ''; }
    cur += ch;
  }
  out.push(cur);
  return out.join('\r\n ');
}

export function icsRule(schedule = {}) {
  if (schedule.kind === 'weekdays' && schedule.days?.length) {
    return `FREQ=WEEKLY;BYDAY=${[...schedule.days].sort().map((d) => BYDAY[d]).join(',')}`;
  }
  if (schedule.kind === 'everyN') return `FREQ=DAILY;INTERVAL=${Math.max(1, Number(schedule.n) || 1)}`;
  return 'FREQ=DAILY'; // täglich und „X× pro Woche" (welche Tage, ist offen)
}

export function buildICS(habits, startKey, now = new Date()) {
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Faden//Gewohnheiten//DE', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:Faden'];
  for (const h of habits) {
    if (h.archived || !/^\d{2}:\d{2}$/.test(h.reminder || '')) continue;
    const [hh, mm] = h.reminder.split(':');
    let day = startKey;
    if (h.schedule?.kind === 'weekdays' && h.schedule.days?.length) {
      while (!h.schedule.days.includes(weekday(day))) day = addDays(day, 1);
    }
    const d = day.replace(/-/g, '');
    lines.push(
      'BEGIN:VEVENT',
      `UID:${h.id}@dranbleiben`, // alte Kennung bleibt, damit schon importierte Termine dieselbe ID haben
      `DTSTAMP:${stamp}`,
      `DTSTART:${d}T${hh}${mm}00`,
      'DURATION:PT5M',
      `RRULE:${icsRule(h.schedule)}`,
      `SUMMARY:${icsEscape(h.name)}`,
      `DESCRIPTION:${icsEscape(h.note ? `${h.note}\nIn Faden abhaken.` : 'In Faden abhaken.')}`,
      'TRANSP:TRANSPARENT',
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${icsEscape(h.name)}`,
      'TRIGGER:PT0M',
      'END:VALARM',
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return lines.map(icsFold).join('\r\n') + '\r\n';
}

// Kette: nächster erledigter Tag nach `key`, wenn die Serie dazwischen hält – sonst null.
// Dazwischen dürfen nur nicht fällige oder pausierte Tage liegen; bei „X× pro Woche"
// müssen beide Wochen ihr Ziel erreicht haben und direkt aufeinander folgen.
export function chainNext(habit, logs, key, limit = 31) {
  if (!isDone(habit, getLog(logs, habit.id, key))) return null;
  const s = habit.schedule || {};
  for (let i = 1; i <= limit; i++) {
    const k = addDays(key, i);
    const log = getLog(logs, habit.id, k);
    if (isDone(habit, log)) {
      if (s.kind !== 'perWeek') return k;
      const n = Number(s.n) || 1;
      const w1 = weekStart(key), w2 = weekStart(k);
      if (w1 === w2) return weekDoneCount(habit, logs, w1) >= n ? k : null;
      return diffDays(w1, w2) === 7 && weekDoneCount(habit, logs, w1) >= n && weekDoneCount(habit, logs, w2) >= n ? k : null;
    }
    if (log && log.s === 'skipped') continue;
    if (s.kind === 'perWeek') continue;
    if (log && log.s === 'failed') return null;
    if (isDue(habit, k, logs)) return null;
  }
  return null;
}
