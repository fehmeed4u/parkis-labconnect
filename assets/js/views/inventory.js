import { db, session, call } from '../store.js';
import { esc, totalStock, roomName, toCSV, iso, monday, addDays, clashes, nice, ACTIVE, safetyGap, SAFETY_GAP, sdsToCheck, hazcardsFor } from '../logic.js';
import { $, modal, closeModal, toast, promptBox, confirmBox, iconImg, download, safetyLinks, hazcardModal } from '../ui.js';
import { reload, setPane } from '../app.js';

const st = { list: 'Equipment', q: '', room: '', low: false, order: false, week: false, check: false, safety: false, view: 'list', where: true, limit: 150, sel: null, selRoom: null, sort: 'name', dir: 1, filters: false };
const LISTS = ['Equipment', 'Chemicals', 'Consumables', 'Microscope slides', 'Temporary', 'Stationery', 'Models', 'Documents'];
const REASONS = ['Broken', 'Lost', 'Used up', 'New stock arrived', 'Stocktake correction', 'Moved to another room'];
const isOrder = i => i.orderRequired === true || i.orderRequired === 'TRUE';
const below = i => Number(i.min) > 0 && totalStock(i) < Number(i.min);
const toCheck = i => /check/i.test(i.shelfLife || '');
const roomDigits = r => (String(r).match(/\d+\.\d+/) || [''])[0];

export async function render(el, _rest, params) {
  const canEdit = session.me.role !== 'teacher';
  if (params && params.get('flag') === 'low' && !st._fromLink) { st.low = true; st._fromLink = true; }
  const m = monday(new Date()), from = iso(m), to = iso(addDays(m, 4));
  const weekReqs = db.requests.filter(r => r.date >= from && r.date <= to && ACTIVE.includes(r.status));
  const bookedIds = new Set(weekReqs.flatMap(r => r.kit.map(k => k.itemId)));
  const weekClashes = weekReqs.filter(r => r.status !== 'done').map(r => ({ r, c: clashes(db, r) })).filter(x => x.c.length);

  let scope = st.q ? (() => { const w = st.q.toLowerCase().split(/\s+/); return db.inventory.filter(i => w.every(x => (i.name + ' ' + i.size + ' ' + i.category + ' ' + i.supplier + ' ' + i.ref + ' ' + (i.altNames || '')).toLowerCase().includes(x))); })()
    : db.inventory.filter(i => i.list === st.list);
  if (st.low) scope = scope.filter(below);
  if (st.safety) scope = db.inventory.filter(i => safetyGap(i) || sdsToCheck(i));
  if (st.order) scope = scope.filter(isOrder);
  if (st.week) scope = scope.filter(i => bookedIds.has(i.id));
  if (st.check) scope = scope.filter(toCheck);
  const rooms = db.labs.filter(l => l.type !== 'classroom');
  const roomCount = r => scope.filter(i => Number(i.rooms[r]) > 0).length;
  const statusOf = i => isOrder(i) ? ['Order required', 'urgent', 0] : below(i) ? ['Below minimum', 'warn', 1] : ['OK', 'ok', 2];
  const SORTS = {
    name: (a, b) => a.name.localeCompare(b.name) || String(a.size).localeCompare(String(b.size), undefined, { numeric: true }),
    size: (a, b) => String(a.size || '').localeCompare(String(b.size || ''), undefined, { numeric: true }),
    category: (a, b) => String(a.category || '').localeCompare(String(b.category || '')),
    list: (a, b) => String(a.list || '').localeCompare(String(b.list || '')),
    total: (a, b) => totalStock(a) - totalStock(b),
    here: (a, b) => (Number(a.rooms[st.room]) || 0) - (Number(b.rooms[st.room]) || 0),
    min: (a, b) => (Number(a.min) || 0) - (Number(b.min) || 0),
    status: (a, b) => statusOf(a)[2] - statusOf(b)[2],
    supplier: (a, b) => String(a.supplier || '').localeCompare(String(b.supplier || ''))
  };
  const sortFn = SORTS[st.sort] || SORTS.name;
  const items = (st.room ? scope.filter(i => Number(i.rooms[st.room]) > 0) : scope)
    .sort((a, b) => st.dir * sortFn(a, b) || SORTS.name(a, b));
  const shown = items.slice(0, st.limit);
  const roomsUsed = new Set(items.flatMap(i => Object.keys(i.rooms).filter(r => Number(i.rooms[r]) > 0)));
  const sel = db.inventory.find(i => i.id === st.sel);
  const orderBy = l => db.inventory.filter(i => isOrder(i) && i.list === l).length;
  const firstClash = weekClashes[0];
  const mixed = !!(st.q || st.safety); // results from several lists: show the list as a column
  const roomsOf = i => Object.entries(i.rooms).filter(([r, q]) => (st.room ? r === st.room : true) && (Number(q) > 0 || st.room === r || !Object.values(i.rooms).some(v => Number(v) > 0)));
  const posCell = (i, r) => { const pos = i.storage[r] || ''; const bad = pos && /^\d+\.\d+/.test(pos) && roomDigits(r) && !pos.startsWith(roomDigits(r));
    return `${esc(pos) || '<span class="muted">—</span>'}${bad ? ` <span class="warn-t" title="Position says ${esc(pos.match(/^\d+\.\d+/)[0])} — please check">!</span>` : ''}`; };
  const th = (k, label, cls = '') => `<th class="${cls}"><button data-sort="${k}" aria-label="Sort by ${esc(label)}">${esc(label)}${st.sort === k ? `<span class="arr">${st.dir > 0 ? '▲' : '▼'}</span>` : ''}</button></th>`;
  const safetyCell = i => `${i.hazcards.length ? `<span class="pill danger" title="CLEAPSS Hazcard">${esc(i.hazcards.join(', '))}</span> ` : ''}${i.sds ? `<a data-sds="${esc(i.sds)}" data-sds-name="${esc(i.name)}" class="pill sds-pill" href="${esc(i.sds)}" target="_blank" rel="noopener">SDS</a>` : ''}${safetyGap(i) === 'none' ? '<span class="bad-t small">none</span>' : ''}`;
  const anySafety = shown.some(i => i.hazcards.length || i.sds || safetyGap(i));
  const anySupplier = shown.some(i => i.supplier || i.ref);
  const anySize = shown.some(i => i.size);

  const row = (i, n) => { const [sl, sc] = statusOf(i); const rs = roomsOf(i);
    return `<tr data-row="${esc(i.id)}" class="${st.sel === i.id ? 'on' : ''}">
      <td class="c-n">${n}</td>
      <td class="c-item"><span class="itemcell">${iconImg(i, 20)}<span><span class="nm">${esc(i.name)}</span>${i.altNames ? ` <span class="alt">· ${esc(i.altNames.split(/\s*[;|]\s*/).join(', '))}</span>` : ''}</span></span></td>
      ${anySize ? `<td>${esc(i.size || '')}</td>` : ''}
      ${mixed ? `<td>${esc(i.list || '')}</td>` : ''}
      <td>${esc(i.category || '')}</td>
      <td><span class="lines">${rs.map(([r, q]) => `<span><span class="q">${esc(q)}</span> ${esc(roomName(db, r))}</span>`).join('') || '<span class="muted">—</span>'}</span></td>
      ${st.where ? `<td><span class="lines">${rs.map(([r]) => `<span>${posCell(i, r)}</span>`).join('')}</span></td>` : ''}
      ${canEdit ? `<td class="no-row"><span class="lines">${rs.map(([r]) => `<span><button class="qb" data-adj="-1" data-id="${esc(i.id)}" data-room="${esc(r)}" aria-label="Remove one from ${esc(roomName(db, r))}">−</button><button class="qb" data-adj="1" data-id="${esc(i.id)}" data-room="${esc(r)}" aria-label="Add one to ${esc(roomName(db, r))}">+</button></span>`).join('')}</span></td>` : ''}
      <td class="c-num c-tot">${esc(totalStock(i))}</td>
      <td class="c-num">${i.min !== '' && i.min !== null && i.min !== undefined ? esc(i.min) : '<span class="muted">—</span>'}</td>
      <td><span class="pill ${sc}">${sl}</span></td>
      ${anySafety ? `<td>${safetyCell(i)}</td>` : ''}
      ${anySupplier ? `<td>${esc(i.supplier || '')}${i.ref ? ` <span class="muted">${esc(i.ref)}</span>` : ''}</td>` : ''}
    </tr>`; };

  const nFilt = (st.room ? 1 : 0) + ['low', 'order', 'week'].filter(k => st[k]).length;
  el.innerHTML = `<div class="page wide">
    <header class="page-head"><div><h1 class="h1">Inventory</h1><p class="lede">${db.inventory.length.toLocaleString('en-GB')} records in ${LISTS.length} lists. Bookings are checked against these numbers.${canEdit ? '' : ' <strong>View only</strong> — tell the technicians if something is wrong or missing.'}</p></div>
      <div class="row gap wrap">${canEdit ? '<button class="btn pri" id="add">+ Add item</button>' : ''}<button class="btn" id="exp">Export CSV</button><button class="btn" id="safetyRep" title="Every chemical with its hazcard and SDS — for a health and safety check">Safety report</button>${canEdit ? '<button class="btn" id="log">Change log</button>' : ''}</div></header>
    <div class="stats">
      <button class="stat${st.low ? ' on' : ''}" data-flag="low" title="Across all lists"><span>below minimum</span><strong class="amber">${db.inventory.filter(below).length}</strong></button>
      <button class="stat${st.order ? ' on' : ''}" data-flag="order" title="${orderBy('Equipment')} equipment · ${orderBy('Consumables')} consumables"><span>order required</span><strong class="red">${db.inventory.filter(isOrder).length}</strong></button>
      <button class="stat${st.safety ? ' on' : ''}" data-flag="safety" title="${db.inventory.filter(i => safetyGap(i) === 'none').length} with neither hazcard nor SDS${db.inventory.some(sdsToCheck) ? ` · ${db.inventory.filter(sdsToCheck).length} SDS to check` : ''}"><span>missing safety info</span><strong class="red">${db.inventory.filter(i => safetyGap(i)).length}</strong></button>
      <button class="stat${st.check ? ' on' : ''}" data-flag="check" title="Shelf-life says “Check”"><span>chemicals to check</span><strong>${db.inventory.filter(toCheck).length}</strong></button>
      <a class="stat" href="#/week" title="${firstClash ? esc(firstClash.c[0].item.name) + ' · ' + esc(nice(firstClash.r.date)) + ' ' + esc(firstClash.r.start) : 'No clashes'}"><span>clashes this week</span><strong class="${weekClashes.length ? 'red' : ''}">${weekClashes.length}</strong></a>
    </div>
    <div class="tabs" role="tablist">${LISTS.map(l => `<button role="tab" aria-selected="${!st.q && st.list === l}" data-list="${esc(l)}">${esc(l)} <span class="muted">${db.inventory.filter(i => i.list === l).length}</span></button>`).join('')}</div>
    <div class="inv">
      <section class="card inv-list">
        <div class="inv-tools">
          <input id="q" type="search" placeholder="Search name, size, supplier, ref…" value="${esc(st.q)}" aria-label="Search the inventory">
          <span class="count">${st.safety ? 'Missing hazcard / SDS · ' : st.q ? '' : esc(st.list) + ' · '}<strong>${items.length}</strong> item${items.length === 1 ? '' : 's'} in ${roomsUsed.size} room${roomsUsed.size === 1 ? '' : 's'}${st.room ? ' · ' + esc(roomName(db, st.room)) + ` <button class="linkbtn" data-room="">clear</button>` : ''}</span>
          <span class="grow"></span>
          <button class="btn small${st.filters ? ' on' : ''}" id="filt" aria-expanded="${!!st.filters}" aria-controls="invf">Filters${nFilt ? ` <span class="pill ok">${nFilt}</span>` : ''} ${st.filters ? '▴' : '▾'}</button>
          <label class="switch"><input type="checkbox" id="where" ${st.where ? 'checked' : ''}><span>Cabinet</span></label>
          <div class="seg" role="group" aria-label="View"><button data-view="list" aria-pressed="${st.view === 'list'}">Table</button><button data-view="pics" aria-pressed="${st.view === 'pics'}">Pictures</button></div>
        </div>
        ${st.filters ? `<div class="inv-filter" id="invf" aria-label="Filters">
          <div class="fgroup"><span class="kicker">Room</span>
            <div class="roomlist"><button data-room="" aria-pressed="${!st.room}"><span>All rooms</span><span>${scope.length}</span></button>
            ${(gs => gs.map(([bl, rs]) => (gs.length > 1 ? `<span class="kicker bldk">${esc(bl)} building</span>` : '') + rs.map(r => [r, roomCount(r.room)]).filter(([, n]) => n).sort((a, b) => b[1] - a[1]).map(([r, n]) => `<button data-room="${esc(r.room)}" aria-pressed="${st.room === r.room}"><span>${esc(r.name)}</span><span>${n}</span></button>`).join('')).join(''))(byBuilding(rooms))}</div></div>
          <div class="fgroup"><span class="kicker">Show only</span>
            <div class="row gap wrap">
              <label class="check"><input type="checkbox" data-only="low" ${st.low ? 'checked' : ''}> Below minimum</label>
              <label class="check"><input type="checkbox" data-only="order" ${st.order ? 'checked' : ''}> Order required</label>
              <label class="check"><input type="checkbox" data-only="week" ${st.week ? 'checked' : ''}> Booked this week</label>
            </div></div>
        </div>` : ''}
        ${st.view === 'pics' ? `<div class="grid-pics">${shown.map(i => `<button class="pic" data-item="${esc(i.id)}"><span class="pimg${i.icon || i.photo ? '' : ' none'}">${i.icon || i.photo ? iconImg(i, 56) : 'No picture yet'}</span><strong>${esc(i.name)}${i.size ? ' · ' + esc(i.size) : ''}</strong><span class="muted xs">${esc(totalStock(i))} · ${Object.keys(i.rooms).filter(r => Number(i.rooms[r]) > 0).map(r => esc(roomName(db, r))).join(', ')}</span></button>`).join('')}</div>`
        : `<div class="sheet-wrap"><table class="grid"><thead><tr><th class="c-n">#</th>${th('name', 'Item', 'c-item')}${anySize ? th('size', 'Size') : ''}${mixed ? th('list', 'List') : ''}${th('category', 'Category')}${st.room ? th('here', 'Qty · Room') : '<th>Qty · Room</th>'}${st.where ? '<th>Cabinet</th>' : ''}${canEdit ? '<th>Adjust</th>' : ''}${th('total', 'Total', 'c-num')}${th('min', 'Min', 'c-num')}${th('status', 'Status')}${anySafety ? '<th>Safety</th>' : ''}${anySupplier ? th('supplier', 'Supplier · Ref') : ''}</tr></thead>
          <tbody>${shown.map((i, n) => row(i, n + 1)).join('') || `<tr><td colspan="12" class="empty">Nothing matches.</td></tr>`}</tbody></table></div>`}
        <div class="inv-foot"><span>Showing ${shown.length} of ${items.length}</span>${items.length > st.limit ? '<button class="btn small" id="more">Show more</button>' : ''}</div>
      </section>
      <aside class="card inv-edit pane-r${sel ? ' open' : ''}" id="edit" aria-label="Item details">${sel ? (canEdit ? editPanel(sel) : viewPanel(sel)) : ''}</aside>
    </div>
  </div>`;

  const rr = () => render(el, _rest, params);
  $('#q').oninput = e => { st.q = e.target.value; st.limit = 150; const p = e.target.selectionStart; render(el, _rest, params).then(() => { const i = $('#q'); i.focus(); i.setSelectionRange(p, p); }); };
  $('#filt').onclick = () => { st.filters = !st.filters; rr(); };
  $('#where').onchange = e => { st.where = e.target.checked; rr(); };
  el.querySelectorAll('[data-room]').forEach(b => b.onclick = () => { st.room = b.dataset.room; rr(); });
  el.querySelectorAll('[data-only]').forEach(b => b.onchange = () => { st[b.dataset.only] = b.checked; rr(); });
  el.querySelectorAll('[data-list]').forEach(b => b.onclick = () => { st.list = b.dataset.list; st.q = ''; st.room = ''; st.limit = 150; rr(); });
  el.querySelectorAll('[data-view]').forEach(b => b.onclick = () => { st.view = b.dataset.view; rr(); });
  el.querySelectorAll('[data-flag]').forEach(b => b.onclick = () => { const f = b.dataset.flag; st[f] = !st[f]; rr(); });
  const more = $('#more'); if (more) more.onclick = () => { st.limit += 300; rr(); };
  el.querySelectorAll('[data-sort]').forEach(b => b.onclick = () => { const k = b.dataset.sort; if (st.sort === k) st.dir = -st.dir; else { st.sort = k; st.dir = ['total', 'here', 'min'].includes(k) ? -1 : 1; } rr(); });
  const pick = (id, r) => { const i = db.inventory.find(x => x.id === id); if (!i) return; st.sel = i.id;
    st.selRoom = r || (st.room && i.rooms[st.room] !== undefined ? st.room : Object.keys(i.rooms)[0] || ''); setPane('r', true); rr(); };
  el.querySelectorAll('[data-row]').forEach(tr => tr.onclick = e => { if (e.target.closest('button, a, input')) return; pick(tr.dataset.row); });
  $('#safetyRep').onclick = () => download('safety-report-' + iso(new Date()) + '.csv', toCSV(db.inventory.filter(i => i.list === 'Chemicals').sort((a, b) => a.name.localeCompare(b.name)).map(i => ({
    chemical: i.name, size: i.size || '', hazcards: (i.hazcards || []).join(' '), sds: i.sds ? 'yes' : 'no', status: SAFETY_GAP[safetyGap(i)] || 'Hazcard and SDS',
    'SDS to check': sdsToCheck(i) ? i.sdsNote.replace(/^Close match — check it is the right one: /, '') : '', 'SDS link': i.sds || '', rooms: Object.keys(i.rooms || {}).join(' ') }))), 'text/csv');
  wireSafety(el);
  $('#exp').onclick = () => download('inventory-' + (st.q ? 'search' : st.list) + '.csv', toCSV(items.map(i => ({ ...i, total: totalStock(i) }))), 'text/csv');
  el.querySelectorAll('[data-adj]').forEach(b => b.onclick = async e => { e.stopPropagation();
    const v = await promptBox((b.dataset.adj > 0 ? 'Add to ' : 'Remove from ') + roomName(db, b.dataset.room), [{ name: 'n', label: 'How many', type: 'number', value: 1 }, { name: 'reason', label: 'Reason', options: REASONS, value: b.dataset.adj > 0 ? 'New stock arrived' : 'Broken' }]);
    if (!v) return; try { await call('adjustStock', { itemId: b.dataset.id, room: b.dataset.room, change: Number(b.dataset.adj) * Math.abs(Number(v.n) || 1), reason: v.reason }); toast('Saved'); await reload(); } catch (e) { toast(e.message, 'bad'); }
  });
  el.querySelectorAll('[data-item]').forEach(b => b.onclick = () => pick(b.dataset.item, b.dataset.r));
  const add = $('#add'); if (add) add.onclick = () => itemModal({ list: st.list, rooms: {}, storage: {}, hazcards: [] }, true);
  const log = $('#log'); if (log) log.onclick = () => modal(`<div class="row between"><h2 class="h2">Recent changes</h2><button class="icon-btn" data-close aria-label="Close">×</button></div>
    <div class="scroll" style="max-height:60vh"><table class="tbl"><thead><tr><th>When</th><th>Who</th><th>Item</th><th>Room</th><th>Change</th><th>Reason</th></tr></thead><tbody>${db.log.slice().reverse().map(l => `<tr><td class="small">${esc(new Date(l.at).toLocaleString('en-GB'))}</td><td>${esc(l.by)}</td><td>${esc(l.item)}</td><td>${esc(roomName(db, l.room))}</td><td>${l.change > 0 ? '+' : ''}${esc(l.change)}</td><td>${esc(l.reason)}</td></tr>`).join('') || '<tr><td colspan="6" class="muted">No changes yet.</td></tr>'}</tbody></table></div>`, { wide: true });
  if (sel && canEdit) wireEdit(el, sel);
  const cl = $('#closeEdit'); if (cl) cl.onclick = () => { st.sel = null; rr(); };
}

function history(i) {
  const h = db.log.filter(l => l.itemId === i.id).slice().reverse().slice(0, 6);
  return `<div class="kicker">History</div>${h.length ? `<ul class="histlist">${h.map(l => `<li>${l.change > 0 ? '+' : '−'}${Math.abs(l.change)} ${esc(String(l.reason || '').toLowerCase())} · ${esc(roomName(db, l.room))} · [${esc(l.by)}] · ${esc(new Date(l.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }))}</li>`).join('')}</ul>` : '<p class="muted xs">No changes recorded yet.</p>'}`;
}

/* ---------- rooms and buildings ---------- */
const stockRooms = () => db.labs.filter(l => l.type !== 'classroom');
const buildingsOf = () => [...new Set(db.labs.map(l => l.building || 'Current'))];
/** Rooms grouped by building, current building first: [[building, rooms], …]. */
const byBuilding = rooms => { const out = []; rooms.forEach(r => { const b = r.building || 'Current'; let g = out.find(x => x[0] === b); if (!g) out.push(g = [b, []]); g[1].push(r); }); return out; };
const ROOM_TYPES = [['lab', 'Lab — teachers can book practicals here'], ['store', 'Prep room or store']];
const roomFields = () => `<div class="grid2 newroom">
  <label class="fld">Room code<input name="nr_room" placeholder="e.g. N2.05" autocomplete="off"></label>
  <label class="fld">Name<input name="nr_name" placeholder="e.g. Chem lab 2" autocomplete="off"></label>
  <label class="fld">Building<input name="nr_building" list="bldlist" placeholder="e.g. New building" value="${esc(buildingsOf().slice(-1)[0] || '')}" autocomplete="off"><datalist id="bldlist">${buildingsOf().map(b => `<option value="${esc(b)}">`).join('')}</datalist></label>
  <label class="fld">Type<select name="nr_type">${ROOM_TYPES.map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join('')}</select></label></div>`;
const ROOM_ERR = { room_exists: 'There is already a room with that code.', room_code_needed: 'Give the room a code, e.g. N2.05.', forbidden: 'Only technicians and the HOD can add rooms.' };
/** Read the new-room fields inside `root`, add the room, and return it (or null). */
async function addRoomFrom(root) {
  const v = k => (root.querySelector(`[name="nr_${k}"]`) || {}).value || '';
  try { const row = await call('addRoom', { room: { room: v('room').trim(), name: v('name').trim(), building: v('building').trim(), type: v('type') } });
    if (!db.labs.some(l => l.room === row.room)) db.labs.push(row); toast(`Added ${row.name}`); return row; }
  catch (e) { toast(ROOM_ERR[e.message] || e.message, 'bad'); return null; }
}

/* ---------- hazcards suggested from the hazcard list (and from the same chemical already in the inventory) ---------- */
const norm = x => String(x || '').toLowerCase().replace(/\([^)]*\)/g, ' ').replace(/\b\d+([.,]\d+)?\s*(m|mol|%|g|kg|ml|l|mm)\b/g, ' ').replace(/\b(solid|solution|powder|anhydrous|crystals?|pellets?|granules?|hydrated|aqueous|dilute|concentrated|conc|lab grade|pure)\b/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();
export function suggestHazcards(name, altNames = '', selfId = '') {
  const names = [name].concat(String(altNames).split(/\s*;\s*/)).map(norm).filter(x => x.length >= 3);
  if (!names.length) return [];
  const out = new Map();
  db.inventory.forEach(it => { if (it.id === selfId || !(it.hazcards || []).length) return;
    if (names.includes(norm(it.name)) || String(it.altNames || '').split(/\s*;\s*/).map(norm).some(a => a && names.includes(a)))
      it.hazcards.forEach(c => out.set(c, { code: c, why: 'same as ' + it.name + (it.size ? ' ' + it.size : '') })); });
  (db.hazcards || []).concat((db.riskcards || []).filter(c => !(db.hazcards || []).some(h => h.code === c.code))).forEach(h => {
    const t = norm(h.title); if (!t || out.has(h.code)) return;
    const parts = t.split(/\s+(?:and|or)\s+|,/).map(x => x.trim()).filter(x => x.length >= 3);
    if (names.some(n => parts.some(pt => n === pt || (pt.length >= 5 && (n.startsWith(pt + ' ') || n.endsWith(' ' + pt)))))) out.set(h.code, { code: h.code, why: h.title }); });
  return [...out.values()].slice(0, 6);
}
const hzTitle = c => ((db.hazcards || []).find(h => h.code === c) || (db.riskcards || []).find(h => h.code === c) || {}).title || '';

/** Hazcards and SDS for a chemical (or any item that has a hazcard). */
function safetyBlock(i, staff) {
  if (i.list !== 'Chemicals' && !(i.hazcards || []).length && !i.sds) return '';
  return `<div class="safety-block"><div class="kicker">Safety</div>${safetyLinks(i, staff)}</div>`;
}
function wireSafety(root) {
  root.querySelectorAll('[data-hz]').forEach(b => b.onclick = () => { const cards = hazcardsFor(db, [{ itemId: st.sel }]); const k = cards.findIndex(c => c.code === b.dataset.hz);
    hazcardModal(cards.slice(k).concat(cards.slice(0, k)), 'Hazcard', 'Close'); });
  root.querySelectorAll('[data-sds-ok]').forEach(b => b.onclick = async () => { const it = db.inventory.find(x => x.id === b.dataset.sdsOk);
    try { await call('upsert', { table: 'Inventory', row: { ...it, sdsNote: '' } }); toast('SDS confirmed'); await reload(); } catch (e) { toast(e.message, 'bad'); } });
}

function viewPanel(i) {
  return `<div class="row between"><div class="kicker" style="margin:0">Item</div><button class="icon-btn" id="closeEdit" aria-label="Close">×</button></div>
    <h2 class="h2" style="margin:2px 0 8px">${esc(i.name)}${i.size ? ' ' + esc(i.size) : ''}</h2>
    <div class="row gap" style="align-items:flex-start">${iconImg(i, 56)}<dl class="dl" style="margin:0"><dt>List</dt><dd>${esc(i.list)} · ${esc(i.category || '')}</dd><dt>Total</dt><dd>${esc(totalStock(i))}</dd>
    <dt>Where</dt><dd>${Object.entries(i.rooms).map(([r, q]) => `${esc(roomName(db, r))} (${esc(q)})${i.storage[r] ? ' › ' + esc(i.storage[r]) : ''}`).join('<br>')}</dd></dl></div>
    ${safetyBlock(i, false)}`;
}

function editPanel(i) {
  const r = st.selRoom; const rooms = db.labs.filter(l => l.type !== 'classroom');
  const building = (db.labs.find(l => l.room === r) || {}).building || '';
  const buildings = [...new Set(db.labs.map(l => l.building).filter(Boolean))];
  return `<form id="ef" class="stack" style="gap:8px">
    <div class="row between"><div class="kicker" style="margin:0">Edit item</div><button type="button" class="icon-btn" id="closeEdit" aria-label="Close">×</button></div>
    <h2 class="h2">${esc(i.name)}${i.size ? ' ' + esc(i.size) : ''}${r ? ' · ' + esc(roomName(db, r)) : ''}</h2>
    <div class="row gap"><button class="btn pri grow">Save</button><button type="button" class="btn" id="moreItem">All details…</button><button type="button" class="btn danger-outline" id="delItem">Remove</button></div>
    <div class="grid2" style="grid-template-columns:1fr 1fr">
      <label class="fld">Quantity<input name="qty" type="number" min="0" value="${esc(r ? (i.rooms[r] ?? 0) : '')}" ${r ? '' : 'disabled'}></label>
      <label class="fld">Minimum<input name="min" type="number" min="0" value="${esc(i.min ?? '')}" placeholder="all rooms"></label>
      <label class="fld">Room<select name="room">${byBuilding(rooms).map(([bl, rs]) => `<optgroup label="${esc(bl)} building">${rs.map(x => `<option value="${esc(x.room)}"${x.room === r ? ' selected' : ''}>${esc(x.name)}${i.rooms[x.room] !== undefined ? '' : ' (new)'}</option>`).join('')}</optgroup>`).join('')}<option value="__new">+ Add a new room or lab…</option></select></label>
      <label class="fld">Cabinet<input name="pos" value="${esc(r ? i.storage[r] || '' : '')}"></label>
      <label class="fld">Building<select disabled>${buildings.map(b => `<option${b === building ? ' selected' : ''}>${esc(b)} building</option>`).join('')}</select></label>
      <label class="fld">List<select name="list">${LISTS.map(l => `<option${l === i.list ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
      <label class="fld">Supplier<input name="supplier" value="${esc(i.supplier || '')}" placeholder="—"></label>
      <label class="fld">Reference<input name="ref" value="${esc(i.ref || '')}" placeholder="—"></label>
    </div>
    <label class="check"><input type="checkbox" name="orderRequired" ${isOrder(i) ? 'checked' : ''}> Order required</label>
    ${safetyBlock(i, true)}
    <label class="fld">Reason for change<select name="reason">${REASONS.map(x => `<option${x === 'Stocktake correction' ? ' selected' : ''}>${esc(x)}</option>`).join('')}</select></label>
    <hr style="margin:4px 0">${history(i)}
  </form>`;
}

function wireEdit(el, i) {
  const f = $('#ef', el);
  f.room.onchange = async () => {
    if (f.room.value !== '__new') { st.selRoom = f.room.value; render(el); return; }
    f.room.value = st.selRoom || '';
    const d = modal(`<h2 class="h2">Add a new room or lab</h2><form id="nrf" class="stack">${roomFields()}<p class="muted small">It shows up in every room list straight away. A lab can be booked by teachers at once.</p>
      <div class="row end gap"><button type="button" class="btn" data-close>Cancel</button><button class="btn pri">Add room</button></div></form>`);
    d.querySelector('#nrf').onsubmit = async e => { e.preventDefault(); const row = await addRoomFrom(d); if (!row) return; closeModal(); st.selRoom = row.room; await reload(); };
  };
  f.onsubmit = async e => {
    e.preventDefault(); const v = Object.fromEntries(new FormData(f)); const r = st.selRoom;
    try {
      const row = { ...i, rooms: { ...i.rooms }, storage: { ...i.storage }, min: v.min === '' ? '' : Number(v.min), list: v.list, supplier: v.supplier, ref: v.ref, orderRequired: !!v.orderRequired };
      if (r) { row.storage[r] = v.pos || ''; if (row.rooms[r] === undefined) row.rooms[r] = 0; }
      await call('upsert', { table: 'Inventory', row });
      const old = Number(i.rooms[r]) || 0, now = Number(v.qty);
      if (r && v.qty !== undefined && v.qty !== '' && now !== old) await call('adjustStock', { itemId: i.id, room: r, change: now - old, reason: v.reason });
      toast('Saved'); await reload();
    } catch (err) { toast(err.message, 'bad'); }
  };
  $('#delItem', el).onclick = async () => { if (await confirmBox('Remove “' + i.name + '” from the inventory?', 'Remove')) { await call('remove', { table: 'Inventory', key: i.id }); st.sel = null; toast('Removed'); reload(); } };
  $('#moreItem', el).onclick = () => itemModal(i, false);
}

function itemModal(i, isNew) {
  const rooms = stockRooms();
  const roomRow = r => `<tr><td>${esc(r.name)}</td><td><input class="num" type="number" min="0" name="q_${esc(r.room)}" value="${esc(i.rooms[r.room] ?? '')}" aria-label="Quantity in ${esc(r.name)}"></td><td><input name="p_${esc(r.room)}" value="${esc(i.storage[r.room] || '')}" aria-label="Position in ${esc(r.name)}"></td></tr>`;
  const groups = byBuilding(rooms);
  const groupsHtml = groups.map(([bl, rs]) => `${groups.length > 1 ? `<tr class="bld"><th colspan="3">${esc(bl)} building</th></tr>` : ''}${rs.map(roomRow).join('')}`).join('');
  const groupsList = [...new Set(db.inventory.map(x => x.storageGroup).filter(Boolean))].sort();
  const d = modal(`<form id="itf" class="stack"><div class="row between"><h2 class="h2">${isNew ? 'Add item' : 'Edit item'}</h2><div class="row gap"><button type="button" class="btn" data-close>Cancel</button><button class="btn pri">Save</button></div></div>
    <div class="grid2">
      <label class="fld">Name<input name="name" value="${esc(i.name || '')}" required></label><label class="fld">Size<input name="size" value="${esc(i.size || '')}"></label>
      <label class="fld">List<select name="list">${LISTS.map(l => `<option${l === i.list ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label><label class="fld">Category<input name="category" value="${esc(i.category || '')}"></label>
      <label class="fld">Minimum (all rooms)<input name="min" type="number" value="${esc(i.min ?? '')}"></label>
      <label class="fld">Supplier<input name="supplier" value="${esc(i.supplier || '')}"></label><label class="fld">Reference<input name="ref" value="${esc(i.ref || '')}"></label>
      <label class="fld">Photo link (https://…)<input name="photo" value="${esc(i.photo || '')}"></label>
      <label class="fld">Other names (separate with ;)<input name="altNames" value="${esc(i.altNames || '')}" placeholder="e.g. diastase; amylase"></label></div>
      <label class="check"><input type="checkbox" name="orderRequired" ${isOrder(i) ? 'checked' : ''}> Order required</label>
      <fieldset class="safety-set" id="safety"><legend class="h3">Safety</legend>
        <div class="grid2">
          <label class="fld">Hazcards (e.g. 91A, 47A)<input name="hazcards" value="${esc((i.hazcards || []).join(', '))}" autocomplete="off"></label>
          <label class="fld">Find a hazcard by name<input id="hzfind" list="hzlist" placeholder="Type e.g. sodium hydroxide" autocomplete="off"><datalist id="hzlist">${(db.hazcards || []).map(h => `<option value="${esc(h.code + ' · ' + h.title)}">`).join('')}</datalist></label>
        </div>
        <div id="hzsug" class="chips" aria-live="polite"></div>
        <div class="grid2">
          <label class="fld">Storage group<input name="storageGroup" list="sglist" value="${esc(i.storageGroup || '')}" placeholder="e.g. Acids, Flammables"><datalist id="sglist">${groupsList.map(g => `<option value="${esc(g)}">`).join('')}</datalist></label>
          <label class="fld">Shelf-life / expiry<input name="shelfLife" value="${esc(i.shelfLife || '')}" placeholder="e.g. 2027-06 or 2 years"></label>
          <label class="fld">Safety data sheet (SDS) link<input name="sds" value="${esc(i.sds || '')}" placeholder="paste a link, or upload the PDF"></label>
          <label class="fld">…or upload the SDS (PDF)<input type="file" id="sdsfile" accept="application/pdf,.pdf"></label>
        </div>
        <div id="safewarn"></div>
      </fieldset>
      <h3 class="h3">Where it is</h3><table class="tbl"><thead><tr><th>Room</th><th>Quantity</th><th>Cabinet / position</th></tr></thead><tbody id="roomrows">
      ${groupsHtml}</tbody></table>
      <details class="addroom"><summary>+ Add a new room or lab (e.g. in the new building)</summary>${roomFields()}<div class="row end"><button type="button" class="btn" id="addroom">Add room</button></div></details></form>`, { wide: true });
  const fm = d.querySelector('#itf'), F = n => fm.elements.namedItem(n);
  // hazcards: suggestions from the name, and a search by name
  const codes = () => F('hazcards').value.split(',').map(x => x.trim().toUpperCase()).filter(Boolean);
  const addCode = c => { const now = codes(); if (!now.includes(c)) F('hazcards').value = now.concat([c]).join(', '); sug(); safeWarn(); };
  const sug = () => { const isChem = F('list').value === 'Chemicals'; fm.querySelector('#safety').hidden = !isChem && !codes().length && !F('sds').value;
    const list = isChem ? suggestHazcards(F('name').value, F('altNames').value, i.id).filter(x => !codes().includes(x.code)) : [];
    d.querySelector('#hzsug').innerHTML = list.length ? `<span class="kicker">Suggested</span>${list.map(x => `<button type="button" class="chip hz" data-addhz="${esc(x.code)}" title="${esc(x.why)}">+ ${esc(x.code)} · ${esc(hzTitle(x.code) || x.why)}</button>`).join('')}` : '';
    d.querySelectorAll('[data-addhz]').forEach(b => b.onclick = () => addCode(b.dataset.addhz)); };
  // a new chemical with no hazcard yet: fill in the ones that are certain (the same chemical already in the inventory)
  const autoFill = () => { if (F('list').value !== 'Chemicals' || codes().length) return; const s = suggestHazcards(F('name').value, F('altNames').value, i.id).filter(x => /^same as /.test(x.why));
    if (s.length) { F('hazcards').value = [...new Set(s.map(x => x.code))].join(', '); toast('Hazcards filled in from the same chemical in the inventory'); } };
  F('name').addEventListener('input', sug); F('altNames').addEventListener('input', sug); F('list').addEventListener('change', () => { sug(); safeWarn(); });
  F('name').addEventListener('change', () => { autoFill(); sug(); safeWarn(); }); F('hazcards').addEventListener('input', () => { sug(); safeWarn(); });
  d.querySelector('#hzfind').addEventListener('change', e => { const c = String(e.target.value).split(' · ')[0].trim().toUpperCase(); if (c && (db.hazcards || []).some(h => h.code === c)) { addCode(c); e.target.value = ''; } });
  // SDS: paste a link, or upload the PDF to the school's SDS folder in Drive
  d.querySelector('#sdsfile').onchange = async e => { const file = e.target.files[0]; if (!file) return;
    if (file.size > 10 * 1024 * 1024) { toast('That file is over 10 MB — paste a link instead.', 'bad'); e.target.value = ''; return; }
    const data = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = rej; r.readAsDataURL(file); });
    const name = (F('name').value.trim() || file.name.replace(/\.pdf$/i, '')) + (F('size').value.trim() ? ' ' + F('size').value.trim() : '') + ' - SDS.pdf';
    try { const out = await call('uploadSds', { name, data }); F('sds').value = out.url; toast('SDS uploaded'); safeWarn(); }
    catch (err) { e.target.value = ''; toast({ upload_needs_google: 'Uploading needs the site connected to Google. Paste a link for now.', no_sds_folder: 'There is no SDS folder yet — ask the HOD to set SDS_FOLDER_ID. Paste a link for now.', file_too_big: 'That file is too big — paste a link instead.' }[err.message] || err.message, 'bad'); } };
  // a chemical can be saved without a hazcard or SDS, but only after a warning
  let warned = false;
  const missingSafety = () => F('list').value === 'Chemicals' && !codes().length && !F('sds').value.trim();
  const safeWarn = () => { const m = missingSafety(); if (!m) warned = false;
    d.querySelector('#safewarn').innerHTML = m && warned ? '<div class="note warn"><strong>No hazcard and no SDS.</strong> You can still save it — it will show under “missing safety info” until one is added. Press <strong>Save anyway</strong> to save.</div>' : '';
    d.querySelectorAll('#itf button.pri').forEach(b => b.textContent = m && warned ? 'Save anyway' : 'Save'); };
  sug();
  // a new room, added without leaving the form
  d.querySelector('#addroom').onclick = async () => { const row = await addRoomFrom(d); if (!row) return;
    rooms.push(row); d.querySelector('#roomrows').insertAdjacentHTML('beforeend', `<tr class="bld"><th colspan="3">${esc(row.building)} building</th></tr>` + roomRow(row));
    d.querySelectorAll('.newroom input[name="nr_room"], .newroom input[name="nr_name"]').forEach(x => x.value = ''); d.querySelector('.addroom').open = false;
    d.querySelector(`[name="q_${CSS.escape(row.room)}"]`).focus(); };
  fm.onsubmit = async e => {
    e.preventDefault();
    if (missingSafety() && !warned) { warned = true; safeWarn(); d.querySelector('#safewarn').scrollIntoView({ block: 'nearest' }); return; }
    const f = Object.fromEntries(new FormData(e.target)); const r = {}, s = {};
    rooms.forEach(x => { const q = f['q_' + x.room]; if (q !== '' && q !== undefined) { r[x.room] = Number(q); s[x.room] = f['p_' + x.room] || ''; } });
    const row = { ...i, name: f.name, size: f.size, list: f.list, category: f.category, min: f.min === '' ? '' : Number(f.min), supplier: f.supplier, ref: f.ref, photo: f.photo, shelfLife: f.shelfLife, storageGroup: (f.storageGroup || '').trim(), sds: f.sds.trim(), sdsNote: f.sds.trim() === (i.sds || '') ? (i.sdsNote || '') : '', altNames: f.altNames.trim(),
      orderRequired: !!f.orderRequired, hazcards: f.hazcards.split(',').map(x => x.trim().toUpperCase()).filter(Boolean), rooms: r, storage: s };
    try { const saved = await call('upsert', { table: 'Inventory', row }); closeModal(); toast('Saved'); if (saved && saved.id) { st.sel = saved.id; st.selRoom = Object.keys(r)[0] || null; } await reload(); } catch (err) { toast(err.message, 'bad'); }
  };
}
