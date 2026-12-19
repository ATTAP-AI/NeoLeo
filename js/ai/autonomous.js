/*  js/ai/autonomous.js — Autonomous Mode
 *
 *  The visitor writes a goal (and optional instructions). Claude, through
 *  the neoleo-autonomous Edge Function, writes a recipe; NeoLeo renders it
 *  with the Examples gallery's recipe renderer; Claude looks at the render,
 *  scores and revises it; and so on until it is done or the rounds run out.
 *  The best render is the finished Work, shown in a modal with save and
 *  share buttons. No user input is needed once a run starts.
 *
 *  A Work's share link carries its whole recipe (#work=...), and NeoLeo
 *  rebuilds renders exactly, so the link recreates the same image.
 *
 *  Server: see supabase/functions/neoleo-autonomous. Connection settings:
 *  js/ai/autonomous-config.js. Public API: window._autonomous =
 *  {open, close, isRunning, sanitize, encodeWork, decodeWork}.
 *  window._autoTransport(phase, body), if set, stands in for the server
 *  (tests and offline demos).
 */
(function(){
'use strict';

var LS_KEY = 'neoleo.autonomous.key';
var LS_REMEMBER = 'neoleo.autonomous.remember';
var SS_ADMIN = 'neoleo.autonomous.admin';
var FX_BLENDS = ['normal','pigment','multiply','screen','overlay','soft-light','darken','lighten','color','luminosity'];
var CURVE_PRESETS = ['contrast','brighten','darken','invert','crossprocess'];
var EXAMPLE_GOALS = [
  'A storm gathering over a cold northern sea',
  'The hush of a forest the morning after snow',
  'Joy, rendered in neon',
  'Ink blooming in water at first light',
  'A map of a city that never existed',
  'The slow patience of lichen on old stone'
];

/* ── Small helpers ───────────────────────────────────────────── */
function $(id){ return document.getElementById(id); }
function el(tag, attrs, kids){
  var e = document.createElement(tag);
  Object.keys(attrs || {}).forEach(function(k){
    if (k === 'text') e.textContent = attrs[k];
    else if (k === 'html') e.innerHTML = attrs[k];
    else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), attrs[k]);
    else e.setAttribute(k, attrs[k]);
  });
  (kids || []).forEach(function(c){ if (c) e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
  return e;
}
function sleep(ms){ return new Promise(function(r){ setTimeout(r, ms); }); }
function info(t){ if (typeof window.setI === 'function') window.setI(t); }
function isObj(o){ return !!o && typeof o === 'object' && !Array.isArray(o); }
function isHex(c){ return typeof c === 'string' && /^#[0-9a-fA-F]{6}$/.test(c); }
function clampNum(v, lo, hi){ v = Number(v); if (!isFinite(v)) return null; return Math.max(lo, Math.min(hi, v)); }
function setNum(o, k, v, lo, hi, intOnly){
  if (v === undefined || v === null) return;
  var n = clampNum(v, lo, hi);
  if (n !== null) o[k] = intOnly ? Math.round(n) : n;
}
function slug(t){ return String(t || 'Work').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').slice(0, 60) || 'Work'; }
function fmtTime(ms){ var s = Math.round(ms / 1000); return Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2); }

/* ── Recipe sanitiser ────────────────────────────────────────────
   Everything that reaches the renderer passes through here, whether it
   came from Claude or from a share link: unknown keys are dropped, numbers
   clamped to each control's range, options checked against their lists,
   and partial lighting/atmosphere filled in so a render never depends on
   whatever the visitor had set before. */
function controlValue(p, v){
  if (p.sel) return p.sel.indexOf(v) !== -1 ? v : (p.sel.indexOf(String(v)) !== -1 ? String(v) : undefined);
  if (typeof p.df === 'string') return isHex(v) ? v : undefined;
  var n = clampNum(v, p.min, p.max);
  return n === null ? undefined : n;
}
function filterControls(defs, q, skip){
  var out = {};
  if (!isObj(q)) return out;
  (defs || []).forEach(function(p){
    if (skip && skip.indexOf(p.id) !== -1) return;
    if (q[p.id] === undefined) return;
    var v = controlValue(p, q[p.id]);
    if (v !== undefined) out[p.id] = v;
  });
  return out;
}
function paletteKeys(){
  var sel = $('pal');
  return sel ? Array.prototype.map.call(sel.options, function(o){ return o.value; }).filter(function(v){ return v !== 'custom' && v !== 'physics'; }) : [];
}

function sanitize(r){
  if (!isObj(r)) throw new Error('the recipe is empty');
  var ENAMES = window.ENAMES || {}, PD = window.PD || {};
  if (!ENAMES[r.engine]) throw new Error('unknown engine "' + r.engine + '"');
  var s = {engine: r.engine};
  s.w = Math.round(clampNum(r.w, 512, 1600) || 1200);
  s.h = Math.round(clampNum(r.h, 512, 1600) || 1200);
  s.seed = Math.round(clampNum(r.seed, 1, 999999) || 1);
  s.bg = isHex(r.bg) ? r.bg : '#000000';
  s.params = filterControls(PD[r.engine], r.params, ['an_om']);

  var nature = sanitizeNature(r.nature);
  var pals = paletteKeys();
  if (r.palette === 'physics' && nature && nature.phys) s.palette = 'physics';
  else s.palette = pals.indexOf(r.palette) !== -1 ? r.palette : (pals[0] || 'ember');
  if (nature) s.nature = nature;

  var light = sanitizeLighting(r.lighting);
  if (light) s.lighting = light;
  var atmo = sanitizeAtmosphere(r.atmosphere);
  if (atmo) s.atmosphere = atmo;

  var cam = sanitizeCam(r.cam, s.seed);
  if (cam) s.cam = cam;

  var post = sanitizePost(r.post);
  var adjust = null;
  if (isObj(r.adjust)){
    adjust = {};
    ['bri','con','sat','exp','hil','shd','tmp','tnt'].forEach(function(k){ setNum(adjust, k, r.adjust[k], -100, 100, true); });
    if (!Object.keys(adjust).length) adjust = null;
  }
  /* The renderer applies adjustments as part of its finishing pass */
  if (post.length || adjust){
    s.post = post;
    if (adjust) s.adjust = adjust;
    s.rand = Math.round(clampNum(r.rand, 1, 999999) || s.seed);
  }
  return s;
}

function sanitizeLight(l){
  var x = {on: l.on !== false, type: 'point', col: '#ffffff', int: 50, px: 50, py: 50, rad: 300};
  if (['point','spot','rim'].indexOf(l.type) !== -1) x.type = l.type;
  if (isHex(l.col)) x.col = l.col;
  setNum(x, 'int', l.int, 0, 100, true); setNum(x, 'px', l.px, 0, 100, true);
  setNum(x, 'py', l.py, 0, 100, true); setNum(x, 'rad', l.rad, 20, 600, true);
  return x;
}
function sanitizeLighting(L){
  if (!isObj(L) || L.on === false) return null;
  var o = {on: true, l1: {on: false}, l2: {on: false}, bloom: 0, ambCol: '#202020', ambInt: 0};
  if (isObj(L.l1)) o.l1 = sanitizeLight(L.l1);
  if (isObj(L.l2)) o.l2 = sanitizeLight(L.l2);
  setNum(o, 'bloom', L.bloom, 0, 40, true);
  if (isHex(L.ambCol)) o.ambCol = L.ambCol;
  setNum(o, 'ambInt', L.ambInt, 0, 100, true);
  return o;
}
function sanitizeAtmosphere(A){
  if (!isObj(A) || A.on === false) return null;
  var o = {on: true, vig: {str: 0, soft: 50, col: '#000000'}, fog: {type: 'none', col: '#808080', den: 0},
           grain: 0, aber: 0, grade: {temp: 0, sat: 0, con: 0, bri: 0}};
  if (isObj(A.vig)){
    setNum(o.vig, 'str', A.vig.str, 0, 100, true); setNum(o.vig, 'soft', A.vig.soft, 0, 100, true);
    if (isHex(A.vig.col)) o.vig.col = A.vig.col;
  }
  if (isObj(A.fog)){
    if (['none','flat','radial','bottom','top'].indexOf(A.fog.type) !== -1) o.fog.type = A.fog.type;
    if (isHex(A.fog.col)) o.fog.col = A.fog.col;
    setNum(o.fog, 'den', A.fog.den, 0, 100, true);
  }
  setNum(o, 'grain', A.grain, 0, 100, true);
  setNum(o, 'aber', A.aber, 0, 50, true);
  if (isObj(A.grade)) ['temp','sat','con','bri'].forEach(function(k){ setNum(o.grade, k, A.grade[k], -100, 100, true); });
  return o;
}
function sanitizeNature(N){
  if (!isObj(N) || !window.NLFX || !window.NLHand || !window.NL) return null;
  var NLFX = window.NLFX, out = {}, any = false;
  if (N.fxSeed != null){ var fs = clampNum(N.fxSeed, 0, 999999); if (fs !== null) out.fxSeed = Math.round(fs); }
  if (isObj(N.stats)){
    var st = {};
    if (isObj(N.stats.noise) && N.stats.noise.on !== false){
      st.noise = {on: true};
      setNum(st.noise, 'beta', N.stats.noise.beta, 1.5, 4);
      setNum(st.noise, 'octaves', N.stats.noise.octaves, 2, 10, true);
      setNum(st.noise, 'lacunarity', N.stats.noise.lacunarity, 1.5, 3);
      setNum(st.noise, 'roughVar', N.stats.noise.roughVar, 0, 1);
    }
    if (isObj(N.stats.place) && ['blue','cluster','matern'].indexOf(N.stats.place.mode) !== -1){
      st.place = {mode: N.stats.place.mode};
      setNum(st.place, 'clusterSize', N.stats.place.clusterSize, 2, 40, true);
      setNum(st.place, 'spread', N.stats.place.spread, 0.01, 0.3);
    }
    if (isObj(N.stats.size) && ['lognormal','powerlaw'].indexOf(N.stats.size.mode) !== -1){
      st.size = {mode: N.stats.size.mode};
      setNum(st.size, 'spread', N.stats.size.spread, 0.1, 1.5);
    }
    if (Object.keys(st).length){ out.stats = st; any = true; }
  }
  if (isObj(N.hand) && N.hand.on !== false){
    out.hand = {q: filterControls(window.NLHand.params, N.hand.q)};
    any = true;
  }
  if (isObj(N.fx)){
    var fx = {};
    NLFX.ORDER.forEach(function(id){
      var f = N.fx[id];
      if (!isObj(f) || f.on === false) return;
      /* Painterly can't paint from a reference image here: there is none */
      var x = {q: filterControls(NLFX[id].params, f.q, id === 'paint' ? ['source'] : null)};
      setNum(x, 'mix', f.mix, 0, 100, true);
      if (FX_BLENDS.indexOf(f.blend) !== -1) x.blend = f.blend;
      fx[id] = x;
    });
    if (Object.keys(fx).length){ out.fx = fx; any = true; }
  }
  if (isObj(N.phys) && window.NL.PHYS_MODELS && window.NL.PHYS_MODELS[N.phys.model]){
    out.phys = {model: N.phys.model, q: filterControls(window.NL.PHYS_MODELS[N.phys.model].params, N.phys.q)};
    if (typeof N.phys.setBg === 'boolean') out.phys.setBg = N.phys.setBg;
    any = true;
  }
  return any ? out : null;
}
/* Camera & Lens: a preset, optionally with a few of its settings changed.
   The aperture is an f-number (fstop); the camera takes the nearest stop. */
var CAM_NUMS = {focal: [8, 200, true], focus: [0, 100, true], exposure: [-2, 2, false], wb: [2500, 10000, true],
  iso: [100, 12800, true], distortion: [-100, 100, true], ca: [0, 100, true], vignette: [0, 100, true],
  soft: [0, 100, true], glare: [0, 100, true], stars: [0, 100, true], halation: [0, 100, true],
  grain: [0, 100, true], sharpen: [0, 100, true], detail: [0, 100, true]};
var CAM_OPTS = {projection: ['normal', 'fisheye', 'circular'], blades: ['round', 'hex', 'hept'],
  medium: ['digital', 'colour film', 'slide film', 'bw film'], depthFrom: ['auto', 'ground', 'point']};
function sanitizeCam(C, seed){
  if (!isObj(C) || !window._CAMERA || typeof window._CAMERA.presets !== 'function') return null;
  var presets = window._CAMERA.presets();
  if (!presets[C.preset]) return null;
  var out = {preset: C.preset};
  Object.keys(CAM_NUMS).forEach(function(k){ var r = CAM_NUMS[k]; setNum(out, k, C[k], r[0], r[1], r[2]); });
  if (out.exposure !== undefined) out.exposure = Math.round(out.exposure * 10) / 10;
  Object.keys(CAM_OPTS).forEach(function(k){ if (CAM_OPTS[k].indexOf(C[k]) !== -1) out[k] = C[k]; });
  if (typeof C.autofocus === 'boolean') out.autofocus = C.autofocus;
  var stops = window._CAMERA.fstops();
  /* snapped to the nearest real stop, so the recipe says what the lens did */
  var want = C.fstop == null || C.fstop === '' ? null : clampNum(C.fstop, stops[0], stops[stops.length - 1]);
  if (want !== null){
    out.fstop = stops.reduce(function(best, f){ return Math.abs(f - want) < Math.abs(best - want) ? f : best; }, stops[0]);
  } else if (C.fi != null && C.fi !== ''){ var fi = clampNum(C.fi, 0, stops.length - 1); if (fi !== null) out.fstop = stops[Math.round(fi)]; }
  out.seed = Math.round(clampNum(C.seed, 1, 999999) || seed);
  return out;
}

function sanitizePost(P){
  var out = [];
  if (!Array.isArray(P)) return out;
  P.slice(0, 3).forEach(function(step){
    if (!isObj(step)) return;
    if (isObj(step.hum)){
      var h = {};
      ['amt','wob','pre','edg','ink','dri','pap'].forEach(function(k){ setNum(h, k, step.hum[k], 0, 100, true); });
      out.push({hum: h});
    } else if (Array.isArray(step.curves)){
      var c = step.curves.slice(0, 6).filter(function(p){
        return Array.isArray(p) && ['rgb','r','g','b'].indexOf(p[0]) !== -1 && CURVE_PRESETS.indexOf(p[1]) !== -1;
      }).map(function(p){ return [p[0], p[1]]; });
      if (c.length) out.push({curves: c});
    } else if (isObj(step.nat)){
      var n = {}, g = step.nat.grain, j = step.nat.jitter, m = step.nat.multi;
      if (isObj(g)){
        n.grain = {};
        if (['film','paper','canvas','sand','linen'].indexOf(g.type) !== -1) n.grain.type = g.type;
        setNum(n.grain, 'amt', g.amt, 1, 100, true); setNum(n.grain, 'size', g.size, 1, 4);
        if (['overlay','soft-light','multiply','screen','color-dodge'].indexOf(g.blend) !== -1) n.grain.blend = g.blend;
        if (typeof g.mono === 'boolean') n.grain.mono = g.mono;
      }
      if (isObj(j)){
        n.jitter = {};
        setNum(n.jitter, 'amt', j.amt, 0, 15); setNum(n.jitter, 'color', j.color, 0, 20); setNum(n.jitter, 'width', j.width, 0, 40);
      }
      if (isObj(m)){
        n.multi = {};
        setNum(n.multi, 'passes', m.passes, 2, 8, true);
        if (['screen','overlay','soft-light','multiply','lighten','source-over'].indexOf(m.blend) !== -1) n.multi.blend = m.blend;
        setNum(n.multi, 'opacity', m.opacity, 5, 80, true); setNum(n.multi, 'seedDrift', m.seedDrift, 1, 50);
        setNum(n.multi, 'scaleDrift', m.scaleDrift, 0, 15); setNum(n.multi, 'rotDrift', m.rotDrift, 0, 10);
      }
      if (Object.keys(n).length) out.push({nat: n});
    }
  });
  return out;
}

/* ── Rendering and capture ───────────────────────────────────── */
async function renderRecipe(spec, title){
  if (!window._examples || typeof window._examples.recreate !== 'function') throw new Error('the renderer did not load');
  var ok = await window._examples.recreate({title: title || 'Autonomous Mode', spec: JSON.parse(JSON.stringify(spec))});
  if (!ok) throw new Error('NeoLeo could not render that recipe');
  return true;
}
function exportCanvas(){
  if (typeof window._buildExportCanvas === 'function') return window._buildExportCanvas();
  return $('cv');
}
function scaled(src, max){
  var sc = Math.min(1, max / Math.max(src.width, src.height));
  var c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(src.width * sc)); c.height = Math.max(1, Math.round(src.height * sc));
  var g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height);
  g.drawImage(src, 0, 0, c.width, c.height);
  return c;
}
function canvasToBlob(c, type, q){
  return new Promise(function(res){ c.toBlob(function(b){ res(b); }, type, q); });
}

/* ── Server ──────────────────────────────────────────────────── */
function serverErr(code, message){ var e = new Error(message); e.code = code; return e; }
function connected(){
  return typeof window._autoTransport === 'function' || !!window.NeoLeoAutoCore;
}
function ownKey(){ return ''; }   // nobody brings a key since 2026-12-19

/* ── ATTAP (2026-12-19) ─────────────────────────────────────────
   Autonomous Mode used to run on NeoLeo's own function with a shared Anthropic key, limited per visitor per day, or
   on a key the reader pasted in. Now the browser builds the same prompts (js/ai/autonomous-core.js, compiled from
   supabase/functions/neoleo-autonomous/core.ts) and sends each call to ATTAP's agent-ai with the reader's ATTAP
   sign-in, which runs it on ATTAP's key and charges their ATTAP credits for what it actually cost. */
var AI_URL = 'https://isvynbauejdsqppzacgx.supabase.co/functions/v1/agent-ai/v1/messages';
var LS_COST = 'neoleo.autonomous.cost';
var TYPICAL_CALL_CREDITS = 18;          // a plan or a critique with Claude Opus 5.5, before any have been measured here
function callCredits(){
  try { var a = JSON.parse(localStorage.getItem(LS_COST) || '[]'); if (a.length) return a.reduce(function(n, x){ return n + x; }, 0) / a.length; } catch (e){}
  return TYPICAL_CALL_CREDITS;
}
function noteCost(u){
  if (!u) return;
  var usd = ((u.input_tokens||0)*4 + (u.cache_creation_input_tokens||0)*5 + (u.cache_read_input_tokens||0)*0.4 + (u.output_tokens||0)*20) / 1e6;
  try { var a = JSON.parse(localStorage.getItem(LS_COST) || '[]'); a.push(usd * 140); localStorage.setItem(LS_COST, JSON.stringify(a.slice(-8))); } catch (e){}
}
function runCredits(rounds){ return Math.max(1, Math.round(callCredits() * (1 + rounds))); }
async function askAttap(phase, content, signal){
  var core = window.NeoLeoAutoCore;
  var token = window.ATTAP && window.ATTAP.token ? await window.ATTAP.token() : null;
  if (!token) throw serverErr('signed_out', 'Please sign in with your ATTAP account to use Autonomous Mode.');
  for (var attempt = 0; attempt < 2; attempt++){
    var extra = attempt ? [{type: 'text', text: 'Reply with the JSON object only.'}] : [];
    var res;
    try {
      res = await fetch(AI_URL, {method: 'POST', signal: signal, headers: {
        'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token, 'x-attap-agent': 'neoleo',
        'x-attap-job': 'auto-' + phase, 'anthropic-version': '2023-06-01', 'anthropic-beta': 'server-side-fallback-2026-07-01'
      }, body: JSON.stringify({
        model: core.MODEL, max_tokens: 16000, fallbacks: 'default', output_config: {effort: 'medium'},
        system: [{type: 'text', text: core.SYSTEM_PROMPT, cache_control: {type: 'ephemeral'}}],
        messages: [{role: 'user', content: content.concat(extra)}]
      })});
    } catch (e){
      if (e && e.name === 'AbortError') throw e;
      throw serverErr('network', 'Could not reach ATTAP. Check your connection.');
    }
    var data = null;
    try { data = await res.json(); } catch (e){ /* not JSON */ }
    try { window.ATTAP && window.ATTAP.refreshCredits && window.ATTAP.refreshCredits(); } catch (e){}
    var msg = data && data.error && data.error.message;
    if (res.status === 401) throw serverErr('signed_out', msg || 'Your ATTAP sign-in has ended. Sign in again.');
    if (res.status === 402) throw serverErr('credits', msg || 'You’re out of ATTAP credits. Top up on attap.ai to keep going.');
    if (res.status === 429 || res.status === 529) throw serverErr('busy', 'Claude is busy right now. Try again in a minute.');
    if (!res.ok || !data) throw serverErr('model_error', 'Claude returned an error (' + res.status + '). Try again.');
    noteCost(data.usage);
    if (data.stop_reason === 'refusal') throw serverErr('refusal', 'Claude declined this goal. Try describing it differently.');
    var text = (data.content || []).map(function(b){ return b.type === 'text' ? b.text : ''; }).join('');
    var json = core.parseJsonObject(text);
    if (json) return json;
  }
  throw serverErr('model_error', 'Claude’s reply could not be read. Try again.');
}
async function localCall(phase, payload, signal){
  var core = window.NeoLeoAutoCore;
  if (!core) throw serverErr('not_configured', 'Autonomous Mode did not load. Reload the page.');
  if (phase === 'status') return {ok: true, shared: {enabled: true}, maxRounds: core.MAX_ROUNDS, admin: false};
  if (phase === 'admin') throw serverErr('forbidden', 'There is no admin panel any more: Autonomous Mode is paid for in ATTAP credits.');
  try {
    if (phase === 'plan'){
      var p = core.readPlan(payload);
      var out = core.shapePlan(await askAttap('plan', [{type: 'text', text: core.planText(p)}], signal));
      if (!out) throw serverErr('model_error', 'Claude’s first recipe was incomplete. Try again.');
      return Object.assign({ok: true, run: null}, out);
    }
    if (phase === 'critique'){
      var c = core.readCritique(payload);
      var outc = core.shapeCritique(await askAttap('critique', [
        {type: 'image', source: {type: 'base64', media_type: 'image/jpeg', data: c.image}},
        {type: 'text', text: core.critiqueText(c)}
      ], signal), c.round >= c.rounds);
      if (!outc) throw serverErr('model_error', 'Claude’s critique was incomplete. Try again.');
      return Object.assign({ok: true}, outc);
    }
  } catch (e){
    if (e instanceof core.BadRequest) throw serverErr('bad_request', e.message);
    throw e;
  }
  throw serverErr('bad_request', 'Unknown phase.');
}
function abortErr(){ var e = new Error('Stopped.'); e.name = 'AbortError'; return e; }
/* Settles as soon as Stop is pressed, whether or not the request itself can be cancelled. */
function withAbort(p, signal){
  if (!signal) return p;
  return new Promise(function(res, rej){
    if (signal.aborted){ rej(abortErr()); return; }
    function onAbort(){ rej(abortErr()); }
    signal.addEventListener('abort', onAbort, {once: true});
    p.then(function(v){ signal.removeEventListener('abort', onAbort); res(v); },
           function(e){ signal.removeEventListener('abort', onAbort); rej(e); });
  });
}
async function call(phase, body, signal, extraHeaders){
  var payload = Object.assign({phase: phase}, body || {});
  if (typeof window._autoTransport === 'function'){
    var r = await withAbort(Promise.resolve(window._autoTransport(phase, payload, {ownKey: !!ownKey()})), signal);
    if (!r || r.ok === false) throw serverErr((r && r.error) || 'server_error', (r && r.message) || 'The server did not answer.');
    return r;
  }
  return withAbort(localCall(phase, payload, signal), signal);
  var cfg = window.NEOLEO_AUTONOMOUS || {};
  if (!cfg.url) throw serverErr('not_configured', 'Autonomous Mode is not connected to its server yet.');
  var headers = {'Content-Type': 'application/json'};
  if (cfg.key) headers.apikey = cfg.key;
  var k = ownKey();
  if (k && phase !== 'status' && phase !== 'admin') headers['x-neoleo-user-key'] = k;
  Object.assign(headers, extraHeaders || {});
  var res;
  try {
    res = await fetch(cfg.url, {method: 'POST', headers: headers, body: JSON.stringify(payload), signal: signal});
  } catch (e){
    if (e && e.name === 'AbortError') throw e;
    throw serverErr('network', 'Could not reach the Autonomous Mode server. Check your connection.');
  }
  var data = null;
  try { data = await res.json(); } catch (e){ /* not JSON */ }
  if (!data || data.ok === false || !res.ok){
    throw serverErr((data && data.error) || 'server_error', (data && data.message) || ('The server answered ' + res.status + '.'));
  }
  return data;
}
/* One automatic retry for passing trouble, so a run needs no attention. */
async function callRetry(phase, body){
  try { return await call(phase, body, S.abort && S.abort.signal); }
  catch (e){
    if (e.name === 'AbortError' || ['busy','model_error','network','server_error'].indexOf(e.code) === -1) throw e;
    hudLog('Retrying after a hiccup: ' + e.message, 'warn');
    await sleep(e.code === 'busy' ? 20000 : 4000);
    if (S.stopped) throw abortErr();
    return call(phase, body, S.abort && S.abort.signal);
  }
}

/* ── Styles ──────────────────────────────────────────────────── */
var CSS = [
  '.au-ov{position:fixed;inset:0;z-index:10050;background:rgba(0,0,0,.72);display:none;align-items:center;justify-content:center;padding:16px;}',
  '.au-ov.open{display:flex;}',
  '.au-box{background:#151022;color:#fff;border:1px solid rgba(199,155,255,.45);border-radius:10px;box-shadow:0 20px 70px rgba(0,0,0,.8);width:min(560px,96vw);max-height:92vh;overflow:auto;font-size:14px;line-height:1.5;}',
  '.au-box.wide{width:min(980px,96vw);}',
  '.au-head{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:14px 18px;border-bottom:1px solid rgba(255,255,255,.12);position:sticky;top:0;background:#151022;z-index:1;}',
  '.au-head h2{margin:0;font-size:18px;font-weight:700;letter-spacing:.02em;color:#fff;}',
  '.au-x{background:none;border:1px solid rgba(255,255,255,.3);color:#fff;font-size:16px;width:34px;height:34px;border-radius:6px;cursor:pointer;flex-shrink:0;}',
  '.au-body{padding:16px 18px;}',
  '.au-p{margin:0 0 12px;color:#fff;font-size:14px;}',
  '.au-lbl{display:block;font-weight:700;margin:14px 0 6px;font-size:13px;color:#fff;}',
  '.au-ta{width:100%;box-sizing:border-box;background:#0b0814;color:#fff;border:1px solid rgba(255,255,255,.28);border-radius:6px;padding:10px;font:16px/1.4 inherit;font-family:inherit;resize:vertical;}',
  '.au-ta:focus,.au-in:focus,.au-sel:focus{outline:2px solid #c79bff;outline-offset:1px;}',
  '.au-in{width:100%;box-sizing:border-box;background:#0b0814;color:#fff;border:1px solid rgba(255,255,255,.28);border-radius:6px;padding:9px 10px;font-size:16px;font-family:inherit;}',
  '.au-sel{background:#0b0814;color:#fff;border:1px solid rgba(255,255,255,.28);border-radius:6px;padding:8px;font-size:16px;font-family:inherit;}',
  '.au-chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px;}',
  '.au-chip{background:rgba(199,155,255,.12);border:1px solid rgba(199,155,255,.4);color:#fff;border-radius:14px;padding:5px 10px;font-size:12px;cursor:pointer;font-family:inherit;}',
  '.au-row{display:flex;gap:14px;flex-wrap:wrap;align-items:flex-end;}',
  '.au-row > div{flex:1;min-width:160px;}',
  '.au-note{font-size:12px;color:#fff;opacity:.9;margin-top:6px;}',
  '.au-keybox{margin-top:14px;padding:12px;border:1px solid rgba(255,255,255,.16);border-radius:8px;background:rgba(255,255,255,.03);}',
  '.au-keystate{font-size:13px;color:#fff;}',
  '.au-keystate b{color:#d9c2ff;}',
  '.au-check{display:flex;align-items:center;gap:8px;font-size:13px;margin-top:8px;color:#fff;}',
  '.au-check input{width:18px;height:18px;}',
  '.au-btns{display:flex;flex-wrap:wrap;gap:8px;margin-top:16px;}',
  '.au-btn{background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.3);color:#fff;border-radius:6px;padding:9px 14px;font-size:13px;font-weight:600;cursor:pointer;font-family:inherit;min-height:38px;}',
  '.au-btn:hover{background:rgba(255,255,255,.12);}',
  '.au-btn:disabled{opacity:.45;cursor:not-allowed;}',
  '.au-btn.primary{background:#6a2fb0;border-color:#c79bff;}',
  '.au-btn.primary:hover{background:#7d3dcc;}',
  '.au-btn.danger{border-color:#ff8a8a;}',
  '.au-btn:focus-visible,.au-x:focus-visible,.au-chip:focus-visible{outline:2px solid #c79bff;outline-offset:2px;}',
  '.au-msg{margin-top:10px;font-size:13px;min-height:18px;color:#fff;}',
  '.au-msg.err{color:#ffb3b3;}',
  '.au-msg.ok{color:#b8f5d8;}',
  'details.au-admin{margin-top:16px;border-top:1px solid rgba(255,255,255,.12);padding-top:10px;}',
  'details.au-admin summary{cursor:pointer;font-size:13px;font-weight:700;}',
  /* Run panel (above NeoLeo's panel toggle, z-index 9999) */
  '#au-shield{position:fixed;inset:0;z-index:10030;background:rgba(0,0,0,.08);display:none;cursor:progress;}',
  '#au-shield.open{display:block;}',
  '#au-run{position:fixed;z-index:10040;right:18px;bottom:18px;width:min(380px,calc(100vw - 36px));max-height:min(78vh,640px);display:none;flex-direction:column;background:#151022;color:#fff;border:1px solid rgba(199,155,255,.5);border-radius:10px;box-shadow:0 14px 50px rgba(0,0,0,.8);font-size:13px;line-height:1.45;}',
  '#au-run.open{display:flex;}',
  '#au-run .au-head{padding:10px 14px;}',
  '#au-run .au-head h2{font-size:15px;}',
  '#au-runtime{font-size:12px;color:#fff;opacity:.85;font-variant-numeric:tabular-nums;}',
  '#au-now{padding:10px 14px;border-bottom:1px solid rgba(255,255,255,.1);display:flex;gap:10px;align-items:flex-start;}',
  '.au-spin{width:16px;height:16px;border:2px solid rgba(199,155,255,.35);border-top-color:#c79bff;border-radius:50%;animation:au-spin .9s linear infinite;flex-shrink:0;margin-top:2px;}',
  '@keyframes au-spin{to{transform:rotate(360deg);}}',
  '@media (prefers-reduced-motion: reduce){.au-spin{animation:none;}}',
  '#au-log{padding:8px 14px;overflow:auto;flex:1;}',
  '.au-li{margin:0 0 8px;font-size:12px;color:#fff;}',
  '.au-li.warn{color:#ffd9a8;}',
  '.au-li b{color:#d9c2ff;}',
  '.au-thumbs{display:flex;gap:8px;padding:8px 14px;overflow-x:auto;border-top:1px solid rgba(255,255,255,.1);}',
  '.au-th{flex-shrink:0;text-align:center;font-size:12px;color:#fff;}',
  '.au-th img{display:block;width:64px;height:64px;object-fit:cover;border-radius:4px;border:1px solid rgba(255,255,255,.25);}',
  '.au-th.best img{border:2px solid #c79bff;}',
  '#au-run .au-foot{padding:10px 14px;border-top:1px solid rgba(255,255,255,.1);display:flex;justify-content:flex-end;}',
  /* Result */
  '.au-res{display:grid;grid-template-columns:minmax(0,1.35fr) minmax(0,1fr);gap:18px;}',
  '@media (max-width:760px){.au-res{grid-template-columns:1fr;}}',
  '.au-img{width:100%;max-height:70vh;object-fit:contain;background:#000;border-radius:6px;display:block;}',
  '.au-title{font-size:22px;font-weight:700;margin:0 0 8px;color:#fff;line-height:1.25;}',
  '.au-statement{font-size:14px;margin:0 0 12px;color:#fff;}',
  '.au-goal{font-size:13px;margin:0 0 10px;color:#fff;border-left:3px solid #c79bff;padding-left:10px;}',
  '.au-meta{font-size:12px;color:#fff;opacity:.9;margin:0 0 12px;}',
  '.au-group{margin-top:12px;}',
  '.au-group h3{font-size:12px;letter-spacing:.08em;text-transform:uppercase;margin:0 0 6px;color:#fff;}',
  '.au-group .au-btns{margin-top:0;}',
  '.au-strip{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px;}'
].join('\n');
function injectCss(){
  if ($('au-css')) return;
  var st = el('style', {id: 'au-css'});
  st.textContent = CSS;
  document.head.appendChild(st);
}

/* ── State ───────────────────────────────────────────────────── */
var S = {running: false, stopped: false, abort: null, attempts: [], status: null, t0: 0, timer: null};

/* ── Setup dialog ────────────────────────────────────────────── */
var setup = null;
function buildSetup(){
  if (setup) return setup;
  injectCss();
  var adminWanted = /admin/.test(location.hash + location.search);
  var remember = localStorage.getItem(LS_REMEMBER) === '1';
  /* Only a key the visitor chose to remember is filled in: a key is used
     (and billed) only when they have put it here themselves. */
  var savedKey = remember ? (localStorage.getItem(LS_KEY) || '') : '';

  setup = el('div', {class: 'au-ov', id: 'au-setup', onclick: function(e){ if (e.target === setup) closeSetup(); }}, [
    el('div', {class: 'au-box', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'au-setup-h'}, [
      el('div', {class: 'au-head'}, [
        el('h2', {id: 'au-setup-h', text: '✺ Autonomous Mode'}),
        el('button', {class: 'au-x', 'aria-label': 'Close', text: '×', onclick: closeSetup})
      ]),
      el('div', {class: 'au-body'}, [
        el('p', {class: 'au-p', text: 'Describe what you want a work of art to be. NeoLeo’s AI artist picks the engines, colours and finishes, renders the image, looks at it and refines it on its own until the Work is finished. You don’t need to do anything once it starts.'}),
        el('label', {class: 'au-lbl', for: 'au-goal', text: 'Goal'}),
        el('textarea', {class: 'au-ta', id: 'au-goal', rows: '3', maxlength: '1200', placeholder: 'e.g. The hush of a forest the morning after snow'}),
        el('div', {class: 'au-chips', id: 'au-chips'}),
        el('label', {class: 'au-lbl', for: 'au-instr', text: 'Instructions (optional)'}),
        el('textarea', {class: 'au-ta', id: 'au-instr', rows: '2', maxlength: '1200', placeholder: 'Anything it must or mustn’t do, e.g. warm colours only, use the Nature Physics engines, keep it minimal'}),
        el('div', {class: 'au-row', style: 'margin-top:6px'}, [
          el('div', {}, [
            el('label', {class: 'au-lbl', for: 'au-shape', text: 'Canvas shape'}),
            el('select', {class: 'au-sel', id: 'au-shape'}, [
              el('option', {value: 'auto', text: 'Let NeoLeo choose'}),
              el('option', {value: 'square', text: 'Square'}),
              el('option', {value: 'portrait', text: 'Portrait'}),
              el('option', {value: 'landscape', text: 'Landscape'})
            ])
          ]),
          el('div', {}, [
            el('label', {class: 'au-lbl', for: 'au-rounds', text: 'Refinement rounds'}),
            el('select', {class: 'au-sel', id: 'au-rounds'})
          ])
        ]),
        el('div', {class: 'au-note', text: 'More rounds let it look at its work and improve it more times. Each round takes about half a minute to a minute.'}),
        el('div', {class: 'au-keybox'}, [
          el('div', {class: 'au-keystate', id: 'au-keystate', text: ''})
        ]),
        el('div', {class: 'au-btns'}, [
          el('button', {class: 'au-btn primary', id: 'au-start', text: 'Start Autonomous Mode', onclick: start}),
          el('button', {class: 'au-btn', text: 'Cancel', onclick: closeSetup})
        ]),
        el('div', {class: 'au-msg', id: 'au-setup-msg', role: 'status', 'aria-live': 'polite'}),
        adminWanted ? buildAdmin() : null
      ])
    ])
  ]);
  document.body.appendChild(setup);
  // A key saved by an older version is no longer used: forget it.
  try { localStorage.removeItem(LS_KEY); localStorage.removeItem(LS_REMEMBER); } catch (e){}
  $('au-rounds').addEventListener('change', showPrice);
  EXAMPLE_GOALS.forEach(function(g){
    $('au-chips').appendChild(el('button', {class: 'au-chip', type: 'button', text: g, onclick: function(){ $('au-goal').value = g; $('au-goal').focus(); updateStart(); }}));
  });
  setRounds(5);
  $('au-goal').addEventListener('input', updateStart);
  $('au-goal').addEventListener('keydown', function(e){ if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) start(); });
  return setup;
}
function setRounds(max){
  var sel = $('au-rounds'), cur = +(sel.value || 3);
  sel.innerHTML = '';
  for (var i = 1; i <= max; i++) sel.appendChild(el('option', {value: String(i), text: i + (i === 1 ? ' round' : ' rounds')}));
  sel.value = String(Math.min(cur, max));
}
function setMsg(id, text, cls){ var m = $(id); if (m){ m.textContent = text || ''; m.className = 'au-msg' + (cls ? ' ' + cls : ''); } }

function sharedUsable(){ return true; }
/* The price, said before Start: one plan plus one critique a round, each priced from this device's last runs. */
function showPrice(){
  var ks = $('au-keystate');
  if (!ks) return;
  var r = +($('au-rounds').value || 3), n = runCredits(r);
  ks.innerHTML = '';
  ks.appendChild(document.createTextNode('Paid in your ATTAP credits with Claude Opus 5.5: '));
  ks.appendChild(el('b', {text: 'about ' + n + ' credits for ' + r + (r === 1 ? ' round' : ' rounds')}));
  ks.appendChild(document.createTextNode(' (1 credit = 1¢). You’re charged what each step actually uses; stopping early costs less.'));
}
function updateStart(){
  var b = $('au-start');
  if (!b) return;
  var canPay = !!ownKey() || sharedUsable();
  b.disabled = S.running || !connected() || !$('au-goal').value.trim() || (!!S.status && !canPay);
}
async function refreshStatus(){
  var ks = $('au-keystate');
  if (!connected()){
    ks.textContent = 'Autonomous Mode is not connected to its server yet, so it can’t run on this copy of NeoLeo.';
    updateStart();
    return;
  }
  try {
    S.status = await call('status', {});
    if (S.status.maxRounds) setRounds(Math.max(1, Math.min(5, S.status.maxRounds)));
    showPrice();
  } catch (e){
    S.status = null;
    ks.textContent = e.message;
  }
  updateStart();
}
function openSetup(){
  if (S.running){ $('au-run').classList.add('open'); return; }
  buildSetup();
  setup.classList.add('open');
  setMsg('au-setup-msg', '');
  refreshStatus();
  updateStart();
  setTimeout(function(){ $('au-goal').focus(); }, 30);
}
function closeSetup(){ if (setup) setup.classList.remove('open'); }

/* ── Admin (shown when the URL contains "admin") ─────────────── */
/* Password protected: nothing here is shown or changed until the server
   accepts the admin password (the NEOLEO_ADMIN_TOKEN secret), and the
   server locks admin access after repeated wrong passwords. */
function buildAdmin(){
  var box = el('details', {class: 'au-admin'}, [
    el('summary', {text: 'Admin'}),
    el('div', {id: 'au-admlogin'}, [
      el('label', {class: 'au-lbl', for: 'au-admtok', text: 'Admin password'}),
      el('input', {class: 'au-in', id: 'au-admtok', type: 'password', autocomplete: 'current-password',
        onkeydown: function(e){ if (e.key === 'Enter'){ e.preventDefault(); admin({}); } }}),
      el('div', {class: 'au-btns'}, [el('button', {class: 'au-btn', text: 'Unlock', onclick: function(){ admin({}); }})])
    ]),
    el('div', {id: 'au-admpanel', style: 'display:none'}, [
      el('div', {class: 'au-keystate', id: 'au-admstate', style: 'margin-top:10px'}),
      el('div', {class: 'au-btns'}, [el('button', {class: 'au-btn danger', id: 'au-admtoggle', onclick: function(){
        admin({sharedKeyEnabled: !(S.admin && S.admin.sharedKeyEnabled)});
      }})]),
      el('div', {class: 'au-row'}, [
        el('div', {}, [el('label', {class: 'au-lbl', for: 'au-admper', text: 'Free runs per visitor per day'}), el('input', {class: 'au-in', id: 'au-admper', type: 'number', min: '0', max: '1000'})]),
        el('div', {}, [el('label', {class: 'au-lbl', for: 'au-admglob', text: 'Free runs per day, all visitors'}), el('input', {class: 'au-in', id: 'au-admglob', type: 'number', min: '0', max: '100000'})])
      ]),
      el('div', {class: 'au-btns'}, [
        el('button', {class: 'au-btn', text: 'Save limits', onclick: function(){
          admin({perVisitorDaily: $('au-admper').value, globalDaily: $('au-admglob').value});
        }}),
        el('button', {class: 'au-btn', text: 'Lock', onclick: function(){ adminLock('Locked.'); }})
      ])
    ]),
    el('div', {class: 'au-msg', id: 'au-admmsg', role: 'status'})
  ]);
  // Stay unlocked for the rest of this browser tab's session.
  if (sessionStorage.getItem(SS_ADMIN)){ box.open = true; setTimeout(function(){ admin({}); }, 0); }
  return box;
}
function adminLock(msg, cls){
  sessionStorage.removeItem(SS_ADMIN);
  S.admin = null;
  if ($('au-admtok')) $('au-admtok').value = '';
  if ($('au-admpanel')) $('au-admpanel').style.display = 'none';
  if ($('au-admlogin')) $('au-admlogin').style.display = '';
  setMsg('au-admmsg', msg || '', cls);
}
async function admin(change){
  var tok = ($('au-admtok').value || '').trim() || sessionStorage.getItem(SS_ADMIN) || '';
  if (!tok){ setMsg('au-admmsg', 'Enter the admin password.', 'err'); return; }
  var changing = Object.keys(change || {}).length > 0;
  setMsg('au-admmsg', changing ? 'Saving…' : 'Checking…');
  try {
    var r = await call('admin', change, null, {'x-neoleo-admin': tok});
    sessionStorage.setItem(SS_ADMIN, tok);
    $('au-admtok').value = '';
    $('au-admlogin').style.display = 'none';
    S.admin = r;
    $('au-admpanel').style.display = '';
    $('au-admstate').textContent = 'Shared key is ' + (r.sharedKeyEnabled ? 'ON' : 'OFF (visitors must bring their own key)') +
      (r.keyConfigured ? '' : '. Note: no ANTHROPIC_API_KEY secret is set on the server.') +
      '. Today (UTC): ' + r.today.runs + ' runs, ' + r.today.calls + ' calls to Claude, ' + r.today.visitors + ' visitors.';
    $('au-admtoggle').textContent = r.sharedKeyEnabled ? 'Switch the shared key OFF' : 'Switch the shared key ON';
    $('au-admper').value = r.perVisitorDaily;
    $('au-admglob').value = r.globalDaily;
    setMsg('au-admmsg', changing ? 'Saved. The new settings are live for everyone.' : 'Unlocked.', 'ok');
    refreshStatus();
  } catch (e){
    if (e.code === 'wrong_password' || e.code === 'locked' || e.code === 'forbidden') adminLock(e.message, 'err');
    else setMsg('au-admmsg', e.message, 'err');
  }
}

/* ── Run panel ───────────────────────────────────────────────── */
function buildRun(){
  if ($('au-run')) return;
  injectCss();
  document.body.appendChild(el('div', {id: 'au-shield', title: 'Autonomous Mode is working. Use Stop to end it.'}));
  document.body.appendChild(el('div', {id: 'au-run', role: 'dialog', 'aria-labelledby': 'au-run-h'}, [
    el('div', {class: 'au-head'}, [
      el('h2', {id: 'au-run-h', text: '✺ Autonomous Mode'}),
      el('span', {id: 'au-runtime', text: '0:00'})
    ]),
    el('div', {id: 'au-now'}, [el('div', {class: 'au-spin'}), el('div', {id: 'au-nowtext', role: 'status', 'aria-live': 'polite'})]),
    el('div', {id: 'au-log'}),
    el('div', {class: 'au-thumbs', id: 'au-thumbs'}),
    el('div', {class: 'au-foot'}, [el('button', {class: 'au-btn danger', id: 'au-stop', text: 'Stop', onclick: stop})])
  ]));
}
function hudNow(t){ var n = $('au-nowtext'); if (n) n.textContent = t; }
function hudLog(html, cls){
  var log = $('au-log');
  if (!log) return;
  var li = el('div', {class: 'au-li' + (cls ? ' ' + cls : '')});
  li.innerHTML = html;
  log.appendChild(li);
  log.scrollTop = log.scrollHeight;
}
function esc(s){ return String(s == null ? '' : s).replace(/[&<>"]/g, function(c){ return {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]; }); }
function hudThumbs(){
  var box = $('au-thumbs');
  if (!box) return;
  box.innerHTML = '';
  var best = bestAttempt();
  S.attempts.forEach(function(a){
    box.appendChild(el('div', {class: 'au-th' + (a === best && a.score != null ? ' best' : '')}, [
      el('img', {src: a.thumb, alt: 'Round ' + a.round}),
      el('div', {text: a.score == null ? 'R' + a.round : a.score + '/10'})
    ]));
  });
}
function bestAttempt(){
  var best = null;
  S.attempts.forEach(function(a){
    if (!best) best = a;
    else if ((a.score == null ? -1 : a.score) >= (best.score == null ? -1 : best.score)) best = a;
  });
  return best;
}

/* ── The run ─────────────────────────────────────────────────── */
function start(){
  if (S.running) return;
  var goal = $('au-goal').value.trim();
  if (!goal){ setMsg('au-setup-msg', 'Write a goal first.', 'err'); return; }
  var job = {goal: goal, instructions: $('au-instr').value.trim(), shape: $('au-shape').value, rounds: +$('au-rounds').value || 3};
  closeSetup();
  run(job);
}
function stop(){
  if (!S.running) return;
  S.stopped = true;
  if (S.abort) S.abort.abort();
  hudNow('Stopping…');
}

async function run(job){
  buildRun();
  S.running = true; S.stopped = false; S.attempts = []; S.job = job;
  S.abort = new AbortController();
  $('au-log').innerHTML = ''; hudThumbs();
  $('au-run').classList.add('open'); $('au-shield').classList.add('open');
  $('au-stop').disabled = false;
  S.t0 = Date.now();
  S.timer = setInterval(function(){ var t = $('au-runtime'); if (t) t.textContent = fmtTime(Date.now() - S.t0); }, 500);
  hudLog('<b>Goal:</b> ' + esc(job.goal));
  if (typeof window.genUndoPush === 'function') window.genUndoPush();

  var history = [], runId = null, error = null;
  try {
    hudNow('Claude is reading your goal and planning the first image…');
    var plan = await callRetry('plan', job);
    runId = plan.run || null;
    hudLog('<b>Plan: ' + esc(plan.title) + '.</b> ' + esc(plan.concept));
    var recipe = plan.recipe, title = plan.title, statement = plan.concept;

    for (var round = 1; round <= job.rounds; round++){
      if (S.stopped) break;
      var spec;
      try { spec = sanitize(recipe); }
      catch (e){ hudLog('Round ' + round + ' recipe could not be used: ' + esc(e.message), 'warn'); if (!S.attempts.length) throw e; break; }
      hudNow('Rendering round ' + round + ' of ' + job.rounds + ' (' + ((window.ENAMES || {})[spec.engine] || spec.engine) + ')…');
      await renderRecipe(spec, title);
      if (S.stopped && !S.attempts.length) break;
      var full = exportCanvas();
      var look = scaled(full, 1024);
      var att = {round: round, spec: spec, title: title, statement: statement, score: null, critique: '',
                 thumb: scaled(full, 160).toDataURL('image/jpeg', 0.8)};
      S.attempts.push(att); hudThumbs();
      if (S.stopped) break;

      hudNow('Claude is looking at round ' + round + ' and judging it…');
      var image = look.toDataURL('image/jpeg', 0.85).split(',')[1];
      var cr;
      try {
        cr = await callRetry('critique', Object.assign({}, job, {round: round, recipe: spec, image: image, history: history, run: runId}));
      } catch (e){
        if (e.name === 'AbortError' || S.stopped) break;
        hudLog('Could not get a critique of round ' + round + ': ' + esc(e.message), 'warn');
        break;
      }
      att.score = cr.score; att.critique = cr.critique;
      att.title = cr.title || title; att.statement = cr.statement || statement;
      history.push({round: round, score: cr.score, critique: cr.critique});
      hudThumbs();
      hudLog('<b>Round ' + round + ': ' + cr.score + '/10.</b> ' + esc(cr.critique));
      if (cr.done || !cr.recipe){ if (round < job.rounds) hudLog('Claude is satisfied with this one.'); break; }
      recipe = cr.recipe; title = cr.title || title;
    }
  } catch (e){
    error = e;
  }

  var best = bestAttempt();
  try {
    if (best && best !== S.attempts[S.attempts.length - 1]){
      hudNow('Bringing back the best round (round ' + best.round + ')…');
      await renderRecipe(best.spec, best.title);
    }
  } catch (e){ /* the last render stays on the canvas */ }

  clearInterval(S.timer);
  S.running = false;
  $('au-shield').classList.remove('open');
  $('au-stop').disabled = true;

  if (!best){
    var msg = error ? (error.name === 'AbortError' ? 'Stopped.' : error.message) : 'Stopped.';
    hudNow(msg);
    hudLog(esc(msg), 'warn');
    setTimeout(function(){ $('au-run').classList.remove('open'); }, error && error.name !== 'AbortError' ? 8000 : 1500);
    if (error && error.name !== 'AbortError'){
      openSetup();
      setMsg('au-setup-msg', msg, 'err');
    }
    return;
  }
  hudNow(S.stopped ? 'Stopped. Showing the best image so far.' : 'Finished in ' + fmtTime(Date.now() - S.t0) + '.');
  if (error && error.name !== 'AbortError') hudLog(esc(error.message), 'warn');
  $('au-run').classList.remove('open');
  info('Autonomous Mode finished: ' + best.title + ' (its settings are left in NeoLeo for you to keep editing)');
  showResult({title: best.title, statement: best.statement, goal: job.goal, spec: best.spec, score: best.score,
              rounds: S.attempts.length, attempts: S.attempts.slice()}, {stopped: S.stopped});
}

/* ── Result modal ────────────────────────────────────────────── */
var result = null, current = null;
function buildResult(){
  if (result) return;
  injectCss();
  result = el('div', {class: 'au-ov', id: 'au-result', onclick: function(e){ if (e.target === result) closeResult(); }}, [
    el('div', {class: 'au-box wide', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'au-rtitle'}, [
      el('div', {class: 'au-head'}, [
        el('h2', {id: 'au-rhead', text: 'Your Work'}),
        el('button', {class: 'au-x', 'aria-label': 'Close', text: '×', onclick: closeResult})
      ]),
      el('div', {class: 'au-body au-res'}, [
        el('div', {}, [el('img', {class: 'au-img', id: 'au-rimg', alt: ''})]),
        el('div', {}, [
          el('h3', {class: 'au-title', id: 'au-rtitle', tabindex: '-1'}),
          el('p', {class: 'au-statement', id: 'au-rstatement'}),
          el('p', {class: 'au-goal', id: 'au-rgoal'}),
          el('p', {class: 'au-meta', id: 'au-rmeta'}),
          el('div', {class: 'au-group'}, [
            el('h3', {text: 'Save'}),
            el('div', {class: 'au-btns'}, [
              el('button', {class: 'au-btn primary', text: 'Save PNG', onclick: function(){ saveImage('png'); }}),
              el('button', {class: 'au-btn', text: 'Save JPEG', onclick: function(){ saveImage('jpeg'); }}),
              el('button', {class: 'au-btn', id: 'au-rgal', text: 'Add to My Gallery', onclick: addToGallery}),
              el('button', {class: 'au-btn', text: 'Save recipe', onclick: saveRecipe})
            ])
          ]),
          el('div', {class: 'au-group'}, [
            el('h3', {text: 'Share'}),
            el('div', {class: 'au-btns'}, [
              el('button', {class: 'au-btn primary', id: 'au-rshare', text: 'Share…', onclick: shareNative}),
              el('button', {class: 'au-btn', text: 'Copy link', onclick: copyLink}),
              el('button', {class: 'au-btn', id: 'au-rcopyimg', text: 'Copy image', onclick: copyImage}),
              el('button', {class: 'au-btn', text: 'Post on X', onclick: function(){ shareTo('x'); }}),
              el('button', {class: 'au-btn', text: 'Facebook', onclick: function(){ shareTo('fb'); }}),
              el('button', {class: 'au-btn', text: 'Email', onclick: function(){ shareTo('mail'); }})
            ])
          ]),
          el('div', {class: 'au-msg', id: 'au-rmsg', role: 'status', 'aria-live': 'polite'}),
          el('div', {class: 'au-strip', id: 'au-rstrip'}),
          el('div', {class: 'au-btns'}, [
            el('button', {class: 'au-btn', text: 'Keep editing in NeoLeo', onclick: closeResult}),
            el('button', {class: 'au-btn', text: 'New Autonomous run', onclick: function(){ closeResult(); openSetup(); }})
          ])
        ])
      ])
    ])
  ]);
  document.body.appendChild(result);
}

async function showResult(work, opts){
  opts = opts || {};
  buildResult();
  current = work;
  var full = exportCanvas();
  current.blob = await canvasToBlob(full, 'image/png');
  current.w = full.width; current.h = full.height;
  if (current.url) URL.revokeObjectURL(current.url);
  current.url = URL.createObjectURL(current.blob);
  $('au-rhead').textContent = opts.shared ? 'A Work made with NeoLeo' : (opts.stopped ? 'Your Work (stopped early)' : 'Your Work');
  $('au-rimg').src = current.url;
  $('au-rimg').alt = work.title;
  $('au-rtitle').textContent = work.title;
  $('au-rstatement').textContent = work.statement || '';
  $('au-rgoal').textContent = work.goal ? 'Goal: ' + work.goal : '';
  $('au-rgoal').style.display = work.goal ? '' : 'none';
  var E = (window.ENAMES || {})[work.spec.engine] || work.spec.engine;
  var cam = work.spec.cam, camPr = cam && window._CAMERA ? window._CAMERA.presets()[cam.preset] : null;
  var lens = camPr ? ' · ' + camPr.label + (cam.fstop ? ' at f/' + cam.fstop : '') : '';
  $('au-rmeta').textContent = 'Made by NeoLeo Autonomous Mode · ' + E + ' · ' + work.spec.palette + ' palette' + lens + ' · seed ' +
    work.spec.seed + ' · ' + current.w + '×' + current.h +
    (work.score != null ? ' · Claude’s score ' + work.score + '/10' : '') +
    (work.rounds ? ' · ' + work.rounds + (work.rounds === 1 ? ' round' : ' rounds') : '');
  var strip = $('au-rstrip');
  strip.innerHTML = '';
  (work.attempts || []).forEach(function(a){
    strip.appendChild(el('div', {class: 'au-th' + (a.spec === work.spec ? ' best' : ''), title: a.critique || ''}, [
      el('img', {src: a.thumb, alt: 'Round ' + a.round}),
      el('div', {text: 'R' + a.round + (a.score != null ? ' · ' + a.score : '')})
    ]));
  });
  $('au-rshare').style.display = navigator.share ? '' : 'none';
  $('au-rcopyimg').style.display = (navigator.clipboard && window.ClipboardItem) ? '' : 'none';
  $('au-rgal').style.display = window._gallery ? '' : 'none';
  setMsg('au-rmsg', '');
  result.classList.add('open');
  setTimeout(function(){ $('au-rtitle').focus(); }, 30);
}
function closeResult(){ if (result) result.classList.remove('open'); }

/* ── Save ────────────────────────────────────────────────────── */
function download(blob, name){
  var a = el('a', {href: URL.createObjectURL(blob), download: name});
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(function(){ URL.revokeObjectURL(a.href); }, 4000);
}
async function saveImage(kind){
  if (!current) return;
  var name = 'NeoLeo-' + slug(current.title);
  if (kind === 'png'){ download(current.blob, name + '.png'); setMsg('au-rmsg', 'Saved ' + name + '.png', 'ok'); return; }
  var c = exportCanvas(), flat = document.createElement('canvas');
  flat.width = c.width; flat.height = c.height;
  var g = flat.getContext('2d'); g.fillStyle = '#ffffff'; g.fillRect(0, 0, flat.width, flat.height); g.drawImage(c, 0, 0);
  download(await canvasToBlob(flat, 'image/jpeg', 0.92), name + '.jpg');
  setMsg('au-rmsg', 'Saved ' + name + '.jpg', 'ok');
}
function addToGallery(){
  if (!window._gallery) return;
  var r = window._gallery.add({});
  setMsg('au-rmsg', r === null ? 'Could not add it to My Gallery.' : 'Added to My Gallery.', r === null ? 'err' : 'ok');
}
function saveRecipe(){
  if (!current) return;
  var data = {app: 'NeoLeo Autonomous Mode', title: current.title, statement: current.statement, goal: current.goal,
              score: current.score, made: new Date().toISOString(), link: linkFor(), recipe: current.spec};
  download(new Blob([JSON.stringify(data, null, 2)], {type: 'application/json'}), 'NeoLeo-' + slug(current.title) + '-recipe.json');
  setMsg('au-rmsg', 'Saved the recipe. Its link rebuilds the same image in NeoLeo.', 'ok');
}

/* ── Share ───────────────────────────────────────────────────── */
function b64urlFromBytes(bytes){
  var s = '';
  for (var i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function bytesFromB64url(t){
  var s = atob(t.replace(/-/g, '+').replace(/_/g, '/'));
  var b = new Uint8Array(s.length);
  for (var i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
  return b;
}
function workPayload(w){
  var p = {v: 1, t: w.title, r: w.spec};
  if (w.statement) p.s = w.statement;
  if (w.goal) p.g = w.goal;
  return p;
}
function encodeWork(w){
  var json = JSON.stringify(workPayload(w));
  if (json.length > 7000){ var p = workPayload(w); delete p.s; delete p.g; json = JSON.stringify(p); }
  return 'j.' + b64urlFromBytes(new TextEncoder().encode(json));
}
function decodeWork(token){
  var m = /^j\.([A-Za-z0-9_-]+)$/.exec(token || '');
  if (!m) throw new Error('the link is not a NeoLeo Work link');
  var p = JSON.parse(new TextDecoder().decode(bytesFromB64url(m[1])));
  if (!isObj(p) || p.v !== 1) throw new Error('the link is from a newer NeoLeo');
  return {title: String(p.t || 'Untitled').slice(0, 120), statement: String(p.s || '').slice(0, 1200),
          goal: String(p.g || '').slice(0, 1200), spec: sanitize(p.r)};
}
var linkCache = {w: null, url: ''};
function linkFor(){
  if (!current) return location.origin + location.pathname;
  if (linkCache.w !== current) linkCache = {w: current, url: location.origin + location.pathname + '#work=' + encodeWork(current)};
  return linkCache.url;
}
function shareText(){ return '“' + current.title + '”, a Work made by NeoLeo’s Autonomous Mode'; }
async function copyText(t){
  if (navigator.clipboard && window.isSecureContext){ try { await navigator.clipboard.writeText(t); return true; } catch (e){ /* fall back */ } }
  var ta = el('textarea', {style: 'position:fixed;left:-9999px;top:0'});
  ta.value = t; document.body.appendChild(ta); ta.select();
  var ok = false; try { ok = document.execCommand('copy'); } catch (e){ /* blocked */ }
  ta.remove();
  return ok;
}
async function copyLink(){
  var ok = await copyText(linkFor());
  setMsg('au-rmsg', ok ? 'Link copied. Opening it rebuilds this exact image in NeoLeo.' : 'Your browser blocked copying. The link is in the address bar after you open it.', ok ? 'ok' : 'err');
}
async function copyImage(){
  try {
    await navigator.clipboard.write([new window.ClipboardItem({'image/png': current.blob})]);
    setMsg('au-rmsg', 'Image copied.', 'ok');
  } catch (e){ setMsg('au-rmsg', 'Your browser blocked copying the image. Use Save PNG instead.', 'err'); }
}
async function shareNative(){
  if (!current || !navigator.share) return;
  var file = new File([current.blob], 'NeoLeo-' + slug(current.title) + '.png', {type: 'image/png'});
  var data = {title: current.title, text: shareText() + ' ' + linkFor()};
  if (navigator.canShare && navigator.canShare({files: [file]})) data.files = [file];
  else data.url = linkFor();
  try { await navigator.share(data); setMsg('au-rmsg', 'Shared.', 'ok'); }
  catch (e){ if (e && e.name !== 'AbortError') setMsg('au-rmsg', 'Sharing didn’t work here. Try Copy link.', 'err'); }
}
function shareTo(where){
  if (!current) return;
  var link = linkFor(), text = shareText(), url;
  if (where === 'x') url = 'https://x.com/intent/post?text=' + encodeURIComponent(text) + '&url=' + encodeURIComponent(link);
  else if (where === 'fb') url = 'https://www.facebook.com/sharer/sharer.php?u=' + encodeURIComponent(link);
  else url = 'mailto:?subject=' + encodeURIComponent(current.title + ' — made with NeoLeo') + '&body=' + encodeURIComponent(text + (current.statement ? '\n\n' + current.statement : '') + '\n\nSee it in NeoLeo: ' + link);
  if (where === 'mail') location.href = url;
  else window.open(url, '_blank', 'noopener,noreferrer,width=640,height=560');
}

/* ── Opening a shared link ───────────────────────────────────── */
async function openSharedFromHash(){
  var m = /^#work=(.+)$/.exec(location.hash || '');
  if (!m) return;
  var w;
  try { w = decodeWork(decodeURIComponent(m[1])); }
  catch (e){ info('That NeoLeo Work link could not be opened: ' + e.message); return; }
  try { history.replaceState(null, '', location.pathname + location.search); } catch (e){ /* keep the hash */ }
  info('Rebuilding a shared Work: ' + w.title + '…');
  try { await renderRecipe(w.spec, w.title); }
  catch (e){ info('That shared Work could not be rebuilt: ' + e.message); return; }
  showResult({title: w.title, statement: w.statement, goal: w.goal, spec: w.spec, score: null, rounds: 0, attempts: []}, {shared: true});
}

/* ── Wiring ──────────────────────────────────────────────────── */
document.addEventListener('keydown', function(e){
  if (e.key !== 'Escape') return;
  if (result && result.classList.contains('open')) closeResult();
  else if (setup && setup.classList.contains('open')) closeSetup();
});
function wireButtons(){
  ['autotool', 'auto-btn'].forEach(function(id){
    var b = $(id);
    if (b) b.onclick = function(e){ if (e) e.stopPropagation(); openSetup(); };
  });
}
wireButtons();
if (window._neoReady) openSharedFromHash();
else document.addEventListener('neoleo:ready', function(){ wireButtons(); setTimeout(openSharedFromHash, 300); }, {once: true});
window.addEventListener('hashchange', function(){ if (/^#work=/.test(location.hash) && window._neoReady && !S.running) openSharedFromHash(); });

window._autonomous = {
  open: openSetup, close: closeSetup, isRunning: function(){ return S.running; },
  sanitize: sanitize, encodeWork: encodeWork, decodeWork: decodeWork
};
})();
