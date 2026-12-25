// Domain logic: schedules, streaks, votes, compounding, Goldilocks.
import { state, put, remove, batch } from './store.js';
import { todayKey, addDays, weekday, daysBetween, uid, dateKey } from './util.js';

export const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];

// Earthy inks that read well on paper and on charcoal.
export const COLORS = ['#E0533A', '#3D8A5F', '#D39A2A', '#4C6FC0', '#8C5BA6', '#2F9A96', '#CF5C82', '#7F8F3A', '#8A8174', '#4A9BCB'];
export const EMOJIS = ['📚', '🏃', '🧘', '💧', '🥗', '✍️', '🛏️', '🎸', '💪', '🧠', '🌱', '☀️', '🚶', '🦷', '💊', '🧹', '💰', '📵', '🍎', '🎨', '🗣️', '🧑‍💻', '🙏', '❤️', '🚴', '🏊', '🍵', '🎯', '📝', '🌙', '🚭', '🍷', '🍫', '🛑', '📱', '🎮', '😴', '🧊', '🎧', '⭐'];

// Suggest an emoji from the habit's name (Italian + English keywords).
const EMOJI_HINTS = [
  [/legg|libr|lettur|read|book/i, '📚'], [/corr|corsa|run|jog/i, '🏃'], [/medit|respir|mindful|breath/i, '🧘'],
  [/yoga|stretch|allung/i, '🧘'], [/acqua|bere|water|hydrat/i, '💧'], [/cammin|passegg|walk|passi|steps/i, '🚶'],
  [/palestr|allen|flession|push|gym|workout|squat|pesi|weights/i, '💪'], [/scriv|diario|journal|writ/i, '✍️'],
  [/dorm|sonno|sleep|nanna/i, '😴'], [/denti|filo|tooth|teeth|floss/i, '🦷'], [/vitamin|integrat|pill|medicin/i, '💊'],
  [/pulir|pulizi|ordin|riordin|clean|tidy|declutter/i, '🧹'], [/rispar|soldi|budget|spes|money|sav/i, '💰'],
  [/fum|sigar|smok|cigar/i, '🚭'], [/alcol|vino|birra|alcoh|wine|beer|drink/i, '🍷'], [/zucch|dolc|cioccol|sugar|sweet|chocol|snack/i, '🍫'],
  [/social|telefon|smartphone|scroll|phone|instagram|tiktok/i, '📱'], [/videog|gaming|game/i, '🎮'],
  [/frutt|verdur|insalat|fruit|veg|salad/i, '🥗'], [/chitarr|pianofort|suon|music|guitar|piano/i, '🎸'],
  [/studi|impar|corso|lingu|ingles|study|learn|language|course/i, '🧠'], [/codice|program|code|coding/i, '🧑‍💻'],
  [/bici|cicl|bike|cycl/i, '🚴'], [/nuot|piscin|swim/i, '🏊'], [/tè|tisana|tea/i, '🍵'], [/gratitud|grazie|grateful|gratitude/i, '🙏'],
  [/disegn|dipin|draw|paint|sketch/i, '🎨'], [/doccia fredd|cold shower|ghiacci/i, '🧊'], [/podcast|ascolt|listen|audiobook/i, '🎧'],
  [/piant|giardin|plant|garden/i, '🌱'], [/svegli|alba|wake|sunrise|mattin/i, '☀️'], [/letto|bed|sera|evening/i, '🌙'],
  [/chiam|famigl|amic|call|family|friend/i, '❤️'], [/pianific|plan|agenda|todo|priorit/i, '🎯'],
];
// Keywords must start a word: "scorrere" is not "correre".
const HINTS = EMOJI_HINTS.map(([re, e]) => [new RegExp(`(?:^|[^\\p{L}])(?:${re.source})`, 'iu'), e]);

export function suggestEmoji(name) {
  for (const [re, e] of HINTS) if (re.test(name || '')) return e;
  return null;
}

export const habits = ({ archived = false } = {}) =>
  Object.values(state.habits)
    .filter((h) => !!h.archived === archived)
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || (a.createdAt || '').localeCompare(b.createdAt || ''));

export const identities = () =>
  Object.values(state.identities).sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''));

export const habitsOf = (identityId) => habits().filter((h) => h.identityId === identityId);

export const checkId = (hid, key) => `${hid}_${key}`;
export const getCheck = (hid, key) => state.checkins[checkId(hid, key)];

export function isScheduled(h, key) {
  if (key < (h.startDate || '0000')) return false;
  return (h.days && h.days.length ? h.days : ALL_DAYS).includes(weekday(key));
}

export const isSuccess = (c) => !!c && (c.status === 'done' || c.status === 'min');

/** success | min | skip | fail | pending | off */
export function dayResult(h, key, today = todayKey()) {
  if (!isScheduled(h, key) || key > today) return 'off';
  const c = getCheck(h.id, key);
  if (c) {
    if (c.status === 'done') return 'success';
    if (c.status === 'min') return 'min';
    if (c.status === 'skip') return 'skip';
    return 'fail';
  }
  return key === today ? 'pending' : 'fail';
}

export function setCheck(h, key, status, note) {
  const id = checkId(h.id, key);
  if (!status) { remove('checkins', id); return; }
  const prev = state.checkins[id];
  put('checkins', { id, habitId: h.id, date: key, status, note: note ?? prev?.note ?? '', at: new Date().toISOString() });
}

export function streak(h, today = todayKey()) {
  let n = 0;
  let k = today;
  const start = h.startDate || today;
  if (dayResult(h, k, today) === 'pending') k = addDays(k, -1);
  for (let i = 0; i < 3660 && k >= start; i++, k = addDays(k, -1)) {
    const r = dayResult(h, k, today);
    if (r === 'success' || r === 'min') n++;
    else if (r === 'fail') break;
  }
  return n;
}

export function bestStreak(h, today = todayKey()) {
  let best = 0, cur = 0;
  const start = h.startDate || today;
  for (let k = start, i = 0; k <= today && i < 3660; k = addDays(k, 1), i++) {
    const r = dayResult(h, k, today);
    if (r === 'success' || r === 'min') { cur++; best = Math.max(best, cur); }
    else if (r === 'fail') cur = 0;
  }
  return best;
}

/** Total repetitions ("votes") cast by a habit. */
export function reps(h) {
  let n = 0;
  for (const c of Object.values(state.checkins)) if (c.habitId === h.id && isSuccess(c)) n++;
  return n;
}

/** Success rate over the last `days` days (skips and future excluded). */
export function rate(h, days = 30, today = todayKey(), { fullOnly = false } = {}) {
  let ok = 0, total = 0;
  for (let i = 0; i < days; i++) {
    const k = addDays(today, -i);
    const r = dayResult(h, k, today);
    if (r === 'off' || r === 'skip' || r === 'pending') continue;
    total++;
    if (r === 'success' || (!fullOnly && r === 'min')) ok++;
  }
  return total ? ok / total : null;
}

/** How many scheduled days in a row were missed right before today (0, 1, 2+). */
export function missedInARow(h, today = todayKey()) {
  let n = 0;
  let k = addDays(today, -1);
  for (let i = 0; i < 30 && k >= (h.startDate || today); i++, k = addDays(k, -1)) {
    const r = dayResult(h, k, today);
    if (r === 'off' || r === 'skip') continue;
    if (r === 'fail') n++;
    else break;
  }
  return n;
}

export const scheduledOn = (key) => habits().filter((h) => isScheduled(h, key));

export function dayProgress(key, today = todayKey()) {
  const list = scheduledOn(key);
  let done = 0, counted = 0;
  for (const h of list) {
    const r = dayResult(h, key, today);
    if (r === 'skip') continue;
    counted++;
    if (r === 'success' || r === 'min') done++;
  }
  return { done, total: counted, pct: counted ? done / counted : 0 };
}

export function votesFor(identityId) {
  const ids = new Set(habits({}).concat(habits({ archived: true })).filter((h) => h.identityId === identityId).map((h) => h.id));
  let n = 0;
  for (const c of Object.values(state.checkins)) if (ids.has(c.habitId) && isSuccess(c)) n++;
  return n;
}

export function votesOnDay(key) {
  let n = 0;
  for (const h of habits()) if (isSuccess(getCheck(h.id, key))) n++;
  return n;
}

export function totalVotes() {
  let n = 0;
  for (const c of Object.values(state.checkins)) if (isSuccess(c) && state.habits[c.habitId]) n++;
  return n;
}

export function firstDay() {
  let first = todayKey();
  for (const h of Object.values(state.habits)) if (h.startDate && h.startDate < first) first = h.startDate;
  return first;
}

/**
 * Compounding: each day you get 1% better when you show up for everything and
 * 1% worse when you skip it all (partial days interpolate).
 */
export function compoundSeries(today = todayKey()) {
  const start = firstDay();
  const n = Math.max(1, daysBetween(start, today) + 1);
  const out = [];
  let v = 1;
  for (let i = 0; i < n; i++) {
    const k = addDays(start, i);
    const p = dayProgress(k, today);
    if (k === today && p.done < p.total) { out.push({ k, v, pending: true }); break; }
    if (p.total) v *= 1 + 0.01 * (2 * p.pct - 1);
    out.push({ k, v });
  }
  return out;
}

export function perfectDayStreak(today = todayKey()) {
  let n = 0;
  let k = today;
  const first = firstDay();
  const p0 = dayProgress(k, today);
  if (p0.done < p0.total) k = addDays(k, -1);
  for (let i = 0; i < 3660 && k >= first; i++, k = addDays(k, -1)) {
    const p = dayProgress(k, today);
    if (!p.total) continue;
    if (p.done === p.total) n++;
    else break;
  }
  return n;
}

/** Goldilocks rule: keep habits at the edge of your ability. */
export function goldilocks(h, today = todayKey()) {
  if (h.kind === 'break') return null;
  const dismissed = h.goldilocksDismissed && daysBetween(h.goldilocksDismissed, today) < 14;
  if (dismissed) return null;
  const age = daysBetween(h.startDate || today, today);
  const full = rate(h, 21, today, { fullOnly: true });
  if (age >= 21 && full !== null && full >= 0.95) return 'up';
  const r = rate(h, 14, today);
  if (age >= 10 && r !== null && r < 0.5) return 'down';
  return null;
}

export function weekdayRates(today = todayKey(), days = 84) {
  const ok = Array(7).fill(0), tot = Array(7).fill(0);
  for (let i = 0; i < days; i++) {
    const k = addDays(today, -i);
    if (k === today) continue;
    const p = dayProgress(k, today);
    if (!p.total) continue;
    const wd = weekday(k);
    ok[wd] += p.done; tot[wd] += p.total;
  }
  return ok.map((o, i) => (tot[i] ? o / tot[i] : null));
}

export function timeBucket(h) {
  const t = h.cue?.time;
  if (!t) return 'anytime';
  const hh = Number(t.slice(0, 2));
  if (hh < 12) return 'morning';
  if (hh < 18) return 'afternoon';
  return 'evening';
}

/** Order habits by time, then follow habit stacks so chains stay together. */
export function orderForDay(list) {
  const byId = new Map(list.map((h) => [h.id, h]));
  const children = new Map();
  const roots = [];
  for (const h of list) {
    const parent = h.cue?.afterHabitId;
    if (parent && byId.has(parent) && parent !== h.id) {
      if (!children.has(parent)) children.set(parent, []);
      children.get(parent).push(h);
    } else roots.push(h);
  }
  const t = (h) => h.cue?.time || '99:99';
  roots.sort((a, b) => t(a).localeCompare(t(b)) || (a.order ?? 0) - (b.order ?? 0));
  const out = [];
  const seen = new Set();
  const walk = (h, depth) => {
    if (seen.has(h.id)) return;
    seen.add(h.id);
    out.push({ h, depth });
    for (const c of children.get(h.id) || []) walk(c, depth + 1);
  };
  roots.forEach((h) => walk(h, 0));
  list.forEach((h) => { if (!seen.has(h.id)) walk(h, 0); });
  return out;
}

export function newHabit(patch = {}) {
  return {
    id: uid('h'),
    kind: 'build',
    identityId: '',
    name: '',
    emoji: '⭐',
    color: COLORS[Object.keys(state.habits).length % COLORS.length],
    cue: { time: '', place: '', afterHabitId: '', afterText: '' },
    attractive: { bundle: '', reframe: '' },
    easy: { twoMin: '', full: '', prep: '' },
    satisfying: { reward: '' },
    invert: { invisible: '', unattractive: '', difficult: '', unsatisfying: '' },
    days: [...ALL_DAYS],
    startDate: todayKey(),
    createdAt: new Date().toISOString(),
    order: Object.keys(state.habits).length,
    archived: false,
    ...patch,
  };
}

export function deleteHabit(h) {
  batch(() => {
    for (const c of Object.values(state.checkins)) if (c.habitId === h.id) remove('checkins', c.id);
    for (const p of Object.values(state.pacts)) if (p.habitId === h.id) remove('pacts', p.id);
    for (const o of Object.values(state.habits)) {
      if (o.cue?.afterHabitId === h.id) put('habits', { ...o, cue: { ...o.cue, afterHabitId: '', afterText: o.cue.afterText || h.name } });
    }
    remove('habits', h.id);
  });
}

export function deleteIdentity(i) {
  batch(() => {
    for (const h of Object.values(state.habits)) if (h.identityId === i.id) put('habits', { ...h, identityId: '' });
    remove('identities', i.id);
  });
}

export const pactFor = (hid) => Object.values(state.pacts).find((p) => p.habitId === hid);

/** Build an .ics calendar file for a habit's implementation intention. */
export function habitICS(h, title, description) {
  const days = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
  const byday = (h.days?.length ? h.days : ALL_DAYS).map((d) => days[d]).join(',');
  const [hh, mm] = (h.cue?.time || '08:00').split(':');
  const start = (h.startDate || todayKey()).replaceAll('-', '') + `T${hh}${mm}00`;
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const escICS = (s) => String(s || '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/[,;]/g, (m) => '\\' + m);
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Habits//EN', 'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${h.id}@habits.local`,
    `DTSTAMP:${stamp}`,
    `DTSTART:${start}`,
    'DURATION:PT15M',
    `RRULE:FREQ=WEEKLY;BYDAY=${byday}`,
    `SUMMARY:${escICS(title)}`,
    `DESCRIPTION:${escICS(description)}`,
    h.cue?.place ? `LOCATION:${escICS(h.cue.place)}` : '',
    'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${escICS(title)}`, 'TRIGGER:PT0M', 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR',
  ].filter(Boolean).join('\r\n');
}

export const todayISO = () => dateKey(new Date());
