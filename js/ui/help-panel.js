/* ══════════════════════════════════════════════════════════
   NEOLEO HELP PANEL — Interactive expandable help guide
   ══════════════════════════════════════════════════════════ */
(function(){

/* ── Link helper: creates a clickable help-link span ──
   sel  = CSS selector to highlight
   act  = optional action:
     'open-section:id'  — expand a right-panel accordion section
     'open-panel:id'    — open a floating panel via openPanel()
     'open-exp:id'      — open experimental sub-section
     'click:selector'   — simulate a click on the element (triggers its native open logic) */
function L(text, sel, act){
  var eSel = (sel||'').replace(/"/g,'&quot;');
  var eAct = (act||'').replace(/"/g,'&quot;');
  return '<a class="help-link" data-sel="'+eSel+'" data-act="'+eAct+'">'+text+'</a>';
}

var INTRO = '<strong>"NeoLeo"</strong> takes its name from "New" and Leonardo DaVinci. ' +
  'Your studio for creating entirely new non-appropriative visual art forms which do not use or access any AI models or Web based libraries or AI based corpuses of any artists work, historical art, photos or images. ' +
  'NeoLeo enables you to imagine, create and visualize using intuitive tools that generate images based on mathematics, nature, and code \u2014 not filters on photos, but original visual art generated from visual \u2018first principles\u2019 from scratch.' +
  '<br><br>' +
  'Any and all work you create using NeoLeo <strong>belongs to you</strong> and is not uploaded to NeoLeo or shared to any other platform. You may, of course, download any of your creations and do whatever you wish from there.' +
  '<br><br>' +
  'NeoLeo is entirely open source and intended (as a platform for creative artists and developers) to be used to further develop its tools and opportunities for all artists.' +
  '<div class="help-welcome">Welcome to NeoLeo \u2014 New Art Forms for a New Age.</div>';

var SECTIONS = [
  {
    title: 'Getting Started',
    body: '<p>Creating your first piece of art is simple:</p>' +
      '<ul>' +
      '<li>'+L('Pick an engine','#eng-toggle','open-section:eng-body')+' \u2014 Open the '+L('Engines','#eng-toggle','open-section:eng-body')+' section in the right panel and click any engine name. Each one produces a completely different style of visual output.</li>' +
      '<li>'+L('Press CREATE','#gbtn')+' \u2014 The large button at the top generates a new image. Every press creates something unique.</li>' +
      '<li>'+L('Change the palette','#pal-toggle','open-section:pal-body')+' \u2014 Open the '+L('Palette','#pal-toggle','open-section:pal-body')+' section and choose a different color scheme. The same engine with a different palette gives you an entirely new mood.</li>' +
      '<li>'+L('Choose your canvas shape','#canvas-toggle2','open-section:canvas-body2')+' \u2014 Open the '+L('Image Creation Window','#canvas-toggle2','open-section:canvas-body2')+' section to pick a shape for your canvas \u2014 square, landscape, portrait, widescreen, or '+L('Free Form','[data-ratio="freeform"]','click:[data-ratio="freeform"]')+' to draw your own custom shape using polygon or hand-drawn modes.</li>' +
      '<li><strong>Experiment freely</strong> \u2014 There is no wrong way to use NeoLeo. Try different engines, adjust the sliders, layer multiple generations together.</li>' +
      '<li>'+L('Lock your seed','#lbtn')+' \u2014 The seed number controls the randomness. Click LOCK to keep the same seed while you change palettes or settings, letting you explore variations of the same composition.</li>' +
      '</ul>'
  },
  {
    title: 'The Creation Engines (61 Styles)',
    body: '<p>'+L('Engines','#eng-toggle','open-section:eng-body')+' are the heart of NeoLeo. Each one uses a different mathematical or natural process to generate original artwork. They are grouped by character:</p>' +
      '<p><strong>Flow and Motion</strong> \u2014 Flow Field, Strange Attractor, Boid Flocking, Curl Noise Sheets, Magnetic Field Lines, Gravity Wells, Lissajous Mesh, Oscilloscope. These create graceful, sweeping forms inspired by the physics of movement.</p>' +
      '<p><strong>Nature and Growth</strong> \u2014 Differential Growth, Physarum (Slime Mold), Fungal Network, Cell Growth, Space Colonization, L-System Plants, Reaction-Diffusion, Watercolor, Diatom. These mimic the organic patterns found in living things.</p>' +
      '<p><strong>Geometry and Pattern</strong> \u2014 Voronoi Diagram, Truchet Tiles, Penrose Tiling, Spirograph, Weave and Knot, Apollonian Gasket, Space-Filling Curve, ASCII Density Map, M\u00F6bius Torus, Recursive Subdivision. These explore the beauty of mathematical structure.</p>' +
      '<p><strong>Fractals and Mathematics</strong> \u2014 Julia and Mandelbrot sets, Newton\u2019s Fractal, IFS and Barnsley, Flame Fractal, Ridged Multifractal, Domain-Warped Noise, Chladni Figures. These reveal the infinite complexity hidden in simple equations.</p>' +
      '<p><strong>Landscape and Terrain</strong> \u2014 Contour Map, Hydraulic Erosion, Cave and Dungeon Map, Sand Drift, Marble and Wood. These generate terrain-like surfaces and natural textures.</p>' +
      '<p><strong>Systems and Simulation</strong> \u2014 Game of Life, Langton\u2019s Ant, Waveform Collapse, Force-Directed Graph, Minimum Spanning Tree, Delaunay Triangulation, Crystal Growth. These simulate emergent behavior from simple rules.</p>' +
      '<p><strong>Figure</strong> \u2014 Anatomy: a parametric figure built from measurements, not images.</p>' +
      '<p><strong>Nature Physics</strong> \u2014 Fluid Ink, Drying Cracks, Frost and Dendrites, Lenia, Multi-scale Turing, Weathering. Each simulates the physical process that makes the material.</p>' +
      '<p><strong>Scenes</strong> \u2014 '+L('Landscape','.eng[data-e="landscape"]','click:.eng[data-e="landscape"]')+', '+L('Seascape','.eng[data-e="seascape"]','click:.eng[data-e="seascape"]')+', '+L('Skyscape','.eng[data-e="skyscape"]','click:.eng[data-e="skyscape"]')+', '+L('Woodland','.eng[data-e="woodland"]','click:.eng[data-e="woodland"]')+', '+L('Flowers','.eng[data-e="flowers"]','click:.eng[data-e="flowers"]')+' and '+L('Cityscape','.eng[data-e="cityscape"]','click:.eng[data-e="cityscape"]')+'. These paint recognisable subjects rather than patterns; see <strong>Scene Engines</strong> below for how they work.</p>' +
      '<p>Each engine has its own set of sliders that control its unique parameters. Move them to dramatically change the output.</p>'
  },
  {
    title: 'Scene Engines: Pictures Made from Rules',
    body: '<p>The six Scene engines, '+L('Landscape','.eng[data-e="landscape"]','click:.eng[data-e="landscape"]')+', '+L('Seascape','.eng[data-e="seascape"]','click:.eng[data-e="seascape"]')+', '+L('Skyscape','.eng[data-e="skyscape"]','click:.eng[data-e="skyscape"]')+', '+L('Woodland','.eng[data-e="woodland"]','click:.eng[data-e="woodland"]')+', '+L('Flowers','.eng[data-e="flowers"]','click:.eng[data-e="flowers"]')+' and '+L('Cityscape','.eng[data-e="cityscape"]','click:.eng[data-e="cityscape"]')+', paint recognisable subjects instead of abstract patterns. You will find them at the end of the '+L('Engines','#eng-toggle','open-section:eng-body')+' list.</p>' +
      '<p><strong>They don\u2019t source anything.</strong> Nothing comes from photographs, image search, datasets or AI image models, and nothing is downloaded, traced or matched against existing pictures. Each scene is built from scratch by code and a seed, as NeoLeo\u2019s other engines are. Subjects become recognisable because the code models how each thing forms and how light falls on it, the way a painter works from knowledge rather than copying a photo:</p>' +
      '<ul>' +
      '<li><strong>Mountains</strong> \u2014 fractal noise height fields, sharpened into ridges and peaks and drawn as overlapping ridgelines. Each face is lit according to which way it turns toward the sun, and snow lies above a snow line set by the season.</li>' +
      '<li><strong>Distance (aerial perspective)</strong> \u2014 farther ridges lose contrast and shift toward the colour of the sky. Air scatters blue light far more than red (Rayleigh scattering, the same physics NeoLeo\u2019s Chromatic Physics tool simulates), so each colour channel fades at its own rate with distance, and mist pools in the valleys.</li>' +
      '<li><strong>Skies and clouds</strong> \u2014 the sky\u2019s colours follow the sun\u2019s height for the time of day you choose. Clouds are noise density fields lit from the sun\u2019s direction, giving bright tops, shadowed bases and bright rims where the sun is behind them. The Skyscape builds heaped cumulus as a painter does, with a flat base and rounded billows, and finds light rays by tracing from each point toward the sun through the gaps in the cloud.</li>' +
      '<li><strong>Water</strong> \u2014 several wave trains are added together; the sky, clouds included, is reflected more strongly at shallow angles (Fresnel reflection); there\u2019s a glittering path under the sun, and foam where waves crest. A lake mirrors the mountains above it, broken by ripples.</li>' +
      '<li><strong>Trees and flowers</strong> \u2014 nearer trees are grown by branching rules, a trunk splitting into ever finer limbs, with leaf clumps shaded toward the light; woodland trunks recede into mist, painted far to near with a veil of mist between each depth. Flowers use the golden-angle spiral that real seed heads and petals follow, with petal shapes drawn from curves.</li>' +
      '<li><strong>Cities</strong> \u2014 always invented, never a real place. A skyline is built in rows of buildings from far to near, each row hazier with distance; facades are lit on the side toward the sun, glass reflects the sky, windows light up as evening comes, and a harbour mirrors it all with the lights drawn out into streaks. A street view projects facades, floors, window bays and lamps through a camera at eye height, so everything shrinks toward one vanishing point.</li>' +
      '</ul>' +
      '<p>Every Scene engine also records how far away each pixel is. '+L('Camera &amp; Lens','.tbtn[data-t="camera"]','click:.tbtn[data-t="camera"]')+' uses that depth to put focus and blur where a real lens would.</p>' +
      '<p>You steer each scene with its settings (time of day, season, mist, cloud cover, wind, coast, flowers and so on), and every seed gives a different, original scene. Because nothing is copied, there\u2019s nothing to attribute. Set <strong>Colour</strong> to <em>palette</em> to repaint a scene in the current palette.</p>' +
      '<p>For a painted look, repaint a scene with '+L('Paint from a Picture','.tbtn[data-t="repaint"]','click:.tbtn[data-t="repaint"]')+', or work over it with the real-paint brushes.</p>'
  },
  {
    title: 'Color Palettes',
    body: '<p>Every engine renders using the currently selected color palette. Changing the palette completely transforms the look of any generation.</p>' +
      '<ul>' +
      '<li>Open the '+L('Palette','#pal-toggle','open-section:pal-body')+' section in the right panel to see the available palettes.</li>' +
      '<li>Click any palette name to switch to it. The color swatches at the bottom of the image creation window update to show the active colors.</li>' +
      '<li>The same engine and seed with a different palette will produce the same composition but in entirely different colors.</li>' +
      '<li>You can use the '+L('Rand','#ranbtn')+' button to randomly combine an engine and palette for unexpected results.</li>' +
      '</ul>'
  },
  {
    title: 'Drawing and Painting Tools',
    body: '<p>The toolbar on the left side of the image creation window gives you traditional drawing tools to paint directly onto the image creation window or on top of your generated art:</p>' +
      '<ul>' +
      '<li>'+L('Brush','.tbtn[data-t="brush"]','open-section:dt-body')+' (B) \u2014 A soft, pressure-sensitive painting tool.</li>' +
      '<li>'+L('Pencil','.tbtn[data-t="pencil"]','open-section:dt-body')+' (P) \u2014 A hard-edged drawing tool for precise lines.</li>' +
      '<li>'+L('Line','.tbtn[data-t="line"]','open-section:dt-body')+' (L) \u2014 Draw straight lines between two points.</li>' +
      '<li>'+L('Rectangle','.tbtn[data-t="rect"]','open-section:dt-body')+' (R), '+L('Ellipse','.tbtn[data-t="ellipse"]','open-section:dt-body')+' (E), '+L('Triangle','.tbtn[data-t="triangle"]','open-section:dt-body')+' (T) \u2014 Draw geometric shapes. Choose stroke only, fill only, or both.</li>' +
      '<li>'+L('Polygon','.tbtn[data-t="polygon"]','open-section:dt-body')+' (G) \u2014 Click to place corners, then close the shape.</li>' +
      '<li>'+L('Free Shape','.tbtn[data-t="shape"]','open-section:dt-body')+' (S) \u2014 Draw freely and the shape closes automatically when you release.</li>' +
      '<li>'+L('Fill','.tbtn[data-t="fill"]','open-section:dt-body')+' (F) \u2014 Flood-fill an area with the current color.</li>' +
      '<li>'+L('Color Replace','.tbtn[data-t="creplace"]','open-section:dt-body')+' (C) \u2014 Replace one color with another by painting over it.</li>' +
      '<li>'+L('Crop','.tbtn[data-t="crop"]','open-section:dt-body')+' \u2014 Trim the image creation window to a selected area.</li>' +
      '</ul>' +
      '<p>Use the controls in the '+L('Drawing Tools','#dt-toggle','open-section:dt-body')+' section to adjust <strong>size</strong>, <strong>opacity</strong>, <strong>hardness</strong>, and <strong>color</strong>.</p>' +
      '<p>For paint that behaves like real paint, use the real-paint brushes further down the toolbar: '+L('Oil Brush','.tbtn[data-t="oil"]','click:.tbtn[data-t="oil"]')+', '+L('Watercolour','.tbtn[data-t="watercolor"]','click:.tbtn[data-t="watercolor"]')+', '+L('Charcoal','.tbtn[data-t="charcoal"]','click:.tbtn[data-t="charcoal"]')+', '+L('Pastel','.tbtn[data-t="pastel"]','click:.tbtn[data-t="pastel"]')+' and the '+L('Blender','.tbtn[data-t="blender"]','click:.tbtn[data-t="blender"]')+'. See <strong>Real-Paint Brushes</strong> below.</p>' +
      '<p><strong>Mark Color Picker</strong> \u2014 Whenever a mark-making tool is active, a small floating panel anchors next to the vertical toolbar with two swatches:</p>' +
      '<ul>' +
      '<li><strong>LAST</strong> \u2014 Recolors the most recently placed mark in place. Pick a new color and the pixels of your last stroke change to it while preserving softness and opacity. Repeated picks keep targeting that same original mark until you place a new one.</li>' +
      '<li><strong>NEXT</strong> \u2014 Sets the color the next mark will be drawn with. This stays in sync with the main color picker.</li>' +
      '</ul>' +
      '<p>The picker disappears for tools that don\u2019t make marks (like Crop), and reappears as soon as you switch back to a mark-making tool.</p>'
  },
  {
    title: 'Brushes (26 Types)',
    body: '<p>NeoLeo includes 26 unique brush types organized in three families. Click the '+L('brush icon','.tbtn[data-t="brush"]','click:.tbtn[data-t="brush"]')+' in the '+L('Drawing Tools','#dt-toggle','open-section:dt-body')+' section to open the Brush Picker.</p>' +
      '<p><strong>Western Brushes</strong> \u2014 Soft Round, Hard Round, Airbrush, Pencil, Chalk, Dry Brush, Soft Flat, Hard Flat, Spatter, and Ink Pen. These cover the full range of traditional Western painting tools.</p>' +
      '<p><strong>Chinese Calligraphy Brushes</strong> \u2014 Seven brushes inspired by centuries of Chinese brush painting tradition, including M\u00E1o B\u01D0 (standard brush), Xi\u011B Y\u00EC (freehand), G\u014Dng B\u01D0 (fine detail), Zh\u00FA B\u01D0 (bamboo pen), P\u014D M\u00F2 (splash ink), K\u016B B\u01D0 (dry brush), and Sh\u00F2u J\u012Bn (Emperor Huizong\u2019s slender gold style).</p>' +
      '<p><strong>Winsor and Newton Sable</strong> \u2014 Six brushes modeled after the legendary W&N Series 7 sable brushes, including miniature, round, flat wash, rigger, and Cotman varieties.</p>'
  },
  {
    title: 'Real-Paint Brushes',
    body: '<p>Five tools that behave like real media rather than stamping a shape. They paint on the active layer, use the Size, Opacity and colour in the '+L('Drawing Tools','#dt-toggle','open-section:dt-body')+' section, respond to pen pressure, and each stroke can be undone. Their own sliders appear at the top of the Drawing Tools section when one is selected.</p>' +
      '<ul>' +
      '<li>'+L('Oil Brush','.tbtn[data-t="oil"]','click:.tbtn[data-t="oil"]')+' \u2014 a flat bristle brush. Every bristle carries its own paint: it picks up wet paint from the layer as it drags through it, so colours mix on the canvas; it runs dry over a long stroke; and it leaves ridged bristle tracks that catch the light like thick paint. Lift and paint again to reload. <em>Paint load</em> sets how much paint the brush holds and how high the ridges stand; <em>Colour mix</em> sets how much colour it picks up.</li>' +
      '<li>'+L('Watercolour','.tbtn[data-t="watercolor"]','click:.tbtn[data-t="watercolor"]')+' \u2014 a live wet wash that you watch settle. Water spreads through the wet area but keeps a hard edge on dry paper; pigment travels with it and collects in a darker line where the edge dries last; it settles into the paper\u2019s grain (granulation). Paint into a wash before it dries and the colours bleed together; paint over a dry wash and it glazes, darkening what is underneath as transparent paint does. <em>Water</em>, <em>Pigment</em> and <em>Paper texture</em> shape it.</li>' +
      '<li>'+L('Charcoal','.tbtn[data-t="charcoal"]','click:.tbtn[data-t="charcoal"]')+' \u2014 dark and powdery. Light pressure catches only the peaks of the paper\u2019s tooth; press harder to fill the valleys. The stick\u2019s edge is ragged and a little dust falls off.</li>' +
      '<li>'+L('Pastel','.tbtn[data-t="pastel"]','click:.tbtn[data-t="pastel"]')+' \u2014 soft, opaque colour laid with the side of the stick, skipping across the grain, each stroke a slightly different shade.</li>' +
      '<li>'+L('Blender','.tbtn[data-t="blender"]','click:.tbtn[data-t="blender"]')+' \u2014 a finger or paper stump. It picks up the colour under it and carries it along the stroke, softening edges in any medium. <em>Pick-up</em> sets how quickly it takes on new colour.</li>' +
      '</ul>' +
      '<p>The paper texture is the same sheet for every stroke, so charcoal, pastel and watercolour grain line up as they would on real paper.</p>'
  },
  {
    title: 'Autonomous Mode',
    body: '<p>'+L('Autonomous Mode','#auto-btn','click:#auto-btn')+' makes a finished work of art from a goal written in plain language, such as “the hush of a forest the morning after snow”, with optional instructions (“warm colours only”, “use the Nature Physics engines”). Once you press Start it needs nothing more from you.</p>' +
      '<p>NeoLeo’s AI artist (Claude) chooses an engine, palette, background, lighting, atmosphere and Nature Lab finishes, and, for a photographed look, a '+L('Camera &amp; Lens','.tbtn[data-t="camera"]','click:.tbtn[data-t="camera"]')+' lens: fisheye, circular fisheye, ultra-wide, landscape, portrait, telephoto, phone, film or night. NeoLeo renders them. Claude then looks at the render, scores it out of 10, explains what works and what doesn’t, and revises the recipe. This repeats for the number of refinement rounds you choose (1 to 5), or until Claude is satisfied. A panel shows each step, every round’s thumbnail and score, and a Stop button.</p>' +
      '<p>The best round becomes your Work. It opens in a window with its title and artist statement, and buttons to <b>save</b> it (PNG, JPEG, My Gallery, or its recipe) and <b>share</b> it (your device’s share sheet, a link, the image itself, X, Facebook or email). A share link carries the whole recipe, so opening it rebuilds exactly the same image in NeoLeo. The Work’s settings stay loaded, so you can keep editing it by hand.</p>' +
      '<p>Runs use NeoLeo’s shared key, up to a daily number of free runs. When those are used up, or the shared key is switched off, add your own Anthropic API key under “Use my own Anthropic API key”. It is sent to NeoLeo’s server only to make your requests, is never stored there, and is remembered on your device only if you tick the box.</p>'
  },
  {
    title: 'Advanced Image Tools',
    body: '<p>These tools let you refine and transform your artwork in powerful ways:</p>' +
      '<ul>' +
      '<li>'+L('Humanize','.tbtn[data-t="humanize"]','click:.tbtn[data-t="humanize"]')+' \u2014 Adds organic imperfections to make algorithmic art feel more hand-made. Controls for wobble, pressure variation, edge roughening, ink pooling, and color drift.</li>' +
      '<li>'+L('Naturalize','#nat-toggle','click:#nat-toggle')+' \u2014 Applies film grain, color jitter, and multi-pass blending to give your art a natural, photographic quality.</li>' +
      '<li>'+L('Nature Lab','#nltool','click:#nltool')+' \u2014 Makes images look less mathematical and more like natural media. <b>Finish</b>: a reorderable stack of wet watercolour, ink bleeding into paper, painterly brush strokes, surface relief lighting and lens optics, each with on/off, solo, mix and blend modes (including paint-like pigment mixing), plus hold-to-compare and a split view. <b>Hand</b>: redraws engine lines with the speed, pressure and tremor of a moving hand. <b>Statistics</b>: 1/f noise, clustered or blue-noise placement and natural size spreads. <b>Colour</b>: palettes computed from physics (heat glow, sky, water, leaf and skin pigments).</li>' +
      '<li>'+L('Reference Images','#refimgtool','click:#refimgtool')+' \u2014 Search public-domain and CC0 collections (museums, NASA, Earth imagery) and bring an image in as a reference. Each import records its credit line.</li>' +
      '<li>'+L('Curves','.tbtn[data-t="curves"]','click:.tbtn[data-t="curves"]')+' \u2014 Fine-tune the brightness and contrast of your image using a curves editor, just like in professional photo software.</li>' +
      '<li>'+L('Shuffle','.tbtn[data-t="shuffle"]','click:.tbtn[data-t="shuffle"]')+' \u2014 Cuts the image into pieces and puts them back at random. Choose a <strong>Grid</strong>, <strong>Strips</strong>, broken-glass <strong>Shards</strong> or <strong>Jigsaw</strong> pieces, then set how many pieces move, how far they travel, how loosely they sit, how many turn or flip, and the gap between them. The same seed always gives the same result, and Apply can be undone. Lighting, atmosphere and colour grading stay on top and can still be changed.</li>' +
      '<li>'+L('Paint from a Picture','.tbtn[data-t="repaint"]','click:.tbtn[data-t="repaint"]')+' \u2014 Repaints what is on the canvas as an oil painting, watercolour, pencil drawing, charcoal drawing or pastel, with strokes that follow the forms of the picture.</li>' +
      '<li>'+L('Camera &amp; Lens','.tbtn[data-t="camera"]','click:.tbtn[data-t="camera"]')+' \u2014 Makes the canvas look photographed: depth of field, a lens\u2019s distortion, fringing, vignetting and glare, then exposure, white balance and a digital sensor or film.</li>' +
      '<li>'+L('Image Density','.tbtn[data-t="density"]','click:.tbtn[data-t="density"]')+' \u2014 Layers many images into one dense image: up to 100 engine renders (this engine or all of them, in this palette or a mix), or the Examples gallery pieces. <strong>Readability</strong> lets each layer keep its strongest marks so shapes stay readable as layers pile up; <strong>Opacity</strong>, <strong>Fade back</strong>, <strong>Punch</strong> and eight blend modes shape the mix, and <strong>Drift</strong>, <strong>Scale</strong> and <strong>Rotate</strong> move each layer. Layers build up on the canvas as they are made, and Apply can be undone.</li>' +
      '<li>'+L('Gradient','.tbtn[data-t="gradient"]','click:.tbtn[data-t="gradient"]')+' \u2014 Apply smooth color gradients across the image creation window with a full gradient editor and preset library.</li>' +
      '<li>'+L('Texture','.tbtn[data-t="texturemap"]','click:.tbtn[data-t="texturemap"]')+' \u2014 Overlay procedural texture patterns onto your artwork. The Texture Map picker panel provides 10 texture types with controls for <strong>Color</strong>, <strong>Scale</strong>, <strong>Opacity</strong>, <strong>Density</strong>, <strong>Size</strong> (25\u2013400% zoom), and <strong>Rotation</strong> (0\u2013360\u00b0). By default, clicking a texture replaces the canvas (discrete mode). Toggle <strong>Additive</strong> mode to layer multiple textures on top of each other for complex composite surfaces.</li>' +
      '<li>'+L('Eraser','.tbtn[data-t="eraser"]','open-section:dt-body')+' \u2014 Remove parts of your drawing.</li>' +
      '<li>'+L('Eyedropper','.tbtn[data-t="eyedropper"]','open-section:dt-body')+' \u2014 Pick a color from the image creation window to use for drawing.</li>' +
      '<li>'+L('Clone','.tbtn[data-t="clone"]','open-section:dt-body')+' and '+L('Heal','.tbtn[data-t="heal"]','open-section:dt-body')+' \u2014 Copy areas of the image or blend them seamlessly.</li>' +
      '<li>'+L('Dodge','.tbtn[data-t="dodge"]','open-section:dt-body')+' and '+L('Burn','.tbtn[data-t="burn"]','open-section:dt-body')+' \u2014 Lighten or darken specific areas.</li>' +
      '<li>'+L('Blur','.tbtn[data-t="blur"]','open-section:dt-body')+', '+L('Sharpen','.tbtn[data-t="sharpen"]','open-section:dt-body')+', and '+L('Smudge','.tbtn[data-t="smudge"]','open-section:dt-body')+' \u2014 Soften, crisp, or blend parts of your artwork.</li>' +
      '</ul>'
  },
  {
    title: 'Shuffle',
    body: '<p>'+L('Shuffle','.tbtn[data-t="shuffle"]','click:.tbtn[data-t="shuffle"]')+' (A) cuts the picture into pieces and puts them back at random.</p>' +
      '<ul>' +
      '<li><strong>Cut</strong> \u2014 <em>Grid</em> (squares), <em>Strips</em> (vertical or horizontal), <em>Shards</em> (broken glass: straight random cracks, bigger pieces breaking more often) or <em>Jigsaw</em> (puzzle pieces with tabs). <em>Pieces</em> sets roughly how many.</li>' +
      '<li><strong>Moved</strong> \u2014 the share of pieces that leave their place. <strong>Distance</strong> \u2014 how far a piece may travel: 100% means anywhere; low values only trade places with neighbours, so the picture stays recognisable.</li>' +
      '<li><strong>Scatter</strong> loosens pieces off their spot; <strong>Turn</strong> gives a share of pieces quarter turns or turns at any angle; <strong>Flip</strong> mirrors some.</li>' +
      '<li><strong>Gap</strong> leaves space between pieces in the background colour, black, white or clear. Where swapped shards or jigsaw pieces no longer fit, the gap colour shows through.</li>' +
      '<li><strong>Seed</strong> \u2014 the same seed always gives the same shuffle; <em>Shuffle again</em> tries a new one.</li>' +
      '</ul>' +
      '<p>Moving any control previews the result on the canvas without changing anything. Hold <em>original</em> to compare, <em>Revert</em> to drop the preview, and <em>Apply</em> to keep it (one undo step). What is cut up is the artwork itself: the render, your drawing layers and any uploaded image. Lighting, atmosphere and colour grading stay on top and can still be changed.</p>'
  },
  {
    title: 'Image Density',
    body: '<p>'+L('Image Density','.tbtn[data-t="density"]','click:.tbtn[data-t="density"]')+' (D) layers many images, up to 100, into one dense image that still reads layer by layer.</p>' +
      '<ul>' +
      '<li><strong>Images</strong> \u2014 any mix of <em>Engine renders</em> (this engine with new seeds, or all engines, in this palette or a mix of palettes, rendered off screen so the canvas is not disturbed), and the <em>Examples</em> gallery pieces. <em>Keep the current image underneath</em> makes the canvas the base layer.</li>' +
      '<li><strong>Readability</strong> \u2014 what keeps a dense stack from turning to grey. Each layer has a detail map, and at every spot the layer with the most detail there, the base image included, keeps full strength while the others step back. At high Readability you can still make out individual layers in a very dense image.</li>' +
      '<li><strong>Opacity</strong> sets how strongly each layer is laid on; <strong>Fade back</strong> makes earlier layers fainter so the stack reads front to back; <strong>Punch</strong> restores the contrast a dense stack loses.</li>' +
      '<li><strong>Blend</strong> \u2014 <em>Even mix</em> averages the layers (the best start for many full-colour images); Normal, Lighten, Darken, Screen, Multiply, Overlay and Difference work as in other paint programs. Lighten suits line work on dark backgrounds.</li>' +
      '<li><strong>Arrangement</strong> \u2014 <em>Drift</em>, <em>Scale</em> and <em>Rotate</em> move each layer differently. <strong>Seed</strong> \u2014 the same seed always gives the same mix.</li>' +
      '</ul>' +
      '<p>Layers build up on the canvas as they are made (an engine render takes from a moment to two seconds); <em>Stop</em> keeps the ones made so far. Once made, changing any blending control takes well under a second. Apply saves one undo step.</p>'
  },
  {
    title: 'Paint from a Picture',
    body: '<p>'+L('Paint from a Picture','.tbtn[data-t="repaint"]','click:.tbtn[data-t="repaint"]')+' repaints whatever is on the canvas in a real medium. It adds no way to bring in outside images: it works from what is already on the canvas, such as a landscape from the Scene engines, which it can turn into an oil painting, watercolour or charcoal drawing.</p>' +
      '<p>It first finds two things in the picture: its tones, and the direction of its edges and forms (the edge flow). Strokes then follow that flow, as a painter\u2019s strokes follow the form:</p>' +
      '<ul>' +
      '<li><strong>Oil</strong> \u2014 layered brush strokes from broad to fine; finer strokes go only where the picture has detail. Each stroke follows the forms until the colour under it changes, and is a bundle of bristle lines with a light ridge, on a canvas ground.</li>' +
      '<li><strong>Watercolour</strong> \u2014 washes glazed from light to dark, with hand-wobbled edges that dry darker, granulation in the paper grain, white paper left for the highlights, and a few dark accents along the strongest edges.</li>' +
      '<li><strong>Pencil</strong> \u2014 graphite hatching that builds tone in up to four directions, and contour lines along the picture\u2019s edges.</li>' +
      '<li><strong>Charcoal</strong> \u2014 powdery tone caught on the paper\u2019s tooth, bold strokes on the strongest edges, and highlights lifted in white chalk on toned paper.</li>' +
      '<li><strong>Pastel</strong> \u2014 short strokes of clear colour along the forms, broken by the grain of a toned paper.</li>' +
      '</ul>' +
      '<p><strong>Detail</strong>, <strong>Stroke size</strong>, <strong>Looseness</strong> (freer strokes and colour) and <strong>Texture</strong> (canvas weave or paper grain) shape the result; <strong>Ground</strong> picks the colour of the canvas or paper. Press <em>Paint</em> to make a preview (a second or so), hold <em>original</em> to compare, and <em>Apply</em> to keep it (one undo step).</p>'
  },
  {
    title: 'Camera & Lens',
    body: '<p>'+L('Camera &amp; Lens','.tbtn[data-t="camera"]','click:.tbtn[data-t="camera"]')+' makes whatever is on the canvas look photographed. Rather than a single filter, it runs the picture through what a real camera does to light, using established optics and imaging methods, working in linear light as a sensor does:</p>' +
      '<ul>' +
      '<li><strong>Light sources</strong> \u2014 a screen image stops at white, but lamps and the sun are many times brighter. Near-white areas are lifted back above white first, so glare, bokeh and starbursts come from them as they would in life.</li>' +
      '<li><strong>Depth of field</strong> \u2014 the size of each point\u2019s blur circle comes from the thin-lens equation, from the focal length, the aperture (f-number), the focus distance and how far away the point is. Scene engines record real depth for every pixel; for other pictures, NeoLeo guesses depth (top far, bottom near) or simply blurs away from the focus point. <em>Autofocus</em> focuses on the nearest thing at the focus point.</li>' +
      '<li><strong>Bokeh</strong> \u2014 bright points out of focus take the shape of the aperture: round, or six- or seven-sided like a lens\u2019s blades.</li>' +
      '<li><strong>Projection</strong> \u2014 an ordinary lens is <em>rectilinear</em>: straight lines stay straight, and at very short focal lengths things toward the edges stretch, as they do through an ultra-wide lens. A <em>fisheye</em> instead maps angle to distance from the centre (equidistant, r = f\u00B7\u03B8), so straight lines bow and the middle of the picture swells. <em>Fisheye</em> fills the frame, the picture\u2019s corners landing on the frame\u2019s; <em>Circular fisheye</em> shows the whole view inside an image circle on black. Both re-project the picture as if it were a wide straight-line view, so nothing is invented beyond its edges.</li>' +
      '<li><strong>The lens</strong> \u2014 radial distortion (barrel for wide lenses, pincushion for long ones, the Brown\u2013Conrady model), lateral chromatic aberration (colours magnified slightly differently toward the corners), natural vignetting from the cosine-fourth law of the lens\u2019s field angle, softer corners, veiling glare around bright areas, and diffraction starbursts on bright points, stronger at small apertures.</li>' +
      '<li><strong>Exposure and colour</strong> \u2014 exposure in stops, white balance from colour temperature (the colour of a glowing black body), and a filmic tone curve that rolls highlights off softly instead of clipping them.</li>' +
      '<li><strong>Sensor or film</strong> \u2014 a digital sensor adds noise as real ones do (shot noise that grows with the light, read noise, both rising with ISO), records colour through a Bayer mosaic and rebuilds it by demosaicing, then reduces colour noise and sharpens. Film instead gives a stock\u2019s tone and colour response (colour negative, slide or black and white through a yellow filter), clumped grain strongest in the mid-tones, and halation, the red glow around bright lights.</li>' +
      '<li><strong>Surface detail</strong> \u2014 fine texture on flat areas, since nothing real is perfectly smooth.</li>' +
      '</ul>' +
      '<p>Start from a <strong>Camera</strong> preset (Phone camera, 35mm f/1.4, Portrait 85mm, Landscape 24mm, Telephoto 200mm, Vintage lens, Colour film, B&amp;W film, Ultra-wide 14mm, Fisheye 8mm, Circular fisheye, Night street) and adjust from there. Press <em>Take photo</em> to develop it (a second or two), hold <em>original</em> to compare, and <em>Apply</em> to keep it (one undo step). Focal lengths are given as their 35mm equivalents, so the phone preset keeps nearly everything sharp, as phones do.</p>' +
      '<p>It works best on the Scene engines, whose recorded depth lets focus fall exactly where a lens would put it, and combines well with '+L('Paint from a Picture','.tbtn[data-t="repaint"]','click:.tbtn[data-t="repaint"]')+' run first for a photographed painting.</p>'
  },
  {
    title: 'Experimental Art Tools',
    body: '<p>These are cutting-edge creative tools found only in NeoLeo. Open the '+L('Experimental Tools','#exp-toggle','open-section:exp-body')+' section at the bottom of the right panel:</p>' +
      '<ul>' +
      '<li>'+L('Intent Sculpting','#intent-sculpt-toggle','open-exp:intent-sculpt-body')+' \u2014 Shape your art using invisible force fields. Adjust tension, decay, and flow to guide how forms are arranged on the image creation window.</li>' +
      '<li>'+L('Topology Engine','#topo-toggle','open-exp:topo-body')+' \u2014 Generate three-dimensional mathematical surfaces like toruses, spheres, and Klein bottles, rendered as art. Rotate and reshape them in real time.</li>' +
      '<li>'+L('Morphogenesis','#morph-toggle','open-exp:morph-body')+' \u2014 Simulate how patterns form in nature \u2014 like spots on a leopard or stripes on a zebra \u2014 using biological growth models.</li>' +
      '<li>'+L('Probability Painting','#pp-toggle','open-exp:pp-body')+' \u2014 Paint with mathematical probability distributions. Each stroke is a field of chance, creating unique textures impossible to achieve by hand.</li>' +
      '<li><strong>Memory Drawing</strong> \u2014 Inscribe text and ideas that become part of the visual texture of your artwork.</li>' +
      '<li><strong>Temporal Canvases</strong> \u2014 Create art that evolves over time, blending and shifting through different states.</li>' +
      '<li>'+L('Organic Forms','#orgf-toggle','open-exp:orgf-body')+' \u2014 Generate smooth, sculptural shapes from pure mathematics, rendered at full resolution with antialiasing. Five systems are included: <strong>Metaballs</strong> \u2014 merging blobs like oil droplets or liquid mercury via implicit surface evaluation; <strong>Superformula</strong> \u2014 Gielis parametric curves that produce starfish, flowers, pollen grains, and sea urchin shapes; <strong>Noise Blobs</strong> \u2014 fractal-noise-displaced circles drawn with smooth b\u00e9zier curves for amoeba and ink-drop silhouettes; <strong>Lava Lamp</strong> \u2014 SDF smooth-union fluids that merge and divide like cell mitosis; and <strong>Radiolaria</strong> \u2014 radially symmetric microscopic organisms inspired by Ernst Haeckel\u2019s illustrations, with concentric shells, lattice structures, and decorative spines. Use the five sliders to sculpt each form, or click Rand for instant surprises.</li>' +
      '<li>'+L('Textures','#tex-toggle','open-exp:tex-body')+' \u2014 Procedural texture synthesis that generates surfaces from pure mathematics. Sixteen texture types across four families: <strong>Stone &amp; Mineral</strong> (Marble, Granite, Sandstone, Obsidian), <strong>Organic &amp; Natural</strong> (Wood Grain, Bark, Leather, Scales), <strong>Fabric &amp; Weave</strong> (Linen, Silk, Tweed, Chain Mail), and <strong>Industrial</strong> (Brushed Metal, Carbon Fiber, Circuit Board, Corrugated). Five sliders per texture control unique parameters. Textures generate both a color surface and a bump map for 3D integration \u2014 when a texture is active and you render a 3D shape, the texture is automatically mapped onto the surface with bump-perturbed normals for realistic surface relief.</li>' +
      '<li>'+L('3D','#td-toggle','open-exp:td-body')+' \u2014 Software 3D renderer that draws three-dimensional objects entirely on the 2D canvas. Twelve shapes are available: Sphere, Cube, Cylinder, Cone, Torus, Icosahedron, Octahedron, Capsule, Torus Knot, Superellipsoid, Spring, and M\u00f6bius Strip. Uses perspective projection, back-to-front painter\u2019s algorithm sorting, and Blinn-Phong shading with palette-driven materials. Nine sliders control resolution, zoom, rotation on three axes, light angle, specular intensity, wireframe overlay, and ambient light. Object Mode lets you capture a render and then move, resize, and rotate it interactively on the canvas before compositing to the active layer. The Animate button spins the shape continuously.</li>' +
      '<li>'+L('Chromatic Physics','#chrp-toggle','open-exp:chrp-body')+' \u2014 Explore color as a physical phenomenon. Five systems model real optical and material processes: <strong>Thin-Film Interference</strong> \u2014 iridescent colors from soap bubbles and oil slicks via wave physics; <strong>Light Scattering</strong> \u2014 Rayleigh and Mie scattering that produces natural sky-to-sunset gradients; <strong>Subtractive Pigment</strong> \u2014 Kubelka-Munk pigment model where colors mix like real paint on paper; <strong>Chromatic Fields</strong> \u2014 colors as charged particles that attract and repel based on hue relationships; and <strong>Spectral Dispersion</strong> \u2014 white light decomposed through prisms using Snell\u2019s law and the Cauchy equation. Colors emerge from physics, not palettes.</li>' +
      '<li>'+L('Modality Cycler','#intent-cycle-btn','open-exp:intent-sculpt-body')+' \u2014 Found within Intent Sculpting, the Cycle button steps through eight named force-field modalities (such as Tension Web, Fragile Emergence, and Pure Symmetry), each emphasizing a different aesthetic principle to discover unexpected combinations.</li>' +
      '</ul>' +
      '<p>Use the <strong>Connect</strong> button to blend experimental tool output on top of your engine generation.</p>'
  },
  {
    title: 'The Cycle Buttons \u2014 Guided Discovery',
    body: '<p>Scattered throughout NeoLeo you will find bright red <strong>Cycle</strong> buttons. These are your discovery tools \u2014 each click takes you on a guided tour through an entire family of algorithms, with every setting turned up to full expression so you can see each style at its most dramatic. Think of them as a slideshow of possibilities.</p>' +
      '<p><strong>How they work:</strong> Every Cycle button follows the same simple pattern \u2014 click it and it advances to the next option in the series, generates the result immediately, and shows you where you are (for example, "3/48 \u2014 Voronoi Diagram"). Keep clicking to explore them all, or stop when something catches your eye and start customizing from there.</p>' +
      '<p>Here is every Cycle button in NeoLeo:</p>' +
      '<ul>' +
      '<li>'+L('Engine Cycle','#eng-cycle-btn','open-section:eng-body')+' \u2014 The big one. Steps through all <strong>48 creation engines</strong> one by one, with every parameter set to maximum. This is the fastest way to discover the full range of visual styles NeoLeo can produce \u2014 from flowing particle fields to fractal mathematics to organic growth simulations. Each click is a completely different world.</li>' +
      '<li>'+L('Intent Sculpting Modality Cycle','#intent-cycle-btn','open-exp:intent-sculpt-body')+' \u2014 Tours <strong>8 named force-field modalities</strong>: Tension Web (dense crossed filaments), Fragile Emergence (trembling branches), Pure Symmetry (mirrored organic forms), Dissolution Field (ghostly fading marks), Desire Lines (tight loops and spirals), Resistance Storm (turbulent scattered marks), Full Force (maximal complexity), and Calm Tension (long ordered strands). Each one gives your art a completely different emotional character.</li>' +
      '<li>'+L('Temporal Canvases Cycle','#tc-rand-hdr-btn','open-exp:tc-body')+' \u2014 Steps through <strong>5 time-based modes</strong>: Emergence (calm building into structure), Dissolution (order melting into chaos), Oscillation (wave-like memory), Remembrance (art that recalls itself), and Entropy (everything slowly forgetting). These create art that feels like it is alive and changing.</li>' +
      '<li>'+L('Probability Painting Cycle','#pp-cycle-btn','open-exp:pp-body')+' \u2014 Moves through different <strong>probability expressions</strong> \u2014 each one changes how chance and mathematics shape your brush strokes, producing textures that are impossible to create by hand.</li>' +
      '<li>'+L('Memory Drawing Cycle','#mbd-cycle-btn','open-exp:mbd-body')+' \u2014 Cycles through different <strong>neural architectures</strong> that transform your inscribed text and ideas into visual textures, each one interpreting your words in a different visual language.</li>' +
      '<li>'+L('Morphogenesis Cycle','#morph-cycle-btn','open-exp:morph-body')+' \u2014 Tours <strong>5 biological growth systems</strong>: Reaction-Diffusion (Turing patterns like animal markings), Phylogenetic (evolutionary branching), Branching (tree-like growth), Chladni (vibration patterns on a surface), and Voronoi (cell-like territory maps). Nature\u2019s own design principles, one click at a time.</li>' +
      '<li>'+L('Topology Engine Cycle','#topo-cycle-btn','open-exp:topo-body')+' \u2014 Steps through <strong>mathematical surfaces</strong> \u2014 toruses, Klein bottles, spheres, and other shapes from the field of topology, each one rendered as a unique piece of three-dimensional art.</li>' +
      '<li>'+L('Organic Forms Cycle','#orgf-cycle-btn','open-exp:orgf-body')+' \u2014 Tours <strong>5 sculptural form systems</strong>: Metaballs (merging blobs), Superformula (Gielis parametric shapes), Noise Blobs (amoeba silhouettes), Lava Lamp (smooth-union fluids), and Radiolaria (Haeckel-inspired microscopic forms).</li>' +
      '<li>'+L('Textures Cycle','#tex-cycle-btn','open-exp:tex-body')+' \u2014 Tours all <strong>16 procedural textures</strong> across four families: Stone &amp; Mineral, Organic &amp; Natural, Fabric &amp; Weave, and Industrial. Each texture is generated entirely from noise functions, Voronoi cells, and mathematical models \u2014 no photographs involved.</li>' +
      '<li>'+L('3D Cycle','#td-cycle-btn','open-exp:td-body')+' \u2014 Steps through all <strong>12 three-dimensional shapes</strong>: Sphere, Cube, Cylinder, Cone, Torus, Icosahedron, Octahedron, Capsule, Torus Knot, Superellipsoid, Spring, and M\u00f6bius Strip. Each is rendered with Blinn-Phong shading and palette-driven materials.</li>' +
      '<li>'+L('Chromatic Physics Cycle','#chrp-cycle-btn','open-exp:chrp-body')+' \u2014 Tours <strong>5 color physics systems</strong>: Thin-Film Interference (iridescent rainbow patterns), Light Scattering (atmospheric sky gradients), Subtractive Pigment (watercolor-like paint mixing), Chromatic Fields (color force field interactions), and Spectral Dispersion (prismatic light refraction). Each system produces colors from real-world optical physics.</li>' +
      '</ul>' +
      '<p>The Cycle buttons are designed for playful exploration. You do not need to understand the mathematics behind any of these \u2014 just click, look, and follow your eye to what inspires you.</p>'
  },
  {
    title: 'Happy Hallucinations',
    body: '<p>'+L('Happy Hallucinations (HH)','#hh-btn','open-section:dt-body')+' is NeoLeo\u2019s signature creative feature. It automatically composes a complete artwork by randomly combining an engine, palette, and drawing tools into a single layered composition. Each press of the HH button creates a completely unique piece with a descriptive mood name.</p>' +
      '<p><strong>Experimental Tool Blending:</strong> HH and Multi-Pass now have a 40% chance per pass of layering output from one of NeoLeo\u2019s six experimental tools \u2014 Organic Forms, Morphogenesis, Topology Engine, Probability Painting, Memory Drawing, and Temporal Canvases. When an experimental tool fires, its tag appears in the mood label (e.g. <em>organic:nblob</em>, <em>morpho:rd</em>, <em>topo:shape</em>). In Multi-Pass mode, at least one pass is guaranteed to include an experimental layer, producing richly complex compositions that blend algorithmic engines with sculptural forms, biological growth patterns, and mathematical surfaces.</p>' +
      '<p>'+L('Multi-Pass Blend','#hh-multi-btn','click:#hh-multi-btn')+' takes this further \u2014 it runs up to <strong>10 passes</strong> and layers them together with adjustable opacity and decay. The result is rich, complex artwork that no single generation could produce. Use the sliders to control how the passes blend together.</p>'
  },
  {
    title: 'Lighting and Atmosphere',
    body: '<p>Add cinematic lighting and mood to your artwork using the toolbar buttons on the left:</p>' +
      '<p>'+L('Lighting','#ltool','open-panel:light-panel')+' (click the light bulb icon) \u2014 Add up to two light sources to illuminate your art. Choose from point lights, spotlights, or rim lighting. Adjust color, intensity, radius, bloom, and ambient fill to create dramatic illumination.</p>' +
      '<p>'+L('Atmosphere','#atool','open-panel:atmo-panel')+' (click the cloud icon) \u2014 Layer atmospheric effects on top of your art:</p>' +
      '<ul>' +
      '<li><strong>Vignette</strong> \u2014 Darken the edges to draw focus to the center.</li>' +
      '<li><strong>Fog and Haze</strong> \u2014 Add a soft, misty overlay.</li>' +
      '<li><strong>Film Grain</strong> \u2014 Simulate analog film texture.</li>' +
      '<li><strong>Color Grading</strong> \u2014 Shift the overall temperature, saturation, contrast, and brightness.</li>' +
      '<li><strong>Chromatic Aberration</strong> \u2014 Add subtle color fringing like a vintage lens.</li>' +
      '</ul>'
  },
  {
    title: 'Layers',
    body: '<p>'+L('Layers','#laytool','click:#laytool')+' let you stack multiple images on top of each other, just like transparent sheets of paper:</p>' +
      '<p><strong>Drawing Layers</strong> \u2014 Add multiple drawing layers so you can paint on separate surfaces. Each layer can have its own blend mode (how it mixes with layers below) and opacity (how see-through it is). Reorder, duplicate, merge, or flatten layers as needed.</p>' +
      '<p><strong>Engine Layers</strong> \u2014 Capture different engine generations as separate layers and composite them together. Each engine layer has its own blend mode and opacity slider.</p>' +
      '<p><strong>Auto-Layer</strong> \u2014 Toggle the Auto button in the Engine Layers section. When on, every new generation automatically becomes its own layer instead of replacing the previous one. This lets you rapidly build up complex compositions from multiple engines.</p>' +
      '<p><strong>Blend Modes</strong> \u2014 These control how layers combine: Normal stacks them, Multiply darkens, Screen brightens, Overlay adds contrast, and many more. Experiment to find combinations you like.</p>'
  },
  {
    title: 'Free Form Canvas',
    body: '<p>Create a custom-shaped '+L('Image Creation Window','#canvas-toggle2','open-section:canvas-body2')+' instead of the standard rectangular canvas:</p>' +
      '<ul>' +
      '<li>Open the '+L('Image Creation Window','#canvas-toggle2','open-section:canvas-body2')+' section and select the <strong>Free Form</strong> swatch from the shape options.</li>' +
      '<li>A mode selection menu appears with two drawing modes:</li>' +
      '</ul>' +
      '<p><strong>Polygon Mode</strong> \u2014 Click anywhere on the canvas to place vertices one at a time. Each click adds a corner point connected by straight lines. You need at least three points to form a shape. Double-click, press Enter, or click near the first point to close the shape. Press Backspace to remove the last point, or Escape to cancel.</p>' +
      '<p><strong>Hand Drawn Mode</strong> \u2014 Click and hold the mouse button, then drag freely to draw any shape you like. The line follows your mouse movement naturally. When you release the mouse, NeoLeo automatically smooths your drawing into a clean, antialiased curve using corner-cutting refinement, so even a rough sketch becomes an elegant shape.</p>' +
      '<p>Once your shape is complete, the Image Creation Window is clipped to your custom outline. You can then generate art, paint, and use all tools within your custom shape. The background color you have selected fills the area outside your shape.</p>' +
      '<p>Use <strong>Undo</strong> and <strong>Redo</strong> to step back and forward through freeform changes, and <strong>Reset</strong> to return to a standard square canvas.</p>'
  },
  {
    title: 'Uploading and Compositing Images',
    body: '<p>You can bring your own images into NeoLeo to combine with generated art:</p>' +
      '<ul>' +
      '<li>'+L('Upload','#utool','open-panel:upload-panel')+' \u2014 Click the upload button (top of the toolbar) or drag and drop a PNG or JPEG image onto the upload area. Your image appears on the image creation window.</li>' +
      '<li><strong>Layer Mode</strong> \u2014 Choose whether your image sits <em>under</em> the generated art, <em>over</em> it, or <em>replaces</em> it entirely.</li>' +
      '<li><strong>Opacity and Blend</strong> \u2014 Control how transparent your image is and how it blends with the generated art.</li>' +
      '<li><strong>Image Signal</strong> \u2014 Extract the structure and colors from your uploaded image and use them to guide how engines generate. The engine will follow the shapes and palette of your photo.</li>' +
      '<li><strong>Bake to Image</strong> \u2014 Permanently merge your uploaded image into the generated image.</li>' +
      '<li><strong>Image Adjustments</strong> \u2014 Fine-tune brightness, contrast, saturation, exposure, highlights, shadows, temperature, and tint of your uploaded image.</li>' +
      '</ul>'
  },
  {
    title: 'AI Creative Assistant',
    body: '<p>NeoLeo includes an optional AI assistant that can help you explore creative directions. Click the '+L('AI button','#aitool','open-panel:prompt-panel')+' in the toolbar (or press Shift+P) to open the prompt panel.</p>' +
      '<p>Describe what you want in plain language \u2014 for example, "make it warmer and more dramatic" or "switch to something organic and flowing" \u2014 and the assistant will adjust the engine, palette, lighting, and atmosphere settings to match your vision.</p>' +
      '<p>The AI only changes settings and parameters. It does not generate images, access external data, or use any pre-existing artwork. All visual output is still created entirely by NeoLeo\u2019s own engines.</p>'
  },
  {
    title: 'Saving and Exporting Your Art',
    body: '<ul>' +
      '<li>'+L('PNG Export','#xbtn')+' \u2014 Click the PNG button (top bar) to export your artwork as a high-quality PNG image file that downloads to your computer.</li>' +
      '<li>'+L('Save State','#save-btn')+' \u2014 Click Save to store your current settings (engine, palette, seed, sliders) so you can return to them later. You can save up to 8 named states.</li>' +
      '<li><strong>Generation History</strong> \u2014 NeoLeo keeps a visual history of your recent generations. Click any thumbnail in the history strip to restore that generation.</li>' +
      '<li>'+L('Undo','#undo-persist')+' and '+L('Redo','#redo-persist')+' \u2014 Use the Undo and Redo buttons (top left) or keyboard shortcuts to step backward and forward through your changes.</li>' +
      '</ul>'
  },
  {
    title: 'Keyboard Shortcuts',
    body: '<dl class="help-keys">' +
      '<dt>B</dt><dd>Brush tool</dd>' +
      '<dt>P</dt><dd>Pencil tool</dd>' +
      '<dt>F</dt><dd>Fill tool</dd>' +
      '<dt>L</dt><dd>Line tool</dd>' +
      '<dt>R</dt><dd>Rectangle</dd>' +
      '<dt>E</dt><dd>Ellipse</dd>' +
      '<dt>T</dt><dd>Triangle</dd>' +
      '<dt>G</dt><dd>Polygon</dd>' +
      '<dt>S</dt><dd>Free Shape</dd>' +
      '<dt>A</dt><dd>Shuffle</dd>' +
      '<dt>D</dt><dd>Image Density</dd>' +
      '<dt>Esc</dt><dd>Deselect tool</dd>' +
      '<dt>Shift+U</dt><dd>Upload image</dd>' +
      '<dt>Shift+P</dt><dd>AI prompt</dd>' +
      '<dt>Shift+L</dt><dd>Lighting panel</dd>' +
      '<dt>Shift+A</dt><dd>Atmosphere panel</dd>' +
      '<dt>Shift+Y</dt><dd>Layers panel</dd>' +
      '<dt>Ctrl/Cmd+Z</dt><dd>Undo</dd>' +
      '<dt>Ctrl/Cmd+Y</dt><dd>Redo</dd>' +
      '</dl>'
  },
  {
    title: 'Examples Gallery',
    body: '<p>'+L('Examples','#examples-btn','click:#examples-btn')+' is a gallery of 115 works made entirely in NeoLeo, in eleven groups: Engines, Experimental Tools, Humanize and Filters, Naturalize, the Nature Lab, Happy Hallucinations, Multi-Pass Blend, Shuffle and Image Density (ten each), Scenes (two of each Scene engine) and Camera &amp; Lens (each camera preset applied to a scene, including the ultra-wide and both fisheyes).</p>' +
      '<ul>' +
      '<li>Open any piece to see how it was made: its engine and palette, size, seeds, and a one-line recipe of the tools and settings used.</li>' +
      '<li><strong>Recreate</strong> rebuilds the piece live in the Image Creation Window from its stored settings, exactly as it was made, leaving those settings in place for you to change.</li>' +
      '<li>Image Density pieces name the exact engines, palettes and gallery pieces they draw on, so they rebuild the same as NeoLeo grows.</li>' +
      '<li>Camera &amp; Lens pieces render their scene first, which records its depth, then develop it with the stored camera settings, so focus falls in the same place every time.</li>' +
      '</ul>'
  },
  {
    title: 'Showcase Gallery',
    body: '<p>The '+L('Showcase','#showcase-btn','click:#showcase-btn')+' is a curated gallery of <strong>92 pre-configured artworks</strong> spanning every engine, tool, and style in NeoLeo. It serves as both inspiration and a learning tool \u2014 each thumbnail shows you what a particular engine or tool combination can produce.</p>' +
      '<ul>' +
      '<li><strong>11 Categories</strong> \u2014 Artworks are organized by type: Generative Engines (48), Lighting Effects, Atmosphere & Post-Process, Humanize, Naturalize, Happy Hallucinations, Multi-Pass Blend, Experimental Tools, Chromatic Physics, 3D Objects, and Textures.</li>' +
      '<li><strong>Instant Preview</strong> \u2014 When thumbnails are rendered, NeoLeo caches a medium-resolution preview of each artwork. Clicking any thumbnail draws the cached image instantly onto the Image Creation Window (no rendering delay). The engine, palette, and seed are loaded into the UI so pressing <strong>CREATE</strong> will produce a full-resolution render from scratch.</li>' +
      '<li><strong>Menu Highlighting</strong> \u2014 When you click a showcase thumbnail, the corresponding engine or tool in the main menu is automatically highlighted with a blinking yellow outline so you can see exactly which feature created that artwork.</li>' +
      '<li><strong>Replace vs. Additive Mode</strong> \u2014 Toggle between replacing the current canvas entirely or layering the showcase artwork on top of your existing work.</li>' +
      '<li><strong>My Gallery</strong> \u2014 Save your own favorite creations to a personal gallery within Showcase for quick recall.</li>' +
      '</ul>'
  },
  {
    title: 'Popup Panel Management',
    body: '<p>NeoLeo\u2019s floating panels behave like windows on your desktop:</p>' +
      '<ul>' +
      '<li><strong>Multiple panels open at once</strong> \u2014 Opening a new panel never closes any already-open panel. Every panel stays open until you explicitly close it with its \u2715 button.</li>' +
      '<li><strong>Click to front</strong> \u2014 Click anywhere on an open panel to bring it to the top of the stack, above all other panels.</li>' +
      '<li><strong>New panels on top</strong> \u2014 Whenever you open a panel, it automatically appears above any currently visible panels.</li>' +
      '<li><strong>Draggable</strong> \u2014 Grab any panel by its header bar to drag it to a new position. Your drag position is remembered if you close and reopen the panel.</li>' +
      '</ul>' +
      '<p>This applies to all floating panels: '+L('Lighting','#ltool','open-panel:light-panel')+', '+L('Atmosphere','#atool','open-panel:atmo-panel')+', '+L('Upload','#utool','open-panel:upload-panel')+', '+L('AI Prompt','#aitool','open-panel:prompt-panel')+', '+L('Layers','#laytool','click:#laytool')+', '+L('Showcase','#showcase-btn','click:#showcase-btn')+', Help, '+L('Experimental Tools','#exp-toggle','open-section:exp-body')+', and all tool panels ('+L('Humanize','.tbtn[data-t="humanize"]','click:.tbtn[data-t="humanize"]')+', '+L('Curves','.tbtn[data-t="curves"]','click:.tbtn[data-t="curves"]')+', '+L('Gradient','.tbtn[data-t="gradient"]','click:.tbtn[data-t="gradient"]')+', '+L('Texture','.tbtn[data-t="texturemap"]','click:.tbtn[data-t="texturemap"]')+', '+L('Brushes','.tbtn[data-t="brush"]','click:.tbtn[data-t="brush"]')+').</p>'
  },
  {
    title: 'Background Color & Auto Re-Render',
    body: '<p>The '+L('background color','#bg-toggle','open-section:bg-body')+' sets the base color behind your artwork. You can change it using the preset dots or the square color picker in the Background section of the right panel.</p>' +
      '<ul>' +
      '<li><strong>Auto Re-Render</strong> \u2014 When you change the background color while an engine image is displayed, NeoLeo automatically re-renders the current artwork onto the new background. This happens with a short debounce delay (180ms) so you can drag through colors smoothly without triggering excessive renders.</li>' +
      '<li><strong>Lighting & Atmosphere preserved</strong> \u2014 After the re-render, any active lighting and atmosphere effects are automatically re-applied on top of the new background.</li>' +
      '<li>The re-render uses the same seed and settings, so you see the exact same composition \u2014 just on a different background color.</li>' +
      '</ul>'
  }
];

/* ── Build the panel ── */
var panel = document.createElement('div');
panel.id = 'help-panel';

var hdr = document.createElement('div');
hdr.id = 'help-hdr';
hdr.innerHTML = '<div style="display:flex;align-items:baseline;"><span id="help-hdr-title">NeoLeo</span><span id="help-hdr-sub">Help Guide</span></div>' +
  '<div id="help-hdr-right"><button id="help-close">Close</button></div>';
panel.appendChild(hdr);

var searchBar = document.createElement('div');
searchBar.id = 'help-search-bar';
searchBar.innerHTML = '<input id="help-search-input" type="text" placeholder="Search help\u2026">' +
  '<button id="help-search-go">\u2315</button>' +
  '<span id="help-search-info"></span>';
panel.appendChild(searchBar);

var body = document.createElement('div');
body.id = 'help-body';

/* Intro */
var intro = document.createElement('div');
intro.className = 'help-intro';
intro.innerHTML = INTRO;
body.appendChild(intro);

/* Sections */
SECTIONS.forEach(function(sec){
  var div = document.createElement('div');
  div.className = 'help-sec';

  var title = document.createElement('div');
  title.className = 'help-sec-title';
  title.innerHTML = '<span class="help-sec-arrow">\u25B6</span>' + sec.title;
  title.addEventListener('click', function(){
    div.classList.toggle('open');
  });

  var bd = document.createElement('div');
  bd.className = 'help-sec-body';
  bd.innerHTML = sec.body;

  div.appendChild(title);
  div.appendChild(bd);
  body.appendChild(div);
});

panel.appendChild(body);
/* Backdrop overlay */
var helpOverlay = document.createElement('div');
helpOverlay.id = 'help-overlay';
helpOverlay.addEventListener('click', function(e){
  if(e.target === helpOverlay) panel.classList.remove('open');
});
document.body.appendChild(helpOverlay);
document.body.appendChild(panel);

/* ══════════════════════════════════════════════════════════
   LIVE LINK SYSTEM — highlight & navigate to UI elements
   ══════════════════════════════════════════════════════════ */
var _hlTimer = null;
var _hlInterval = null;
function highlightEl(el){
  if(!el) return;
  /* Clear any previous highlight */
  if(_hlTimer) clearTimeout(_hlTimer);
  if(_hlInterval) clearInterval(_hlInterval);
  /* Scroll element into view */
  el.scrollIntoView({behavior:'smooth', block:'center'});
  /* Blink highlight for 3 seconds */
  var orig = el.style.outline;
  var origShadow = el.style.boxShadow;
  var on = true;
  function setOn(){ el.style.outline = '3px solid #E8F50A'; el.style.boxShadow = '0 0 18px 4px rgba(232,245,10,0.5)'; }
  function setOff(){ el.style.outline = orig; el.style.boxShadow = origShadow; }
  setOn();
  _hlInterval = setInterval(function(){
    on = !on;
    if(on) setOn(); else setOff();
  }, 350);
  _hlTimer = setTimeout(function(){
    clearInterval(_hlInterval);
    _hlInterval = null;
    setOff();
  }, 3000);
}

function openSection(bodyId){
  var bd = document.getElementById(bodyId);
  if(!bd) return;
  if(!bd.classList.contains('open')) bd.classList.add('open');
  /* Also update chevron */
  var sections = [
    {btn:'canvas-toggle2', body:'canvas-body2'},
    {btn:'eng-toggle', body:'eng-body'},
    {btn:'pal-toggle', body:'pal-body'},
    {btn:'dt-toggle', body:'dt-body'},
    {btn:'exp-toggle', body:'exp-body'}
  ];
  sections.forEach(function(s){
    if(s.body === bodyId){
      var btnEl = document.getElementById(s.btn);
      if(btnEl){
        var chev = btnEl.querySelector('.chev');
        if(chev) chev.style.transform = 'rotate(90deg)';
      }
    }
  });
}

function openExpSub(bodyId){
  /* First open the Experimental Tools parent section */
  openSection('exp-body');
  /* Then open the sub-section */
  var bd = document.getElementById(bodyId);
  if(bd) bd.style.display = 'block';
}

/* Wire all help-link clicks */
panel.addEventListener('click', function(e){
  var link = e.target.closest('.help-link');
  if(!link) return;
  e.preventDefault();
  e.stopPropagation();

  var sel = link.dataset.sel;
  var act = link.dataset.act;

  /* Execute action first */
  if(act){
    var colonIdx = act.indexOf(':');
    var cmd = colonIdx > -1 ? act.substring(0, colonIdx) : act;
    var arg = colonIdx > -1 ? act.substring(colonIdx + 1) : '';
    if(cmd === 'open-section') openSection(arg);
    else if(cmd === 'open-panel' && typeof openPanel === 'function') openPanel(arg);
    else if(cmd === 'open-exp') openExpSub(arg);
    else if(cmd === 'click'){
      var clickTarget = document.querySelector(arg);
      if(clickTarget) clickTarget.click();
    }
  }

  /* Highlight the target element */
  if(sel){
    setTimeout(function(){
      var target = document.querySelector(sel);
      if(target) highlightEl(target);
    }, act ? 150 : 0);
  }
});

/* ══════════════════════════════════════════════════════════
   SEARCH SYSTEM — find text within help content
   ══════════════════════════════════════════════════════════ */
(function(){
  var bar = document.getElementById('help-search-bar');
  var input = document.getElementById('help-search-input');
  var goBtn = document.getElementById('help-search-go');
  var info = document.getElementById('help-search-info');
  var hits = [];
  var currentHit = -1;

  function clearHits(){
    hits.forEach(function(span){
      var parent = span.parentNode;
      if(parent){ parent.replaceChild(document.createTextNode(span.textContent), span); parent.normalize(); }
    });
    hits = [];
    currentHit = -1;
    info.textContent = '';
  }

  function doSearch(){
    clearHits();
    var query = input.value.trim();
    if(!query) return;
    /* Expand all sections so we can search all text */
    body.querySelectorAll('.help-sec').forEach(function(s){ s.classList.add('open'); });
    /* Walk text nodes in #help-body */
    var walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT, null, false);
    var matches = [];
    var node;
    var re = new RegExp('(' + query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'gi');
    while(node = walker.nextNode()){
      if(re.test(node.textContent)){
        matches.push(node);
      }
      re.lastIndex = 0;
    }
    /* Wrap matches in highlight spans */
    matches.forEach(function(textNode){
      var parts = textNode.textContent.split(re);
      if(parts.length <= 1) return;
      var frag = document.createDocumentFragment();
      parts.forEach(function(part){
        if(re.test(part)){
          var span = document.createElement('span');
          span.className = 'help-search-hit';
          span.textContent = part;
          hits.push(span);
          frag.appendChild(span);
        } else {
          frag.appendChild(document.createTextNode(part));
        }
        re.lastIndex = 0;
      });
      textNode.parentNode.replaceChild(frag, textNode);
    });
    if(hits.length > 0){
      currentHit = 0;
      hits[0].classList.add('current');
      hits[0].scrollIntoView({behavior:'smooth', block:'center'});
      info.textContent = '1 / ' + hits.length;
    } else {
      info.textContent = 'No results';
    }
  }

  function nextHit(){
    if(hits.length === 0) return;
    hits[currentHit].classList.remove('current');
    currentHit = (currentHit + 1) % hits.length;
    hits[currentHit].classList.add('current');
    hits[currentHit].scrollIntoView({behavior:'smooth', block:'center'});
    info.textContent = (currentHit + 1) + ' / ' + hits.length;
  }

  function prevHit(){
    if(hits.length === 0) return;
    hits[currentHit].classList.remove('current');
    currentHit = (currentHit - 1 + hits.length) % hits.length;
    hits[currentHit].classList.add('current');
    hits[currentHit].scrollIntoView({behavior:'smooth', block:'center'});
    info.textContent = (currentHit + 1) + ' / ' + hits.length;
  }

  /* ── Cmd/Ctrl+G : next match · Cmd/Ctrl+Shift+G : previous match ──
     Active only while the help panel is open. Captures globally so it
     works whether or not the search input has focus. */
  document.addEventListener('keydown', function(e){
    if(!panel.classList.contains('open')) return;
    if((e.metaKey || e.ctrlKey) && (e.key === 'g' || e.key === 'G')){
      e.preventDefault();
      e.stopPropagation();
      if(hits.length === 0){
        /* If no active search yet but the input has text, run it now */
        if(input.value.trim()){
          input.dataset.lastQuery = input.value.trim();
          doSearch();
        } else {
          /* Open the search bar so the user can type */
          bar.classList.add('open');
          input.focus();
        }
        return;
      }
      if(e.shiftKey) prevHit(); else nextHit();
    }
  }, true);

  goBtn.addEventListener('click', function(e){
    e.stopPropagation();
    if(hits.length > 0) nextHit();
    else doSearch();
  });

  input.addEventListener('keydown', function(e){
    if(e.key === 'Enter'){
      e.preventDefault();
      if(hits.length > 0 && input.value.trim() === input.dataset.lastQuery) nextHit();
      else { input.dataset.lastQuery = input.value.trim(); doSearch(); }
    }
    if(e.key === 'Escape'){
      clearHits();
      bar.classList.remove('open');
    }
    e.stopPropagation();
  });
  input.addEventListener('mousedown', function(e){ e.stopPropagation(); });
})();

/* ── Close button ── */
document.getElementById('help-close').addEventListener('click', function(){
  panel.classList.remove('open');
  helpOverlay.classList.remove('open');
});

/* ── Click outside to close ── */
panel.addEventListener('click', function(e){
  if(e.target === panel){
    panel.classList.remove('open');
    helpOverlay.classList.remove('open');
  }
});

/* ── Draggable header ── */
(function(){
  var drag = null;
  hdr.addEventListener('mousedown', function(e){
    if(e.target.id === 'help-close') return;
    e.preventDefault();
    hdr.style.cursor = 'grabbing';
    /* On first drag, switch from centered to absolute positioning */
    if(panel.style.transform){
      var r = panel.getBoundingClientRect();
      panel.style.left = r.left + 'px';
      panel.style.top = r.top + 'px';
      panel.style.transform = 'none';
    }
    var r2 = panel.getBoundingClientRect();
    drag = {sx: e.clientX, sy: e.clientY, ol: r2.left, ot: r2.top};
    function onMove(ev){
      if(!drag) return;
      var nl = Math.max(0, Math.min(window.innerWidth - 60, drag.ol + (ev.clientX - drag.sx)));
      var nt = Math.max(0, Math.min(window.innerHeight - 40, drag.ot + (ev.clientY - drag.sy)));
      panel.style.left = nl + 'px';
      panel.style.top = nt + 'px';
    }
    function onUp(){
      drag = null;
      hdr.style.cursor = 'grab';
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
    }
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  });
})();

/* ── Wire help button ── */
var helpBtn = document.getElementById('help-btn');
if(helpBtn){
  helpBtn.addEventListener('click', function(e){
    e.preventDefault();
    if(panel.classList.contains('open')){
      panel.classList.remove('open');
      helpOverlay.classList.remove('open');
    } else {
      /* Reset to centered position */
      panel.style.left = '50%';
      panel.style.top = '50%';
      panel.style.transform = 'translate(-50%,-50%)';
      panel.classList.add('open');
      helpOverlay.classList.add('open');
      if(window.bringToFront) window.bringToFront('help-panel');
      body.scrollTop = 0;
    }
  });
}

})();
