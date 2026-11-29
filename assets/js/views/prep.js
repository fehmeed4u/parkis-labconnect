import { db, session, call } from '../store.js';
import { esc, nice, niceLong, hazcardsFor, roomName, clashes, unavailable, gradeOf, prepOf } from '../logic.js';
import { hazcardModal, toast, promptBox, statusChip, iconImg } from '../ui.js';
import { reload } from '../app.js';
import { flagNote, linkNote } from './week.js';
import { solutionPlan, riskTable } from '../chem.js';
let showHow = (() => { try { return localStorage.getItem('sp_prep_how') !== 'hide'; } catch (e) { return true; } })();

const seen = new Set(); let showWhere = true; const picked = {};
const whereOf = it => Object.entries(it.rooms || {}).filter(([, q]) => Number(q) > 0)
  .map(([room, q]) => `${esc(roomName(db, room))}${it.storage?.[room] ? ' › ' + esc(it.storage[room]) : ''} <span class="muted">(${esc(q)})</span>`).join('<br>');

/** Full-page prep sheet (#/prep/:id) — also what gets printed. */
export async function render(el, [id]) {
  const r = db.requests.find(x => x.id === id);
  if (!r) { el.innerHTML = '<div class="page"><p class="empty">Request not found.</p></div>'; return; }
  el.innerHTML = `<div class="page" style="max-width:1100px"><a href="#/requests/${esc(id)}" class="small no-print">‹ Request queue</a><section class="card sheet">${sheet(r)}</section></div>`;
  wireSheet(el, r, () => render(el, [id]));
}

/** The prep sheet body: header + actions, hazcards, shortages, pick list, chemicals, footer. */
export function sheet(r) {
  const hz = hazcardsFor(db, r.kit); const cl = clashes(db, r); const isStaff = session.me.role !== 'teacher';
  const p = prepOf(r); picked[r.id] = picked[r.id] || {};
  const items = r.kit.map((k, i) => ({ k, i, it: db.inventory.find(x => x.id === k.itemId) || {} }));
  const isChem = x => x.it.list === 'Chemicals' || (!x.it.id && !!x.k.conc);
  const equip = items.filter(x => !isChem(x)), chems = items.filter(isChem);
  const free = x => { const c = cl.find(c => c.item.id === x.k.itemId); return c ? Math.max(0, c.have - c.used) : null; };
  return `
    <div class="row between wrap" style="align-items:flex-start">
      <div><div class="kicker">Prep sheet · ${esc(String(r.id).toUpperCase())}</div>
        <h2 class="h2" style="font-size:16px;margin-top:4px">${esc(r.title)}</h2>
        <div class="muted" style="margin-top:4px">${esc(r.teacher)} · ${esc(r.class)} · ${esc(niceLong(r.date))} · ${esc(r.start)}–${esc(r.end)} · ${esc(roomName(db, r.room))} · <strong>${esc(r.sets)} groups</strong></div></div>
      <div class="row gap wrap no-print">${isStaff && r.status === 'submitted' ? `<button class="btn" data-act="query">Query</button><button class="btn danger-outline" data-act="reject">Reject</button><button class="btn pri" data-act="accept">Approve late request</button>`
        : statusChip(r.status, r)}</div>
    </div>
    ${isStaff ? `<div class="sheet-bar no-print">
      <button class="btn" data-print>Print ${esc(r.sets)} tray cards</button>
      ${!['submitted', 'cancelled', 'rejected'].includes(r.status) ? `<div class="seg traffic" role="group" aria-label="Preparation — teachers see this colour too"><button class="d0" data-prep="0" aria-pressed="${p === 0}">Not started</button><button class="d1" data-prep="1" aria-pressed="${p === 1}">In prep</button><button class="d2" data-prep="2" aria-pressed="${p === 2}">Ready</button></div>` : ''}
      ${!['done', 'submitted', 'cancelled', 'rejected'].includes(r.status) ? '<button class="btn" data-done>Mark done (after the lesson)</button>' : ''}
      <a class="btn" href="#/order?id=${esc(r.id)}">Edit request</a>
    </div>` : ''}
    ${flagNote(r)}
    ${linkNote(r)}
    ${r.status === 'submitted' ? `<div class="note late-w"><strong>Late request — waiting for approval.</strong> Sent ${esc(new Date(r.createdAt || r.updatedAt).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))}${r.offer ? ' · you offered: ' + esc(r.offer) : ''}. <button class="linkbtn" data-act="offer">Offer another day / time</button></div>` : ''}
    ${hz.length ? `<div class="chips"><span class="kicker danger" style="margin-right:4px">Hazcards</span>${hz.map(h => `<button class="chip hz" data-hz="${esc(h.code)}">${esc(h.code)}${h.title ? ' · ' + esc(h.title) : ''}</button>`).join('')}</div>` : ''}
    ${(un => un.length ? `<div class="short"><span><strong>Not in our inventory:</strong> ${un.map(u => `${esc(u.name)} × ${esc(u.qty)}${u.reason === 'none in stock' ? ' (none in stock)' : ''}`).join(', ')}. The teacher sent it anyway — order, borrow or suggest a swap.</span>
      ${isStaff ? `<button class="btn small no-print" data-act="query" data-q="${esc(`We don't have ${un.map(u => u.name).join(', ')}. Could you use something else, or should we try to order it in time?`)}">Ask the teacher</button>` : ''}</div>` : '')(unavailable(db, r))}
    ${cl.map(c => `<div class="short"><span><strong>Short ${Math.max(1, c.need + c.used - c.have)} × ${esc(c.item.name)}.</strong> ${c.have} in stock, ${c.used} booked at the same time${c.others.length ? ' (' + c.others.map(o => esc(o.r.teacher + ' · ' + o.r.room)).join(', ') + ')' : ''}.</span>
      ${isStaff ? `<button class="btn small no-print" data-act="query" data-q="${esc(`Only ${Math.max(0, c.have - c.used)} × ${c.item.name} free at that time. Run fewer groups, or move the lesson?`)}">Ask the teacher</button>` : ''}</div>`).join('')}
    ${r.query ? `<div class="note query"><strong>You asked the teacher:</strong> ${esc(r.query)}</div>` : ''}
    ${r.reply ? `<div class="note ok"><strong>Teacher replied:</strong> ${esc(r.reply)}</div>` : ''}
    ${r.notes ? `<div class="note"><strong>Teacher’s note:</strong> ${esc(r.notes)}</div>` : ''}
    <div>
      <div class="row between wrap" style="margin-bottom:10px"><h3 class="h3" style="margin:0">Equipment — pick list</h3>
        <label class="switch no-print"><span>Show where (cabinet)</span><input type="checkbox" data-where ${showWhere ? 'checked' : ''}></label></div>
      <div class="scroll"><table class="tbl boxed"><thead><tr><th class="no-print" style="width:70px">Picked</th><th>Item</th><th>Qty</th>${showWhere ? '<th>Where</th>' : ''}</tr></thead><tbody>
      ${equip.map(x => { const f = free(x); return `<tr><td class="no-print"><input type="checkbox" data-pick="${x.i}" ${picked[r.id][x.i] ? 'checked' : ''} aria-label="Picked ${esc(x.k.name)}"></td>
        <td><span class="row gap">${iconImg(x.it, 28)}<span>${esc(x.k.name)}</span></span></td><td><strong>${esc(x.k.qty)}</strong>${f !== null ? ` <span class="bad-t">(${f} available)</span>` : ''}</td>
        ${showWhere ? `<td class="where">${whereOf(x.it) || '<span class="muted">not in inventory</span>'}</td>` : ''}</tr>`; }).join('') || `<tr><td colspan="4" class="muted">No equipment listed.</td></tr>`}
      </tbody></table></div>
    </div>
    ${chems.length ? chemSection(r, chems) : ''}
    ${r.method ? `<div><h3 class="h3">Method</h3><p style="white-space:pre-wrap;margin:0">${esc(r.method)}</p></div>` : ''}
    <details class="riskbox"${(r.risks || []).length ? '' : ' hidden'}><summary class="h3" style="cursor:pointer">Risk assessment (${(r.risks || []).length} rows)</summary>${riskTable(r.risks)}</details>
    ${isStaff ? `<div class="no-print"><label class="fld">Technician notes (breakages, returns)<textarea data-tn rows="2">${esc(r.techNotes || '')}</textarea></label><div style="margin-top:8px"><button class="btn small" data-save-tn>Save notes</button></div></div>` : ''}
    <section class="labels print-only">${Array.from({ length: Number(r.sets) || 0 }, (_, g) => `<div class="label"><strong>${esc(r.title)} · tray ${g + 1}</strong><span>${esc(r.class)} · ${esc(nice(r.date))} ${esc(r.start)} · ${esc(roomName(db, r.room))}</span><span>${r.kit.map(k => esc(k.name)).join(', ')}</span></div>`).join('')}</section>`;
}

/** Chemicals as a table (what goes on the trays), then the solutions to make up with amounts from the recipes. */
function chemSection(r, chems) {
  const plans = chems.map(x => ({ ...x, p: solutionPlan(db, x.k, r.sets) }));
  const toMake = plans.filter(x => x.p.makeUp || x.p.recipe);
  return `<div><h3 class="h3">Chemicals</h3><div class="scroll"><table class="tbl boxed"><thead><tr><th class="no-print" style="width:70px">Made up</th><th>Chemical</th><th>Concentration</th><th>Per group</th><th>In all</th><th>Make up</th><th>Where</th><th>Safety</th></tr></thead><tbody>
    ${plans.map(x => `<tr><td class="no-print"><input type="checkbox" data-pick="${x.i}" ${picked[r.id][x.i] ? 'checked' : ''} aria-label="Made up ${esc(x.k.name)}"></td>
      <td><span class="row gap">${iconImg(x.it, 24)}<span>${esc(x.k.name)}${x.it.altNames ? `<br><span class="muted small">also called ${esc(x.it.altNames.split(/\s*[;|]\s*/).join(', '))}</span>` : ''}</span></span></td><td>${esc(x.k.conc || '—')}</td>
      <td>${x.k.vol ? esc(x.k.vol) + ' cm³' : esc(x.k.qty)}</td><td>${x.p.need ? esc(x.p.need) + ' cm³' : '—'}</td><td class="strong">${x.p.makeUp ? esc(x.p.makeUp) + ' cm³' : '—'}</td>
      <td class="where">${whereOf(x.it) || '<span class="muted">not in inventory</span>'}</td>
      <td>${x.it.hazcards?.length ? 'Hazcard ' + esc(x.it.hazcards.join(', ')) : ''}${x.it.sds ? `${x.it.hazcards?.length ? '<br>' : ''}<a data-sds="${esc(x.it.sds)}" data-sds-name="${esc(x.it.name)}" href="${esc(x.it.sds)}" target="_blank" rel="noopener">SDS</a>` : ''}${x.it.storageGroup ? '<br><span class="muted small">group ' + esc(x.it.storageGroup) + '</span>' : ''}</td></tr>`).join('')}
    </tbody></table></div></div>
  ${toMake.length || r.prepNotes ? `<div><div class="row between wrap" style="margin-bottom:10px"><h3 class="h3" style="margin:0">Solutions to make up</h3>
      <button type="button" class="btn small no-print" data-how aria-expanded="${showHow}">${showHow ? 'Hide' : 'Show'} how to make them</button></div>
    <div class="solutions">${toMake.map(x => `<div class="sol"><b>${esc(x.k.name)}${x.k.conc ? ' · ' + esc(x.k.conc) : ''}${x.p.makeUp ? ' · make ' + esc(x.p.makeUp) + ' cm³' : ''}</b>
      ${x.p.amount !== null ? `<div class="calc"><strong>${esc(x.p.amount)} ${esc(x.p.unit)}</strong> ${x.p.unit === 'g' ? 'to weigh' : 'to measure'}${x.p.recipe ? ` · <span class="muted">Recipe ${esc(x.p.recipe.number)}</span>` : ''}</div>`
        : `<div class="muted small">${x.p.recipe ? `See Recipe ${esc(x.p.recipe.number)} · ${esc(x.p.recipe.title)}` : 'No recipe found'}${!x.k.conc ? ' — no concentration given' : ''}</div>`}</div>`).join('')}</div>
    <div class="how" ${showHow ? '' : 'hidden'}>
      ${r.prepNotes ? `<div class="note ok"><strong>The teacher’s instructions:</strong><div style="white-space:pre-wrap;margin-top:4px">${esc(r.prepNotes)}</div></div>` : ''}
      ${toMake.map(x => (x.p.how || x.p.recipe) ? `<div class="howone"><h4 class="h4">${esc(x.k.name)}${x.k.conc ? ' · ' + esc(x.k.conc) : ''}</h4>
        ${x.p.how ? `<p class="calc-how">${esc(x.p.how)}</p>` : ''}
        ${x.p.recipe ? `<details><summary>Recipe ${esc(x.p.recipe.number)} · ${esc(x.p.recipe.title)}${(x.p.recipe.hazcards || []).length ? ' · Hazcard ' + esc(x.p.recipe.hazcards.join(', ')) : ''}</summary><pre class="recipe">${esc(x.p.recipe.text)}</pre></details>` : ''}</div>` : '').join('')}
    </div></div>` : ''}`;
}

export function wireSheet(root, r, rerender) {
  const id = r.id; const hz = hazcardsFor(db, r.kit); const isStaff = session.me.role !== 'teacher';
  const uses = {}; r.kit.forEach(k => (db.inventory.find(i => i.id === k.itemId)?.hazcards || []).forEach(c => { uses[c] = uses[c] ? uses[c] + ', ' + k.name : k.name; }));
  if (hz.length && isStaff && !seen.has(id) && r.status !== 'done') { seen.add(id); hazcardModal(hz, `Read before preparing · ${hz.length} hazcard${hz.length > 1 ? 's' : ''} for this practical`, 'I’ve read these', uses); }
  root.querySelectorAll('[data-hz]').forEach(b => b.onclick = () => { const i = hz.findIndex(h => h.code === b.dataset.hz); hazcardModal(hz.slice(i).concat(hz.slice(0, i)), 'Hazcard', 'Close', uses); });
  const hw = root.querySelector('[data-how]'); if (hw) hw.onclick = () => { showHow = !showHow; try { localStorage.setItem('sp_prep_how', showHow ? 'show' : 'hide'); } catch (e) {}
    root.querySelector('.how').hidden = !showHow; hw.textContent = (showHow ? 'Hide' : 'Show') + ' how to make them'; hw.setAttribute('aria-expanded', showHow); };
  const w = root.querySelector('[data-where]'); if (w) w.onchange = e => { showWhere = e.target.checked; rerender(); };
  root.querySelectorAll('[data-pick]').forEach(c => c.onchange = () => { picked[id][c.dataset.pick] = c.checked; });
  const upd = async (patch, msg) => { try { await call('updateRequest', { id, patch }); toast(msg); await reload(); } catch (e) { toast(e.message, 'bad'); } };
  root.querySelectorAll('[data-prep]').forEach(b => b.onclick = () => { const k = Number(b.dataset.prep); upd({ prep: k, status: k === 2 ? 'ready' : k === 1 ? 'in_progress' : 'accepted' }, ['Not started', 'In progress', 'Ready'][k]); });
  root.querySelectorAll('[data-act]').forEach(b => b.onclick = async () => {
    const a = b.dataset.act;
    if (a === 'accept') upd({ status: 'accepted', offer: '', query: '' }, 'Approved');
    if (a === 'seen') upd({ flag: '' }, r.status === 'cancelled' ? 'Removed from the board' : 'Marked as seen');
    if (a === 'reject') { const v = await promptBox('Reject this request?', [{ name: 'techNotes', label: 'Reason for the teacher' }], 'Reject'); if (v) upd({ status: 'rejected', techNotes: v.techNotes }, 'Rejected'); }
    if (a === 'offer') { const v = await promptBox('Offer another day or time', [{ name: 'offer', label: 'What can you do? e.g. “Thu 26 Nov 14:00 in S4.05”' }], 'Send to teacher'); if (v && v.offer) upd({ offer: v.offer }, 'Offer sent'); }
    if (a === 'query') { const v = await promptBox('Ask the teacher a question', [{ name: 'query', label: 'Your question', value: b.dataset.q || r.query || '' }], 'Send query'); if (v && v.query) upd({ query: v.query, reply: '' }, 'Query sent'); }
  });
  const pr = root.querySelector('[data-print]'); if (pr) pr.onclick = () => window.print();
  const dn = root.querySelector('[data-done]'); if (dn) dn.onclick = () => upd({ status: 'done', prep: 2 }, 'Recorded as done');
  const tn = root.querySelector('[data-save-tn]'); if (tn) tn.onclick = () => upd({ techNotes: root.querySelector('[data-tn]').value }, 'Notes saved');
}
