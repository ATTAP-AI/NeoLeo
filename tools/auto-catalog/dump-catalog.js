/* Autonomous Mode catalog dump.
 *
 * Paste into the browser console on a running NeoLeo page (all scripts
 * loaded). It downloads catalog.json: every engine with its controls, the
 * palettes, the Nature Lab effects, hand dynamics and physics models, and
 * the Camera & Lens presets.
 * Save it as tools/auto-catalog/catalog.json, then run
 *   node tools/auto-catalog/build-catalog.mjs
 * to rebuild supabase/functions/neoleo-autonomous/catalog.ts, and redeploy
 * the function. Do this whenever engines, their controls or the camera
 * presets change.
 */
(function(){
  var cat = '', engines = [];
  function walk(el){
    Array.prototype.forEach.call(el.children, function(c){
      if (c.classList && c.classList.contains('eng')){
        var k = c.dataset.e;
        engines.push({key:k, name:(ENAMES[k] || c.textContent.replace(/^\d+\s*—\s*/, '')), cat:cat, params:(PD[k] || [])});
      } else if (c.children && c.children.length){
        walk(c);
      } else {
        var t = (c.textContent || '').trim();
        if (t && t.length < 60) cat = t;
      }
    });
  }
  walk(document.getElementById('eng-body'));
  var listed = {};
  engines.forEach(function(e){ listed[e.key] = 1; });
  Object.keys(ENAMES).forEach(function(k){
    if (!listed[k]) engines.push({key:k, name:ENAMES[k], cat:'(more)', params:PD[k] || []});
  });
  var nl = {fx:{}, order:NLFX.ORDER, hand:NLHand.params, phys:{}};
  NLFX.ORDER.forEach(function(id){ nl.fx[id] = {name:NLFX[id].name || id, params:NLFX[id].params}; });
  Object.keys(NL.PHYS_MODELS).forEach(function(m){ nl.phys[m] = NL.PHYS_MODELS[m]; });
  var cam = window._CAMERA ? {presets:_CAMERA.presets(), fstops:_CAMERA.fstops()} : null;
  var payload = {engines:engines, nl:nl, cam:cam,
    pal:Array.prototype.map.call(document.getElementById('pal').options, function(o){ return [o.value, o.textContent]; })};
  var a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(payload)], {type:'application/json'}));
  a.download = 'catalog.json';
  a.click();
})();
