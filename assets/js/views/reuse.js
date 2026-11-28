import { db, session } from '../store.js';
import { esc, nice, niceLong, roomName, hazcardsFor, gradeOf, linkedOf } from '../logic.js';
import { modal, closeModal, statusChip } from '../ui.js';
import { riskTable } from '../chem.js';
import { go } from '../app.js';

/*
  Using an order again: look at a practical you (or the teacher) already ordered — the whole order, and how it went —
  and order the same thing for other lessons. The order form opens with #/order?from=<request id>.
*/

/** "View order" and "Use again" links for one request. */
export const reuseLinks = r => r.status === 'draft' ? '' : `<button type="button" class="linkbtn" data-view-order="${esc(r.id)}">View order</button>
  <a class="linkbtn" href="#/order?from=${esc(r.id)}">Use again</a>`;

/** Wire the "View order" buttons inside `root`. `useHref(r)` gives where "Use this order again" goes (default: pick a lesson). */
export function wireReuse(root, useHref) {
  root.querySelectorAll('[data-view-order]').forEach(b => b.onclick = e => { e.stopPropagation(); viewOrder(b.dataset.viewOrder, useHref); });
}

/** The whole order on one page: lesson, equipment, chemicals, method, hazards, risk assessment, notes and how it went. */
export function viewOrder(id, useHref = r => '#/order?from=' + r.id) {
  const r = db.requests.find(x => x.id === id); if (!r) return;
  const equip = r.kit.filter(k => db.inventory.find(i => i.id === k.itemId)?.list !== 'Chemicals' && !k.conc);
  const chems = r.kit.filter(k => !equip.includes(k));
  const cards = hazcardsFor(db, r.kit); const linked = linkedOf(db, r);
  const d = modal(`<div class="row between" style="align-items:flex-start"><div><div class="kicker">${session.me.role === 'teacher' ? 'Your order' : esc(r.teacher) + '’s order'}</div><h2 class="h2">${esc(r.title)}</h2></div>
      <div class="row gap">${statusChip(r.status, r)}<button class="icon-btn" data-close aria-label="Close">×</button></div></div>
    <p class="muted">${esc(niceLong(r.date))} · ${esc(r.start)}–${esc(r.end)} · Grade ${esc(gradeOf(r.class))} · ${esc(r.class)} · ${esc(roomName(db, r.room))} · <strong>${esc(r.sets)} groups</strong></p>
    ${linked.length ? `<div class="note link">Same order also for: ${linked.map(o => `${esc(nice(o.date))} ${esc(o.start)} · ${esc(o.class)}`).join('; ')}</div>` : ''}
    ${r.rating || r.feedback ? `<div class="note ok"><strong>How it went${r.rating ? ': ★ ' + esc(r.rating) : ''}</strong>${r.feedback ? ' — ' + esc(r.feedback) : ''}</div>` : ''}
    ${r.techNotes ? `<div class="note warn"><strong>Technicians’ notes:</strong> ${esc(r.techNotes)}</div>` : ''}
    <h3 class="h3">Equipment</h3><ul class="rules">${equip.map(k => `<li>${esc(k.name)} × ${esc(k.qty)}</li>`).join('') || '<li class="muted">None</li>'}</ul>
    ${chems.length ? `<h3 class="h3">Chemicals</h3><ul class="rules">${chems.map(k => `<li>${esc(k.name)}${k.conc ? ' · ' + esc(k.conc) : ''}${k.vol ? ` · ${esc(k.vol)} cm³ per group` : ''}${!k.conc && !k.vol && k.qty ? ' × ' + esc(k.qty) : ''}</li>`).join('')}</ul>` : ''}
    <h3 class="h3">Method</h3>${r.method ? `<p style="white-space:pre-wrap">${esc(r.method)}</p>` : '<p class="muted">No method given.</p>'}
    ${cards.length ? `<h3 class="h3">Hazcards</h3><div class="chips">${cards.map(c => `<span class="chip hz">${esc(c.code)}${c.title ? ' · ' + esc(c.title) : ''}</span>`).join('')}</div>` : ''}
    ${Array.isArray(r.risks) && r.risks.length ? `<h3 class="h3">Risk assessment</h3>${riskTable(r.risks)}` : ''}
    ${r.prepNotes ? `<h3 class="h3">How to make up the solutions</h3><p style="white-space:pre-wrap">${esc(r.prepNotes)}</p>` : ''}
    ${r.notes ? `<h3 class="h3">Notes for the technicians</h3><p style="white-space:pre-wrap">${esc(r.notes)}</p>` : ''}
    <div class="row end gap wrap"><button class="btn" data-close>Close</button><a class="btn pri" id="useAgain" href="${esc(useHref(r))}">Use this order again</a></div>`, { wide: true });
  d.querySelector('#useAgain').onclick = e => { e.preventDefault(); closeModal(); go(useHref(r)); };
}

/** Pick one of a teacher's earlier orders. The newest of each practical comes first; `useHref(r)` is where choosing it goes. */
export function pickOrder(teacher, useHref) {
  const seen = new Set();
  const all = db.requests.filter(r => r.teacher === teacher && !['draft', 'cancelled', 'rejected'].includes(r.status))
    .sort((a, b) => (b.date + b.start).localeCompare(a.date + a.start))
    .filter(r => { const k = (r.practicalId || r.title).toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; });
  let term = '';
  const rows = () => all.filter(r => !term || (r.title + ' ' + r.class).toLowerCase().includes(term)).map(r => `<div class="porow">
      <div class="grow"><strong>${esc(r.title)}</strong><div class="small muted">${esc(nice(r.date))} · ${esc(r.class)} · ${esc(r.sets)} groups${r.rating ? ' · ★ ' + esc(r.rating) : ''}</div></div>
      ${statusChip(r.status, r)}<button type="button" class="btn small" data-view-order="${esc(r.id)}">View</button><a class="btn small pri" href="${esc(useHref(r))}" data-use>Use this</a></div>`).join('')
    || '<p class="muted">No orders found.</p>';
  const d = modal(`<div class="row between"><h2 class="h2">Use one of your earlier orders</h2><button class="icon-btn" data-close aria-label="Close">×</button></div>
    <p class="muted small" style="margin:0">Your latest order of each practical. Everything is copied — equipment, method, risk assessment, notes — and you can change it before sending.</p>
    <input type="search" id="poq" placeholder="Search practical or class…" aria-label="Search your orders">
    <div class="stack" id="polist" style="gap:6px;max-height:55vh;overflow:auto">${rows()}</div>`, { wide: true });
  const wire = () => { wireReuse(d, useHref); d.querySelectorAll('[data-use]').forEach(a => a.onclick = () => closeModal()); };
  d.querySelector('#poq').oninput = e => { term = e.target.value.toLowerCase(); d.querySelector('#polist').innerHTML = rows(); wire(); };
  wire();
}
