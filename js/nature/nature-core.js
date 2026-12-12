/*  js/nature/nature-core.js — shared maths for the Nature Lab
 *
 *  window.NL holds pure helpers used by the Nature Lab effects, hand
 *  dynamics, nature statistics and physics palettes:
 *    rng/gauss ............ seeded randomness (never Math.random)
 *    s2l / l2s ............ sRGB <-> linear lookup tables
 *    blur / sample ........ float-field helpers
 *    fbmNature ............ 1/f ("natural") fractal noise with a spectral slope
 *    points / sizeSample .. blue-noise and clustered placement, log-normal and
 *                           power-law sizes
 *    kmMix / kmBlend ...... Kubelka-Munk pigment mixing in a 7-band spectrum
 *    physPalette .......... palettes computed from physics (blackbody, sky,
 *                           water, leaf pigments, skin pigments)
 */
(function(){
'use strict';
var NL = window.NL || {};

/* ── Randomness ───────────────────────────────────────────── */
NL.rng = function(seed){
  var s = (seed >>> 0) || 1;
  return function(){
    s = (s + 0x6D2B79F5) | 0;
    var t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};
NL.gauss = function(r){
  var u = 1 - r(), v = r();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(6.283185307179586 * v);
};

/* ── Colour lookup tables ─────────────────────────────────── */
var S2L = new Float32Array(256);
for (var i = 0; i < 256; i++){
  var c = i / 255;
  S2L[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}
var L2S = new Uint8ClampedArray(4097);
for (i = 0; i <= 4096; i++){
  var v = i / 4096;
  L2S[i] = Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055));
}
NL.s2l = S2L;
NL.l2s = function(v){ return L2S[v <= 0 ? 0 : v >= 1 ? 4096 : (v * 4096 + 0.5) | 0]; };
NL.hexToLin = function(hex){
  var h = (hex || '#000000').replace('#', '');
  if (h.length === 3) h = h[0]+h[0]+h[1]+h[1]+h[2]+h[2];
  return [S2L[parseInt(h.substr(0,2),16)], S2L[parseInt(h.substr(2,2),16)], S2L[parseInt(h.substr(4,2),16)]];
};
NL.linToHex = function(c){
  function hx(v){ var s = NL.l2s(v).toString(16); return s.length < 2 ? '0' + s : s; }
  return '#' + hx(c[0]) + hx(c[1]) + hx(c[2]);
};

/* ── Float fields ─────────────────────────────────────────── */
function boxH(src, dst, w, h, r){
  var inv = 1 / (2 * r + 1), wm = w - 1;
  for (var y = 0; y < h; y++){
    var o = y * w, acc = 0;
    for (var k = -r; k <= r; k++) acc += src[o + (k < 0 ? 0 : k > wm ? wm : k)];
    for (var x = 0; x < w; x++){
      dst[o + x] = acc * inv;
      var a = x + r + 1, b = x - r;
      acc += src[o + (a > wm ? wm : a)] - src[o + (b < 0 ? 0 : b)];
    }
  }
}
function boxV(src, dst, w, h, r){
  var inv = 1 / (2 * r + 1), hm = h - 1;
  for (var x = 0; x < w; x++){
    var acc = 0;
    for (var k = -r; k <= r; k++) acc += src[(k < 0 ? 0 : k > hm ? hm : k) * w + x];
    for (var y = 0; y < h; y++){
      dst[y * w + x] = acc * inv;
      var a = y + r + 1, b = y - r;
      acc += src[(a > hm ? hm : a) * w + x] - src[(b < 0 ? 0 : b) * w + x];
    }
  }
}
/* Approximate Gaussian blur (three box passes). Returns a new array. */
NL.blur = function(src, w, h, r, passes){
  var a = Float32Array.from(src);
  r = Math.round(r);
  if (r < 1) return a;
  r = Math.min(r, Math.max(w, h));
  var b = new Float32Array(a.length);
  for (var p = 0; p < (passes || 3); p++){ boxH(a, b, w, h, r); boxV(b, a, w, h, r); }
  return a;
};
NL.sample = function(f, w, h, x, y){
  if (x < 0) x = 0; else if (x > w - 1.001) x = w - 1.001;
  if (y < 0) y = 0; else if (y > h - 1.001) y = h - 1.001;
  var xi = x | 0, yi = y | 0, fx = x - xi, fy = y - yi, o = yi * w + xi;
  var a = f[o], b = f[o + 1], c = f[o + w], d = f[o + w + 1];
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
};
NL.resize = function(src, sw, sh, dw, dh){
  var out = new Float32Array(dw * dh), sx = (sw - 1) / Math.max(1, dw - 1), sy = (sh - 1) / Math.max(1, dh - 1);
  for (var y = 0; y < dh; y++) for (var x = 0; x < dw; x++) out[y * dw + x] = NL.sample(src, sw, sh, x * sx, y * sy);
  return out;
};
/* Perceptual luminance 0..1 from RGBA bytes */
NL.lum = function(data, n){
  var out = new Float32Array(n);
  for (var i = 0, j = 0; i < n; i++, j += 4) out[i] = (0.2126 * data[j] + 0.7152 * data[j+1] + 0.0722 * data[j+2]) / 255;
  return out;
};

/* ── Seeded gradient noise (own table, independent of the engines) ── */
NL.makeNoise = function(seed){
  var r = NL.rng(seed), perm = new Uint8Array(512), p = [];
  for (var i = 0; i < 256; i++) p[i] = i;
  for (i = 255; i > 0; i--){ var j = (r() * (i + 1)) | 0, t = p[i]; p[i] = p[j]; p[j] = t; }
  for (i = 0; i < 512; i++) perm[i] = p[i & 255];
  var GX = [1,-1,1,-1,1,-1,0,0], GY = [1,1,-1,-1,0,0,1,-1];
  function fade(t){ return t * t * t * (t * (t * 6 - 15) + 10); }
  return function(x, y){
    var xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    xi &= 255; yi &= 255;
    var a = perm[xi + perm[yi]] & 7, b = perm[xi + 1 + perm[yi]] & 7,
        c = perm[xi + perm[yi + 1]] & 7, d = perm[xi + 1 + perm[yi + 1]] & 7;
    var n00 = GX[a] * xf + GY[a] * yf, n10 = GX[b] * (xf - 1) + GY[b] * yf,
        n01 = GX[c] * xf + GY[c] * (yf - 1), n11 = GX[d] * (xf - 1) + GY[d] * (yf - 1);
    var u = fade(xf), v = fade(yf);
    return (n00 + (n10 - n00) * u + (n01 - n00) * v + (n00 - n10 - n01 + n11) * u * v) * 1.4;
  };
};
/* Fractal noise field over a w×h grid with a 1/f^beta power spectrum. */
NL.fractalField = function(w, h, scale, beta, octaves, seed){
  var nz = NL.makeNoise(seed), out = new Float32Array(w * h), lac = 1.97;
  var gain = Math.pow(lac, 1 - beta / 2), amps = [], fr = [], rot = [], m = 0;
  for (var o = 0, a = 1, f = 1; o < octaves; o++, a *= gain, f *= lac){
    amps.push(a); fr.push(f); rot.push(o * 2.39996); m += a;
  }
  for (var y = 0; y < h; y++) for (var x = 0; x < w; x++){
    var u = x / scale, v = y / scale, s = 0;
    for (o = 0; o < octaves; o++){
      var cs = Math.cos(rot[o]), sn = Math.sin(rot[o]);
      s += amps[o] * nz((u * cs - v * sn) * fr[o] + o * 17.3, (u * sn + v * cs) * fr[o] + o * 31.7);
    }
    out[y * w + x] = s / m;
  }
  return out;
};

/* ── 1/f "nature" replacement for the engines' fbm() ──────── */
/* cfg: {beta, octaves, lacunarity, rotate (bool), roughVar 0..1}
   Returns f(x,y,sd) -> 0..1 with the same mean and spread as the classic
   five-octave fbm, so engines keep their tonal range. */
NL.fbmNature = function(cfg){
  var vnf = window.vn, beta = cfg.beta, oct = Math.max(1, Math.round(cfg.octaves)),
      lac = cfg.lacunarity, rotate = !!cfg.rotate, rv = cfg.roughVar || 0;
  var CLASSIC = Math.sqrt(0.5*0.5 + 0.25*0.25 + 0.125*0.125 + 0.0625*0.0625 + 0.03125*0.03125) / 0.96875;
  var cs = [], sn = [];
  for (var i = 0; i < oct; i++){ var th = rotate ? i * 2.39996 + 0.31 : 0; cs.push(Math.cos(th)); sn.push(Math.sin(th)); }
  return function(x, y, sd){
    var b = beta;
    if (rv > 0) b += rv * 2.4 * (vnf(x * 0.23 + 91.7, y * 0.23 + 33.1, sd + 977) - 0.5);
    var g = Math.pow(lac, 1 - b / 2), a = 1, f = 1, s = 0, m = 0, q = 0;
    for (var o = 0; o < oct; o++){
      var X = x * f, Y = y * f;
      var nx = X * cs[o] - Y * sn[o] + o * 13.37, ny = X * sn[o] + Y * cs[o] + o * 7.91;
      s += a * (vnf(nx, ny, sd + o * 100) - 0.5); m += a; q += a * a;
      a *= g; f *= lac;
    }
    var v = 0.5 + (s / m) * (CLASSIC / (Math.sqrt(q) / m));
    return v < 0 ? 0 : v > 1 ? 1 : v;
  };
};

/* ── Placement and size statistics ─────────────────────────── */
/* mode: 'blue' (Poisson disk), 'cluster' (Thomas process), 'matern'
   (Matérn cluster). r is the caller's rng (engines pass the seeded global
   rng so their output stays deterministic). opt: {clusterSize, spread}
   spread is a fraction of the shorter canvas side. Returns [[x,y],...]. */
NL.points = function(mode, n, W, H, r, opt){
  opt = opt || {};
  var pts = [], i, m = Math.min(W, H);
  if (mode === 'blue'){
    var d = Math.sqrt(W * H / (n * 1.25)), cell = d / Math.SQRT2,
        gw = Math.ceil(W / cell), gh = Math.ceil(H / cell), grid = new Int32Array(gw * gh).fill(-1), act = [];
    var add = function(x, y){ pts.push([x, y]); act.push(pts.length - 1); grid[((y / cell) | 0) * gw + ((x / cell) | 0)] = pts.length - 1; };
    add(r() * W, r() * H);
    while (act.length && pts.length < n * 1.6){
      var ai = (r() * act.length) | 0, p = pts[act[ai]], ok = false;
      for (var k = 0; k < 24; k++){
        var ang = r() * 6.2832, rad = d * (1 + r()), x = p[0] + Math.cos(ang) * rad, y = p[1] + Math.sin(ang) * rad;
        if (x < 0 || y < 0 || x >= W || y >= H) continue;
        var gx = (x / cell) | 0, gy = (y / cell) | 0, far = true;
        for (var yy = Math.max(0, gy - 2); yy <= Math.min(gh - 1, gy + 2) && far; yy++)
          for (var xx = Math.max(0, gx - 2); xx <= Math.min(gw - 1, gx + 2); xx++){
            var q = grid[yy * gw + xx];
            if (q >= 0){ var dx = pts[q][0] - x, dy = pts[q][1] - y; if (dx * dx + dy * dy < d * d){ far = false; break; } }
          }
        if (far){ add(x, y); ok = true; break; }
      }
      if (!ok) act.splice(ai, 1);
    }
    for (i = pts.length - 1; i > 0; i--){ var j = (r() * (i + 1)) | 0, t = pts[i]; pts[i] = pts[j]; pts[j] = t; }
    pts.length = Math.min(pts.length, n);
    while (pts.length < n) pts.push([r() * W, r() * H]);
    return pts;
  }
  var cs = Math.max(1, opt.clusterSize || 8), spread = (opt.spread || 0.06) * m,
      np = Math.max(1, Math.round(n / cs)), parents = [];
  for (i = 0; i < np; i++) parents.push([r() * W, r() * H]);
  for (i = 0; i < n; i++){
    var pa = parents[(r() * np) | 0], x2, y2;
    if (mode === 'matern'){ var a2 = r() * 6.2832, rr2 = Math.sqrt(r()) * spread * 2; x2 = pa[0] + Math.cos(a2) * rr2; y2 = pa[1] + Math.sin(a2) * rr2; }
    else { x2 = pa[0] + NL.gauss(r) * spread; y2 = pa[1] + NL.gauss(r) * spread; }
    pts.push([Math.max(0, Math.min(W - 1, x2)), Math.max(0, Math.min(H - 1, y2))]);
  }
  return pts;
};
/* Draw one size around `base`. mode 'lognormal' | 'powerlaw'; spread 0..1.5 */
NL.sizeSample = function(mode, base, r, spread){
  spread = Math.max(0.05, spread || 0.5);
  if (mode === 'lognormal') return base * Math.exp(spread * NL.gauss(r) - spread * spread / 2);
  if (mode === 'powerlaw'){
    var alpha = 1 + 1 / spread, xm = base * (alpha - 1) / alpha;
    return Math.min(base * 6, xm / Math.pow(1 - r() * 0.999, 1 / alpha));
  }
  return base;
};

/* ── Kubelka–Munk pigment mixing ───────────────────────────── */
/* Linear RGB is spread over 7 overlapping spectral bands (410–650 nm), the
   bands are mixed as pigments (absorption/scattering ratio K/S), and the
   result is projected back. Unmixed colours round-trip exactly. */
var BANDS = [[.10,0,.90],[0,.05,.95],[0,.45,.55],[.05,.90,.05],[.45,.55,0],[.90,.10,0],[1,0,0]];
var PINV = (function(){
  var M = BANDS, A = [[0,0,0],[0,0,0],[0,0,0]], r, c, k;
  for (r = 0; r < 3; r++) for (c = 0; c < 3; c++) for (k = 0; k < 7; k++) A[r][c] += M[k][r] * M[k][c];
  var a=A[0][0],b=A[0][1],cc=A[0][2],d=A[1][0],e=A[1][1],f=A[1][2],g=A[2][0],h=A[2][1],ii=A[2][2];
  var det = a*(e*ii-f*h) - b*(d*ii-f*g) + cc*(d*h-e*g);
  var I = [[(e*ii-f*h)/det,(cc*h-b*ii)/det,(b*f-cc*e)/det],[(f*g-d*ii)/det,(a*ii-cc*g)/det,(cc*d-a*f)/det],[(d*h-e*g)/det,(b*g-a*h)/det,(a*e-b*d)/det]];
  var P = [];
  for (r = 0; r < 3; r++){ P.push([]); for (k = 0; k < 7; k++){ var s = 0; for (c = 0; c < 3; c++) s += I[r][c] * M[k][c]; P[r].push(s); } }
  return P;
})();
function ks(R){ R = R < 0.002 ? 0.002 : R > 0.998 ? 0.998 : R; return (1 - R) * (1 - R) / (2 * R); }
function ksInv(K){ return 1 + K - Math.sqrt(K * K + 2 * K); }
var _spec = new Float32Array(7);
/* c1, c2 linear RGB arrays; t = share of c2 (0..1). Writes into out. */
NL.kmMix = function(c1, c2, t, out){
  out = out || [0,0,0];
  for (var k = 0; k < 7; k++){
    var B = BANDS[k];
    var R1 = B[0]*c1[0] + B[1]*c1[1] + B[2]*c1[2], R2 = B[0]*c2[0] + B[1]*c2[1] + B[2]*c2[2];
    _spec[k] = ksInv(ks(R1) * (1 - t) + ks(R2) * t);
  }
  for (var j = 0; j < 3; j++){
    var P = PINV[j], s = 0;
    for (k = 0; k < 7; k++) s += P[k] * _spec[k];
    out[j] = s < 0 ? 0 : s > 1 ? 1 : s;
  }
  return out;
};
/* Pigment-blend `top` over `base` (both RGBA byte arrays) with overall
   strength `amount`; top alpha scales the share. Returns new bytes. */
NL.kmBlend = function(base, top, amount, n){
  var out = new Uint8ClampedArray(base.length), a = [0,0,0], b = [0,0,0], o = [0,0,0];
  for (var i = 0, j = 0; i < n; i++, j += 4){
    var t = amount * top[j + 3] / 255;
    if (t <= 0.001){ out[j]=base[j]; out[j+1]=base[j+1]; out[j+2]=base[j+2]; out[j+3]=base[j+3]; continue; }
    a[0]=S2L[base[j]]; a[1]=S2L[base[j+1]]; a[2]=S2L[base[j+2]];
    b[0]=S2L[top[j]];  b[1]=S2L[top[j+1]];  b[2]=S2L[top[j+2]];
    NL.kmMix(a, b, t > 1 ? 1 : t, o);
    out[j] = NL.l2s(o[0]); out[j+1] = NL.l2s(o[1]); out[j+2] = NL.l2s(o[2]); out[j+3] = Math.max(base[j+3], top[j+3]);
  }
  return out;
};

/* ── Colour from physics ──────────────────────────────────── */
/* CIE 1931 colour-matching functions, multi-lobe fit (Wyman, Sloan &
   Shirley 2013). */
function lobe(x, mu, s1, s2){ var t = (x - mu) / (x < mu ? s1 : s2); return Math.exp(-0.5 * t * t); }
function cmf(l){
  return [1.056*lobe(l,599.8,37.9,31.0) + 0.362*lobe(l,442.0,16.0,26.7) - 0.065*lobe(l,501.1,20.4,26.2),
          0.821*lobe(l,568.8,46.9,40.5) + 0.286*lobe(l,530.9,16.3,31.1),
          1.217*lobe(l,437.0,11.8,36.0) + 0.681*lobe(l,459.0,26.0,13.8)];
}
var LAMS = []; for (var l = 380; l <= 780; l += 5) LAMS.push(l);
var CMF = LAMS.map(cmf);
function planck(lnm, T){
  var lm = lnm * 1e-9, c1 = 3.741771852e-16, c2 = 1.438776877e-2;
  return c1 / (Math.pow(lm, 5) * (Math.exp(c2 / (lm * T)) - 1));
}
function spectrumXYZ(fn){
  var X = 0, Y = 0, Z = 0;
  for (var i = 0; i < LAMS.length; i++){ var s = fn(LAMS[i]); X += s * CMF[i][0]; Y += s * CMF[i][1]; Z += s * CMF[i][2]; }
  return [X, Y, Z];
}
function xyzToLin(x){
  return [ 3.2406*x[0] - 1.5372*x[1] - 0.4986*x[2],
          -0.9689*x[0] + 1.8758*x[1] + 0.0415*x[2],
           0.0557*x[0] - 0.2040*x[1] + 1.0570*x[2]];
}
var D65 = function(l){ return planck(l, 6504); };
var WHITE_Y = spectrumXYZ(D65)[1];
/* Colour of a reflectance spectrum under daylight, linear RGB */
function reflColour(R){
  var xyz = spectrumXYZ(function(l){ return R(l) * D65(l); });
  return xyzToLin([xyz[0] / WHITE_Y, xyz[1] / WHITE_Y, xyz[2] / WHITE_Y]).map(function(v){ return v < 0 ? 0 : v; });
}
function fitBrightest(cols, target){
  var mx = 1e-9;
  cols.forEach(function(c){ mx = Math.max(mx, c[0], c[1], c[2]); });
  var k = target / mx;
  return cols.map(function(c){ return [c[0] * k, c[1] * k, c[2] * k]; });
}
function g1(x, mu, s){ var t = (x - mu) / s; return Math.exp(-0.5 * t * t); }
var WATER_A = [[380,.0114],[400,.00663],[420,.00454],[440,.00635],[460,.0098],[480,.015],[500,.0204],[520,.0477],[540,.0507],
  [560,.0619],[580,.0896],[600,.2224],[620,.2755],[640,.3156],[660,.41],[680,.465],[700,.65],[720,1.17],[740,2.4],[780,2.6]];
function waterAbs(l){
  for (var i = 1; i < WATER_A.length; i++) if (l <= WATER_A[i][0]){
    var a = WATER_A[i-1], b = WATER_A[i], t = (l - a[0]) / (b[0] - a[0]);
    return a[1] + (b[1] - a[1]) * t;
  }
  return 2.6;
}
function airmass(elevDeg){
  var h = Math.max(0.5, elevDeg);
  return 1 / (Math.sin(h * Math.PI / 180) + 0.50572 * Math.pow(h + 6.07995, -1.6364));
}

/* Models and their controls (the Nature Lab builds its sliders from this) */
NL.PHYS_MODELS = {
  blackbody: { name:'Blackbody (heat glow)', params:[
    {id:'tmin', n:'Coolest (K)', min:800, max:6000, st:100, df:1000},
    {id:'tmax', n:'Hottest (K)', min:2000, max:20000, st:100, df:6500},
    {id:'exp',  n:'Exposure', min:0.2, max:4, st:0.1, df:1.4}]},
  sky: { name:'Sky (Rayleigh + haze)', params:[
    {id:'sun',  n:'Sun elevation (°)', min:-4, max:90, st:1, df:8},
    {id:'haze', n:'Haze', min:0, max:1, st:0.05, df:0.3},
    {id:'exp',  n:'Exposure', min:0.3, max:3, st:0.1, df:1}]},
  water: { name:'Water (depth absorption)', params:[
    {id:'dmax', n:'Deepest (m)', min:2, max:80, st:1, df:30},
    {id:'cdom', n:'Tannin / algae', min:0, max:3, st:0.1, df:0.3},
    {id:'sed',  n:'Sediment', min:0, max:3, st:0.1, df:0.4},
    {id:'exp',  n:'Exposure', min:0.3, max:3, st:0.1, df:1}]},
  leaf: { name:'Leaf pigments (chlorophyll)', params:[
    {id:'chl',  n:'Chlorophyll (max)', min:0.2, max:4, st:0.1, df:2.4},
    {id:'car',  n:'Carotenoids', min:0, max:3, st:0.1, df:0.8},
    {id:'ant',  n:'Anthocyanin', min:0, max:3, st:0.1, df:0.4},
    {id:'exp',  n:'Exposure', min:0.3, max:3, st:0.1, df:1}]},
  skin: { name:'Skin pigments (melanin, blood)', params:[
    {id:'mmin', n:'Melanin (least)', min:0, max:4, st:0.1, df:0.3},
    {id:'mmax', n:'Melanin (most)', min:0.5, max:8, st:0.1, df:5},
    {id:'blood',n:'Blood', min:0, max:1, st:0.05, df:0.35},
    {id:'oxy',  n:'Oxygenation', min:0, max:1, st:0.05, df:0.7},
    {id:'exp',  n:'Exposure', min:0.3, max:3, st:0.1, df:1}]}
};
NL.physDefaults = function(model){
  var o = {}; (NL.PHYS_MODELS[model] || NL.PHYS_MODELS.blackbody).params.forEach(function(p){ o[p.id] = p.df; }); return o;
};
/* Returns {c:[6 hex], bg:hex, note:string} */
NL.physPalette = function(model, q){
  q = Object.assign(NL.physDefaults(model), q || {});
  var cols = [], bg, i, t;
  if (model === 'blackbody'){
    var ref = spectrumXYZ(function(l){ return planck(l, q.tmax); })[1];
    for (i = 0; i < 6; i++){
      t = i / 5;
      var T = q.tmin * Math.pow(q.tmax / q.tmin, t);
      var xyz = spectrumXYZ(function(l){ return planck(l, T); });
      var lin = xyzToLin(xyz).map(function(v){ return Math.max(0, v); });
      var mx = Math.max(lin[0], lin[1], lin[2], 1e-12);
      var L = 1 - Math.exp(-q.exp * 2.2 * Math.pow(xyz[1] / ref, 0.35));
      cols.push([lin[0] / mx * L, lin[1] / mx * L, lin[2] / mx * L]);
    }
    bg = [0.0015, 0.001, 0.0008];
  } else if (model === 'sky'){
    var tauR = function(l){ var u = l / 1000; return 0.008569 * Math.pow(u, -4) * (1 + 0.0113 * Math.pow(u, -2) + 0.00013 * Math.pow(u, -4)); };
    var tauM = function(l){ return q.haze * 0.12 * Math.pow(l / 550, -1.3); };
    /* Chappuis ozone band: keeps the twilight zenith blue */
    var tauO = function(l){ return 0.06 * g1(l, 602, 42); };
    var ms = airmass(q.sun), dim = q.sun < 0 ? Math.exp(q.sun * 0.9) : 1;
    var views = [90, 50, 25, 12, 5, 1.5];
    for (i = 0; i < 6; i++){
      var mv = airmass(views[i]);
      /* light scattered toward a high view comes from thinner air higher up */
      var sv = 1 - Math.sin(views[i] * Math.PI / 180), msEff = ms * (0.12 + 0.88 * sv * sv);
      cols.push(xyzToLin(spectrumXYZ(function(l){
        var tr = tauR(l), tm = tauM(l), tt = tr + tm;
        var E = planck(l, 5778) * Math.exp(-(tt + tauO(l)) * msEff) * dim;
        /* looking toward the sun: haze scatters strongly forward near the horizon */
        var fwd = 1 + 8 * sv * sv * sv * (q.sun < 25 ? 1 : 0.3);
        return E * ((tr + tm * fwd) / tt) * (1 - Math.exp(-tt * mv));
      })).map(function(v){ return Math.max(0, v); }));
    }
    cols = fitBrightest(cols, 0.92 * Math.min(1.6, q.exp));
    bg = cols[0].map(function(v){ return v * 0.35; });
  } else if (model === 'water'){
    for (i = 0; i < 6; i++){
      var d = 0.25 * Math.pow(q.dmax / 0.25, i / 5);
      cols.push(reflColour(function(l){
        var a = waterAbs(l) + q.cdom * 0.12 * Math.exp(-0.014 * (l - 440));
        var bb = 0.5 * 0.0038 * Math.pow(400 / l, 4.32) + q.sed * 0.012 * (550 / l);
        var Rinf = 0.33 * bb / (a + bb), Rb = 0.25 + 0.15 * (l - 400) / 300;
        var att = Math.exp(-2 * (a + bb) * d);
        return Rb * att + Rinf * (1 - att);
      }));
    }
    cols = fitBrightest(cols, 0.85 * Math.min(1.5, q.exp));
    bg = cols[5].map(function(v){ return v * 0.4; });
  } else if (model === 'leaf'){
    for (i = 0; i < 6; i++){
      t = i / 5;
      var chl = q.chl * (0.04 + 0.96 * t), ant = q.ant * (1 - t), car = q.car;
      cols.push(reflColour(function(l){
        var A = chl * (1.2 * g1(l, 430, 14) + 0.9 * g1(l, 455, 12) + 1.0 * g1(l, 662, 11) + 0.55 * g1(l, 642, 12) + 0.35 * g1(l, 560, 80))
              + car * (1.0 * g1(l, 450, 18) + 0.8 * g1(l, 482, 16)) + ant * g1(l, 535, 35);
        return 0.03 + 0.55 * Math.exp(-A);
      }));
    }
    cols = cols.map(function(c){ return c.map(function(v){ return Math.min(1, v * q.exp); }); });
    bg = [0.85, 0.82, 0.72];
  } else { /* skin */
    for (i = 0; i < 6; i++){
      var M = q.mmin + (q.mmax - q.mmin) * (i / 5);
      cols.push(reflColour(function(l){
        var mel = M * Math.pow(l / 500, -3.48);
        var hbO = 1.0 * g1(l, 415, 12) + 0.18 * g1(l, 542, 10) + 0.19 * g1(l, 577, 8);
        var hbD = 1.0 * g1(l, 430, 12) + 0.17 * g1(l, 555, 14);
        var hb = q.blood * 3 * (q.oxy * hbO + (1 - q.oxy) * hbD);
        var Te = Math.exp(-0.45 * mel);
        var Rd = (0.35 + 0.3 * Math.min(1, Math.max(0, (l - 450) / 250))) * Math.exp(-hb);
        return 0.04 + Te * Te * Rd;
      }));
    }
    cols = cols.map(function(c){ return c.map(function(v){ return Math.min(1, v * q.exp); }); });
    bg = [0.9, 0.88, 0.84];
  }
  return { c: cols.map(NL.linToHex), bg: NL.linToHex(bg), model: model };
};

window.NL = NL;
})();
