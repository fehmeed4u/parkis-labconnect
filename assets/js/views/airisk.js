import { db } from '../store.js';
import { esc, min, gradeOf, isLabRoom, roomName } from '../logic.js';
import { modal, closeModal, toast } from '../ui.js';

/*
  Risk assessment with an outside AI (ChatGPT, Gemini, Claude, Copilot …). The app writes a prompt from the order —
  equipment, chemicals (with concentrations and hazcards), method, the rows it has already filled in — the teacher pastes
  it into their AI, pastes the answer back, and the rows come into the form. Nothing is sent anywhere by the app.
*/

const MAX_ROWS = 12;

/** The prompt for one order (the form state S). */
export function riskPrompt(S) {
  const g = Number(S.grade || gradeOf(S.class)) || '';
  const mins = S.start && S.end ? min(S.end) - min(S.start) : '';
  const inv = id => db.inventory.find(i => i.id === id);
  const isChem = k => inv(k.itemId)?.list === 'Chemicals' || !!k.conc;
  const hz = k => { const it = inv(k.itemId); return (it?.hazcards || []).map(c => { const h = (db.hazcards || []).find(x => x.code === c); return 'Hazcard ' + c + (h?.title ? ' (' + h.title + ')' : ''); }).join(', '); };
  const chems = (S.kit || []).filter(isChem), equip = (S.kit || []).filter(k => !isChem(k));
  const clean = s => String(s || '').replace(/ — not in our inventory$/, '').trim();
  const current = (S.risks || []).filter(r => r.hazard);
  return `You are an experienced school science technician and teacher writing the risk assessment for one school practical, following CLEAPSS guidance (UK school science safety).

THE PRACTICAL
- Title: ${clean(S.title) || '(not named)'}
- Students: Grade ${g}${g ? ` (about ${g + 5}–${g + 6} years old)` : ''}, class ${S.class || ''}, ${S.sets || '?'} groups of 2–4 students
- ${mins ? mins + ' minutes, ' : ''}${S.room ? (isLabRoom(db, S.room) ? 'in a science lab (' + roomName(db, S.room) + ')' : 'in a classroom, not a lab') : ''}

EQUIPMENT (whole class)
${equip.map(k => `- ${clean(k.name)}${k.qty ? ' × ' + k.qty : ''}`).join('\n') || '- (none listed)'}

CHEMICALS
${chems.map(k => `- ${clean(k.name)}${k.conc ? ', ' + k.conc : ''}${k.vol ? ', ' + k.vol + ' cm³ per group' : ''}${hz(k) ? ' — ' + hz(k) : ''}`).join('\n') || '- (none)'}

METHOD (what the students do)
${String(S.method || '').trim() || '(no method given — infer the usual method for this practical)'}
${S.prepNotes ? `\nHOW THE SOLUTIONS ARE MADE UP (by the technicians)\n${S.prepNotes.trim()}\n` : ''}${S.notes ? `\nNOTES FROM THE TEACHER\n${S.notes.trim()}\n` : ''}
ROWS ALREADY FILLED IN AUTOMATICALLY (from our CLEAPSS Hazcards and keywords — check them)
${current.map((r, i) => `${i + 1}. [${r.source || 'row'}] Hazard: ${r.hazard} | Control: ${r.control} | If it happens: ${r.action}`).join('\n') || '(none)'}

WHAT I NEED
Write the final risk assessment for THIS practical as it is done by THESE students — the essential rows only.
- Include every SIGNIFICANT hazard: each hazardous chemical at the concentration actually used, and each hazardous activity (heating, hot liquids, glassware under stress, sharp tools, electricity, biological material, moving masses, lasers, etc.) that really happens in the method.
- Leave out trivial or generic hazards that are not specific to this practical (no "slips and trips", no "general lab rules"), and do not list a chemical as hazardous when CLEAPSS says it is low hazard at this concentration.
- Merge related points into one row; do not repeat the same control in several rows.
- Usually 3 to 8 rows. Never more than ${MAX_ROWS}.
- Keep what is right in the rows above, correct what is wrong, drop what does not apply, and add what is missing.
- Be concrete: real concentrations, quantities and equipment (e.g. "use a water bath, not a Bunsen, to warm the ethanol"). Short sentences that a teacher can read out.
- "control" = how to reduce the risk; "action" = what to do if it happens (first aid / spill / breakage).
- "source" = a short label, e.g. "Hydrochloric acid 1 M", "Heating", "Glassware".

REPLY WITH ONLY THIS JSON, in one code block, nothing before or after it:
\`\`\`json
{
  "risks": [
    { "source": "…", "hazard": "…", "control": "…", "action": "…" }
  ]
}
\`\`\``;
}

/** Read the AI's answer: the JSON, or a bare list of rows. Throws a message the teacher can act on. */
export function parseRisks(text) {
  let t = String(text || '').trim();
  if (!t) throw new Error('Paste the AI’s answer first.');
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/i); if (fence) t = fence[1];
  const a = t.search(/[[{]/), b = Math.max(t.lastIndexOf('}'), t.lastIndexOf(']'));
  if (a < 0 || b <= a) throw new Error('No JSON found. Paste the AI’s whole answer, including the part in { } brackets.');
  t = t.slice(a, b + 1).replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/,\s*([}\]])/g, '$1');
  let j; try { j = JSON.parse(t); } catch (e) { throw new Error('The answer isn’t valid JSON (' + e.message + '). Ask the AI to “reply again with only the JSON code block”.'); }
  const list = Array.isArray(j) ? j : Array.isArray(j.risks) ? j.risks : Array.isArray(j.riskAssessment) ? j.riskAssessment : [];
  const s = x => String(x ?? '').trim();
  const rows = list.map(x => ({ source: s(x.source || x.label || x.category), hazard: s(x.hazard || x.risk), control: s(x.control || x.controls || x.precaution || x.precautions),
    action: s(x.action || x.emergency || x.ifItHappens || x.firstAid) })).filter(r => r.hazard);
  if (!rows.length) throw new Error('That answer has no risk rows. Check you copied the AI’s whole answer.');
  return rows.slice(0, MAX_ROWS);
}

/** The pop-up. `apply(rows, mode)` puts the rows in the form; mode is 'replace' or 'add'. */
export function aiRiskDialog(S, apply) {
  const prompt = riskPrompt(S);
  const missing = [!S.title && 'the practical’s name', !(S.kit || []).length && 'the equipment and chemicals', !String(S.method || '').trim() && 'the method'].filter(Boolean);
  let rows = null;
  const d = modal(`<div class="row between"><div><div class="kicker">Risk assessment</div><h2 class="h2">Get help from AI</h2></div><button class="icon-btn" data-close aria-label="Close">×</button></div>
    <p class="muted small" style="margin:0">Use your own AI — ChatGPT, Gemini, Claude or Copilot. The prompt has your equipment, chemicals (with their hazcards), method and the rows already filled in, and asks for the essential risks only. Nothing is sent from this site.</p>
    ${missing.length ? `<div class="note warn">Add ${missing.join(', ')} first for a better answer — the AI can only assess what it is told.</div>` : ''}
    <div class="stack" style="gap:6px"><div class="row between wrap"><strong>1 · Copy this prompt into your AI</strong><button class="btn pri small" id="arCopy">Copy prompt</button></div>
      <textarea id="arPrompt" rows="7" readonly style="font-size:12px">${esc(prompt)}</textarea></div>
    <div class="stack" style="gap:6px"><strong>2 · Paste the AI’s answer here</strong>
      <textarea id="arAns" rows="5" placeholder="Paste the whole answer — the JSON code block is enough."></textarea>
      <div class="row gap"><button class="btn" id="arRead">Read the answer</button><span id="arErr" class="err small" role="alert"></span></div></div>
    <div id="arOut"></div>`, { wide: true });
  d.querySelector('#arCopy').onclick = async () => { try { await navigator.clipboard.writeText(prompt); toast('Prompt copied — paste it into your AI chat'); } catch (e) { d.querySelector('#arPrompt').select(); toast('Select the text and copy it by hand', 'bad'); } };
  d.querySelector('#arRead').onclick = () => {
    d.querySelector('#arErr').textContent = '';
    try { rows = parseRisks(d.querySelector('#arAns').value); } catch (e) { d.querySelector('#arErr').textContent = e.message; d.querySelector('#arOut').innerHTML = ''; return; }
    d.querySelector('#arOut').innerHTML = `<div class="stack" style="gap:8px"><strong>3 · ${rows.length} row${rows.length > 1 ? 's' : ''} from the AI — untick any you don’t want</strong>
      <div class="scroll"><table class="tbl boxed risk pick"><thead><tr><th></th><th>Hazard</th><th>How to reduce the risk</th><th>If it happens</th></tr></thead><tbody>
      ${rows.map((r, i) => `<tr><td style="width:1%"><input type="checkbox" data-ar="${i}" checked aria-label="Use this row"></td><td>${r.source ? `<div class="kicker" style="margin:0 0 4px">${esc(r.source)}</div>` : ''}${esc(r.hazard)}</td><td>${esc(r.control)}</td><td>${esc(r.action)}</td></tr>`).join('')}</tbody></table></div>
      <fieldset class="seg-radio"><legend class="small strong" style="margin-bottom:4px">Put them in the form</legend>
        <label class="check"><input type="radio" name="armode" value="replace" checked> Replace the rows in the form (your own added rows stay)</label>
        <label class="check"><input type="radio" name="armode" value="add"> Add them to the rows already there</label></fieldset>
      <div class="row end gap"><button class="btn" data-close>Cancel</button><button class="btn pri" id="arUse">Use these rows</button></div></div>`;
    d.querySelector('#arUse').onclick = () => {
      const keep = rows.filter((_, i) => d.querySelector(`[data-ar="${i}"]`).checked);
      if (!keep.length) { toast('Tick at least one row', 'bad'); return; }
      const mode = d.querySelector('input[name=armode]:checked').value;
      closeModal(); apply(keep, mode);
    };
  };
}
