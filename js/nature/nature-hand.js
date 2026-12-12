/*  js/nature/nature-hand.js — hand dynamics for engine line drawing
 *
 *  While an engine renders, NLHand.wrap(ctx, q, seed) records the paths it
 *  strokes and redraws each one as if made by a moving hand. Speed along
 *  the stroke follows the sigma-lognormal model of human movement
 *  (Plamondon): every movement accelerates quickly and slows gently, and
 *  long strokes are chains of such movements. Line width, taper and ink
 *  follow from speed; tremor and drift move the path itself.
 *
 *  Fills, images and pixel writes pass through untouched, and the hand uses
 *  its own seeded random numbers, so the engine's geometry is identical with
 *  the hand on or off. That makes on/off a true A/B comparison.
 */
(function(){
'use strict';
var NL = window.NL;
var P = CanvasRenderingContext2D.prototype;

var PARAMS = [
  {id:'sigma',   n:'Speed asymmetry (σ)', min:0.1, max:1, st:0.05, df:0.45},
  {id:'subLen',  n:'Movement length (px)', min:20, max:600, st:10, df:160},
  {id:'press',   n:'Speed thins the line', min:0, max:100, st:1, df:55},
  {id:'minW',    n:'Thinnest line %', min:5, max:100, st:1, df:25},
  {id:'pressVar',n:'Pressure wander', min:0, max:100, st:1, df:25},
  {id:'taper',   n:'Taper', min:0, max:100, st:1, df:70},
  {id:'taperLen',n:'Taper length (px)', min:2, max:150, st:1, df:26},
  {id:'ink',     n:'Ink pooling when slow', min:0, max:100, st:1, df:40},
  {id:'tremor',  n:'Tremor (px)', min:0, max:4, st:0.1, df:0.5},
  {id:'tremorF', n:'Tremor rate', min:1, max:40, st:1, df:9},
  {id:'drift',   n:'Path drift (px)', min:0, max:24, st:0.5, df:2.5}
];

/* inverse error function (Winitzki) and the standard normal helpers */
function erfinv(x){
  var a = 0.147, ln = Math.log(1 - x * x), t = 2 / (Math.PI * a) + ln / 2;
  return (x < 0 ? -1 : 1) * Math.sqrt(Math.sqrt(t * t - ln / a) - t);
}
function probit(p){ return Math.SQRT2 * erfinv(2 * p - 1); }
var INV_SQRT_2PI = 0.3989422804;

/* smooth 1-D noise from a seeded table */
function noise1(r){
  var tab = new Float32Array(256);
  for (var i = 0; i < 256; i++) tab[i] = r() * 2 - 1;
  return function(t){
    var i0 = Math.floor(t), f = t - i0, a = tab[i0 & 255], b = tab[(i0 + 1) & 255];
    f = f * f * (3 - 2 * f);
    return a + (b - a) * f;
  };
}

function sampleQuad(out, x0, y0, cx, cy, x, y){
  var len = Math.hypot(cx - x0, cy - y0) + Math.hypot(x - cx, y - cy), n = Math.max(2, Math.min(64, Math.ceil(len / 4)));
  for (var i = 1; i <= n; i++){ var t = i / n, u = 1 - t; out.push([u*u*x0 + 2*u*t*cx + t*t*x, u*u*y0 + 2*u*t*cy + t*t*y]); }
}
function sampleCubic(out, x0, y0, c1x, c1y, c2x, c2y, x, y){
  var len = Math.hypot(c1x - x0, c1y - y0) + Math.hypot(c2x - c1x, c2y - c1y) + Math.hypot(x - c2x, y - c2y);
  var n = Math.max(2, Math.min(96, Math.ceil(len / 4)));
  for (var i = 1; i <= n; i++){
    var t = i / n, u = 1 - t;
    out.push([u*u*u*x0 + 3*u*u*t*c1x + 3*u*t*t*c2x + t*t*t*x, u*u*u*y0 + 3*u*u*t*c1y + 3*u*t*t*c2y + t*t*t*y]);
  }
}

/* Draw one recorded polyline as a hand stroke, batched by width/alpha */
function renderStroke(ctx, pts, style, q, r, buckets){
  var lw = style.lw, n = pts.length, i;
  if (n < 2) return;
  var acc = [0];
  for (i = 1; i < n; i++) acc.push(acc[i-1] + Math.hypot(pts[i][0] - pts[i-1][0], pts[i][1] - pts[i-1][1]));
  var L = acc[n - 1];
  if (L < 0.01) return;
  /* resample evenly */
  var sp = Math.max(0.75, lw * 0.5);
  if (L / sp > 3000) sp = L / 3000;
  var m = Math.max(2, Math.ceil(L / sp) + 1), rs = [], seg = 0;
  for (i = 0; i < m; i++){
    var s = L * i / (m - 1);
    while (seg < n - 2 && acc[seg + 1] < s) seg++;
    var d = acc[seg + 1] - acc[seg], t = d > 0 ? (s - acc[seg]) / d : 0;
    rs.push([pts[seg][0] + (pts[seg+1][0] - pts[seg][0]) * t, pts[seg][1] + (pts[seg+1][1] - pts[seg][1]) * t, s]);
  }
  var nzA = noise1(r), nzB = noise1(r), nzP = noise1(r), ph = r() * 100;
  /* chain of lognormal movements */
  var subs = [], pos = 0;
  while (pos < L){
    var len = q.subLen * (0.6 + r() * 0.8);
    if (L - (pos + len) < q.subLen * 0.3) len = L - pos;
    subs.push([pos, pos + len, q.sigma * (0.8 + r() * 0.4)]);
    pos += len;
  }
  var tremK = q.tremor, driftK = q.drift, minW = q.minW / 100, press = q.press / 100, inkK = q.ink / 100;
  var taper = q.taper / 100, tl = Math.max(1, q.taperLen), pv = q.pressVar / 100;
  var out = [], si = 0;
  for (i = 0; i < m; i++){
    var p = rs[i], s2 = p[2];
    while (si < subs.length - 1 && s2 > subs[si][1]) si++;
    var sb = subs[si], u = (s2 - sb[0]) / Math.max(1e-6, sb[1] - sb[0]), sg = sb[2];
    u = u < 0.002 ? 0.002 : u > 0.998 ? 0.998 : u;
    var z = probit(u);
    /* lognormal speed at this fraction of the movement, peak-normalised */
    var speed = INV_SQRT_2PI * Math.exp(-0.5 * z * z) / Math.exp(sg * z);
    var peakZ = -sg, peak = INV_SQRT_2PI * Math.exp(-0.5 * peakZ * peakZ) / Math.exp(sg * peakZ);
    var sn = Math.min(1, speed / peak);
    /* normal for lateral offsets */
    var a2 = rs[Math.max(0, i - 1)], b2 = rs[Math.min(m - 1, i + 1)], tx = b2[0] - a2[0], ty = b2[1] - a2[1], tm = Math.hypot(tx, ty) || 1;
    var nx = -ty / tm, ny = tx / tm;
    var off = driftK * nzA(s2 / 180 + ph) + tremK * nzB(s2 * q.tremorF / 100 + ph * 3);
    var env = Math.min(1, Math.min(s2, L - s2) / tl);
    env = 1 - taper * (1 - env * env * (3 - 2 * env));
    var wv = lw * Math.max(minW, (1 - press * sn) / (1 - press * 0.5)) * (1 + pv * 0.6 * nzP(s2 / 90 + ph)) * env;
    var av = Math.min(1, (1 - inkK * 0.45) + inkK * (1 - sn));
    out.push([p[0] + nx * off, p[1] + ny * off, Math.max(0.05, wv), av]);
  }
  for (i = 1; i < out.length; i++){
    var A = out[i-1], B = out[i], w = (A[2] + B[2]) / 2, al = (A[3] + B[3]) / 2;
    var key = style.key + '|' + Math.round(w * 4) + '|' + Math.round(al * 20);
    var bk = buckets[key];
    if (!bk){ bk = buckets[key] = {style: style, w: Math.round(w * 4) / 4, a: Math.round(al * 20) / 20, segs: []}; buckets._order.push(key); }
    bk.segs.push(A[0], A[1], B[0], B[1]);
  }
  /* ink pools where the pen rests at the start and end */
  if (inkK > 0.05 && L > lw * 3){
    [out[0], out[out.length - 1]].forEach(function(e){
      var key = style.key + '|dot';
      var bk = buckets[key];
      if (!bk){ bk = buckets[key] = {style: style, dots: []}; buckets._order.push(key); }
      bk.dots.push(e[0], e[1], Math.max(0.3, lw * (0.35 + inkK * 0.35)), inkK * 0.5);
    });
  }
}

function flushBuckets(ctx, buckets){
  buckets._order.forEach(function(key){
    var bk = buckets[key], st = bk.style;
    ctx.save();
    ctx.setTransform(st.tf);
    ctx.strokeStyle = st.ss; ctx.fillStyle = st.ss;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.globalCompositeOperation = st.gco;
    if (bk.dots){
      for (var d = 0; d < bk.dots.length; d += 4){
        ctx.globalAlpha = st.ga * bk.dots[d + 3];
        P.beginPath.call(ctx); P.arc.call(ctx, bk.dots[d], bk.dots[d + 1], bk.dots[d + 2], 0, 6.2832); P.fill.call(ctx);
      }
    } else {
      ctx.globalAlpha = st.ga * bk.a;
      ctx.lineWidth = bk.w;
      P.beginPath.call(ctx);
      var sg = bk.segs;
      for (var i = 0; i < sg.length; i += 4){ P.moveTo.call(ctx, sg[i], sg[i+1]); P.lineTo.call(ctx, sg[i+2], sg[i+3]); }
      P.stroke.call(ctx);
    }
    ctx.restore();
  });
}

/* Install recording on ctx; returns an uninstall function */
function wrap(ctx, q, seed){
  q = Object.assign({}, defaults(), q || {});
  var r = NL.rng((seed >>> 0) ^ 0x5bd1e995);
  var subpaths = [], cur = null;
  var pending = null; /* {pts, style} awaiting continuation */
  var names = [];
  function start(x, y){ cur = [[x, y]]; subpaths.push(cur); }
  function ensure(x, y){ if (!cur) start(x, y); }
  function last(){ return cur && cur.length ? cur[cur.length - 1] : null; }
  function patch(name, fn){ names.push(name); ctx[name] = fn; }
  function styleNow(){
    var ss = ctx.strokeStyle, tf = ctx.getTransform();
    return {ss: ss, lw: ctx.lineWidth, ga: ctx.globalAlpha, gco: ctx.globalCompositeOperation, tf: tf,
      key: String(ss) + '|' + ctx.lineWidth + '|' + ctx.globalAlpha + '|' + ctx.globalCompositeOperation + '|' + tf.a + ',' + tf.b + ',' + tf.c + ',' + tf.d + ',' + tf.e + ',' + tf.f};
  }
  function flush(){
    if (!pending) return;
    var buckets = {_order: []};
    renderStroke(ctx, pending.pts, pending.style, q, r, buckets);
    flushBuckets(ctx, buckets);
    pending = null;
  }
  patch('beginPath', function(){ subpaths = []; cur = null; return P.beginPath.call(ctx); });
  patch('moveTo', function(x, y){ start(x, y); return P.moveTo.call(ctx, x, y); });
  patch('lineTo', function(x, y){ ensure(x, y); cur.push([x, y]); return P.lineTo.call(ctx, x, y); });
  patch('quadraticCurveTo', function(cx, cy, x, y){ ensure(cx, cy); var l = last(); sampleQuad(cur, l[0], l[1], cx, cy, x, y); return P.quadraticCurveTo.call(ctx, cx, cy, x, y); });
  patch('bezierCurveTo', function(a, b, c, d, x, y){ ensure(a, b); var l = last(); sampleCubic(cur, l[0], l[1], a, b, c, d, x, y); return P.bezierCurveTo.call(ctx, a, b, c, d, x, y); });
  patch('arcTo', function(x1, y1, x2, y2, rad){ ensure(x1, y1); cur.push([x1, y1]); return P.arcTo.call(ctx, x1, y1, x2, y2, rad); });
  patch('arc', function(x, y, rad, a0, a1, ccw){
    var sweep = a1 - a0;
    if (ccw){ if (sweep > 0) sweep = sweep - Math.PI * 2 * Math.ceil(sweep / (Math.PI * 2)); }
    else if (sweep < 0) sweep = sweep + Math.PI * 2 * Math.ceil(-sweep / (Math.PI * 2));
    if (Math.abs(sweep) > Math.PI * 2) sweep = Math.PI * 2 * (sweep < 0 ? -1 : 1);
    var steps = Math.max(6, Math.min(180, Math.ceil(Math.abs(sweep) * rad / 3)));
    var sx = x + Math.cos(a0) * rad, sy = y + Math.sin(a0) * rad;
    if (!cur) start(sx, sy); else cur.push([sx, sy]);
    for (var i = 1; i <= steps; i++){ var a = a0 + sweep * i / steps; cur.push([x + Math.cos(a) * rad, y + Math.sin(a) * rad]); }
    return P.arc.call(ctx, x, y, rad, a0, a1, ccw);
  });
  patch('ellipse', function(x, y, rx, ry, rot, a0, a1, ccw){
    var sweep = a1 - a0; if (ccw && sweep > 0) sweep -= Math.PI * 2; if (!ccw && sweep < 0) sweep += Math.PI * 2;
    var steps = Math.max(8, Math.min(180, Math.ceil(Math.abs(sweep) * Math.max(rx, ry) / 3))), cr = Math.cos(rot), sr = Math.sin(rot);
    for (var i = 0; i <= steps; i++){
      var a = a0 + sweep * i / steps, ex = Math.cos(a) * rx, ey = Math.sin(a) * ry, px = x + ex * cr - ey * sr, py = y + ex * sr + ey * cr;
      if (i === 0){ if (!cur) start(px, py); else cur.push([px, py]); } else cur.push([px, py]);
    }
    return P.ellipse.call(ctx, x, y, rx, ry, rot, a0, a1, ccw);
  });
  patch('rect', function(x, y, w, h){ start(x, y); cur.push([x + w, y], [x + w, y + h], [x, y + h], [x, y]); cur = null; return P.rect.call(ctx, x, y, w, h); });
  patch('closePath', function(){ if (cur && cur.length){ cur.push([cur[0][0], cur[0][1]]); } cur = null; return P.closePath.call(ctx); });
  patch('stroke', function(path){
    if (path) { flush(); return P.stroke.call(ctx, path); }
    var st = styleNow();
    for (var k = 0; k < subpaths.length; k++){
      var sp = subpaths[k];
      if (sp.length < 2) continue;
      /* continue the previous stroke when this one starts where it ended */
      if (pending && pending.style.key === st.key){
        var e = pending.pts[pending.pts.length - 1];
        if (Math.abs(e[0] - sp[0][0]) < 0.01 && Math.abs(e[1] - sp[0][1]) < 0.01){ for (var t = 1; t < sp.length; t++) pending.pts.push(sp[t]); continue; }
      }
      flush();
      pending = {pts: sp.slice(), style: st};
    }
  });
  ['fill', 'fillRect', 'clearRect', 'strokeRect', 'putImageData', 'drawImage', 'fillText', 'strokeText'].forEach(function(nm){
    patch(nm, function(){ flush(); return P[nm].apply(ctx, arguments); });
  });
  return function unwrap(){
    try { flush(); } finally { names.forEach(function(nm){ delete ctx[nm]; }); }
  };
}

function defaults(){ var o = {}; PARAMS.forEach(function(p){ o[p.id] = p.df; }); return o; }

window.NLHand = {params: PARAMS, defaults: defaults, wrap: wrap};
})();
