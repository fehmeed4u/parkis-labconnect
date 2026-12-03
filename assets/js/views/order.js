import { db, session, call } from '../store.js';
import { esc, nice, niceLong, deadline, isLate, isLabRoom, labStatus, clashes, unavailable, hazcardsFor, roomName, totalStock, iso, addDays, monday, min, fmtMin, dayCode, isSchoolDay, parse, DAYS, gradeOf, gradesOf, lightOf, LIGHTS, teacherCanEdit, canPostpone, upcomingLessons, linkedOf } from '../logic.js';
import { $, modal, closeModal, toast, hazcardModal, statusChip, icon } from '../ui.js';
import { go, reload } from '../app.js';
import * as aiImport from './aiimport.js';
import { pickOrder } from './reuse.js';
import { aiRiskDialog } from './airisk.js';
import { autoRisks, mergeRisks, riskTable, ACTIVITIES, solutionPlan } from '../chem.js';

/*
  Ordering a practical, in three steps (all on #/order, steered by the query string):
    1. #/order                       → the teacher's own timetable for a week; pick a lesson (block)
    2. #/order?date=…&start=…        → choose: new lab request · from the practical library · AI (coming soon)
    3. …&mode=new  or  …&practical=  → the request form, lesson already filled in
  #/order?id=…  opens an existing order straight in the form.  Staff add &teacher=… to order for someone.
*/

let S = null; // form state
const OPEN = r => !['cancelled', 'rejected'].includes(r.status);
const MAX_WEEKS = 26;  // how far ahead the week arrows go
const MAX_MONTHS = 6;

/** Build an #/order link from the current params plus changes (null removes a param). */
export function orderLink(q, changes = {}) {
  const p = new URLSearchParams(q ? q.toString() : '');
  Object.entries(changes).forEach(([k, v]) => v === null || v === undefined || v === '' ? p.delete(k) : p.set(k, v));
  const s = p.toString(); return '#/order' + (s ? '?' + s : '');
}
/** The timetable lesson a teacher has at a date and start time. */
export function lessonAt(teacher, date, start) {
  const t = db.timetable.find(x => x.teacher === teacher && x.day === dayCode(date) && x.start === start);
  return t ? { ...t, date } : null;
}
const ordersFor = (teacher, date, start) => db.requests.filter(r => r.teacher === teacher && r.date === date && r.start === start && OPEN(r));
const dl = date => deadline(date, db.settings.leadDays, db.settings.holidays);

export async function render(el, _rest, q) {
  const me = session.me; const isTeacher = me.role === 'teacher';
  if (q.get('postpone')) { const r = db.requests.find(x => x.id === q.get('postpone'));
    if (r && isTeacher && mineReq(r) && canPostpone(r) && !canPostpone(r, me)) return locked(el, r);
    if (!r || !canPostpone(r, me) || (isTeacher && !mineReq(r))) { el.innerHTML = '<div class="page"><p class="empty">This practical can’t be postponed (it has finished, or was cancelled or rejected). <a href="#/home">Back</a></p></div>'; return; }
    return pickLesson(el, q, r.teacher, null, r); }
  const editing = q.get('id') ? db.requests.find(r => r.id === q.get('id')) : null;
  if (editing && isTeacher && !teacherCanEdit(editing)) return locked(el, editing);
  const fromReq = q.get('from') ? db.requests.find(r => r.id === q.get('from')) : null;
  const teacher = editing ? editing.teacher : isTeacher ? me.name : (q.get('teacher') || fromReq?.teacher || '');
  if (editing && !q.get('date') && !q.get('pick')) return form(el, q, editing, teacher);
  if (!teacher || !q.get('date')) return pickLesson(el, q, teacher, editing);
  const lesson = lessonAt(teacher, q.get('date'), q.get('start')) || (editing && editing.date === q.get('date') && editing.start === q.get('start') ? editing : null);
  if (!lesson) { go(orderLink(q, { date: null, start: null })); return; }
  if (!editing && !q.get('mode') && !q.get('practical') && !q.get('from')) return chooseStart(el, q, teacher, lesson);
  if (!editing && q.get('mode') === 'ai') return fromAI(el, q, teacher, lesson);
  if (!editing && q.get('mode') === 'ai-form' && (!S || S._for !== formKey(q, teacher))) { go(orderLink(q, { mode: 'ai' })); return; }
  return form(el, q, editing, teacher, lesson);
}

/* ---------------- step 1: the teacher's timetable ---------------- */
function pickLesson(el, q, teacher, editing, moving) {
  const me = session.me; const isTeacher = me.role === 'teacher';
  // one week (or month) at a time, moved with the arrows; ?view=month&m=… or ?w=…
  const view = q.get('view') === 'month' ? 'month' : 'week';
  const w = Math.max(0, Math.min(MAX_WEEKS, Number(q.get('w')) || 0));
  const mOff = Math.max(0, Math.min(MAX_MONTHS, Number(q.get('m')) || 0));
  const today = iso(new Date()); const now = new Date();
  const teachers = [...new Set(db.timetable.map(t => t.teacher))].sort();
  const mine = db.timetable.filter(t => t.teacher === teacher).sort((a, b) => min(a.start) - min(b.start));
  const dayStart = Math.min(min(db.settings.dayStart || '08:30'), ...mine.map(t => min(t.start)));
  const dayEnd = Math.max(min(db.settings.dayEnd || '16:00'), ...mine.map(t => min(t.end)));
  const slots = []; for (let t = dayStart; t < dayEnd; t += 30) slots.push(t);
  const slotOf = s => Math.max(0, Math.round((min(s) - dayStart) / 30));
  const practical = q.get('practical') ? db.library.find(p => p.id === q.get('practical')) : null;
  const reuse = q.get('from') ? db.requests.find(r => r.id === q.get('from')) : null;
  const school = d => isSchoolDay(parse(d), db.settings.holidays);

  /** One lesson as a button: colour, state and what is already ordered. `mini` = one line, for the month view. */
  const lessonBtn = (d, t, style, mini) => {
    const started = d < today || (d === today && min(t.start) <= now.getHours() * 60 + now.getMinutes());
    const late = isLate(d, db.settings); const orders = ordersFor(teacher, d, t.start).filter(o => !moving || o.id !== moving.id);
    const earlier = moving && (d + ' ' + t.start) < (moving.date + ' ' + moving.start);
    const before = earlier && isTeacher && late; // teachers can move it earlier only to a lesson that still meets the booking deadline
    const cur = (editing && editing.date === d && editing.start === t.start) || (moving && moving.date === d && moving.start === t.start);
    const booked = orders.find(o => o.status !== 'draft'); // an order on this lesson colours it like the technicians' board
    const cls = started || before ? 'past' : moving ? 'ok' : booked ? 'p' + lightOf(booked) : late ? 'late' : 'ok';
    const state = started ? 'Lesson has started' : cur && moving ? 'Booked now' : before ? 'Earlier, past the deadline' : moving && earlier && isTeacher ? 'Earlier · talk to the technicians first' : moving ? 'Move here' : late ? `Deadline passed (${nice(dl(d))})` : `Book by end of ${nice(dl(d))}`;
    const label = `${nice(d)} ${t.start}–${t.end}, ${t.class} ${t.subject}, ${roomName(db, t.room)}. ${state}.${orders.length ? ' Already ordered: ' + orders.map(o => o.title).join(', ') + '.' : ''}`;
    const attrs = `class="lsn ${cls}${mini ? ' mini' : ''}${orders.length ? ' has' : ''}${cur ? ' cur' : ''}"${style ? ` style="${style}"` : ''} ${started || before || cur && moving ? 'disabled' : ''} data-pick="${esc(d)}|${esc(t.start)}" aria-label="${esc(label)}" title="${esc(label)}"`;
    if (mini) return `<button ${attrs}><span class="lt">${esc(t.start)} · ${esc(t.class)}</span>${orders.length ? `<span class="ls">✓ ${esc(orders[0].title)}${orders.length > 1 ? ' +' + (orders.length - 1) : ''}</span>` : ''}</button>`;
    return `<button ${attrs}>
      <span class="lt">${esc(t.start)}–${esc(t.end)} · ${esc(t.class)}</span>
      <span class="ls">${esc(t.subject)} · ${esc(roomName(db, t.room))}${isLabRoom(db, t.room) ? '' : ' (classroom)'}</span>
      ${orders.map(o => `<span class="ord${o.status === 'draft' ? '' : ' l' + lightOf(o)}">✓ ${esc(o.title)} <em>${esc(o.status === 'draft' ? 'Draft' : o.status === 'done' ? 'Done' : LIGHTS[lightOf(o)])}</em></span>`).join('')}
      ${booked && !moving || started || before ? '' : `<span class="lstate">${moving ? '→ ' : ''}${esc(moving ? state : late ? 'Late · was due ' + nice(dl(d)) : 'Book by ' + nice(dl(d)))}</span>`}</button>`;
  };

  const weekGrid = () => {
    const mon = addDays(monday(new Date()), w * 7);
    const dates = DAYS.map((_, i) => iso(addDays(mon, i)));
    let g = `<div class="wgrid tt" style="grid-template-columns:48px repeat(5,minmax(120px,1fr));grid-template-rows:28px repeat(${slots.length},26px);min-width:${48 + 5 * 120}px">`;
    g += `<div class="gh" style="grid-column:1;grid-row:1"></div>`;
    dates.forEach((d, i) => { g += `<div class="gh${d === today ? ' today' : ''}" style="grid-column:${2 + i};grid-row:1">${DAYS[i]} ${parse(d).getDate()} ${parse(d).toLocaleDateString('en-GB', { month: 'short' })}${school(d) ? '' : ' · holiday'}</div>`; });
    slots.forEach((t, r) => { g += `<div class="gt${(t + 30) % 60 ? '' : ' hr'}" style="grid-column:1;grid-row:${2 + r}">${t % 60 && r ? '' : fmtMin(t)}</div>`;
      dates.forEach((d, i) => g += `<div class="gc${(t + 30) % 60 ? '' : ' hr'}${school(d) ? '' : ' off'}" style="grid-column:${2 + i};grid-row:${2 + r}"></div>`); });
    dates.forEach((d, i) => { if (!school(d)) return;
      mine.filter(t => t.day === DAYS[i]).forEach(t => { g += lessonBtn(d, t, `grid-column:${2 + i};grid-row:${2 + slotOf(t.start)} / span ${Math.max(1, slotOf(t.end) - slotOf(t.start))}`); }); });
    return `<section class="card flush"><div class="scroll">${g}</div></div></section>`;
  };

  const monthGrid = () => {
    const first = new Date(now.getFullYear(), now.getMonth() + mOff, 1);
    const last = new Date(first.getFullYear(), first.getMonth() + 1, 0);
    const weeks = []; for (let m = monday(first); m <= last; m = addDays(m, 7)) if (DAYS.some((_, i) => addDays(m, i).getMonth() === first.getMonth())) weeks.push(m); // rows with no weekday in this month are left out
    return `<section class="card flush"><div class="scroll"><div class="month">
      ${DAYS.map(d => `<div class="mh">${d}</div>`).join('')}
      ${weeks.map(m => DAYS.map((_, i) => { const day = addDays(m, i); const d = iso(day); const inMonth = day.getMonth() === first.getMonth();
        const ls = school(d) ? mine.filter(t => t.day === DAYS[i]) : [];
        return `<div class="mday${inMonth ? '' : ' out'}${d === today ? ' today' : ''}${school(d) ? '' : ' off'}"><div class="mnum">${day.getDate()}${day.getDate() === 1 || (!inMonth && i === 0) ? ' ' + day.toLocaleDateString('en-GB', { month: 'short' }) : ''}${school(d) ? '' : ' <span class="muted">· holiday</span>'}</div>
          ${inMonth ? ls.map(t => lessonBtn(d, t, '', true)).join('') : ''}</div>`; }).join('')).join('')}
    </div></div></section>`;
  };

  // the period shown, with arrows
  let title, prev, next;
  if (view === 'week') { const mon = addDays(monday(new Date()), w * 7);
    title = `${w === 0 ? 'This week' : w === 1 ? 'Next week' : 'Week of'} · ${mon.getDate()} ${mon.toLocaleDateString('en-GB', { month: 'short' })} – ${addDays(mon, 4).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`;
    prev = w > 0 ? orderLink(q, { w: w - 1 || null }) : null; next = w < MAX_WEEKS ? orderLink(q, { w: w + 1 }) : null;
  } else { const first = new Date(now.getFullYear(), now.getMonth() + mOff, 1);
    title = first.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
    prev = mOff > 0 ? orderLink(q, { m: mOff - 1 || null }) : null; next = mOff < MAX_MONTHS ? orderLink(q, { m: mOff + 1 }) : null; }
  const navBtn = (href, label, txt) => href ? `<a class="btn small" href="${href}" aria-label="${label}">${txt}</a>` : `<button class="btn small" disabled aria-label="${label}">${txt}</button>`;
  const isNow = view === 'week' ? w === 0 : mOff === 0;

  el.innerHTML = `<div class="page">
    <div class="actionbar"><div class="stack tight-gap" style="gap:2px">
      <div class="row gap wrap"><a href="${editing ? '#/order?id=' + esc(editing.id) : '#/' + (isTeacher ? 'home' : 'requests')}" class="small">‹ ${editing ? 'Back to the order' : isTeacher ? 'Home' : 'Queue'}</a>
      ${moving ? '' : '<div class="steps-nav" aria-label="Steps"><span class="on">1 Pick a lesson</span><span>2 How to start</span><span>3 Request</span></div>'}</div>
      <h1 class="h1">${moving ? `Postpone “${esc(moving.title)}”` : editing ? 'Move this order to another lesson' : isTeacher ? 'Which lesson is the practical for?' : 'Order a practical for a teacher'}</h1></div>
      <div class="ab-btns">${!isTeacher && !moving ? `<select id="teacher" aria-label="Teacher" style="width:220px"><option value="">Choose a teacher…</option>${teachers.map(t => `<option${t === teacher ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>` : ''}</div></div>
    <p class="lede">${moving ? `Booked for ${esc(nice(moving.date))} ${esc(moving.start)} with ${esc(moving.class)}. ${isTeacher ? 'Pick another lesson. A later lesson is always fine. An earlier one must still meet the booking deadline — talk to the technicians first.' : 'Pick any lesson, earlier or later — there’s no booking deadline for technicians.'} The technicians are told.`
      : `${isTeacher ? 'Your timetable' : 'Their timetable'}. Technicians need ${db.settings.leadDays} working days — book by the date shown on each lesson. Late lessons can still be requested; they wait for approval.`}</p>
    ${reuse ? `<div class="note ok">Using your order <strong>${esc(reuse.title)}</strong> (${esc(nice(reuse.date))}, ${esc(reuse.class)}) again — now pick the lesson. You can add more lessons on the next page. <a href="${orderLink(q, { from: null })}">Not this one</a></div>` : ''}
    ${practical ? `<div class="note ok">Ordering <strong>${esc(practical.title)}</strong> from the library — now pick the lesson. <a href="${orderLink(q, { practical: null })}">Not this one</a></div>` : ''}
    ${teacher ? (mine.length ? `
      <div class="cal-bar">
        <div class="row gap">${navBtn(prev, view === 'week' ? 'Previous week' : 'Previous month', '‹')}${navBtn(next, view === 'week' ? 'Next week' : 'Next month', '›')}
          ${isNow ? '' : `<a class="btn small" href="${orderLink(q, { w: null, m: null })}">Today</a>`}<strong class="cal-title">${esc(title)}</strong></div>
        <div class="seg" role="tablist" aria-label="View"><a role="tab" class="${view === 'week' ? 'on' : ''}" aria-selected="${view === 'week'}" href="${orderLink(q, { view: null, m: null })}">Week</a><a role="tab" class="${view === 'month' ? 'on' : ''}" aria-selected="${view === 'month'}" href="${orderLink(q, { view: 'month', w: null })}">Month</a></div>
      </div>
      <div class="tt-legend">${moving ? `<span><i class="ok"></i>You can move it here</span><span><i class="past"></i>${isTeacher ? 'Past the booking deadline or already started' : 'Already started'}</span>`
        : '<span><i class="ok"></i>Can book on time</span><span><i class="late"></i>Deadline passed — late request</span><span><i class="past"></i>Already started</span><span class="sep" aria-hidden="true"></span><span class="lg">Ordered:</span><span><i class="pw"></i>Waiting for approval</span><span><i class="p0"></i>Not started</span><span><i class="p1"></i>In prep</span><span><i class="p2"></i>Ready</span>'}</div>
      ${view === 'week' ? weekGrid() : monthGrid()}`
      : '<p class="empty">No lessons on the timetable for this teacher.</p>') : ''}
  </div>`;

  const t = $('#teacher'); if (t) t.onchange = () => go(orderLink(q, { teacher: t.value, date: null, start: null }));
  if (moving) { el.querySelectorAll('[data-pick]').forEach(b => b.onclick = () => { const [date, start] = b.dataset.pick.split('|'); confirmMove(moving, lessonAt(teacher, date, start)); }); return; }
  el.querySelectorAll('[data-pick]').forEach(b => b.onclick = () => { const [date, start] = b.dataset.pick.split('|'); go(orderLink(q, { date, start, pick: null, view: null, w: null, m: null, teacher: isTeacher || editing || q.get('from') ? null : teacher })); });
}

/** Postponing: check the new lesson (lab, equipment at that time) and move the request there. */
function confirmMove(r, l) {
  if (!l) return;
  const inLab = isLabRoom(db, l.room);
  const labs = labStatus(db, l.date, l.start, l.end, r.id);
  const freeLab = x => (labs.find(s => s.room === x) || {}).state !== 'practical';
  let room = inLab ? l.room : isLabRoom(db, r.room) && freeLab(r.room) ? r.room : (labs.find(s => s.state === 'free') || {}).room || '';
  const draw = () => {
    const moved = { ...r, date: l.date, start: l.start, end: l.end, room };
    const cl = clashes(db, moved); const other = labs.find(s => s.room === room && s.state === 'practical');
    const busy = other && other.who !== r.teacher ? other : null; // someone else's practical in that lab: pick another lab
    const own = other && !busy ? other : null;                     // your own other practical in that lesson: allowed
    modal(`<div class="kicker">Postpone</div><h2 class="h2">${esc(r.title)}</h2>
      <dl class="dl"><dt>From</dt><dd>${esc(niceLong(r.date))} · ${esc(r.start)}–${esc(r.end)} · ${esc(roomName(db, r.room))}</dd>
        <dt>To</dt><dd><strong>${esc(niceLong(l.date))} · ${esc(l.start)}–${esc(l.end)}</strong> · ${esc(l.class)}</dd></dl>
      ${inLab ? `<p class="small">In ${esc(roomName(db, l.room))}, your lab for that lesson.</p>`
        : `<label class="fld">That lesson is in a classroom — which lab?<select id="mvroom">${labs.map(s => `<option value="${esc(s.room)}"${s.room === room ? ' selected' : ''}${s.state === 'practical' ? ' disabled' : ''}>${esc(s.room)} · ${esc({ free: 'free', lesson: 'lesson there, no practical — ask to swap', practical: 'practical booked' }[s.state])}</option>`).join('')}</select></label>`}
      ${busy ? `<div class="note bad">${esc(busy.who)} already has a practical in ${esc(room)} then (${esc(busy.title || '')}).</div>` : ''}
      ${own ? `<div class="note warn">You already have “${esc(own.title || 'a practical')}” booked for that lesson. Both will be prepared.</div>` : ''}
      ${cl.length ? `<div class="note warn"><strong>Equipment at that time:</strong> ${cl.map(c => `${esc(c.item.name)} — ${Math.max(0, c.have - c.used)} free, ${c.need} needed`).join('; ')}. You can still move it; the technicians will sort it out.</div>` : '<div class="note ok">The equipment is free at that time.</div>'}
      <p class="muted small">${notStartedText(r)}</p>
      <div class="row end gap wrap"><button class="btn" data-close>Back</button><button class="btn pri" id="mvgo" ${!room || busy ? 'disabled' : ''}>Postpone to ${esc(nice(l.date))} ${esc(l.start)}</button></div>`);
    const sel = $('#mvroom'); if (sel) sel.onchange = () => { room = sel.value; closeModal(); draw(); };
    $('#mvgo').onclick = async () => {
      try { await call('postponeRequest', { id: r.id, slot: { date: l.date, start: l.start, end: l.end, room, timetabledRoom: l.room } }); closeModal(); toast('Postponed — the technicians have been told'); await reload(); go(session.me.role === 'teacher' ? '#/home' : '#/requests/' + r.id); }
      catch (e) { toast({ earlier_too_late: 'That lesson is past the booking deadline — pick a later one, or talk to the technicians.', same_lesson: 'It is already booked for that lesson.', already_in_prep: 'The technicians have started preparing it — talk to them to move it.', lesson_started: 'That lesson has already started.' }[e.message] || e.message, 'bad'); }
    };
  };
  draw();
}
const notStartedText = r => r.status === 'submitted' ? 'It stays a late request, waiting for the technicians’ approval.'
  : Number(r.prep) > 0 ? 'It keeps its colour on the board — the technicians keep what they’ve already prepared.' : 'It stays booked. The technicians see that it moved.';

const formKey = (q, teacher) => q.get('id') || [teacher, q.get('date'), q.get('start'), q.get('practical'), q.get('mode'), q.get('from')].join('|');
const mineReq = r => r.teacherEmail === session.me.email || r.teacher === session.me.name;

/** A teacher opened a request the technicians have already started preparing: it can't be changed, only postponed. */
function locked(el, r) {
  el.innerHTML = `<div class="page" style="max-width:860px">
    <div class="actionbar"><div><a href="#/home" class="small">‹ Home</a><h1 class="h1">${esc(r.title)}</h1></div>
      <div class="ab-btns"></div></div>
    <section class="card stack"><div class="row between wrap"><strong>${esc(niceLong(r.date))} · ${esc(r.start)}–${esc(r.end)} · ${esc(roomName(db, r.room))}</strong>${statusChip(r.status, r)}</div>
      <p>The technicians have already started preparing this practical, so it can’t be changed or cancelled here any more. Please talk to them.${canPostpone(r) ? ' If the lesson can’t go ahead, ask the technicians — they can move it to another day.' : ''}</p></section></div>`;
}

const libKit = (kit, sets) => kit.map(k => ({ itemId: k.itemId, name: k.name, perGroup: k.perGroup, fixed: !!k.fixed, conc: k.conc || '', vol: k.vol || '', qty: k.fixed ? k.perGroup : k.perGroup * sets }));

/* ---------------- step 2b: bring a practical from AI ---------------- */
function fromAI(el, q, teacher, l) {
  aiImport.render(el, {
    lesson: l, teacher, key: [teacher, l.date, l.start].join('|'),
    back: orderLink(q, { mode: null }), lessonCard: lessonCard(l, q, teacher),
    onUse: d => {
      const fq = new URLSearchParams(q.toString()); fq.set('mode', 'ai-form');
      S = { teacher, title: d.title, topic: d.topic, sets: d.sets, kit: d.kit, practicalId: '', notes: d.notes, method: d.method || '', risks: d.risks || [], lateChoice: '', fromAI: true, _for: formKey(fq, teacher) };
      go(orderLink(q, { mode: 'ai-form' }));
    }
  });
}

/* ---------------- step 2: how to start ---------------- */
function chooseStart(el, q, teacher, l) {
  const late = isLate(l.date, db.settings); const orders = ordersFor(teacher, l.date, l.start);
  const libForGrade = db.library.filter(p => gradesOf(p).includes(Number(l.grade || gradeOf(l.class)))).length;
  el.innerHTML = `<div class="page" style="max-width:1100px">
    <div class="actionbar"><div class="stack" style="gap:2px">
      <div class="row gap wrap"><a href="${orderLink(q, { date: null, start: null, mode: null })}" class="small">‹ Pick another lesson</a>
      <div class="steps-nav" aria-label="Steps"><span class="done">1 Pick a lesson</span><span class="on">2 How to start</span><span>3 Request</span></div></div>
      <h1 class="h1">How do you want to start?</h1></div></div>
    ${lessonCard(l, q, teacher)}
    ${orders.length ? `<div class="note warn"><strong>Already ordered for this lesson:</strong> ${orders.map(o => `${esc(o.title)} (${esc(o.status === 'draft' ? 'draft' : o.status.replace('_', ' '))}) · <a href="#/order?id=${esc(o.id)}">open it</a>`).join(' · ')}. You can still order another one below.</div>` : ''}
    ${late ? `<div class="note bad">This lesson is past the booking deadline. You can still request it — you’ll be asked whether to talk to the technicians first.</div>` : ''}
    <div class="opts">
      <a class="opt" href="${orderLink(q, { mode: 'new' })}">
        <span class="opt-ic">${icon('plus')}</span><strong>New lab request</strong>
        <span class="muted">Blank form: name the practical and list the equipment and chemicals.</span>
        <span class="opt-go">${icon('arrow')}</span></a>
      <a class="opt" href="#/library?${new URLSearchParams({ order: orderLink(q).slice(1), grade: l.grade || gradeOf(l.class) || '' })}">
        <span class="opt-ic">${icon('book')}</span><strong>From the practical library</strong>
        <span class="muted">Reuse a practical we’ve run before — kit and sets filled in, all editable.${libForGrade ? ` ${libForGrade} for Grade ${esc(l.grade || gradeOf(l.class))}.` : ''}</span>
        <span class="opt-go">${icon('arrow')}</span></a>
      ${db.requests.some(r => r.teacher === teacher && !['draft', 'cancelled', 'rejected'].includes(r.status)) ? `<button type="button" class="opt" id="fromOrder">
        <span class="opt-ic">${icon('clipboard')}</span><strong>From one of your earlier orders</strong>
        <span class="muted">Order again something you already ran — preview it first, then everything is copied, all editable.</span>
        <span class="opt-go">${icon('arrow')}</span></button>` : ''}
      <a class="opt" href="${orderLink(q, { mode: 'ai' })}">
        <span class="opt-ic">${icon('clipboard')}</span><strong>Bring a practical from AI <span class="pill new" style="margin-left:4px">New</span></strong>
        <span class="muted">Copy our prompt into ChatGPT, Gemini or Claude with your PDF, paste the answer back, see what we have.</span>
        <span class="opt-go">${icon('arrow')}</span></a>
      <div class="opt locked" aria-disabled="true">
        <span class="opt-ic">${icon('lock')}</span><strong>Use AI to request this lab</strong>
        <span class="muted">Describe the activity; AI drafts the equipment list and hazards for you to check.</span>
        <span class="pill restricted">Coming soon</span></div>
    </div>
  </div>`;
  const fo = el.querySelector('#fromOrder'); if (fo) fo.onclick = () => pickOrder(teacher, r => orderLink(q, { from: r.id }));
}

function lessonCard(l, q, teacher, editing) {
  const late = isLate(l.date, db.settings);
  return `<section class="card lesson-sum">
    <div><span class="kicker">${session.me.role === 'teacher' ? 'Your lesson' : esc(teacher) + '’s lesson'}</span>
      <span class="ls-main">${esc(niceLong(l.date))} · ${esc(l.start)}–${esc(l.end)}</span>
      <span class="ls-sub"> · ${esc(l.class)} · ${esc(l.subject || '')} · ${esc(roomName(db, l.timetabledRoom || l.room))} (${isLabRoom(db, l.timetabledRoom || l.room) ? 'lab' : 'classroom'})</span></div>
    <div class="row gap wrap"><span class="pill ${late ? 'st-rejected' : 'st-ready'}">${late ? 'Deadline passed (' + esc(nice(dl(l.date))) + ')' : 'Book by end of ' + esc(nice(dl(l.date)))}</span>
      <a class="btn small" href="${orderLink(q, { date: null, start: null, mode: null, w: weekOffset(l.date) || null, pick: editing ? '1' : null })}">Change lesson</a></div>
  </section>`;
}
const weekOffset = date => Math.max(0, Math.round((monday(parse(date)) - monday(new Date())) / (7 * 864e5)));

/* ---------------- step 3: the request form ---------------- */
function form(el, q, editing, teacher, lesson) {
  const me = session.me;
  const key = formKey(q, teacher);
  if (!S || S._for !== key) {
    const p = q.get('practical') ? db.library.find(x => x.id === q.get('practical')) : null;
    S = editing ? JSON.parse(JSON.stringify(editing)) : { teacher, kit: [], sets: 6, title: p?.title || '', practicalId: p?.id || '', notes: '', lateChoice: '' };
    const src = !editing && q.get('from') ? db.requests.find(r => r.id === q.get('from')) : null;
    if (src) { const sets = Number(src.sets) || 6, c = JSON.parse(JSON.stringify(src));
      Object.assign(S, { title: c.title, practicalId: c.practicalId || '', sets, notes: c.notes || '', method: c.method || '', prepNotes: c.prepNotes || '',
        risks: Array.isArray(c.risks) ? c.risks : [], activities: c.activities || [], fromOrder: src.id,
        kit: (c.kit || []).map(k => ({ ...k, perGroup: k.perGroup || round(Number(k.qty) / sets) || 1 })) }); }
    if (p && !editing) { const last = db.requests.filter(r => r.practicalId === p.id && Number(r.sets) > 0).sort((a, b) => b.date.localeCompare(a.date))[0]; if (last) S.sets = Number(last.sets); else if (Number(p.sets) > 0) S.sets = Number(p.sets);
      S.kit = libKit(p.kit, S.sets); Object.assign(S, { method: p.method || '', prepNotes: p.prepNotes || '', risks: Array.isArray(p.risks) ? p.risks : [] }); }
    if (editing) { S.kit.forEach(k => { k.perGroup = k.perGroup || Math.max(1, Math.round(k.qty / (S.sets || 1))); }); S.risks = Array.isArray(S.risks) ? S.risks : []; S.riskChecked = editing.status !== 'draft' && S.risks.length > 0; }
    S._for = key;
  }
  S.risks = mergeRisks(S.risks, autoRisks(db, S), S.riskRemoved || []); // keep the risk assessment in step with the kit and method
  if (lesson && (S.date !== lesson.date || S.start !== lesson.start)) {
    Object.assign(S, { date: lesson.date, start: lesson.start, end: lesson.end, class: lesson.class, grade: lesson.grade, subject: lesson.subject, room: lesson.room, timetabledRoom: lesson.room, lateChoice: '' });
  }
  const cur = { date: S.date, start: S.start, end: S.end };
  const late = isLate(cur.date, db.settings);
  const inClassroom = !isLabRoom(db, S.timetabledRoom || S.room);
  const labs = inClassroom ? labStatus(db, cur.date, cur.start, cur.end, S.id) : [];
  const techs = db.users.filter(u => u.role === 'technician' && String(u.email).includes('@')).map(u => u.email);
  const hz = hazcardsFor(db, S.kit);
  const clash = clashes(db, { ...S, kit: S.kit });
  const lib = db.library.slice().sort((a, b) => a.title.localeCompare(b.title));
  const fromLib = S.practicalId && db.library.find(p => p.id === S.practicalId);
  const back = editing ? (me.role === 'teacher' ? '#/home' : '#/requests/' + editing.id) : q.get('mode') === 'ai-form' ? orderLink(q, { mode: 'ai' }) : orderLink(q, { mode: null, practical: null });

  const canSend = S.title && S.kit.length && S.risks.length && S.riskChecked && !(late && S.lateChoice !== 'draft');
  const X = extraLessons(S); const picked = X.all.filter(l => S.extras.some(e => e.key === l.key));
  const linked = editing ? linkedOf(db, editing) : [];
  el.innerHTML = `<div class="page">
    <div class="actionbar"><div class="stack" style="gap:2px">
      <div class="row gap wrap"><a href="${back}" class="small">‹ ${editing ? 'Back' : 'How to start'}</a>
      ${editing ? '' : '<div class="steps-nav" aria-label="Steps"><span class="done">1 Pick a lesson</span><span class="done">2 How to start</span><span class="on">3 Request</span></div>'}</div>
      <h1 class="h1">${editing ? 'Change your order' : 'Order a practical'}${S.title ? ` <span class="muted" style="font-weight:500">· ${esc(S.title)}</span>` : ''}</h1></div>
      <div class="ab-btns">
        ${editing && editing.status !== 'draft' ? `${me.role === 'teacher' ? `<a class="btn" href="#/order?postpone=${esc(editing.id)}">Postpone</a>` : ''}` : `<button class="btn" id="draft" ${!S.title ? 'disabled' : ''}>Save as draft</button>`}
        <button class="btn pri" id="submit" ${canSend ? '' : 'disabled'} title="${canSend ? '' : 'See the checks on the right'}">${editing && editing.status !== 'draft' ? 'Send changes' : late ? 'Send late request' : 'Book this practical'}</button>
      </div></div>
    ${late && !S.lateChoice ? `<section class="banner bad" role="alert"><div class="kicker">Late booking</div>
      <p><strong>Practicals on ${esc(nice(cur.date))} had to be booked by the end of ${esc(nice(dl(cur.date)))}.</strong> The technicians may not be able to prepare it in time.</p>
      <div class="row gap wrap"><button class="btn danger-solid" data-late="talk">Talk to the technicians first</button><button class="btn danger-outline" data-late="draft">Make a draft anyway, then talk to them</button></div></section>` : ''}
    ${late && S.lateChoice === 'talk' ? `<section class="banner bad"><div class="kicker">Late booking · talk first</div>
      <p>Your order stays a draft until you send it. Contact the technicians:</p>
      <div class="row gap wrap">${techs.length ? `<a class="btn danger-solid" href="mailto:${esc(techs.join(','))}?subject=${encodeURIComponent('Late practical request: ' + (S.title || 'practical') + ' ' + nice(cur.date))}&body=${encodeURIComponent(`Hi, I missed the booking deadline. Could you manage "${S.title || '…'}" for ${S.class} on ${nice(cur.date)} ${cur.start} in ${S.room} (${S.sets} sets)?`)}">Email the technicians</a>` : '<span class="muted">Speak to them in the prep room.</span>'}
      <button class="btn danger-outline" data-late="draft">Make a draft anyway instead</button></div></section>` : ''}
    ${late && S.lateChoice === 'draft' ? `<div class="note late-w"><strong>Late request.</strong> It shows in blue — waiting for approval — on your timetable and the technicians’ board until they accept it. They can also change the day or time, or reject it. Please talk to them too.</div>` : ''}
    ${!late && !editing ? `<div class="note ok">On time — booked as soon as you send it. Technicians need ${db.settings.leadDays} working days. You can change or cancel it until they start preparing.</div>` : ''}

    <div class="cols">
      <form class="main-col" id="of" onsubmit="return false">
        ${lessonCard(S, editing ? new URLSearchParams({ id: editing.id }) : q, S.teacher, editing)}
        ${inClassroom ? `<section class="card stack"><h2 class="h2">Pick a lab</h2>
          <div class="note warn">This lesson is in <strong>${esc(roomName(db, S.timetabledRoom))}</strong>, a classroom. Choose a lab for the practical:</div>
          <div class="labs" role="radiogroup" aria-label="Lab">${labs.map(l => `<button type="button" role="radio" aria-checked="${S.room === l.room}" class="labrow${S.room === l.room ? ' on' : ''}" data-lab="${esc(l.room)}" ${l.state === 'practical' ? 'disabled' : ''}>
            <strong>${esc(l.room)}</strong><span class="muted small">${esc(l.name)}</span>
            <span class="pill ${l.state === 'free' ? 'st-ready' : l.state === 'lesson' ? 'warn' : 'st-rejected'}">${{ free: 'Free', lesson: 'Lesson, no practical', practical: 'Practical booked' }[l.state]}</span>
            <span class="small grow">${l.state === 'free' ? 'Nobody in this lab' : 'Booked by ' + esc(l.who) + ' · ' + esc(l.cls) + (l.title ? ' · ' + esc(l.title) : '')}</span></button>`).join('')}
            <button type="button" class="labrow${S.room === S.timetabledRoom ? ' on' : ''}" data-lab="${esc(S.timetabledRoom)}"><strong>${esc(S.timetabledRoom)}</strong><span class="muted small">Stay in the classroom</span><span class="pill">Demo / no wet work</span><span></span></button></div>
          <p class="muted small">Free: book it. Lesson, no practical: ask that teacher to swap rooms. Practical booked: not available.</p></section>` : ''}

        <details class="card stack xcard" id="xcard"${S.xOpen || picked.length || linked.length ? ' open' : ''}><summary class="row between wrap"><h2 class="h2" id="xh">Use this order for other lessons too</h2><span class="row gap">${picked.length ? `<span class="pill ok">${picked.length} more lesson${picked.length > 1 ? 's' : ''}</span>` : ''}<span class="muted small xhint">Other sections or the next lessons</span></span></summary>
          <p class="muted small" style="margin:0">Tick your other sections of this class, or the next lessons if the practical runs over more than one lesson. Each lesson gets its own copy of this order — same practical, equipment, method and risk assessment — and you can change, postpone or cancel each one on its own later.</p>
          ${linked.length ? `<div class="note link">Already booked with this order: ${linked.map(o => `${esc(nice(o.date))} ${esc(o.start)} · ${esc(o.class)}`).join('; ')}. Changes here only change this lesson.</div>` : ''}
          ${xGroup(`Other sections of Grade ${esc(S.grade || gradeOf(S.class))} ${esc(S.subject || '')}`, X.sections, 'No other sections of this grade in the next few weeks.')}
          ${xGroup(`Carry on with ${esc(S.class)} (more than one lesson)`, X.cont, 'No more lessons with this class in the next two weeks.')}
          ${X.other.length ? `<details${X.other.some(l => S.extras.some(e => e.key === l.key)) ? ' open' : ''}><summary class="small strong" style="cursor:pointer">All my other lessons in the next 4 weeks (${X.other.length})</summary>${xGroup('', X.other, '')}</details>` : ''}
        </details>

        <section class="card stack">
          <div class="row between wrap"><h2 class="h2">Practical and equipment</h2>${!editing ? `<a class="small" href="#/library?${new URLSearchParams({ order: orderLink(q, { mode: null, practical: null }).slice(1), grade: S.grade || gradeOf(S.class) || '' })}">Pick from the library instead</a>` : ''}</div>
          ${S.fromAI ? `<div class="note ok">Planned with AI. Check the quantities and the notes (method, safety, disposal) before you send it — it’s your request.</div>` : ''}
          ${unavailable(db, S).length ? `<div class="note warn"><strong>We don’t have ${unavailable(db, S).length === 1 ? 'this' : 'these'}:</strong> ${unavailable(db, S).map(u => esc(u.name)).join(', ')}. You can still send the request — the technicians will try to order or borrow ${unavailable(db, S).length === 1 ? 'it' : 'them'}, or suggest a swap. Leave enough time.</div>` : ''}
          ${S.fromOrder && (o => o ? `<div class="note ok">Copied from your order on <strong>${esc(nice(o.date))}</strong> with ${esc(o.class)} (${esc(o.sets)} groups). Check the number of groups and anything that changes for this class.${o.rating || o.feedback ? `<br><strong>How it went last time${o.rating ? ': ★ ' + esc(o.rating) : ''}</strong>${o.feedback ? ' — ' + esc(o.feedback) : ''}` : ''}</div>` : '')(db.requests.find(x => x.id === S.fromOrder)) || ''}
          ${!S.fromOrder && fromLib ? `<div class="note ok">From the library: <strong>${esc(fromLib.title)}</strong>. The kit and sets are from last time — change anything you need.</div>` : ''}
          <div class="grid2" style="grid-template-columns:minmax(0,1fr) 120px"><label class="fld">Practical<select id="practical"><option value="">— New practical (type the name below) —</option>${lib.map(p => `<option value="${esc(p.id)}"${p.id === S.practicalId ? ' selected' : ''}>${esc(p.title)} · G${esc(p.grade)} ${esc(p.subject)}</option>`).join('')}</select></label>
          <label class="fld">Number of sets<input id="sets" type="number" min="1" max="40" value="${esc(S.sets)}"></label></div>
          <label class="fld"${S.practicalId ? ' hidden' : ''}>Practical name<input id="title" value="${esc(S.title)}" required placeholder="e.g. Sound waves on an oscilloscope"></label>
          <div class="scroll"><table class="tbl boxed kit"><thead><tr><th>Item</th><th>Per group</th><th>Needed</th><th>Free at that time</th><th></th></tr></thead><tbody>
          ${S.kit.map((k, i) => { const it = db.inventory.find(x => x.id === k.itemId); const c = clash.find(x => x.item.id === k.itemId);
            const free = !it ? '<span class="bad-t">Not in our inventory</span>' : it.list !== 'Equipment' ? '<span class="muted">—</span>' : c ? `<span class="bad-t">Only ${Math.max(0, c.have - c.used)} of ${c.have} free</span>` : '<span class="ok-t strong">Free</span>';
            const chem = it?.list === 'Chemicals' || (!it && /acid|solution|oxide|chloride|sulf|nitrate|hydroxide|carbonate|ethanol|indicator/i.test(k.name));
            return `<tr><td>${esc(k.name)}${it?.hazcards?.length ? ` <span class="pill danger">Hazcard ${esc(it.hazcards.join(', '))}</span>` : ''}${it?.sds ? ` <a data-sds="${esc(it.sds)}" data-sds-name="${esc(k.name)}" class="pill sds-pill" href="${esc(it.sds)}" target="_blank" rel="noopener">SDS</a>` : ''}
            ${chem && !k.fixed ? `<div class="chemin"><label>Concentration<input data-conc="${i}" value="${esc(k.conc || '')}" placeholder="e.g. 0.1 M, 2 %"></label><label>cm³ per group<input class="num" type="number" min="0" step="any" data-vol="${i}" value="${esc(k.vol || '')}" placeholder="e.g. 50"></label></div>` : ''}</td>
            <td>${k.fixed ? '<span class="muted small">teacher only</span>' : `<input class="num" type="number" min="0" step="any" value="${esc(k.perGroup)}" data-pg="${i}" aria-label="Per group">`}</td><td class="strong">${esc(k.qty)}</td><td>${free}</td>
            <td style="width:1%"><button type="button" class="icon-btn" data-rm="${i}" aria-label="Remove ${esc(k.name)}">×</button></td></tr>`; }).join('') || '<tr><td colspan="5" class="muted">No items yet — add the equipment and chemicals you need.</td></tr>'}
          </tbody></table></div>
          <div class="add-row"><input id="addItem" list="invList" placeholder="Type to search the inventory…" aria-label="Equipment to add"><datalist id="invList">${db.inventory.map(i => `<option value="${esc(i.name + (i.altNames ? ' (' + i.altNames + ')' : '') + (i.size ? ' · ' + i.size : '') + ' [' + i.id + ']')}">`).join('')}</datalist><button type="button" class="btn" id="addBtn">+ Add equipment</button></div>
          <label class="fld">Notes for the technicians<textarea id="notes" rows="1">${esc(S.notes)}</textarea></label>
        </section>

        <section class="card stack" aria-labelledby="mh"><h2 class="h2" id="mh">Method</h2>
          <p class="muted small" style="margin:0">The steps students follow. It goes on the prep sheet and helps build the risk assessment below.</p>
          <textarea id="method" rows="4" placeholder="1. Measure 25 cm³ of …&#10;2. …">${esc(S.method || '')}</textarea>
          <details${S.prepNotes ? ' open' : ''}><summary class="strong" style="cursor:pointer">How to make up the solutions (optional)</summary>
            <p class="muted small">Only if you want them made a particular way — e.g. instructions from a past paper. Otherwise the technicians use the school’s recipes.</p>
            <textarea id="prepNotes" rows="3" placeholder="e.g. Dissolve 5 g of starch in 100 cm³ of boiling water…">${esc(S.prepNotes || '')}</textarea></details>
        </section>

        <section class="card stack" aria-labelledby="rh" id="riskCard"><div class="row between wrap"><h2 class="h2" id="rh">Risk assessment</h2><span class="pill ${S.riskChecked ? 'ok' : 'warn'}">${S.riskChecked ? 'Checked' : 'Required before sending'}</span></div>
          <p class="muted small" style="margin:0">Filled in from the hazcards of your chemicals and from what the practical involves. Change anything, remove what doesn’t apply, and add your own rows.</p>
          <div class="ai-help"><div><strong>Want a second opinion?</strong> <span class="muted small">Once the equipment, chemicals and method are in, your own AI can check these rows and suggest the essential ones — you choose what to keep.</span></div>
            <button type="button" class="btn" id="riskAI">${icon('clipboard')} Get help from AI</button></div>
          ${(S.riskRemoved || []).length ? `<p class="small muted" style="margin:0">Some automatic rows were removed. <button type="button" class="linkbtn" id="riskRestore">Bring the automatic rows back</button></p>` : ''}
          <div class="chips" role="group" aria-label="What the practical involves">${ACTIVITIES.filter(a => !a.always).map(a => { const on = S.risks.some(r => r.key === 'act:' + a.id);
            return `<button type="button" class="chip${on ? ' on' : ''}" aria-pressed="${on}" data-act-toggle="${a.id}">${esc(a.label)}</button>`; }).join('')}</div>
          <div class="scroll"><table class="tbl boxed risk edit"><thead><tr><th>Hazard (what could go wrong)</th><th>How to reduce the risk</th><th>If it happens</th><th></th></tr></thead><tbody>
          ${S.risks.map((r, i) => `<tr><td>${r.source ? `<div class="kicker" style="margin:0 0 4px">${esc(r.source)}</div>` : ''}<textarea rows="2" data-risk="${i}" data-f="hazard" aria-label="Hazard">${esc(r.hazard)}</textarea></td>
            <td><textarea rows="2" data-risk="${i}" data-f="control" aria-label="How to reduce the risk">${esc(r.control)}</textarea></td>
            <td><textarea rows="2" data-risk="${i}" data-f="action" aria-label="If it happens">${esc(r.action)}</textarea></td>
            <td><button type="button" class="icon-btn" data-risk-rm="${i}" aria-label="Remove this row">×</button></td></tr>`).join('') || '<tr><td colspan="4" class="muted">No rows yet — add the kit and method first.</td></tr>'}
          </tbody></table></div>
          <div class="row between wrap"><button type="button" class="btn" id="riskAdd">+ Add a row</button>
            <label class="check strong"><input type="checkbox" id="riskOk" ${S.riskChecked ? 'checked' : ''}> I have checked this risk assessment</label></div>
        </section>
      </form>

      <aside class="side-col sticky pane-r" style="top:calc(var(--topbar) + 70px)">
        <section class="card pad-s"><h2 class="h2" style="margin-bottom:6px">Checks before sending</h2><ul class="checks">
          ${late ? `<li class="bad-t">! Late: deadline was end of ${esc(nice(dl(cur.date)))}</li>` : `<li class="ok-t">✓ On time: book by end of ${esc(nice(dl(cur.date)))}</li>`}
          <li class="ok-t">✓ Matches your timetable</li>
          ${picked.length ? `<li class="${picked.some(l => l.late) ? 'warn-t' : 'ok-t'}">${picked.some(l => l.late) ? '!' : '✓'} Also for ${picked.length} more lesson${picked.length > 1 ? 's' : ''}${picked.some(l => l.late) ? ` (${picked.filter(l => l.late).length} late — wait for approval)` : ''}</li>` : ''}
          ${inClassroom && S.room === S.timetabledRoom ? '<li class="warn-t">! Lesson is in a classroom — pick a lab</li>' : `<li class="ok-t">✓ ${inClassroom ? 'Moved to a lab' : 'Lesson is in a lab'} (${esc(roomName(db, S.room))})</li>`}
          ${clash.length ? `<li class="bad-t">! ${clash.length} equipment clash${clash.length > 1 ? 'es' : ''}</li>` : S.kit.length ? '<li class="ok-t">✓ Equipment free</li>' : '<li class="warn-t">! Add the equipment</li>'}
          ${unavailable(db, S).length ? `<li class="warn-t">! ${unavailable(db, S).length} item${unavailable(db, S).length > 1 ? 's' : ''} we don’t have — technicians will source</li>` : ''}
          ${hz.length ? `<li class="warn-t">! ${hz.length} hazcard${hz.length > 1 ? 's' : ''} to read</li>` : ''}
          ${S.title ? '' : '<li class="warn-t">! Name the practical</li>'}
          ${S.riskChecked && S.risks.length ? '<li class="ok-t">✓ Risk assessment checked</li>' : '<li class="warn-t">! Check the risk assessment</li>'}
        </ul></section>
      </aside>
    </div></div>`;

  const sync = () => { S.title = $('#title').value; S.sets = Math.max(1, Number($('#sets').value) || 1); S.notes = $('#notes').value; S.kit.forEach(k => { if (!k.fixed) k.qty = round(k.perGroup * S.sets); });
    S.method = $('#method').value; S.prepNotes = $('#prepNotes').value; S.riskChecked = $('#riskOk').checked;
    el.querySelectorAll('[data-conc]').forEach(x => { S.kit[Number(x.dataset.conc)].conc = x.value.trim(); });
    el.querySelectorAll('[data-vol]').forEach(x => { S.kit[Number(x.dataset.vol)].vol = x.value; });
    el.querySelectorAll('[data-risk]').forEach(x => { const r = S.risks[Number(x.dataset.risk)]; if (r[x.dataset.f] !== x.value) { r[x.dataset.f] = x.value; r.edited = true; } }); };
  const rerender = () => { sync(); form(el, q, editing, teacher, lesson); };
  el.querySelectorAll('[data-lab]').forEach(b => b.onclick = () => { S.room = b.dataset.lab; rerender(); });
  const xc = $('#xcard'); if (xc) xc.ontoggle = () => { S.xOpen = xc.open; };
  el.querySelectorAll('[data-extra]').forEach(c => c.onchange = () => { const l = X.all.find(x => x.key === c.dataset.extra);
    S.extras = S.extras.filter(e => e.key !== l.key); if (c.checked) S.extras.push({ key: l.key, room: l.autoRoom }); rerender(); });
  el.querySelectorAll('[data-xroom]').forEach(s => s.onchange = () => { const e = S.extras.find(x => x.key === s.dataset.xroom); if (e) e.room = s.value; });
  el.querySelectorAll('[data-late]').forEach(b => b.onclick = () => { S.lateChoice = b.dataset.late; rerender(); });
  $('#practical').onchange = e => { const p = db.library.find(x => x.id === e.target.value); sync();
    if (p) { S.practicalId = p.id; S.title = p.title; S.kit = libKit(p.kit, S.sets); } else { S.practicalId = ''; S.title = ''; } form(el, q, editing, teacher, lesson); };
  // redraw after the event finishes, so a blur fired while the old inputs are removed can't redraw twice
  const later = f => setTimeout(f, 0);
  $('#sets').onchange = () => later(rerender);
  // method and risk assessment: re-check the automatic rows when the method changes; any change means it needs checking again
  $('#method').onchange = () => { S.riskChecked = false; later(rerender); };
  $('#riskOk').onchange = () => later(rerender);
  el.querySelectorAll('[data-risk]').forEach(x => x.oninput = () => { if ($('#riskOk').checked) { $('#riskOk').checked = false; S.riskChecked = false; $('#submit').disabled = true; } });
  el.querySelectorAll('[data-act-toggle]').forEach(b => b.onclick = () => { sync(); const id = b.dataset.actToggle, key = 'act:' + id;
    S.activities = S.activities || []; S.riskRemoved = (S.riskRemoved || []).filter(k => k !== key);
    if (S.risks.some(r => r.key === key)) { S.activities = S.activities.filter(a => a !== id); S.riskRemoved.push(key); } else S.activities.push(id);
    S.riskChecked = false; rerender(); });
  el.querySelectorAll('[data-risk-rm]').forEach(b => b.onclick = () => { sync(); const r = S.risks[Number(b.dataset.riskRm)]; S.riskRemoved = (S.riskRemoved || []).concat(r.key); S.risks.splice(Number(b.dataset.riskRm), 1); S.riskChecked = false; rerender(); });
  $('#riskAI').onclick = () => { sync(); aiRiskDialog(S, (rows, mode) => { sync();
    const stamp = Date.now().toString(36);
    const fresh = rows.map((r, i) => ({ key: `own:ai${stamp}${i}`, source: 'AI · ' + (r.source || 'suggested'), hazard: r.hazard, control: r.control, action: r.action, edited: true }));
    if (mode === 'replace') { // automatic rows stay removed; earlier AI rows go; rows the teacher typed stay
      S.riskRemoved = [...new Set((S.riskRemoved || []).concat(S.risks.filter(r => !String(r.key).startsWith('own:')).map(r => r.key)))];
      S.risks = S.risks.filter(r => String(r.key).startsWith('own:') && !String(r.key).startsWith('own:ai'));
    }
    S.risks = S.risks.concat(fresh); S.riskChecked = false; form(el, q, editing, teacher, lesson); // no sync(): the inputs on screen are the old rows
    toast(`${fresh.length} row${fresh.length > 1 ? 's' : ''} from the AI — check them, then tick “I have checked this risk assessment”`);
    setTimeout(() => $('#riskCard')?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 0);
  }); };
  const rr = $('#riskRestore'); if (rr) rr.onclick = () => { sync(); S.riskRemoved = []; S.riskChecked = false; rerender(); };
  $('#riskAdd').onclick = () => { sync(); S.risks.push({ key: 'own:' + Date.now(), source: 'Added by the teacher', hazard: '', control: '', action: '', edited: true }); S.riskChecked = false; rerender();
    setTimeout(() => el.querySelector(`[data-risk="${S.risks.length - 1}"]`)?.focus(), 0); };
  el.querySelectorAll('[data-conc],[data-vol]').forEach(x => x.onchange = () => sync());
  el.querySelectorAll('[data-pg]').forEach(inp => inp.onchange = () => { S.kit[Number(inp.dataset.pg)].perGroup = Number(inp.value) || 0; later(() => { rerender(); checkClash(); }); });
  el.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => { S.kit.splice(Number(b.dataset.rm), 1); rerender(); });
  const add = () => { const v = $('#addItem').value.trim(); const m = v.match(/\[([^\]]+)\]$/); const it = m && db.inventory.find(i => i.id === m[1]);
    if (!v) return;
    if (!it) { // something we don't have: the teacher can still ask for it
      modal(`<h2 class="h2">“${esc(v)}” isn’t in our inventory</h2><p>Pick it from the list if we have it under another name. Otherwise you can still ask for it — the technicians will try to order or borrow it, or suggest a swap.</p>
        <div class="row end gap wrap"><button class="btn" data-close>Search again</button><button class="btn pri" id="addMissing">Ask for it anyway</button></div>`);
      $('#addMissing').onclick = () => { closeModal(); sync(); S.kit.push({ itemId: '', name: v + ' — not in our inventory', perGroup: 1, qty: S.sets }); form(el, q, editing, teacher, lesson); };
      return;
    }
    sync(); S.kit.push({ itemId: it.id, name: it.name + (it.size ? ' ' + it.size : ''), perGroup: 1, qty: S.sets }); form(el, q, editing, teacher, lesson); checkClash(it.id); };
  $('#addBtn').onclick = add; $('#addItem').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); add(); } };
  const dr = $('#draft'); if (dr) dr.onclick = () => save('draft');
  $('#submit').onclick = async () => {
    sync(); const cards = hazcardsFor(db, S.kit);
    if (cards.length && !(await hazcardModal(cards, `READ BEFORE ORDERING · ${cards.length} HAZCARD${cards.length > 1 ? 'S' : ''}`, 'I’ve read these — next'))) return;
    if (await preview()) save('submitted');
  };

  function checkClash(itemId) {
    const c = clashes(db, S).filter(x => !itemId || x.item.id === itemId); if (!c.length) return;
    modal(`<div class="kicker danger">POSSIBLE EQUIPMENT CLASH</div>
      ${c.map(x => `<h2 class="h2">${esc(x.item.name)} — ${x.have} in stock, ${x.used} already booked</h2>
        <ul>${x.others.map(o => `<li>${esc(o.r.teacher)} · ${esc(o.r.class)} · ${esc(o.r.title)} · ${esc(o.r.start)}–${esc(o.r.end)} (${o.q})</li>`).join('')}</ul>`).join('')}
      <p class="muted small">The technicians will see this clash too.</p>
      <div class="stack"><button class="btn" data-close>Keep it — the technicians will decide</button><a class="btn" id="pickTime" href="${orderLink(editing ? new URLSearchParams({ id: editing.id }) : q, { date: null, start: null, mode: null, pick: editing ? '1' : null })}">Pick another lesson</a></div>`);
    $('#pickTime').onclick = () => closeModal();
  }

  /** The whole practical on one page before it goes: lesson, equipment, chemicals, method, hazards, risk assessment. */
  function preview() {
    return new Promise(res => {
      const equip = S.kit.filter(k => db.inventory.find(i => i.id === k.itemId)?.list !== 'Chemicals' && !k.conc);
      const chems = S.kit.filter(k => !equip.includes(k));
      const cards = hazcardsFor(db, S.kit);
      modal(`<div class="row between"><div><div class="kicker">Check before sending</div><h2 class="h2">${esc(S.title)}</h2></div><button class="icon-btn" data-close aria-label="Close">×</button></div>
        <p class="muted">${esc(niceLong(S.date))} · ${esc(S.start)}–${esc(S.end)} · ${esc(S.class)} · ${esc(roomName(db, S.room))} · <strong>${esc(S.sets)} groups</strong></p>
        ${picked.length ? `<div class="note link"><strong>Also for ${picked.length} more lesson${picked.length > 1 ? 's' : ''}:</strong> ${picked.map(l => `${esc(nice(l.date))} ${esc(l.start)} · ${esc(l.class)} · ${esc(roomName(db, S.extras.find(e => e.key === l.key).room))}${l.late ? ' (late)' : ''}`).join('; ')}</div>` : ''}
        <h3 class="h3">Equipment</h3><ul class="rules">${equip.map(k => `<li>${esc(k.name)} × ${esc(k.qty)}</li>`).join('') || '<li class="muted">None</li>'}</ul>
        ${chems.length ? `<h3 class="h3">Chemicals</h3><ul class="rules">${chems.map(k => `<li>${esc(k.name)}${k.conc ? ' · ' + esc(k.conc) : ''}${k.vol ? ` · ${esc(k.vol)} cm³ per group (${esc(Number(k.vol) * S.sets)} cm³ in all)` : ''}</li>`).join('')}</ul>` : ''}
        <h3 class="h3">Method</h3>${S.method ? `<p style="white-space:pre-wrap">${esc(S.method)}</p>` : '<p class="muted">No method given.</p>'}
        ${cards.length ? `<h3 class="h3">Hazcards</h3><div class="chips">${cards.map(c => `<span class="chip hz">${esc(c.code)}${c.title ? ' · ' + esc(c.title) : ''}</span>`).join('')}</div>` : ''}
        <h3 class="h3">Risk assessment</h3>${riskTable(S.risks)}
        ${S.prepNotes ? `<h3 class="h3">How to make up the solutions</h3><p style="white-space:pre-wrap">${esc(S.prepNotes)}</p>` : ''}
        ${S.notes ? `<h3 class="h3">Notes for the technicians</h3><p style="white-space:pre-wrap">${esc(S.notes)}</p>` : ''}
        <div class="row end gap wrap"><button class="btn" data-close>Back to edit</button><button class="btn pri" id="pvSend">${late ? 'Send late request' : 'Send to the technicians'}${picked.length ? ` (${picked.length + 1} lessons)` : ''}</button></div>`, { wide: true, onClose: () => res(false) });
      $('#pvSend').onclick = () => { closeModal(); res(true); };
    });
  }

  async function save(status) {
    sync();
    const r = { ...S }; delete r._for; delete r.topic; delete r.fromAI; delete r.fromOrder; r.status = status; r.late = !!late;
    r.kit = S.kit.map(({ itemId, name, qty, conc, vol }) => ({ itemId, name, qty, ...(conc ? { conc } : {}), ...(vol ? { vol: Number(vol) } : {}) }));
    r.risks = S.risks.map(({ key, source, hazard, control, action, edited }) => ({ key, source, hazard, control, action, ...(edited ? { edited: true } : {}) }));
    delete r.riskChecked; delete r.riskRemoved;
    r.prep = r.prep || 0;
    try {
      if (!r.practicalId && status !== 'draft') {
        const p = await call('upsert', { table: 'Library', row: { title: r.title, grade: r.grade, subject: r.subject, course: '', topic: S.topic || '', kit: S.kit.map(k => k.fixed ? { itemId: k.itemId, name: k.name, perGroup: k.qty, fixed: true } : { itemId: k.itemId, name: k.name, perGroup: k.perGroup, ...(k.conc ? { conc: k.conc } : {}), ...(k.vol ? { vol: Number(k.vol) } : {}) }),
          prepMinutes: '', method: r.method || '', risks: r.risks, prepNotes: r.prepNotes || '', sets: Number(r.sets) || '' } });
        r.practicalId = p.id;
      }
      const extras = picked.map(l => ({ l, room: S.extras.find(e => e.key === l.key).room }));
      delete r.extras;
      if (extras.length) r.groupId = r.groupId || 'g' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      const saved = await call('saveRequest', { request: r });
      // the same order for each other lesson ticked: its own request, linked by groupId
      const failed = [];
      for (const { l, room } of extras) {
        const c = { teacher: r.teacher, practicalId: r.practicalId, title: r.title, sets: r.sets, kit: r.kit, notes: r.notes, method: r.method, risks: r.risks, activities: r.activities, prepNotes: r.prepNotes,
          groupId: r.groupId, status, prep: 0, date: l.date, start: l.start, end: l.end, class: l.class, grade: l.grade, subject: l.subject, room, timetabledRoom: l.room, lateChoice: '' };
        try { await call('saveRequest', { request: c }); } catch (e) { failed.push(`${nice(l.date)} ${l.start} (${e.message})`); }
      }
      const n = extras.length - failed.length, more = n ? ` + ${n} more lesson${n > 1 ? 's' : ''}` : '';
      S = null; toast(status === 'draft' ? 'Draft saved' + more : editing && editing.status !== 'draft' ? 'Changes sent — the technicians can see what changed' + more : (saved.status === 'submitted' ? 'Sent — waiting for the technicians to approve it' : 'Booked') + more);
      if (failed.length) toast('Could not book: ' + failed.join(', '), 'bad');
      await reload(); go(session.me.role === 'teacher' ? '#/home' : '#/requests');
    } catch (e) { toast(e.message === 'locked' ? 'The technicians have already started preparing it — talk to them to change it.' : 'Could not save: ' + e.message, 'bad'); }
  }
}
const round = n => Math.round(n * 100) / 100;

/* ---------------- the same order for other lessons ---------------- */
/** The teacher's lessons that could take a copy of this order: other sections of the grade (within two weeks either way),
 *  the next lessons with the same class (a practical that runs on), and every other lesson in the next four weeks. */
function extraLessons(S) {
  S.extras = Array.isArray(S.extras) ? S.extras : [];
  const today = iso(new Date()), now = new Date(), nowMin = now.getHours() * 60 + now.getMinutes();
  const g = Number(S.grade || gradeOf(S.class)), base = parse(S.date), days = d => Math.round((parse(d) - base) / 864e5);
  const all = upcomingLessons(db, S.teacher, 4).filter(l => !(l.date === S.date && l.start === S.start) && !(l.date === today && min(l.start) <= nowMin))
    .map(l => ({ ...l, key: l.date + '|' + l.start, late: isLate(l.date, db.settings), orders: ordersFor(S.teacher, l.date, l.start).filter(o => o.id !== S.id && o.status !== 'draft') }));
  all.forEach(l => { l.inLab = isLabRoom(db, l.room);
    const labs = l.inLab ? [] : labStatus(db, l.date, l.start, l.end); l.labs = labs;
    const same = labs.find(x => x.room === S.room && x.state === 'free');
    l.autoRoom = l.inLab ? l.room : (same || labs.find(x => x.state === 'free') || labs.find(x => x.state === 'lesson') || { room: l.room }).room; });
  const sections = all.filter(l => l.class !== S.class && Number(l.grade || gradeOf(l.class)) === g && (!S.subject || l.subject === S.subject) && Math.abs(days(l.date)) <= 14);
  const cont = all.filter(l => l.class === S.class && days(l.date) >= 0 && days(l.date) <= 14);
  const other = all.filter(l => !sections.includes(l) && !cont.includes(l));
  return { all, sections, cont, other };
}
function xGroup(title, list, empty) {
  if (!list.length) return empty ? `<div class="xgroup">${title ? `<h3>${title}</h3>` : ''}<p class="muted small" style="margin:0">${esc(empty)}</p></div>` : '';
  return `<div class="xgroup">${title ? `<h3>${title}</h3>` : ''}${list.map(l => { const e = S.extras.find(x => x.key === l.key);
    return `<label class="xrow${e ? ' on' : ''}"><input type="checkbox" data-extra="${esc(l.key)}"${e ? ' checked' : ''}>
      <span class="xw"><b>${esc(nice(l.date))} · ${esc(l.start)}–${esc(l.end)}</b> · ${esc(l.class)} · ${esc(roomName(db, l.room))}${l.inLab ? '' : ' (classroom)'}</span>
      ${l.late ? `<span class="pill st-submitted" title="Past the booking deadline (${esc(nice(dl(l.date)))})">Late — waits for approval</span>` : ''}
      ${l.orders.length ? `<span class="pill warn" title="${esc(l.orders.map(o => o.title).join(', '))}">Already ordered: ${esc(l.orders[0].title)}${l.orders.length > 1 ? ' +' + (l.orders.length - 1) : ''}</span>` : ''}
      ${e && !l.inLab ? `<select data-xroom="${esc(l.key)}" aria-label="Lab for ${esc(nice(l.date))} ${esc(l.start)}">${l.labs.map(x => `<option value="${esc(x.room)}"${x.room === e.room ? ' selected' : ''}${x.state === 'practical' ? ' disabled' : ''}>${esc(x.room)} · ${esc({ free: 'free', lesson: 'lesson there', practical: 'practical booked' }[x.state])}</option>`).join('')}<option value="${esc(l.room)}"${e.room === l.room ? ' selected' : ''}>Stay in ${esc(l.room)}</option></select>` : ''}
    </label>`; }).join('')}</div>`;
}
