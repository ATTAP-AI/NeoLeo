/*  js/nature/nature-lab.js — the Nature Lab panel and pipeline
 *
 *  Four tabs, each switchable on and off for comparison:
 *    Finish ....... a reorderable stack of finishing effects (NLFX), each
 *                   with on/off, solo, mix and blend mode (including
 *                   Kubelka-Munk pigment mixing); hold-to-compare and a
 *                   split view show the result against the original.
 *    Hand ......... hand dynamics for engine line drawing (NLHand).
 *    Statistics ... 1/f noise for the noise-based engines, blue-noise or
 *                   clustered placement and natural size spreads for the
 *                   engines that scatter elements.
 *    Colour ....... palettes computed from physics (NL.physPalette).
 *
 *  Changing Hand or Statistics re-renders the engine with the same seed, so
 *  on/off is an exact before/after. Everything is seeded and deterministic.
 *
 *  Public API: window._natureLab
 *    open(tab), close(), reset(), getState(), configure(cfg),
 *    runFinish() — apply the configured Finish stack to the canvas now,
 *    setReference(imgOrCanvas, meta), beforeEngine(ctx), afterEngine(ctx,W,H)
 */
(function(){
'use strict';
var NL = window.NL, NLFX = window.NLFX, NLHand = window.NLHand;
if (!NL || !NLFX || !NLHand){ console.warn('[Nature Lab] core files missing'); return; }

/* ── State ────────────────────────────────────────────────── */
function fxDefaults(id){ var o = {}; NLFX[id].params.forEach(function(p){ o[p.id] = p.df; }); return o; }
function freshState(){
  var fx = {};
  NLFX.ORDER.forEach(function(id){ fx[id] = {on:false, mix:100, blend:'normal', q:fxDefaults(id)}; });
  return {
    auto:false, fxSeed:null, order:NLFX.ORDER.slice(), solo:null, fx:fx,
    hand:{on:false, q:NLHand.defaults()},
    stats:{
      noise:{on:false, beta:3.0, octaves:8, lacunarity:1.97, rotate:true, roughVar:0.4},
      place:{mode:'uniform', clusterSize:8, spread:0.06},
      size:{mode:'uniform', spread:0.6}
    },
    phys:{model:'sky', q:NL.physDefaults('sky'), setBg:true}
  };
}
var S = freshState();
window._NLAB = S;
var ref = {img:null, meta:null};
var base = null;          /* {data, W, H, bg, ver} — the image the Finish stack starts from */
var cache = {};           /* id -> {key, data} */
var shown = null;         /* checksum of what we last put on the canvas */
var timings = {};

function clone(o){ return JSON.parse(JSON.stringify(o)); }
function mergeInto(dst, src){
  Object.keys(src || {}).forEach(function(k){
    if (src[k] && typeof src[k] === 'object' && !Array.isArray(src[k]) && dst[k] && typeof dst[k] === 'object') mergeInto(dst[k], src[k]);
    else dst[k] = clone(src[k]);
  });
}
function cvEl(){ return document.getElementById('cv'); }
function cvCtx(){ return cvEl().getContext('2d'); }
function setStatus(t){ var el = document.getElementById('nl-status'); if (el) el.textContent = t; }
function info(t){ if (typeof window.setI === 'function') window.setI(t); }

/* ── Statistics hooks used by the engines ─────────────────── */
function applyStats(){
  var nz = S.stats.noise;
  if (typeof window._setFbmImpl === 'function') window._setFbmImpl(nz.on ? NL.fbmNature(nz) : null);
}
/* Engines call these. They return null / base when statistics are off so
   the engine runs its own original code (keeping old images identical). */
window._natPlace = function(n, W, H){
  var pl = S.stats.place;
  if (pl.mode === 'uniform') return null;
  return NL.points(pl.mode, n, W, H, window.rng, {clusterSize: pl.clusterSize, spread: pl.spread});
};
window._natSizeOn = function(){ return S.stats.size.mode !== 'uniform'; };
window._natSize = function(b){
  var sz = S.stats.size;
  if (sz.mode === 'uniform') return b;
  return NL.sizeSample(sz.mode, b, window.rng, sz.spread);
};
var STATS_ENGINES = {
  noise: ['flowfield','contour_map','curl_noise','domain_warp','marble_wood','ridged_fractal','ascii_density','marching_squares','fungal_network','hydraulic_erosion','watercolor','diatom'],
  place: ['voronoi','delaunay','mst','space_colonization','diatom','gravity_wells','cell_growth'],
  size:  ['diatom','cell_growth','gravity_wells']
};

/* ── Engine hooks (called from generate) ──────────────────── */
function effectSeed(){
  if (S.fxSeed != null && S.fxSeed !== '') return (+S.fxSeed) >>> 0;
  return ((window.lseed || 1) >>> 0) ^ 0x2545F491;
}
var exactNext = false;
function beforeEngine(ctx){
  applyStats();
  /* A Nature Lab re-render starts from a clear canvas (normally Create
     draws over the previous image at the engine opacity), so the same seed
     gives the same picture and on/off is an exact comparison. */
  if (exactNext){ exactNext = false; ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height); }
  if (!S.hand.on) return null;
  return NLHand.wrap(ctx, S.hand.q, effectSeed());
}
function anyFx(){ return S.order.some(function(id){ return S.fx[id].on; }); }
function afterEngine(ctx, W, H){
  base = null; cache = {};
  if (S.auto && anyFx()){
    capture();
    var res = compute();
    if (res) putResult(res);
  }
}

/* ── Finish pipeline ──────────────────────────────────────── */
function estimateBg(d, W, H){
  var counts = {}, best = null, bc = -1;
  function vote(x, y){
    var j = (y * W + x) * 4, k = (d[j] >> 3) + ',' + (d[j+1] >> 3) + ',' + (d[j+2] >> 3);
    var c = counts[k] = (counts[k] || 0) + 1;
    if (c > bc){ bc = c; best = [d[j], d[j+1], d[j+2]]; }
  }
  for (var x = 0; x < W; x += 7){ vote(x, 0); vote(x, H - 1); }
  for (var y = 0; y < H; y += 7){ vote(0, y); vote(W - 1, y); }
  return best || [0, 0, 0];
}
function checksum(d){
  var h = 2166136261, step = Math.max(4, ((d.length / 4096) | 0) & ~3);
  for (var i = 0; i < d.length; i += step) h = Math.imul(h ^ d[i] ^ (d[i+1] << 8) ^ (d[i+2] << 16), 16777619);
  return h >>> 0;
}
function capture(){
  var c = cvEl(), W = c.width, H = c.height, d = cvCtx().getImageData(0, 0, W, H).data;
  base = {data: new Uint8ClampedArray(d), W: W, H: H, bg: estimateBg(d, W, H), ver: (base ? base.ver + 1 : 1)};
  cache = {};
  shown = checksum(base.data);
}
/* Recapture if something else changed the canvas since we last drew it */
function ensureBase(){
  var c = cvEl();
  if (!base || base.W !== c.width || base.H !== c.height){ capture(); return; }
  var now = checksum(cvCtx().getImageData(0, 0, c.width, c.height).data);
  if (now !== shown) capture();
}
var tmpA = null, tmpB = null;
function blendData(lower, upper, W, H, mix, mode){
  var a = mix / 100;
  if (a <= 0) return lower;
  if (mode === 'pigment') return NL.kmBlend(lower, upper, a, W * H);
  if (a >= 1 && mode === 'normal') return upper;
  if (!tmpA){ tmpA = document.createElement('canvas'); tmpB = document.createElement('canvas'); }
  tmpA.width = W; tmpA.height = H; tmpB.width = W; tmpB.height = H;
  var ca = tmpA.getContext('2d', {willReadFrequently: true}), cb = tmpB.getContext('2d', {willReadFrequently: true});
  ca.putImageData(new ImageData(new Uint8ClampedArray(lower), W, H), 0, 0);
  cb.putImageData(new ImageData(new Uint8ClampedArray(upper), W, H), 0, 0);
  ca.globalAlpha = a;
  ca.globalCompositeOperation = mode === 'normal' ? 'source-over' : mode;
  ca.drawImage(tmpB, 0, 0);
  ca.globalAlpha = 1; ca.globalCompositeOperation = 'source-over';
  return ca.getImageData(0, 0, W, H).data;
}
function compute(){
  if (!base) return null;
  var cur = base.data, up = 'v' + base.ver, seed = effectSeed(), env = {bg: base.bg, ref: ref.img};
  S.order.forEach(function(id, idx){
    var f = S.fx[id];
    if (!f.on || (S.solo && S.solo !== id)) return;
    var key = up + '|' + id + JSON.stringify(f) + seed + (id === 'paint' && ref.img ? '|ref' + ref.ver : '');
    var c = cache[id];
    if (c && c.key === key){ cur = c.data; up = key; return; }
    var t0 = performance.now();
    var out;
    try { out = NLFX[id].run(cur, base.W, base.H, f.q, (seed + idx * 1013) >>> 0, env); }
    catch (e){ console.error('[Nature Lab] ' + id, e); setStatus(NLFX[id].name + ' failed: ' + e.message); return; }
    out = blendData(cur, out, base.W, base.H, f.mix, f.blend);
    timings[id] = Math.round(performance.now() - t0);
    cache[id] = {key: key, data: out};
    cur = out; up = key;
  });
  return cur;
}
var split = {on:false, pos:50}, holding = false, lastResult = null;
function putResult(data){
  lastResult = data;
  draw();
}
function draw(){
  if (!base) return;
  var c = cvEl(), x = cvCtx(), W = base.W, H = base.H;
  var show = holding || !lastResult ? base.data : lastResult;
  var img = new ImageData(new Uint8ClampedArray(show), W, H);
  if (split.on && lastResult && !holding){
    var sx = Math.round(W * split.pos / 100), bd = base.data, out = img.data;
    for (var y = 0; y < H; y++){ var o = y * W * 4; out.set(bd.subarray(o, o + sx * 4), o); }
    for (y = 0; y < H; y++){ var j = (y * W + Math.min(W - 1, sx)) * 4; out[j] = 40; out[j+1] = 224; out[j+2] = 209; out[j+3] = 255; }
  }
  x.putImageData(img, 0, 0);
  shown = checksum(img.data);
}
var runTimer = null;
function scheduleRun(){
  clearTimeout(runTimer);
  setStatus('Rendering…');
  runTimer = setTimeout(function(){
    ensureBase();
    var t0 = performance.now(), res = compute();
    lastResult = anyFx() ? res : null;
    draw();
    var parts = S.order.filter(function(id){ return S.fx[id].on && (!S.solo || S.solo === id); }).map(function(id){ return NLFX[id].name.split(' (')[0] + ' ' + (timings[id] || 0) + ' ms'; });
    setStatus(parts.length ? 'Preview: ' + parts.join(' · ') : 'No effects on: showing the original');
    refreshCards();
  }, 160);
}
function applyFinish(){
  if (!base || !lastResult){ setStatus('Turn on at least one effect first'); return false; }
  var c = cvEl(), x = cvCtx();
  x.putImageData(new ImageData(new Uint8ClampedArray(base.data), base.W, base.H), 0, 0);
  if (window.genUndoPush) window.genUndoPush();
  x.putImageData(new ImageData(new Uint8ClampedArray(lastResult), base.W, base.H), 0, 0);
  if (window._onCvRender) window._onCvRender('Nature Lab');
  if (typeof updateGlobalUndoBtns === 'function') updateGlobalUndoBtns();
  capture(); lastResult = null;
  return true;
}

/* ── Re-render the engine with the same seed (Hand / Statistics) ── */
var regenTimer = null;
function regenSame(){
  clearTimeout(regenTimer);
  regenTimer = setTimeout(function(){
    if (!window._engineSelected || typeof window.generate !== 'function'){ setStatus('Choose an engine and press Create to see this'); return; }
    var si2 = document.getElementById('si2');
    if (si2 && window.lseed != null) si2.value = window.lseed;
    exactNext = true;
    window.generate();
    setStatus('Re-rendered with the same seed (' + (window.lseed || '') + ') for an exact comparison');
  }, 350);
}

/* ── Physics palettes ─────────────────────────────────────── */
function physApply(regen){
  var pal = NL.physPalette(S.phys.model, S.phys.q);
  window.PALS.physics = {bg: pal.bg, c: pal.c.slice()};
  var sel = document.getElementById('pal');
  if (sel && !sel.querySelector('option[value="physics"]')){
    var o = document.createElement('option'); o.value = 'physics'; o.textContent = 'Physics (Nature Lab)'; sel.appendChild(o);
  }
  if (sel) sel.value = 'physics';
  if (S.phys.setBg){
    window._canvasBg = pal.bg;
    var sw = document.getElementById('cvbg-swatch'); if (sw) sw.style.background = pal.bg;
    var hx = document.getElementById('cvbg-hex'); if (hx) hx.textContent = pal.bg.toUpperCase();
  }
  if (typeof window.drawSw === 'function') window.drawSw();
  if (regen){
    if (sel && sel.onchange) sel.onchange(); else if (window._engineSelected) window.generate();
  }
  return pal;
}

/* ── Panel UI ─────────────────────────────────────────────── */
var panel = null, activeTab = 'finish', openCards = {};
var CSS = [
  '#nl-panel{display:none;position:fixed;z-index:620;top:60px;right:24px;width:430px;max-height:calc(100vh - 80px);background:#14241c;border:1px solid rgba(255,255,255,.22);border-radius:8px;box-shadow:0 10px 50px rgba(0,0,0,.85);flex-direction:column;color:#fff;font-size:13px;line-height:1.45;}',
  '#nl-panel.open{display:flex;}',
  '#nl-head{display:flex;align-items:center;justify-content:space-between;padding:10px 14px;border-bottom:1px solid rgba(255,255,255,.12);cursor:grab;user-select:none;-webkit-user-select:none;flex-shrink:0;}',
  '#nl-head .t{font-size:15px;font-weight:700;letter-spacing:.08em;}',
  '#nl-head .s{font-size:12px;color:#fff;opacity:.85;}',
  '#nl-panel button{font-family:inherit;font-size:12px;color:#fff;background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.28);border-radius:4px;padding:5px 9px;cursor:pointer;}',
  '#nl-panel button:hover{background:rgba(40,224,209,.18);}',
  '#nl-panel button.on{background:rgba(40,224,209,.3);border-color:#28E0D1;}',
  '#nl-tabs{display:flex;gap:4px;padding:8px 12px 0;flex-shrink:0;}',
  '#nl-tabs button{flex:1;border-radius:4px 4px 0 0;}',
  '#nl-body{overflow-y:auto;padding:10px 12px;flex:1;}',
  '#nl-foot{border-top:1px solid rgba(255,255,255,.12);padding:8px 12px;flex-shrink:0;display:flex;flex-direction:column;gap:6px;}',
  '#nl-status{font-size:12px;color:#fff;min-height:17px;}',
  '.nl-row{display:flex;align-items:center;gap:8px;margin:5px 0;}',
  '.nl-row label{flex:0 0 150px;font-size:12px;color:#fff;}',
  '.nl-row input[type=range]{flex:1;accent-color:#28E0D1;}',
  '.nl-row .v{flex:0 0 46px;text-align:right;font-size:12px;color:#fff;}',
  '.nl-row select,.nl-row input[type=number],.nl-row input[type=color]{flex:1;background:#0c1712;color:#fff;border:1px solid rgba(255,255,255,.3);border-radius:4px;font-size:12px;padding:3px;font-family:inherit;}',
  '.nl-card{border:1px solid rgba(255,255,255,.16);border-radius:6px;margin-bottom:8px;background:rgba(0,0,0,.18);}',
  '.nl-card.live{border-color:#28E0D1;}',
  '.nl-ch{display:flex;align-items:center;gap:6px;padding:7px 8px;}',
  '.nl-ch .nm{flex:1;font-size:13px;font-weight:700;cursor:pointer;}',
  '.nl-ch input[type=checkbox]{width:16px;height:16px;accent-color:#28E0D1;}',
  '.nl-cb{padding:0 10px 10px;display:none;}',
  '.nl-card.open .nl-cb{display:block;}',
  '.nl-desc{font-size:12px;color:#fff;opacity:.9;margin:2px 0 6px;}',
  '.nl-sec{font-size:13px;font-weight:700;color:#28E0D1;margin:12px 0 4px;letter-spacing:.04em;}',
  '.nl-note{font-size:12px;color:#fff;opacity:.85;margin:4px 0;}',
  '.nl-sw{display:flex;height:26px;border-radius:4px;overflow:hidden;border:1px solid rgba(255,255,255,.25);margin:6px 0;}',
  '.nl-sw div{flex:1;}',
  '#nl-ref img{max-width:72px;max-height:54px;border:1px solid rgba(255,255,255,.3);border-radius:3px;}'
].join('\n');

function el(tag, attrs, html){
  var e = document.createElement(tag);
  Object.keys(attrs || {}).forEach(function(k){ if (k === 'style') e.style.cssText = attrs[k]; else if (k === 'class') e.className = attrs[k]; else e.setAttribute(k, attrs[k]); });
  if (html != null) e.innerHTML = html;
  return e;
}
function fmt(v, st){ var d = st < 1 ? (String(st).split('.')[1] || '').length : 0; return (+v).toFixed(d); }
/* Build a control for a param def bound to obj[p.id]; onChange() after edits */
function control(p, obj, onChange){
  var row = el('div', {class:'nl-row'}), lab = el('label', null, p.n);
  row.appendChild(lab);
  if (p.sel){
    var s = el('select');
    p.sel.forEach(function(o){ var op = el('option', {value:o}, o); if (o === obj[p.id]) op.selected = true; s.appendChild(op); });
    s.onchange = function(){ obj[p.id] = s.value; onChange(); };
    row.appendChild(s);
  } else if (p.color){
    var c = el('input', {type:'color', value:obj[p.id]});
    c.oninput = function(){ obj[p.id] = c.value; onChange(); };
    row.appendChild(c);
  } else if (p.check){
    var cb = el('input', {type:'checkbox'}); cb.checked = !!obj[p.id];
    cb.onchange = function(){ obj[p.id] = cb.checked; onChange(); };
    row.appendChild(cb);
  } else {
    var r = el('input', {type:'range', min:p.min, max:p.max, step:p.st, value:obj[p.id]}), v = el('span', {class:'v'}, fmt(obj[p.id], p.st));
    r.oninput = function(){ obj[p.id] = parseFloat(r.value); v.textContent = fmt(r.value, p.st); onChange(); };
    row.appendChild(r); row.appendChild(v);
  }
  return row;
}
var BLENDS = ['normal','pigment','multiply','screen','overlay','soft-light','darken','lighten','color','luminosity'];

function buildPanel(){
  if (panel) return;
  var st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  panel = el('div', {id:'nl-panel'});
  panel.innerHTML =
    '<div id="nl-head"><div><div class="t">❀ NATURE LAB</div><div class="s">Natural media, hand, statistics and colour from physics</div></div><button id="nl-close">Close</button></div>' +
    '<div id="nl-tabs"><button data-tab="finish">Finish</button><button data-tab="hand">Hand</button><button data-tab="stats">Statistics</button><button data-tab="colour">Colour</button></div>' +
    '<div id="nl-body"></div>' +
    '<div id="nl-foot">' +
      '<div id="nl-status"></div>' +
      '<div class="nl-row" style="margin:0;"><button id="nl-hold" title="Hold to see the image without the Finish effects">Hold: original</button><button id="nl-split">Split view</button><input id="nl-splitpos" type="range" min="2" max="98" value="50" style="flex:1;accent-color:#28E0D1;"></div>' +
      '<div class="nl-row" style="margin:0;"><button id="nl-apply" style="flex:1;font-weight:700;">Apply to canvas</button><button id="nl-recap" title="Use the canvas as it is now as the starting image">Recapture</button><button id="nl-reset">Reset all</button></div>' +
      '<div class="nl-row" style="margin:0;"><label style="flex:0 0 auto;"><input id="nl-auto" type="checkbox" style="accent-color:#28E0D1;"> Apply Finish after every Create</label></div>' +
      '<div class="nl-row" style="margin:0;"><label style="flex:0 0 92px;">Effect seed</label><input id="nl-seed" type="number" placeholder="follows image seed"><button id="nl-newseed">New</button></div>' +
    '</div>';
  document.body.appendChild(panel);
  /* drag */
  var head = panel.querySelector('#nl-head'), drag = null;
  head.addEventListener('mousedown', function(e){ if (e.target.tagName === 'BUTTON') return; var r = panel.getBoundingClientRect(); drag = {dx:e.clientX - r.left, dy:e.clientY - r.top}; head.style.cursor = 'grabbing'; });
  document.addEventListener('mousemove', function(e){ if (!drag) return; panel.style.left = Math.max(0, e.clientX - drag.dx) + 'px'; panel.style.top = Math.max(0, e.clientY - drag.dy) + 'px'; panel.style.right = 'auto'; });
  document.addEventListener('mouseup', function(){ if (drag){ drag = null; head.style.cursor = 'grab'; } });
  panel.querySelector('#nl-close').onclick = close;
  panel.querySelectorAll('#nl-tabs button').forEach(function(b){ b.onclick = function(){ activeTab = b.dataset.tab; renderBody(); }; });
  var hold = panel.querySelector('#nl-hold');
  var down = function(e){ e.preventDefault(); holding = true; draw(); }, up = function(){ if (holding){ holding = false; draw(); } };
  hold.addEventListener('mousedown', down); hold.addEventListener('touchstart', down);
  document.addEventListener('mouseup', up); document.addEventListener('touchend', up);
  panel.querySelector('#nl-split').onclick = function(){ split.on = !split.on; this.classList.toggle('on', split.on); draw(); };
  panel.querySelector('#nl-splitpos').oninput = function(){ split.pos = +this.value; if (split.on) draw(); };
  panel.querySelector('#nl-apply').onclick = function(){ if (applyFinish()){ setStatus('Applied. Effects stay set up; turn them on again to build on this result.'); S.order.forEach(function(id){ S.fx[id].on = false; }); renderBody(); } };
  panel.querySelector('#nl-recap').onclick = function(){ capture(); lastResult = null; setStatus('Captured the canvas as the starting image'); if (anyFx()) scheduleRun(); };
  panel.querySelector('#nl-reset').onclick = function(){ reset(); renderBody(); setStatus('All Nature Lab settings reset'); };
  var auto = panel.querySelector('#nl-auto'); auto.onchange = function(){ S.auto = auto.checked; };
  var seedIn = panel.querySelector('#nl-seed');
  seedIn.onchange = function(){ S.fxSeed = seedIn.value === '' ? null : (+seedIn.value >>> 0); if (anyFx()) scheduleRun(); };
  panel.querySelector('#nl-newseed').onclick = function(){ S.fxSeed = (Math.random() * 1e9) >>> 0; seedIn.value = S.fxSeed; if (anyFx()) scheduleRun(); };
}
function syncFoot(){
  if (!panel) return;
  panel.querySelector('#nl-auto').checked = S.auto;
  panel.querySelector('#nl-seed').value = S.fxSeed == null ? '' : S.fxSeed;
  panel.querySelectorAll('#nl-tabs button').forEach(function(b){ b.classList.toggle('on', b.dataset.tab === activeTab); });
}
function renderBody(){
  if (!panel) return;
  syncFoot();
  var body = panel.querySelector('#nl-body'); body.innerHTML = '';
  ({finish:renderFinish, hand:renderHand, stats:renderStats, colour:renderColour})[activeTab](body);
}
function refreshCards(){
  if (!panel || activeTab !== 'finish') return;
  panel.querySelectorAll('.nl-card').forEach(function(c){
    var id = c.dataset.id, f = S.fx[id];
    c.classList.toggle('live', f.on && (!S.solo || S.solo === id));
    var t = c.querySelector('.tm'); if (t) t.textContent = f.on && timings[id] != null ? timings[id] + ' ms' : '';
  });
}
function renderFinish(body){
  var refBox = el('div', {id:'nl-ref', class:'nl-note'});
  refBox.innerHTML = ref.img
    ? '<div class="nl-row"><span style="flex:1;">Reference image: <b>' + (ref.meta && ref.meta.title ? String(ref.meta.title).replace(/</g, '&lt;') : 'loaded') + '</b> (used by Painterly when “Paint from” is set to it)</span></div>'
    : '<div>No reference image. Painterly can repaint an outside public-domain image: open Reference Images to choose one.</div>';
  var rb = el('div', {class:'nl-row'});
  var ob = el('button', null, 'Open Reference Images'); ob.onclick = function(){ if (window._refImages && window._refImages.open) window._refImages.open(); else setStatus('Reference Images is not available'); };
  rb.appendChild(ob);
  if (ref.img){ var cb = el('button', null, 'Clear reference'); cb.onclick = function(){ ref.img = null; ref.meta = null; renderBody(); if (anyFx()) scheduleRun(); }; rb.appendChild(cb); }
  refBox.appendChild(rb);
  body.appendChild(refBox);
  body.appendChild(el('div', {class:'nl-note'}, 'Effects run top to bottom on the canvas image. Tick to turn one on, Solo to see it alone, arrows to reorder.'));
  S.order.forEach(function(id, idx){
    var f = S.fx[id], def = NLFX[id];
    var card = el('div', {class:'nl-card' + (openCards[id] ? ' open' : ''), 'data-id':id});
    var ch = el('div', {class:'nl-ch'});
    var on = el('input', {type:'checkbox'}); on.checked = f.on;
    on.onchange = function(){ f.on = on.checked; if (on.checked) { openCards[id] = true; card.classList.add('open'); } scheduleRun(); };
    var nm = el('span', {class:'nm'}, def.name);
    nm.onclick = function(){ openCards[id] = !openCards[id]; card.classList.toggle('open', !!openCards[id]); };
    var tm = el('span', {class:'tm', style:'font-size:12px;opacity:.85;'}, '');
    var solo = el('button', {title:'Show only this effect'}, 'Solo'); if (S.solo === id) solo.classList.add('on');
    solo.onclick = function(){ S.solo = S.solo === id ? null : id; renderBody(); scheduleRun(); };
    var upB = el('button', {title:'Move up'}, '↑'), dnB = el('button', {title:'Move down'}, '↓');
    upB.onclick = function(){ if (idx > 0){ var o = S.order; o.splice(idx - 1, 0, o.splice(idx, 1)[0]); renderBody(); scheduleRun(); } };
    dnB.onclick = function(){ if (idx < S.order.length - 1){ var o = S.order; o.splice(idx + 1, 0, o.splice(idx, 1)[0]); renderBody(); scheduleRun(); } };
    [on, nm, tm, solo, upB, dnB].forEach(function(x){ ch.appendChild(x); });
    card.appendChild(ch);
    var cbd = el('div', {class:'nl-cb'});
    cbd.appendChild(el('div', {class:'nl-desc'}, def.desc));
    var trig = function(){ if (f.on) scheduleRun(); };
    cbd.appendChild(control({id:'mix', n:'Mix %', min:0, max:100, st:1}, f, trig));
    cbd.appendChild(control({id:'blend', n:'Blend mode', sel:BLENDS}, f, trig));
    def.params.forEach(function(p){ cbd.appendChild(control(p, f.q, trig)); });
    var rs = el('button', null, 'Reset this effect');
    rs.onclick = function(){ f.q = fxDefaults(id); f.mix = 100; f.blend = 'normal'; renderBody(); trig(); };
    cbd.appendChild(rs);
    card.appendChild(cbd);
    body.appendChild(card);
  });
  refreshCards();
}
function renderHand(body){
  body.appendChild(el('div', {class:'nl-desc'}, 'Redraws every line an engine strokes as if drawn by a moving hand: each movement speeds up fast and slows gently (the sigma-lognormal model), so width, taper and ink follow the speed. Turning it on or off re-renders with the same seed for an exact comparison. It affects engines that draw lines (Flow Field, L-System, Space Colonization, Lissajous and others), not pixel-based ones.'));
  body.appendChild(control({id:'on', n:'Hand dynamics on', check:true}, S.hand, regenSame));
  NLHand.params.forEach(function(p){ body.appendChild(control(p, S.hand.q, function(){ if (S.hand.on) regenSame(); })); });
  var rs = el('button', null, 'Reset hand'); rs.onclick = function(){ S.hand.q = NLHand.defaults(); renderBody(); if (S.hand.on) regenSame(); };
  body.appendChild(rs);
}
function renderStats(body){
  var nz = S.stats.noise, pl = S.stats.place, sz = S.stats.size;
  body.appendChild(el('div', {class:'nl-desc'}, 'Replaces the evenly spread randomness engines use with the statistics found in nature. Each change re-renders with the same seed so you can compare.'));
  body.appendChild(el('div', {class:'nl-sec'}, '1/f noise'));
  body.appendChild(el('div', {class:'nl-note'}, 'Natural scenes have the same amount of detail at every scale (a 1/f spectrum). Affects: ' + STATS_ENGINES.noise.map(function(e){ return (window.ENAMES || {})[e] || e; }).join(', ') + '.'));
  var rn = function(){ applyStats(); regenSame(); };
  body.appendChild(control({id:'on', n:'Use 1/f noise', check:true}, nz, rn));
  [{id:'beta', n:'Spectral slope β', min:1.5, max:4, st:0.05}, {id:'octaves', n:'Octaves', min:2, max:10, st:1},
   {id:'lacunarity', n:'Scale step', min:1.5, max:3, st:0.01}, {id:'roughVar', n:'Roughness variation', min:0, max:1, st:0.05}]
    .forEach(function(p){ body.appendChild(control(p, nz, function(){ if (nz.on) rn(); })); });
  body.appendChild(control({id:'rotate', n:'Rotate each octave', check:true}, nz, function(){ if (nz.on) rn(); }));
  body.appendChild(el('div', {class:'nl-sec'}, 'Placement'));
  body.appendChild(el('div', {class:'nl-note'}, 'Blue noise spreads points evenly without a grid; clusters group them the way plants, stones and stars group. Affects: ' + STATS_ENGINES.place.map(function(e){ return (window.ENAMES || {})[e] || e; }).join(', ') + '.'));
  body.appendChild(control({id:'mode', n:'Placement', sel:['uniform','blue','cluster','matern']}, pl, regenSame));
  body.appendChild(control({id:'clusterSize', n:'Points per cluster', min:2, max:40, st:1}, pl, function(){ if (pl.mode !== 'uniform') regenSame(); }));
  body.appendChild(control({id:'spread', n:'Cluster spread', min:0.01, max:0.3, st:0.005}, pl, function(){ if (pl.mode !== 'uniform') regenSame(); }));
  body.appendChild(el('div', {class:'nl-sec'}, 'Sizes'));
  body.appendChild(el('div', {class:'nl-note'}, 'Natural sizes are skewed: many small, a few large. Affects: ' + STATS_ENGINES.size.map(function(e){ return (window.ENAMES || {})[e] || e; }).join(', ') + '.'));
  body.appendChild(control({id:'mode', n:'Size spread', sel:['uniform','lognormal','powerlaw']}, sz, regenSame));
  body.appendChild(control({id:'spread', n:'Spread', min:0.1, max:1.5, st:0.05}, sz, function(){ if (sz.mode !== 'uniform') regenSame(); }));
}
function renderColour(body){
  body.appendChild(el('div', {class:'nl-desc'}, 'Palettes computed from physics, not picked by hand: the light a hot body gives off, sunlight scattered by air, light absorbed by water, and the pigments in leaves and skin.'));
  var models = Object.keys(NL.PHYS_MODELS);
  var m = {model:S.phys.model};
  body.appendChild(control({id:'model', n:'Model', sel:models}, m, function(){ S.phys.model = m.model; S.phys.q = NL.physDefaults(m.model); renderBody(); }));
  body.appendChild(el('div', {class:'nl-note'}, NL.PHYS_MODELS[S.phys.model].name));
  var sw = el('div', {class:'nl-sw'});
  var paint = function(){ var p = NL.physPalette(S.phys.model, S.phys.q); sw.innerHTML = '<div style="background:' + p.bg + ';flex:.6;"></div>' + p.c.map(function(c){ return '<div style="background:' + c + '"></div>'; }).join(''); };
  NL.PHYS_MODELS[S.phys.model].params.forEach(function(p){ body.appendChild(control(p, S.phys.q, paint)); });
  body.appendChild(sw); paint();
  body.appendChild(el('div', {class:'nl-note'}, 'First swatch: suggested background. Then the six palette colours.'));
  body.appendChild(control({id:'setBg', n:'Also set background', check:true}, S.phys, function(){}));
  var ap = el('button', {style:'width:100%;margin-top:6px;font-weight:700;'}, 'Use as palette and re-render');
  ap.onclick = function(){ physApply(true); setStatus('Physics palette applied (' + NL.PHYS_MODELS[S.phys.model].name + ')'); };
  body.appendChild(ap);
}

/* ── Open / close / reset / configure ─────────────────────── */
function open(tab){
  buildPanel();
  if (tab) activeTab = tab;
  panel.classList.add('open');
  renderBody();
  ensureBase();
  setStatus(anyFx() ? 'Ready' : 'Turn on an effect to preview it on the canvas');
}
function close(){ if (panel) panel.classList.remove('open'); holding = false; }
function reset(){
  var keep = {auto:false};
  var fresh = freshState();
  Object.keys(S).forEach(function(k){ delete S[k]; });
  Object.assign(S, fresh, keep);
  applyStats();
  base = null; cache = {}; lastResult = null; split.on = false;
  if (panel){ var sb = panel.querySelector('#nl-split'); if (sb) sb.classList.remove('on'); }
}
/* cfg (all optional): {stats, hand, phys:{model,q,setBg}, fx:{id:{on?,mix,blend,q}}, order, fxSeed} */
function configure(cfg){
  reset();
  cfg = cfg || {};
  if (cfg.stats) mergeInto(S.stats, cfg.stats);
  if (cfg.hand){ mergeInto(S.hand, cfg.hand); if (cfg.hand.on == null) S.hand.on = true; }
  if (cfg.fx) Object.keys(cfg.fx).forEach(function(id){ var f = cfg.fx[id]; mergeInto(S.fx[id], f); if (f.on == null) S.fx[id].on = true; });
  if (cfg.order) S.order = cfg.order.slice();
  if (cfg.fxSeed != null) S.fxSeed = cfg.fxSeed;
  if (cfg.phys){ S.phys.model = cfg.phys.model; S.phys.q = Object.assign(NL.physDefaults(cfg.phys.model), cfg.phys.q || {}); if (cfg.phys.setBg != null) S.phys.setBg = cfg.phys.setBg; physApply(false); }
  applyStats();
  if (panel && panel.classList.contains('open')) renderBody();
}
function runFinish(){
  capture();
  var res = compute();
  if (!res || !anyFx()) return false;
  lastResult = res;
  return applyFinish();
}
function setReference(img, meta){
  ref.img = img; ref.meta = meta || null; ref.ver = (ref.ver || 0) + 1;
  S.fx.paint.q.source = 'reference image';
  open('finish');
  openCards.paint = true;
  renderBody();
  setStatus('Reference image ready. Turn on Painterly to repaint it in brush strokes.');
}

/* Toolbar buttons (draw-tools.js gives every .tbtn a setTool handler first) */
(function(){
  var b = document.getElementById('nltool');
  if (b) b.onclick = function(){ if (window._natureLab.isOpen()) close(); else open(); };
  var rb = document.getElementById('refimgtool');
  if (rb) rb.onclick = function(){ if (window._refImages && window._refImages.open) window._refImages.open(); else info('Reference Images is still loading'); };
})();

window._natureLab = {
  open: open, close: close, reset: reset, configure: configure, runFinish: runFinish,
  getState: function(){ return clone(S); }, setReference: setReference,
  beforeEngine: beforeEngine, afterEngine: afterEngine, physApply: physApply,
  isOpen: function(){ return !!(panel && panel.classList.contains('open')); }
};
})();
