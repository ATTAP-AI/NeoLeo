/* ══════════════════════════════════════════════════════════════
   REFERENCE IMAGES: search outside picture sources and import ONLY
   public-domain or CC0 images, for use as references in NeoLeo.

   Public API
     window._refImages.open() / .close() / .toggle() / .isOpen()
     window._refImages.creditsText()   plain-text attribution list
     window._refImages.copyCredits()   copies it; returns a Promise
     window._refProvenance             array of every import:
       {title, creator, date, source, rights, credit, pageUrl,
        imageUrl, importedAt, usedAs}; persisted in localStorage
        under "neoleo.refProvenance.v1".

   "Use as image" re-encodes the picture as a JPEG File and hands it to
   window.loadUploadFile() (js/upload/upload.js), the same path the
   Upload drop zone uses. "Use as Nature Lab source" calls
   window._natureLab.setReference(img, meta).

   Canvas safety: every import is downloaded with fetch(mode:'cors'),
   decoded from the downloaded Blob and redrawn on an off-screen canvas,
   so the app's canvases only ever receive same-origin data URLs.
   A source whose image host does not send Access-Control-Allow-Origin
   cannot be imported at all; nothing falls back to a tainting load.
   Thumbnails are plain <img> elements and never touch a canvas.

   SOURCE CHECKS (2026-12-11: curl with "Origin: http://localhost:8093",
   then fetch()/crossOrigin image loads from a page on localhost:8093)

   INCLUDED
   - The Met (collectionapi.metmuseum.org): API sends ACAO "*".
     /public/collection/v1/search was retired on 2026-10-01 (HTTP 410);
     /v1.1/search (offset/limit) is used. Its isPublicDomain filter
     still lets some non-public-domain objects through, so every object
     is checked for isPublicDomain === true. Image host
     images.metmuseum.org: the origin sends ACAO "*", but cached copies
     from the Imperva CDN arrive without it, and plain URLs failed in
     the browser. A unique query string forces a fresh copy that carries
     the header, so imports add "nlref=<random>" (verified in curl and
     in the browser).
   - Smithsonian Open Access (api.si.edu, api.data.gov key): API sends
     ACAO "*". The key must go in the api_key query parameter, because
     sending it as an X-Api-Key header triggers a CORS preflight that
     api.si.edu answers with 403. Images come from
     ids.si.edu/ids/deliveryService, which always sends ACAO "*".
     DEMO_KEY reported x-ratelimit-limit: 10. Only media whose usage
     access is "CC0" is shown.
   - NASA Image and Video Library (images-api.nasa.gov): search and
     /asset/{id} send ACAO "*". The image host images-assets.nasa.gov
     (S3 behind CloudFront) is only partly usable: S3 sends ACAO "*",
     but copies CloudFront cached from non-CORS requests come back
     without it, and query strings do not get around that. In a browser
     sample, 13 of 24 items imported from at least one size. The
     importer tries every size the asset list offers, and if all fail it
     says so and links to the NASA page. Partner images (ESA, JAXA, a
     university, an observatory...) are flagged "Check credit" and need
     an extra confirmation click before import.
   - NASA GIBS WMS (gibs.earthdata.nasa.gov): GetCapabilities and
     GetMap send ACAO "*" on every response, including CloudFront hits.
     JPEGs up to 4096 px were tested, and every layer name below came
     from GetCapabilities and returned a real image.

   EXCLUDED
   - Art Institute of Chicago (api.artic.edu, www.artic.edu/iiif/2):
     both return a Cloudflare "Just a moment..." challenge (HTTP 403,
     HTML, no ACAO) to curl, and a browser fetch from localhost:8093
     fails with a CORS error. No browser can use it at the moment.
   - Cleveland Museum of Art (openaccess-api.clevelandart.org): the API
     works (ACAO "*", the cc0 filter works), but the image CDN
     openaccess-cdn.clevelandart.org sends no ACAO on image GETs
     (cf-cache-status HIT); cache-busted requests returned 522 or timed
     out. A browser crossOrigin load fails, so its images cannot be
     imported without tainting the canvas.
   ══════════════════════════════════════════════════════════════ */
(function(){
'use strict';
if (window._refImages && window._refImages.__refImages) return;

/* ── Constants ─────────────────────────────────────────────── */
var MAX_RESULTS      = 24;
var DETAIL_BATCH     = 6;                 /* parallel Met object requests */
var FETCH_TIMEOUT    = 20000;
var IMAGE_TIMEOUT    = 90000;
var MAX_IMPORT_EDGE  = 2400;              /* px, long edge after import   */
var MAX_DOWNLOAD     = 25 * 1024 * 1024;  /* skip bigger files            */
var UPLOAD_LIMIT     = 5 * 1024 * 1024;   /* loadUploadFile() limit       */
var PROV_MAX         = 300;
var LS_PROV  = 'neoleo.refProvenance.v1';
var LS_SIKEY = 'neoleo.refImages.siKey';
var LS_SRC   = 'neoleo.refImages.source';
var DEMO_KEY = 'DEMO_KEY';
var PD = 'Public domain', CC0 = 'CC0', CHECK = 'Check credit';

/* ── Small helpers ─────────────────────────────────────────── */
function clean(s, max){
  s = String(s == null ? '' : s).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  if (max && s.length > max) s = s.slice(0, max - 1) + '…';
  return s;
}
function https(u){ return u ? String(u).replace(/^http:\/\//i, 'https://') : ''; }
function safeHref(u){ u = https(u); return /^https:\/\/[^\s"'<>]+$/i.test(u) ? u : ''; }
function lsGet(k){ try { return localStorage.getItem(k); } catch (e) { return null; } }
function lsSet(k, v){ try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} }
function appStatus(msg){ try { if (typeof setI === 'function') setI(msg); } catch (e) {} }
function debounce(fn, ms){
  var t = null;
  function d(){ var a = arguments; clearTimeout(t); t = setTimeout(function(){ t = null; fn.apply(null, a); }, ms); }
  d.cancel = function(){ clearTimeout(t); t = null; };
  return d;
}
function userErr(msg){ var e = new Error(msg); e.refUser = true; return e; }
function cancelErr(){ var e = new Error('cancelled'); e.refCancel = true; return e; }
function abortErr(){ var e = new Error('aborted'); e.name = 'AbortError'; return e; }
function addParam(u, k, v){ return u + (u.indexOf('?') < 0 ? '?' : '&') + k + '=' + encodeURIComponent(v); }
function stripBust(u){ return String(u || '').replace(/([?&])nlref=[^&]*(&|$)/, function(m, a, b){ return b ? a : ''; }).replace(/[?&]$/, ''); }
/* upload.js writes the file name into innerHTML, so keep it to safe
   ASCII characters (accents are dropped rather than replaced). */
function safeFileName(t){
  var s = String(t || 'reference');
  try { s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); } catch (e) {}
  s = s.replace(/[^A-Za-z0-9 ._()-]+/g, '_').replace(/_+/g, '_').trim().slice(0, 60);
  return s || 'reference';
}
/* Build a DOM element; text always goes in via textContent. */
function h(tag, props, kids){
  var el = document.createElement(tag);
  if (props) Object.keys(props).forEach(function(k){
    var v = props[k];
    if (v == null || v === false) return;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  });
  (kids || []).forEach(function(c){
    if (c == null || c === false) return;
    el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
  });
  return el;
}
function link(href, text){
  var u = safeHref(href);
  if (!u) return h('span', {text: text});
  return h('a', {href: u, target: '_blank', rel: 'noopener noreferrer', referrerpolicy: 'no-referrer', text: text});
}

/* ── Rights: spotting non-NASA parties ─────────────────────── */
/* Upper-case agency / institution acronyms (case-sensitive so NASA's
   "Aura" satellite is not mistaken for AURA, the observatory group). */
var PARTNER_ACRONYM = /\b(ESA|JAXA|CSA|ISRO|DLR|CNES|ASI|CNSA|KARI|ESO|STScI|AURA|NOAO|NOIRLab|NRAO|NSF|CfA|IPAC|2MASS|MPIA|SwRI|JHUAPL|APL|MSSS|ASU|SSI|INAF|CNRS|IRAP|LASP|ALMA|UCLA|MIT|UCSC|UCSB|USRA)\b/;
var PARTNER_WORD = /(universit\w*|\buniv\b\.?|observator\w*|sternwarte|institut\w*|college|academy|max[- ]planck|harvard|smithsonian|caltech|california institute of technology|cornell|princeton|stanford|keck|subaru|european space agency|japan aerospace|canadian space agency|roscosmos|spacex|boeing|lockheed|northrop|airbus|maxar|digitalglobe|planet labs|blue origin|sierra space|axiom space|getty images|reuters|associated press|\bap photo|\bafp\b|courtesy|copyright|©|\(c\)\s*\d|used with permission|all rights reserved)/i;
/* JPL is run for NASA by Caltech; those phrases are NASA's own credit. */
function stripNasaOwn(s){
  return s.replace(/JPL\s*[-\/,]?\s*Caltech/gi, 'JPL')
          .replace(/Caltech\s*[-\/]\s*JPL/gi, 'JPL')
          .replace(/(JPL|Jet Propulsion Laboratory)[^.;]{0,80}?(Caltech|California Institute of Technology)/gi, 'JPL')
          .replace(/(Caltech|California Institute of Technology)[^.;]{0,60}?(manages|operates)[^.;]{0,40}?(JPL|Jet Propulsion Laboratory)/gi, 'JPL')
          .replace(/Goddard Institute for Space Studies/gi, 'NASA GISS');
}
function partnerCheck(text){
  var s = stripNasaOwn(String(text || ''));
  var m = s.match(PARTNER_ACRONYM) || s.match(PARTNER_WORD);
  return m ? {term: m[0].trim()} : null;
}
/* NASA descriptions often end with an explicit "Credit: ..." line. */
function creditFromText(text){
  var m = String(text || '').match(/\b(?:image\s+)?credits?\s*:\s*([^\n]{3,160})/i);
  return m ? clean(m[1].replace(/\s*(?:\.|;)\s*$/, ''), 140) : '';
}

/* ── Network ───────────────────────────────────────────────── */
/* fetch JSON with a timeout, mapped to plain-language errors.
   `msgs` may map HTTP status codes to messages. */
function fetchJSON(url, label, signal, msgs){
  var ctrl = new AbortController(), timedOut = false;
  var tid = setTimeout(function(){ timedOut = true; ctrl.abort(); }, FETCH_TIMEOUT);
  function onAbort(){ ctrl.abort(); }
  if (signal){ if (signal.aborted) ctrl.abort(); else signal.addEventListener('abort', onAbort); }
  function done(){ clearTimeout(tid); if (signal) signal.removeEventListener('abort', onAbort); }
  return fetch(url, {mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer', signal: ctrl.signal})
    .then(function(r){
      if (!r.ok){
        if (msgs && msgs[r.status]) throw userErr(msgs[r.status]);
        if (r.status === 429) throw userErr(label + ' says there have been too many requests. Wait a while and try again.');
        throw userErr(label + ' answered with error ' + r.status + '. Try again later.');
      }
      return r.json().catch(function(){ throw userErr(label + ' sent a reply NeoLeo could not read.'); });
    }, function(err){
      if (signal && signal.aborted) throw abortErr();
      if (timedOut) throw userErr(label + ' took too long to answer. Try again.');
      throw userErr('Could not reach ' + label + '. Check your internet connection. The service may be down or may be blocking browser requests (CORS).');
    })
    .then(function(v){ done(); return v; }, function(e){ done(); throw e; });
}

/* Run fn over items in sequential batches of `limit` parallel calls,
   stopping early once stop(results) is true. A failed call is skipped,
   but if nothing at all succeeds the first error is thrown. */
function batchMap(items, limit, fn, stop, signal, onProgress){
  var out = [], i = 0, firstErr = null, failures = 0;
  function next(){
    if (signal && signal.aborted) return Promise.reject(abortErr());
    if (i >= items.length || (stop && stop(out))){
      if (!out.length && failures && firstErr) return Promise.reject(firstErr);
      return Promise.resolve(out);
    }
    var batch = items.slice(i, i + limit); i += limit;
    return Promise.all(batch.map(function(x){
      return fn(x).then(function(v){ return v; }, function(e){ failures++; if (!firstErr) firstErr = e; return null; });
    })).then(function(res){
      res.forEach(function(v){ if (v) out.push(v); });
      if (onProgress) onProgress(out.length);
      return next();
    });
  }
  return next();
}

/* ── Sources ───────────────────────────────────────────────── */
/* Item shape shared by every source:
   {source, sourceLabel, id, title, creator, date, thumb, preview,
    pageUrl, rights, rightsNote, credit, flagReason, bustCache,
    importUrls (array) or importVia (lazy resolver id)}            */

/* The Met */
function metItem(o){
  if (!o || o.isPublicDomain !== true || !o.primaryImageSmall) return null;
  var small = https(o.primaryImageSmall), full = https(o.primaryImage);
  return {
    source: 'met', sourceLabel: 'The Met', id: String(o.objectID),
    title: clean(o.title, 200) || 'Untitled',
    creator: clean(o.artistDisplayName, 120) || clean(o.culture, 80),
    date: clean(o.objectDate, 60),
    thumb: small, preview: small,
    importUrls: full ? [full, small] : [small], bustCache: true,
    pageUrl: https(o.objectURL) || ('https://www.metmuseum.org/art/collection/search/' + encodeURIComponent(o.objectID)),
    rights: PD,
    rightsNote: 'The Met marks this object as public domain (Open Access).',
    credit: 'The Metropolitan Museum of Art' + (o.creditLine ? ', ' + clean(o.creditLine, 200) : '')
  };
}
function metSearch(q, signal, onProgress){
  var url = 'https://collectionapi.metmuseum.org/public/collection/v1.1/search?hasImages=true&isPublicDomain=true&offset=0&limit=72&q=' + encodeURIComponent(q);
  return fetchJSON(url, 'The Met', signal).then(function(d){
    var ids = (d && Array.isArray(d.objectIDs)) ? d.objectIDs : [];
    return batchMap(ids, DETAIL_BATCH, function(id){
      return fetchJSON('https://collectionapi.metmuseum.org/public/collection/v1/objects/' + encodeURIComponent(id), 'The Met', signal).then(metItem);
    }, function(out){ return out.length >= MAX_RESULTS; }, signal, onProgress);
  }).then(function(items){ return items.slice(0, MAX_RESULTS); });
}

/* Smithsonian Open Access */
function siKey(){ var k = lsGet(LS_SIKEY); return (k && /^[A-Za-z0-9_-]{8,80}$/.test(k)) ? k : DEMO_KEY; }
function firstContent(arr){
  if (!Array.isArray(arr)) return '';
  for (var i = 0; i < arr.length; i++) if (arr[i] && arr[i].content) return clean(arr[i].content, 140);
  return '';
}
function siItem(row){
  var c = (row && row.content) || {}, dnr = c.descriptiveNonRepeating || {}, ft = c.freetext || {};
  var media = (dnr.online_media && dnr.online_media.media) || [];
  var itemAccess = dnr.metadata_usage && dnr.metadata_usage.access;
  var m = null;
  for (var i = 0; i < media.length; i++){
    var mm = media[i];
    if (!mm || mm.type !== 'Images' || !mm.idsId) continue;
    var acc = mm.usage && mm.usage.access;
    if (acc ? acc === 'CC0' : itemAccess === 'CC0'){ m = mm; break; }
  }
  if (!m) return null;
  var base = 'https://ids.si.edu/ids/deliveryService?id=' + encodeURIComponent(m.idsId);
  var unit = clean(dnr.data_source, 120) || clean(row.unitCode, 40);
  var creditLine = firstContent(ft.creditLine);
  return {
    source: 'si', sourceLabel: 'Smithsonian', id: String(row.id || m.idsId),
    title: clean(row.title || (dnr.title && dnr.title.content), 200) || 'Untitled',
    creator: firstContent(ft.name), date: firstContent(ft.date),
    thumb: base + '&max=300', preview: base + '&max=900',
    importUrls: [base + '&max=' + MAX_IMPORT_EDGE, base + '&max=1200'],
    pageUrl: safeHref(dnr.record_link) || safeHref(dnr.guid) || ('https://collections.si.edu/search/results.htm?q=' + encodeURIComponent(row.title || '')),
    rights: CC0,
    rightsNote: 'Smithsonian Open Access marks this image CC0 (no rights reserved).',
    credit: (unit ? unit + ', ' : '') + 'Smithsonian Institution' + (creditLine ? '. ' + creditLine : '')
  };
}
function siSearch(q, signal){
  var words = q.replace(/[:()\[\]{}"^~*?\\\/!+&|]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!words) return Promise.resolve([]);
  var query = '(' + words + ') AND online_media_type:Images AND media_usage:CC0';
  var url = 'https://api.si.edu/openaccess/api/v1.0/search?rows=60&q=' + encodeURIComponent(query) + '&api_key=' + encodeURIComponent(siKey());
  var demo = siKey() === DEMO_KEY;
  return fetchJSON(url, 'the Smithsonian', signal, {
    403: demo ? 'api.data.gov refused DEMO_KEY. Paste your own free key above.' : 'api.data.gov refused your key. Check it, or switch back to DEMO_KEY.',
    429: demo ? 'DEMO_KEY has used up its small hourly allowance. Paste your own free api.data.gov key above, or wait an hour.' : 'Your api.data.gov key hit its rate limit. Wait a while and try again.'
  }).then(function(d){
    var rows = (d && d.response && d.response.rows) || [];
    return rows.map(siItem).filter(Boolean).slice(0, MAX_RESULTS);
  });
}

/* NASA Image and Video Library */
function nasaItem(it){
  var d = it && it.data && it.data[0];
  if (!d || d.media_type !== 'image' || !d.nasa_id) return null;
  var thumb = '';
  (it.links || []).forEach(function(l){ if (!thumb && l && l.rel === 'preview' && l.href) thumb = https(l.href); });
  if (!thumb) return null;
  var who = [d.photographer, d.secondary_creator].map(function(x){ return clean(x, 140); }).filter(Boolean);
  var chk = partnerCheck([d.photographer, d.secondary_creator, d.title, d.description].join(' \n '));
  var stated = creditFromText(d.description);
  var credit = 'NASA' + (d.center ? ' (' + clean(d.center, 20) + ')' : '') + (who.length ? ' / ' + who.join(' / ') : '') +
               (stated && who.join(' ').indexOf(stated) < 0 ? '. Credit line: ' + stated : '');
  return {
    source: 'nasa', sourceLabel: 'NASA Image Library', id: String(d.nasa_id),
    title: clean(d.title, 200) || String(d.nasa_id),
    creator: who.join(' / ') || ('NASA' + (d.center ? ' ' + clean(d.center, 20) : '')),
    date: clean(d.date_created, 40).slice(0, 10),
    thumb: thumb, preview: thumb.replace(/~thumb\.(jpe?g|png)$/i, '~medium.$1'),
    importVia: 'nasa',
    pageUrl: 'https://images.nasa.gov/details/' + encodeURIComponent(d.nasa_id),
    rights: chk ? CHECK : PD, flagReason: chk ? 'its NASA record mentions “' + chk.term + '”' : '',
    rightsNote: chk ? 'NASA-made media has no US copyright, but this item may come from a partner.'
                    : 'Made by NASA, so it has no US copyright. NASA asks to be credited.',
    credit: credit
  };
}
function nasaSearch(q, signal){
  var url = 'https://images-api.nasa.gov/search?media_type=image&page_size=30&q=' + encodeURIComponent(q);
  return fetchJSON(url, 'the NASA Image Library', signal).then(function(d){
    var items = (d && d.collection && d.collection.items) || [];
    return items.map(nasaItem).filter(Boolean).slice(0, MAX_RESULTS);
  });
}
function nasaAssets(item, signal){
  if (item._assets) return Promise.resolve(item._assets);
  return fetchJSON('https://images-api.nasa.gov/asset/' + encodeURIComponent(item.id), 'the NASA Image Library', signal).then(function(d){
    var hrefs = ((d && d.collection && d.collection.items) || []).map(function(x){ return https(x && x.href); }).filter(Boolean);
    var rank = function(u){ return /~large\./i.test(u) ? 0 : /~orig\./i.test(u) ? 1 : /~medium\./i.test(u) ? 2 : /~small\./i.test(u) ? 3 : 4; };
    var imgs = hrefs.filter(function(u){ return /\.(jpe?g|png)$/i.test(u) && !/~thumb\./i.test(u); })
                    .sort(function(a, b){ return rank(a) - rank(b); });
    item._assets = {images: imgs, meta: hrefs.filter(function(u){ return /metadata\.json$/i.test(u); })[0] || ''};
    return item._assets;
  });
}
/* NASA's per-file metadata often carries the real credit (XMP:Credit,
   copyright notices). Best effort: if it cannot be read the search
   fields have already been checked. */
function nasaCreditCheck(item){
  if (item._metaChecked) return Promise.resolve(item);
  if (item._metaPromise) return item._metaPromise;
  item._metaPromise = nasaAssets(item).then(function(a){
    return a.meta ? fetchJSON(a.meta, 'the NASA Image Library') : null;
  }).then(function(meta){
    item._metaChecked = true;
    if (!meta || typeof meta !== 'object') return item;
    var parts = [], notice = '';
    Object.keys(meta).forEach(function(k){
      var v = meta[k];
      if (Array.isArray(v)) v = v.join(' ');
      if (typeof v !== 'string' || !v.trim()) return;
      if (/credit|copyright|rights|owner|artist|creator|byline|:source$/i.test(k)) parts.push(v);
      if (!notice && /copyright|rights/i.test(k) && !/public domain|^\s*nasa\b/i.test(v)) notice = v;
    });
    var chk = partnerCheck(parts.join(' \n ')), why = '';
    if (chk) why = 'its file metadata mentions “' + chk.term + '”';
    else if (notice) why = 'its file metadata has a copyright notice (“' + clean(notice, 60) + '”)';
    if (why && item.rights !== CHECK){
      item.rights = CHECK;
      item.flagReason = why;
      item.rightsNote = 'NASA-made media has no US copyright, but this file’s own metadata points to another party.';
    }
    return item;
  }, function(){
    item._metaChecked = true;   /* best effort: the search fields were already checked */
    return item;
  });
  return item._metaPromise;
}

/* NASA GIBS (Earth imagery via WMS) */
var GIBS_WMS = 'https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi';
var GIBS_LAYERS = [
  {id: 'MODIS_Terra_CorrectedReflectance_TrueColor', label: 'MODIS Terra, true colour (daily)', time: true, min: '2000-02-24', who: 'NASA MODIS (Terra)'},
  {id: 'MODIS_Aqua_CorrectedReflectance_TrueColor', label: 'MODIS Aqua, true colour (daily)', time: true, min: '2002-07-03', who: 'NASA MODIS (Aqua)'},
  {id: 'VIIRS_NOAA20_CorrectedReflectance_TrueColor', label: 'VIIRS NOAA-20, true colour (daily)', time: true, min: '2018-01-05', who: 'NASA/NOAA VIIRS (NOAA-20)'},
  {id: 'MODIS_Terra_CorrectedReflectance_Bands721', label: 'MODIS Terra, false colour 7-2-1 (daily: ice, water, burn scars)', time: true, min: '2000-02-24', who: 'NASA MODIS (Terra)'},
  {id: 'BlueMarble_NextGeneration', label: 'Blue Marble (cloud-free mosaic)', time: false, dateText: '2004', who: 'NASA Earth Observatory Blue Marble'},
  {id: 'BlueMarble_ShadedRelief_Bathymetry', label: 'Blue Marble shaded relief + sea-floor depth', time: false, dateText: '', who: 'NASA Earth Observatory Blue Marble'},
  {id: 'SRTM_Color_Index', label: 'SRTM elevation, colour index', time: false, dateText: '2000', who: 'NASA/NGA Shuttle Radar Topography Mission'},
  {id: 'ASTER_GDEM_Greyscale_Shaded_Relief', label: 'ASTER GDEM shaded relief, grey', time: false, dateText: '', who: 'ASTER GDEM, a product of Japan’s METI and NASA', partner: 'it is a joint product of Japan’s METI and NASA'},
  {id: 'ASTER_GDEM_Color_Shaded_Relief', label: 'ASTER GDEM shaded relief, colour', time: false, dateText: '', who: 'ASTER GDEM, a product of Japan’s METI and NASA', partner: 'it is a joint product of Japan’s METI and NASA'},
  {id: 'VIIRS_Black_Marble', label: 'Black Marble night lights (2016)', time: false, fixedTime: '2016-01-01', dateText: '2016', who: 'NASA Black Marble (VIIRS)', dark: true}
];
/* Dates checked by eye on 2026-12-11 for a mostly clear MODIS Terra view. */
var GIBS_REGIONS = [
  {id: 'himalaya',  label: 'Himalaya (Everest region)',            bbox: [84.5, 26.5, 89.5, 29.8],   date: '2025-11-15'},
  {id: 'namib',     label: 'Namib Sand Sea dunes',                 bbox: [14.4, -25.6, 16.0, -24.0], date: '2025-06-15'},
  {id: 'erg',       label: 'Sahara: Grand Erg Oriental dunes',     bbox: [6.5, 29.0, 10.0, 32.0],    date: '2025-03-10'},
  {id: 'richat',    label: 'Sahara: Richat Structure',             bbox: [-12.0, 20.6, -11.0, 21.6], date: '2025-02-10'},
  {id: 'lena',      label: 'Lena River delta (Siberia)',           bbox: [122.0, 72.0, 130.5, 74.0], date: '2021-07-21'},
  {id: 'ganges',    label: 'Ganges–Brahmaputra delta',        bbox: [88.0, 21.4, 91.5, 23.8],   date: '2025-02-15'},
  {id: 'greenland', label: 'Greenland ice (Disko Bay)',            bbox: [-52.5, 68.5, -48.0, 70.5], date: '2025-07-20'},
  {id: 'reef',      label: 'Great Barrier Reef',                   bbox: [146.0, -19.8, 149.0, -17.3], date: '2024-08-15'},
  {id: 'iceland',   label: 'Iceland',                              bbox: [-24.8, 63.2, -13.2, 66.7], date: '2024-08-29'},
  {id: 'amazon',    label: 'Amazon: Rio Negro meets the Amazon',   bbox: [-61.5, -4.0, -58.5, -2.5], date: '2025-08-20'},
  {id: 'okavango',  label: 'Okavango Delta',                       bbox: [22.0, -20.0, 24.0, -18.5], date: '2025-07-05'},
  {id: 'bahamas',   label: 'Bahamas banks',                        bbox: [-79.0, 23.0, -75.5, 25.5], date: '2025-03-01'},
  {id: 'patagonia', label: 'Patagonian ice field',                 bbox: [-74.5, -51.5, -72.0, -48.0], date: '2024-04-10'},
  {id: 'custom',    label: 'Custom box (type coordinates)'}
];
function gibsLayer(id){ for (var i = 0; i < GIBS_LAYERS.length; i++) if (GIBS_LAYERS[i].id === id) return GIBS_LAYERS[i]; return GIBS_LAYERS[0]; }
function gibsRegion(id){ for (var i = 0; i < GIBS_REGIONS.length; i++) if (GIBS_REGIONS[i].id === id) return GIBS_REGIONS[i]; return GIBS_REGIONS[0]; }
function num4(x){ return String(Math.round(x * 10000) / 10000); }
/* Size the request so the picture isn't stretched sideways (EPSG:4326
   pixels are square in degrees, which widens high latitudes). */
function gibsDims(bb, longEdge){
  var mid = (bb[1] + bb[3]) / 2 * Math.PI / 180;
  var a = ((bb[2] - bb[0]) * Math.max(0.05, Math.cos(mid))) / (bb[3] - bb[1]);
  a = Math.max(0.25, Math.min(4, a));
  return a >= 1 ? [longEdge, Math.max(64, Math.round(longEdge / a))] : [Math.max(64, Math.round(longEdge * a)), longEdge];
}
function gibsUrl(L, bb, time, longEdge){
  var d = gibsDims(bb, longEdge);
  return GIBS_WMS + '?SERVICE=WMS&REQUEST=GetMap&VERSION=1.1.1&SRS=EPSG:4326&STYLES=&FORMAT=image/jpeg' +
    '&LAYERS=' + encodeURIComponent(L.id) + '&BBOX=' + bb.map(num4).join(',') +
    '&WIDTH=' + d[0] + '&HEIGHT=' + d[1] + (time ? '&TIME=' + time : '');
}
function gibsItem(layerId, regionLabel, bb, date, size){
  var L = gibsLayer(layerId);
  var time = L.time ? date : (L.fixedTime || '');
  var wv = 'https://worldview.earthdata.nasa.gov/?v=' + bb.map(num4).join(',') + '&l=' + encodeURIComponent(L.id) + (L.time ? '&t=' + date : '');
  return {
    source: 'gibs', sourceLabel: 'NASA GIBS', id: L.id + '|' + bb.join(',') + '|' + time,
    layerId: L.id, dark: !!L.dark,
    title: regionLabel + ' — ' + L.label,
    creator: L.who, date: L.time ? date : (L.dateText || ''),
    thumb: gibsUrl(L, bb, time, 400), preview: gibsUrl(L, bb, time, 760),
    importUrls: [gibsUrl(L, bb, time, size), gibsUrl(L, bb, time, Math.min(size, 1600))],
    pageUrl: wv,
    rights: L.partner ? CHECK : PD, flagReason: L.partner || '',
    rightsNote: L.partner ? 'Free to use from NASA’s archive, but ' + L.partner + ', so check the credit terms.'
                          : 'NASA Earth imagery has no US copyright and no use restrictions. NASA asks to be credited.',
    credit: 'Imagery: NASA Global Imagery Browse Services (GIBS), part of NASA EOSDIS. ' + L.who + '.'
  };
}

var SOURCES = [
  {id: 'met', label: 'The Met (Metropolitan Museum of Art)', short: 'The Met', search: metSearch, auto: true,
   placeholder: 'e.g. fern, waves, horse, botanical',
   note: 'Paintings, prints, photos and objects from The Met in New York. Only objects The Met marks as public domain are shown.'},
  {id: 'si', label: 'Smithsonian Open Access', short: 'the Smithsonian', search: siSearch, auto: false,
   placeholder: 'e.g. butterfly, orchid, shell, mineral',
   note: 'Images from the Smithsonian’s museums, libraries and archives. Only images marked CC0 are shown. Press Enter or Search to run a search, which saves your key’s limited allowance.'},
  {id: 'nasa', label: 'NASA Image and Video Library', short: 'NASA', search: nasaSearch, auto: true,
   placeholder: 'e.g. nebula, aurora, Saturn, Earth',
   note: 'NASA-made pictures have no US copyright, but the library also holds partner images (ESA, JAXA, universities, observatories). Those are marked “Check credit”. NASA’s image server refuses some files to browsers, so the panel tries every size it lists.'},
  {id: 'gibs', label: 'NASA GIBS: satellite views of Earth', short: 'NASA GIBS',
   note: 'Real satellite imagery from NASA GIBS. Pick a layer, a region and a date, and the preview updates by itself. Clouds change every day, so step the date to find a clear view.'},
  {id: 'own', label: 'Your own photo', short: 'Your own photo',
   note: 'To use your own photo, use NeoLeo’s Upload button at the top of the toolbar (or press Shift+U). It takes PNG or JPEG files up to 5 MB. Only use photos you took or have the rights to.'},
  {id: 'aic', label: 'Art Institute of Chicago (unavailable)', disabled: true},
  {id: 'cma', label: 'Cleveland Museum of Art (unavailable)', disabled: true}
];
var UNAVAILABLE_NOTE = 'Not offered: the Art Institute of Chicago currently blocks browser requests, and the Cleveland Museum of Art’s image server doesn’t allow browsers to import its pictures.';
function srcById(id){ for (var i = 0; i < SOURCES.length; i++) if (SOURCES[i].id === id && !SOURCES[i].disabled) return SOURCES[i]; return null; }

/* ── Import: download → clean off-screen canvas → JPEG ─────── */
function fetchImageBlob(url, signal){
  var ctrl = new AbortController(), timedOut = false;
  var tid = setTimeout(function(){ timedOut = true; ctrl.abort(); }, IMAGE_TIMEOUT);
  function onAbort(){ ctrl.abort(); }
  if (signal){ if (signal.aborted) ctrl.abort(); else signal.addEventListener('abort', onAbort); }
  function done(){ clearTimeout(tid); if (signal) signal.removeEventListener('abort', onAbort); }
  return fetch(url, {mode: 'cors', credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer', signal: ctrl.signal})
    .then(function(r){
      if (!r.ok) throw userErr('error ' + r.status);
      var len = +(r.headers.get('content-length') || 0);
      if (len > MAX_DOWNLOAD){ ctrl.abort(); throw userErr('file too large (' + (len / 1048576).toFixed(0) + ' MB)'); }
      var ct = r.headers.get('content-type') || '';
      if (ct && !/^image\//i.test(ct)) throw userErr('not an image (' + clean(ct, 40) + ')');
      return r.blob();
    }, function(e){
      if (signal && signal.aborted) throw abortErr();
      var err = userErr(timedOut ? 'timed out' : 'blocked (no cross-origin permission) or unreachable');
      err.refCors = !timedOut;
      throw err;
    })
    .then(function(b){ done(); return b; }, function(e){ done(); throw e; });
}
function decodeViaImg(blob){
  return new Promise(function(res, rej){
    var u = URL.createObjectURL(blob), im = new Image();
    im.onload = function(){ res({src: im, w: im.naturalWidth, h: im.naturalHeight, release: function(){ URL.revokeObjectURL(u); }}); };
    im.onerror = function(){ URL.revokeObjectURL(u); rej(userErr('the file is not an image NeoLeo can read')); };
    im.src = u;
  });
}
function decodeBlob(blob){
  if (typeof createImageBitmap === 'function'){
    return createImageBitmap(blob).then(function(bm){
      return {src: bm, w: bm.width, h: bm.height, release: function(){ try { bm.close(); } catch (e) {} }};
    }, function(){ return decodeViaImg(blob); });
  }
  return decodeViaImg(blob);
}
function blobToCanvas(blob){
  return decodeBlob(blob).then(function(d){
    try {
      if (!d.w || !d.h) throw userErr('the image file is empty or damaged');
      var s = Math.min(1, MAX_IMPORT_EDGE / Math.max(d.w, d.h));
      var c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(d.w * s)); c.height = Math.max(1, Math.round(d.h * s));
      var x = c.getContext('2d');
      x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
      x.drawImage(d.src, 0, 0, c.width, c.height);
      x.getImageData(0, 0, 1, 1);   /* throws if tainted; Blob data never is */
      return c;
    } finally { d.release(); }
  });
}
/* Try each URL in turn until one downloads with CORS permission. */
function fetchClean(urls, bust, signal, onTry){
  var i = 0, errs = [];
  urls = urls.filter(function(u, k){ return u && urls.indexOf(u) === k; });
  function next(){
    if (signal && signal.aborted) return Promise.reject(abortErr());
    if (i >= urls.length){ var e = userErr('all failed'); e.refTries = errs; return Promise.reject(e); }
    var u = urls[i++];
    if (onTry) onTry(i, urls.length);
    var req = bust ? addParam(u, 'nlref', Date.now().toString(36) + Math.random().toString(36).slice(2, 8)) : u;
    return fetchImageBlob(req, signal).then(blobToCanvas).then(function(c){ return {canvas: c, url: stripBust(u)}; })
      .catch(function(err){
        if (err && err.name === 'AbortError') throw err;
        errs.push(err); return next();
      });
  }
  return next();
}
function importFailMessage(item, err){
  var tries = (err && err.refTries) || [];
  var allCors = tries.length && tries.every(function(e){ return e && e.refCors; });
  if (item.source === 'nasa' && allCors)
    return 'NASA’s image server sent every size of this file without cross-origin permission (it serves an old cached copy), so NeoLeo can’t import it safely. Try again later, pick another image, or download it from the NASA page and use Upload.';
  if (allCors)
    return 'Couldn’t download this image: ' + item.sourceLabel + ' didn’t allow the browser to use it, or the connection failed. Try again later.';
  var why = tries.map(function(e){ return e && e.message; }).filter(Boolean).slice(0, 3).join('; ');
  return 'Couldn’t download this image from ' + item.sourceLabel + (why ? ' (' + why + ')' : '') + '.';
}
function canvasToJpeg(c){
  function enc(cv, q){
    return new Promise(function(res, rej){
      cv.toBlob(function(b){ if (b) res(b); else rej(userErr('Could not encode the image.')); }, 'image/jpeg', q);
    });
  }
  return enc(c, 0.92).then(function(b){ return b.size <= UPLOAD_LIMIT ? b : enc(c, 0.8); }).then(function(b){
    if (b.size <= UPLOAD_LIMIT) return b;
    var s = document.createElement('canvas');
    s.width = Math.round(c.width * 0.7); s.height = Math.round(c.height * 0.7);
    s.getContext('2d').drawImage(c, 0, 0, s.width, s.height);
    return enc(s, 0.8);
  });
}
function waitFor(test, ms){
  return new Promise(function(res){
    var t0 = Date.now();
    (function tick(){
      var v = null; try { v = test(); } catch (e) {}
      if (v) return res(v);
      if (Date.now() - t0 > ms) return res(null);
      setTimeout(tick, 60);
    })();
  });
}
/* Hand the JPEG to the app's own upload pipeline (js/upload/upload.js). */
function toUploadPipeline(blob, item){
  if (typeof window.loadUploadFile !== 'function') return Promise.reject(userErr('NeoLeo’s Upload feature isn’t loaded on this page.'));
  var name = safeFileName(item.title) + '.jpg', file;
  try { file = new File([blob], name, {type: 'image/jpeg', lastModified: Date.now()}); }
  catch (e) { file = blob; try { file.name = name; } catch (e2) {} }
  var before = window.uploadedImg, errEl = document.getElementById('u-err');
  window.loadUploadFile(file);
  return waitFor(function(){
    if (window.uploadedImg && window.uploadedImg !== before) return 'ok';
    if (errEl && errEl.style.display === 'block') return 'err';
    return null;
  }, 15000).then(function(r){
    if (r === 'err') throw userErr('Upload said: ' + clean(errEl.textContent, 120));
    if (r !== 'ok') throw userErr('The Upload feature didn’t finish loading the image.');
    /* Show the upload controls, the same way Export's "Upload to canvas" does. */
    if (typeof window.openPanel === 'function'){
      window.openPanel('upload-panel');
      document.querySelectorAll('.tbtn').forEach(function(b){ b.classList.toggle('on', b.dataset.t === 'upload'); });
    }
  });
}
function natureLabReady(){ return !!(window._natureLab && typeof window._natureLab.setReference === 'function'); }
function toNatureLab(blob, meta){
  if (!natureLabReady()) return Promise.reject(userErr('Nature Lab isn’t loaded on this page.'));
  return new Promise(function(res, rej){
    var fr = new FileReader();
    fr.onload = function(){
      var img = new Image();
      img.onload = function(){
        try { Promise.resolve(window._natureLab.setReference(img, meta)).then(function(){ res(); }, rej); }
        catch (e) { rej(e); }
      };
      img.onerror = function(){ rej(userErr('Could not prepare the image for Nature Lab.')); };
      img.src = fr.result;
    };
    fr.onerror = function(){ rej(userErr('Could not read the downloaded image.')); };
    fr.readAsDataURL(blob);
  });
}

/* ── Provenance log ────────────────────────────────────────── */
function loadProv(){
  try {
    var a = JSON.parse(lsGet(LS_PROV) || '[]');
    if (!Array.isArray(a)) return [];
    return a.filter(function(r){ return r && typeof r === 'object' && typeof r.title === 'string'; }).slice(-PROV_MAX);
  } catch (e) { return []; }
}
var provenance = Array.isArray(window._refProvenance) ? window._refProvenance : [];
loadProv().forEach(function(r){ provenance.push(r); });
window._refProvenance = provenance;
function saveProv(){
  if (provenance.length > PROV_MAX) provenance.splice(0, provenance.length - PROV_MAX);
  try { localStorage.setItem(LS_PROV, JSON.stringify(provenance)); } catch (e) {}
}
function addProv(rec){ provenance.push(rec); saveProv(); renderLog(); }
function creditsText(){
  if (!provenance.length) return '';
  var seen = {}, lines = ['Reference image credits', ''], n = 0;
  for (var i = provenance.length - 1; i >= 0; i--){
    var r = provenance[i], key = (r.source || '') + '|' + (r.pageUrl || r.imageUrl || r.title);
    if (seen[key]) continue; seen[key] = true; n++;
    var head = n + '. “' + (r.title || 'Untitled') + '”' +
      ((r.creator || r.date) ? ' — ' + [r.creator, r.date].filter(Boolean).join(', ') : '');
    lines.push(head);
    lines.push('   Source: ' + (r.source || '') + ' · Rights: ' + (r.rights || 'unknown'));
    if (r.credit) lines.push('   Credit: ' + r.credit);
    if (r.pageUrl) lines.push('   Page: ' + r.pageUrl);
    if (r.importedAt) lines.push('   Imported: ' + String(r.importedAt).slice(0, 10));
    lines.push('');
  }
  lines.push('Rights come from each source’s own records. Check them before commercial use.');
  return lines.join('\n');
}
function copyText(text){
  if (navigator.clipboard && navigator.clipboard.writeText && window.isSecureContext)
    return navigator.clipboard.writeText(text).catch(function(){ return legacyCopy(text); });
  return legacyCopy(text);
}
function legacyCopy(text){
  return new Promise(function(res, rej){
    var ta = h('textarea', {style: 'position:fixed;left:-9999px;top:0;opacity:0', 'aria-hidden': 'true'});
    ta.value = text; document.body.appendChild(ta); ta.select();
    var ok = false; try { ok = document.execCommand('copy'); } catch (e) {}
    document.body.removeChild(ta);
    if (ok) res(); else rej(new Error('copy failed'));
  });
}
function copyCredits(){
  var t = creditsText();
  if (!t) return Promise.reject(userErr('Nothing has been imported yet.'));
  return copyText(t).then(function(){ return t; });
}

/* ── Panel ─────────────────────────────────────────────────── */
var panel = null, els = {}, panelPos = null;
var state = {source: 'met', detail: null, busy: false, searchCtrl: null, importCtrl: null, seq: 0, cache: {}, cacheKeys: []};
var gibs = {layer: GIBS_LAYERS[0].id, region: 'himalaya', date: gibsRegion('himalaya').date, size: 2048, custom: null};

var CSS = [
  '#ref-panel{display:none;position:fixed;z-index:610;width:380px;max-width:calc(100vw - 8px);max-height:calc(100vh - 40px);',
  '  background:#10201f;border:1px solid rgba(255,255,255,0.22);border-radius:8px;box-shadow:0 10px 50px rgba(0,0,0,0.85);',
  '  font-family:inherit;overflow:hidden;flex-direction:column;color:#ffffff;font-size:12px;line-height:1.45;color-scheme:dark;}',
  '#ref-panel.open{display:flex;}',
  '#ref-panel *{box-sizing:border-box;}',
  '#ref-panel [hidden]{display:none !important;}',
  '#ref-head{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:10px 14px;flex-shrink:0;',
  '  border-bottom:1px solid rgba(255,255,255,0.12);background:rgba(0,0,0,0.2);cursor:grab;user-select:none;',
  '  -webkit-user-select:none;touch-action:none;border-radius:8px 8px 0 0;}',
  '#ref-head::before{content:"⠿";color:#ffffff;font-size:14px;line-height:1;}',
  '#ref-head .ref-head-txt{flex:1;min-width:0;}',
  '.ref-title{font-size:14px;font-weight:700;letter-spacing:.06em;color:#ffffff;}',
  '.ref-sub{font-size:12px;color:#ffffff;}',
  '#ref-body{padding:12px 14px 14px;overflow-y:auto;flex:1;-webkit-overflow-scrolling:touch;}',
  '.ref-notice{border:1px solid rgba(40,224,209,0.6);background:rgba(40,224,209,0.1);border-radius:5px;padding:8px 10px;margin-bottom:12px;font-size:12px;color:#ffffff;}',
  '.ref-h{display:block;font-size:13px;font-weight:700;color:#ffffff;margin:0 0 6px;}',
  '.ref-lbl{display:block;font-size:12px;color:#ffffff;margin:8px 0 4px;}',
  '.ref-note{font-size:12px;color:#ffffff;margin:6px 0 10px;}',
  '.ref-in{width:100%;background:rgba(0,0,0,0.35);border:1px solid rgba(255,255,255,0.3);color:#ffffff;font:inherit;font-size:12px;',
  '  padding:6px 8px;border-radius:4px;min-width:0;}',
  '.ref-in::placeholder{color:#ffffff;opacity:.6;}',
  '.ref-in:focus{outline:none;border-color:#28E0D1;box-shadow:0 0 0 1px #28E0D1;}',
  '#ref-panel option{background:#10201f;color:#ffffff;}',
  '#ref-panel option:disabled{color:#ffffff;}',
  '.ref-btn{background:rgba(255,255,255,0.08);border:1px solid rgba(255,255,255,0.35);color:#ffffff;font:inherit;font-size:12px;',
  '  padding:6px 10px;border-radius:4px;cursor:pointer;white-space:nowrap;line-height:1.3;text-decoration:none;',
  '  display:inline-flex;align-items:center;justify-content:center;gap:4px;flex-shrink:0;}',
  '.ref-btn:hover{border-color:#28E0D1;}',
  '.ref-btn:focus-visible{outline:2px solid #28E0D1;outline-offset:1px;}',
  '.ref-btn[disabled]{opacity:.45;cursor:not-allowed;border-color:rgba(255,255,255,0.35);}',
  '.ref-pri{background:rgba(40,224,209,0.22);border-color:#28E0D1;font-weight:700;}',
  '.ref-warnbtn{background:rgba(255,151,66,0.25);border-color:#ff9742;font-weight:700;}',
  '.ref-row{display:flex;gap:6px;align-items:center;margin-bottom:8px;}',
  '.ref-between{justify-content:space-between;}',
  '.ref-box{border:1px solid rgba(255,255,255,0.14);border-radius:6px;padding:10px;margin-bottom:10px;background:rgba(0,0,0,0.15);}',
  '.ref-msg{font-size:12px;color:#ffffff;margin:2px 0 8px;}',
  '.ref-msg:empty{display:none;}',
  '.ref-msg.error,.ref-d-status.error{border-left:3px solid #ff9742;padding-left:8px;}',
  '.ref-msg.ok,.ref-d-status.ok{border-left:3px solid #28E0D1;padding-left:8px;}',
  '.ref-msg.busy::before,.ref-d-status.busy::before{content:"";display:inline-block;width:10px;height:10px;margin-right:6px;',
  '  border:2px solid #28E0D1;border-right-color:transparent;border-radius:50%;animation:refspin .8s linear infinite;vertical-align:-1px;}',
  '@keyframes refspin{to{transform:rotate(360deg)}}',
  '#ref-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px;}',
  '.ref-card{background:rgba(255,255,255,0.05);border:1px solid rgba(255,255,255,0.15);border-radius:6px;padding:6px;cursor:pointer;',
  '  color:#ffffff;display:flex;flex-direction:column;gap:3px;min-width:0;}',
  '.ref-card:hover,.ref-card:focus-visible{border-color:#28E0D1;outline:none;}',
  '.ref-card.sel{border-color:#28E0D1;box-shadow:0 0 0 1px #28E0D1;}',
  '.ref-thumb{aspect-ratio:1/1;background:#000;border-radius:4px;overflow:hidden;display:flex;align-items:center;justify-content:center;font-size:12px;color:#ffffff;}',
  '.ref-thumb img{width:100%;height:100%;object-fit:cover;display:block;}',
  '.ref-clamp{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;word-break:break-word;}',
  '.ref-c-title{font-size:12px;font-weight:700;}',
  '.ref-c-line{font-size:12px;}',
  '.ref-c-src{display:flex;flex-wrap:wrap;gap:4px;align-items:center;font-size:12px;}',
  '.ref-badge{display:inline-block;font-size:12px;font-weight:700;padding:0 6px;border-radius:3px;border:1px solid;color:#ffffff;white-space:nowrap;line-height:1.5;}',
  '.ref-b-pd{border-color:#28E0D1;background:rgba(40,224,209,0.22);}',
  '.ref-b-cc0{border-color:#7fb2ff;background:rgba(127,178,255,0.22);}',
  '.ref-b-chk{border-color:#ff9742;background:rgba(255,151,66,0.28);}',
  '#ref-detail{border:1px solid #28E0D1;border-radius:6px;padding:10px;margin-bottom:12px;background:rgba(0,0,0,0.25);position:relative;}',
  '.ref-d-img{background:#000;border-radius:4px;min-height:120px;display:flex;align-items:center;justify-content:center;margin-bottom:8px;overflow:hidden;font-size:12px;color:#ffffff;}',
  '.ref-d-img img{max-width:100%;max-height:320px;display:block;}',
  '.ref-d-title{font-size:13px;font-weight:700;margin-bottom:4px;word-break:break-word;}',
  '.ref-d-line{font-size:12px;margin-bottom:4px;word-break:break-word;}',
  '.ref-d-status{font-size:12px;margin-top:8px;}',
  '.ref-d-status:empty{display:none;}',
  '.ref-warn{border:1px solid #ff9742;background:rgba(255,151,66,0.15);border-radius:5px;padding:8px;margin:6px 0;font-size:12px;color:#ffffff;}',
  '.ref-actions{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px;}',
  '.ref-log-item{border-top:1px solid rgba(255,255,255,0.12);padding:6px 0;font-size:12px;word-break:break-word;}',
  '#ref-panel a{color:#ffffff;text-decoration:underline;text-decoration-color:#28E0D1;}',
  '#ref-panel a.ref-btn{text-decoration:none;}',
  '#ref-unavail{margin:-4px 0 10px;}',
  '#ref-unavail summary{cursor:pointer;font-size:12px;color:#ffffff;}',
  '.ref-grid4{display:grid;grid-template-columns:1fr 1fr;gap:6px;}',
  '.ref-grid4 label{font-size:12px;color:#ffffff;display:flex;flex-direction:column;gap:3px;}',
  '.ref-sec{margin-top:14px;padding-top:10px;border-top:1px solid rgba(255,255,255,0.14);}'
].join('\n');

var TEMPLATE = [
  '<div id="ref-head">',
  '  <div class="ref-head-txt">',
  '    <div class="ref-title">Reference Images</div>',
  '    <div class="ref-sub">Public-domain and CC0 pictures only</div>',
  '  </div>',
  '  <button type="button" id="ref-close" class="ref-btn">Close</button>',
  '</div>',
  '<div id="ref-body">',
  '  <div class="ref-notice">The rights shown here come from each source’s own records. Those records can be wrong, so check the source page before any commercial use.</div>',
  '  <label class="ref-h" for="ref-src">Source</label>',
  '  <select id="ref-src" class="ref-in"></select>',
  '  <div id="ref-src-note" class="ref-note"></div>',
  '  <details id="ref-unavail" class="ref-note"><summary>Why are two sources unavailable?</summary><div id="ref-unavail-txt" style="margin-top:4px"></div></details>',
  '  <div id="ref-sikey" class="ref-box" hidden>',
  '    <label class="ref-h" for="ref-sikey-in">api.data.gov key</label>',
  '    <div class="ref-row"><input id="ref-sikey-in" class="ref-in" type="password" autocomplete="off" spellcheck="false" placeholder="Paste your own key">',
  '      <button type="button" id="ref-sikey-save" class="ref-btn">Save key</button></div>',
  '    <div class="ref-row"><button type="button" id="ref-sikey-demo" class="ref-btn">Use DEMO_KEY</button></div>',
  '    <div id="ref-sikey-note" class="ref-note"></div>',
  '  </div>',
  '  <div id="ref-search" class="ref-row">',
  '    <input id="ref-q" class="ref-in" type="search" autocomplete="off" spellcheck="false" aria-label="Search">',
  '    <button type="button" id="ref-go" class="ref-btn ref-pri">Search</button>',
  '  </div>',
  '  <div id="ref-gibs" class="ref-box" hidden>',
  '    <label class="ref-lbl" for="ref-g-layer">Layer</label><select id="ref-g-layer" class="ref-in"></select>',
  '    <label class="ref-lbl" for="ref-g-region">Region</label><select id="ref-g-region" class="ref-in"></select>',
  '    <div id="ref-g-custom" hidden>',
  '      <div class="ref-note">Box corners in degrees. West must be less than east, and south less than north.</div>',
  '      <div class="ref-grid4">',
  '        <label>West longitude<input id="ref-g-w" class="ref-in" type="number" step="0.1" min="-180" max="180"></label>',
  '        <label>East longitude<input id="ref-g-e" class="ref-in" type="number" step="0.1" min="-180" max="180"></label>',
  '        <label>South latitude<input id="ref-g-s" class="ref-in" type="number" step="0.1" min="-90" max="90"></label>',
  '        <label>North latitude<input id="ref-g-n" class="ref-in" type="number" step="0.1" min="-90" max="90"></label>',
  '      </div>',
  '    </div>',
  '    <label class="ref-lbl" for="ref-g-date">Date</label>',
  '    <div class="ref-row" style="margin-bottom:0">',
  '      <button type="button" id="ref-g-prev" class="ref-btn" aria-label="Previous day">◀</button>',
  '      <input id="ref-g-date" class="ref-in" type="date">',
  '      <button type="button" id="ref-g-next" class="ref-btn" aria-label="Next day">▶</button>',
  '    </div>',
  '    <div id="ref-g-datenote" class="ref-note"></div>',
  '    <label class="ref-lbl" for="ref-g-size">Import size (long edge)</label>',
  '    <select id="ref-g-size" class="ref-in"><option value="1024">1024 px</option><option value="1600">1600 px</option>',
  '      <option value="2048" selected>2048 px</option><option value="2400">2400 px</option></select>',
  '  </div>',
  '  <div id="ref-msg" class="ref-msg" role="status" aria-live="polite"></div>',
  '  <div id="ref-detail" hidden></div>',
  '  <div id="ref-grid"></div>',
  '  <div class="ref-sec">',
  '    <div class="ref-row ref-between"><span class="ref-h" style="margin:0">Imported references</span>',
  '      <span class="ref-row" style="margin:0"><button type="button" id="ref-copy" class="ref-btn">Copy credits</button>',
  '      <button type="button" id="ref-clear" class="ref-btn">Clear</button></span></div>',
  '    <div id="ref-log-msg" class="ref-msg" role="status" aria-live="polite"></div>',
  '    <div id="ref-log"></div>',
  '  </div>',
  '</div>'
].join('\n');

function $(id){ return document.getElementById(id); }
function setMsg(text, kind){ if (!els.msg) return; els.msg.textContent = text || ''; els.msg.className = 'ref-msg' + (kind ? ' ' + kind : ''); }
function setLogMsg(text, kind){ els.logMsg.textContent = text || ''; els.logMsg.className = 'ref-msg' + (kind ? ' ' + kind : ''); }
function badge(rights){
  var cls = rights === CC0 ? 'ref-b-cc0' : rights === CHECK ? 'ref-b-chk' : 'ref-b-pd';
  return h('span', {class: 'ref-badge ' + cls, text: rights === CHECK ? '⚠ ' + CHECK : rights});
}

function build(){
  if (panel) return;
  var st = document.createElement('style'); st.id = 'ref-panel-style'; st.textContent = CSS;
  document.head.appendChild(st);
  panel = document.createElement('div');
  panel.id = 'ref-panel';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', 'Reference Images');
  panel.innerHTML = TEMPLATE;
  document.body.appendChild(panel);
  ['head', 'close', 'src', 'src-note', 'sikey', 'sikey-in', 'sikey-save', 'sikey-demo', 'sikey-note', 'search', 'q', 'go',
   'gibs', 'g-layer', 'g-region', 'g-custom', 'g-w', 'g-e', 'g-s', 'g-n', 'g-date', 'g-prev', 'g-next', 'g-datenote', 'g-size',
   'msg', 'detail', 'grid', 'copy', 'clear', 'log-msg', 'log'].forEach(function(k){
    els[k.replace(/-(\w)/g, function(m, c){ return c.toUpperCase(); })] = $('ref-' + k);
  });

  SOURCES.forEach(function(s){
    els.src.appendChild(h('option', {value: s.id, disabled: !!s.disabled, text: s.label}));
  });
  GIBS_LAYERS.forEach(function(L){ els.gLayer.appendChild(h('option', {value: L.id, text: L.label})); });
  GIBS_REGIONS.forEach(function(R){ els.gRegion.appendChild(h('option', {value: R.id, text: R.label})); });
  $('ref-unavail-txt').textContent = UNAVAILABLE_NOTE;

  wireDrag();
  els.close.addEventListener('click', function(e){ e.stopPropagation(); close(); });
  /* Keep typing inside the panel away from the app's shortcut keys. */
  ['keydown', 'keyup', 'keypress'].forEach(function(t){
    panel.addEventListener(t, function(e){
      var tg = e.target && e.target.tagName;
      if (tg === 'INPUT' || tg === 'SELECT' || tg === 'TEXTAREA') e.stopPropagation();
    });
  });

  els.src.addEventListener('change', function(){ setSource(els.src.value); });
  var debounced = debounce(function(){ runSearch(); }, 600);
  state.debouncedSearch = debounced;
  els.q.addEventListener('input', function(){
    var s = srcById(state.source);
    if (s && s.auto) debounced();
  });
  els.q.addEventListener('keydown', function(e){ if (e.key === 'Enter'){ e.preventDefault(); debounced.cancel(); runSearch(); } });
  els.go.addEventListener('click', function(){ debounced.cancel(); runSearch(); });

  els.sikeySave.addEventListener('click', function(){
    var k = els.sikeyIn.value.trim();
    if (!/^[A-Za-z0-9_-]{8,80}$/.test(k)){ els.sikeyNote.textContent = 'That doesn’t look like an api.data.gov key (letters and numbers only).'; return; }
    lsSet(LS_SIKEY, k); els.sikeyIn.value = ''; clearCache(); renderSiKeyNote();
  });
  els.sikeyDemo.addEventListener('click', function(){ lsSet(LS_SIKEY, null); els.sikeyIn.value = ''; clearCache(); renderSiKeyNote(); });

  var gDeb = debounce(gibsRefresh, 450);
  els.gLayer.addEventListener('change', function(){ gibs.layer = els.gLayer.value; gibsSyncControls(); gDeb(); });
  els.gRegion.addEventListener('change', function(){
    var prev = gibs.region; gibs.region = els.gRegion.value;
    var R = gibsRegion(gibs.region);
    if (R.id === 'custom'){
      if (!gibs.custom){ var pb = gibsRegion(prev).bbox || [84.5, 26.5, 89.5, 29.8]; gibs.custom = pb.slice(); }
      els.gW.value = gibs.custom[0]; els.gS.value = gibs.custom[1]; els.gE.value = gibs.custom[2]; els.gN.value = gibs.custom[3];
    } else if (R.date){ gibs.date = R.date; }
    gibsSyncControls(); gDeb();
  });
  [els.gW, els.gE, els.gS, els.gN].forEach(function(inp){ inp.addEventListener('input', gDeb); });
  els.gDate.addEventListener('change', function(){ if (/^\d{4}-\d{2}-\d{2}$/.test(els.gDate.value)){ gibs.date = els.gDate.value; gDeb(); } });
  els.gPrev.addEventListener('click', function(){ gibsStep(-1); gDeb(); });
  els.gNext.addEventListener('click', function(){ gibsStep(1); gDeb(); });
  els.gSize.addEventListener('change', function(){ gibs.size = +els.gSize.value || 2048; gibsRefresh(); });

  els.copy.addEventListener('click', function(){
    copyCredits().then(function(t){ setLogMsg('Credits copied (' + t.split('\n').filter(function(l){ return /^\d+\./.test(l); }).length + ' items).', 'ok'); },
      function(e){ setLogMsg(e && e.refUser ? e.message : 'Couldn’t copy. Your browser blocked clipboard access.', 'error'); });
  });
  els.clear.addEventListener('click', function(){
    if (!provenance.length){ setLogMsg('The list is already empty.'); return; }
    if (!window.confirm('Clear the list of imported references? Their credits will be removed from this browser.')) return;
    provenance.length = 0; saveProv(); renderLog(); setLogMsg('List cleared.', 'ok');
  });

  var stored = lsGet(LS_SRC);
  setSource(srcById(stored) ? stored : 'met');
  renderLog();
}

function wireDrag(){
  var head = els.head;
  head.addEventListener('pointerdown', function(e){
    if (e.target.closest && e.target.closest('button,select,input,a')) return;
    e.preventDefault();
    if (window.bringToFront) window.bringToFront('ref-panel');
    var r = panel.getBoundingClientRect();
    var d = {sx: e.clientX, sy: e.clientY, ol: r.left, ot: r.top};
    try { head.setPointerCapture(e.pointerId); } catch (_) {}
    head.style.cursor = 'grabbing';
    function mv(ev){
      var nl = Math.max(0, Math.min(window.innerWidth - 60, d.ol + ev.clientX - d.sx));
      var nt = Math.max(0, Math.min(window.innerHeight - 40, d.ot + ev.clientY - d.sy));
      panel.style.left = nl + 'px'; panel.style.top = nt + 'px';
      panelPos = {left: nl, top: nt};
    }
    function up(){
      head.style.cursor = 'grab';
      head.removeEventListener('pointermove', mv);
      head.removeEventListener('pointerup', up);
      head.removeEventListener('pointercancel', up);
    }
    head.addEventListener('pointermove', mv);
    head.addEventListener('pointerup', up);
    head.addEventListener('pointercancel', up);
  });
}

function clearCache(){ state.cache = {}; state.cacheKeys = []; }
function renderSiKeyNote(){
  var own = siKey() !== DEMO_KEY;
  els.sikeyNote.textContent = '';
  els.sikeyNote.appendChild(document.createTextNode(own
    ? 'Using your own key. It is saved only in this browser and sent only to api.si.edu, which needs it in each search address.'
    : 'Using DEMO_KEY, a shared public key that allows only about 10 searches an hour. For more, get a free key at '));
  if (!own){
    els.sikeyNote.appendChild(link('https://api.data.gov/signup/', 'api.data.gov/signup'));
    els.sikeyNote.appendChild(document.createTextNode(' and paste it here. It is saved only in this browser.'));
  }
}

function setSource(id){
  var s = srcById(id) || srcById('met');
  state.source = s.id; lsSet(LS_SRC, s.id);
  els.src.value = s.id;
  els.srcNote.textContent = s.note;
  els.sikey.hidden = s.id !== 'si';
  els.search.hidden = !s.search;
  els.gibs.hidden = s.id !== 'gibs';
  if (s.placeholder) els.q.placeholder = s.placeholder;
  if (state.searchCtrl){ state.searchCtrl.abort(); state.searchCtrl = null; }
  if (state.debouncedSearch) state.debouncedSearch.cancel();
  state.seq++;
  hideDetail(); els.grid.textContent = ''; setMsg('');
  if (s.id === 'si'){ renderSiKeyNote(); if (els.q.value.trim().length >= 2) setMsg('Press Enter or Search to search the Smithsonian.'); }
  if (s.id === 'gibs'){ gibsSyncControls(); gibsRefresh(); }
  else if (s.search && s.auto && els.q.value.trim().length >= 2) runSearch();
}

function runSearch(){
  var s = srcById(state.source);
  if (!s || !s.search) return;
  var q = els.q.value.trim();
  if (state.searchCtrl){ state.searchCtrl.abort(); state.searchCtrl = null; }
  var seq = ++state.seq;
  if (q.length < 2){ setMsg(q ? 'Type at least 2 letters.' : ''); els.grid.textContent = ''; return; }
  var key = s.id + '|' + q.toLowerCase() + (s.id === 'si' ? '|' + siKey() : '');
  if (state.cache[key]){ renderResults(state.cache[key], s, q); return; }
  var ctrl = new AbortController(); state.searchCtrl = ctrl;
  setMsg('Searching ' + s.short + '…', 'busy');
  s.search(q, ctrl.signal, function(found){
    if (seq === state.seq) setMsg('Searching ' + s.short + '… ' + found + ' found so far', 'busy');
  }).then(function(items){
    if (seq !== state.seq) return;
    state.searchCtrl = null;
    state.cache[key] = items; state.cacheKeys.push(key);
    if (state.cacheKeys.length > 30) delete state.cache[state.cacheKeys.shift()];
    renderResults(items, s, q);
  }).catch(function(err){
    if (seq !== state.seq || (err && err.name === 'AbortError')) return;
    state.searchCtrl = null;
    els.grid.textContent = '';
    setMsg(err && err.refUser ? err.message : 'The search failed: ' + ((err && err.message) || err), 'error');
  });
}

function renderResults(items, s, q){
  els.grid.textContent = '';
  if (!items.length){
    setMsg('No public-domain or CC0 images found for “' + q + '” at ' + s.short + '. Try another word.');
    return;
  }
  var flagged = items.filter(function(it){ return it.rights === CHECK; }).length;
  setMsg(items.length + ' result' + (items.length === 1 ? '' : 's') + ' from ' + s.short +
    (flagged ? ' (' + flagged + ' marked “Check credit”)' : '') + '. Click one for a larger view.');
  items.forEach(function(it){ els.grid.appendChild(card(it)); });
}

function card(item){
  var tw = h('div', {class: 'ref-thumb'});
  var im = h('img', {alt: '', loading: 'lazy', decoding: 'async', referrerpolicy: 'no-referrer'});
  im.addEventListener('error', function(){ tw.textContent = 'No preview'; });
  im.src = item.thumb;
  tw.appendChild(im);
  var meta = [item.creator, item.date].filter(Boolean).join(' · ');
  var c = h('div', {class: 'ref-card', role: 'button', tabindex: '0', title: item.title}, [
    tw,
    h('div', {class: 'ref-c-title ref-clamp', text: item.title}),
    meta ? h('div', {class: 'ref-c-line ref-clamp', text: meta}) : null,
    h('div', {class: 'ref-c-src'}, [h('span', {text: item.sourceLabel}), badge(item.rights)]),
    h('div', {class: 'ref-c-line ref-clamp', text: item.credit})
  ]);
  function pick(){
    Array.prototype.forEach.call(els.grid.querySelectorAll('.ref-card.sel'), function(x){ x.classList.remove('sel'); });
    c.classList.add('sel');
    showDetail(item);
  }
  c.addEventListener('click', pick);
  c.addEventListener('keydown', function(e){ if (e.key === 'Enter' || e.key === ' '){ e.preventDefault(); pick(); } });
  return c;
}

/* ── Detail view ── */
function hideDetail(){
  if (state.importCtrl){ state.importCtrl.abort(); state.importCtrl = null; }
  state.busy = false;
  state.detail = null;
  if (els.detail){ els.detail.hidden = true; els.detail.textContent = ''; }
}
function setDStatus(text, kind){
  var d = els.detail && els.detail.querySelector('.ref-d-status');
  if (!d) return;
  d.textContent = text || ''; d.className = 'ref-d-status' + (kind ? ' ' + kind : '');
}
function showDetail(item, keepScroll){
  hideDetail();
  state.detail = item;
  var d = els.detail;
  d.hidden = false;
  var imgBox = h('div', {class: 'ref-d-img', text: 'Loading preview…'});
  var img = h('img', {alt: item.title, decoding: 'async', referrerpolicy: 'no-referrer'});
  if (item.source === 'gibs') img.crossOrigin = 'anonymous';
  img.addEventListener('load', function(){
    imgBox.textContent = ''; imgBox.appendChild(img);
    if (item.source === 'gibs') gibsBlankCheck(img, item);
  });
  img.addEventListener('error', function(){
    if (!img._fallback && item.thumb && item.thumb !== item.preview){ img._fallback = true; img.src = item.thumb; return; }
    imgBox.textContent = item.source === 'gibs' ? 'Preview failed. NASA GIBS may be busy; try again.' : 'Preview unavailable';
  });
  img.src = item.preview || item.thumb;

  var useImg = h('button', {type: 'button', class: 'ref-btn ref-pri', text: 'Use as image'});
  var nlOK = natureLabReady();
  var useNL = h('button', {type: 'button', class: 'ref-btn', text: 'Use as Nature Lab source', disabled: !nlOK,
    title: nlOK ? 'Send this picture to Nature Lab as its reference' : 'Nature Lab isn’t loaded on this page'});
  useImg.addEventListener('click', function(){ onUse(item, 'image'); });
  useNL.addEventListener('click', function(){ onUse(item, 'nature'); });
  var meta = [item.creator, item.date].filter(Boolean).join(' · ');
  var srcLine = h('div', {class: 'ref-d-line ref-c-src'}, [h('span', {text: 'Source: ' + item.sourceLabel}), badge(item.rights)]);
  var warn = item.rights === CHECK ? h('div', {class: 'ref-warn',
    text: '⚠ Check credit: this may not be public domain because ' + (item.flagReason || 'it may come from a partner') +
          '. Open the source page and check before using it. Importing it needs an extra confirmation.'}) : null;
  var closeBtn = null;
  if (item.source !== 'gibs'){
    closeBtn = h('button', {type: 'button', class: 'ref-btn', text: 'Hide', 'aria-label': 'Hide this preview'});
    closeBtn.addEventListener('click', function(){
      hideDetail();
      Array.prototype.forEach.call(els.grid.querySelectorAll('.ref-card.sel'), function(x){ x.classList.remove('sel'); });
    });
  }
  d.textContent = '';
  [
    h('div', {class: 'ref-row ref-between'}, [h('span', {class: 'ref-h', style: 'margin:0', text: item.source === 'gibs' ? 'Preview' : 'Selected picture'}), closeBtn]),
    imgBox,
    h('div', {class: 'ref-d-title', text: item.title}),
    meta ? h('div', {class: 'ref-d-line', text: meta}) : null,
    srcLine,
    h('div', {class: 'ref-d-line', text: 'Credit: ' + item.credit}),
    h('div', {class: 'ref-d-line', text: item.rightsNote || ''}),
    warn,
    h('div', {class: 'ref-actions'}, [useImg, useNL, link(item.pageUrl, 'Open source page ↗')]),
    h('div', {class: 'ref-confirm'}),
    h('div', {class: 'ref-d-status', role: 'status', 'aria-live': 'polite'})
  ].forEach(function(n){ if (n) d.appendChild(n); });
  var a = d.querySelector('.ref-actions a'); if (a) a.className = 'ref-btn';
  d._buttons = [useImg, useNL];
  if (!keepScroll){
    var body = $('ref-body');
    if (body) body.scrollTop = Math.max(0, d.offsetTop - body.offsetTop - 8);
  }
  /* For NASA, read the file's own metadata early so the badge is right
     before anyone clicks; import waits for this check too. */
  if (item.source === 'nasa' && !item._metaChecked){
    var was = item.rights;
    nasaCreditCheck(item).then(function(){
      if (state.detail === item && item.rights !== was && !state.busy) showDetail(item, true);
    }, function(){});
  }
}
function setButtonsDisabled(on){
  var b = els.detail && els.detail._buttons;
  if (!b) return;
  b[0].disabled = on;
  b[1].disabled = on || !natureLabReady();
}
function showConfirm(item, target){
  var box = els.detail.querySelector('.ref-confirm');
  if (!box) return;
  box.textContent = '';
  var yes = h('button', {type: 'button', class: 'ref-btn ref-warnbtn', text: 'I checked the credit: import it'});
  var no = h('button', {type: 'button', class: 'ref-btn', text: 'Cancel'});
  yes.addEventListener('click', function(){ item._confirmed = true; box.textContent = ''; onUse(item, target); });
  no.addEventListener('click', function(){ box.textContent = ''; setDStatus('Import cancelled.'); });
  box.appendChild(h('div', {class: 'ref-warn'}, [
    h('div', {text: 'This picture may not be public domain because ' + (item.flagReason || 'it may come from a partner') +
      '. Only import it if you have checked the credit on the source page and are allowed to use it.'}),
    h('div', {class: 'ref-actions'}, [yes, no])
  ]));
  yes.focus();
}

function onUse(item, target){
  if (state.busy || state.detail !== item) return;
  if (target === 'nature' && !natureLabReady()){ setDStatus('Nature Lab isn’t loaded on this page.', 'error'); return; }
  state.busy = true; setButtonsDisabled(true);
  var ctrl = new AbortController(); state.importCtrl = ctrl;
  var wasRights = item.rights;
  setDStatus(item.source === 'nasa' ? 'Checking the credit…' : 'Preparing…', 'busy');
  var check = item.source === 'nasa' ? nasaCreditCheck(item) : Promise.resolve(item);
  check.then(function(){
    if (ctrl.signal.aborted) throw abortErr();
    if (item.rights === CHECK && !item._confirmed){
      if (wasRights !== item.rights){ state.busy = false; showDetail(item, true); }
      showConfirm(item, target);
      throw cancelErr();
    }
    if (item.importUrls) return item.importUrls;
    return nasaAssets(item, ctrl.signal).then(function(a){
      if (!a.images.length) throw userErr('NASA lists no downloadable picture for this item.');
      return a.images;
    });
  }).then(function(urls){
    setDStatus('Downloading…', 'busy');
    return fetchClean(urls, !!item.bustCache, ctrl.signal, function(i, n){
      setDStatus('Downloading…' + (n > 1 && i > 1 ? ' (trying another size, ' + i + ' of ' + n + ')' : ''), 'busy');
    }).catch(function(err){
      if (err && (err.name === 'AbortError' || err.refUser && !err.refTries)) throw err;
      throw userErr(importFailMessage(item, err));
    });
  }).then(function(res){
    if (ctrl.signal.aborted) throw abortErr();
    setDStatus('Loading into NeoLeo…', 'busy');
    var rec = {
      title: item.title, creator: item.creator || '', date: item.date || '', source: item.sourceLabel,
      rights: item.rights, credit: item.credit, pageUrl: item.pageUrl || '', imageUrl: res.url,
      importedAt: new Date().toISOString(), usedAs: target === 'nature' ? 'Nature Lab source' : 'image'
    };
    return canvasToJpeg(res.canvas).then(function(blob){
      return (target === 'nature' ? toNatureLab(blob, rec) : toUploadPipeline(blob, item)).then(function(){ return rec; });
    });
  }).then(function(rec){
    addProv(rec);
    var where = target === 'nature' ? 'sent to Nature Lab' : 'loaded as the uploaded image (see the Upload panel)';
    if (state.detail === item) setDStatus('Done: ' + where + '. It has been added to the credits list below.', 'ok');
    appStatus('Reference image ' + (target === 'nature' ? 'sent to Nature Lab' : 'loaded') + ': ' + item.title + ' (' + item.rights + ')');
  }).catch(function(err){
    if (err && err.refCancel){ setDStatus(''); return; }
    if (err && err.name === 'AbortError') return;
    if (state.detail === item) setDStatus(err && err.refUser ? err.message : 'Import failed: ' + ((err && err.message) || err), 'error');
  }).then(function(){
    if (state.importCtrl === ctrl) state.importCtrl = null;
    if (state.detail === item){ state.busy = false; setButtonsDisabled(false); }
  });
}

/* ── GIBS controls ── */
function todayUTC(){ return new Date().toISOString().slice(0, 10); }
function gibsSyncControls(){
  var L = gibsLayer(gibs.layer), R = gibsRegion(gibs.region);
  els.gLayer.value = L.id; els.gRegion.value = R.id; els.gSize.value = String(gibs.size);
  els.gCustom.hidden = R.id !== 'custom';
  els.gDate.min = L.min || '2000-02-24'; els.gDate.max = todayUTC();
  els.gDate.value = gibs.date;
  var on = !!L.time;
  els.gDate.disabled = !on; els.gPrev.disabled = !on; els.gNext.disabled = !on;
  els.gDatenote.textContent = on
    ? 'Daily satellite pass. Black stripes are gaps between passes; if clouds cover the view, step the date.'
    : 'This layer is a fixed composite' + (L.dateText ? ' (' + L.dateText + ')' : '') + ', so the date isn’t used.';
}
function gibsStep(days){
  var t = Date.parse(gibs.date + 'T00:00:00Z');
  if (isNaN(t)) t = Date.now();
  var d = new Date(t + days * 86400000).toISOString().slice(0, 10);
  var L = gibsLayer(gibs.layer), min = L.min || '2000-02-24', max = todayUTC();
  if (d < min) d = min; if (d > max) d = max;
  gibs.date = d; els.gDate.value = d;
}
function gibsReadCustom(){
  var w = parseFloat(els.gW.value), e = parseFloat(els.gE.value), s = parseFloat(els.gS.value), n = parseFloat(els.gN.value);
  if ([w, e, s, n].some(isNaN)) return null;
  if (w < -180 || e > 180 || s < -90 || n > 90 || w >= e || s >= n) return null;
  if (e - w < 0.02 || n - s < 0.02) return null;
  gibs.custom = [w, s, e, n];
  return gibs.custom;
}
function gibsRefresh(){
  if (!isOpen() || state.source !== 'gibs') return;
  var L = gibsLayer(gibs.layer), R = gibsRegion(gibs.region);
  var bb = R.id === 'custom' ? gibsReadCustom() : R.bbox;
  if (!bb){ hideDetail(); setMsg('Enter a valid box: west less than east (−180 to 180) and south less than north (−90 to 90).', 'error'); return; }
  if (L.time && !/^\d{4}-\d{2}-\d{2}$/.test(gibs.date)){ hideDetail(); setMsg('Pick a date.', 'error'); return; }
  var label = R.id === 'custom' ? 'Custom box ' + bb.map(num4).join(', ') : R.label;
  setMsg('Preview below. “Use as image” downloads it at ' + gibs.size + ' px.');
  showDetail(gibsItem(L.id, label, bb, gibs.date, gibs.size), true);
}
/* A daily layer has nothing for days or places without a satellite
   pass; such previews come back black. */
function gibsBlankCheck(img, item){
  if (item.dark) return;
  try {
    var c = document.createElement('canvas'); c.width = 24; c.height = 24;
    var x = c.getContext('2d'); x.drawImage(img, 0, 0, 24, 24);
    var p = x.getImageData(0, 0, 24, 24).data, dark = 0;
    for (var i = 0; i < p.length; i += 4) if (p[i + 3] < 10 || p[i] + p[i + 1] + p[i + 2] < 24) dark++;
    if (dark / (p.length / 4) > 0.6 && state.detail === item)
      setDStatus('This view looks mostly empty, so there is probably no data for that date or area yet. Try an earlier date.', 'error');
  } catch (e) {}
}

/* ── Provenance list ── */
function renderLog(){
  if (!els.log) return;
  els.log.textContent = '';
  if (!provenance.length){
    els.log.appendChild(h('div', {class: 'ref-note', text: 'Nothing imported yet. Every picture you import is listed here with its credit.'}));
    return;
  }
  var shown = 0;
  for (var i = provenance.length - 1; i >= 0 && shown < 30; i--, shown++){
    var r = provenance[i];
    var meta = [r.creator, r.date].filter(Boolean).join(' · ');
    els.log.appendChild(h('div', {class: 'ref-log-item'}, [
      h('div', {style: 'font-weight:700', text: r.title || 'Untitled'}),
      meta ? h('div', {text: meta}) : null,
      h('div', {class: 'ref-c-src'}, [h('span', {text: (r.source || '') + ' · used as ' + (r.usedAs || 'image') + ' · ' + String(r.importedAt || '').slice(0, 10)}), badge(r.rights || PD)]),
      r.credit ? h('div', {text: 'Credit: ' + r.credit}) : null,
      r.pageUrl ? h('div', null, [link(r.pageUrl, 'Source page ↗')]) : null
    ]));
  }
  if (provenance.length > shown)
    els.log.appendChild(h('div', {class: 'ref-note', text: '+ ' + (provenance.length - shown) + ' older imports (included in Copy credits).'}));
}

/* ── Open / close ── */
function isOpen(){ return !!(panel && panel.classList.contains('open')); }
function open(){
  build();
  if (isOpen()){ if (window.bringToFront) window.bringToFront('ref-panel'); return; }
  if (panelPos){ panel.style.left = panelPos.left + 'px'; panel.style.top = panelPos.top + 'px'; }
  else {
    var tb = $('tb'), left = 50;
    if (tb){ var r = tb.getBoundingClientRect(); left = Math.max(4, r.left - 388); }
    panel.style.left = Math.min(left, Math.max(4, window.innerWidth - 384)) + 'px';
    panel.style.top = '10px';
  }
  panel.classList.add('open');
  if (window.bringToFront) window.bringToFront('ref-panel');
  renderLog();
  if (state.source === 'gibs') gibsRefresh();
  else if (state.detail) showDetail(state.detail, true);
  if (!els.search.hidden) try { els.q.focus({preventScroll: true}); } catch (e) {}
}
function close(){
  if (!panel) return;
  panel.classList.remove('open');
  if (state.searchCtrl){ state.searchCtrl.abort(); state.searchCtrl = null; }
  if (state.debouncedSearch) state.debouncedSearch.cancel();
  if (state.importCtrl){ state.importCtrl.abort(); state.importCtrl = null; state.busy = false; setButtonsDisabled(false); }
}

window._refImages = {
  __refImages: true,
  open: open,
  close: close,
  toggle: function(){ if (isOpen()) close(); else open(); },
  isOpen: isOpen,
  creditsText: creditsText,
  copyCredits: copyCredits,
  sources: SOURCES.filter(function(s){ return !s.disabled; }).map(function(s){ return s.id; })
};
})();
