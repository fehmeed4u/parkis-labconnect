import { db, session } from '../store.js';
import { esc, nice, niceLong, iso, addDays, monday, min, fmtMin, parse, isSchoolDay, dayCode, DAYS, roomName, gradeOf, lightOf, stageOf, STAGES, isLate } from '../logic.js';
import { modal, statusChip } from '../ui.js';
import { go } from '../app.js';
import { mineOf } from './home.js';
import { teacherActions, cancelRequest } from './requests.js';
import { linkNote } from './week.js';
import { reuseLinks, wireReuse } from './reuse.js';

/*
  #/calendar — the teacher's own calendar: every lesson on their timetable, and on it every practical they have ordered
  with its status, in the same colours as the technicians' board. Week or month, moved with the arrows (past and future).
    ?view=month  &w=<weeks from now>  &m=<months from now>   (the view is remembered in this browser)
*/

const MAX = 52; // weeks either way; months: 12 either way
/** Calendar colour key of a request: dr draft · w waiting · 0 not started · 1 in prep · 2 ready · d done · x rejected / cancelled. */
export const keyOf = r => r.status === 'draft' ? 'dr' : ['rejected', 'cancelled'].includes(r.status) ? 'x' : r.status === 'done' ? 'd' : lightOf(r);
const KEY_LABEL = { dr: 'Draft — not sent', w: 'Waiting for approval', 0: 'Booked · not started', 1: 'In prep', 2: 'Ready', d: 'Done', x: 'Rejected / cancelled' };
const ORDER = ['dr', 'w', 0, 1, 2, 'd', 'x'];
const pref = (k, d) => { try { return localStorage.getItem('sp_cal_' + k) || d; } catch (e) { return d; } };
const setPref = (k, v) => { try { localStorage.setItem('sp_cal_' + k, v); } catch (e) {} };
const link = (q, ch = {}) => { const p = new URLSearchParams(q.toString()); Object.entries(ch).forEach(([k, v]) => v === null || v === '' ? p.delete(k) : p.set(k, v)); const s = p.toString(); return '#/calendar' + (s ? '?' + s : ''); };
const clamp = (n, lim) => Math.max(-lim, Math.min(lim, Number(n) || 0));

export async function render(el, _rest, q) {
  if (!q.get('view') && pref('view', 'week') === 'month') { go(link(q, { view: 'month' })); return; }
  const view = q.get('view') === 'month' ? 'month' : 'week'; setPref('view', view);
  const w = clamp(q.get('w'), MAX), mOff = clamp(q.get('m'), 12);
  const showEmpty = pref('empty', '1') === '1';
  const me = session.me, teacher = me.name;
  const today = iso(new Date()), now = new Date(), nowMin = now.getHours() * 60 + now.getMinutes();
  const holidays = db.settings.holidays || [];
  const school = d => isSchoolDay(parse(d), holidays);
  const lessons = db.timetable.filter(t => t.teacher === teacher);
  const mine = mineOf(me);

  /** Everything on one day: each timetable lesson with the orders for it, plus orders that don't sit on a lesson. */
  const itemsOn = d => {
    const reqs = mine.filter(r => r.date === d);
    const ls = school(d) ? lessons.filter(t => t.day === dayCode(d)) : [];
    const out = ls.map(t => ({ date: d, start: t.start, end: t.end, class: t.class, subject: t.subject, room: t.room, orders: reqs.filter(r => r.start === t.start) }));
    reqs.filter(r => !ls.some(t => t.start === r.start)).forEach(r => { // e.g. the timetable changed since it was ordered
      const it = out.find(x => x.offTimetable && x.start === r.start); if (it) { it.orders.push(r); return; }
      out.push({ date: d, start: r.start, end: r.end, class: r.class, subject: r.subject, room: r.room, orders: [r], offTimetable: true }); });
    out.forEach(it => it.orders.sort((a, b) => ORDER.indexOf(keyOf(a)) - ORDER.indexOf(keyOf(b))));
    return out.sort((a, b) => min(a.start) - min(b.start)).filter(it => showEmpty || it.orders.length);
  };
  const started = it => it.date < today || (it.date === today && min(it.start) <= nowMin);
  /** The order that colours a lesson: the live one first, then drafts, then done, then rejected / cancelled. */
  const lead = it => it.orders.find(o => !['dr', 'x', 'd'].includes(keyOf(o))) || it.orders.find(o => keyOf(o) === 'dr') || it.orders.find(o => keyOf(o) === 'd') || it.orders[0];
  const label = it => `${nice(it.date)} ${it.start}–${it.end}, ${it.class} ${it.subject}, ${roomName(db, it.room)}. `
    + (it.orders.length ? it.orders.map(o => `${o.title}: ${KEY_LABEL[keyOf(o)]}${o.query ? ', technician asked a question' : ''}`).join('; ') + '.'
      : started(it) ? 'Nothing was ordered.' : 'Nothing ordered yet — click to order.' + (isLate(it.date, db.settings) ? ' Past the booking deadline (late request).' : ''));
  const ordLine = o => `<span class="ord k${keyOf(o)}">${esc(o.title)}${o.query ? ' <b class="qmark" title="The technicians asked a question">?</b>' : ''} <em>${esc(KEY_LABEL[keyOf(o)])}</em></span>`;
  const cls = it => { const o = lead(it); return o ? 'k' + keyOf(o) : started(it) ? 'none past' : 'none'; };
  const data = it => it.orders.length ? `data-req="${esc(lead(it).id)}"${it.orders.length > 1 ? ` data-more="${esc(it.orders.map(o => o.id).join(','))}"` : ''}` : started(it) || it.offTimetable ? 'disabled' : `data-order="${esc(it.date)}|${esc(it.start)}"`;

  const item = (it, style) => `<button class="cal ${cls(it)}"${style ? ` style="${style}"` : ''} ${data(it)} aria-label="${esc(label(it))}" title="${esc(label(it))}">
      <span class="lt">${esc(it.start)}–${esc(it.end)} · ${esc(it.class)}</span>
      <span class="ls">${esc(it.subject)} · ${esc(roomName(db, it.room))}</span>
      ${it.orders.length ? it.orders.map(ordLine).join('') : started(it) ? '' : '<span class="lstate">+ Order a practical</span>'}</button>`;
  const mini = it => `<button class="cal mini ${cls(it)}" ${data(it)} aria-label="${esc(label(it))}" title="${esc(label(it))}">
      <span class="lt">${esc(it.start)} · ${esc(it.class)}${lead(it) && lead(it).query ? ' <b class="qmark">?</b>' : ''}</span>${it.orders.length ? `<span class="ls">${esc(lead(it).title)}${it.orders.length > 1 ? ' +' + (it.orders.length - 1) : ''}</span>` : ''}</button>`;

  let dates, title, body;
  if (view === 'week') {
    const mon = addDays(monday(now), w * 7); dates = DAYS.map((_, i) => iso(addDays(mon, i)));
    const all = dates.flatMap(itemsOn);
    const dayStart = Math.min(min(db.settings.dayStart || '08:30'), ...all.map(t => min(t.start)));
    const dayEnd = Math.max(min(db.settings.dayEnd || '16:00'), ...all.map(t => min(t.end)));
    const slots = []; for (let t = dayStart; t < dayEnd; t += 30) slots.push(t);
    const slotOf = s => Math.max(0, Math.round((min(s) - dayStart) / 30));
    title = `${w === 0 ? 'This week' : w === 1 ? 'Next week' : w === -1 ? 'Last week' : 'Week of'} · ${mon.getDate()} ${mon.toLocaleDateString('en-GB', { month: 'short' })} – ${addDays(mon, 4).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}`;
    let g = `<div class="wgrid tt calw" style="grid-template-columns:48px repeat(5,minmax(130px,1fr));grid-template-rows:30px repeat(${slots.length},32px);min-width:${48 + 5 * 130}px"><div class="gh" style="grid-column:1;grid-row:1"></div>`;
    dates.forEach((d, i) => g += `<div class="gh${d === today ? ' today' : ''}" style="grid-column:${2 + i};grid-row:1">${DAYS[i]} ${parse(d).getDate()} ${parse(d).toLocaleDateString('en-GB', { month: 'short' })}${school(d) ? '' : ' · holiday'}</div>`);
    slots.forEach((t, r) => { g += `<div class="gt${(t + 30) % 60 ? '' : ' hr'}" style="grid-column:1;grid-row:${2 + r}">${t % 60 && r ? '' : fmtMin(t)}</div>`;
      dates.forEach((d, i) => g += `<div class="gc${(t + 30) % 60 ? '' : ' hr'}${school(d) ? '' : ' off'}" style="grid-column:${2 + i};grid-row:${2 + r}"></div>`); });
    dates.forEach((d, i) => itemsOn(d).forEach(it => g += item(it, `grid-column:${2 + i};grid-row:${2 + slotOf(it.start)} / span ${Math.max(1, slotOf(it.end) - slotOf(it.start))}`)));
    body = `<section class="card flush"><div class="scroll">${g}</div></div></section>`;
  } else {
    const first = new Date(now.getFullYear(), now.getMonth() + mOff, 1), last = new Date(first.getFullYear(), first.getMonth() + 1, 0);
    title = first.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
    const weeks = []; for (let m = monday(first); m <= last; m = addDays(m, 7)) if (DAYS.some((_, i) => addDays(m, i).getMonth() === first.getMonth())) weeks.push(m);
    dates = weeks.flatMap(m => DAYS.map((_, i) => iso(addDays(m, i)))).filter(d => parse(d).getMonth() === first.getMonth());
    body = `<section class="card flush"><div class="scroll"><div class="month">${DAYS.map(d => `<div class="mh">${d}</div>`).join('')}
      ${weeks.map(m => DAYS.map((_, i) => { const day = addDays(m, i), d = iso(day), inMonth = day.getMonth() === first.getMonth();
        return `<div class="mday${inMonth ? '' : ' out'}${d === today ? ' today' : ''}${school(d) ? '' : ' off'}"><div class="mnum">${day.getDate()}${day.getDate() === 1 || (!inMonth && i === 0) ? ' ' + day.toLocaleDateString('en-GB', { month: 'short' }) : ''}${school(d) ? '' : ' <span class="muted">· holiday</span>'}</div>
          ${inMonth ? itemsOn(d).map(mini).join('') : ''}</div>`; }).join('')).join('')}</div></div></section>`;
  }

  // what's in the period shown
  const inPeriod = mine.filter(r => dates.includes(r.date));
  const count = k => inPeriod.filter(r => keyOf(r) === k).length;
  const notOrdered = dates.filter(d => d >= today).flatMap(d => school(d) ? lessons.filter(t => t.day === dayCode(d)) : [])
    .length - inPeriod.filter(r => r.date >= today && keyOf(r) !== 'x').length;
  const questions = inPeriod.filter(r => r.query && !['done', 'rejected', 'cancelled'].includes(r.status)).length;
  const back = view === 'week' ? (w > -MAX ? link(q, { w: w - 1 || null }) : null) : (mOff > -12 ? link(q, { m: mOff - 1 || null }) : null);
  const fwd = view === 'week' ? (w < MAX ? link(q, { w: w + 1 }) : null) : (mOff < 12 ? link(q, { m: mOff + 1 }) : null);
  const navBtn = (href, l, t) => href ? `<a class="btn small" href="${href}" aria-label="${l}">${t}</a>` : `<button class="btn small" disabled aria-label="${l}">${t}</button>`;
  const unit = view === 'week' ? 'week' : 'month';

  el.innerHTML = `<div class="page">
    <header class="page-head">
      <div><div class="eyebrow">Your practicals</div><h1 class="h1">My calendar</h1></div>
      <div class="row gap wrap"><a class="btn" href="#/requests">List of requests</a><a class="btn pri" href="#/order">Order a practical</a></div>
    </header>
    <div class="cal-bar">
      <div class="row gap">${navBtn(back, 'Previous ' + unit, '‹')}${navBtn(fwd, 'Next ' + unit, '›')}
        ${(view === 'week' ? w : mOff) ? `<a class="btn small" href="${link(q, { w: null, m: null })}">Today</a>` : ''}<strong class="cal-title">${esc(title)}</strong></div>
      <div class="row gap wrap"><label class="row gap small" style="gap:6px"><input type="checkbox" id="calEmpty"${showEmpty ? ' checked' : ''}> Lessons with nothing ordered</label>
        <div class="seg" role="tablist" aria-label="View"><a role="tab" class="${view === 'week' ? 'on' : ''}" aria-selected="${view === 'week'}" href="${link(q, { view: 'week', m: null })}">Week</a><a role="tab" class="${view === 'month' ? 'on' : ''}" aria-selected="${view === 'month'}" href="${link(q, { view: 'month', w: null })}">Month</a></div></div>
    </div>
    <div class="cal-sum" aria-label="This ${unit}">${ORDER.map(k => `<span class="k${k}"><i aria-hidden="true"></i>${esc(KEY_LABEL[k])} <strong>${count(k)}</strong></span>`).join('')}
      <span class="knone"><i aria-hidden="true"></i>Nothing ordered yet <strong>${Math.max(0, notOrdered)}</strong></span>
      ${questions ? `<span class="kq"><b class="qmark" aria-hidden="true">?</b>Questions from the technicians <strong>${questions}</strong> — <a href="#/home">reply</a></span>` : ''}</div>
    ${lessons.length || mine.length ? body : '<p class="empty">You have no lessons on the timetable yet. Ask the HOD to add them.</p>'}
  </div>`;

  el.querySelector('#calEmpty').onchange = e => { setPref('empty', e.target.checked ? '1' : '0'); render(el, _rest, q); };
  el.querySelectorAll('[data-order]').forEach(b => b.onclick = () => { const [date, start] = b.dataset.order.split('|'); go(`#/order?date=${encodeURIComponent(date)}&start=${encodeURIComponent(start)}`); });
  el.querySelectorAll('[data-req]').forEach(b => b.onclick = () => details((b.dataset.more || b.dataset.req).split(',')));
}

/** The practicals ordered for one lesson, with their status and what the teacher can still do. */
function details(ids) {
  const today = iso(new Date());
  const rs = ids.map(id => db.requests.find(r => r.id === id)).filter(Boolean); if (!rs.length) return;
  const r0 = rs[0];
  const d = modal(`<div class="row between"><div><div class="eyebrow">${esc(niceLong(r0.date))} · ${esc(r0.start)}–${esc(r0.end)}</div>
      <h2 class="h2">${esc(r0.class)} · ${esc(r0.subject)}</h2></div><button class="icon-btn" data-close aria-label="Close">×</button></div>
    ${rs.map(r => { const s = stageOf(r, today); const k = keyOf(r); return `<article class="req stack" style="gap:6px">
      <div class="row between wrap" style="align-items:flex-start"><div><div class="req-title">${esc(r.title)}</div>
        <div class="req-meta">Grade ${esc(gradeOf(r.class))} · ${esc(roomName(db, r.room))} · ${esc(r.sets)} groups</div></div>${statusChip(r.status, r)}</div>
      ${k === 'x' || k === 'dr' ? '' : `<div class="steps${r.query ? ' q' : ''}" role="img" aria-label="Stage ${s} of 7: ${STAGES[s - 1]}">${STAGES.map((_, i) => `<i class="${i < s ? 'on' : ''}"></i>`).join('')}</div>`}
      ${k === 'dr' ? '<div class="note warn">This is a draft — it hasn’t been sent to the technicians yet.</div>' : ''}
      ${r.status === 'submitted' ? '<div class="note late-w">Late request — waiting for the technicians to approve it.</div>' : ''}
      ${r.query ? `<div class="note query"><strong>Technician asks:</strong> ${esc(r.query)} — reply from <a href="#/home">Home</a>.</div>` : ''}
      ${r.offer && r.status === 'submitted' ? `<div class="note query">The technicians suggest <strong>${esc(r.offer)}</strong> — accept it from <a href="#/home">Home</a>.</div>` : ''}
      ${r.status === 'rejected' ? `<div class="note bad">Rejected${r.techNotes ? ': ' + esc(r.techNotes) : ''}</div>` : ''}
      ${linkNote(r)}
      ${r.postponedFrom ? `<div class="small muted">Postponed from ${esc(nice(r.postponedFrom.slice(0, 10)))} ${esc(r.postponedFrom.slice(11))}</div>` : ''}
      ${r.date >= today ? teacherActions(r) : ''}
      ${k === 'dr' ? '' : `<div class="row gap small wrap">${reuseLinks(r)}</div>`}
    </article>`; }).join('')}
    <div class="row end"><button class="btn" data-close>Close</button></div>`);
  d.querySelectorAll('[data-cancel]').forEach(b => b.onclick = () => cancelRequest(b.dataset.cancel));
  wireReuse(d);
}
