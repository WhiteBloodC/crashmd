'use strict';
/* CrashMD UI. All log-derived text is rendered with textContent — never innerHTML —
   so a malicious log cannot inject markup. Log content is data, not instructions. */
const $ = (id) => document.getElementById(id);
const SAMPLE = [
  '---- Minecraft Crash Report ----',
  '// Synthetic sample log for demo purposes — not a real player log.',
  'Time: 2026-12-13 10:00:00',
  'Description: Mod loading error has occurred',
  '',
  "java.lang.RuntimeException: Mod loading error has occurred",
  "Caused by: net.minecraftforge.fml.ModLoadingException: Mod 'byg' requires 'terrablender' 1.1.0.99 or above, but none is installed.",
  'Missing or unsupported mandatory dependencies:',
  "\tMod ID: 'terrablender', Requested by: 'byg', Expected range: '[1.1.0.99,)', Actual version: '[MISSING]'",
  '',
  '-- System Details --',
  '\tMinecraft Version: 1.20.1',
  '\tJava Version: 17.0.8, Microsoft',
  '\tMod List:',
  '\t\tbyg 2.0.0.13 | BYG |byg|2.0.0.13',
  '\t\tforge 47.2.0 | Forge |forge|47.2.0',
].join('\n');

const ROAST = {
  intro: 'Diagnosis, but make it hurt. You installed 200 mods and read zero error messages:',
  ordersPrefix: "Doctor's orders (non-negotiable): ",
  fixed: 'It lives. Against all odds and several mod authors.',
};
let current = null;      // current diagnosis object
let previous = null;     // diagnosis before this one, for second-log comparison
let voted = false;

function counts() {
  try { return JSON.parse(localStorage.getItem('crashmd-counts')) || { diagnosed: 0, fixed: 0 }; }
  catch { return { diagnosed: 0, fixed: 0 }; }
}
function saveCounts(c) { try { localStorage.setItem('crashmd-counts', JSON.stringify(c)); } catch {} renderCounter(); }
let serverTotals = null;
function renderCounter() {
  if (serverTotals) {
    $('counter').textContent = `Diagnosed ${serverTotals.diagnosed} log${serverTotals.diagnosed === 1 ? '' : 's'} · Fixed ${serverTotals.fixed}`;
    $('counter').title = 'Anonymous totals across all visitors. Sample logs are not counted.';
    return;
  }
  const c = counts();
  $('counter').textContent = `Diagnosed ${c.diagnosed} log${c.diagnosed === 1 ? '' : 's'} · Fixed ${c.fixed} (on this device)`;
}
async function loadServerStats() {
  try {
    const res = await fetch('/api/stats');
    if (!res.ok) return;
    serverTotals = await res.json();
    renderCounter();
  } catch { /* local counter stays */ }
}
/* Anonymous event only: type + category id + source label. Never the log. */
function postStat(event, category, source, comment) {
  try {
    fetch('/api/stats', {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-session-id': sessionId() },
      body: JSON.stringify({ event, category: category || 'unknown', source: source || 'web', comment: comment || '' }),
      keepalive: true,
    }).then(() => loadServerStats()).catch(() => {});
  } catch { /* stats must never break diagnosis */ }
}

function el(tag, text, cls) {
  const n = document.createElement(tag);
  if (text != null) n.textContent = text;
  if (cls) n.className = cls;
  return n;
}

function render(d) {
  current = d; voted = false;
  const roast = $('roast').checked;
  const box = $('result');
  box.replaceChildren();
  box.hidden = false;

  const head = el('div', null, 'rx-head');
  head.append(el('span', '℞', 'rx'), el('h2', d.title));
  box.append(head);

  const meta = d.meta || {};
  const patient = [
    meta.minecraft ? 'Minecraft ' + meta.minecraft : null,
    meta.loader ? meta.loader + (meta.loaderVersion ? ' ' + meta.loaderVersion : '') : null,
    meta.java ? 'Java ' + meta.java : null,
    meta.mods && meta.mods.length ? meta.mods.length + ' mods detected' : null,
  ].filter(Boolean).join(' · ') || 'Unknown pack (log had no version details)';

  const dl = el('dl');
  const row = (k, v) => {
    const dd = el('dd');
    if (v && v.nodeType) dd.append(v); else dd.textContent = v;
    dl.append(el('dt', k), dd);
  };
  row('Patient', patient);
  row('Symptoms', meta.description || meta.exception || 'Crash on load / in world / on connect (see evidence)');
  row('Diagnosis', (roast ? ROAST.intro + ' ' : '') + d.summary);
  const conf = el('span', null, 'conf');
  conf.append(el('span', d.confidence, 'badge'),
    document.createTextNode(d.source === 'ai-inference' ? 'AI inference' : 'known issue (rule match)'));
  row('Confidence', conf);
  if (d.missingInfo && d.missingInfo.length) row('Still missing', d.missingInfo.join('; '));
  box.append(dl);

  if (d.evidence && d.evidence.length) {
    box.append(el('h3', 'Evidence (from your log)'));
    const ul = el('ul', null, 'evidence');
    d.evidence.forEach((e) => ul.append(el('li', e)));
    box.append(ul);
  }

  if (d.comparison) {
    box.append(el('h3', 'Compared with your previous log'));
    box.append(el('p', d.comparison.summary));
    if (d.comparison.changes.length) {
      const cul = el('ul', null, 'evidence');
      d.comparison.changes.forEach((c) => cul.append(el('li', c)));
      box.append(cul);
    }
  }

  box.append(el('h3', 'Prescription'));
  const ol = el('ol');
  d.steps.forEach((s) => ol.append(el('li', s)));
  box.append(ol);
  box.append(el('p', (roast ? ROAST.ordersPrefix : "Doctor's orders: ") + d.orders, 'orders'));

  const actions = el('div', null, 'row');
  const fixedBtn = el('button', 'Fixed it', 'primary');
  const notBtn = el('button', 'Still crashing', 'ghost');
  const shareBtn = el('button', 'Copy share link', 'ghost');
  const note = el('span', '', 'hint');
  fixedBtn.onclick = () => vote(true, fixedBtn, notBtn, note);
  notBtn.onclick = () => vote(false, fixedBtn, notBtn, note);
  shareBtn.onclick = async () => {
    const url = shareUrl(d);
    try { await navigator.clipboard.writeText(url); note.textContent = 'Share link copied — paste it back in your help thread.'; }
    catch { note.textContent = url; }
    history.replaceState(null, '', url);
  };
  actions.append(fixedBtn, notBtn, shareBtn, note);
  box.append(actions);

  const fb = el('div', null, 'feedback');
  const fbInput = el('input', null, 'feedback-input');
  fbInput.type = 'text'; fbInput.maxLength = 500;
  fbInput.placeholder = 'Optional: one line of feedback (no personal info, please)';
  fbInput.setAttribute('aria-label', 'Optional feedback');
  const fbBtn = el('button', 'Send feedback', 'ghost');
  const fbNote = el('span', '', 'hint');
  fbBtn.onclick = async () => {
    const text = fbInput.value.trim();
    if (!text) { fbInput.focus(); return; }
    fbBtn.disabled = true;
    postStat('feedback', d.id, 'web', text);
    fbInput.value = '';
    fbNote.textContent = 'Thanks — feedback sent.';
    fbBtn.disabled = false;
  };
  fb.append(fbInput, fbBtn, fbNote);
  box.append(fb);
  box.classList.remove('enter'); void box.offsetWidth; box.classList.add('enter');
  box.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function vote(fixed, a, b, note) {
  if (voted) return;
  voted = true;
  a.disabled = b.disabled = true;
  if (fixed) { const c = counts(); c.fixed++; saveCounts(c); }
  postStat(fixed ? 'fixed' : 'still-crashing', current && current.id, 'web');
  note.textContent = fixed
    ? ($('roast').checked ? ROAST.fixed : 'Glad it worked. Share the link so the next player finds it faster.')
    : 'Sorry it is still crashing — paste the NEW log above and diagnose again. CrashMD will compare it with this one: same crash, or a changed error (which usually means progress).';
}

function shareUrl(d) {
  const payload = { t: d.title, s: d.summary, c: d.confidence, steps: d.steps, o: d.orders, src: d.source };
  const enc = btoa(unescape(encodeURIComponent(JSON.stringify(payload))))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return location.href.split('#')[0] + '#d=' + enc;
}
function fromHash() {
  const m = location.hash.match(/#d=([A-Za-z0-9\-_]+)/);
  if (!m) return false;
  try {
    const p = JSON.parse(decodeURIComponent(escape(atob(m[1].replace(/-/g, '+').replace(/_/g, '/')))));
    render({ title: p.t, summary: p.s, confidence: p.c, steps: p.steps, orders: p.o, source: p.src, evidence: [], missingInfo: [], meta: {} });
    return true;
  } catch { return false; }
}

/* AI fallback stub: only called when rules say no-match AND an API is deployed.
   The API key lives in Azure app settings, never in this file. Until then the
   rules result (labelled known-issue / low confidence) is what users see. */
function sessionId() {
  try {
    let id = localStorage.getItem('crashmd-session');
    if (!id) { id = Math.random().toString(36).slice(2) + Date.now().toString(36); localStorage.setItem('crashmd-session', id); }
    return id;
  } catch { return 'anon'; }
}

async function aiFallback(logText, ruleResult) {
  if (ruleResult.id !== 'no-match' && ruleResult.id !== 'insufficient') return ruleResult;
  try {
    const res = await fetch('/api/diagnose', {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-session-id': sessionId() },
      body: JSON.stringify({ log: logText.slice(0, 60000), meta: ruleResult.meta }),
    });
    if (!res.ok) return ruleResult;
    const ai = await res.json();
    if (ai && ai.title && Array.isArray(ai.steps)) return { ...ai, source: 'ai-inference', meta: ruleResult.meta };
  } catch { /* offline / file:// / API not deployed yet */ }
  return ruleResult;
}

async function runDiagnose(isSample) {
  const text = $('log').value;
  if (!text.trim()) { $('log').focus(); return; }
  const btn = $('diagnose');
  btn.disabled = true; btn.textContent = '⛏️ Mining the log…';
  try {
    const rule = window.CrashMD.diagnose(text);
    const c = counts(); c.diagnosed++; saveCounts(c);
    const result = await aiFallback(text, rule);
    if (previous) result.comparison = window.CrashMD.compareDiagnoses(previous, result);
    previous = result;
    render(result);
    postStat('diagnosed', result.id, isSample ? 'sample' : (result.source === 'ai-inference' ? 'ai' : 'rule'));
  } finally {
    btn.disabled = false; btn.textContent = '🩺 Diagnose it';
  }
}

function updateStats() {
  const text = $('log').value;
  const stats = $('log-stats'), clear = $('clear');
  if (!text) { stats.hidden = true; clear.hidden = true; return; }
  const lines = text.split('\n').length;
  stats.textContent = lines.toLocaleString() + ' lines · ' + Math.max(1, Math.round(text.length / 1024)) + ' KB';
  stats.hidden = false; clear.hidden = false;
}
async function loadFile(f) {
  if (!f) return;
  $('log').value = await f.text();
  $('sample-note').hidden = true;
  updateStats();
  runDiagnose(false);
}

$('diagnose').onclick = () => runDiagnose(false);
$('sample').onclick = () => { $('log').value = SAMPLE; $('sample-note').hidden = false; updateStats(); runDiagnose(true); };
$('log').addEventListener('input', function(){updateStats(); var r=$('result'); if(r && !r.hidden){r.hidden=true;}});
$('log').addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); runDiagnose(false); }
});
$('clear').onclick = () => {
  $('log').value = ''; $('sample-note').hidden = true; updateStats(); $('log').focus();
};
const card = $('input-card');
['dragenter', 'dragover'].forEach((t) => card.addEventListener(t, (e) => { e.preventDefault(); card.classList.add('drag-over'); }));
['dragleave', 'drop'].forEach((t) => card.addEventListener(t, (e) => { e.preventDefault(); card.classList.remove('drag-over'); }));
card.addEventListener('drop', (e) => loadFile(e.dataTransfer.files && e.dataTransfer.files[0]));
$('roast').onchange = () => { if (current) render(current); };
$('file').onchange = (e) => loadFile(e.target.files[0]);
renderCounter();
loadServerStats();
fromHash();
