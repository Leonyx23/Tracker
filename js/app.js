import * as L from './logic.js';
import { load, save, uid, emptyState, validateImport } from './store.js';
import { icon, HABIT_ICONS, ICON_LABELS } from './icons.js';

const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const WD = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
const COLORS = ['#22c55e', '#f59e0b', '#38bdf8', '#a78bfa', '#f472b6', '#fb7185', '#2dd4bf', '#facc15', '#60a5fa', '#fb923c'];
const CHALLENGE_DAYS = [7, 21, 30, 66, 75, 90];
const MILESTONES = [3, 7, 14, 30, 66, 100, 180, 365];

let state = load();
const ui = { tab: 'today', day: L.dateKey(), detail: null, detailDay: null, calMonth: null, editor: null, toast: null };

const today = () => L.dateKey();
const habits = () => state.habits.filter((h) => !h.archived).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
const habitById = (id) => state.habits.find((h) => h.id === id);
const fmt = (n) => (Math.round(n * 10) / 10).toLocaleString('de-DE');

function commit() {
  save(state);
  render();
}

function applyTheme() {
  document.documentElement.dataset.theme = state.settings.theme || 'dark';
}

/* ---------- Werte setzen ---------- */

function setLog(h, key, patch) {
  const hl = (state.logs[h.id] ||= {});
  const before = L.isDone(h, hl[key]);
  const next = { ...(hl[key] || {}), ...patch };
  if (next.s === undefined) delete next.s;
  const empty = !next.s && !Number(next.v) && !(next.steps || []).some(Boolean);
  if (empty) delete hl[key];
  else hl[key] = next;
  const after = L.isDone(h, hl[key]);
  if (!before && after && key === today()) celebrate(h);
}

function quickAction(h, key) {
  const log = L.getLog(state.logs, h.id, key);
  if (h.type === 'check') {
    setLog(h, key, L.isDone(h, log) ? { s: undefined, v: 0 } : { s: 'done', v: 1 });
  } else if (h.type === 'count') {
    if (L.isDone(h, log)) setLog(h, key, { s: undefined, v: 0 });
    else setLog(h, key, { s: undefined, v: (Number(log?.v) || 0) + (Number(h.step) || 1) });
  } else if (h.type === 'timer') {
    toggleTimer(h, key);
    return;
  } else if (h.type === 'checklist') {
    openDetail(h.id, key);
    return;
  }
  commit();
}

function toggleTimer(h, key) {
  const t = state.timers[h.id];
  if (t) {
    const mins = (Date.now() - t.started) / 60000;
    delete state.timers[h.id];
    const log = L.getLog(state.logs, h.id, t.day);
    setLog(h, t.day, { v: Math.round(((Number(log?.v) || 0) + mins) * 10) / 10 });
  } else {
    state.timers[h.id] = { started: Date.now(), day: key };
  }
  commit();
}

function timerValue(h, key) {
  const log = L.getLog(state.logs, h.id, key);
  let v = Number(log?.v) || 0;
  const t = state.timers[h.id];
  if (t && t.day === key) v += (Date.now() - t.started) / 60000;
  return v;
}

/* ---------- Gemeinsame Bausteine ---------- */

function ring(p, color, size = 46, stroke = 4.5) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return `<svg class="r" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-hidden="true">
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" stroke="var(--surface-2)" stroke-width="${stroke}" fill="none"/>
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" stroke="${color}" stroke-width="${stroke}" fill="none" stroke-linecap="round"
      stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - p)}"/></svg>`;
}

function valueText(h, key) {
  const log = L.getLog(state.logs, h.id, key);
  if (log?.s === 'failed') return 'Nicht geschafft';
  if (log?.s === 'skipped') return 'Übersprungen';
  if (h.type === 'check') return L.isDone(h, log) ? 'Erledigt' : scheduleText(h, key);
  if (h.type === 'checklist') return `${L.valueOf(h, log)}/${L.targetOf(h)} Schritte`;
  if (h.type === 'timer') {
    const v = timerValue(h, key);
    const m = Math.floor(v);
    const s = Math.floor((v - m) * 60);
    return `${m}:${String(s).padStart(2, '0')} / ${fmt(L.targetOf(h))} min`;
  }
  return `${fmt(L.valueOf(h, log))}/${fmt(L.targetOf(h))} ${esc(h.unit || '')}`.trim();
}

function scheduleText(h, key) {
  const s = h.schedule || {};
  if (s.kind === 'perWeek') return `${L.weekDoneCount(h, state.logs, key)}/${s.n} diese Woche`;
  if (s.kind === 'everyN') return `Alle ${s.n} Tage`;
  if (s.kind === 'weekdays') return (s.days || []).map((d) => WD[d]).join(' ');
  return 'Täglich';
}

function dayRatio(key) {
  const due = habits().filter((h) => L.isDue(h, key, state.logs) || L.getLog(state.logs, h.id, key));
  if (!due.length) return null;
  const doneN = due.filter((h) => L.isSatisfied(h, key, state.logs) || L.getLog(state.logs, h.id, key)?.s === 'skipped').length;
  return doneN / due.length;
}

/* ---------- Tab: Heute ---------- */

function renderToday() {
  const t = today();
  const sel = ui.day;
  const start = L.weekStart(sel);
  const d = L.parseKey(sel);
  const label = sel === t ? 'Heute' : sel === L.addDays(t, -1) ? 'Gestern' : `${WD[L.weekday(sel)]}, ${d.getDate()}. ${MONTHS[d.getMonth()]}`;

  let week = '';
  const ratios = Array.from({ length: 7 }, (_, i) => { const k = L.addDays(start, i); return k > t ? null : dayRatio(k); });
  for (let i = 0; i < 7; i++) {
    const k = L.addDays(start, i);
    const r = ratios[i];
    const dd = L.parseKey(k);
    const full = r === 1;
    // Kette: zwei volle Tage nebeneinander werden verbunden
    const next = ratios.findIndex((r2, j) => j > i && r2 !== null);
    const prev = ratios.findLastIndex((r2, j) => j < i && r2 !== null);
    const between = r === null && k <= t && prev >= 0 && ratios[prev] === 1 && next >= 0 && ratios[next] === 1;
    const link = i < 6 && ((full && next >= 0 && ratios[next] === 1) || between);
    week += `<button class="day ${k > t ? 'future' : ''} ${full ? 'full' : ''} ${link ? 'link' : ''} ${between ? 'bridge' : ''}" data-act="day" data-k="${k}" aria-pressed="${k === sel}" ${k > t ? 'disabled' : ''}
      aria-label="${WD[i]} ${dd.getDate()}.${r != null ? `, ${Math.round(r * 100)} % erledigt` : ''}">
      <span class="wd">${WD[i]}</span><span class="mini-ring">${ring(r ?? 0, full ? 'var(--done)' : 'var(--text-2)', 32, 3)}<b>${dd.getDate()}</b></span></button>`;
  }

  const hs = habits();
  if (!hs.length) {
    return header(label, dateLine(sel), `<button class="icon-btn" data-act="new" aria-label="Neue Gewohnheit">${icon('plus')}</button>`) +
      `<div class="week">${week}</div>
      <div class="empty"><h2>Noch keine Gewohnheiten</h2>
      <p>Fang mit einer an, die du heute schon schaffst – ein Glas Wasser, zehn Minuten lesen. Oder lade Beispiele zum Ausprobieren.</p>
      <div class="row"><button class="btn" data-act="new">Gewohnheit anlegen</button><button class="btn ghost" data-act="samples">Beispiele laden</button></div></div>`;
  }

  const visible = hs.filter((h) => L.isDue(h, sel, state.logs) || L.getLog(state.logs, h.id, sel) || state.timers[h.id]?.day === sel);
  const notDue = hs.filter((h) => !visible.includes(h));
  const ratio = dayRatio(sel) ?? 0;
  const doneN = visible.filter((h) => L.isSatisfied(h, sel, state.logs)).length;

  const groups = [...state.groups, { id: null, name: 'Weitere' }];
  let list = '';
  for (const g of groups) {
    const items = visible.filter((h) => (h.groupId || null) === g.id || (g.id === null && !state.groups.some((x) => x.id === h.groupId)));
    if (!items.length) continue;
    const sorted = [...items.filter((h) => !L.isSatisfied(h, sel, state.logs)), ...items.filter((h) => L.isSatisfied(h, sel, state.logs))];
    const title = state.groups.length ? `<h2 class="group-title">${esc(g.name)}</h2>` : '';
    list += `${title}<div class="list">${sorted.map((h) => card(h, sel)).join('')}</div>`;
  }

  const later = notDue.length
    ? `<h2 class="group-title">Heute nicht geplant</h2><div class="list">${notDue.map((h) => card(h, sel, true)).join('')}</div>`
    : '';

  return header(label, dateLine(sel), `<span class="row" style="flex:none"><button class="icon-btn" data-act="legend" aria-label="Symbole erklärt">${icon('help')}</button><button class="icon-btn" data-act="today" aria-label="Zu heute springen">${icon('today')}</button></span>`) +
    `<div class="week">${week}</div>
    <div class="summary" role="status"><div class="bar"><i style="transform:scaleX(${ratio})"></i></div><span>${doneN} von ${visible.length}</span></div>
    ${visible.length && doneN === visible.length ? `<p class="allgood">${icon('check')} Alles erledigt für heute</p>` : ''}
    ${list}${later}`;
}

function dateLine(k) {
  const d = L.parseKey(k);
  return `${d.getDate()}. ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

function card(h, key, muted = false) {
  const log = L.getLog(state.logs, h.id, key);
  const sat = L.isSatisfied(h, key, state.logs);
  const running = state.timers[h.id]?.day === key;
  const p = h.type === 'timer' ? Math.min(1, timerValue(h, key) / L.targetOf(h)) : L.progress(h, log);
  const st = L.streak(h, state.logs, today());
  let actIcon = 'check', actLabel = 'Abhaken', on = L.isDone(h, log);
  if (h.type === 'count') { actIcon = on ? 'check' : 'plus'; actLabel = on ? 'Zurücksetzen' : `+${h.step || 1} ${h.unit || ''}`; }
  if (h.type === 'timer') { actIcon = running ? 'pause' : on ? 'check' : 'play'; actLabel = running ? 'Timer stoppen' : 'Timer starten'; on = on && !running; }
  if (h.type === 'checklist') { actIcon = on ? 'check' : 'right'; actLabel = 'Schritte öffnen'; }
  return `<div class="card ${sat || muted ? 'satisfied' : ''} ${log?.s === 'failed' ? 'failed' : ''}" style="--hc:${h.color}" ${running ? 'data-live="1"' : ''}>
    <button class="main" data-act="open" data-id="${h.id}" aria-label="${esc(h.name)}: Details">
      <span class="ring">${ring(p, h.color)}<span class="glyph">${icon(h.icon || 'check', 'i glyph')}</span></span>
      <span style="min-width:0"><div class="name">${esc(h.name)}</div>
      <div class="meta"><span class="val">${valueText(h, key)}</span>${st ? `<span class="streak" title="Serie: ${st} ${h.schedule?.kind === 'perWeek' ? 'Wochen' : 'Tage'} am Stück">${icon('flame')}${st}${h.schedule?.kind === 'perWeek' ? ' W' : ''}</span>` : ''}</div></span>
    </button>
    <button class="act ${on ? 'on' : ''} ${running ? 'running' : ''}" data-act="quick" data-id="${h.id}" aria-label="${esc(actLabel)}" aria-pressed="${on}">${icon(actIcon)}</button>
  </div>`;
}

function header(title, sub, right = '') {
  return `<header class="top"><div><h1>${title}</h1>${sub ? `<div class="sub">${sub}</div>` : ''}</div>${right}</header>`;
}

/* ---------- Tab: Statistik ---------- */

function renderStats() {
  const t = today();
  const hs = habits();
  if (!hs.length) return header('Statistik') + `<div class="empty"><h2>Noch keine Daten</h2><p>Sobald du Gewohnheiten abhakst, siehst du hier deine Entwicklung.</p></div>`;
  let bars = '';
  for (let i = 6; i >= 0; i--) {
    const k = L.addDays(t, -i);
    const r = dayRatio(k) ?? 0;
    bars += `<div class="b ${i === 0 ? 'today' : ''}"><em>${Math.round(r * 100)}</em><i style="height:${Math.max(4, Math.round(r * 112))}px"></i><span>${WD[L.weekday(k)]}</span></div>`;
  }
  const rate = (from) => {
    const vals = hs.map((h) => L.completionRate(h, state.logs, from, t)).filter((v) => v != null);
    return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
  };
  const r7 = rate(L.addDays(t, -6));
  const r30 = rate(L.addDays(t, -29));
  const prevVals = hs.map((h) => L.completionRate(h, state.logs, L.addDays(t, -59), L.addDays(t, -30))).filter((v) => v != null);
  const rPrev = prevVals.length ? prevVals.reduce((a, b) => a + b, 0) / prevVals.length : null;
  const delta = rPrev == null ? null : Math.round((r30 - rPrev) * 100);
  const perfect = perfectStreak();
  const totalDone = hs.reduce((n, h) => n + Object.values(state.logs[h.id] || {}).filter((l) => L.isDone(h, l)).length, 0);
  const rank = hs
    .map((h) => ({ h, r: L.completionRate(h, state.logs, L.addDays(t, -29), t) ?? 0, s: L.streak(h, state.logs, t), b: L.bestStreak(h, state.logs, t) }))
    .sort((a, b) => b.r - a.r);
  return header('Statistik', 'Letzte 30 Tage') +
    `<section class="hero-stat"><span class="lbl">Geschafft, was geplant war</span><b>${Math.round(r30 * 100)} %</b>
      <span class="delta">${delta == null ? 'Noch kein Vergleich möglich' : `${delta > 0 ? '+' : delta < 0 ? '−' : '±'}${Math.abs(delta)} Punkte zu den 30 Tagen davor`}</span></section>
    <div class="stats-row">
      <div><b>${Math.round(r7 * 100)} %</b><span>Letzte 7 Tage</span></div>
      <div><b>${perfect}</b><span>Perfekte Serie</span></div>
      <div><b>${totalDone}</b><span>Erledigt gesamt</span></div></div>
    <section class="panel"><h2>Letzte 7 Tage</h2><div class="bars" role="img" aria-label="Tagesquote der letzten 7 Tage">${bars}</div></section>
    <section class="panel"><h2>Pro Gewohnheit</h2><div class="rank">${rank.map(({ h, r, s, b }) => `
      <button class="r" data-act="open" data-id="${h.id}" style="--hc:${h.color};text-align:left">
        <span>${esc(h.name)}</span><small>${Math.round(r * 100)} % · ${icon('flame')} ${s} · Best ${b}</small>
        <span class="track"><i style="width:${r * 100}%"></i></span></button>`).join('')}</div></section>`;
}

function perfectStreak() {
  let k = today();
  if ((dayRatio(k) ?? 0) < 1) k = L.addDays(k, -1);
  let n = 0;
  for (let i = 0; i < 3650; i++) {
    const r = dayRatio(k);
    if (r === null) break;
    if (r < 1) break;
    n++;
    k = L.addDays(k, -1);
  }
  return n;
}

/* ---------- Tab: Ziele ---------- */

function renderGoals() {
  const t = today();
  const hs = habits();
  const best = Math.max(0, ...hs.map((h) => L.bestStreak(h, state.logs, t)));
  const medals = MILESTONES.map((m) => `<div class="medal ${best >= m ? 'got' : ''}"><span class="m">${icon(best >= m ? 'trophy' : 'flame')}</span><b>${m} Tage</b>${best >= m ? 'Geschafft' : 'Serie'}</div>`).join('');
  const chs = state.challenges.map((c) => {
    const st = L.challengeStatus(c, state.habits, state.logs, t);
    const names = c.habitIds.map((id) => habitById(id)?.name).filter(Boolean).map(esc).join(', ');
    const badge = st.state === 'won' ? 'Geschafft' : st.state === 'failed' ? 'Verpasst' : `Tag ${Math.min(c.days, L.diffDays(c.start, t) + 1)} von ${c.days}`;
    return `<section class="panel challenge ${st.state}">
      <div class="top"><h2 style="margin:0">${esc(c.name)}</h2><span class="badge">${badge}</span></div>
      <div class="track"><i style="width:${(st.passed / c.days) * 100}%"></i></div>
      <p class="hint">${st.passed}/${c.days} Tage · ${names || 'keine Gewohnheiten'}${st.failedOn ? ` · verpasst am ${L.parseKey(st.failedOn).toLocaleDateString('de-DE')}` : ''}</p>
      <div class="row">${st.state !== 'running' ? `<button class="btn ghost" data-act="ch-restart" data-id="${c.id}">Neu starten</button>` : ''}
      <button class="btn danger" data-act="ch-del" data-id="${c.id}">Entfernen</button></div></section>`;
  }).join('');
  return header('Ziele', 'Challenges und Abzeichen', `<button class="icon-btn" data-act="ch-new" aria-label="Neue Challenge">${icon('plus')}</button>`) +
    (chs || `<div class="empty" style="margin-bottom:16px">${icon('trophy')}<h2>Starte eine Challenge</h2><p>Wähle Gewohnheiten und eine Dauer, z. B. 30 oder 75 Tage. Jeder Tag zählt, an dem alles Geplante erledigt ist.</p><button class="btn" data-act="ch-new">Challenge anlegen</button></div>`) +
    `<section class="panel"><h2>Serien-Abzeichen</h2><p class="hint" style="margin-bottom:12px">Deine längste Serie: <b>${best} Tage</b></p><div class="badges">${medals}</div></section>`;
}

/* ---------- Tab: Mehr ---------- */

function renderMore() {
  const th = state.settings.theme;
  const archived = state.habits.filter((h) => h.archived);
  return header('Mehr') +
    `<h2 class="group-title">Gruppen</h2>
    <div class="menu">${state.groups.map((g) => `<div>${icon('folder')}<span class="grow">${esc(g.name)}</span>
      <button class="icon-btn" data-act="g-up" data-id="${g.id}" aria-label="${esc(g.name)} nach oben">${icon('up')}</button>
      <button class="icon-btn" data-act="g-ren" data-id="${g.id}" aria-label="${esc(g.name)} umbenennen">${icon('edit')}</button>
      <button class="icon-btn" data-act="g-del" data-id="${g.id}" aria-label="${esc(g.name)} löschen">${icon('trash')}</button></div>`).join('')}
      <button data-act="g-new">${icon('plus')}<span class="grow">Gruppe hinzufügen</span></button></div>
    <h2 class="group-title">Hilfe</h2>
    <div class="menu"><button data-act="legend">${icon('help')}<span class="grow">Symbole erklärt<br><small>Was Ringe, Flammen, Knöpfe und Kalenderfarben bedeuten</small></span></button></div>
    <h2 class="group-title">Darstellung</h2>
    <div class="menu"><div>${icon('moon')}<span class="grow">Design</span>
      <span class="seg">${[['dark', 'Dunkel'], ['light', 'Hell'], ['system', 'System']].map(([v, l]) => `<button data-act="theme" data-v="${v}" aria-pressed="${th === v}">${l}</button>`).join('')}</span></div></div>
    <h2 class="group-title">Erinnerungen</h2>
    <div class="menu"><button data-act="notify">${icon('bell')}<span class="grow">Benachrichtigungen ${state.settings.reminders ? 'an' : 'aus'}<br><small>Nur solange die App geöffnet ist oder im Hintergrund läuft.</small></span></button>
      <button data-act="ics">${icon('today')}<span class="grow">In den Kalender übernehmen<br><small>Zuverlässig, auch bei geschlossener App: ${habits().filter((h) => h.reminder).length} Gewohnheit(en) mit Uhrzeit. Nach Änderungen den alten Termin im Kalender löschen und neu übernehmen.</small></span></button></div>
    <h2 class="group-title">Daten</h2>
    <div class="menu">
      <button data-act="export">${icon('download')}<span class="grow">Backup exportieren<br><small>JSON-Datei, z. B. in iCloud Drive speichern</small></span></button>
      <label style="cursor:pointer">${icon('upload')}<span class="grow">Backup importieren</span><input type="file" accept="application/json,.json" data-act="import" class="sr-only"></label>
      ${archived.map((h) => `<button data-act="unarchive" data-id="${h.id}">${icon('archive')}<span class="grow">${esc(h.name)}<br><small>Archiviert – antippen zum Wiederherstellen</small></span></button>`).join('')}
      <button data-act="wipe" style="color:var(--danger)">${icon('trash')}<span class="grow">Alle Daten löschen</span></button></div>
    <h2 class="group-title">Als App installieren</h2>
    <div class="menu"><div>${icon('phone')}<span class="grow"><small>iPhone: In Safari auf „Teilen" tippen → „Zum Home-Bildschirm". Danach startet Faden wie eine App, auch offline. Alle Daten bleiben nur auf deinem Gerät.</small></span></div></div>
    <p class="about">${icon('faden')}<span><b>Faden</b> · Den Faden nicht verlieren</span></p>`;
}

/* ---------- Detail ---------- */

function openDetail(id, day) {
  ui.detail = id;
  ui.detailDay = day || ui.day;
  ui.calMonth = ui.detailDay.slice(0, 7);
  renderDetail();
  const d = $('#detail');
  if (!d.open) d.showModal();
}

function renderDetail() {
  const h = habitById(ui.detail);
  const d = $('#detail');
  if (!h) { if (d.open) d.close(); return; }
  const t = today();
  const key = ui.detailDay;
  const log = L.getLog(state.logs, h.id, key);
  const r30 = L.completionRate(h, state.logs, L.addDays(t, -29), t);
  const total = Object.values(state.logs[h.id] || {}).filter((l) => L.isDone(h, l)).length;
  const unitW = h.schedule?.kind === 'perWeek' ? 'Wochen' : 'Tage';

  // Kalender
  const [y, m] = ui.calMonth.split('-').map(Number);
  const first = `${y}-${String(m).padStart(2, '0')}-01`;
  const gridStart = L.weekStart(first);
  let cells = WD.map((w) => `<span class="wd">${w}</span>`).join('');
  // Kette: verbundene Tage samt überbrückter (nicht fälliger oder pausierter) Tage dazwischen
  const linkR = new Set(), bridge = new Set();
  for (let k = L.addDays(gridStart, -31); k <= L.addDays(gridStart, 41); k = L.addDays(k, 1)) {
    const n = L.chainNext(h, state.logs, k);
    if (!n) continue;
    linkR.add(k);
    for (let d = L.addDays(k, 1); d < n; d = L.addDays(d, 1)) { bridge.add(d); linkR.add(d); }
  }
  for (let i = 0; i < 42; i++) {
    const k = L.addDays(gridStart, i);
    if (i >= 35 && k.slice(0, 7) !== ui.calMonth) break;
    const lg = L.getLog(state.logs, h.id, k);
    const cls = [
      k.slice(0, 7) !== ui.calMonth ? 'out' : '',
      L.isDone(h, lg) ? 'done' : lg?.s === 'failed' ? 'failed' : lg?.s === 'skipped' ? 'skipped' : L.progress(h, lg) > 0 ? 'part' : '',
      k === t ? 'today' : '',
      linkR.has(k) && L.weekday(k) < 6 ? 'link' : '',
      bridge.has(k) ? 'bridge' : '',
    ].join(' ');
    cells += `<button class="cell ${cls}" data-act="cal-day" data-k="${k}" aria-pressed="${k === key}" ${k > t ? 'disabled' : ''} aria-label="${L.parseKey(k).toLocaleDateString('de-DE')}"><span class="n">${L.parseKey(k).getDate()}</span></button>`;
  }

  let control = '';
  if (h.type === 'count' || h.type === 'timer') {
    const v = h.type === 'timer' ? timerValue(h, key) : L.valueOf(h, log);
    const step = h.type === 'timer' ? 1 : Number(h.step) || 1;
    control = `<div class="field"><span class="lbl">Wert am ${L.parseKey(key).toLocaleDateString('de-DE')}</span>
      <div class="stepper"><button data-act="dec" data-s="${step}" aria-label="Weniger">${icon('minus')}</button>
      <output aria-live="polite">${fmt(v)} / ${fmt(L.targetOf(h))} ${esc(h.type === 'timer' ? 'min' : h.unit || '')}</output>
      <button data-act="inc" data-s="${step}" aria-label="Mehr">${icon('plus')}</button></div>
      ${h.type === 'timer' ? `<button class="btn ${state.timers[h.id] ? '' : 'ghost'} block" data-act="timer">${icon(state.timers[h.id] ? 'pause' : 'play')} ${state.timers[h.id] ? 'Timer stoppen' : 'Timer starten'}</button>` : ''}</div>`;
  }
  if (h.type === 'checklist') {
    control = `<div class="field"><span class="lbl">Schritte</span>${(h.steps || []).map((s, i) => `
      <button class="check-row" data-act="step" data-i="${i}" aria-pressed="${!!log?.steps?.[i]}"><span class="box">${icon('check')}</span><span>${esc(s)}</span></button>`).join('')}</div>`;
  }
  const status = log?.s === 'failed' ? 'failed' : log?.s === 'skipped' ? 'skipped' : L.isDone(h, log) ? 'done' : 'open';

  d.style.setProperty('--hc', h.color);
  d.innerHTML = `<div class="sheet-head"><button class="icon-btn" data-act="close" aria-label="Schließen">${icon('x')}</button>
    <h2>${esc(h.name)}</h2><button class="icon-btn" data-act="edit" data-id="${h.id}" aria-label="Bearbeiten">${icon('edit')}</button></div>
    <div class="sheet-body">
      <section class="hero-stat"><span class="lbl">Aktuelle Serie</span>
        <b><span class="flame">${icon('flame')}</span>${L.streak(h, state.logs, t)} <small>${unitW}</small></b></section>
      <div class="stats-row">
        <div><b>${L.bestStreak(h, state.logs, t)}</b><span>Beste Serie</span></div>
        <div><b>${r30 == null ? '–' : Math.round(r30 * 100) + ' %'}</b><span>Quote 30 Tage</span></div>
        <div><b>${total}</b><span>Mal erledigt</span></div></div>
      <div class="cal"><div class="cal-head"><button class="icon-btn" data-act="cal-prev" aria-label="Voriger Monat">${icon('left')}</button>
        <span>${MONTHS[m - 1]} ${y}</span><button class="icon-btn" data-act="cal-next" aria-label="Nächster Monat">${icon('right')}</button></div>
        <div class="cal-grid">${cells}</div>
        <button class="hint legend-link" data-act="legend">${icon('help')} Was bedeuten die Farben?</button></div>
      ${control}
      <div class="field"><span class="lbl">Status am ${L.parseKey(key).toLocaleDateString('de-DE')}</span>
      <div class="statusbar">
        <button data-act="st" data-v="done" aria-pressed="${status === 'done'}">${icon('check')}Erledigt</button>
        <button data-act="st" data-v="skipped" aria-pressed="${status === 'skipped'}">${icon('skip')}Pause</button>
        <button data-act="st" data-v="failed" aria-pressed="${status === 'failed'}">${icon('x')}Verpasst</button>
        <button data-act="st" data-v="open" aria-pressed="${status === 'open'}">${icon('undo')}Offen</button></div>
      <p class="hint">„Pause" (z. B. krank oder Urlaub) unterbricht die Serie nicht.</p></div>
      ${h.note ? `<p class="hint">${esc(h.note)}</p>` : ''}
    </div>`;
}

/* ---------- Legende ---------- */

function renderLegend() {
  const c = 'var(--done)';
  const item = (vis, title, text) => `<div class="lg"><span class="lg-vis">${vis}</span><span><b>${title}</b><br><small>${text}</small></span></div>`;
  const cell = (cls, n = 8) => `<span class="cell ${cls}" style="--hc:${c};width:34px" aria-hidden="true">${n}</span>`;
  const act = (name, cls = '') => `<span class="act ${cls}" style="--hc:${c};width:40px;height:40px" aria-hidden="true">${icon(name)}</span>`;
  $('#legend').innerHTML = `<div class="sheet-head"><button class="icon-btn" data-act="close" aria-label="Schließen">${icon('x')}</button><h2>Symbole erklärt</h2><span style="width:44px"></span></div>
    <div class="sheet-body">
      <h3 class="group-title first">Auf der Karte</h3>
      ${item(`<span class="ring" style="--hc:${c}">${ring(0.6, c)}<span class="glyph">${icon('drop', 'i glyph')}</span></span>`, 'Fortschrittsring', 'Füllt sich, je näher du dem Tagesziel kommst. Voll = geschafft. In der Mitte das Symbol der Gewohnheit.')}
      ${item(`<span class="streak-demo">${icon('flame')}5</span>`, 'Flamme = Serie', 'So viele Tage hintereinander geschafft. Mit „W" dahinter: Wochen (bei „X× pro Woche"). Heute noch offen bricht die Serie nicht.')}
      ${item(`<span class="mini-ring">${ring(0.7, 'var(--primary)', 30, 3)}<b>14</b></span>`, 'Wochenleiste', 'Ring unter jedem Tag: Anteil der an dem Tag erledigten Gewohnheiten. Grün = alles geschafft. Tag antippen zum Nachtragen.')}
      ${item('<span class="chain-demo"><i></i><i></i><i></i></span>', 'Kette', 'Geschaffte Tage werden verbunden, solange die Serie hält. Die Linie läuft auch durch Tage, an denen die Gewohnheit nicht dran war oder pausiert ist – z. B. Di und Do bei „Mo, Mi, Fr". Bei „X× pro Woche" verbindet sie alle Tage einer Woche, die ihr Ziel erreicht hat.')}
      ${item('<span class="card-demo">Blass</span>', 'Blasse Karte', 'Für heute erledigt – oder das Wochenziel ist schon erreicht. Rutscht nach unten.')}
      <h3 class="group-title">Knöpfe rechts</h3>
      ${item(act('check'), 'Abhaken', 'Ja/Nein-Gewohnheit erledigen. Nochmal tippen macht es rückgängig.')}
      ${item(act('check', 'on'), 'Erledigt', 'Farbig gefüllt = für diesen Tag geschafft.')}
      ${item(act('plus'), 'Plus', 'Zähl-Gewohnheit: jeder Tipp zählt einen Schritt hoch (z. B. +1 Glas).')}
      ${item(act('play'), 'Start', 'Timer starten. Läuft er, wird der Knopf orange mit Pause-Zeichen; Stopp addiert die Minuten.')}
      ${item(act('right'), 'Pfeil', 'Checkliste: öffnet die einzelnen Schritte zum Abhaken.')}
      <h3 class="group-title">Kalender</h3>
      ${item(cell('done'), 'Gefüllt', 'Ziel an diesem Tag erreicht.')}
      ${item(cell('part'), 'Halb gefüllt', 'Angefangen, aber Ziel nicht erreicht.')}
      ${item(cell('skipped'), 'Gestreift', 'Pause (z. B. krank, Urlaub) – die Serie bleibt bestehen.')}
      ${item(cell('failed'), 'Roter Rand', 'Als verpasst markiert.')}
      ${item(cell('today', 16), 'Umrandet', 'Heute.')}
      ${item(cell(''), 'Grau', 'Nichts eingetragen.')}
      <h3 class="group-title">Status-Knöpfe im Detail</h3>
      ${item(icon('check'), 'Erledigt', 'Tag als geschafft markieren, auch nachträglich.')}
      ${item(icon('skip'), 'Pause', 'Tag zählt nicht mit, Serie bleibt.')}
      ${item(icon('x'), 'Verpasst', 'Bewusst nicht geschafft – beendet die Serie.')}
      ${item(icon('undo'), 'Offen', 'Eintrag für den Tag zurücksetzen.')}
      <h3 class="group-title">Ziele</h3>
      ${item(`<span class="medal got" style="padding:4px"><span class="m" style="width:36px;height:36px">${icon('trophy')}</span></span>`, 'Pokal', 'Abzeichen für Serien von 3, 7, 14, 30, 66, 100, 180 und 365 Tagen.')}
    </div>`;
}

/* ---------- Editor ---------- */

function openEditor(id) {
  const h = id ? structuredClone(habitById(id)) : {
    id: null, name: '', type: 'check', target: 1, step: 1, unit: '', icon: 'check',
    color: COLORS[state.habits.length % COLORS.length], schedule: { kind: 'daily', days: [0, 1, 2, 3, 4], n: 3 },
    groupId: state.groups[0]?.id || null, reminder: '', steps: [], note: '',
  };
  h.schedule = { days: [0, 1, 2, 3, 4], n: 3, ...h.schedule };
  ui.editor = h;
  renderEditor();
  const d = $('#editor');
  if (!d.open) d.showModal();
  setTimeout(() => $('#f-name')?.focus(), 50);
}

function renderEditor(err = '') {
  const h = ui.editor;
  const types = [['check', 'Ja/Nein'], ['count', 'Zählen'], ['timer', 'Timer'], ['checklist', 'Checkliste']];
  const kinds = [['daily', 'Täglich'], ['weekdays', 'Wochentage'], ['perWeek', 'X× pro Woche'], ['everyN', 'Alle N Tage']];
  const s = h.schedule;
  $('#editor').innerHTML = `<form method="dialog" id="ed-form" novalidate>
    <div class="sheet-head"><button type="button" class="icon-btn" data-act="close" aria-label="Abbrechen">${icon('x')}</button>
      <h2>${h.id ? 'Bearbeiten' : 'Neue Gewohnheit'}</h2><button type="submit" class="btn" style="min-height:40px;padding:0 16px">Sichern</button></div>
    <div class="sheet-body">
      <div class="field"><label for="f-name">Name</label><input id="f-name" class="input" name="name" maxlength="60" value="${esc(h.name)}" placeholder="z. B. Wasser trinken" autocomplete="off" required></div>
      ${err ? `<p class="err" role="alert">${esc(err)}</p>` : ''}
      <div class="field"><span class="lbl">Art</span><div class="seg">${types.map(([v, l]) => `<button type="button" data-act="ed-type" data-v="${v}" aria-pressed="${h.type === v}">${l}</button>`).join('')}</div></div>
      ${h.type === 'count' ? `<div class="row">
        <div class="field"><label for="f-target">Ziel</label><input id="f-target" class="input" name="target" type="number" inputmode="decimal" min="1" step="any" value="${esc(h.target)}"></div>
        <div class="field"><label for="f-unit">Einheit</label><input id="f-unit" class="input" name="unit" maxlength="16" value="${esc(h.unit)}" placeholder="Gläser"></div>
        <div class="field"><label for="f-step">Pro Tipp</label><input id="f-step" class="input" name="step" type="number" inputmode="decimal" min="0.1" step="any" value="${esc(h.step || 1)}"></div></div>` : ''}
      ${h.type === 'timer' ? `<div class="field"><label for="f-target">Ziel in Minuten</label><input id="f-target" class="input" name="target" type="number" inputmode="numeric" min="1" value="${esc(h.target)}"></div>` : ''}
      ${h.type === 'checklist' ? `<div class="field"><label for="f-steps">Schritte (einer pro Zeile)</label><textarea id="f-steps" class="input" name="steps" rows="4" style="padding:12px 16px">${esc((h.steps || []).join('\n'))}</textarea></div>` : ''}
      <div class="field"><span class="lbl">Wiederholung</span><div class="seg">${kinds.map(([v, l]) => `<button type="button" data-act="ed-kind" data-v="${v}" aria-pressed="${s.kind === v}">${l}</button>`).join('')}</div>
        ${s.kind === 'weekdays' ? `<div class="seg">${WD.map((w, i) => `<button type="button" class="chip" data-act="ed-wd" data-v="${i}" aria-pressed="${s.days.includes(i)}">${w}</button>`).join('')}</div>` : ''}
        ${s.kind === 'perWeek' ? `<div class="row"><label for="f-n" class="hint" style="flex:2">Wie oft pro Woche?</label><input id="f-n" class="input" name="n" type="number" min="1" max="7" value="${esc(s.n)}"></div>` : ''}
        ${s.kind === 'everyN' ? `<div class="row"><label for="f-n" class="hint" style="flex:2">Alle wie viele Tage? (gezählt ab letzter Erledigung)</label><input id="f-n" class="input" name="n" type="number" min="2" max="365" value="${esc(s.n)}"></div>` : ''}</div>
      ${state.groups.length ? `<div class="field"><label for="f-group">Gruppe</label><select id="f-group" class="input" name="group"><option value="">Keine</option>${state.groups.map((g) => `<option value="${g.id}" ${h.groupId === g.id ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}</select></div>` : ''}
      <div class="field"><span class="lbl">Symbol: ${esc(ICON_LABELS[h.icon] || '')}</span><div class="iconpick">${HABIT_ICONS.map((n) => `<button type="button" data-act="ed-icon" data-v="${n}" aria-pressed="${h.icon === n}" title="${ICON_LABELS[n]}">${icon(n)}<small>${ICON_LABELS[n]}</small></button>`).join('')}</div></div>
      <div class="field"><span class="lbl">Farbe</span><div class="swatches">${COLORS.map((c) => `<button type="button" class="swatch" style="--c:${c}" data-act="ed-color" data-v="${c}" aria-pressed="${h.color === c}" aria-label="Farbe ${c}"></button>`).join('')}</div></div>
      <div class="field"><label for="f-rem">Erinnerung (optional)</label><p class="hint">Für Erinnerungen bei geschlossener App: danach unter Mehr → „In den Kalender übernehmen".</p><input id="f-rem" class="input" name="reminder" type="time" value="${esc(h.reminder || '')}"></div>
      <div class="field"><label for="f-note">Notiz / Warum? (optional)</label><input id="f-note" class="input" name="note" maxlength="140" value="${esc(h.note || '')}" placeholder="Damit ich morgens wach bin"></div>
      ${h.id ? `<div class="row"><button type="button" class="btn ghost" data-act="archive">${icon('archive')} Archivieren</button><button type="button" class="btn danger" data-act="delete">${icon('trash')} Löschen</button></div>` : ''}
    </div></form>`;
}

function readEditorForm() {
  const f = $('#ed-form');
  if (!f) return;
  const h = ui.editor;
  const v = (n) => f.elements[n]?.value;
  if (v('name') !== undefined) h.name = v('name');
  if (v('target') !== undefined) h.target = Number(v('target'));
  if (v('unit') !== undefined) h.unit = v('unit');
  if (v('step') !== undefined) h.step = Number(v('step'));
  if (v('steps') !== undefined) h.steps = v('steps').split('\n').map((x) => x.trim()).filter(Boolean);
  if (v('n') !== undefined) h.schedule.n = Number(v('n'));
  if (v('group') !== undefined) h.groupId = v('group') || null;
  if (v('reminder') !== undefined) h.reminder = v('reminder');
  if (v('note') !== undefined) h.note = v('note');
}

function saveEditor() {
  readEditorForm();
  const h = ui.editor;
  h.name = h.name.trim();
  if (!h.name) return renderEditor('Bitte gib einen Namen ein.');
  if ((h.type === 'count' || h.type === 'timer') && !(h.target > 0)) return renderEditor('Das Ziel muss größer als 0 sein.');
  if (h.type === 'checklist' && !h.steps.length) return renderEditor('Füge mindestens einen Schritt hinzu.');
  if (h.schedule.kind === 'weekdays' && !h.schedule.days.length) return renderEditor('Wähle mindestens einen Wochentag.');
  if (h.schedule.kind === 'perWeek' && !(h.schedule.n >= 1 && h.schedule.n <= 7)) return renderEditor('Pro Woche: 1 bis 7 Mal.');
  if (h.schedule.kind === 'everyN' && !(h.schedule.n >= 2)) return renderEditor('Mindestens alle 2 Tage.');
  if (h.type === 'check') h.target = 1;
  if (h.id) {
    Object.assign(habitById(h.id), h);
  } else {
    h.id = uid();
    h.start = today();
    h.order = state.habits.length;
    state.habits.push(h);
  }
  $('#editor').close();
  commit();
  if ($('#detail').open) renderDetail();
  showToast(`„${h.name}" gespeichert`);
}

/* ---------- Challenge-Dialog ---------- */

function openChallengeEditor() {
  ui.ch = { name: '', days: 30, habitIds: habits().map((h) => h.id) };
  renderChallengeEditor();
  $('#chdlg').showModal();
}

function renderChallengeEditor(err = '') {
  const c = ui.ch;
  $('#chdlg').innerHTML = `<form method="dialog" id="ch-form" novalidate>
    <div class="sheet-head"><button type="button" class="icon-btn" data-act="close" aria-label="Abbrechen">${icon('x')}</button><h2>Neue Challenge</h2>
    <button type="submit" class="btn" style="min-height:40px;padding:0 16px">Starten</button></div>
    <div class="sheet-body">
      <div class="field"><label for="c-name">Name</label><input id="c-name" class="input" name="name" maxlength="40" value="${esc(c.name)}" placeholder="z. B. 30 Tage Morgenroutine"></div>
      ${err ? `<p class="err" role="alert">${esc(err)}</p>` : ''}
      <div class="field"><span class="lbl">Dauer</span><div class="seg">${CHALLENGE_DAYS.map((d) => `<button type="button" data-act="c-days" data-v="${d}" aria-pressed="${c.days === d}">${d} Tage</button>`).join('')}</div></div>
      <div class="field"><span class="lbl">Gewohnheiten</span><div class="seg">${habits().map((h) => `<button type="button" class="chip" data-act="c-h" data-v="${h.id}" aria-pressed="${c.habitIds.includes(h.id)}">${esc(h.name)}</button>`).join('') || '<p class="hint">Lege zuerst Gewohnheiten an.</p>'}</div></div>
      <p class="hint">Ein Tag zählt, wenn alle an diesem Tag geplanten Gewohnheiten erledigt oder pausiert sind. Ein verpasster Tag beendet die Challenge – du kannst sie aber neu starten.</p>
    </div></form>`;
}

/* ---------- Feedback ---------- */

let toastTimer;
function showToast(msg, undo) {
  clearTimeout(toastTimer);
  $('#toast').innerHTML = `<div class="toast" role="status">${esc(msg)}${undo ? '<button data-act="undo">Rückgängig</button>' : ''}</div>`;
  ui.undo = undo || null;
  toastTimer = setTimeout(() => { $('#toast').innerHTML = ''; ui.undo = null; }, 4000);
}

function celebrate(h) {
  if (navigator.vibrate) navigator.vibrate(18);
  const st = L.streak(h, state.logs, today());
  if (MILESTONES.includes(st)) showToast(`${st} am Stück: ${h.name}`);
  document.querySelector(`.card [data-id="${h.id}"].act`)?.classList.add('pop');
}

/* ---------- Beispiel-Daten ---------- */

function loadSamples() {
  const g1 = { id: uid(), name: 'Morgen' }, g2 = { id: uid(), name: 'Tagsüber' }, g3 = { id: uid(), name: 'Abend' };
  state.groups.push(g1, g2, g3);
  const start = L.addDays(today(), -40);
  const mk = (o) => ({ id: uid(), start, order: state.habits.length, unit: '', step: 1, target: 1, reminder: '', steps: [], note: '', schedule: { kind: 'daily' }, ...o });
  const hs = [
    mk({ name: 'Wasser trinken', type: 'count', target: 8, unit: 'Gläser', icon: 'drop', color: '#38bdf8', groupId: g2.id }),
    mk({ name: 'Lesen', type: 'timer', target: 20, icon: 'book', color: '#a78bfa', groupId: g3.id }),
    mk({ name: 'Sport', type: 'check', icon: 'dumbbell', color: '#22c55e', groupId: g2.id, schedule: { kind: 'perWeek', n: 3 } }),
    mk({ name: 'Morgenroutine', type: 'checklist', steps: ['Bett machen', 'Glas Wasser', '5 Min. dehnen'], icon: 'sun', color: '#f59e0b', groupId: g1.id }),
    mk({ name: 'Meditieren', type: 'check', icon: 'brain', color: '#2dd4bf', groupId: g1.id, schedule: { kind: 'weekdays', days: [0, 1, 2, 3, 4] } }),
  ];
  state.habits.push(...hs);
  for (let i = 40; i >= 1; i--) {
    const k = L.addDays(today(), -i);
    for (const h of hs) {
      if (Math.random() < 0.22 || !L.isDue(h, k, state.logs)) continue;
      if (h.type === 'count') state.logs[h.id] = { ...state.logs[h.id], [k]: { v: Math.random() < 0.8 ? 8 : 5 } };
      else if (h.type === 'timer') state.logs[h.id] = { ...state.logs[h.id], [k]: { v: Math.random() < 0.8 ? 22 : 10 } };
      else if (h.type === 'checklist') state.logs[h.id] = { ...state.logs[h.id], [k]: { steps: [true, true, Math.random() < 0.8] } };
      else if (h.schedule.kind === 'perWeek') { if (Math.random() < 0.45) state.logs[h.id] = { ...state.logs[h.id], [k]: { s: 'done', v: 1 } }; }
      else state.logs[h.id] = { ...state.logs[h.id], [k]: { s: 'done', v: 1 } };
    }
  }
  state.challenges.push({ id: uid(), name: '21 Tage Morgenroutine', days: 21, habitIds: [hs[3].id], start: L.addDays(today(), -3) });
  commit();
  showToast('Beispiele geladen');
}

/* ---------- Erinnerungen ---------- */

async function toggleNotify() {
  if (state.settings.reminders) { state.settings.reminders = false; return commit(); }
  if (!('Notification' in window)) return showToast('Dieses Gerät unterstützt keine Benachrichtigungen. Auf dem iPhone: erst zum Home-Bildschirm hinzufügen.');
  const p = await Notification.requestPermission();
  state.settings.reminders = p === 'granted';
  commit();
  showToast(p === 'granted' ? 'Erinnerungen aktiviert' : 'Benachrichtigungen wurden nicht erlaubt');
}

async function checkReminders() {
  if (!state.settings.reminders || Notification?.permission !== 'granted') return;
  const now = new Date();
  const hm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const t = today();
  for (const h of habits()) {
    if (!h.reminder || h.reminder > hm) continue;
    if (state.notified[h.id] === t) continue;
    if (!L.isDue(h, t, state.logs) || L.isSatisfied(h, t, state.logs)) continue;
    state.notified[h.id] = t;
    save(state);
    const reg = await navigator.serviceWorker?.getRegistration();
    const opts = { body: `Zeit für „${h.name}"`, icon: 'icons/icon-192.png', tag: h.id };
    if (reg) reg.showNotification('Faden', opts); else new Notification('Faden', opts);
  }
}

/* ---------- Rendering + Events ---------- */

function render() {
  applyTheme();
  const view = { today: renderToday, stats: renderStats, goals: renderGoals, more: renderMore }[ui.tab];
  $('#view').innerHTML = view();
  $('#fab').hidden = ui.tab !== 'today' || !habits().length;
  document.querySelectorAll('nav.tabs button').forEach((b) => b.setAttribute('aria-current', b.dataset.tab === ui.tab ? 'page' : 'false'));
  if ($('#detail').open) renderDetail();
}

const actions = {
  tab: (el) => { ui.tab = el.dataset.tab; render(); scrollTo(0, 0); },
  day: (el) => { ui.day = el.dataset.k; render(); },
  today: () => { ui.day = today(); render(); },
  new: () => openEditor(),
  samples: loadSamples,
  open: (el) => openDetail(el.dataset.id, ui.tab === 'today' ? ui.day : today()),
  quick: (el) => quickAction(habitById(el.dataset.id), ui.day),
  close: (el) => el.closest('dialog').close(),
  edit: (el) => openEditor(el.dataset.id),
  'cal-prev': () => { const [y, m] = ui.calMonth.split('-').map(Number); const d = new Date(y, m - 2, 1); ui.calMonth = L.dateKey(d).slice(0, 7); renderDetail(); },
  'cal-next': () => { const [y, m] = ui.calMonth.split('-').map(Number); const d = new Date(y, m, 1); ui.calMonth = L.dateKey(d).slice(0, 7); renderDetail(); },
  'cal-day': (el) => { ui.detailDay = el.dataset.k; renderDetail(); },
  inc: (el) => { const h = habitById(ui.detail); setLog(h, ui.detailDay, { v: Math.round((L.valueOf(h, L.getLog(state.logs, h.id, ui.detailDay)) + Number(el.dataset.s)) * 10) / 10, s: undefined }); commit(); },
  dec: (el) => { const h = habitById(ui.detail); setLog(h, ui.detailDay, { v: Math.max(0, Math.round((L.valueOf(h, L.getLog(state.logs, h.id, ui.detailDay)) - Number(el.dataset.s)) * 10) / 10), s: undefined }); commit(); },
  timer: () => toggleTimer(habitById(ui.detail), ui.detailDay),
  step: (el) => {
    const h = habitById(ui.detail);
    const log = L.getLog(state.logs, h.id, ui.detailDay);
    const steps = [...(log?.steps || h.steps.map(() => false))];
    steps[Number(el.dataset.i)] = !steps[Number(el.dataset.i)];
    setLog(h, ui.detailDay, { steps, s: undefined });
    commit();
  },
  st: (el) => {
    const h = habitById(ui.detail);
    const v = el.dataset.v;
    if (v === 'open') setLog(h, ui.detailDay, { s: undefined, v: 0, steps: [] });
    else if (v === 'done') setLog(h, ui.detailDay, { s: 'done', v: Math.max(L.valueOf(h, L.getLog(state.logs, h.id, ui.detailDay)), L.targetOf(h)) });
    else setLog(h, ui.detailDay, { s: v });
    commit();
  },
  'ed-type': (el) => { readEditorForm(); ui.editor.type = el.dataset.v; if (el.dataset.v === 'timer' && ui.editor.target < 2) ui.editor.target = 10; renderEditor(); },
  'ed-kind': (el) => { readEditorForm(); ui.editor.schedule.kind = el.dataset.v; if (el.dataset.v === 'everyN' && ui.editor.schedule.n < 2) ui.editor.schedule.n = 2; renderEditor(); },
  'ed-wd': (el) => { readEditorForm(); const d = ui.editor.schedule.days; const i = Number(el.dataset.v); ui.editor.schedule.days = d.includes(i) ? d.filter((x) => x !== i) : [...d, i].sort(); renderEditor(); },
  'ed-icon': (el) => { readEditorForm(); ui.editor.icon = el.dataset.v; renderEditor(); },
  'ed-color': (el) => { readEditorForm(); ui.editor.color = el.dataset.v; renderEditor(); },
  archive: () => { const h = habitById(ui.editor.id); h.archived = true; $('#editor').close(); $('#detail').close(); commit(); showToast(`„${h.name}" archiviert`, () => { h.archived = false; commit(); }); },
  delete: () => {
    const h = habitById(ui.editor.id);
    if (!confirm(`„${h.name}" und den gesamten Verlauf löschen?`)) return;
    const snapshot = JSON.stringify(state);
    state.habits = state.habits.filter((x) => x.id !== h.id);
    delete state.logs[h.id];
    delete state.timers[h.id];
    state.challenges.forEach((c) => { c.habitIds = c.habitIds.filter((x) => x !== h.id); });
    $('#editor').close(); $('#detail').close(); commit();
    showToast('Gelöscht', () => { state = JSON.parse(snapshot); commit(); });
  },
  'ch-new': () => { if (!habits().length) return showToast('Lege zuerst eine Gewohnheit an'); openChallengeEditor(); },
  'c-days': (el) => { ui.ch.name = $('#c-name').value; ui.ch.days = Number(el.dataset.v); renderChallengeEditor(); },
  'c-h': (el) => { ui.ch.name = $('#c-name').value; const id = el.dataset.v; ui.ch.habitIds = ui.ch.habitIds.includes(id) ? ui.ch.habitIds.filter((x) => x !== id) : [...ui.ch.habitIds, id]; renderChallengeEditor(); },
  'ch-del': (el) => { const snapshot = JSON.stringify(state.challenges); state.challenges = state.challenges.filter((c) => c.id !== el.dataset.id); commit(); showToast('Challenge entfernt', () => { state.challenges = JSON.parse(snapshot); commit(); }); },
  'ch-restart': (el) => { const c = state.challenges.find((x) => x.id === el.dataset.id); c.start = today(); commit(); },
  'g-new': () => { const n = prompt('Name der Gruppe (z. B. Morgen, Arbeit, Abend)'); if (n?.trim()) { state.groups.push({ id: uid(), name: n.trim().slice(0, 30) }); commit(); } },
  'g-ren': (el) => { const g = state.groups.find((x) => x.id === el.dataset.id); const n = prompt('Neuer Name', g.name); if (n?.trim()) { g.name = n.trim().slice(0, 30); commit(); } },
  'g-up': (el) => { const i = state.groups.findIndex((x) => x.id === el.dataset.id); if (i > 0) { [state.groups[i - 1], state.groups[i]] = [state.groups[i], state.groups[i - 1]]; commit(); } },
  'g-del': (el) => { const g = state.groups.find((x) => x.id === el.dataset.id); if (!confirm(`Gruppe „${g.name}" löschen? Die Gewohnheiten bleiben erhalten.`)) return; state.groups = state.groups.filter((x) => x !== g); state.habits.forEach((h) => { if (h.groupId === g.id) h.groupId = null; }); commit(); },
  theme: (el) => { state.settings.theme = el.dataset.v; commit(); },
  legend: () => { renderLegend(); const d = $('#legend'); if (!d.open) d.showModal(); },
  notify: toggleNotify,
  ics: () => {
    const withTime = habits().filter((h) => h.reminder);
    if (!withTime.length) return showToast('Erst bei einer Gewohnheit eine Erinnerungszeit eintragen');
    const blob = new Blob([L.buildICS(habits(), today())], { type: 'text/calendar;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    // iPhone/iPad: ohne download-Attribut öffnet sich direkt „Zum Kalender hinzufügen"
    const ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    if (!ios) a.download = 'faden-erinnerungen.ics';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    showToast(ios ? 'Im Fenster „Alle hinzufügen" tippen' : 'Kalenderdatei gespeichert – öffnen zum Importieren');
  },
  unarchive: (el) => { habitById(el.dataset.id).archived = false; commit(); showToast('Wiederhergestellt'); },
  export: () => {
    const blob = new Blob([JSON.stringify({ ...state, timers: {}, notified: {} }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `faden-backup-${today()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  },
  wipe: () => { if (!confirm('Wirklich alle Gewohnheiten und den gesamten Verlauf löschen?')) return; state = emptyState(); commit(); showToast('Alles gelöscht'); },
  undo: () => { ui.undo?.(); $('#toast').innerHTML = ''; },
};

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (!el || el.tagName === 'INPUT') return;
  const fn = actions[el.dataset.act];
  if (fn) { e.preventDefault(); fn(el); }
});

document.addEventListener('submit', (e) => {
  e.preventDefault();
  if (e.target.id === 'ed-form') saveEditor();
  if (e.target.id === 'ch-form') {
    ui.ch.name = $('#c-name').value.trim() || `${ui.ch.days} Tage`;
    if (!ui.ch.habitIds.length) return renderChallengeEditor('Wähle mindestens eine Gewohnheit.');
    state.challenges.push({ id: uid(), name: ui.ch.name, days: ui.ch.days, habitIds: ui.ch.habitIds, start: today() });
    $('#chdlg').close();
    commit();
  }
});

document.addEventListener('change', async (e) => {
  if (e.target.dataset.act !== 'import') return;
  const file = e.target.files[0];
  if (!file) return;
  try {
    const data = validateImport(JSON.parse(await file.text()));
    if (!confirm(`Backup mit ${data.habits.length} Gewohnheiten laden? Aktuelle Daten werden ersetzt.`)) return;
    state = data;
    commit();
    showToast('Backup geladen');
  } catch (err) {
    showToast(`Import fehlgeschlagen: ${err.message}`);
  } finally {
    e.target.value = '';
  }
});

// Klick auf den abgedunkelten Hintergrund schließt Sheets
document.querySelectorAll('dialog').forEach((d) => d.addEventListener('click', (e) => { if (e.target === d) d.close(); }));
$('#detail').addEventListener('close', () => { ui.detail = null; });

// Tageswechsel + laufende Timer + Erinnerungen
let lastDay = today();
setInterval(() => {
  if (today() !== lastDay) { if (ui.day === lastDay) ui.day = today(); lastDay = today(); render(); }
  if (Object.keys(state.timers).length) {
    document.querySelectorAll('[data-live] .val').forEach((el) => {
      const id = el.closest('.card').querySelector('[data-id]').dataset.id;
      el.textContent = valueText(habitById(id), ui.day).replace(/&amp;/g, '&');
    });
    if ($('#detail').open && state.timers[ui.detail]) { const o = $('#detail output'); if (o) { const h = habitById(ui.detail); o.textContent = `${fmt(timerValue(h, ui.detailDay))} / ${fmt(L.targetOf(h))} min`; } }
    for (const [id, t] of Object.entries(state.timers)) {
      const h = habitById(id);
      if (h && !L.isDone(h, L.getLog(state.logs, id, t.day)) && timerValue(h, t.day) >= L.targetOf(h)) toggleTimer(h, t.day);
    }
  }
}, 1000);
setInterval(checkReminders, 30000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { render(); checkReminders(); } });

if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js');

render();
checkReminders();
