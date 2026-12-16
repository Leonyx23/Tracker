import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../js/logic.js';

const daily = { id: 'a', type: 'check', schedule: { kind: 'daily' }, start: '2026-12-01' };
const done = { s: 'done' };

test('Datum: Wochentag und Wochenstart (Montag)', () => {
  assert.equal(L.weekday('2026-12-14'), 0); // Montag
  assert.equal(L.weekStart('2026-12-20'), '2026-12-14');
  assert.equal(L.addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(L.diffDays('2026-03-28', '2026-03-30'), 2); // über Sommerzeit
});

test('Serie täglich: heute offen bricht nicht, Lücke bricht', () => {
  const logs = { a: { '2026-12-13': done, '2026-12-14': done, '2026-12-15': done } };
  assert.equal(L.streak(daily, logs, '2026-12-16'), 3);
  logs.a['2026-12-16'] = done;
  assert.equal(L.streak(daily, logs, '2026-12-16'), 4);
  delete logs.a['2026-12-14'];
  assert.equal(L.streak(daily, logs, '2026-12-16'), 2);
});

test('Überspringen hält die Serie', () => {
  const logs = { a: { '2026-12-13': done, '2026-12-14': { s: 'skipped' }, '2026-12-15': done } };
  assert.equal(L.streak(daily, logs, '2026-12-16'), 2);
});

test('Zähl-Gewohnheit: erledigt bei Ziel', () => {
  const h = { id: 'w', type: 'count', target: 8, schedule: { kind: 'daily' } };
  assert.equal(L.isDone(h, { v: 7 }), false);
  assert.equal(L.isDone(h, { v: 8 }), true);
  assert.equal(L.progress(h, { v: 4 }), 0.5);
  assert.equal(L.isDone(h, { v: 9, s: 'failed' }), false);
});

test('Wochentage: nicht fällige Tage brechen die Serie nicht', () => {
  const h = { id: 'b', type: 'check', schedule: { kind: 'weekdays', days: [0, 2, 4] }, start: '2026-12-01' };
  // Mo 7., Mi 9., Fr 11., Mo 14. erledigt; heute Mi 16.
  const logs = { b: { '2026-12-07': done, '2026-12-09': done, '2026-12-11': done, '2026-12-14': done } };
  assert.equal(L.isDue(h, '2026-12-15'), false);
  assert.equal(L.streak(h, logs, '2026-12-16'), 4);
});

test('X-mal pro Woche: Serie in Wochen, Tag zählt als erfüllt wenn Ziel erreicht', () => {
  const h = { id: 'c', type: 'check', schedule: { kind: 'perWeek', n: 2 }, start: '2026-11-30' };
  const logs = { c: { '2026-12-01': done, '2026-12-03': done, '2026-12-08': done, '2026-12-10': done, '2026-12-14': done } };
  assert.equal(L.streak(h, logs, '2026-12-16'), 2); // laufende Woche erst 1/2
  logs.c['2026-12-15'] = done;
  assert.equal(L.streak(h, logs, '2026-12-16'), 3);
  assert.equal(L.isSatisfied(h, '2026-12-16', logs), true);
});

test('Alle N Tage ab letzter Erledigung', () => {
  const h = { id: 'd', type: 'check', schedule: { kind: 'everyN', n: 3 }, start: '2026-12-01' };
  const logs = { d: { '2026-12-10': done } };
  assert.equal(L.isDue(h, '2026-12-11', logs), false);
  assert.equal(L.isDue(h, '2026-12-13', logs), true);
  logs.d['2026-12-13'] = done;
  assert.equal(L.streak(h, logs, '2026-12-14'), 2);
});

test('Quote: übersprungen zählt nicht, heute offen zählt nicht', () => {
  const logs = { a: { '2026-12-01': done, '2026-12-02': { s: 'skipped' }, '2026-12-03': done } };
  // 1.–4.: 1 erledigt, 2 übersprungen, 3 erledigt, 4 = heute offen
  assert.equal(L.completionRate(daily, logs, '2026-12-01', '2026-12-04'), 1);
  assert.equal(L.completionRate(daily, logs, '2026-12-01', '2026-12-05'), 2 / 3);
});

test('Beste Serie', () => {
  const logs = { a: { '2026-12-01': done, '2026-12-02': done, '2026-12-03': done, '2026-12-05': done } };
  assert.equal(L.bestStreak(daily, logs, '2026-12-16'), 3);
});

test('Challenge: läuft, gewonnen, gescheitert', () => {
  const ch = { habitIds: ['a'], days: 3, start: '2026-12-10' };
  const logs = { a: { '2026-12-10': done, '2026-12-11': done } };
  assert.deepEqual(L.challengeStatus(ch, [daily], logs, '2026-12-12').state, 'running');
  logs.a['2026-12-12'] = done;
  assert.equal(L.challengeStatus(ch, [daily], logs, '2026-12-12').state, 'won');
  delete logs.a['2026-12-11'];
  assert.equal(L.challengeStatus(ch, [daily], logs, '2026-12-13').state, 'failed');
});

test('Checkliste', () => {
  const h = { id: 'e', type: 'checklist', steps: ['a', 'b'], schedule: { kind: 'daily' } };
  assert.equal(L.isDone(h, { steps: [true, false] }), false);
  assert.equal(L.isDone(h, { steps: [true, true] }), true);
});

test('Kalender-Export: Wiederholung, Alarm, Escaping, CRLF', () => {
  const hs = [
    { id: 'a', name: 'Wasser; trinken, viel', reminder: '08:30', schedule: { kind: 'daily' }, start: '2026-12-01' },
    { id: 'b', name: 'Sport', reminder: '18:05', schedule: { kind: 'weekdays', days: [0, 2, 4] } },
    { id: 'c', name: 'Pflanzen', reminder: '09:00', schedule: { kind: 'everyN', n: 3 } },
    { id: 'd', name: 'Ohne Zeit', reminder: '', schedule: { kind: 'daily' } },
    { id: 'e', name: 'Archiv', reminder: '07:00', archived: true, schedule: { kind: 'daily' } },
  ];
  const ics = L.buildICS(hs, '2026-12-16', new Date(Date.UTC(2026, 11, 16, 12, 0, 0)));
  assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\n'));
  assert.ok(ics.endsWith('END:VCALENDAR\r\n'));
  assert.equal((ics.match(/BEGIN:VEVENT/g) || []).length, 3);
  assert.match(ics, /SUMMARY:Wasser\; trinken\\, viel/);
  assert.match(ics, /DTSTART:20261216T083000\r\n/);
  assert.match(ics, /RRULE:FREQ=DAILY\r\n/);
  assert.match(ics, /DURATION:PT5M/);
  assert.ok(!ics.includes('DTEND'));
  assert.match(ics, /RRULE:FREQ=WEEKLY;BYDAY=MO,WE,FR/);
  assert.match(ics, /RRULE:FREQ=DAILY;INTERVAL=3/);
  assert.match(ics, /UID:b@dranbleiben/);
  assert.equal((ics.match(/BEGIN:VALARM/g) || []).length, 3);
  assert.match(ics, /DTSTAMP:20261216T120000Z/);
  assert.ok(!ics.includes('\n') || ics.split('\n').every((l, i, a) => i === a.length - 1 || l.endsWith('\r')));
});

test('Kalender-Export: lange Zeilen werden umbrochen', () => {
  const h = { id: 'x', name: 'Ä'.repeat(60), reminder: '07:00', schedule: { kind: 'daily' } };
  const ics = L.buildICS([h], '2026-12-16', new Date(0));
  for (const line of ics.split('\r\n')) assert.ok(new TextEncoder().encode(line).length <= 75, line);
});

test('Kette: Wochentage überbrücken nicht fällige Tage', () => {
  const h = { id: 'k', type: 'check', schedule: { kind: 'weekdays', days: [0, 2, 4] }, start: '2026-12-01' };
  const logs = { k: { '2026-12-07': done, '2026-12-09': done, '2026-12-11': done } };
  assert.equal(L.chainNext(h, logs, '2026-12-07'), '2026-12-09');
  assert.equal(L.chainNext(h, logs, '2026-12-09'), '2026-12-11');
  assert.equal(L.chainNext(h, logs, '2026-12-11'), null); // Mo 14. nicht erledigt
});

test('Kette: täglich – Lücke bricht, Pause überbrückt', () => {
  const logs = { a: { '2026-12-01': done, '2026-12-02': { s: 'skipped' }, '2026-12-03': done, '2026-12-05': done } };
  assert.equal(L.chainNext(daily, logs, '2026-12-01'), '2026-12-03');
  assert.equal(L.chainNext(daily, logs, '2026-12-03'), null);
});

test('Kette: alle N Tage', () => {
  const h = { id: 'n', type: 'check', schedule: { kind: 'everyN', n: 3 }, start: '2026-12-01' };
  const logs = { n: { '2026-12-01': done, '2026-12-04': done, '2026-12-09': done } };
  assert.equal(L.chainNext(h, logs, '2026-12-01'), '2026-12-04');
  assert.equal(L.chainNext(h, logs, '2026-12-04'), null); // am 7. fällig, nicht erledigt
});

test('Kette: X-mal pro Woche verbindet, wenn die Wochen ihr Ziel erreichen', () => {
  const h = { id: 'w', type: 'check', schedule: { kind: 'perWeek', n: 2 }, start: '2026-11-30' };
  const logs = { w: { '2026-12-01': done, '2026-12-04': done, '2026-12-08': done, '2026-12-13': done, '2026-12-15': done } };
  assert.equal(L.chainNext(h, logs, '2026-12-01'), '2026-12-04');
  assert.equal(L.chainNext(h, logs, '2026-12-04'), '2026-12-08');
  assert.equal(L.chainNext(h, logs, '2026-12-13'), null); // Woche ab 14. erst 1 von 2
});
