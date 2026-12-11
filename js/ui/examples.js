/* ══════════════════════════════════════════════════════════════════
   EXAMPLES — a curated gallery of artworks made with NeoLeo
   ══════════════════════════════════════════════════════════════════
   Each entry stores the exact settings that produced its image
   (engine, palette, params, background, canvas size, seed, lighting,
   atmosphere), so "Recreate in NeoLeo" rebuilds the piece live in the
   Image Creation Window. Images live in assets/examples/: a full-size
   JPG plus a -thumb.jpg used by the grid.

   Public API: window._examples = {open, close, list}
   ══════════════════════════════════════════════════════════════════ */
(function(){
  'use strict';

  var DIR = 'assets/examples/';

  /* Settings applied before each example's own, so values left over
     from whatever the user was doing don't leak into a recreation. */
  var NEUTRAL_LIGHT = {on:false, l1:{on:false}, l2:{on:false}, bloom:0, ambInt:0};
  var NEUTRAL_ATMO  = {on:false, vig:{str:0, soft:50, col:'#000000'}, fog:{type:'none', den:0},
                       grain:0, aber:0, grade:{temp:0, sat:0, con:0, bri:0}};

  var EXAMPLES = [
    {id:'01-ember-currents', title:'Ember Currents', engineName:'Flow Field', paletteName:'Ember',
     desc:'Three thousand particles follow a curl-noise vector field, each leaving a faint orange trace. A warm point light with bloom sets the centre smouldering.',
     spec:{engine:'flowfield', palette:'ember', bg:'#080403', w:1200, h:1200, seed:1452,
       params:{fp:3000, fl:360, fs:7, fv:2, fw:0.9, fa:26, fc:0.8},
       lighting:{on:true, l1:{on:true, type:'point', col:'#ffb060', int:35, px:50, py:50, rad:650}, bloom:25, ambCol:'#301000', ambInt:8},
       atmosphere:{on:true, vig:{str:45, soft:60, col:'#000000'}, grain:8, grade:{temp:10, sat:10, con:10, bri:0}}}},
    {id:'02-kawaii-truchet', title:'Kawaii Truchet', engineName:'Truchet Tiles', paletteName:'Anime',
     desc:'Square tiles carrying quarter-circle and diagonal arcs, each randomly rotated. Where neighbouring arcs meet they link into endless pastel paths.',
     spec:{engine:'truchet', palette:'anime', bg:'#ffe8f2', w:788, h:1400, seed:1472,
       params:{tr_s:50, tr_w:6, tr_t:'mixed'},
       atmosphere:{on:true, grain:4}}},
    {id:'03-aurora-ribbon', title:'Aurora Ribbon', engineName:'Strange Attractor (de Jong)', paletteName:'Aurora',
     desc:'One and a half million iterations of the Peter de Jong map. A single point, fed back into four sine and cosine terms, folds its own orbit into silk.',
     spec:{engine:'attractor', palette:'aurora', bg:'#010a0e', w:1200, h:1200, seed:5482,
       params:{ai:1500000, ap:0.8, aa:14, at:'dejong'},
       lighting:{on:true, l1:{on:true, type:'point', col:'#00e8ff', int:30, px:50, py:50, rad:600}, bloom:22},
       atmosphere:{on:true, vig:{str:35, soft:60, col:'#000000'}}}},
    {id:'04-vitruvian-study', title:'Vitruvian Study', engineName:'Anatomy', paletteName:'Ink & Paper',
     desc:'NeoLeo’s parametric mannequin in the Vitruvian pose: spheres for joints, capsules for bones, arcs for the ribcage, drawn as a depth-sorted wireframe with a warm halo behind the torso.',
     spec:{engine:'anatomy', palette:'ink', bg:'#1a1208', w:1200, h:1200, seed:1490,
       params:{an_p:'vitruvian', an_v:'front', an_s:'wireframe', an_d:3, an_r:0, an_l:1.8, an_3d:'on', an_om:'off'},
       lighting:{on:true, l1:{on:true, type:'point', col:'#e4c880', int:30, px:50, py:45, rad:520}, bloom:12},
       atmosphere:{on:true, vig:{str:40, soft:65, col:'#000000'}, grain:14, grade:{temp:15, sat:0, con:0, bri:0}}}},
    {id:'05-neon-julia', title:'Neon Julia', engineName:'Julia / Mandelbrot', paletteName:'Neon Circuit',
     desc:'The Julia set for c = −0.8 + 0.156i at 300 iterations, zoomed 1.8×. Colour marks how quickly each point escapes; the spirals trace the boundary between escape and capture.',
     spec:{engine:'julia_set', palette:'neon', bg:'#04000c', w:1200, h:1200, seed:1495,
       params:{js_m:'julia', js_cx:-0.8, js_cy:0.156, js_it:300, js_z:1.8},
       lighting:{on:true, bloom:15},
       atmosphere:{on:true, vig:{str:40, soft:60, col:'#000000'}, aber:6}}},
    {id:'06-ripple-interference', title:'Ripple Interference', engineName:'Wave Interference', paletteName:'Deep Ocean',
     desc:'Seven point sources radiate sine waves across the surface. Where crests meet they reinforce, where crest meets trough they cancel, like caustics on a pool floor.',
     spec:{engine:'interference', palette:'ocean', bg:'#010810', w:1400, h:788, seed:1503,
       params:{wn:7, wf:18, wr:1, wm:'sin'},
       atmosphere:{on:true, vig:{str:30, soft:60, col:'#000000'}}}},
    {id:'07-penrose-rust', title:'Penrose in Rust', engineName:'Penrose Tiling', paletteName:'Rust & Salt',
     desc:'Six rounds of subdivision produce an aperiodic tiling: fivefold order that covers the plane without ever repeating.',
     spec:{engine:'penrose', palette:'rust', bg:'#0c0806', w:1200, h:1200, seed:1506,
       params:{pe_d:6, pe_s:'both'},
       atmosphere:{on:true, vig:{str:40, soft:60, col:'#000000'}, grain:12, grade:{temp:15, sat:0, con:5, bri:0}}}},
    {id:'08-canopy', title:'Canopy', engineName:'Space Colonization', paletteName:'Botanic',
     desc:'Six hundred attraction points pull two root nodes upward. Each branch grows toward the points it has not reached yet, the same rule leaves use to lay down their veins.',
     spec:{engine:'space_colonization', palette:'botanic', bg:'#060d06', w:788, h:1400, seed:1513,
       params:{sc_na:600, sc_nn:2, sc_ki:5, sc_kr:10, sc_lw:6, sc_mb:2000},
       lighting:{on:true, l1:{on:true, type:'point', col:'#c0e048', int:30, px:50, py:20, rad:600}, bloom:12},
       atmosphere:{on:true, vig:{str:30, soft:60, col:'#000000'}}}},
    {id:'09-chladni-plate', title:'Chladni Plate', engineName:'Chladni Figures', paletteName:'Ghost',
     desc:'The (7, 3) vibration mode of a square plate. The dark lines are the nodes that stay still, where sand settles when the plate is bowed.',
     spec:{engine:'chladni', palette:'ghost', bg:'#f0f0f0', w:1200, h:1200, seed:1516,
       params:{ch_m:7, ch_n2:3, ch_sc:1}}},
    {id:'10-earth-marble', title:'Earth Marble', engineName:'Marble / Wood', paletteName:'Earth Strata',
     desc:'Sine bands bent by layered turbulence, the classic recipe for procedural stone, rendered in umber and ochre.',
     spec:{engine:'marble_wood', palette:'earth', bg:'#100c08', w:1200, h:1200, seed:1519,
       params:{mw_t:'marble', mw_sc:5, mw_tw:12, mw_r:1},
       atmosphere:{on:true, vig:{str:35, soft:60, col:'#000000'}}}},

    /* ── Made with the Experimental Tools panel. spec.tool names the
       tool, spec.mode its system/shape (list label or index), and
       spec.sliders the exact control values. ── */
    {id:'11-klein-bottle', title:'Klein Bottle', engineName:'Topological 3D · Klein Bottle', paletteName:'Aurora',
     desc:'A closed surface with no inside and no outside, rendered as a 160 × 160 mesh with iridescent shading and a light wireframe.',
     spec:{tool:'topo', mode:3, palette:'aurora', bg:'#010a0e', w:1200, h:1200, seed:2001,
       sliders:{'topo-resolution':160, 'topo-zoom':55, 'topo-rotation':35, 'topo-wireframe':35, 'topo-deform':0, 'topo-lighting':85, 'topo-twist':0, 'topo-tube':40}}},
    {id:'12-copper-knot', title:'Copper Knot', engineName:'3D · Torus Knot', paletteName:'Earth Strata',
     desc:'A tube wound through itself around a hidden ring, lit as a solid with strong specular highlights. Its streaked metal surface is the Scales texture from the Textures tool, wrapped onto the 3D mesh.',
     spec:{tool:'td', mode:8, palette:'earth', bg:'#100c08', w:1200, h:1200, seed:2009,
       /* 3D samples the last texture the Textures tool generated */
       texture:{mode:7, palette:'rust', bg:'#0c0806', seed:2008, noise:2008, params:[0.5, 0.5, 0.5, 0.6, 0.5]},
       sliders:{'td-resolution':300, 'td-zoom':55, 'td-rotx':20, 'td-roty':15, 'td-rotz':0, 'td-light':25, 'td-specular':75, 'td-wireframe':0, 'td-ambient':30}}},
    {id:'13-botanical-study', title:'Botanical Study', engineName:'Leo Toolset · Botanical Study', paletteName:'Ink & Paper',
     desc:'A notebook page: a flowering stem over a construction circle and grid, with tremulous ink, sanguine chalk, foxing and burnt edges. The signature is turned off. Foxing and chalk marks fall differently on every render.',
     spec:{tool:'leo', mode:'Botanical Study', palette:'ink', bg:'#f4efe4', w:900, h:1200, seed:2015,
       sliders:{'leo-p1':50, 'leo-p2':60, 'leo-p3':50, 'leo-p4':40, 'leo-p5':6, 'leo-p6':50, 'leo-p7':60, 'leo-p8':110, 'leo-p9':100, 'leo-p10':78, 'leo-p11':90, 'leo-p12':14, 'leo-p13':0}}},
    {id:'14-shockwave', title:'Shockwave', engineName:'Motion · Shockwave', paletteName:'Ember',
     desc:'Ten rings expand from a single impact, bent by turbulence as they travel outward.',
     spec:{tool:'motn', mode:'Shockwave', palette:'ember', bg:'#080403', w:1200, h:1200, seed:2014,
       sliders:{'motn-p1':10, 'motn-p2':70, 'motn-p3':40, 'motn-p4':50, 'motn-p5':50}}},
    {id:'15-rust-scales', title:'Rust Scales', engineName:'Textures · Scales', paletteName:'Rust & Salt',
     desc:'One of sixteen procedural textures: overlapping scales built from noise and repetition, in rust and salt tones.',
     spec:{tool:'tex', mode:7, palette:'rust', bg:'#0c0806', w:1200, h:1200, seed:2008, noise:2008,
       sliders:{'tex-p1':50, 'tex-p2':50, 'tex-p3':50, 'tex-p4':60, 'tex-p5':50}}},
    {id:'16-radiolaria', title:'Radiolaria', engineName:'Organic Forms · Radiolaria', paletteName:'Deep Ocean',
     desc:'The glass-shelled plankton Ernst Haeckel drew, rebuilt from parameters: eightfold symmetry, five shell layers and twenty-four spines.',
     spec:{tool:'orgf', mode:'Radiolaria', palette:'ocean', bg:'#010810', w:1200, h:1200, seed:2005,
       sliders:{'orgf-p1':8, 'orgf-p2':24, 'orgf-p3':5, 'orgf-p4':70, 'orgf-p5':70}}},
    {id:'17-crystal-silence', title:'Crystal Silence', engineName:'Probability Painting · Crystal Silence', paletteName:'Void',
     desc:'Six generated paths, each redrawn several times by the stochastic brush. Fracture and scatter turn every stroke into a cluster of crystalline shards.',
     spec:{tool:'pp', mode:'Crystal Silence', palette:'void', bg:'#000000', w:1200, h:1200, seed:6001}},
    {id:'18-neon-twilight', title:'Neon Twilight', engineName:'Chromatic Physics · Light Scattering', paletteName:'Neon Circuit',
     desc:'A sky from the Light Scattering model with the sun low on the horizon, mapped onto the Neon Circuit palette as bands of magenta, indigo, teal and rose.',
     spec:{tool:'chrp', mode:'Light Scattering', palette:'neon', bg:'#000000', w:1400, h:788, seed:5002,
       sliders:{'chrp-p1':15, 'chrp-p2':60, 'chrp-p3':30, 'chrp-p4':50, 'chrp-p5':80}}},
    {id:'19-colour-of-almost', title:'The Colour of Almost', engineName:'Memory Architecture · The Colour of Almost', paletteName:'Anime',
     desc:'Memory Architecture builds images from emotional dimensions rather than objects. This one becomes soft points of light drifting in a rose haze.',
     spec:{tool:'mbd', mode:'The Colour of Almost', palette:'anime', bg:'#1a0a14', w:1200, h:1200, seed:5006,
       sliders:{'mbd-warm':70, 'mbd-weight':75, 'mbd-time':60, 'mbd-dis':50, 'mbd-tex':80, 'mbd-space':60, 'mbd-res':90}}},
    {id:'20-murrays-forest', title:'Murray’s Forest', engineName:'Morphogenesis · Vascular Branching', paletteName:'Botanic',
     desc:'Three trees grown under Murray’s law, where a parent branch’s radius cubed equals the sum of its children’s: the rule shared by trees, lungs and river deltas.',
     spec:{tool:'morph', mode:'Vascular Branching', palette:'botanic', bg:'#060d06', w:1400, h:788, seed:5007,
       sliders:{'morph-p1':30, 'morph-p2':6, 'morph-p3':72, 'morph-p4':30, 'morph-p5':3}}}
  ];

  /* How Recreate drives each Experimental Tool: `list` is the row list
     clicked to pick the mode, `selectFn` the API call used instead,
     `status` the line that reads "Generating…" until an async render
     finishes, `events` marks tools whose sliders only take effect via
     input events, and `clickRenders` tools that render on selection. */
  var EXP_TOOLS = {
    topo:  {label:'Topological 3D',      api:'_TOPO',  selectFn:'selectShape'},
    td:    {label:'3D',                  api:'_TD',    selectFn:'selectShape'},
    tex:   {label:'Textures',            api:'_TEX',   selectFn:'selectTexture'},
    leo:   {label:'Leo Toolset',         api:'_LEO',   list:'leo-sys-list'},
    motn:  {label:'Motion',              api:'_MOTN',  list:'motn-sys-list', status:'motn-status'},
    orgf:  {label:'Organic Forms',       api:'_ORGF',  list:'orgf-sys-list', status:'orgf-status'},
    chrp:  {label:'Chromatic Physics',   api:'_CHRP',  list:'chrp-sys-list', status:'chrp-status'},
    morph: {label:'Morphogenesis',       api:'_MORPH', list:'morph-sys-list', status:'morph-status'},
    mbd:   {label:'Memory Architecture', api:'_MBD',   list:'mbd-arch-list', events:true},
    pp:    {label:'Probability Painting',               list:'pp-expr-list',  clickRenders:true}
  };

  var overlay, modal, grid, lb, lbImg, lbTitle, lbMeta, lbDesc, lbCount, lbDl;
  var current = -1, built = false, touchX = null;

  function esc(s){
    return String(s).replace(/[&<>"']/g, function(c){
      return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];
    });
  }

  function groupOf(ex){ return ex.spec.tool ? 'Experimental Tools' : 'Engines'; }

  function metaLine(ex){
    var s = ex.spec;
    return ex.engineName + ' · ' + ex.paletteName + ' · ' + s.w + ' × ' + s.h + ' · seed ' + s.seed;
  }

  function build(){
    if(built) return;
    built = true;

    overlay = document.createElement('div');
    overlay.id = 'examples-overlay';
    document.body.appendChild(overlay);

    modal = document.createElement('div');
    modal.id = 'examples-modal';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-label', 'Examples gallery');
    modal.innerHTML =
      '<div class="ex-header">' +
        '<div class="ex-heading">' +
          '<div class="ex-title">&#10022; Examples</div>' +
          '<div class="ex-sub">' + EXAMPLES.length + ' works made entirely in NeoLeo, with its engines and its Experimental Tools. Open any piece to see how it was made, or rebuild it live.</div>' +
        '</div>' +
        '<button class="ex-close" id="examples-close" aria-label="Close examples">&#10005;</button>' +
      '</div>' +
      '<div class="ex-body" id="examples-body"></div>';
    document.body.appendChild(modal);
    var body = modal.querySelector('#examples-body');
    var grids = {};
    ['Engines', 'Experimental Tools'].forEach(function(name){
      var count = EXAMPLES.filter(function(ex){ return groupOf(ex) === name; }).length;
      if(!count) return;
      var h = document.createElement('div');
      h.className = 'ex-group';
      h.textContent = name + ' · ' + count;
      body.appendChild(h);
      grids[name] = document.createElement('div');
      grids[name].className = 'ex-grid';
      body.appendChild(grids[name]);
    });

    EXAMPLES.forEach(function(ex, i){
      grid = grids[groupOf(ex)];
      var card = document.createElement('button');
      card.className = 'ex-card';
      card.type = 'button';
      card.setAttribute('aria-label', 'Open ' + ex.title);
      card.innerHTML =
        '<img src="' + DIR + ex.id + '-thumb.jpg" alt="' + esc(ex.title) + '" loading="lazy" ' +
          'width="' + ex.spec.w + '" height="' + ex.spec.h + '">' +
        '<span class="ex-cap">' +
          '<span class="ex-cap-title">' + esc(ex.title) + '</span>' +
          '<span class="ex-cap-meta">' + esc(ex.engineName) + ' · ' + esc(ex.paletteName) + '</span>' +
        '</span>';
      card.addEventListener('click', function(){ openLightbox(i); });
      grid.appendChild(card);
    });

    lb = document.createElement('div');
    lb.id = 'examples-lightbox';
    lb.setAttribute('role', 'dialog');
    lb.setAttribute('aria-modal', 'true');
    lb.innerHTML =
      '<button class="ex-lb-close" id="ex-lb-close" aria-label="Close">&#10005;</button>' +
      '<button class="ex-lb-nav ex-lb-prev" id="ex-lb-prev" aria-label="Previous">&#9664;</button>' +
      '<button class="ex-lb-nav ex-lb-next" id="ex-lb-next" aria-label="Next">&#9654;</button>' +
      '<div class="ex-lb-stage"><img id="ex-lb-img" alt=""></div>' +
      '<div class="ex-lb-info">' +
        '<div class="ex-lb-row">' +
          '<span class="ex-lb-title" id="ex-lb-title"></span>' +
          '<span class="ex-lb-count" id="ex-lb-count"></span>' +
        '</div>' +
        '<div class="ex-lb-meta" id="ex-lb-meta"></div>' +
        '<div class="ex-lb-desc" id="ex-lb-desc"></div>' +
        '<div class="ex-lb-actions">' +
          '<button class="ex-btn ex-btn-primary" id="ex-lb-recreate">&#8635; Recreate in NeoLeo</button>' +
          '<a class="ex-btn" id="ex-lb-download" download>&#8595; Download JPG</a>' +
        '</div>' +
      '</div>';
    document.body.appendChild(lb);
    lbImg   = lb.querySelector('#ex-lb-img');
    lbTitle = lb.querySelector('#ex-lb-title');
    lbMeta  = lb.querySelector('#ex-lb-meta');
    lbDesc  = lb.querySelector('#ex-lb-desc');
    lbCount = lb.querySelector('#ex-lb-count');
    lbDl    = lb.querySelector('#ex-lb-download');

    overlay.addEventListener('click', close);
    modal.querySelector('#examples-close').addEventListener('click', close);
    lb.querySelector('#ex-lb-close').addEventListener('click', closeLightbox);
    lb.querySelector('#ex-lb-prev').addEventListener('click', function(){ step(-1); });
    lb.querySelector('#ex-lb-next').addEventListener('click', function(){ step(1); });
    lb.querySelector('#ex-lb-recreate').addEventListener('click', function(){
      if(current >= 0) recreate(EXAMPLES[current]);
    });
    lb.addEventListener('click', function(e){
      if(e.target === lb || e.target.classList.contains('ex-lb-stage')) closeLightbox();
    });
    lb.addEventListener('touchstart', function(e){
      touchX = e.touches.length === 1 ? e.touches[0].clientX : null;
    }, {passive:true});
    lb.addEventListener('touchend', function(e){
      if(touchX === null) return;
      var dx = e.changedTouches[0].clientX - touchX;
      touchX = null;
      if(Math.abs(dx) > 50) step(dx < 0 ? 1 : -1);
    });
  }

  function isOpen(){ return !!(modal && modal.classList.contains('open')); }
  function lbOpen(){ return !!(lb && lb.classList.contains('open')); }

  function open(){
    build();
    overlay.classList.add('open');
    modal.classList.add('open');
  }

  function close(){
    if(!built) return;
    closeLightbox();
    overlay.classList.remove('open');
    modal.classList.remove('open');
  }

  function openLightbox(i){
    build();
    current = (i + EXAMPLES.length) % EXAMPLES.length;
    var ex = EXAMPLES[current];
    lbImg.src = DIR + ex.id + '.jpg';
    lbImg.alt = ex.title;
    lbTitle.textContent = ex.title;
    lbCount.textContent = (current + 1) + ' / ' + EXAMPLES.length;
    lbMeta.textContent = metaLine(ex);
    lbDesc.textContent = ex.desc;
    lbDl.href = DIR + ex.id + '.jpg';
    lbDl.setAttribute('download', 'NeoLeo-' + ex.title.replace(/[^a-z0-9]+/gi, '-') + '.jpg');
    lb.classList.add('open');
  }

  function closeLightbox(){
    if(lb) lb.classList.remove('open');
    current = -1;
  }

  function step(d){
    if(current < 0) return;
    openLightbox(current + d);
  }

  function merge(base, extra){
    var out = JSON.parse(JSON.stringify(base));
    if(extra) Object.keys(extra).forEach(function(k){ out[k] = extra[k]; });
    return out;
  }

  function sleep(ms){ return new Promise(function(r){ setTimeout(r, ms); }); }

  /* Recreations paint over the whole canvas, so the drawing layer is
     cleared too; the undo snapshot taken first keeps it recoverable. */
  function clearDrawingLayer(){
    var lc = typeof window._getActiveLayerCtx === 'function' ? window._getActiveLayerCtx() : null;
    if(!lc) return;
    lc.clearRect(0, 0, lc.canvas.width, lc.canvas.height);
    if(typeof window._layersCompositeFn === 'function') window._layersCompositeFn();
  }

  function recreate(ex){
    if(ex.spec.tool) recreateExperimental(ex);
    else recreateEngine(ex);
  }

  /* Experimental Tools draw on the drawing layer over a plain background.
     Selecting a mode re-renders, so that render must finish before the
     stored sliders are applied and the final seeded render runs. */
  async function waitStatus(id){
    if(!id){ await sleep(60); return; }
    var el = document.getElementById(id), t0 = Date.now();
    await sleep(40);
    while(el && /^Generating/.test(el.textContent) && Date.now() - t0 < 20000) await sleep(80);
  }

  async function recreateExperimental(ex){
    var s = ex.spec, T = EXP_TOOLS[s.tool];
    var ready = T && typeof window._aiApply === 'function' && typeof window._seed === 'function' &&
                (!T.api || window[T.api]) && (!T.list || document.getElementById(T.list));
    if(!ready){
      if(window.setI) window.setI('Recreate unavailable — the ' + (T ? T.label : s.tool) + ' tool did not load');
      return;
    }
    close();
    if(typeof window.genUndoPush === 'function') window.genUndoPush();
    window._showcaseBatchRunning = true;
    try{
      if(typeof window._setCanvasSize === 'function') window._setCanvasSize(s.w, s.h);
      if(s.texture && window._TEX && typeof window._TEX.renderDirect === 'function'){
        /* Regenerate the texture off-screen so the Textures tool's cache
           holds what this piece was wrapped in. */
        window._aiApply({palette: s.texture.palette, canvas: {bg: s.texture.bg}});
        var off = document.createElement('canvas');
        off.width = s.w; off.height = s.h;
        if(s.texture.noise != null && window._TEX.seedNoise) window._TEX.seedNoise(s.texture.noise);
        window._seed(s.texture.seed);
        window._TEX.renderDirect(off.getContext('2d'), s.w, s.h, s.texture.mode, s.texture.params);
      }
      window._aiApply({
        palette: s.palette,
        canvas: {bg: s.bg},
        lighting: merge(NEUTRAL_LIGHT, s.lighting),
        atmosphere: merge(NEUTRAL_ATMO, s.atmosphere)
      });
      clearDrawingLayer();
      if(s.noise != null && window._TEX && window._TEX.seedNoise) window._TEX.seedNoise(s.noise);
      if(T.selectFn){
        window[T.api][T.selectFn](s.mode);
      } else {
        var rows = Array.prototype.slice.call(document.getElementById(T.list).children);
        var row = rows.filter(function(r){ return r.textContent.indexOf(s.mode) !== -1; })[0];
        if(!row) throw new Error('mode "' + s.mode + '" not found');
        row.click();
      }
      await waitStatus(T.status);
      Object.keys(s.sliders || {}).forEach(function(id){
        var el = document.getElementById(id);
        if(!el) return;
        el.value = s.sliders[id];
        if(T.events) el.dispatchEvent(new Event('input', {bubbles:true}));
      });
      if(T.events) await sleep(400);
      if(!T.clickRenders){
        clearDrawingLayer();
        window._seed(s.seed);
        window[T.api].render();
        await waitStatus(T.status);
      }
      if(window.setI) window.setI('Recreated example: ' + ex.title + ' — adjust it under Experimental Tools › ' + T.label +
        (s.tool === 'pp' ? ' (Probability Painting stays active for your brush)' : ''));
    } catch(err){
      if(window.setI) window.setI('Recreate failed: ' + err.message);
    } finally {
      window._showcaseBatchRunning = false;
    }
  }

  /* Rebuild an engine example from its stored settings. The bg-change
     re-render is suppressed while settings are applied, then a single
     generate() renders with the stored seed. */
  function recreateEngine(ex){
    var s = ex.spec;
    if(typeof window._aiApply !== 'function' || typeof window.generate !== 'function'){
      if(window.setI) window.setI('Recreate unavailable — the AI command module did not load');
      return;
    }
    close();
    if(typeof window.genUndoPush === 'function') window.genUndoPush();
    clearDrawingLayer();
    window._showcaseBatchRunning = true;
    try{
      if(typeof window._setCanvasSize === 'function') window._setCanvasSize(s.w, s.h);
      window._aiApply({engine: s.engine});
      window.eng = s.engine;
      window._engineSelected = true;
      if(typeof window.buildP === 'function') window.buildP(s.engine);
      window._aiApply({
        palette: s.palette,
        params: s.params || {},
        canvas: {bg: s.bg},
        lighting: merge(NEUTRAL_LIGHT, s.lighting),
        atmosphere: merge(NEUTRAL_ATMO, s.atmosphere)
      });
      document.querySelectorAll('.eng').forEach(function(b){
        b.classList.toggle('on', b.dataset.e === s.engine);
      });
    } finally {
      window._showcaseBatchRunning = false;
    }
    var si = document.getElementById('si2');
    if(si) si.value = s.seed;
    window.lseed = s.seed;
    window.generate();
    if(typeof window._focusOnParams === 'function') window._focusOnParams();
    if(window.setI) window.setI('Recreated example: ' + ex.title);
  }

  document.addEventListener('keydown', function(e){
    if(!lbOpen() && !isOpen()) return;
    if(e.key === 'Escape'){ if(lbOpen()) closeLightbox(); else close(); }
    else if(lbOpen() && e.key === 'ArrowRight') step(1);
    else if(lbOpen() && e.key === 'ArrowLeft') step(-1);
  });

  function init(){
    var btn = document.getElementById('examples-btn');
    if(btn) btn.addEventListener('click', function(){ isOpen() ? close() : open(); });
  }

  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  window._examples = {
    open: open,
    close: close,
    openItem: function(i){ open(); openLightbox(i); },
    list: function(){ return EXAMPLES.map(function(e){ return {id:e.id, title:e.title, spec:e.spec}; }); }
  };
})();
