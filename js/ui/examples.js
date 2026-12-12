/* ══════════════════════════════════════════════════════════════════
   EXAMPLES — a curated gallery of artworks made with NeoLeo
   ══════════════════════════════════════════════════════════════════
   Each entry stores the exact settings that produced its image
   (engine, palette, params, background, canvas size, seed, lighting,
   atmosphere), so "Recreate in NeoLeo" rebuilds the piece live in the
   Image Creation Window. Images live in assets/examples/: a full-size
   JPG plus a -thumb.jpg used by the grid.

   Three kinds of spec:
     engine        {engine, palette, bg, w, h, seed, params, lighting?, atmosphere?}
     experimental  {tool, mode, palette, bg, w, h, seed, sliders, ...}
     filtered      either of the above plus `post`, a list of finishing
                   steps run in order on the flattened render, `adjust`
                   (Image Adjustments) and `rand`, the seed for the
                   filters' random grain:
                     {hum:{amt,wob,pre,edg,ink,dri,pap}}   Humanize
                     {curves:[[channel, preset], ...]}     Curves presets
                     {nat:{grain:{}, jitter:{}, multi:{}}} Naturalize
     happy halluc. an engine spec plus `hh:{rand}`: the Happy Hallucinations
                   drawing-tool overlay, redrawn from the seed it was drawn
                   with, then flattened onto the render
     multi-pass    {bg, w, h, mp:{passes:[{engine, palette, seed, params?,
                   rand, blend}], engBlend, ovrBlend, opacity, decay, blend}}:
                   each pass is an engine render plus its overlay, then all
                   are composited as the Multi-Pass Blend panel does
     shuffle       an engine spec plus `shuf:{cut, dir?, pieces, moved, dist,
                   scatter, turn, turnStyle, flip, gap, gapCol, seed}`: the
                   render is cut up and reassembled by the Shuffle tool
     image density an engine spec (the base image) plus `dens:{layers, opacity,
                   read, fade, blend, punch, drift, scale, rotate, seed, base,
                   engines, examples, engineList?, palList?, exampleIds?}`:
                   layers made and blended by the Image Density tool. The
                   lists pin exactly which engines, palettes (null = the
                   piece's own) and gallery pieces it draws on, so it
                   rebuilds the same as NeoLeo grows
     scene         an engine spec for a Scene engine (landscape, seascape,
                   skyscape, woodland, flowers, cityscape); shown in Scenes
     camera        a scene spec plus `cam:{preset, ...overrides, seed}`: the
                   render is developed by Camera & Lens with that preset and
                   any settings changed from it, using the scene's depth map

   Public API: window._examples = {open, close, openItem, list, recreate}
   ══════════════════════════════════════════════════════════════════ */
(function(){
  'use strict';

  var DIR = 'assets/examples/';

  /* Settings applied before each example's own, so values left over
     from whatever the user was doing don't leak into a recreation. */
  var NEUTRAL_LIGHT = {on:false, l1:{on:false}, l2:{on:false}, bloom:0, ambInt:0};
  var NEUTRAL_ATMO  = {on:false, vig:{str:0, soft:50, col:'#000000'}, fog:{type:'none', den:0},
                       grain:0, aber:0, grade:{temp:0, sat:0, con:0, bri:0}};

  /* Humanize and Naturalize panel defaults: a filtered piece states only
     what it changes, and everything else is put back to these. */
  var HUM_DEFAULTS = {amt:50, wob:50, pre:40, edg:45, ink:35, dri:30, pap:25};
  var NAT_DEFAULTS = {grainType:'film', grainAmt:25, grainSize:1, grainBlend:'overlay', grainMono:true,
                      jitterAmt:2, jitterColor:3, jitterWidth:10,
                      multiPasses:3, multiBlend:'screen', multiOpacity:40,
                      multiSeedDrift:5, multiScaleDrift:2, multiRotDrift:1};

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
       sliders:{'morph-p1':30, 'morph-p2':6, 'morph-p3':72, 'morph-p4':30, 'morph-p5':3}}},

    /* ── Humanize & Filters: a render finished with Humanize, Curves,
       Naturalize and Image Adjustments to read as a hand-made print ── */
    {id:'21-sanguine-studies', title:'Sanguine Studies', engineName:'Lissajous Mesh', paletteName:'Ink & Paper',
     desc:'A sheet of Lissajous figures, the curves two vibrations at right angles trace together, redrawn as a red-chalk study. Humanize presses the lines unevenly and pools pigment where they cross, Curves lifts red and drops green and blue to turn ink into sanguine on toned paper, and Naturalize adds a sandstone tooth.',
     spec:{engine:'lissajous', palette:'ink', bg:'#efe4d0', w:900, h:1200, seed:2421,
       params:{lr:6, lc:4, lt:500, lw:1.6, la:60},
       post:[{hum:{amt:80, wob:35, pre:90, edg:85, ink:80, dri:5, pap:10}},
             {curves:[['r','brighten'], ['b','darken'], ['g','darken']]},
             {nat:{grain:{type:'sand', amt:14, size:2, blend:'multiply'}}}],
       adjust:{con:15}}},
    {id:'22-cyanotype-penrose', title:'Cyanotype Penrose', engineName:'Penrose Tiling', paletteName:'Void',
     desc:'Five rounds of Penrose subdivision in white on Prussian blue, finished like a sun print. Humanize’s paper pass mottles the ground the way an uneven coating does on a cyanotype, Curves pushes blue up and red down, and a paper-fibre grain softens the whites.',
     spec:{engine:'penrose', palette:'void', bg:'#173a73', w:1200, h:1200, seed:2416,
       params:{pe_d:5, pe_s:'both'},
       post:[{hum:{amt:80, wob:25, pre:50, edg:60, ink:20, dri:10, pap:50}},
             {curves:[['b','brighten'], ['r','darken']]},
             {nat:{grain:{type:'paper', amt:35, blend:'soft-light'}}}]}},
    {id:'23-woodcut-contours', title:'Woodcut Contours', engineName:'Contour / Isoline Map', paletteName:'Earth Strata',
     desc:'Twenty-five isolines of a noise terrain, cut like a woodblock. Humanize roughens every edge and pools ink where the lines crowd together, two Curves presets crush the tones toward ink and paper, and sandstone grain with a pixel of jitter adds the grain of the block.',
     spec:{engine:'contour_map', palette:'earth', bg:'#efe3c8', w:1400, h:788, seed:2306,
       params:{ct_l:25, ct_sc:5, ct_w:2, ct_s:'lines'},
       post:[{hum:{amt:80, wob:25, pre:80, edg:95, ink:90, dri:0, pap:10}},
             {curves:[['rgb','contrast'], ['rgb','darken']]},
             {nat:{grain:{type:'sand', amt:20, blend:'multiply'}, jitter:{amt:1, color:0, width:5}}}],
       adjust:{con:20}}},
    {id:'24-wet-on-wet', title:'Wet-on-Wet', engineName:'Watercolor / Wet Media', paletteName:'Anime',
     desc:'Thirty-four translucent washes from the Watercolor engine. Humanize at full colour drift lets the hues wander inside each wash and darkens the pooled edges, Curves deepens the pigment and cools the blues, and paper-fibre grain brings up the tooth of cold-pressed paper.',
     spec:{engine:'watercolor', palette:'anime', bg:'#fbf7ef', w:1200, h:1200, seed:2408,
       params:{wc_l:34, wc_b:1.6, wc_bl:5, wc_w:1.3},
       post:[{hum:{amt:90, wob:80, pre:50, edg:40, ink:80, dri:90, pap:15}},
             {curves:[['rgb','darken'], ['b','brighten']]},
             {nat:{grain:{type:'paper', amt:22, blend:'multiply'}, jitter:{amt:1, color:2, width:10}}}],
       adjust:{sat:35, con:15}}},
    {id:'25-freehand-knot', title:'Freehand Knot', engineName:'Weave / Knot Diagram', paletteName:'Ink & Paper',
     desc:'Eight interlaced circles from the Knot diagram, redrawn as if by hand. Humanize at full wobble bends every perfect arc and lets the pen pressure come and go, an S-curve sharpens the ink, and paper grain finishes the sheet.',
     spec:{engine:'weave_knot', palette:'ink', bg:'#f4efe4', w:1200, h:1200, seed:2400,
       params:{wk_n:8, wk_c:6, wk_w:5, wk_t:'knot'},
       post:[{hum:{amt:100, wob:100, pre:70, edg:60, ink:70, dri:20, pap:12}},
             {curves:[['rgb','contrast']]},
             {nat:{grain:{type:'paper', amt:22, blend:'multiply'}}}]}},
    {id:'26-riso-braid', title:'Riso Braid', engineName:'Weave / Knot Diagram', paletteName:'Anime',
     desc:'Seven braided strands in pink, violet and teal, printed like a risograph. Humanize roughens the strokes, and Naturalize’s multi-pass lays three offset impressions in multiply, the misregistration of a hand-fed press, under a film grain.',
     spec:{engine:'weave_knot', palette:'anime', bg:'#f6efe0', w:1200, h:1200, seed:2406,
       params:{wk_n:7, wk_c:5, wk_w:8, wk_t:'braid'},
       post:[{hum:{amt:70, wob:55, pre:40, edg:50, ink:30, dri:25, pap:8}},
             {curves:[['rgb','contrast']]},
             {nat:{multi:{passes:3, blend:'multiply', opacity:45, seedDrift:50, scaleDrift:0, rotDrift:0},
                   grain:{type:'film', amt:35}}}]}},
    {id:'27-graphite-triangles', title:'Graphite Triangles', engineName:'Delaunay Triangulation', paletteName:'Ghost',
     desc:'A Delaunay triangulation of 140 points, shaded in graphite. Humanize at high pressure and edge roughness turns ruled edges into pencil strokes, Curves darkens the mid-tones, paper grain and jitter add tooth, and Image Adjustments drains the last of the colour.',
     spec:{engine:'delaunay', palette:'ghost', bg:'#f2efe8', w:1200, h:1200, seed:2309,
       params:{dl_n:140, dl_s:'triangles', dl_w:1.2},
       post:[{hum:{amt:85, wob:60, pre:95, edg:95, ink:60, dri:0, pap:12}},
             {curves:[['rgb','darken']]},
             {nat:{grain:{type:'paper', amt:25, blend:'multiply'}, jitter:{amt:2, color:0, width:20}}}],
       adjust:{sat:-100}}},
    {id:'28-cross-processed', title:'Cross-Processed', engineName:'Domain-Warped Noise', paletteName:'Aurora',
     desc:'Domain-warped noise in Aurora colours, treated like slide film developed in the wrong chemistry. The Cross-Process curve pulls the channels apart, Humanize lets the colours drift, colour film grain sits on top, and Image Adjustments warms the print and lifts its shadows.',
     spec:{engine:'domain_warp', palette:'aurora', bg:'#010a0e', w:1200, h:1200, seed:2409,
       params:{dw_o:4, dw_s:3, dw_r:3, dw_sc:5},
       atmosphere:{on:true, vig:{str:45, soft:70, col:'#2a1a10'}},
       post:[{curves:[['rgb','crossprocess']]},
             {hum:{amt:60, wob:40, pre:30, edg:30, ink:20, dri:60, pap:12}},
             {nat:{grain:{type:'film', amt:35, mono:false}}}],
       adjust:{tmp:25, sat:-20, shd:45, con:-15}}},
    {id:'29-etched-field-lines', title:'Etched Field Lines', engineName:'Magnetic Field Lines', paletteName:'Ink & Paper',
     desc:'Field lines around six magnetic poles, printed like an etching. Humanize gives the lines the burr of a bitten plate and pools ink at the poles, then an S-curve, linen grain and a warm, desaturating Image Adjustment finish the print.',
     spec:{engine:'magnetic_field', palette:'ink', bg:'#f1e8d4', w:1200, h:1200, seed:2400,
       params:{mf_n:6, mf_l:22, mf_s:4, mf_w:1.4},
       post:[{hum:{amt:75, wob:30, pre:80, edg:90, ink:80, dri:5, pap:10}},
             {curves:[['rgb','contrast']]},
             {nat:{grain:{type:'linen', amt:25, blend:'multiply'}}}],
       adjust:{tmp:30, sat:-20}}},
    {id:'30-sumi-e-branches', title:'Sumi-e Branches', engineName:'Morphogenesis · Vascular Branching', paletteName:'Ink & Paper',
     desc:'Three trees from Morphogenesis’ vascular branching, brushed in ink. Humanize at almost full ink pooling and pressure swells the trunks and frays the twigs like a loaded brush, and paper grain with desaturation leaves black ink on rice paper.',
     spec:{tool:'morph', mode:'Vascular Branching', palette:'ink', bg:'#f2ece0', w:1400, h:788, seed:2414,
       sliders:{'morph-p1':30, 'morph-p2':6, 'morph-p3':72, 'morph-p4':30, 'morph-p5':3},
       post:[{hum:{amt:90, wob:60, pre:85, edg:70, ink:95, dri:10, pap:15}},
             {nat:{grain:{type:'paper', amt:25, blend:'multiply'}}}],
       adjust:{sat:-60, con:15}}},

    /* ── Naturalize: each piece is finished with Naturalize alone and
       shows one of its effects: a grain type or blend, Jitter, Multi-Pass
       rotation or scale drift, and finally all three together. ── */
    {id:'31-nebula-iso-6400', group:'Naturalize', title:'Nebula, ISO 6400', engineName:'Flame Fractal', paletteName:'Aurora',
     desc:'Half a million points of a four-function flame fractal, glowing like gas lit by young stars. Naturalize’s film grain in colour, screened over the image, lifts the black sky into the speckled noise of a long, high-ISO exposure.',
     spec:{engine:'flame_fractal', palette:'aurora', bg:'#010a0e', w:1200, h:1200, seed:3118,
       params:{ff_n:4, ff_p:500000, ff_s:1, ff_g:4},
       lighting:{on:true, bloom:30},
       atmosphere:{on:true, vig:{str:45, soft:60, col:'#000000'}},
       post:[{nat:{grain:{type:'film', amt:14, blend:'screen', mono:false}}}]}},
    {id:'32-frosted-glass', group:'Naturalize', title:'Frosted Glass', engineName:'Voronoi Diagram', paletteName:'Anime',
     desc:'Seventy Voronoi cells in pastel glass with a soft backlight. Naturalize’s Jitter moves every pixel up to ten pixels at random, so each crisp edge dissolves into the scattered light of acid-etched glass.',
     spec:{engine:'voronoi', palette:'anime', bg:'#ffe8f2', w:1200, h:1200, seed:3102,
       params:{vo_n:70, vo_e:2.5, vo_s:'both'},
       lighting:{on:true, l1:{on:true, type:'point', col:'#fff4e0', int:30, px:60, py:35, rad:700}, bloom:15},
       atmosphere:{on:true, vig:{str:30, soft:70, col:'#3a1030'}},
       post:[{nat:{jitter:{amt:10, color:6, width:30}}}]}},
    {id:'33-pressed-fern', group:'Naturalize', title:'Pressed Fern', engineName:'Iterated Function Systems', paletteName:'Botanic',
     desc:'Barnsley’s fern: four affine maps, applied two hundred thousand times, grow a frond. Paper-fibre grain in multiply lays it on rag paper like a herbarium sheet, and a pixel of jitter softens the edges of each leaflet.',
     spec:{engine:'ifs', palette:'botanic', bg:'#efe8d4', w:900, h:1200, seed:3103,
       params:{if_t:'barnsley', if_n:200000, if_s:0.9},
       post:[{nat:{grain:{type:'paper', amt:35, blend:'multiply'}, jitter:{amt:1, color:2, width:10}}}]}},
    {id:'34-oil-on-canvas', group:'Naturalize', title:'Oil on Canvas', engineName:'Recursive Subdivision', paletteName:'Ember',
     desc:'Seven levels of recursive subdivision in cadmium and ochre, like a colour-field painting. Canvas-weave grain at three times scale, laid on in overlay, brings up the tooth of primed linen under every block of paint.',
     spec:{engine:'subdivision', palette:'ember', bg:'#1a0e08', w:1200, h:1200, seed:3112,
       params:{dd:7, dr:0.5, dg:6, dc:12, ds:'fill'},
       post:[{nat:{grain:{type:'canvas', amt:65, size:3, blend:'overlay'}}}]}},
    {id:'35-blue-work-sampler', group:'Naturalize', title:'Blue-Work Sampler', engineName:'Conway Game of Life', paletteName:'Deep Ocean',
     desc:'Eighty generations of Conway’s Game of Life on a 16-pixel grid. Each living cell is stitched in a blue that pales the longer it survives, and cells that have just died linger as faint half-stitches. Linen grain at double scale, in multiply, turns the grid into cross-stitch on an embroidery ground.',
     spec:{engine:'game_of_life', palette:'ocean', bg:'#e9e0cc', w:1200, h:1200, seed:3113,
       params:{gl_sc:16, gl_g:80, gl_d:25},
       post:[{nat:{grain:{type:'linen', amt:40, size:2, blend:'multiply'}}}]}},
    {id:'36-fossil-coral', group:'Naturalize', title:'Fossil Coral', engineName:'Reaction-Diffusion (Organic)', paletteName:'Earth Strata',
     desc:'The coral preset of the organic reaction-diffusion engine, grown for 1,200 steps. Coarse sandstone grain at three times scale and two pixels of jitter press the pattern into rock, like a coral fossilised in a limestone slab.',
     spec:{engine:'reaction_diffusion_b', palette:'earth', bg:'#100c08', w:1200, h:1200, seed:3106,
       params:{rb_pr:'coral', rb_it:1200, rb_sc:2},
       post:[{nat:{grain:{type:'sand', amt:45, size:3, blend:'multiply'}, jitter:{amt:2, color:3, width:20}}}]}},
    {id:'37-light-painting', group:'Naturalize', title:'Light Painting', engineName:'Oscilloscope', paletteName:'Neon Circuit',
     desc:'Four oscilloscope traces in a 5 : 4 frequency ratio. Multi-Pass lays seven more copies over the first, each turned by up to ten degrees and kept wherever it is lighter, like a lamp swung in front of an open shutter.',
     spec:{engine:'oscilloscope', palette:'neon', bg:'#000000', w:1200, h:1200, seed:3116,
       params:{os_x:5, os_y:4, os_n:4, os_w:2.5, os_al:80},
       post:[{nat:{multi:{passes:8, blend:'lighten', opacity:70, seedDrift:5, scaleDrift:4, rotDrift:10}}}]}},
    {id:'38-bioluminescence', group:'Naturalize', title:'Bioluminescence', engineName:'Spirograph', paletteName:'Deep Ocean',
     desc:'Five spirograph rosettes traced over one another until they read as a single glowing animal. Multi-Pass screens five more copies over it, each scaled by up to fifteen percent, so the creature seems to pulse outward like a jellyfish in the dark.',
     spec:{engine:'spirograph', palette:'ocean', bg:'#000000', w:1200, h:1200, seed:3107,
       params:{sg_R:280, sg_r:95, sg_d:150, sg_n:5, sg_t:600},
       lighting:{on:true, bloom:15},
       post:[{nat:{multi:{passes:6, blend:'screen', opacity:28, seedDrift:3, scaleDrift:15, rotDrift:2}}}]}},
    {id:'39-gilded-veins', group:'Naturalize', title:'Gilded Veins', engineName:'Physarum / Slime Mold', paletteName:'Aurora',
     desc:'Eight thousand slime-mould agents lay down trails and follow each other’s scent until a network of veins forms. Colour film grain in colour dodge catches only on the bright veins, so they glitter like gold leaf on jade.',
     spec:{engine:'physarum', palette:'aurora', bg:'#010a0e', w:1200, h:1200, seed:3111,
       params:{ph_n:8000, ph_ss:8, ph_sa:40, ph_dd:0.9, ph_ds:1, ph_st:400},
       post:[{nat:{grain:{type:'film', amt:35, blend:'color-dodge', mono:false}}}]}},
    {id:'40-end-grain', group:'Naturalize', title:'End Grain', engineName:'Marble / Wood', paletteName:'Rust & Salt',
     desc:'Growth rings from the wood mode of the Marble / Wood engine, finished with all three Naturalize effects. Multi-Pass in soft light doubles each ring as if it grew unevenly, Jitter frays the edge of every ring, and sandstone grain adds the rough tooth of a freshly sawn log.',
     spec:{engine:'marble_wood', palette:'rust', bg:'#0c0806', w:1200, h:1200, seed:3130,
       params:{mw_t:'wood', mw_sc:6, mw_tw:8, mw_r:2},
       post:[{nat:{multi:{passes:3, blend:'soft-light', opacity:50, seedDrift:30, scaleDrift:2, rotDrift:1},
                   jitter:{amt:3, color:4, width:25},
                   grain:{type:'sand', amt:35, size:2, blend:'multiply'}}}]}},

    /* ── Nature Lab ─────────────────────────────────────────────
       spec.nature configures the Nature Lab before the render (colour
       from physics, statistics, hand dynamics) and lists the Finish
       effects run after it. Everything is seeded (fxSeed). */
    {id:'41-ink-river', title:'Ink River', engineName:'Flow Field', paletteName:'Ink & Paper',
     desc:'Flow Field lines steered by 1/f noise, the spectrum natural scenes have, so the currents bend at every scale. Hand dynamics redraws each line with the speed of a moving brush: quick strokes thin out, slow ends pool ink. Ink Diffusion then lets the sumi ink bleed along the paper fibres.',
     spec:{engine:'flowfield', palette:'ink', bg:'#f3ecdc', w:1200, h:1200, seed:4111,
       params:{fp:700, fl:420, fs:6, fv:2, fw:2.6, fa:60, fc:0.4},
       nature:{fxSeed:21, stats:{noise:{on:true, beta:3.6, octaves:7, roughVar:0.3}},
         hand:{q:{press:70, taper:85, taperLen:60, ink:35, tremor:0.4, drift:4, subLen:220}},
         fx:{ink:{q:{tone:'sumi black', spread:10, fib:70, rim:50, strength:75}},
             optics:{q:{dof:0, ca:0, hal:0, vig:20, shot:10, read:5}}}}}},
    {id:'42-oil-on-marble', title:'Oil on Marble', engineName:'Marble / Wood', paletteName:'Earth Tones',
     desc:'Marble veins grown from 1/f noise, repainted by the Painterly effect in curved brush strokes that follow the veins, coarse brushes first and fine ones only where detail needs them. Surface Relief Lighting then reads the paint as a surface, so every stroke catches the light like impasto.',
     spec:{engine:'marble_wood', palette:'earth', bg:'#100c08', w:1200, h:1200, seed:4117,
       params:{mw_t:'marble', mw_sc:5, mw_tw:9, mw_r:1},
       nature:{fxSeed:27, stats:{noise:{on:true, beta:3.2, roughVar:0.5}},
         fx:{paint:{q:{rmax:14, layers:3, thr:16, bristle:70, jitV:10}},
             relief:{q:{source:'brightness', depth:40, soft:1, ao:30, spec:30, gloss:30, micro:30}}}}}},
    {id:'43-molten-filament', title:'Molten Filament', engineName:'Physarum / Slime Mold', paletteName:'Physics: blackbody',
     desc:'A slime-mould network coloured with a palette computed from physics: the light a body gives off as it heats from 900 K to 6500 K. Lens and film optics add halation, the warm glow film gives bright highlights, along with colour fringing, light fall-off and sensor noise.',
     spec:{engine:'physarum', palette:'physics', bg:'#050302', w:1200, h:1200, seed:4126,
       params:{ph_n:6000, ph_ss:7, ph_sa:30, ph_dd:0.95, ph_ds:1.2, ph_st:300},
       nature:{fxSeed:36, phys:{model:'blackbody', q:{tmin:900, tmax:6500, exp:2.2}},
         fx:{optics:{q:{dof:0, hal:60, halThr:45, halR:24, ca:2.5, vig:35, shot:14}}}}}},
    {id:'44-ink-bloom', title:'Ink Bloom', engineName:'Fluid Ink (Stable Fluids)', paletteName:'Ink & Paper',
     desc:'Seven drops of ink released into a simulated fluid (Stam\u2019s stable fluids), stirred by buoyancy and vortices until they curl into filaments. Ink Diffusion feathers the edges into the paper, and lens optics add a shallow focus and a little grain, like a photograph of ink in water.',
     spec:{engine:'fluid_ink', palette:'ink', bg:'#f4eee2', w:1200, h:1200, seed:4404,
       params:{fl_s:'ink in water', fl_n:7, fl_g:160, fl_t:180, fl_v:3.2, fl_b:1.2, fl_vi:0.05, fl_d:1.6, fl_m:'pigment'},
       nature:{fxSeed:44,
         fx:{ink:{q:{tone:'sumi black', spread:6, fib:55, feather:70, rim:30, strength:45}},
             optics:{q:{dof:7, fx:50, fy:48, frange:30, ca:1.5, hal:0, vig:30, shot:12, read:6}}}}}},
    {id:'45-dry-riverbed', title:'Dry Riverbed', engineName:'Drying Cracks', paletteName:'Earth Tones',
     desc:'Mud drying in the sun: cracks start at flaws, curve, branch and stop where they meet older cracks at right angles, the earliest ones widest. Organic Warp bends the plates, low raking light from Surface Relief Lighting lifts their curled edges, and a shallow focus sets the viewer close to the ground.',
     spec:{engine:'crack_network', palette:'earth', bg:'#e8dcc4', w:1400, h:788, seed:4405,
       params:{cr_s:'mud', cr_p:80, cr_w:6, cr_c:0.45, cr_b:0.3, cr_g:0.7, cr_d:1.2, cr_e:0, cr_m:'natural'},
       nature:{fxSeed:45,
         fx:{warp:{q:{amount:16, scale:420}},
             relief:{mix:85, q:{source:'darkness', depth:30, soft:1.5, az:160, el:22, ao:40, aoR:10, spec:8, micro:35, microSc:2}},
             optics:{q:{dof:9, fx:55, fy:60, frange:22, hal:0, ca:1, vig:35, shot:10}}}}}},
    {id:'46-window-frost', title:'Window Frost', engineName:'Frost / Dendrites', paletteName:'Ice',
     desc:'Seven frost crystals grown by a phase-field model of freezing (Kobayashi): heat released at the growing edge makes the arms split into side branches. Relief lighting lets light pass through the thin ice, and halation and a shallow focus give the cold glow of a window at night.',
     spec:{engine:'frost', palette:'ice', bg:'#0a1420', w:1200, h:1200, seed:4406,
       params:{fr_s:'window frost', fr_j:6, fr_d:0.6, fr_k:1.7, fr_n:0.02, fr_t:2000, fr_r:260, fr_c:7, fr_m:'ice'},
       nature:{fxSeed:46,
         fx:{relief:{q:{source:'brightness', depth:40, soft:1, az:120, el:35, lcol:'#e8f4ff', ao:25, spec:40, gloss:60, trans:60}},
             optics:{q:{dof:10, fx:42, fy:40, frange:30, hal:45, halThr:65, halR:18, ca:2, vig:35, shot:14, chroma:20}}}}}},
    {id:'47-under-the-microscope', title:'Under the Microscope', engineName:'Lenia', paletteName:'Aurora',
     desc:'Lenia, a smooth cellular automaton whose patterns move and hold together like small organisms. Lens optics turn it into a microscope slide: a narrow plane of focus, strong colour fringing at the edges, glowing highlights and the noise of a sensor in low light.',
     spec:{engine:'lenia', palette:'aurora', bg:'#02060a', w:1200, h:1200, seed:4407,
       params:{le_r:16, le_b:3, le_m:0.26, le_sg:0.03, le_dt:0.1, le_t:200, le_n:16, le_tr:0.4, le_c:'glow'},
       nature:{fxSeed:47,
         fx:{relief:{mix:70, q:{source:'brightness', depth:30, soft:2, ao:20, spec:30, gloss:40, trans:70}},
             optics:{q:{dof:12, fx:45, fy:50, frange:26, ca:4, hal:40, halThr:55, halR:14, vig:45, shot:16, read:10, chroma:35}}}}}},
    {id:'48-lichen-field', title:'Lichen Field', engineName:'Multi-scale Turing', paletteName:'Physics: leaf pigments',
     desc:'Turing patterns competing at five scales at once (McCabe), coloured by a palette computed from leaf pigments: chlorophyll, carotenoids and anthocyanin. A wash of Wet Media in multiply pools colour in the hollows, and relief lighting gives the crust its texture.',
     spec:{engine:'turing_ms', palette:'physics', bg:'#1a1d12', w:1200, h:1200, seed:4408,
       params:{tm_n:5, tm_r:120, tm_f:1.9, tm_a:0.035, tm_i:80, tm_y:'none', tm_b:0.35, tm_g:384, tm_m:'scale colours'},
       nature:{fxSeed:48, phys:{model:'leaf', q:{chl:2.2, car:1.4, ant:0.9, exp:1.15}, setBg:false},
         fx:{wet:{mix:55, blend:'multiply', q:{thr:6, bleed:3, flow:25, steps:8, edge:50, gran:60, blooms:0, paperCol:'image background'}},
             relief:{q:{source:'brightness', depth:40, soft:1.5, az:135, el:35, ao:45, aoR:12, spec:15, micro:25}}}}}},
    {id:'49-verdigris', title:'Verdigris', engineName:'Weathering (rust, patina, lichen)', paletteName:'Natural colours',
     desc:'A copper panel aged by simulated weather: rain runs down the surface, carries copper salts and leaves green verdigris streaking below every seam and rivet. Relief lighting brings out the pitted metal, and lens optics add a little fall-off and grain.',
     spec:{engine:'weathering', palette:'rust', bg:'#3a3a3a', w:1200, h:1200, seed:4409,
       params:{we_m:'copper patina', we_c:'natural', we_a:0.75, we_r:80, we_s:0.75, we_p:0.5, we_l:30, we_f:0.6, we_x:1},
       nature:{fxSeed:49,
         fx:{relief:{mix:80, q:{source:'brightness', depth:25, soft:1, az:150, el:30, ao:35, aoR:8, spec:35, gloss:30, micro:20}},
             optics:{q:{dof:0, hal:0, ca:0.5, vig:30, shot:10, read:5}}}}}},
    {id:'50-sumi-sprig', title:'Sumi Sprig', engineName:'L-System Plants', paletteName:'Ink & Paper',
     desc:'An L-System plant drawn by hand dynamics: each branch is a brush movement that starts fast and slows gently, so the strokes taper and the ink pools where the brush rests. Ink Diffusion bleeds the sumi into the fibres of the paper.',
     spec:{engine:'lsystem', palette:'ink', bg:'#f3ecdc', w:1200, h:1200, seed:4142,
       params:{ls_n:5, ls_a:25, ls_t:'plant', ls_w:2.6},
       nature:{fxSeed:52, hand:{q:{press:65, taper:80, ink:45, tremor:0.5, drift:2}},
         fx:{ink:{q:{tone:'sumi black', spread:7, strength:65}}}}}},

    /* ── Happy Hallucinations (51–60). Each pairs one of Happy
       Hallucinations' moods (an engine and palette) with the drawing-tool
       overlay it scattered on top, which `hh.rand` redraws exactly. ── */
    {id:'51-fern-among-pyramids', title:'Fern Among Pyramids', engineName:'IFS / Barnsley', paletteName:'Aurora',
     desc:'A Barnsley fern grown from eighty thousand points of an iterated function system, in Aurora’s teal and violet. Happy Hallucinations’ grid strategy set rows of outlined triangles around it, then let a single olive brush stroke wander across its base.',
     spec:{engine:'ifs', palette:'aurora', bg:'#010a0e', w:1200, h:1200, seed:280106, params:{},
       hh:{rand:194013, note:'grid strategy · triangles, brush stroke'}}},
    {id:'52-gilded-orbits', title:'Gilded Orbits', engineName:'Flame Fractal', paletteName:'Ink & Paper',
     desc:'A flame fractal’s gold filaments loop around a dark centre. The radial strategy floated translucent ellipses and a free-form shape over it and drew fine lines out from a focal point, like orbits traced on a star chart.',
     spec:{engine:'flame_fractal', palette:'ink', bg:'#f4efe4', w:1200, h:1200, seed:385198, params:{},
       hh:{rand:832628, note:'radial strategy · ellipses, free shape, radiating lines'}}},
    {id:'53-yellow-thread', title:'Yellow Thread', engineName:'Physarum / Slime Mold', paletteName:'Aurora',
     desc:'Slime-mould agents lay down a soft green network. The grid strategy set faint triangles at regular intervals, and one yellow brush stroke loops through the middle like a thread pulled across moss.',
     spec:{engine:'physarum', palette:'aurora', bg:'#010a0e', w:1000, h:1250, seed:260507, params:{},
       hh:{rand:654545, note:'grid strategy · triangles, brush stroke'}}},
    {id:'54-charcoal-on-magma', title:'Charcoal on Magma', engineName:'Hydraulic Erosion', paletteName:'Ghost',
     desc:'Ten thousand raindrops carve a terrain, coloured like a thermal image: grey ridges and pools of molten red, yellow and white. The flow strategy dragged black and white brush and pencil strokes across it, like charcoal gestures on the photograph.',
     spec:{engine:'hydraulic_erosion', palette:'ghost', bg:'#f0f0f0', w:1000, h:1250, seed:32211, params:{},
       hh:{rand:737688, note:'flow strategy · brush and pencil strokes'}}},
    {id:'55-specimen-under-glass', title:'Specimen Under Glass', engineName:'Julia / Mandelbrot', paletteName:'Void',
     desc:'A Julia set’s white filigree floats in a pale grey disc. The grid strategy arranged rows of small outlined and shaded ellipses above and below it, and a grey brush stroke scribbles an arrow at the edge, like a labelled slide under a microscope.',
     spec:{engine:'julia_set', palette:'void', bg:'#000000', w:1000, h:1250, seed:148315, params:{},
       hh:{rand:176641, note:'grid strategy · ellipses, brush stroke'}}},
    {id:'56-struck-plate', title:'Struck Plate', engineName:'Chladni Figures', paletteName:'Neon Circuit',
     desc:'A Chladni figure, the pattern sand makes on a vibrating plate, in bold violet with bright green nodal lines. The flow strategy laid a translucent blue rectangle at the centre and scribbled cyan and magenta brush and pencil lines over it.',
     spec:{engine:'chladni', palette:'neon', bg:'#04000c', w:1200, h:1200, seed:92233, params:{},
       hh:{rand:770638, note:'flow strategy · brush and pencil strokes, rectangle'}}},
    {id:'57-ember-colony', title:'Ember Colony', engineName:'Game of Life', paletteName:'Ember',
     desc:'Eighty generations of Conway’s Game of Life leave a dense field of glowing orange cells. The scatter strategy dropped a thick orange brush loop, an outlined triangle and a spray of soft texture stamps across it at random.',
     spec:{engine:'game_of_life', palette:'ember', bg:'#080403', w:1200, h:1200, seed:777387, params:{},
       hh:{rand:171623, note:'scatter strategy · brush stroke, triangle, texture stamps'}}},
    {id:'58-quarry-wall', title:'Quarry Wall', engineName:'Recursive Subdivision', paletteName:'Earth Strata',
     desc:'Recursive Subdivision cuts the canvas into stacked blocks of brown and sand, like dressed stone. The scatter strategy added translucent triangles, a faint ellipse and a long line, as if a mason had sketched over the wall.',
     spec:{engine:'subdivision', palette:'earth', bg:'#100c08', w:1400, h:788, seed:192700, params:{},
       hh:{rand:297595, note:'scatter strategy · triangles, ellipse, line'}}},
    {id:'59-neon-graffiti', title:'Neon Graffiti', engineName:'Weave / Knot Diagram', paletteName:'Neon Circuit',
     desc:'A woven grid of neon strands. The burst strategy packed two clusters of marks around two focal points, scribbled brush strokes and translucent shapes in magenta, yellow, violet and red, like tags sprayed over a chain-link fence.',
     spec:{engine:'weave_knot', palette:'neon', bg:'#04000c', w:1200, h:1200, seed:581900, params:{},
       hh:{rand:263822, note:'burst strategy · two bursts of 11 and 10 marks'}}},
    {id:'60-deep-sea-scrawl', title:'Deep-Sea Scrawl', engineName:'Gravity Wells', paletteName:'Deep Ocean',
     desc:'Particles falling around four gravity wells leave faint trails across a deep-blue dark. Two bursts of activity add thick cyan brush strokes and pale translucent triangles, like bioluminescent marks in deep water.',
     spec:{engine:'gravity_wells', palette:'ocean', bg:'#010810', w:1200, h:1200, seed:734559, params:{},
       hh:{rand:724011, note:'burst strategy · two bursts of 7 and 8 marks'}}},

    /* ── Multi-Pass Blend (61–70). Each pass is a Happy Hallucinations
       render (engine, palette, overlay); the first is drawn in full and
       each later pass is blended in with its blend mode, at an opacity
       that decays pass by pass. ── */
    {id:'61-rosette-at-night', title:'Rosette at Night', engineName:'3 passes', paletteName:'Neon Circuit, Deep Ocean, Rust & Salt',
     desc:'A spirograph rosette glows at the centre. Watercolour washes from the second pass, blended by luminosity, cloud the dark around it, and a Delaunay triangulation colour-dodged in adds lighter facets. Each pass brought its own overlay: flowing pencil lines, a grid of ellipses, and bursts of strokes.',
     spec:{bg:'#04000c', w:1000, h:1250, mp:{engBlend:65, ovrBlend:60, opacity:80, decay:20, blend:'random', passes:[
       {engine:'spirograph', palette:'neon', seed:874919, rand:120835, blend:'overlay'},
       {engine:'watercolor', palette:'ocean', seed:258572, rand:294211, blend:'luminosity'},
       {engine:'delaunay', palette:'rust', seed:607361, rand:566215, blend:'color-dodge'}]}}},
    {id:'62-five-layer-nocturne', title:'Five-Layer Nocturne', engineName:'5 passes', paletteName:'Neon Circuit, Rust & Salt, Botanic',
     desc:'A neon flow field is overlaid with flocking boids and two Apollonian gaskets, blended by exclusion and luminosity, and a watercolour pass colour-dodged in at low strength. The overlays pile up in the violet dark: a green ellipse, yellow and cyan rings, a constellation and an olive polygon.',
     spec:{bg:'#04000c', w:1200, h:1200, mp:{engBlend:60, ovrBlend:65, opacity:75, decay:10, blend:'random', passes:[
       {engine:'flowfield', palette:'neon', seed:591988, rand:148185, blend:'soft-light'},
       {engine:'boid_flocking', palette:'rust', seed:28577, rand:588720, blend:'exclusion'},
       {engine:'apollonian', palette:'neon', seed:778738, rand:428739, blend:'exclusion'},
       {engine:'apollonian', palette:'botanic', seed:844195, rand:895236, blend:'luminosity'},
       {engine:'watercolor', palette:'botanic', seed:194682, rand:84794, blend:'color-dodge'}]}}},
    {id:'63-basin-boundary', title:'Basin Boundary', engineName:'4 passes', paletteName:'Earth Strata, Deep Ocean, Botanic, Neon Circuit',
     desc:'Newton’s fractal, blended by exclusion, splits the canvas into magenta and blue basins along a chain of beads. A force-directed graph and a wireframe Möbius torus show through beneath, and three constellation overlays scatter dots joined by fine lines.',
     spec:{bg:'#100c08', w:1000, h:1250, mp:{engBlend:65, ovrBlend:65, opacity:65, decay:10, blend:'random', passes:[
       {engine:'force_graph', palette:'earth', seed:229137, rand:210075, blend:'exclusion'},
       {engine:'mobius_torus', palette:'ocean', seed:160626, rand:549535, blend:'source-over'},
       {engine:'curl_noise', palette:'botanic', seed:160863, rand:665098, blend:'overlay'},
       {engine:'newton_fractal', palette:'neon', seed:57568, rand:346195, blend:'exclusion'}]}}},
    {id:'64-moss-terrain', title:'Moss Terrain', engineName:'3 passes', paletteName:'Botanic, Earth Strata',
     desc:'Space-colonization branches form the base. A hydraulic-erosion terrain, blended by hard light, lays a mottled green landscape over them, and Langton’s Ant adds its diagonal highway of cells. A crosshatch overlay leaves fine parallel lines across the whole.',
     spec:{bg:'#060d06', w:1200, h:1200, mp:{engBlend:75, ovrBlend:65, opacity:65, decay:10, blend:'random', passes:[
       {engine:'space_colonization', palette:'botanic', seed:92403, rand:93306, blend:'luminosity'},
       {engine:'langtons_ant', palette:'earth', seed:99427, rand:674378, blend:'luminosity'},
       {engine:'hydraulic_erosion', palette:'botanic', seed:84944, rand:125068, blend:'hard-light'}]}}},
    {id:'65-red-mycelium', title:'Red Mycelium', engineName:'5 passes', paletteName:'Ember, Aurora, Deep Ocean',
     desc:'Fungal networks thread through the dark twice over. Curl-noise sheets, Truchet tiles and a Game of Life pass are blended in by overlay, multiply and hard light and mostly sink into the black. What stays is red: hyphae, outlined rectangles and a thick scribbled brush stroke.',
     spec:{bg:'#080403', w:1000, h:1250, mp:{engBlend:50, ovrBlend:85, opacity:70, decay:10, blend:'random', passes:[
       {engine:'fungal_network', palette:'ember', seed:95855, rand:804642, blend:'screen'},
       {engine:'curl_noise', palette:'aurora', seed:742403, rand:155556, blend:'overlay'},
       {engine:'truchet', palette:'ocean', seed:217137, rand:786819, blend:'multiply'},
       {engine:'fungal_network', palette:'ember', seed:507035, rand:210246, blend:'hard-light'},
       {engine:'game_of_life', palette:'ember', seed:130497, rand:453936, blend:'overlay'}]}}},
    {id:'66-terracotta-strata', title:'Terracotta Strata', engineName:'5 passes', paletteName:'Rust & Salt, Neon Circuit, Ember',
     desc:'Rust-coloured blocks of recursive subdivision form the base. Flocking boids and a ridged multifractal blended by difference, domain-warped noise in overlay and a multiplied Voronoi pass mottle the blocks like fired clay.',
     spec:{bg:'#0c0806', w:1400, h:788, mp:{engBlend:50, ovrBlend:75, opacity:60, decay:20, blend:'random', passes:[
       {engine:'subdivision', palette:'rust', seed:290139, rand:835634, blend:'luminosity'},
       {engine:'boid_flocking', palette:'neon', seed:533070, rand:577451, blend:'difference'},
       {engine:'ridged_fractal', palette:'ember', seed:732582, rand:266123, blend:'difference'},
       {engine:'domain_warp', palette:'rust', seed:50588, rand:715934, blend:'overlay'},
       {engine:'voronoi', palette:'neon', seed:889250, rand:184870, blend:'multiply'}]}}},
    {id:'67-green-julia', title:'Green Julia', engineName:'3 passes', paletteName:'Botanic, Rust & Salt, Aurora',
     desc:'A Julia set in botanic greens sits inside a soft circle. A contour map multiplied in darkens the ground, and recursive subdivision in soft light divides it into panels. The overlays add a triangle, long thin lines and crosshatching.',
     spec:{bg:'#060d06', w:1400, h:788, mp:{engBlend:80, ovrBlend:85, opacity:80, decay:20, blend:'random', passes:[
       {engine:'julia_set', palette:'botanic', seed:821873, rand:110354, blend:'hard-light'},
       {engine:'contour_map', palette:'rust', seed:111168, rand:455499, blend:'multiply'},
       {engine:'subdivision', palette:'aurora', seed:730124, rand:638764, blend:'soft-light'}]}}},
    {id:'68-amber-resonance', title:'Amber Resonance', engineName:'3 passes', paletteName:'Rust & Salt, Earth Strata, Ember',
     desc:'Rust-coloured Voronoi cells form the base. A Chladni figure, blended by hard light, lays its rounded lobes and crossing nodal lines over them, and an oscilloscope trace adds faint luminous curves. Texture stamps and an ellipse from the second overlay sit in the cells.',
     spec:{bg:'#0c0806', w:1200, h:1200, mp:{engBlend:80, ovrBlend:60, opacity:60, decay:10, blend:'random', passes:[
       {engine:'voronoi', palette:'rust', seed:660813, rand:744806, blend:'multiply'},
       {engine:'chladni', palette:'earth', seed:490386, rand:93208, blend:'hard-light'},
       {engine:'oscilloscope', palette:'ember', seed:665708, rand:822057, blend:'luminosity'}]}}},
    {id:'69-circuit-garden', title:'Circuit Garden', engineName:'4 passes', paletteName:'Botanic, Neon Circuit, Deep Ocean, Aurora',
     desc:'A wave-function-collapse grid in greens forms the base. Crystal growth screened in, then Truchet tiles and a Hilbert curve blended by difference, break it into flickering cells. Flowing brush strokes from the overlays scribble across in olive, white and violet.',
     spec:{bg:'#060d06', w:1400, h:788, mp:{engBlend:75, ovrBlend:80, opacity:75, decay:10, blend:'random', passes:[
       {engine:'wfc', palette:'botanic', seed:17096, rand:533106, blend:'difference'},
       {engine:'crystal_growth', palette:'neon', seed:341067, rand:4306, blend:'screen'},
       {engine:'truchet', palette:'ocean', seed:528976, rand:641187, blend:'difference'},
       {engine:'space_filling', palette:'aurora', seed:212472, rand:369124, blend:'difference'}]}}},
    {id:'70-blue-caverns', title:'Blue Caverns', engineName:'4 passes', paletteName:'Deep Ocean, Botanic, Aurora',
     desc:'A cave map in deep-ocean blue forms the base. An L-system plant in hard light, differential growth by exclusion and an Apollonian gasket colour-dodged in add faint branches, curves and circles over its dark islands.',
     spec:{bg:'#010810', w:1200, h:1200, mp:{engBlend:75, ovrBlend:65, opacity:80, decay:15, blend:'random', passes:[
       {engine:'cave_map', palette:'ocean', seed:830978, rand:36506, blend:'difference'},
       {engine:'lsystem', palette:'botanic', seed:37394, rand:745307, blend:'hard-light'},
       {engine:'growth', palette:'botanic', seed:47682, rand:675976, blend:'exclusion'},
       {engine:'apollonian', palette:'aurora', seed:186992, rand:752442, blend:'color-dodge'}]}}},
    {id:'71-scrambled-julia', title:'Scrambled Julia', engineName:'Julia / Mandelbrot', paletteName:'Neon Circuit',
     desc:'The Neon Julia piece cut into a six-by-six grid and dealt back out at random. Squares of the spiralling fractal land among flat stretches of its violet and blue field, so the set survives only in fragments. The bloom, vignette and colour fringing are drawn separately and stay where they were, over the shuffled squares.',
     spec:{engine:'julia_set', palette:'neon', bg:'#04000c', w:1200, h:1200, seed:1495, params:{js_m:'julia', js_cx:-0.8, js_cy:0.156, js_it:300, js_z:1.8}, lighting:{on:true, bloom:15}, atmosphere:{on:true, vig:{str:40, soft:60, col:'#000000'}, aber:6},
       shuf:{cut:'grid', pieces:36, moved:100, dist:100, scatter:0, turn:0, turnStyle:'quarter', flip:0, gap:0, gapCol:'bg', seed:7}}},
    {id:'72-shredded-fractal', title:'Shredded Fractal', engineName:'Newton’s Fractal', paletteName:'Neon Circuit',
     desc:'Newton’s fractal in magenta, blue and brick red, sliced into thirty-six horizontal strips. Each strip traded places only with strips nearby, so the basins still read, but their edges break into a stepped, shredded line.',
     spec:{engine:'newton_fractal', palette:'neon', bg:'#04000c', w:1200, h:1200, seed:41077, params:{},
       shuf:{cut:'strips', dir:'h', pieces:36, moved:100, dist:20, scatter:0, turn:0, turnStyle:'quarter', flip:0, gap:0, gapCol:'bg', seed:53}}},
    {id:'73-shattered-penrose', title:'Shattered Penrose', engineName:'Penrose Tiling', paletteName:'Neon Circuit',
     desc:'A Penrose tiling broken along seventy straight cracks, like a pane of glass. Six in ten shards were moved into another shard’s place and loosened a little. No two shards share a shape, so they overlap and leave dark gaps where they no longer fit.',
     spec:{engine:'penrose', palette:'neon', bg:'#04000c', w:1200, h:1200, seed:66120, params:{},
       shuf:{cut:'shards', pieces:70, moved:60, dist:100, scatter:15, turn:0, turnStyle:'quarter', flip:0, gap:0, gapCol:'bg', seed:11}}},
    {id:'74-unfinished-puzzle', title:'Unfinished Puzzle', engineName:'Watercolor / Wet Media', paletteName:'Anime',
     desc:'Pastel watercolour washes cut into forty-eight jigsaw pieces with a fine black outline. Three in ten pieces swapped places. Their tabs no longer match their neighbours’ sockets, and the gaps show through in black.',
     spec:{engine:'watercolor', palette:'anime', bg:'#fbf7ef', w:1200, h:1200, seed:2408, params:{wc_l:34, wc_b:1.6, wc_bl:5, wc_w:1.3},
       shuf:{cut:'jigsaw', pieces:48, moved:30, dist:100, scatter:0, turn:0, turnStyle:'quarter', flip:0, gap:2, gapCol:'black', seed:5}}},
    {id:'75-turned-tiles', title:'Turned Tiles', engineName:'Recursive Subdivision', paletteName:'Anime',
     desc:'A recursive subdivision of pastel rectangles cut into an eight-by-eight grid. No tile left its place, but every one was given a quarter, half or three-quarter turn, so the white dividing lines break off and start again at each tile’s edge.',
     spec:{engine:'subdivision', palette:'anime', bg:'#ffe8f2', w:1200, h:1200, seed:81402, params:{},
       shuf:{cut:'grid', pieces:64, moved:0, dist:100, scatter:0, turn:100, turnStyle:'quarter', flip:0, gap:0, gapCol:'bg', seed:9}}},
    {id:'76-mirrored-bands', title:'Mirrored Bands', engineName:'Chladni Figures', paletteName:'Deep Ocean',
     desc:'A Chladni plate figure cut into twenty-four horizontal bands. Some bands moved to nearby rows and some were mirrored, so the curves of the vibrating plate meet their own reflections and the figure reads like an inkblot.',
     spec:{engine:'chladni', palette:'ocean', bg:'#010810', w:1200, h:1200, seed:90217, params:{},
       shuf:{cut:'strips', dir:'h', pieces:24, moved:60, dist:40, scatter:0, turn:0, turnStyle:'quarter', flip:60, gap:0, gapCol:'bg', seed:13}}},
    {id:'77-broken-ribbon', title:'Broken Ribbon', engineName:'Strange Attractor (de Jong)', paletteName:'Aurora',
     desc:'The de Jong attractor’s silky ribbons broken into forty shards. Half the shards were swapped, then loosened and turned to any angle, so the strands scatter across the dark. The teal light at the centre is drawn separately and stays put above them.',
     spec:{engine:'attractor', palette:'aurora', bg:'#010a0e', w:1200, h:1200, seed:5482, params:{ai:1500000, ap:0.8, aa:14, at:'dejong'}, lighting:{on:true, l1:{on:true, type:'point', col:'#00e8ff', int:30, px:50, py:50, rad:600}, bloom:22}, atmosphere:{on:true, vig:{str:35, soft:60, col:'#000000'}},
       shuf:{cut:'shards', pieces:40, moved:50, dist:100, scatter:40, turn:50, turnStyle:'free', flip:0, gap:0, gapCol:'bg', seed:17}}},
    {id:'78-grout-lines', title:'Grout Lines', engineName:'Voronoi Diagram', paletteName:'Earth Strata',
     desc:'Voronoi cells in earth browns cut into a nine-by-nine grid with white six-pixel gaps, like tiles set in grout. Each tile traded places only with a nearby tile, so the cells break at every grout line while the light and dark patches stay roughly where they were.',
     spec:{engine:'voronoi', palette:'earth', bg:'#100c08', w:1200, h:1200, seed:24680, params:{},
       shuf:{cut:'grid', pieces:81, moved:100, dist:25, scatter:0, turn:0, turnStyle:'quarter', flip:0, gap:6, gapCol:'white', seed:19}}},
    {id:'79-lost-pieces', title:'Lost Pieces', engineName:'Domain-Warped Noise', paletteName:'Rust & Salt',
     desc:'Warped rust-coloured noise cut into thirty jigsaw pieces and fully shuffled. Every piece sits in another’s place, so the clouded orange runs mismatched from piece to piece, and every tab that no longer fits leaves a black hole in the puzzle.',
     spec:{engine:'domain_warp', palette:'rust', bg:'#0c0806', w:1200, h:1200, seed:35791, params:{},
       shuf:{cut:'jigsaw', pieces:30, moved:100, dist:100, scatter:0, turn:0, turnStyle:'quarter', flip:0, gap:3, gapCol:'black', seed:23}}},
    {id:'80-loose-tiles', title:'Loose Tiles', engineName:'Penrose Tiling', paletteName:'Rust & Salt',
     desc:'The Penrose Rust piece cut into a seven-by-seven grid. No tile changed place, but each was loosened off its spot and about a third were turned, so the round tiling looks like tiles knocked loose over a dark floor. The vignette and warm grain stay on top.',
     spec:{engine:'penrose', palette:'rust', bg:'#0c0806', w:1200, h:1200, seed:1506, params:{pe_d:6, pe_s:'both'}, atmosphere:{on:true, vig:{str:40, soft:60, col:'#000000'}, grain:12, grade:{temp:15, sat:0, con:5, bri:0}},
       shuf:{cut:'grid', pieces:49, moved:0, dist:100, scatter:40, turn:35, turnStyle:'free', flip:0, gap:0, gapCol:'black', seed:47}}},
    {id:'81-dense-currents', title:'Dense Currents', engineName:'Flow Field, 24 layers', paletteName:'Ember',
     desc:'The Ember Currents flow field with twenty-four more flow fields laid over it, each from a new seed. Lighten keeps the brightest strand wherever they cross, so thousands of orange filaments pack the square without muddying, and the warm light at the centre still glows through.',
     spec:{engine:'flowfield', palette:'ember', bg:'#080403', w:1200, h:1200, seed:1452, params:{fp:3000, fl:360, fs:7, fv:2, fw:0.9, fa:26, fc:0.8}, lighting:{on:true, l1:{on:true, type:'point', col:'#ffb060', int:35, px:50, py:50, rad:650}, bloom:25, ambCol:'#301000', ambInt:8}, atmosphere:{on:true, vig:{str:45, soft:60, col:'#000000'}, grain:8, grade:{temp:10, sat:10, con:10, bri:0}},
       dens:{layers:24, engines:true, examples:false, base:true, blend:'lighten', opacity:70, read:60, fade:40, punch:30, drift:0, scale:0, rotate:0, seed:101}}},
    {id:'82-vitruvian-field-notes', title:'Vitruvian Field Notes', engineName:'12 engines, 30 layers', paletteName:'Ember, Deep Ocean, Neon Circuit, Aurora, Botanic, Rust & Salt',
     desc:'The Vitruvian Study wireframe with thirty renders from twelve engines blended around it, Voronoi cells, Chladni curves, subdivision rectangles and watercolour among them. At Readability 90 the figure has the most detail in its place, so it keeps its lines while the other layers fill the field around it.',
     spec:{engine:'anatomy', palette:'ink', bg:'#1a1208', w:1200, h:1200, seed:1490, params:{an_p:'vitruvian', an_v:'front', an_s:'wireframe', an_d:3, an_r:0, an_l:1.8, an_3d:'on', an_om:'off'}, lighting:{on:true, l1:{on:true, type:'point', col:'#e4c880', int:30, px:50, py:45, rad:520}, bloom:12}, atmosphere:{on:true, vig:{str:40, soft:65, col:'#000000'}, grain:14, grade:{temp:15, sat:0, con:0, bri:0}},
       dens:{layers:30, engines:true, examples:false, base:true, blend:'even', opacity:60, read:90, fade:30, punch:60, drift:0, scale:0, rotate:0, seed:102, engineList:['voronoi', 'delaunay', 'chladni', 'watercolor', 'truchet', 'lsystem', 'spirograph', 'penrose', 'subdivision', 'weave_knot', 'mst', 'cave_map'], palList:['ember', 'ocean', 'neon', 'aurora', 'botanic', 'rust']}}},
    {id:'83-gallery-in-one', title:'Gallery in One', engineName:'Examples gallery, 24 layers', paletteName:'24 pieces',
     desc:'The first twenty-four pieces in this gallery stacked into one image. With Normal blending and Readability at 95, each spot shows the piece with the most to say there: the Klein bottle’s iridescent surface and the Vitruvian wireframe come through clearly, among flow lines, marble veins and teal and brown textures from the others.',
     spec:{engine:'subdivision', palette:'void', bg:'#000000', w:1200, h:1200, seed:103, params:{},
       dens:{layers:24, engines:false, examples:true, base:false, blend:'normal', opacity:70, read:95, fade:40, punch:60, drift:0, scale:0, rotate:0, seed:103, exampleIds:['01-ember-currents', '02-kawaii-truchet', '03-aurora-ribbon', '04-vitruvian-study', '05-neon-julia', '06-ripple-interference', '07-penrose-rust', '08-canopy', '09-chladni-plate', '10-earth-marble', '11-klein-bottle', '12-copper-knot', '13-botanical-study', '14-shockwave', '15-rust-scales', '16-radiolaria', '17-crystal-silence', '18-neon-twilight', '19-colour-of-almost', '20-murrays-forest', '21-sanguine-studies', '22-cyanotype-penrose', '23-woodcut-contours', '24-wet-on-wet']}}},
    {id:'84-thicket', title:'Thicket', engineName:'L-System Plants, 36 layers', paletteName:'Botanic',
     desc:'Thirty-six L-system plants grown from new seeds, drifted and scaled across the frame, then laid over one more with Lighten. The branches pile into a dense green thicket that thins out toward the lower left.',
     spec:{engine:'lsystem', palette:'botanic', bg:'#060d06', w:1000, h:1250, seed:104, params:{},
       dens:{layers:36, engines:true, examples:false, base:true, blend:'lighten', opacity:90, read:50, fade:50, punch:30, drift:60, scale:40, rotate:0, seed:104}}},
    {id:'85-orrery', title:'Orrery', engineName:'Spirograph, 30 layers', paletteName:'Neon Circuit',
     desc:'Thirty spirograph rosettes, each drifted, scaled and turned, gathered over a dark ground. Lighten lets every ring of fine teal and violet lines show through the rings around it, like the wheels of an orrery.',
     spec:{engine:'spirograph', palette:'neon', bg:'#04000c', w:1200, h:1200, seed:105, params:{},
       dens:{layers:30, engines:true, examples:false, base:true, blend:'lighten', opacity:90, read:50, fade:40, punch:20, drift:60, scale:60, rotate:100, seed:105}}},
    {id:'86-tessellated-strata', title:'Tessellated Strata', engineName:'5 engines, 24 layers', paletteName:'Earth Strata, Rust & Salt, Ember',
     desc:'Twenty-four tilings from five engines, Delaunay, Voronoi, Truchet, Penrose and recursive subdivision, in earth, rust and ember palettes. Normal blending at Readability 95 lets each layer keep only its sharpest facets, so triangles, pinwheel stars and cells stack into one faceted surface.',
     spec:{engine:'delaunay', palette:'earth', bg:'#100c08', w:1200, h:1200, seed:106, params:{},
       dens:{layers:24, engines:true, examples:false, base:true, blend:'normal', opacity:55, read:95, fade:50, punch:40, drift:0, scale:0, rotate:0, seed:106, engineList:['delaunay', 'voronoi', 'truchet', 'penrose', 'subdivision'], palList:['earth', 'rust', 'ember']}}},
    {id:'87-julia-echoes', title:'Julia Echoes', engineName:'Julia / Mandelbrot, 16 layers', paletteName:'Neon Circuit',
     desc:'The Neon Julia set with sixteen more Julia renders behind it, each drifted, scaled and turned. The original keeps its crisp spirals because it has the most detail in its place, while the copies soften into a haze of echoed spirals and rings around it.',
     spec:{engine:'julia_set', palette:'neon', bg:'#04000c', w:1200, h:1200, seed:1495, params:{js_m:'julia', js_cx:-0.8, js_cy:0.156, js_it:300, js_z:1.8}, lighting:{on:true, bloom:15}, atmosphere:{on:true, vig:{str:40, soft:60, col:'#000000'}, aber:6},
       dens:{layers:16, engines:true, examples:false, base:true, blend:'even', opacity:60, read:80, fade:30, punch:50, drift:40, scale:60, rotate:100, seed:107}}},
    {id:'88-wash-on-wash', title:'Wash on Wash', engineName:'Watercolor / Wet Media, 16 layers', paletteName:'Anime, Ember, Deep Ocean, Botanic',
     desc:'Sixteen watercolour renders in four palettes multiplied over the Wet on Wet washes. Each layer darkens what lies under it, as glazes do, so deep green and umber gather at the centre while paler pink, teal and orange washes fringe the edges.',
     spec:{engine:'watercolor', palette:'anime', bg:'#fbf7ef', w:1200, h:1200, seed:2408, params:{wc_l:34, wc_b:1.6, wc_bl:5, wc_w:1.3},
       dens:{layers:16, engines:true, examples:false, base:true, blend:'multiply', opacity:55, read:60, fade:20, punch:40, drift:40, scale:30, rotate:0, seed:118, palList:['anime', 'ember', 'ocean', 'botanic']}}},
    {id:'89-interference-archive', title:'Interference Archive', engineName:'Examples gallery and 2 engines, 20 layers', paletteName:'Deep Ocean, Neon Circuit',
     desc:'Wave interference in deep-ocean blues, overlaid by Difference with Chladni figures, more interference renders and twenty gallery pieces. Where layers cross, their colours invert, so a Chladni plate’s rounded lobes and X stand out in teal over shifting reds and violets.',
     spec:{engine:'interference', palette:'ocean', bg:'#010810', w:1200, h:1200, seed:109, params:{},
       dens:{layers:20, engines:true, examples:true, base:true, blend:'difference', opacity:70, read:50, fade:20, punch:30, drift:0, scale:0, rotate:0, seed:109, engineList:['interference', 'chladni'], palList:[null, 'neon'], exampleIds:['25-freehand-knot', '26-riso-braid', '27-graphite-triangles', '28-cross-processed', '29-etched-field-lines', '30-sumi-e-branches', '31-nebula-iso-6400', '32-frosted-glass', '33-pressed-fern', '34-oil-on-canvas', '35-blue-work-sampler', '36-fossil-coral', '37-light-painting', '38-bioluminescence', '39-gilded-veins', '40-end-grain', '41-ink-river', '42-oil-on-marble', '43-molten-filament', '44-ink-bloom']}}},
    {id:'90-glass-lattice', title:'Glass Lattice', engineName:'5 engines, 24 layers', paletteName:'Deep Ocean, Aurora, Neon Circuit',
     desc:'A Penrose tiling in deep-ocean blue with twenty-four layers screened over it at low opacity: more Penrose tilings, Delaunay meshes, spanning trees, Voronoi cells and woven knots. Screening only lightens, so the tiling brightens to cyan and violet like lit glass while the other layers glint faintly in the dark corners.',
     spec:{engine:'penrose', palette:'ocean', bg:'#010810', w:1200, h:1200, seed:110, params:{},
       dens:{layers:24, engines:true, examples:false, base:true, blend:'screen', opacity:25, read:85, fade:30, punch:40, drift:0, scale:0, rotate:0, seed:110, engineList:['penrose', 'delaunay', 'mst', 'voronoi', 'weave_knot'], palList:['ocean', 'aurora', 'neon']}}},
    {id:'91-golden-lake', title:'Golden Lake', engineName:'Landscape', paletteName:'Natural colour',
     desc:'Ranges of snow-tipped mountains in warm golden-hour haze, the farthest paling toward the colour of the sky. Streaming cloud catches the low light, and a still lake mirrors it all above a meadow with a few broadleaf trees grown by branching rules.',
     spec:{engine:'landscape', palette:'ember', bg:'#000000', w:1200, h:800, seed:3101, params:{lsc_t:'golden hour'}}},
    {id:'92-winter-dawn', title:'Winter Dawn', engineName:'Landscape', paletteName:'Natural colour',
     desc:'Snow-covered ranges in the pink and violet light just before sunrise, mist lying in the valleys. In the foreground, bare trees, grown limb by limb by branching rules, stand in snow under dry winter grass.',
     spec:{engine:'landscape', palette:'ember', bg:'#000000', w:1200, h:800, seed:3102, params:{lsc_t:'dawn', lsc_s:'winter', lsc_w:'no lake', lsc_h:75}}},
    {id:'93-headland-at-golden-hour', title:'Headland at Golden Hour', engineName:'Seascape', paletteName:'Natural colour',
     desc:'The sun low over the sea lays a glittering path across rolling waves, each one reflecting the warm sky more strongly where it is seen at a shallow angle. A hazy headland runs out from the right.',
     spec:{engine:'seascape', palette:'ember', bg:'#000000', w:1200, h:800, seed:3103, params:{ss_t:'golden hour', ss_c:'headland'}}},
    {id:'94-midday-beach', title:'Midday Beach', engineName:'Seascape', paletteName:'Natural colour',
     desc:'A blue sea under streaming high cloud breaks in a line of surf on a sandy beach. Wet sand near the waterline mirrors the sky, then dries to warm sand in the foreground.',
     spec:{engine:'seascape', palette:'ember', bg:'#000000', w:1200, h:800, seed:3104, params:{ss_t:'midday', ss_c:'beach', ss_w:30, ss_cl:30}}},
    {id:'95-fair-weather-sky', title:'Fair-Weather Sky', engineName:'Skyscape', paletteName:'Natural colour',
     desc:'Fair-weather cumulus drift over fields at midday, each cloud painted with a flat base and heaped billows lit from above, smaller and hazier the nearer they sit to the horizon.',
     spec:{engine:'skyscape', palette:'ember', bg:'#000000', w:1200, h:800, seed:3105, params:{sk_y:'cumulus', sk_t:'midday', sk_c:50, sk_l:'fields'}}},
    {id:'96-storm-over-the-hills', title:'Storm over the Hills', engineName:'Skyscape', paletteName:'Natural colour',
     desc:'A towering storm cell spreads into its anvil over low hills, rain falling in shafts from its dark base while the low golden-hour sun still lights the clear sky beside it.',
     spec:{engine:'skyscape', palette:'ember', bg:'#000000', w:1200, h:800, seed:3106, params:{sk_y:'storm', sk_t:'golden hour', sk_c:60, sk_l:'hills'}}},
    {id:'97-autumn-wood', title:'Autumn Wood', engineName:'Woodland', paletteName:'Natural colour',
     desc:'A path leads into a misty birch wood in autumn. Trunks are painted from far to near with a veil of mist laid between each depth, so the distant ones fade to grey, and orange leaves fill the canopy and the forest floor.',
     spec:{engine:'woodland', palette:'ember', bg:'#000000', w:1200, h:800, seed:3107, params:{wd_s:'autumn', wd_t:'morning'}}},
    {id:'98-spring-light', title:'Spring Light', engineName:'Woodland', paletteName:'Natural colour',
     desc:'Fresh green leaves at midday in a wood where mist softens the distant trunks. Ferns unfurl along the floor, and the canopy is lit on the side that faces the sun.',
     spec:{engine:'woodland', palette:'ember', bg:'#000000', w:1200, h:800, seed:3108, params:{wd_s:'spring', wd_t:'midday', wd_p:'no path', wd_r:70}}},
    {id:'99-wildflower-meadow', title:'Wildflower Meadow', engineName:'Flowers', paletteName:'Natural colour',
     desc:'A meadow of poppies, daisies and cornflowers growing in drifts, the flowers smaller and denser toward a hazy tree line under an afternoon sky.',
     spec:{engine:'flowers', palette:'ember', bg:'#000000', w:1200, h:800, seed:3109, params:{fw_s:'meadow', fw_k:'mixed', fw_t:'afternoon'}}},
    {id:'100-sunflowers', title:'Sunflowers', engineName:'Flowers', paletteName:'Natural colour',
     desc:'Seven sunflowers against a soft green ground in golden light. Each head’s florets are set on the golden-angle spiral real sunflowers grow, inside a ring of yellow petals.',
     spec:{engine:'flowers', palette:'ember', bg:'#000000', w:1000, h:1250, seed:3110, params:{fw_s:'close-up', fw_k:'sunflowers', fw_t:'golden hour'}}},
    {id:'101-harbour-at-dusk', title:'Harbour at Dusk', engineName:'Cityscape', paletteName:'Natural colour',
     desc:'An invented city at dusk under a violet sky. Rows of towers fade into haze with distance, windows light up floor by floor, lamps glow along the quay, and the harbour mirrors it all in rippled reflections.',
     spec:{engine:'cityscape', palette:'ember', bg:'#000000', w:1200, h:800, seed:3111, params:{cs_v:'skyline', cs_t:'dusk'}}},
    {id:'102-night-street', title:'Night Street', engineName:'Cityscape', paletteName:'Natural colour',
     desc:'A street at night in one-point perspective, its facades, windows and street lamps projected from eye height toward a single vanishing point. Scattered windows are lit warm and cool.',
     spec:{engine:'cityscape', palette:'ember', bg:'#000000', w:1200, h:800, seed:3112, params:{cs_v:'street', cs_t:'night'}}},
    {id:'103-city-lights-at-iso-3200', title:'City Lights at ISO 3200', engineName:'Cityscape', paletteName:'Night street',
     desc:'An invented skyline at night under a full moon, photographed with the Night street preset: 35mm at f/1.2 and ISO 3200. Sensor noise fills the shadows, the city\'s lights glow with lens glare, and the corners fall off in vignetting.',
     spec:{engine:'cityscape', palette:'ember', bg:'#000000', w:1200, h:800, seed:3201, params:{cs_t:'night'},
       cam:{preset:'night', seed:11}}},
    {id:'104-poppies-at-f18', title:'Poppies at f/1.8', engineName:'Flowers', paletteName:'Portrait 85mm',
     desc:'Close-up poppies taken with the Portrait preset: an 85mm lens at f/1.8. The flowers, nearest the camera, stay crisp while the green background melts into blur, placed by the depth the Flowers engine recorded.',
     spec:{engine:'flowers', palette:'ember', bg:'#000000', w:1000, h:1250, seed:3202, params:{fw_s:'close-up', fw_k:'poppies', fw_t:'afternoon'},
       cam:{preset:'portrait', seed:12}}},
    {id:'105-deep-focus-lake', title:'Deep Focus Lake', engineName:'Landscape', paletteName:'Landscape 24mm',
     desc:'A mountain lake through the Landscape preset: a 24mm lens at f/11, so everything from the meadow to the farthest peaks is in focus. Slight barrel distortion and natural vignetting from the wide angle frame the view.',
     spec:{engine:'landscape', palette:'ember', bg:'#000000', w:1200, h:800, seed:3203, params:{lsc_t:'golden hour'},
       cam:{preset:'land', seed:13}}},
    {id:'106-long-lens-sea', title:'Long-Lens Sea', engineName:'Seascape', paletteName:'Telephoto 200mm',
     desc:'The sun setting over open sea, seen through the Telephoto preset: 200mm at f/2.8. The sun and its glitter path are lifted above white, so they flare with glare the way a bright source does in a real lens.',
     spec:{engine:'seascape', palette:'ember', bg:'#000000', w:1200, h:800, seed:3204, params:{ss_t:'sunset', ss_c:'open sea'},
       cam:{preset:'tele', seed:14}}},
    {id:'107-autumn-wood-on-film', title:'Autumn Wood on Film', engineName:'Woodland', paletteName:'Colour film',
     desc:'An autumn wood at golden hour on the Colour film preset: 50mm at f/2, focused on a near trunk so the wood behind falls out of focus. Colour-negative tones, grain and a red halation glow give it the look of a print.',
     spec:{engine:'woodland', palette:'ember', bg:'#000000', w:1200, h:800, seed:3205, params:{wd_s:'autumn', wd_t:'golden hour'},
       cam:{preset:'film', seed:15}}},
    {id:'108-street-in-black-and-white', title:'Street in Black and White', engineName:'Cityscape', paletteName:'B&W film',
     desc:'An afternoon street on the B&W film preset: panchromatic film through a yellow filter, with clumped grain strongest in the mid-tones and the vignetting of a 50mm lens.',
     spec:{engine:'cityscape', palette:'ember', bg:'#000000', w:1200, h:800, seed:3206, params:{cs_v:'street', cs_t:'afternoon'},
       cam:{preset:'bw', seed:16}}},
    {id:'109-vintage-meadow', title:'Vintage Meadow', engineName:'Flowers', paletteName:'Vintage lens',
     desc:'A wildflower meadow at golden hour through the Vintage lens preset: low contrast, strong glare around the sun, soft corners, colour fringing and heavy vignetting, on warm colour film.',
     spec:{engine:'flowers', palette:'ember', bg:'#000000', w:1200, h:800, seed:3207, params:{fw_s:'meadow', fw_t:'golden hour'},
       cam:{preset:'vintage', seed:17}}},
    {id:'110-phone-sunset', title:'Phone Sunset', engineName:'Skyscape', paletteName:'Phone camera',
     desc:'Sunset cumulus over fields taken with the Phone camera preset. Its small sensor keeps everything in focus, as phones do, and its processing sharpens strongly and lifts the exposure a little.',
     spec:{engine:'skyscape', palette:'ember', bg:'#000000', w:1200, h:800, seed:3208, params:{sk_y:'cumulus', sk_t:'sunset', sk_c:45},
       cam:{preset:'phone', seed:18}}},
    {id:'111-dusk-at-f14', title:'Dusk at f/1.4', engineName:'Cityscape', paletteName:'35mm f/1.4',
     desc:'A street at dusk through a 35mm lens at f/1.4, focused on the nearest buildings. The far end of the street softens with depth, and the lamps and windows glow against the falling light.',
     spec:{engine:'cityscape', palette:'ember', bg:'#000000', w:1200, h:800, seed:3209, params:{cs_v:'street', cs_t:'dusk'},
       cam:{preset:'35', seed:19}}},
    {id:'112-slide-film-mountains', title:'Slide-Film Mountains', engineName:'Landscape', paletteName:'Landscape 24mm, slide film',
     desc:'Autumn mountains above a lake on slide film: 24mm at f/4, with the deep blue sky, saturated colour and strong contrast of reversal film, and a clear reflection in the water.',
     spec:{engine:'landscape', palette:'ember', bg:'#000000', w:1200, h:800, seed:3210, params:{lsc_t:'afternoon', lsc_s:'autumn'},
       cam:{preset:'land', medium:'slide film', fi:5, seed:20}}},
    {id:'113-ultra-wide-street', title:'Ultra-Wide Street', engineName:'Cityscape', paletteName:'Ultra-wide 14mm',
     desc:'An afternoon street through the Ultra-wide 14mm preset. The buildings close to the edges stretch outward, as they do through a very wide straight-line lens, the street seems to rush away, and the sun breaks into a starburst at f/8.',
     spec:{engine:'cityscape', palette:'ember', bg:'#000000', w:1200, h:800, seed:3301, params:{cs_v:'street', cs_t:'afternoon'},
       cam:{preset:'ultrawide', seed:21}}},
    {id:'114-fisheye-skyline', title:'Fisheye Skyline', engineName:'Cityscape', paletteName:'Fisheye 8mm',
     desc:'A harbour skyline at dusk through the Fisheye 8mm preset. The picture is re-projected so distance from the centre follows the viewing angle: the waterfront bows into an arc, the towers near the edges curve, and the middle swells toward you.',
     spec:{engine:'cityscape', palette:'ember', bg:'#000000', w:1200, h:800, seed:3302, params:{cs_v:'skyline', cs_t:'dusk'},
       cam:{preset:'fisheye', seed:24}}},
    {id:'115-circular-fisheye-wood', title:'Circular Fisheye Wood', engineName:'Woodland', paletteName:'Circular fisheye',
     desc:'A summer wood at midday through the Circular fisheye preset: the whole view held inside an image circle on black, the trunks curving around its rim.',
     spec:{engine:'woodland', palette:'ember', bg:'#000000', w:1000, h:1000, seed:3304, params:{wd_s:'summer', wd_t:'midday'},
       cam:{preset:'circular', seed:26}}}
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

  var overlay, modal, grid, lb, lbImg, lbTitle, lbMeta, lbRecipe, lbDesc, lbCount, lbDl;
  var current = -1, built = false, touchX = null;

  function esc(s){
    return String(s).replace(/[&<>"']/g, function(c){
      return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];
    });
  }

  var GROUPS = ['Engines', 'Experimental Tools', 'Humanize & Filters', 'Naturalize', 'Nature Lab',
                'Happy Hallucinations', 'Multi-Pass Blend', 'Shuffle', 'Image Density', 'Scenes', 'Camera & Lens'];
  var SCENE_ENGINES = {landscape:1, seascape:1, skyscape:1, woodland:1, flowers:1, cityscape:1};
  var FSTOPS = [1.2, 1.4, 1.8, 2, 2.8, 4, 5.6, 8, 11, 16, 22];

  function groupOf(ex){
    if(ex.group) return ex.group;
    if(ex.spec.cam) return 'Camera & Lens';
    if(SCENE_ENGINES[ex.spec.engine] && !ex.spec.post && !ex.spec.hh && !ex.spec.shuf && !ex.spec.dens) return 'Scenes';
    if(ex.spec.dens) return 'Image Density';
    if(ex.spec.shuf) return 'Shuffle';
    if(ex.spec.mp) return 'Multi-Pass Blend';
    if(ex.spec.hh) return 'Happy Hallucinations';
    if(ex.spec.nature) return 'Nature Lab';
    return ex.spec.post ? 'Humanize & Filters' : ex.spec.tool ? 'Experimental Tools' : 'Engines';
  }

  /* a camera piece's effective settings: its preset, then what it changed */
  function camSettings(c){
    var pr = (window._CAMERA && window._CAMERA.presets()[c.preset]) || {};
    var o = {};
    Object.keys(pr).forEach(function(k){ o[k] = pr[k]; });
    Object.keys(c).forEach(function(k){ o[k] = c[k]; });
    return o;
  }
  function camLine(c){
    var o = camSettings(c), med = {digital:'digital sensor', 'colour film':'colour film', 'slide film':'slide film', 'bw film':'black-and-white film'}[o.medium] || o.medium;
    var fno = o.fstop != null ? o.fstop : FSTOPS[o.fi];
    var parts = [o.focal + 'mm f/' + fno, o.projection === 'fisheye' ? 'full-frame fisheye projection' : o.projection === 'circular' ? 'circular fisheye projection' : '',
      o.autofocus === false ? 'focus ' + o.focus + '%' : 'autofocus',
      med + (o.medium === 'digital' ? ' at ISO ' + o.iso : ''),
      o.exposure ? (o.exposure > 0 ? '+' : '') + o.exposure + ' EV' : '', o.wb && o.wb !== 6500 ? o.wb + ' K' : '',
      o.glare ? 'glare ' + o.glare + '%' : '', o.stars ? 'starbursts ' + o.stars + '%' : '',
      o.halation ? 'halation ' + o.halation + '%' : '', o.vignette ? 'vignetting ' + o.vignette + '%' : ''];
    return 'Camera & Lens: ' + (o.label || c.preset) + ' · ' + parts.filter(Boolean).join(' · ');
  }
  function sceneLine(s){
    var defs = (window.PD && window.PD[s.engine]) || [], out = [];
    defs.forEach(function(d){
      var v = s.params && s.params[d.id] != null ? s.params[d.id] : d.df;
      if(d.sel){ if(d.id.slice(-3) !== '_cm' || v !== 'natural') out.push(v); }
      else if(s.params && s.params[d.id] != null) out.push(d.n.toLowerCase() + ' ' + v);
    });
    return engName(s.engine) + ': ' + out.join(' · ');
  }

  function metaLine(ex){
    var s = ex.spec;
    if(s.dens) return s.dens.layers + ' layers · ' + s.w + ' × ' + s.h + ' · base seed ' + s.seed + ' · mix seed ' + s.dens.seed;
    if(s.shuf) return ex.engineName + ' · ' + ex.paletteName + ' · ' + s.w + ' × ' + s.h + ' · seed ' + s.seed +
      ' · shuffle seed ' + s.shuf.seed;
    if(s.mp) return s.mp.passes.length + ' passes · ' + s.w + ' × ' + s.h + ' · seeds ' +
      s.mp.passes.map(function(p){ return p.seed; }).join(', ');
    return ex.engineName + ' · ' + ex.paletteName + ' · ' + s.w + ' × ' + s.h + ' · seed ' + s.seed;
  }

  /* Plain-language summary of a filtered piece's finishing steps. */
  var CURVE_NAMES = {contrast:'S-Curve', brighten:'Brighten', darken:'Darken', invert:'Invert', crossprocess:'Cross-Process'};
  var CHAN_NAMES  = {rgb:'', r:' red', g:' green', b:' blue'};
  var GRAIN_NAMES = {film:'film', paper:'paper-fibre', canvas:'canvas-weave', sand:'sandstone', linen:'linen'};
  var BLEND_NAMES = {overlay:'overlay', 'soft-light':'soft light', multiply:'multiply', screen:'screen',
                     'color-dodge':'colour dodge', lighten:'lighten', 'source-over':'normal'};
  /* "film grain 14% (colour, screen)": scale, colour and blend appear
     only where they differ from the panel's defaults. */
  function grainText(g){
    var x = [];
    if((g.size || 1) > 1) x.push(g.size + '× scale');
    if(g.mono === false) x.push('colour');
    if(g.blend && g.blend !== NAT_DEFAULTS.grainBlend) x.push(BLEND_NAMES[g.blend]);
    return GRAIN_NAMES[g.type || 'film'] + ' grain ' + (g.amt || NAT_DEFAULTS.grainAmt) + '%' +
           (x.length ? ' (' + x.join(', ') + ')' : '');
  }
  /* "8-pass lighten, turning ±10°": only drifts large enough to shape
     the piece are named. */
  function multiText(m){
    var x = [];
    if((m.rotDrift || 0) >= 3) x.push('turning ±' + m.rotDrift + '°');
    if((m.scaleDrift || 0) >= 5) x.push('scaling ±' + m.scaleDrift + '%');
    return (m.passes || NAT_DEFAULTS.multiPasses) + '-pass ' + BLEND_NAMES[m.blend || NAT_DEFAULTS.multiBlend] +
           (x.length ? ', ' + x.join(', ') : '');
  }
  var ADJ_NAMES   = {bri:'brightness', con:'contrast', sat:'saturation', exp:'exposure',
                     hil:'highlights', shd:'shadows', tmp:'temperature', tnt:'tint'};
  function signed(v){ return (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v); }
  /* Nature Lab recipe, in the order it is applied */
  var NL_FX_NAMES = {warp:'Organic Warp', wet:'Wet Media', ink:'Ink Diffusion', paint:'Painterly', relief:'Relief Lighting', optics:'Lens Optics'};
  var NL_PHYS_NAMES = {blackbody:'blackbody', sky:'sky scattering', water:'water depth', leaf:'leaf pigments', skin:'skin pigments'};
  function natureLine(n){
    var p = [];
    if(n.phys) p.push('Colour from physics: ' + (NL_PHYS_NAMES[n.phys.model] || n.phys.model));
    if(n.stats){
      if(n.stats.noise && n.stats.noise.on) p.push('1/f noise β ' + (n.stats.noise.beta != null ? n.stats.noise.beta : 3));
      if(n.stats.place && n.stats.place.mode && n.stats.place.mode !== 'uniform') p.push(n.stats.place.mode === 'blue' ? 'blue-noise placement' : 'clustered placement');
      if(n.stats.size && n.stats.size.mode && n.stats.size.mode !== 'uniform') p.push(n.stats.size.mode + ' sizes');
    }
    if(n.hand) p.push('Hand dynamics');
    if(n.fx){
      var order = n.order || ['warp','wet','ink','paint','relief','optics'];
      var fx = order.filter(function(id){ return n.fx[id]; }).map(function(id){
        var f = n.fx[id];
        return NL_FX_NAMES[id] + (f.blend && f.blend !== 'normal' ? ' (' + (f.blend === 'pigment' ? 'pigment mix' : f.blend) + ')' : '');
      });
      if(fx.length) p.push(fx.join(' → '));
    }
    return 'Nature Lab: ' + p.join('  →  ');
  }

  var MP_BLEND_NAMES = {'source-over':'normal', 'color-dodge':'colour dodge', 'soft-light':'soft light',
                        'hard-light':'hard light'};
  function engName(key){
    var n = window.ENAMES && window.ENAMES[key];
    return n || key;
  }
  function palName(key){
    var o = document.querySelector('#pal option[value="' + key + '"]');
    return o ? o.textContent : key;
  }
  var SHUF_CUTS = {grid:'grid', shards:'shard', jigsaw:'jigsaw'};
  var DENS_BLENDS = {even:'even mix', normal:'normal', lighten:'lighten', darken:'darken', screen:'screen',
                     multiply:'multiply', overlay:'overlay', difference:'difference'};
  function pct(label, v){ return v ? label + ' ' + v + '%' : ''; }
  function shuffleLine(u){
    var cut = u.cut === 'strips' ? (u.dir === 'h' ? 'horizontal' : 'vertical') + ' strip' : SHUF_CUTS[u.cut] || u.cut;
    var gap = u.gap ? 'gap ' + u.gap + ' px ' + ({bg:'background', black:'black', white:'white', none:'clear'}[u.gapCol] || '') : '';
    return 'Shuffle: ' + u.pieces + ' ' + cut + ' pieces · ' + [
      'moved ' + u.moved + '%', 'distance ' + u.dist + '%', pct('scatter', u.scatter),
      u.turn ? 'turn ' + u.turn + '% (' + (u.turnStyle === 'free' ? 'any angle' : 'quarter turns') + ')' : '',
      pct('flip', u.flip), gap
    ].filter(Boolean).join(' · ');
  }
  function densityLine(s){
    var d = s.dens, src = [];
    if(d.engines !== false){
      var engs = d.engineList && d.engineList.length ? d.engineList : [s.engine];
      var pals = d.palList && d.palList.length ? d.palList : [null];
      src.push(engs.map(engName).join(', ') + ' renders' +
        (pals.length > 1 || pals[0] ? ' in ' + pals.map(function(k){ return k ? palName(k) : palName(s.palette); }).join(', ') : ''));
    }
    if(d.examples) src.push((d.exampleIds ? d.exampleIds.length + ' ' : '') + 'Examples gallery pieces');
    return 'Image Density: ' + d.layers + ' layers of ' + src.join(' and ') + (d.base === false ? '' : ' over the render') +
      ' · ' + [DENS_BLENDS[d.blend] || d.blend, 'opacity ' + d.opacity + '%', 'readability ' + d.read + '%',
      pct('fade back', d.fade), pct('punch', d.punch), pct('drift', d.drift), pct('scale', d.scale),
      pct('rotate', d.rotate)].filter(Boolean).join(' · ');
  }

  function recipeLine(ex){
    var s = ex.spec;
    if(s.cam) return sceneLine(s) + '  →  ' + camLine(s.cam);
    if(SCENE_ENGINES[s.engine] && !s.post && !s.hh && !s.shuf && !s.dens) return sceneLine(s);
    if(s.dens) return densityLine(s);
    if(s.shuf) return shuffleLine(s.shuf);
    if(s.mp){
      var m = s.mp;
      return m.passes.map(function(p, i){
        return (i + 1) + '. ' + engName(p.engine) + ' · ' + palName(p.palette) +
          (i ? ' · ' + (MP_BLEND_NAMES[p.blend] || p.blend) : '');
      }).join('  +  ') + '  →  opacity ' + m.opacity + '%, decay ' + m.decay + '%, engine ' + m.engBlend +
        '%, overlay ' + m.ovrBlend + '%';
    }
    if(s.hh) return 'Happy Hallucinations overlay: ' + s.hh.note;
    if(s.nature) return natureLine(s.nature);
    if(!s.post) return '';
    var out = s.post.map(function(step){
      if(step.hum) return 'Humanize ' + (step.hum.amt != null ? step.hum.amt : HUM_DEFAULTS.amt) + '%';
      if(step.curves) return 'Curves: ' + step.curves.map(function(c){
        return CURVE_NAMES[c[1]] + (c[1] === 'crossprocess' ? '' : CHAN_NAMES[c[0]]);
      }).join(', ');
      if(step.nat){
        var n = step.nat, p = [];
        /* Listed in the order Naturalize applies them. */
        if(n.multi)  p.push(multiText(n.multi));
        if(n.jitter) p.push('jitter ' + (n.jitter.amt != null ? n.jitter.amt : NAT_DEFAULTS.jitterAmt) + ' px');
        if(n.grain)  p.push(grainText(n.grain));
        return 'Naturalize: ' + p.join(' · ');
      }
      return '';
    });
    if(s.adjust) out.push('Adjust: ' + Object.keys(s.adjust).map(function(k){
      return ADJ_NAMES[k] + ' ' + signed(s.adjust[k]);
    }).join(', '));
    return out.filter(Boolean).join('  →  ');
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
          '<div class="ex-sub">' + EXAMPLES.length + ' works made entirely in NeoLeo, with its engines, its Experimental Tools, its Humanize and finishing filters, Naturalize, the Nature Lab, Happy Hallucinations, Multi-Pass Blend, Shuffle, Image Density, its Scene engines and Camera & Lens. Open any piece to see how it was made, or rebuild it live.</div>' +
        '</div>' +
        '<button class="ex-close" id="examples-close" aria-label="Close examples">&#10005;</button>' +
      '</div>' +
      '<div class="ex-body" id="examples-body"></div>';
    document.body.appendChild(modal);
    var body = modal.querySelector('#examples-body');
    var grids = {};
    GROUPS.forEach(function(name){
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
        '<div class="ex-lb-recipe" id="ex-lb-recipe"></div>' +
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
    lbRecipe = lb.querySelector('#ex-lb-recipe');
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
    var recipe = recipeLine(ex);
    lbRecipe.textContent = recipe;
    lbRecipe.style.display = recipe ? '' : 'none';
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

  function byId(id){ return document.getElementById(id); }

  /* Image Adjustments is a live filter on the whole stage; clear it so
     one left over from the user's own work doesn't tint a recreation. */
  function resetAdjust(){
    if(typeof window._adjReset === 'function') window._adjReset();
  }

  /* Resolves true once the piece is on the canvas, false if it could
     not be rebuilt (the reason is already on the status line). */
  function recreate(ex){
    /* Pieces made without the Nature Lab must render with it fully off */
    if(window._natureLab && !ex.spec.nature) window._natureLab.reset();
    /* a camera with finishing steps develops between the engine and them */
    if(ex.spec.cam && !ex.spec.post) return recreateCamera(ex);
    if(ex.spec.dens) return recreateDensity(ex);
    if(ex.spec.shuf) return recreateShuffle(ex);
    if(ex.spec.mp) return recreateMultiPass(ex);
    if(ex.spec.hh) return recreateHH(ex);
    if(ex.spec.post) return recreateFiltered(ex);
    if(ex.spec.tool) return recreateExperimental(ex);
    return recreateEngine(ex);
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
      return false;
    }
    close();
    if(typeof window.genUndoPush === 'function') window.genUndoPush();
    resetAdjust();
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
      return true;
    } catch(err){
      if(window.setI) window.setI('Recreate failed: ' + err.message);
      return false;
    } finally {
      window._showcaseBatchRunning = false;
    }
  }

  /* generate() does nothing while the Experimental Tools panel is open. */
  function closeExpPanel(){
    var body = byId('exp-body');
    if(!body || !body.classList.contains('open')) return;
    var x = byId('exp-panel-close');
    if(x) x.click(); else body.classList.remove('open');
  }

  /* generate() renders on a timer and holds the CREATE button at
     "CREATING…" until the frame (lighting and atmosphere included) is done. */
  async function waitRender(){
    var btn = byId('gbtn'), t0 = Date.now();
    while(btn && /CREATING/.test(btn.textContent) && Date.now() - t0 < 60000) await sleep(80);
  }

  /* Rebuild an engine example from its stored settings. The bg-change
     re-render is suppressed while settings are applied, then a single
     generate() renders with the stored seed. */
  async function recreateEngine(ex){
    var s = ex.spec;
    if(typeof window._aiApply !== 'function' || typeof window.generate !== 'function'){
      if(window.setI) window.setI('Recreate unavailable — the AI command module did not load');
      return false;
    }
    close();
    closeExpPanel();
    if(typeof window.genUndoPush === 'function') window.genUndoPush();
    clearDrawingLayer();
    resetAdjust();
    window._showcaseBatchRunning = true;
    try{
      /* Nature Lab first: a physics palette must exist before it is chosen */
      if(s.nature && window._natureLab) window._natureLab.configure(s.nature);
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
    await waitRender();
    /* Redraw lighting and atmosphere now that every setting has landed:
       the render can run before the last light values are applied, which
       would otherwise leave part of the previous piece's light. */
    if(typeof window.renderLighting === 'function') window.renderLighting();
    if(typeof window.renderAtmosphere === 'function') window.renderAtmosphere();
    if(s.nature && s.nature.fx && window._natureLab){
      window._natureLab.runFinish();
      if(window.setI) window.setI('Recreated example: ' + ex.title + ' — its settings are left in the Nature Lab');
    }
    return true;
  }

  /* ── Humanize & Filters ──────────────────────────────────────────
     A filtered piece is rendered as above, then finished by driving the
     real Humanize, Curves and Naturalize controls in the order its
     `post` list gives, each committed with its own Apply (so each is a
     separate undo step), and Image Adjustments set last. */

  async function until(test, ms){
    var t0 = Date.now();
    while(!test()){
      if(Date.now() - t0 > (ms || 30000)) throw new Error('a filter did not finish');
      await sleep(40);
    }
  }

  /* Humanize, Naturalize and atmosphere grain all draw on Math.random.
     While a filtered piece is rebuilt it is swapped for a seeded
     generator (mulberry32) so the grain falls the same way every time;
     the returned function puts the original back. */
  function seedMathRandom(n){
    var orig = Math.random, a = (n >>> 0) || 1;
    Math.random = function(){
      a = (a + 0x6D2B79F5) >>> 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    return function(){ Math.random = orig; };
  }

  /* Setting the sliders and sending one input event is exactly what a
     drag does: Humanize flattens every layer onto the canvas, previews
     on a short timer, and Apply commits that preview. */
  async function stepHumanize(h){
    var v = merge(HUM_DEFAULTS, h);
    if(!v.amt) return;
    window._humEnsureBuilt();
    Object.keys(HUM_DEFAULTS).forEach(function(k){
      var el = byId('hum-' + k), vl = byId('hum-' + k + '-v');
      if(el) el.value = v[k];
      if(vl) vl.textContent = v[k] + '%';
    });
    var si = byId('si');
    si.textContent = '';
    byId('hum-amt').dispatchEvent(new Event('input', {bubbles:true}));
    await until(function(){ return /^Humanize preview/.test(si.textContent); }, 60000);
    byId('hum-apply-btn').click();
  }

  /* Each [channel, preset] pair is a channel pick plus a preset click;
     presets on different channels stack, as they do by hand. */
  async function stepCurves(list){
    window._curvesEnsureBuilt();
    byId('cv-reset').click();
    var io = byId('cv-io'), sel = byId('cv-channel');
    io.textContent = '';
    list.forEach(function(c){
      sel.value = c[0];
      sel.dispatchEvent(new Event('change'));
      var b = document.querySelector('.cv-preset[data-preset="' + c[1] + '"]');
      if(!b) throw new Error('Curves preset "' + c[1] + '" not found');
      b.click();
    });
    await until(function(){ return io.textContent === 'Preview active'; });
    byId('cv-apply').click();
    sel.value = 'rgb';
    sel.dispatchEvent(new Event('change'));
  }

  var NAT_SLIDERS = [
    ['grainAmt','nat-grain-amt','nat-grain-v','%'], ['grainSize','nat-grain-sz','nat-grain-sz-v','×'],
    ['jitterAmt','nat-jit-amt','nat-jit-v',' px'], ['jitterColor','nat-jit-col','nat-jit-col-v','%'],
    ['jitterWidth','nat-jit-wid','nat-jit-wid-v','%'], ['multiPasses','nat-mp-n','nat-mp-v',''],
    ['multiOpacity','nat-mp-op','nat-mp-op-v','%'], ['multiSeedDrift','nat-mp-sd','nat-mp-sd-v',''],
    ['multiScaleDrift','nat-mp-sc','nat-mp-sc-v','%'], ['multiRotDrift','nat-mp-rot','nat-mp-rot-v','°']
  ];
  var NAT_TOGGLES = [['grainOn','nat-grain-btn','Grain'], ['jitterOn','nat-jitter-btn','Jitter'], ['multiOn','nat-multi-btn','Multi-Pass']];

  /* Mirror Naturalize's state into its panel, as its own controls would. */
  function syncNaturalizePanel(NAT){
    NAT_SLIDERS.forEach(function(u){
      var el = byId(u[1]), vl = byId(u[2]);
      if(el) el.value = NAT[u[0]];
      if(vl) vl.textContent = NAT[u[0]] + u[3];
    });
    [['grainType','nat-grain-type'], ['grainBlend','nat-grain-blend'], ['multiBlend','nat-mp-blend']].forEach(function(u){
      var el = byId(u[1]);
      if(el) el.value = NAT[u[0]];
    });
    var mono = byId('nat-grain-mono');
    if(mono) mono.checked = NAT.grainMono;
    NAT_TOGGLES.forEach(function(u){
      var b = byId(u[1]), on = NAT[u[0]];
      if(!b) return;
      b.textContent = on ? '✓ ' + u[2] + ' ON' : 'Enable';
      b.style.background = on ? 'rgba(64,200,160,0.15)' : 'none';
      b.style.borderColor = on ? '#40c8a0' : 'rgba(255,255,255,0.2)';
    });
  }

  /* Snapshot the canvas with every effect off, switch on the requested
     ones, render them from that snapshot and Apply. */
  function stepNaturalize(n){
    var NAT = window._NAT;
    Object.keys(NAT_DEFAULTS).forEach(function(k){ NAT[k] = NAT_DEFAULTS[k]; });
    NAT.grainOn = NAT.jitterOn = NAT.multiOn = false;
    window._natRecapture();
    function take(group, prefix){
      if(!group) return false;
      Object.keys(group).forEach(function(k){
        NAT[prefix + k.charAt(0).toUpperCase() + k.slice(1)] = group[k];
      });
      return true;
    }
    NAT.grainOn  = take(n.grain, 'grain');
    NAT.jitterOn = take(n.jitter, 'jitter');
    NAT.multiOn  = take(n.multi, 'multi');
    syncNaturalizePanel(NAT);
    window._natApplyEffects();
    byId('nat-apply').click();
    /* The effects are baked in now. Switch them off so they don't
       re-apply themselves to the user's next render, as a live
       Naturalize would; the panel keeps the piece's settings. */
    NAT.grainOn = NAT.jitterOn = NAT.multiOn = false;
    syncNaturalizePanel(NAT);
  }

  async function recreateFiltered(ex){
    var s = ex.spec;
    var ready = typeof window._humEnsureBuilt === 'function' && typeof window._humSeedNoise === 'function' &&
                typeof window._curvesEnsureBuilt === 'function' && window._NAT &&
                typeof window._natRecapture === 'function' && typeof window._natApplyEffects === 'function' &&
                typeof window._aiApply === 'function';
    if(!ready){
      if(window.setI) window.setI('Recreate unavailable — the Humanize or filter tools did not load');
      return false;
    }
    /* Close the tool panels first: each reverts an unapplied preview. */
    if(typeof window._humClose === 'function') window._humClose();
    if(typeof window._curvesClose === 'function') window._curvesClose();
    var rand = s.rand != null ? s.rand : s.seed;
    var restoreRandom = seedMathRandom(rand);
    try{
      var ok = s.tool ? await recreateExperimental(ex) : await recreateEngine(ex);
      if(!ok) return false;
      /* Camera & Lens photographs the engine's picture first, while the
         canvas still matches the Scene depth map; the finishing steps
         then work on the photograph, as a darkroom print would */
      if(s.cam){
        if(!window._CAMERA || typeof window._CAMERA.apply !== 'function'){
          if(window.setI) window.setI('Recreate unavailable — Camera & Lens did not load');
          return false;
        }
        if(window.setI) window.setI('Recreating ' + ex.title + ': developing the photograph…');
        await window._CAMERA.apply(s.cam);
      }
      window._humSeedNoise(rand);
      for(var i = 0; i < s.post.length; i++){
        var step = s.post[i];
        if(step.hum) await stepHumanize(step.hum);
        else if(step.curves) await stepCurves(step.curves);
        else if(step.nat) stepNaturalize(step.nat);
      }
      if(s.adjust) window._aiApply({imageAdjust: s.adjust});
      if(window.setI) window.setI('Recreated example: ' + ex.title +
        ' — its settings are left in the Humanize, Curves, Naturalize and Image Adjustments controls');
      return true;
    } catch(err){
      if(window.setI) window.setI('Recreate failed: ' + err.message);
      return false;
    } finally {
      restoreRandom();
    }
  }

  /* ── Happy Hallucinations & Multi-Pass Blend ─────────────────────
     Happy Hallucinations renders an engine, then scatters drawing-tool
     marks over it (brush and pencil strokes, lines, shapes, texture
     stamps) and flattens them in. Every choice the overlay makes comes
     from Math.random, so a piece keeps the seed its overlay was drawn
     with and is rebuilt by rendering the engine as usual, then redrawing
     the overlay with Math.random seeded the same way. Multi-Pass Blend
     does that once per pass and composites the passes. (The live tools
     sometimes add an Experimental Tool layer too; gallery pieces leave
     it out, since not every Experimental Tool rebuilds exactly.) */

  function hhReady(){
    return !!(window._HH && typeof window._HH.drawOverlay === 'function' &&
              typeof window._HH.composite === 'function' && byId('cv') && byId('dv'));
  }

  function copyCanvas(src){
    var c = document.createElement('canvas');
    c.width = src.width; c.height = src.height;
    c.getContext('2d').drawImage(src, 0, 0);
    return c;
  }

  /* Draw the overlay on the drawing canvas (#dv) with a seeded Math.random. */
  function drawOverlay(palette, rand){
    if(window._TEX && typeof window._TEX.seedNoise === 'function') window._TEX.seedNoise(rand);
    var restoreRandom = seedMathRandom(rand);
    try{ return window._HH.drawOverlay(palette); }
    finally{ restoreRandom(); }
  }

  function clearOverlay(){
    var dv = byId('dv');
    dv.getContext('2d').clearRect(0, 0, dv.width, dv.height);
    if(typeof window._layersReset === 'function') window._layersReset();
  }

  async function recreateHH(ex){
    var s = ex.spec;
    if(!hhReady()){
      if(window.setI) window.setI('Recreate unavailable — Happy Hallucinations did not load');
      return false;
    }
    var ok = await recreateEngine(ex);
    if(!ok) return false;
    drawOverlay(s.palette, s.hh.rand);
    /* Flatten, as Happy Hallucinations does: stamp the overlay onto the render */
    byId('cv').getContext('2d').drawImage(byId('dv'), 0, 0);
    clearOverlay();
    if(typeof window.genUndoPush === 'function') window.genUndoPush();
    if(typeof window._onCvRender === 'function') window._onCvRender('Example: ' + ex.title);
    if(window.setI) window.setI('Recreated example: ' + ex.title);
    return true;
  }

  async function recreateMultiPass(ex){
    var s = ex.spec, m = s.mp;
    if(!hhReady()){
      if(window.setI) window.setI('Recreate unavailable — Multi-Pass Blend did not load');
      return false;
    }
    var passes = [];
    for(var i = 0; i < m.passes.length; i++){
      var p = m.passes[i];
      if(window.setI) window.setI('Recreating ' + ex.title + ': pass ' + (i + 1) + ' of ' + m.passes.length + '…');
      var ok = await recreateEngine({title: ex.title + ' (pass ' + (i + 1) + ' of ' + m.passes.length + ')', spec: {
        engine: p.engine, palette: p.palette, bg: s.bg, w: s.w, h: s.h, seed: p.seed, params: p.params || {}
      }});
      if(!ok) return false;
      var engine = copyCanvas(byId('cv'));
      drawOverlay(p.palette, p.rand);
      var overlay = copyCanvas(byId('dv'));
      clearOverlay();
      passes.push({engine: engine, overlay: overlay, blend: p.blend});
    }
    var base = document.createElement('canvas');
    base.width = s.w; base.height = s.h;
    var bc = base.getContext('2d');
    bc.fillStyle = s.bg;
    bc.fillRect(0, 0, s.w, s.h);
    window._HH.composite(byId('cv').getContext('2d'), passes, {
      engBlend: m.engBlend / 100, ovrBlend: m.ovrBlend / 100,
      opacity: m.opacity / 100, decay: m.decay / 100, blendMode: m.blend || 'random'
    }, base);
    if(typeof window.genUndoPush === 'function') window.genUndoPush();
    if(typeof window._onCvRender === 'function') window._onCvRender('Example: ' + ex.title);
    if(window.setI) window.setI('Recreated example: ' + ex.title);
    return true;
  }

  /* ── Shuffle and Image Density ──────────────────────────────────
     Both tools take every random choice from their own seed, so the
     render is rebuilt and the tool is run on it with the stored
     settings, exactly as its Apply button does. */
  async function recreateShuffle(ex){
    if(!window._SHUF || typeof window._SHUF.apply !== 'function'){
      if(window.setI) window.setI('Recreate unavailable — Shuffle did not load');
      return false;
    }
    var ok = await recreateEngine(ex);
    if(!ok) return false;
    window._SHUF.apply(ex.spec.shuf);
    if(window.setI) window.setI('Recreated example: ' + ex.title + ' — its settings are left in the Shuffle panel');
    return true;
  }

  /* the scene is rendered, which records its depth map, then developed
     by Camera & Lens with the stored settings */
  async function recreateCamera(ex){
    if(!window._CAMERA || typeof window._CAMERA.apply !== 'function'){
      if(window.setI) window.setI('Recreate unavailable — Camera & Lens did not load');
      return false;
    }
    var ok = await recreateEngine(ex);
    if(!ok) return false;
    if(window.setI) window.setI('Recreating ' + ex.title + ': developing the photograph…');
    await window._CAMERA.apply(ex.spec.cam);
    if(window.setI) window.setI('Recreated example: ' + ex.title);
    return true;
  }

  async function recreateDensity(ex){
    if(!window._DENS || typeof window._DENS.apply !== 'function'){
      if(window.setI) window.setI('Recreate unavailable — Image Density did not load');
      return false;
    }
    var ok = await recreateEngine(ex);
    if(!ok) return false;
    await window._DENS.apply(ex.spec.dens, function(i, n, label){
      if(window.setI) window.setI('Recreating ' + ex.title + ': layer ' + i + ' of ' + n + ' (' + label + ')…');
    });
    if(window.setI) window.setI('Recreated example: ' + ex.title);
    return true;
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
    list: function(){ return EXAMPLES.map(function(e){ return {id:e.id, title:e.title, spec:e.spec}; }); },
    /* Rebuild a gallery piece (by index) or any {title, spec} object;
       resolves true when it is on the canvas. */
    recreate: function(x){ return recreate(typeof x === 'number' ? EXAMPLES[x] : x); }
  };
})();
