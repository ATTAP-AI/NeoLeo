/*  js/nature/nature-effects.js — the Nature Lab finishing effects
 *
 *  Each effect is a pure, seeded function:
 *    NLFX.<id>.run(src, W, H, q, seed, env) -> Uint8ClampedArray (RGBA)
 *  src is RGBA bytes (not modified), q the effect's parameter values,
 *  env {bg:[r,g,b] bytes, ref: HTMLCanvasElement|null}.
 *  NLFX.<id>.params lists the controls the panel builds.
 */
(function(){
'use strict';
var NL = window.NL;
var S2L = NL.s2l;
function clamp01(v){ return v < 0 ? 0 : v > 1 ? 1 : v; }
function smooth(e0, e1, x){ var t = clamp01((x - e0) / (e1 - e0)); return t * t * (3 - 2 * t); }
function chan(src, n, c){ var o = new Float32Array(n); for (var i = 0, j = c; i < n; i++, j += 4) o[i] = src[j]; return o; }
function linChan(src, n, c){ var o = new Float32Array(n); for (var i = 0, j = c; i < n; i++, j += 4) o[i] = S2L[src[j]]; return o; }
/* Distance of each pixel's colour from the paper/background colour, 0..1 */
function inkAmount(src, n, bg, thr){
  var out = new Float32Array(n), t = Math.max(1, thr * 2.55);
  for (var i = 0, j = 0; i < n; i++, j += 4){
    var dr = src[j] - bg[0], dg = src[j+1] - bg[1], db = src[j+2] - bg[2];
    out[i] = smooth(t * 0.35, t * 1.6, Math.sqrt(dr * dr + dg * dg + db * db));
  }
  return out;
}
/* Downsample a float field by an integer factor (box average) */
function down(f, W, H, s){
  var w = Math.ceil(W / s), h = Math.ceil(H / s), o = new Float32Array(w * h), cnt = new Float32Array(w * h);
  for (var y = 0; y < H; y++){ var yo = ((y / s) | 0) * w; for (var x = 0; x < W; x++){ var k = yo + ((x / s) | 0); o[k] += f[y * W + x]; cnt[k]++; } }
  for (var i = 0; i < o.length; i++) o[i] /= cnt[i] || 1;
  return o;
}
/* Draw fibres (short, slightly curved strokes) into a float field */
function fibres(w, h, count, len, r){
  var f = new Float32Array(w * h);
  for (var k = 0; k < count; k++){
    var x = r() * w, y = r() * h, a = r() * 6.2832, L = len * (0.5 + r()), curve = (r() - 0.5) * 0.15, v = 0.4 + r() * 0.6;
    for (var s = 0; s < L; s++){
      var xi = x | 0, yi = y | 0;
      if (xi >= 0 && yi >= 0 && xi < w && yi < h) f[yi * w + xi] += v;
      x += Math.cos(a); y += Math.sin(a); a += curve;
    }
  }
  return f;
}
function normalise(f){
  var mn = Infinity, mx = -Infinity, i;
  for (i = 0; i < f.length; i++){ if (f[i] < mn) mn = f[i]; if (f[i] > mx) mx = f[i]; }
  var k = mx > mn ? 1 / (mx - mn) : 0;
  for (i = 0; i < f.length; i++) f[i] = (f[i] - mn) * k;
  return f;
}
function sampleRGBA(src, W, H, x, y, out, o){
  if (x < 0) x = 0; else if (x > W - 1.001) x = W - 1.001;
  if (y < 0) y = 0; else if (y > H - 1.001) y = H - 1.001;
  var xi = x | 0, yi = y | 0, fx = x - xi, fy = y - yi, a = (yi * W + xi) * 4, b = a + 4, c = a + W * 4, d = c + 4;
  for (var k = 0; k < 4; k++){
    var A = src[a + k], B = src[b + k], C = src[c + k], D = src[d + k];
    out[o + k] = A + (B - A) * fx + (C - A) * fy + (A - B - C + D) * fx * fy;
  }
}

var NLFX = {};

/* ── 1. Organic Warp: low-frequency 1/f displacement breaks exact symmetry ── */
NLFX.warp = {
  name: 'Organic Warp',
  desc: 'Bends the whole image with a slow, uneven 1/f field so straight lines and perfect symmetry drift like hand-built forms.',
  params: [
    {id:'amount', n:'Displacement (px)', min:0, max:80, st:1, df:14},
    {id:'scale',  n:'Feature size (px)', min:40, max:900, st:10, df:280},
    {id:'beta',   n:'Spectral slope β', min:1.5, max:4, st:0.1, df:3.2},
    {id:'detail', n:'Detail (octaves)', min:1, max:7, st:1, df:4}
  ],
  run: function(src, W, H, q, seed){
    var s = 4, w = Math.ceil(W / s) + 2, h = Math.ceil(H / s) + 2;
    var fx = NL.fractalField(w, h, q.scale / s, q.beta, q.detail, seed),
        fy = NL.fractalField(w, h, q.scale / s, q.beta, q.detail, seed + 7919);
    var out = new Uint8ClampedArray(src.length), amt = q.amount * 1.6;
    for (var y = 0; y < H; y++) for (var x = 0; x < W; x++){
      var dx = NL.sample(fx, w, h, x / s, y / s) * amt, dy = NL.sample(fy, w, h, x / s, y / s) * amt;
      sampleRGBA(src, W, H, x + dx, y + dy, out, (y * W + x) * 4);
    }
    return out;
  }
};

/* ── 2. Wet Media: watercolour physics after Curtis et al. (1997) ── */
NLFX.wet = {
  name: 'Wet Media (watercolour physics)',
  desc: 'Treats coloured areas as wet pigment on generated paper: water flows down the paper texture, pigment granulates in its valleys, dries darker at the edges and blooms where drops land.',
  params: [
    {id:'thr',     n:'Pigment threshold', min:2, max:60, st:1, df:10},
    {id:'bleed',   n:'Bleed (px)', min:0, max:40, st:1, df:8},
    {id:'flow',    n:'Flow strength', min:0, max:100, st:1, df:45},
    {id:'steps',   n:'Flow steps', min:1, max:30, st:1, df:10},
    {id:'edge',    n:'Edge darkening', min:0, max:100, st:1, df:55},
    {id:'gran',    n:'Granulation', min:0, max:100, st:1, df:45},
    {id:'paperSc', n:'Paper grain size', min:1, max:12, st:0.5, df:3.5},
    {id:'paper',   n:'Paper texture', min:0, max:100, st:1, df:35},
    {id:'blooms',  n:'Blooms (backruns)', min:0, max:40, st:1, df:5},
    {id:'bloomSz', n:'Bloom size (px)', min:10, max:220, st:5, df:70},
    {id:'density', n:'Pigment density %', min:20, max:220, st:5, df:100},
    {id:'paperCol',n:'Paper', sel:['auto','image background','white','cream','warm grey'], df:'auto'}
  ],
  run: function(src, W, H, q, seed, env){
    /* Transparent pigment needs light paper: on a dark image, 'auto' paints
       the image's colours as pigment on cream paper instead. */
    var PAPERS = {'white':[250,250,247], 'cream':[243,236,220], 'warm grey':[214,208,198]};
    var bgLum = (0.2126 * env.bg[0] + 0.7152 * env.bg[1] + 0.0722 * env.bg[2]) / 255;
    var bg = PAPERS[q.paperCol] || (q.paperCol === 'auto' && bgLum < 0.55 ? PAPERS.cream : env.bg);
    var r = NL.rng(seed), n = W * H, s = W * H > 700000 ? 2 : 1;
    var w = Math.ceil(W / s), h = Math.ceil(H / s), m = w * h, i, k, x, y;
    /* pigment concentration and colour (linear, premultiplied) on the sim grid */
    var c0 = inkAmount(src, n, bg, q.thr);
    var C = down(c0, W, H, s);
    /* colour is weighted by concentration squared so faint anti-aliased
       edges don't grey the pigment; WT carries the weights */
    var w2 = c0.map(function(v){ return v * v; });
    var PR = down(linChan(src, n, 0).map(function(v, j){ return v * w2[j]; }), W, H, s),
        PG = down(linChan(src, n, 1).map(function(v, j){ return v * w2[j]; }), W, H, s),
        PB = down(linChan(src, n, 2).map(function(v, j){ return v * w2[j]; }), W, H, s),
        WT = down(w2, W, H, s);
    /* paper height: 1/f noise plus fibres */
    var paperLo = NL.fractalField(w, h, q.paperSc * 4 / s, 3.0, 5, seed + 11);
    var fib = NL.blur(fibres(w, h, Math.round(m / 60), 14 / s, r), w, h, 1, 2);
    normalise(fib);
    var hp = new Float32Array(m);
    for (i = 0; i < m; i++) hp[i] = 0.65 * (paperLo[i] * 0.5 + 0.5) + 0.35 * fib[i];
    /* wet area: pigment dilated by the bleed radius */
    var wet = new Float32Array(m);
    for (i = 0; i < m; i++) wet[i] = C[i] > 0.02 ? 1 : 0;
    if (q.bleed > 0) wet = NL.blur(wet, w, h, q.bleed / s / 1.6);
    for (i = 0; i < m; i++) wet[i] = smooth(0.12, 0.45, wet[i]);
    /* velocity: downhill on the paper plus a slow swirl */
    var sw = NL.fractalField(w, h, 60 / s, 3.4, 3, seed + 23), vx = new Float32Array(m), vy = new Float32Array(m);
    var fs = q.flow / 100 * 2.2;
    for (y = 1; y < h - 1; y++) for (x = 1; x < w - 1; x++){
      k = y * w + x;
      var gx = hp[k + 1] - hp[k - 1], gy = hp[k + w] - hp[k - w];
      var cx = sw[k + w] - sw[k - w], cy = -(sw[k + 1] - sw[k - 1]);
      vx[k] = (-gx * 1.1 + cx * 2.2) * fs * wet[k]; vy[k] = (-gy * 1.1 + cy * 2.2) * fs * wet[k];
    }
    /* advect + diffuse pigment inside the wet area */
    var fields = [C, PR, PG, PB, WT], tmp = new Float32Array(m);
    for (var st = 0; st < q.steps; st++){
      for (var f = 0; f < 5; f++){
        var F = fields[f];
        for (y = 0; y < h; y++) for (x = 0; x < w; x++){
          k = y * w + x;
          tmp[k] = wet[k] > 0.01 ? NL.sample(F, w, h, x - vx[k], y - vy[k]) : F[k];
        }
        var B = NL.blur(tmp, w, h, 1, 1), d = 0.22 * q.flow / 100;
        for (k = 0; k < m; k++) F[k] = tmp[k] + (B[k] - tmp[k]) * d * wet[k];
      }
    }
    /* edge darkening: pigment piles up where the wash dries last */
    if (q.edge > 0){
      var reg = new Float32Array(m);
      for (k = 0; k < m; k++) reg[k] = smooth(0.04, 0.2, C[k]);
      var regB = NL.blur(reg, w, h, Math.max(1, 3 / s));
      var ek = q.edge / 100 * 3.2;
      for (k = 0; k < m; k++){
        var e = Math.max(0, reg[k] - regB[k]) * ek;
        C[k] *= 1 + e;
      }
    }
    /* blooms (backruns): a drop pushes pigment outward into a ragged dark rim */
    for (var b = 0; b < q.blooms; b++){
      var bx = -1, by = -1;
      for (var t = 0; t < 40; t++){ var tx = (r() * w) | 0, ty = (r() * h) | 0; if (C[ty * w + tx] > 0.15){ bx = tx; by = ty; break; } }
      if (bx < 0) continue;
      var R = q.bloomSz / s * (0.6 + r() * 0.8), ph = r() * 6.28, lobes = 3 + ((r() * 5) | 0);
      for (y = Math.max(0, (by - R * 1.3) | 0); y < Math.min(h, by + R * 1.3); y++)
        for (x = Math.max(0, (bx - R * 1.3) | 0); x < Math.min(w, bx + R * 1.3); x++){
          var ddx = x - bx, ddy = y - by, ang = Math.atan2(ddy, ddx);
          var rr = R * (1 + 0.16 * Math.sin(ang * lobes + ph) + 0.08 * Math.sin(ang * 11 + ph * 2));
          var dd = Math.sqrt(ddx * ddx + ddy * ddy) / rr;
          if (dd > 1.08) continue;
          var kk = y * w + x;
          var fac = dd < 1 ? 0.42 + 0.58 * Math.pow(dd, 4) : 1;
          var rim = Math.exp(-Math.pow((dd - 0.97) / 0.045, 2)) * 1.1;
          fac += rim;
          C[kk] *= fac;
        }
    }
    /* full-resolution paper for granulation and texture */
    var paperHi = NL.fractalField(W, H, q.paperSc, 2.6, 4, seed + 31);
    var out = new Uint8ClampedArray(src.length), bgL = [S2L[bg[0]], S2L[bg[1]], S2L[bg[2]]], pc = [0,0,0], mixed = [0,0,0];
    var gran = q.gran / 100 * 1.4, ptex = q.paper / 100 * 0.14, dens = q.density / 100;
    for (y = 0; y < H; y++) for (x = 0; x < W; x++){
      i = y * W + x; var j = i * 4, sx = x / s, sy = y / s;
      var cc = NL.sample(C, w, h, sx, sy), ph2 = paperHi[i];
      var conc = 1 - Math.exp(-cc * dens * 2.2 * Math.max(0, 1 + gran * (-ph2) * 1.2));
      var tex = 1 + ph2 * ptex;
      if (cc > 0.003){
        var inv = 1 / Math.max(NL.sample(WT, w, h, sx, sy), 1e-5);
        pc[0] = clamp01(NL.sample(PR, w, h, sx, sy) * inv);
        pc[1] = clamp01(NL.sample(PG, w, h, sx, sy) * inv);
        pc[2] = clamp01(NL.sample(PB, w, h, sx, sy) * inv);
        NL.kmMix(bgL, pc, clamp01(conc), mixed);
      } else { mixed[0] = bgL[0]; mixed[1] = bgL[1]; mixed[2] = bgL[2]; }
      out[j] = NL.l2s(mixed[0] * tex); out[j+1] = NL.l2s(mixed[1] * tex); out[j+2] = NL.l2s(mixed[2] * tex); out[j+3] = 255;
    }
    return out;
  }
};

/* ── 3. Ink Diffusion: ink bleeding through paper fibres (after MoXi, Chu & Tai 2005) ── */
NLFX.ink = {
  name: 'Ink Diffusion (sumi-e)',
  desc: 'Lets dark strokes bleed into absorbent paper along its fibres. The wet front stops unevenly, giving feathered edges and a darker rim.',
  params: [
    {id:'thr',     n:'Ink threshold', min:5, max:90, st:1, df:30},
    {id:'spread',  n:'Spread (px)', min:1, max:40, st:1, df:9},
    {id:'fib',     n:'Fibre density', min:0, max:100, st:1, df:60},
    {id:'fibLen',  n:'Fibre length (px)', min:4, max:60, st:1, df:18},
    {id:'feather', n:'Feathering', min:0, max:100, st:1, df:60},
    {id:'rim',     n:'Rim darkness', min:0, max:100, st:1, df:40},
    {id:'strength',n:'Bleed strength', min:0, max:100, st:1, df:70},
    {id:'tone',    n:'Ink colour', sel:['from image','sumi black','sepia','indigo','iron gall'], df:'from image'}
  ],
  run: function(src, W, H, q, seed, env){
    var r = NL.rng(seed), n = W * H, bg = env.bg, i, k, x, y;
    var s = q.spread > 20 ? 3 : q.spread > 8 ? 2 : 1, w = Math.ceil(W / s), h = Math.ceil(H / s), m = w * h;
    var I0 = inkAmount(src, n, bg, q.thr), I = down(I0, W, H, s);
    var perm = NL.blur(fibres(w, h, Math.round(m * q.fib / 100 / 25), q.fibLen / s, r), w, h, 0.6, 1);
    normalise(perm);
    var nz = NL.fractalField(w, h, 12 / s, 2.6, 4, seed + 5);
    var K = new Float32Array(m);
    for (k = 0; k < m; k++) K[k] = clamp01(0.25 + 0.75 * perm[k] * q.fib / 100 + 0.25 * nz[k]);
    /* water and ink spread together; a dry cell only takes water above a
       pinning level that varies with the fibres (the feathered front) */
    var Wt = Float32Array.from(I), Ink = Float32Array.from(I), Wn = new Float32Array(m), In = new Float32Array(m);
    var steps = Math.min(90, Math.round(Math.pow(q.spread / s, 2) * 0.9) + 4), pinK = q.feather / 100 * 0.25;
    var NB = [1, -1, w, -w];
    for (var st = 0; st < steps; st++){
      Wn.set(Wt); In.set(Ink);
      for (y = 1; y < h - 1; y++) for (x = 1; x < w - 1; x++){
        k = y * w + x;
        if (Wt[k] < 0.01) continue;
        for (var d = 0; d < 4; d++){
          var j = k + NB[d], diff = Wt[k] - Wt[j];
          if (diff <= 0) continue;
          if (Wt[j] < 0.01 && Wt[k] < 0.08 + pinK * (1 - K[j])) continue;
          var flow = diff * 0.12 * K[j] * K[k];
          Wn[k] -= flow; Wn[j] += flow;
          var inkFlow = flow * (Ink[k] / Math.max(Wt[k], 1e-4)) * 0.9;
          In[k] -= inkFlow; In[j] += inkFlow;
        }
      }
      var t = Wt; Wt = Wn; Wn = t; t = Ink; Ink = In; In = t;
    }
    /* rim: ink collects where the water stopped */
    var WB = NL.blur(Wt, w, h, 1.5, 2), rimK = q.rim / 100 * 2.5;
    for (k = 0; k < m; k++){
      var front = Wt[k] > 0.005 ? Math.max(0, WB[k] - Wt[k]) * 6 : 0;
      Ink[k] = Ink[k] * (1 + rimK * clamp01(front));
    }
    /* ink colour */
    var tone = {'sumi black':[18,16,20], 'sepia':[74,44,24], 'indigo':[28,34,78], 'iron gall':[44,36,40]}[q.tone], ic;
    if (tone) ic = tone; else {
      var sr = 0, sg = 0, sb = 0, sn = 0;
      for (i = 0; i < n; i += 3){ if (I0[i] > 0.6){ sr += src[i*4]; sg += src[i*4+1]; sb += src[i*4+2]; sn++; } }
      ic = sn ? [sr / sn, sg / sn, sb / sn] : [20, 20, 24];
    }
    var icL = [S2L[Math.round(ic[0])], S2L[Math.round(ic[1])], S2L[Math.round(ic[2])]];
    var out = new Uint8ClampedArray(src.length), a = [0,0,0], o = [0,0,0], stren = q.strength / 100;
    /* pigment mixing darkens, which suits light paper; light ink on a dark
       ground spreads as light instead */
    var darkGround = (0.2126 * bg[0] + 0.7152 * bg[1] + 0.0722 * bg[2]) / 255 < 0.45;
    for (y = 0; y < H; y++) for (x = 0; x < W; x++){
      i = y * W + x; var jj = i * 4;
      var add = clamp01((NL.sample(Ink, w, h, x / s, y / s) - I0[i] * 0.85) * stren * 1.4);
      if (add < 0.004){ out[jj] = src[jj]; out[jj+1] = src[jj+1]; out[jj+2] = src[jj+2]; out[jj+3] = 255; continue; }
      a[0] = S2L[src[jj]]; a[1] = S2L[src[jj+1]]; a[2] = S2L[src[jj+2]];
      if (darkGround){ o[0] = a[0] + (icL[0] - a[0]) * add; o[1] = a[1] + (icL[1] - a[1]) * add; o[2] = a[2] + (icL[2] - a[2]) * add; }
      else NL.kmMix(a, icL, add, o);
      out[jj] = NL.l2s(o[0]); out[jj+1] = NL.l2s(o[1]); out[jj+2] = NL.l2s(o[2]); out[jj+3] = 255;
    }
    return out;
  }
};

/* ── 4. Painterly: curved brush strokes of several sizes (Hertzmann 1998) ── */
NLFX.paint = {
  name: 'Painterly (brush strokes)',
  desc: 'Repaints the image, or a reference image, with curved brush strokes that follow its contours, coarse brushes first and finer ones only where detail needs them.',
  params: [
    {id:'source',  n:'Paint from', sel:['current image','reference image'], df:'current image'},
    {id:'rmax',    n:'Largest brush (px)', min:4, max:48, st:1, df:16},
    {id:'layers',  n:'Brush sizes', min:1, max:5, st:1, df:3},
    {id:'thr',     n:'Detail threshold', min:4, max:90, st:1, df:24},
    {id:'curv',    n:'Stroke smoothing', min:0, max:1, st:0.05, df:0.6},
    {id:'maxLen',  n:'Max stroke length', min:2, max:30, st:1, df:12},
    {id:'minLen',  n:'Min stroke length', min:1, max:10, st:1, df:3},
    {id:'grid',    n:'Stroke spacing', min:0.5, max:2, st:0.05, df:1},
    {id:'jitH',    n:'Hue jitter (°)', min:0, max:40, st:1, df:5},
    {id:'jitV',    n:'Value jitter %', min:0, max:40, st:1, df:8},
    {id:'opacity', n:'Stroke opacity %', min:20, max:100, st:1, df:88},
    {id:'bristle', n:'Bristle texture', min:0, max:100, st:1, df:45}
  ],
  run: function(src, W, H, q, seed, env){
    var r = NL.rng(seed), n = W * H, i, x, y;
    var base = src;
    if (q.source === 'reference image' && env.ref){
      var rc = document.createElement('canvas'); rc.width = W; rc.height = H;
      var rx = rc.getContext('2d', {willReadFrequently: true}), sc = Math.max(W / env.ref.width, H / env.ref.height);
      rx.drawImage(env.ref, (W - env.ref.width * sc) / 2, (H - env.ref.height * sc) / 2, env.ref.width * sc, env.ref.height * sc);
      base = rx.getImageData(0, 0, W, H).data;
    }
    var SR = chan(base, n, 0), SG = chan(base, n, 1), SB = chan(base, n, 2);
    var cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    var cx = cv.getContext('2d', {willReadFrequently: true});
    var mr = 0, mg = 0, mb = 0;
    for (i = 0; i < n; i += 7){ mr += SR[i]; mg += SG[i]; mb += SB[i]; }
    var cnt = Math.ceil(n / 7);
    cx.fillStyle = 'rgb(' + (mr / cnt | 0) + ',' + (mg / cnt | 0) + ',' + (mb / cnt | 0) + ')';
    cx.fillRect(0, 0, W, H);
    cx.lineCap = 'round'; cx.lineJoin = 'round';
    var flowNz = NL.makeNoise(seed + 77);
    var radii = [];
    for (var L = 0; L < q.layers; L++){ var R0 = Math.round(q.rmax / Math.pow(2, L)); if (R0 >= 2 && radii.indexOf(R0) < 0) radii.push(R0); }
    radii.forEach(function(R){
      var br = NL.blur(SR, W, H, R * 0.5, 3), bgc = NL.blur(SG, W, H, R * 0.5, 3), bb = NL.blur(SB, W, H, R * 0.5, 3);
      var lum = new Float32Array(n);
      for (i = 0; i < n; i++) lum[i] = 0.3 * br[i] + 0.59 * bgc[i] + 0.11 * bb[i];
      var cur = cx.getImageData(0, 0, W, H).data;
      var diff = function(k){ var j = k * 4, a = cur[j] - br[k], b = cur[j+1] - bgc[k], c = cur[j+2] - bb[k]; return Math.sqrt(a * a + b * b + c * c); };
      var g = Math.max(2, Math.round(q.grid * R)), strokes = [];
      for (var gy = 0; gy < H; gy += g) for (var gx = 0; gx < W; gx += g){
        var err = 0, best = -1, bx = gx, by = gy, c2 = 0;
        for (y = gy; y < Math.min(H, gy + g); y += 2) for (x = gx; x < Math.min(W, gx + g); x += 2){
          var d = diff(y * W + x); err += d; c2++;
          d += r() * 2; /* random tie-break so flat areas don't line up on the grid */
          if (d > best){ best = d; bx = x; by = y; }
        }
        if (c2 && err / c2 > q.thr) strokes.push([bx, by]);
      }
      for (i = strokes.length - 1; i > 0; i--){ var jj = (r() * (i + 1)) | 0, t = strokes[i]; strokes[i] = strokes[jj]; strokes[jj] = t; }
      strokes.forEach(function(p0){
        var k0 = p0[1] * W + p0[0], col = [br[k0], bgc[k0], bb[k0]];
        var pts = [[p0[0], p0[1]]], px = p0[0], py = p0[1], ldx = 0, ldy = 0;
        for (var s = 1; s < q.maxLen; s++){
          var xi = Math.max(1, Math.min(W - 2, px | 0)), yi = Math.max(1, Math.min(H - 2, py | 0)), kk = yi * W + xi;
          if (s > q.minLen){
            var cj = kk * 4, dRef = Math.abs(cur[cj] - br[kk]) + Math.abs(cur[cj+1] - bgc[kk]) + Math.abs(cur[cj+2] - bb[kk]);
            var dCol = Math.abs(col[0] - br[kk]) + Math.abs(col[1] - bgc[kk]) + Math.abs(col[2] - bb[kk]);
            if (dRef < dCol) break;
          }
          var gxv = lum[kk + 1] - lum[kk - 1], gyv = lum[kk + W] - lum[kk - W];
          var gm = Math.sqrt(gxv * gxv + gyv * gyv), dx, dy;
          if (gm < 0.5){
            /* flat area: follow a slow, smooth direction field instead of
               leaving a single dab */
            if (s > q.minLen) break;
            var fa = flowNz(px / 160, py / 160) * Math.PI * 2;
            dx = Math.cos(fa); dy = Math.sin(fa);
          } else { dx = -gyv / gm; dy = gxv / gm; }
          if (ldx * dx + ldy * dy < 0){ dx = -dx; dy = -dy; }
          dx = q.curv * dx + (1 - q.curv) * ldx; dy = q.curv * dy + (1 - q.curv) * ldy;
          var dm = Math.sqrt(dx * dx + dy * dy) || 1; dx /= dm; dy /= dm;
          px += R * dx; py += R * dy;
          if (px < 0 || py < 0 || px >= W || py >= H) break;
          ldx = dx; ldy = dy; pts.push([px, py]);
        }
        /* colour jitter in HSV-ish space */
        var hj = (r() - 0.5) * 2 * q.jitH * Math.PI / 180, vj = 1 + (r() - 0.5) * 2 * q.jitV / 100;
        var mean = (col[0] + col[1] + col[2]) / 3, ch = Math.cos(hj), sh = Math.sin(hj);
        var c0 = [col[0] - mean, col[1] - mean, col[2] - mean];
        var rot = [c0[0] * ch + (c0[2] - c0[1]) * sh * 0.577 + mean, c0[1] * ch + (c0[0] - c0[2]) * sh * 0.577 + mean, c0[2] * ch + (c0[1] - c0[0]) * sh * 0.577 + mean];
        var rgb = rot.map(function(v){ return Math.max(0, Math.min(255, v * vj)) | 0; });
        var nb = q.bristle > 0 ? 2 + Math.round(q.bristle / 18) : 1, alpha = q.opacity / 100;
        for (var bi = 0; bi < nb; bi++){
          var off = nb > 1 ? (bi / (nb - 1) - 0.5) * R * 1.3 : 0, wv = nb > 1 ? (2 * R / nb) * (1.1 + r() * 0.9) : 2 * R;
          var sh2 = nb > 1 ? 1 + (r() - 0.5) * 0.22 * q.bristle / 100 : 1;
          cx.strokeStyle = 'rgba(' + Math.min(255, rgb[0] * sh2 | 0) + ',' + Math.min(255, rgb[1] * sh2 | 0) + ',' + Math.min(255, rgb[2] * sh2 | 0) + ',' + (alpha * (nb > 1 ? 0.75 + r() * 0.25 : 1)).toFixed(3) + ')';
          cx.lineWidth = wv;
          cx.beginPath();
          for (var pi = 0; pi < pts.length; pi++){
            var nx = 0, ny = 0;
            if (pts.length > 1){
              var a2 = pts[Math.max(0, pi - 1)], b2 = pts[Math.min(pts.length - 1, pi + 1)];
              var tx = b2[0] - a2[0], ty = b2[1] - a2[1], tm = Math.sqrt(tx * tx + ty * ty) || 1;
              nx = -ty / tm; ny = tx / tm;
            }
            var X = pts[pi][0] + nx * off, Y = pts[pi][1] + ny * off;
            if (pi === 0) cx.moveTo(X, Y);
            else if (pi < pts.length - 1){
              var nX = pts[pi + 1][0] + nx * off, nY = pts[pi + 1][1] + ny * off;
              cx.quadraticCurveTo(X, Y, (X + nX) / 2, (Y + nY) / 2);
            } else cx.lineTo(X, Y);
          }
          if (pts.length === 1) cx.lineTo(pts[0][0] + 0.1, pts[0][1]);
          cx.stroke();
        }
      });
    });
    return cx.getImageData(0, 0, W, H).data;
  }
};

/* ── 5. Relief Lighting: the image as a lit surface ── */
NLFX.relief = {
  name: 'Surface Relief Lighting',
  desc: 'Reads the image as a height map and lights it like a real surface: soft directional light, occlusion in the hollows, a little gloss and light passing through thin areas.',
  params: [
    {id:'source', n:'Height from', sel:['ink density','brightness','darkness','saturation'], df:'ink density'},
    {id:'depth',  n:'Depth', min:0, max:100, st:1, df:45},
    {id:'soft',   n:'Soften (px)', min:0, max:20, st:0.5, df:2},
    {id:'az',     n:'Light direction (°)', min:0, max:360, st:5, df:135},
    {id:'el',     n:'Light height (°)', min:5, max:85, st:1, df:38},
    {id:'lcol',   n:'Light colour', color:true, df:'#fff1e0'},
    {id:'inten',  n:'Light strength %', min:0, max:200, st:5, df:100},
    {id:'amb',    n:'Ambient %', min:0, max:100, st:1, df:35},
    {id:'ao',     n:'Occlusion', min:0, max:100, st:1, df:40},
    {id:'aoR',    n:'Occlusion radius (px)', min:2, max:60, st:1, df:14},
    {id:'spec',   n:'Gloss strength', min:0, max:100, st:1, df:18},
    {id:'gloss',  n:'Gloss sharpness', min:2, max:120, st:1, df:24},
    {id:'trans',  n:'Translucency', min:0, max:100, st:1, df:15},
    {id:'micro',  n:'Surface grain', min:0, max:100, st:1, df:20},
    {id:'microSc',n:'Grain size', min:1, max:12, st:0.5, df:2.5}
  ],
  run: function(src, W, H, q, seed, env){
    var n = W * H, i, x, y, bg = env.bg, hgt = new Float32Array(n);
    for (i = 0; i < n; i++){
      var j = i * 4, R = src[j], G = src[j+1], B = src[j+2];
      if (q.source === 'brightness') hgt[i] = (0.2126 * R + 0.7152 * G + 0.0722 * B) / 255;
      else if (q.source === 'darkness') hgt[i] = 1 - (0.2126 * R + 0.7152 * G + 0.0722 * B) / 255;
      else if (q.source === 'saturation'){ var mx = Math.max(R, G, B), mn = Math.min(R, G, B); hgt[i] = mx ? (mx - mn) / mx : 0; }
      else { var dr = R - bg[0], dg = G - bg[1], db = B - bg[2]; hgt[i] = Math.min(1, Math.sqrt(dr * dr + dg * dg + db * db) / 200); }
    }
    if (q.soft > 0) hgt = NL.blur(hgt, W, H, q.soft);
    if (q.micro > 0){
      var mw = Math.ceil(W / 2), mh = Math.ceil(H / 2), mf = NL.fractalField(mw, mh, q.microSc, 2.4, 4, seed + 3), mk = q.micro / 100 * 0.06;
      for (y = 0; y < H; y++) for (x = 0; x < W; x++) hgt[y * W + x] += NL.sample(mf, mw, mh, x / 2, y / 2) * mk;
    }
    var hb = q.ao > 0 ? NL.blur(hgt, W, H, q.aoR) : null;
    var tb = q.trans > 0 ? NL.blur(hgt, W, H, 6) : null;
    var az = q.az * Math.PI / 180, el = q.el * Math.PI / 180;
    var Lx = Math.cos(az) * Math.cos(el), Ly = -Math.sin(az) * Math.cos(el), Lz = Math.sin(el);
    var Hx = Lx, Hy = Ly, Hz = Lz + 1, hm = Math.sqrt(Hx * Hx + Hy * Hy + Hz * Hz); Hx /= hm; Hy /= hm; Hz /= hm;
    var lc = NL.hexToLin(q.lcol), inten = q.inten / 100, amb = q.amb / 100, dk = q.depth / 100 * 18;
    var flat = amb + inten * Lz, aoK = q.ao / 100 * 6, sp = q.spec / 100 * 0.6, tr = q.trans / 100, wrap = tr * 0.6;
    var out = new Uint8ClampedArray(src.length);
    for (y = 0; y < H; y++){
      var y0 = y > 0 ? y - 1 : 0, y1 = y < H - 1 ? y + 1 : H - 1;
      for (x = 0; x < W; x++){
        i = y * W + x;
        var x0 = x > 0 ? x - 1 : 0, x1 = x < W - 1 ? x + 1 : W - 1;
        var nx = -(hgt[y * W + x1] - hgt[y * W + x0]) * dk, ny = -(hgt[y1 * W + x] - hgt[y0 * W + x]) * dk, nz = 1;
        var nm = 1 / Math.sqrt(nx * nx + ny * ny + 1); nx *= nm; ny *= nm; nz *= nm;
        var ndl = nx * Lx + ny * Ly + nz * Lz;
        var dif = Math.max(0, (ndl + wrap) / (1 + wrap));
        var occ = hb ? Math.max(0.15, 1 - Math.max(0, hb[i] - hgt[i]) * aoK) : 1;
        var ndh = Math.max(0, nx * Hx + ny * Hy + nz * Hz), spec = sp ? sp * Math.pow(ndh, q.gloss) : 0;
        var glow = tb ? tr * 0.35 * Math.max(0, -ndl) * (1 - tb[i]) : 0;
        var jj = i * 4;
        for (var c = 0; c < 3; c++){
          var alb = S2L[src[jj + c]];
          var light = (amb + inten * dif * lc[c] + glow * lc[c]) / flat;
          out[jj + c] = NL.l2s(alb * light * occ + spec * lc[c]);
        }
        out[jj + 3] = 255;
      }
    }
    return out;
  }
};

/* ── 6. Optics: what a real lens and sensor add ── */
NLFX.optics = {
  name: 'Lens & Film Optics',
  desc: 'Adds what a real camera adds: shallow focus, colour fringing toward the corners, a warm glow around highlights (halation), natural light fall-off and sensor noise that grows with brightness.',
  params: [
    {id:'dof',     n:'Focus blur (px)', min:0, max:30, st:0.5, df:6},
    {id:'depthSrc',n:'Depth from', sel:['distance from focus','brightness','darkness'], df:'distance from focus'},
    {id:'fx',      n:'Focus point X %', min:0, max:100, st:1, df:50},
    {id:'fy',      n:'Focus point Y %', min:0, max:100, st:1, df:45},
    {id:'frange',  n:'Sharp zone %', min:0, max:100, st:1, df:28},
    {id:'ca',      n:'Colour fringing (px)', min:0, max:20, st:0.5, df:2},
    {id:'hal',     n:'Halation', min:0, max:100, st:1, df:25},
    {id:'halThr',  n:'Halation threshold %', min:40, max:100, st:1, df:75},
    {id:'halR',    n:'Halation radius (px)', min:2, max:60, st:1, df:16},
    {id:'vig',     n:'Light fall-off', min:0, max:100, st:1, df:25},
    {id:'shot',    n:'Sensor noise', min:0, max:100, st:1, df:16},
    {id:'read',    n:'Shadow noise', min:0, max:100, st:1, df:8},
    {id:'chroma',  n:'Colour noise %', min:0, max:100, st:1, df:25}
  ],
  run: function(src, W, H, q, seed){
    var n = W * H, i, x, y, c, r = NL.rng(seed);
    var L = [linChan(src, n, 0), linChan(src, n, 1), linChan(src, n, 2)];
    var cxp = W * q.fx / 100, cyp = H * q.fy / 100, diag = Math.sqrt(W * W + H * H) / 2;
    /* depth of field: blend between a bank of blurred copies */
    if (q.dof > 0.4){
      var levels = 4, bank = [L];
      for (var lv = 1; lv <= levels; lv++){ var rad = q.dof * lv / levels; bank.push(L.map(function(ch){ return NL.blur(ch, W, H, rad * 0.58); })); }
      var lum = q.depthSrc !== 'distance from focus' ? NL.lum(src, n) : null, fr = q.frange / 100;
      var nL = [new Float32Array(n), new Float32Array(n), new Float32Array(n)];
      for (y = 0; y < H; y++) for (x = 0; x < W; x++){
        i = y * W + x;
        var dpt;
        if (!lum){ var dx = (x - cxp) / diag, dy = (y - cyp) / diag; dpt = Math.sqrt(dx * dx + dy * dy); }
        else { var fl = NL.sample(lum, W, H, cxp, cyp); dpt = Math.abs((q.depthSrc === 'brightness' ? lum[i] : 1 - lum[i]) - (q.depthSrc === 'brightness' ? fl : 1 - fl)); }
        var coc = clamp01((dpt - fr * 0.5) / Math.max(0.05, 0.6 - fr * 0.3)) * levels;
        var l0 = Math.min(levels - 1, coc | 0), f = coc - l0;
        if (coc >= levels){ l0 = levels - 1; f = 1; }
        for (c = 0; c < 3; c++) nL[c][i] = bank[l0][c][i] * (1 - f) + bank[l0 + 1][c][i] * f;
      }
      L = nL;
    }
    /* halation: highlights bleed a warm glow into the film */
    var hal = null;
    if (q.hal > 0){
      var th = q.halThr / 100, bright = new Float32Array(n);
      for (i = 0; i < n; i++){ var lu = 0.2126 * L[0][i] + 0.7152 * L[1][i] + 0.0722 * L[2][i]; bright[i] = Math.max(0, lu - th) / Math.max(0.02, 1 - th); }
      hal = NL.blur(bright, W, H, q.halR * 0.6);
    }
    var out = new Uint8ClampedArray(src.length), halK = q.hal / 100 * 0.9, HT = [1, 0.42, 0.2];
    var caK = q.ca / diag, vig = q.vig / 100, shot = q.shot / 100 * 0.07, rd = q.read / 100 * 0.025, chr = q.chroma / 100;
    var focal = 1.4;
    for (y = 0; y < H; y++) for (x = 0; x < W; x++){
      i = y * W + x;
      var ox = x - W / 2, oy = y - H / 2, rr = Math.sqrt(ox * ox + oy * oy) / diag;
      var cosT = 1 / Math.sqrt(1 + (rr / focal) * (rr / focal)), v = 1 - vig + vig * Math.pow(cosT, 4) / 1;
      var vals = [0, 0, 0];
      for (c = 0; c < 3; c++){
        /* radial colour fringing: q.ca px at the corners */
        var val = caK ? NL.sample(L[c], W, H, W / 2 + ox * (1 + (c - 1) * caK), H / 2 + oy * (1 + (c - 1) * caK)) : L[c][i];
        if (hal) val += hal[i] * halK * HT[c];
        vals[c] = val * v;
      }
      if (shot || rd){
        var lum2 = 0.2126 * vals[0] + 0.7152 * vals[1] + 0.0722 * vals[2];
        var sig = Math.sqrt(Math.max(0, lum2) * shot * shot + rd * rd);
        var gL = NL.gauss(r) * sig;
        for (c = 0; c < 3; c++) vals[c] += gL * (1 - chr) + (chr ? NL.gauss(r) * sig * chr : 0);
      }
      var j = i * 4;
      out[j] = NL.l2s(vals[0]); out[j+1] = NL.l2s(vals[1]); out[j+2] = NL.l2s(vals[2]); out[j+3] = 255;
    }
    return out;
  }
};

NLFX.ORDER = ['warp', 'wet', 'ink', 'paint', 'relief', 'optics'];
window.NLFX = NLFX;
})();
