import { db, session, call } from '../store.js';
import { esc, iso, addDays, monday, min, fmtMin, nice, DAYS, hazcardsFor, roomName, labRooms, clashes, gradeOf, prepOf, lightOf, LIGHTS, ACTIVE, linkedOf, kitIssues, needsAttention } from '../logic.js';
import { $, modal, closeModal, toast, promptBox, caution } from '../ui.js';
import { go, reload, themePicker, wireThemes, openTab } from '../app.js';

const st = { offset: 0, layout: pref('layout', 'week'), across: pref('across', 'days'), colDay: -1, labDay: 0 };
function pref(k, d) { try { return localStorage.getItem('sp_week_' + k) || d; } catch (e) { return d; } }
function setPref(k, v) { st[k] = v; try { localStorage.setItem('sp_week_' + k, v); } catch (e) {} }
const SHOW = ['submitted', 'accepted', 'in_progress', 'ready', 'done'];
const KEYS = ['w', 0, 1, 2]; // blue waiting for approval, red not started, amber in prep, green ready
const NAMES = { w: 'waiting for approval', 0: 'not started', 1: 'in progress', 2: 'prepared', x: 'cancelled' };
/** Cancelled requests stay on the board, struck through, until a technician has seen them (so no trolley is left waiting). */
const shown = r => SHOW.includes(r.status) || (r.status === 'cancelled' && !!r.flag);

export async function render(el) {
  const mon = addDays(monday(new Date()), st.offset * 7);
  const dates = DAYS.map((_, i) => iso(addDays(mon, i)));
  const jobs = db.requests.filter(r => dates.includes(r.date) && shown(r)).map(r => { const p = r.status === 'cancelled' ? 'x' : lightOf(r);
    return { ...r, day: dates.indexOf(r.date), p, k: p === 'x' ? 0 : p, warn: p !== 'x' && needsAttention(db, r) }; });
  const n = k => jobs.filter(j => j.p === k).length;
  const dayStart = min(db.settings.dayStart || '08:30'), dayEnd = min(db.settings.dayEnd || '16:00');
  const slots = []; for (let t = dayStart; t < dayEnd; t += 30) slots.push(t);
  const slotOf = s => Math.max(0, Math.round((min(s) - dayStart) / 30));
  const span = j => Math.max(1, slotOf(j.end) - slotOf(j.start));
  const label = j => `${j.title}, G${gradeOf(j.class)} ${j.subject}, ${nice(j.date)} ${j.start}, ${j.room}${j.teacher ? ', ' + j.teacher : ''}, ${NAMES[j.p]}${j.flag ? ', ' + j.flag : ''}${j.warn ? ', needs attention' : ''}`;
  const card = (j, pos, cls = 'job') => `<button class="${cls} p${j.p}${j.late && j.p === 'w' ? ' late' : ''}${L === 'sidebar' && st.sel === j.id ? ' sel' : ''}" style="${pos}" data-job="${esc(j.id)}" aria-label="${esc(label(j))}" title="${esc(j.title)}">
      <span class="jt">${esc(j.title)}</span><span class="js">G${esc(gradeOf(j.class))} · ${esc(j.subject)}</span>${j.teacher ? `<span class="js jteach">${esc(j.teacher)}</span>` : ''}
      <span class="jr"><span>${esc(j.room)}</span>${caution(j.warn)}</span></button>`;

  // lanes so overlapping jobs sit side by side
  const lanes = [1, 1, 1, 1, 1], laneOf = {};
  for (let d = 0; d < 5; d++) { const ends = []; jobs.filter(j => j.day === d).sort((a, b) => min(a.start) - min(b.start)).forEach(j => {
    let l = ends.findIndex(e => e <= min(j.start)); if (l < 0) { l = ends.length; ends.push(0); } ends[l] = min(j.end); laneOf[j.id] = l; }); lanes[d] = Math.max(1, ends.length); }
  const off = [0]; for (let d = 0; d < 5; d++) off.push(off[d] + lanes[d]);
  const tot = off[5];
  const head = d => `${DAYS[d]} ${addDays(mon, d).getDate()}`;
  const L = st.layout;

  let body = '';
  const grid = () => {
    let g = '';
    if (st.across === 'days') {
      g += `<div class="wgrid" style="grid-template-columns:60px repeat(${tot},minmax(88px,1fr));grid-template-rows:40px repeat(${slots.length},44px);min-width:${60 + tot * 88}px">`;
      g += `<div class="gh" style="grid-column:1;grid-row:1"></div>`;
      DAYS.forEach((_, d) => g += `<div class="gh" style="grid-column:${2 + off[d]} / span ${lanes[d]};grid-row:1">${head(d)}</div>`);
      slots.forEach((t, r) => { g += `<div class="gt${(t + 30) % 60 ? '' : ' hr'}" style="grid-column:1;grid-row:${2 + r}">${t % 60 && r ? '' : fmtMin(t)}</div>`;
        DAYS.forEach((_, d) => g += `<div class="gc${(t + 30) % 60 ? '' : ' hr'}" style="grid-column:${2 + off[d]} / span ${lanes[d]};grid-row:${2 + r}"></div>`); });
      jobs.forEach(j => g += card(j, `grid-column:${2 + off[j.day] + laneOf[j.id]};grid-row:${2 + slotOf(j.start)} / span ${span(j)}`));
    } else {
      g += `<div class="wgrid" style="grid-template-columns:72px repeat(${slots.length},minmax(64px,1fr));grid-template-rows:36px repeat(${tot},78px);min-width:${72 + slots.length * 64}px">`;
      g += `<div class="gh" style="grid-column:1;grid-row:1"></div>`;
      slots.forEach((t, c) => g += `<div class="gh gt" style="grid-column:${2 + c};grid-row:1">${t % 60 && c ? '' : fmtMin(t)}</div>`);
      DAYS.forEach((_, d) => { g += `<div class="gh" style="grid-column:1;grid-row:${2 + off[d]} / span ${lanes[d]}">${head(d)}</div>`;
        slots.forEach((t, c) => g += `<div class="gc${t % 60 ? ' vs' : ' vr'}" style="grid-column:${2 + c};grid-row:${2 + off[d]} / span ${lanes[d]}"></div>`); });
      jobs.forEach(j => g += card(j, `grid-row:${2 + off[j.day] + laneOf[j.id]};grid-column:${2 + slotOf(j.start)} / span ${span(j)}`));
    }
    return `<section class="card flush scroll main-col" aria-label="Week grid">${g}</div></section>`;
  };
  if (L === 'week') body = grid();
  if (L === 'sidebar') body = `<div class="cols">${grid()}<aside class="card side-col sticky pane-r" style="flex-basis:340px;max-width:380px;gap:8px" id="detail">${st.sel ? '' : '<p class="muted">Click a practical to see it here.</p>'}</aside></div>`;
  if (L === 'today') {
    const td = dates.includes(iso(new Date())) ? iso(new Date()) : dates[0];
    const list = jobs.filter(j => j.date === td).sort((a, b) => min(a.start) - min(b.start));
    body = `<div class="cols"><aside class="card side-col" style="flex-basis:300px;max-width:340px;gap:8px;padding:16px"><h2 class="h2" style="margin-bottom:6px">${esc(nice(td))}</h2>${list.map(j => `<button class="todayrow p${j.p}${j.late && j.p === 'w' ? ' late' : ''}" data-job="${esc(j.id)}" aria-label="${esc(label(j))}"><b>${esc(j.start)}</b><span><strong>${esc(j.title)}</strong><span class="small">G${esc(gradeOf(j.class))} · ${esc(j.subject)} · ${esc(j.room)}${j.teacher ? ' · ' + esc(j.teacher) : ''}</span></span>${caution(j.warn)}</button>`).join('') || '<p class="muted">Nothing today.</p>'}</aside>${grid()}</div>`;
  }
  if (L === 'columns') {
    body = `<div class="chips">${[-1, 0, 1, 2, 3, 4].map(d => `<button class="chip${st.colDay === d ? ' on' : ''}" data-cd="${d}">${d < 0 ? 'All week' : head(d)}</button>`).join('')}</div>
    <div class="kcols">${KEYS.map(k => { const l = jobs.filter(j => j.k === k && (st.colDay < 0 || j.day === st.colDay)).sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));
      return `<section class="kcol k${k}" aria-label="${NAMES[k]}"><div class="kh"><i class="dot" aria-hidden="true"></i><span>${NAMES[k]}</span><strong>${l.length}</strong></div>${l.map(j => `<button class="kcard${j.late && j.p === 'w' ? ' late' : ''}${j.p === 'x' ? ' x' : ''}" data-job="${esc(j.id)}" aria-label="${esc(label(j))}"><strong>${esc(j.title)}</strong><span class="small muted">G${esc(gradeOf(j.class))} · ${esc(j.subject)}${j.teacher ? ' · ' + esc(j.teacher) : ''}</span><span class="row between small"><b>${esc(DAYS[j.day])} ${esc(j.start)}</b><span class="row gap" style="gap:6px"><b>${esc(j.room)}</b>${caution(j.warn)}</span></span></button>`).join('')}</section>`; }).join('')}</div>`;
  }
  if (L === 'labs') {
    const rooms = labRooms(db).map(l => l.room); const extra = [...new Set(jobs.filter(j => j.day === st.labDay && !rooms.includes(j.room)).map(j => j.room))]; const all = rooms.concat(extra);
    let g = `<div class="wgrid" style="grid-template-columns:78px repeat(${slots.length},minmax(66px,1fr));grid-template-rows:36px repeat(${all.length},62px);min-width:${78 + slots.length * 66}px"><div class="gh" style="grid-column:1;grid-row:1"></div>`;
    slots.forEach((t, c) => g += `<div class="gh gt" style="grid-column:${2 + c};grid-row:1">${t % 60 && c ? '' : fmtMin(t)}</div>`);
    all.forEach((r, i) => { g += `<div class="gh" style="grid-column:1;grid-row:${2 + i}">${esc(r)}</div>`; slots.forEach((t, c) => g += `<div class="gc${t % 60 ? ' vs' : ' vr'}" style="grid-column:${2 + c};grid-row:${2 + i}"></div>`); });
    jobs.filter(j => j.day === st.labDay).forEach(j => g += card(j, `grid-row:${2 + all.indexOf(j.room)};grid-column:${2 + slotOf(j.start)} / span ${span(j)}`));
    body = `<div class="chips">${DAYS.map((_, d) => `<button class="chip${st.labDay === d ? ' on' : ''}" data-ld="${d}">${head(d)}</button>`).join('')}</div><section class="card flush scroll">${g}</div></section>`;
  }

  el.innerHTML = `<div class="page wide" style="gap:16px;padding-top:24px">
    <div class="wtool">
      <div class="row gap wrap"><button class="icon-btn b" data-w="-1" aria-label="Previous week">‹</button><h1 class="h1">${esc(mon.getDate() + ' ' + mon.toLocaleDateString('en-GB', { month: 'short' }))}–${esc(addDays(mon, 4).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }))}</h1><button class="icon-btn b" data-w="1" aria-label="Next week">›</button>
        ${st.offset ? '<button class="linkbtn" data-w="0">This week</button>' : ''}
        <span class="counts">${KEYS.map(k => `<span aria-label="${n(k)} ${NAMES[k]}" title="${esc(LIGHTS[k])}"><i class="dot d${k}"></i>${n(k)}</span>`).join('')}${n('x') ? `<span aria-label="${n('x')} cancelled" title="Cancelled — check and dismiss"><i class="dot dx"></i>${n('x')}</span>` : ''}</span></div>
      <div class="row gap wrap"><div class="seg" role="group" aria-label="Layout">${[['week', 'Week'], ['sidebar', 'Sidebar'], ['today', 'Today'], ['columns', 'Columns'], ['labs', 'Labs']].map(([k, l]) => `<button data-layout="${k}" aria-pressed="${L === k}">${l}</button>`).join('')}</div>
        ${['week', 'sidebar', 'today'].includes(L) ? '<button class="icon-btn b" id="flip" aria-label="Swap days and times" title="Swap days and times">⇄</button>' : ''}${themePicker()}</div>
    </div>
    ${body}</div>`;

  el.querySelectorAll('[data-w]').forEach(b => b.onclick = () => { const v = Number(b.dataset.w); st.offset = v === 0 ? 0 : st.offset + v; render(el); });
  el.querySelectorAll('[data-layout]').forEach(b => b.onclick = () => { setPref('layout', b.dataset.layout); render(el); });
  el.querySelectorAll('[data-cd]').forEach(b => b.onclick = () => { st.colDay = Number(b.dataset.cd); render(el); });
  el.querySelectorAll('[data-ld]').forEach(b => b.onclick = () => { st.labDay = Number(b.dataset.ld); render(el); });
  wireThemes(el);
  const f = $('#flip'); if (f) f.onclick = () => { setPref('across', st.across === 'days' ? 'times' : 'days'); render(el); };
  el.querySelectorAll('[data-job]').forEach(b => b.onclick = () => { st.sel = b.dataset.job; if (L === 'sidebar') { el.querySelectorAll('.job.sel').forEach(x => x.classList.remove('sel')); b.classList.add('sel'); $('#detail').innerHTML = overview(st.sel); wire($('#detail'), el); } else { modal(overview(st.sel)); wire($('#overlay'), el); } });
  if (L === 'sidebar' && st.sel && db.requests.find(r => r.id === st.sel)) { $('#detail').innerHTML = overview(st.sel); wire($('#detail'), el); }
}

export function overview(id) {
  const r = db.requests.find(x => x.id === id); if (!r) return '';
  const p = r.status === 'cancelled' ? 'x' : lightOf(r);
  const hz = hazcardsFor(db, r.kit);
  return `<div class="band d${p}"></div><div class="row between"><h2 class="h2">${esc(r.title)}</h2><button class="icon-btn" data-close aria-label="Close">×</button></div>
  <dl class="dl"><dt>When</dt><dd>${esc(nice(r.date))} · ${esc(r.start)}–${esc(r.end)}</dd><dt>Where</dt><dd>${esc(roomName(db, r.room))}${r.room !== r.timetabledRoom && r.timetabledRoom ? ` <span class="muted small">(moved from ${esc(r.timetabledRoom)})</span>` : ''}</dd>
  <dt>Grade</dt><dd>Grade ${esc(gradeOf(r.class))}</dd><dt>Subject</dt><dd>${esc(r.subject)}</dd><dt>Class</dt><dd>${esc(r.class)} · ${esc(r.teacher)}</dd><dt>Sets</dt><dd>${esc(r.sets)}</dd>
  <dt>Kit</dt><dd>${r.kit.length ? `<ul class="kitlist">${r.kit.map(k => `<li>${esc(k.name)}${k.qty ? ` <span class="muted">× ${esc(k.qty)}</span>` : ''}</li>`).join('')}</ul>` : '<span class="muted">Nothing listed</span>'}</dd></dl>
  ${hz.length ? `<div class="chips"><span class="kicker danger">Hazcards</span>${hz.map(h => `<span class="chip hz">${esc(h.code)}</span>`).join('')}</div>` : ''}
  ${r.status === 'cancelled' ? '' : issuesBox(r)}
  ${flagNote(r)}
  ${linkNote(r)}
  ${r.status === 'submitted' ? `<div class="note late-w"><strong>Late request — waiting for your approval.</strong> Sent ${esc(new Date(r.createdAt || r.updatedAt).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))}${r.offer ? ` · offered: ${esc(r.offer)}` : ''}
    <div class="row gap wrap" style="margin-top:8px"><button class="btn small pri" data-act="accept">Approve</button><button class="btn small" data-act="query">Query</button><button class="btn small" data-act="offer">Change day / time</button><button class="btn small danger-outline" data-act="reject">Reject</button></div></div>` : ''}
  ${r.query ? `<div class="note query"><strong>You asked:</strong> ${esc(r.query)}</div>` : ''}
  ${r.reply ? `<div class="note ok"><strong>Teacher replied:</strong> ${esc(r.reply)}</div>` : ''}
  ${r.notes ? `<p class="small"><strong>Teacher’s note:</strong> ${esc(r.notes)}</p>` : ''}
  ${r.status === 'cancelled' ? '' : `<div class="row gap"><button class="swatch d0${p === 0 ? ' on' : ''}" data-prep="0" aria-label="Mark not started" aria-pressed="${p === 0}"></button><button class="swatch d1${p === 1 ? ' on' : ''}" data-prep="1" aria-label="Mark in progress" aria-pressed="${p === 1}"></button><button class="swatch d2${p === 2 ? ' on' : ''}" data-prep="2" aria-label="Mark prepared" aria-pressed="${p === 2}"></button>
  <a class="btn pri" style="margin-left:auto" href="#/prep/${esc(r.id)}" target="_blank" data-newtab title="Opens in a new tab">Prep sheet ↗</a></div>`}`;
}

/** Missing items and equipment we're short of, in one box with "Ask the teacher" and "Sorted" for each.
 *  Technicians see what they sorted (with Undo); teachers only see what is still open, and no buttons. */
export function issuesBox(r) {
  const staff = session.me.role !== 'teacher';
  const all = kitIssues(db, r), open = all.filter(i => !i.sorted), done = staff ? all.filter(i => i.sorted) : [];
  if (!open.length && !done.length) return '';
  const who = s => `sorted${s.by ? ' by ' + esc(s.by) : ''}${s.at ? ' · ' + esc(new Date(s.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })) : ''}`;
  return `<div class="note attn${open.length ? '' : ' allok'}">
    ${open.length ? `<div class="attn-h">${caution(true).replace('class="caution"', 'class="caution big"')}<strong>Needs attention</strong>${staff ? '' : '<span class="muted small">The technicians will sort these out or ask you.</span>'}</div>` : '<div class="attn-h"><strong>All sorted</strong></div>'}
    ${open.map(i => `<div class="issue"><span>${esc(i.text)}${i.others && i.others.length ? ` <span class="muted">(${i.others.map(o => esc(o.r.teacher + ' · ' + o.r.room)).join(', ')})</span>` : ''}</span>
      ${staff ? `<span class="row gap no-print"><button class="btn small" data-act="query" data-q="${esc(i.ask)}">Ask the teacher</button><button class="btn small ok-outline" data-sort="${esc(i.key)}" data-qty="${esc(i.qty)}">Sorted</button></span>` : ''}</div>`).join('')}
    ${done.map(i => `<div class="issue sorted"><span>✓ ${esc(i.text)} <span class="muted small">· ${who(i.sorted)}</span></span><button class="linkbtn no-print" data-unsort="${esc(i.key)}">Undo</button></div>`).join('')}</div>`;
}

/** "Sorted" / "Undo" on the issues box. `save(patch, message)` stores the change on the request. */
export function wireIssues(root, r, save) {
  root.querySelectorAll('[data-sort]').forEach(b => b.onclick = () => save({ resolved: (r.resolved || []).filter(x => x.key !== b.dataset.sort)
    .concat([{ key: b.dataset.sort, qty: Number(b.dataset.qty) || 0, by: session.me.name, at: new Date().toISOString() }]) }, 'Marked as sorted'));
  root.querySelectorAll('[data-unsort]').forEach(b => b.onclick = () => save({ resolved: (r.resolved || []).filter(x => x.key !== b.dataset.unsort) }, 'Flag put back'));
}

/** The same order booked for other lessons: other sections, or the same class carrying on over more lessons. */
export function linkNote(r) {
  const others = linkedOf(db, r); if (!others.length) return '';
  const when = o => `${nice(o.date)} ${o.start}`;
  const sameClass = others.filter(o => o.class === r.class), before = sameClass.filter(o => o.date + o.start < r.date + r.start), after = sameClass.filter(o => o.date + o.start > r.date + r.start);
  const staff = session.me.role !== 'teacher';
  return `<div class="note link"><strong>Same order for ${others.length} other lesson${others.length > 1 ? 's' : ''}:</strong>
    ${others.map(o => `${esc(when(o))} · ${esc(o.class)}${o.room !== r.room ? ' · ' + esc(roomName(db, o.room)) : ''}`).join('; ')}.
    ${before.length ? `<br>Carries on from ${esc(when(before[before.length - 1]))} with this class${staff ? ' — the kit may still be set up' : ''}.` : ''}
    ${after.length ? `<br>Carries on ${esc(when(after[0]))} with this class${staff ? ' — leave it set up if you can' : ''}.` : ''}</div>`;
}

/** What changed since the technicians last looked: changed / cancelled / postponed by the teacher. Dismissing it clears the flag. */
export function flagNote(r) {
  if (!r.flag) return '';
  const when = new Date(r.updatedAt || r.createdAt).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  // the same practical booked by someone else that day may be sharing this one's trolley
  const shared = r.status === 'cancelled' ? db.requests.filter(o => o.id !== r.id && o.practicalId && o.practicalId === r.practicalId && o.date === r.date && ACTIVE.includes(o.status) && o.status !== 'done') : [];
  return `<div class="note ${r.status === 'cancelled' ? 'bad' : 'warn'} flag"><strong>${esc(r.flag)}</strong> · ${esc(when)}
    ${r.status === 'cancelled' ? `<br>${shared.length ? `<strong>Check before you clear the kit:</strong> ${shared.map(o => `${esc(o.teacher)} also has this practical at ${esc(o.start)} (${esc(o.room)})`).join('; ')}.` : 'Put the kit away if it was already set out.'}` : ''}
    ${session.me.role !== 'teacher' ? `<div style="margin-top:8px"><button class="btn small" data-act="seen">${r.status === 'cancelled' ? 'Seen — remove from the board' : 'Seen'}</button></div>` : ''}</div>`;
}

export function wire(root, el, id = st.sel) {
  const r = db.requests.find(x => x.id === id); if (!r) return;
  const done = async (patch, msg) => { try { await call('updateRequest', { id: r.id, patch }); toast(msg); closeModal(); await reload(); } catch (e) { toast(e.message, 'bad'); } };
  root.querySelectorAll('[data-newtab]').forEach(a => a.onclick = e => { e.preventDefault(); openTab(a.getAttribute('href')); });
  root.querySelectorAll('[data-prep]').forEach(b => b.onclick = () => { const k = Number(b.dataset.prep);
    done({ prep: k, status: k === 2 ? 'ready' : k === 1 ? 'in_progress' : (r.status === 'submitted' ? 'submitted' : 'accepted') }, ['Not started', 'In prep', 'Ready'][k]); });
  wireIssues(root, r, done);
  root.querySelectorAll('[data-act]').forEach(b => b.onclick = async () => {
    const a = b.dataset.act;
    if (a === 'accept') done({ status: 'accepted', late: r.late, offer: '' }, 'Approved');
    if (a === 'seen') done({ flag: '' }, r.status === 'cancelled' ? 'Removed from the board' : 'Marked as seen');
    if (a === 'query') { const v = await promptBox('Ask the teacher a question', [{ name: 'query', label: 'e.g. “Only 6 burettes free in Lab 2. Run 6 groups, or move to Lab 3?”', value: b.dataset.q || r.query || '' }], 'Send query'); if (v && v.query) done({ query: v.query, reply: '' }, 'Query sent'); }
    if (a === 'reject') { const v = await promptBox('Reject this request?', [{ name: 'techNotes', label: 'Reason for the teacher' }], 'Reject'); if (v) done({ status: 'rejected', techNotes: v.techNotes }, 'Rejected'); }
    if (a === 'offer') { const v = await promptBox('Offer another day or time', [{ name: 'offer', label: 'What can you do? e.g. “Thu 26 Nov 14:00 in S4.05”' }], 'Send to teacher'); if (v && v.offer) done({ offer: v.offer }, 'Offer sent'); }
  });
}
