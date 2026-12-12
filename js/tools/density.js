/* ══════════════════════════════════════════════════════════════
   IMAGE DENSITY — layer many images into one dense image

   Images come from any mix of:
     • engine renders: the current engine with new seeds, or every
       engine, in the current palette or a mix of palettes. Each is
       rendered off screen, so the canvas is not disturbed;
     • the Examples gallery pieces.
   A third source, the visitor's own images (read in the browser, never
   sent anywhere), is built but switched off with ALLOW_MINE, to keep
   outside images, and questions of attribution and appropriation, out
   of NeoLeo for now.
   The current artwork can stay underneath as the base layer.

   Readability is what keeps a dense stack from turning to grey mush:
   each layer gets a detail map (where it differs from its own overall
   colour, and where it has local contrast), and at every spot the
   layers compete: the one with the most detail there, the base image
   included, keeps full strength and the others step back. Opacity,
   blend mode, a fade from back to front, a contrast restore (Punch)
   and per-layer drift, scale and rotation do the rest.

   Layers are cached, so changing anything but the images themselves
   only re-blends. Every random choice comes from the seed. The
   preview sits on its own canvas; Apply saves one undo step first.
   ══════════════════════════════════════════════════════════════ */
(function(){

var AP=window._artworkPreview;
var MAX_LAYERS=100;   /* layers in one image */
var WORK_MAX=900;     /* longest side layers are kept at, to bound memory */
var MASK_MAX=192;     /* detail maps are smooth, so they are kept small */
var MAX_FILES=100,MAX_FILE_BYTES=30*1024*1024;
var ALLOW_MINE=false;   /* the visitor's own images: hidden for now */

var DEFAULTS={engines:true,examples:false,mine:false,engMode:'this',palMode:'this',base:true,
  layers:24,opacity:60,read:80,fade:30,blend:'even',punch:50,drift:0,scale:0,rotate:0,seed:1};
function clone(o){return JSON.parse(JSON.stringify(o));}
var P=clone(DEFAULTS);

var BLENDS=[['even','Even mix','source-over'],['normal','Normal','source-over'],['lighten','Lighten','lighten'],
  ['darken','Darken','darken'],['screen','Screen','screen'],['multiply','Multiply','multiply'],
  ['overlay','Overlay','overlay'],['difference','Difference','difference']];
function blendOp(k){for(var i=0;i<BLENDS.length;i++)if(BLENDS[i][0]===k)return BLENDS[i][2];return 'source-over';}

function mkCanvas(w,h){var c=document.createElement('canvas');c.width=Math.max(1,w);c.height=Math.max(1,h);return c;}
function workDims(W,H){var k=Math.min(1,WORK_MAX/Math.max(W,H));return [Math.max(1,Math.round(W*k)),Math.max(1,Math.round(H*k))];}
function shuffled(arr,R){var a=arr.slice();for(var i=a.length-1;i>0;i--){var j=Math.floor(R()*(i+1)),t=a[i];a[i]=a[j];a[j]=t;}return a;}

/* ── Sources ─────────────────────────────────────────────────── */
function currentEngine(){return (window.ENGINES&&window.ENGINES[window.eng])?window.eng:'flowfield';}
function palKeyNow(){var el=document.getElementById('pal');return el?el.value:'ember';}
function paramSig(name){
  /* the current engine uses the sliders as they are now */
  if(name!==window.eng||!PD[name])return 'df';
  return PD[name].map(function(p){var el=document.getElementById(p.id);return el?el.value:'';}).join(',');
}
function exampleList(){return (window._examples&&window._examples.list)?window._examples.list():[];}
function exampleIds(){return exampleList().map(function(e){return e.id;});}
function exampleTitle(id){var e=exampleList().filter(function(x){return x.id===id;})[0];return e?e.title:id;}
var MINE=[]; /* {name,size,mod,url,img:Promise} */

/* A saved piece (the Examples gallery) can name its exact engines,
   palettes and gallery pieces in engineList, palList and exampleIds,
   so it rebuilds the same even after more are added to NeoLeo. */
function planLayers(p,W,H){
  var exAll=(p.exampleIds&&p.exampleIds.length)?p.exampleIds.slice():exampleIds();
  var engs=(p.engineList&&p.engineList.length)?p.engineList.filter(function(e){return window.ENGINES&&window.ENGINES[e];})
    :p.engMode==='this'?[currentEngine()]:Object.keys(window.ENGINES||{});
  var pals=(p.palList&&p.palList.length)?p.palList.filter(function(k){return k===null||window.PALS[k];})
    :p.palMode==='this'?[null]:Object.keys(window.PALS);
  if(!pals.length)pals=[null];
  var types=[];
  if(p.engines&&engs.length)types.push('engine');
  if(p.examples&&exAll.length)types.push('example');
  if(ALLOW_MINE&&p.mine&&MINE.length)types.push('mine');
  if(!types.length)return [];
  var Re=AP.stream(p.seed,1),Rx=AP.stream(p.seed,2),Rm=AP.stream(p.seed,3),Ra=AP.stream(p.seed,4);
  var ex=shuffled(exAll,Rx),mine=shuffled(MINE.map(function(m,i){return i;}),Rm);
  var bg=String(window._canvasBg),wd=workDims(W,H);
  var plan=[],xi=0,mi=0;
  for(var i=0;i<p.layers;i++){
    var t=types[i%types.length],L;
    if(t==='engine'){
      var e=engs[Math.floor(Re()*engs.length)],pal=pals[Math.floor(Re()*pals.length)],sd=1+Math.floor(Re()*2147483646);
      L={type:t,engine:e,pal:pal,seed:sd,
        key:['e',e,pal||palKeyNow(),bg,paramSig(e),sd,W,H,wd[0],wd[1]].join('|'),
        label:(window.ENAMES&&window.ENAMES[e])||e};
    } else if(t==='example'){
      var id=ex[xi++%ex.length];
      L={type:t,id:id,key:['x',id,wd[0],wd[1]].join('|'),label:exampleTitle(id)};
    } else {
      var m=MINE[mine[mi++%mine.length]];
      L={type:t,file:m,key:['m',m.name,m.size,m.mod,wd[0],wd[1]].join('|'),label:m.name};
    }
    /* where this layer sits: fixed per layer, scaled by the sliders */
    L.u=[Ra(),Ra(),Ra(),Ra()];
    plan.push(L);
  }
  return plan;
}

/* Engines draw to the shared engine context; point it at a canvas of
   our own for the length of one render. Engines other than the
   current one read their default settings from hidden inputs. */
function renderEngine(name,palKey,sd,W,H){
  var off=mkCanvas(W,H),o=off.getContext('2d');
  var pal;
  if(palKey&&window.PALS[palKey]){pal=clone(window.PALS[palKey]);pal.bg=window._canvasBg;}
  else pal=window.gpal();
  var cont=null,defs=window.PD&&window.PD[name];
  var live=defs&&defs.length&&name===window.eng&&document.getElementById(defs[0].id);
  if(defs&&!live){
    cont=document.createElement('div');cont.hidden=true;cont.setAttribute('aria-hidden','true');
    cont.innerHTML=defs.map(function(p){
      if(p.sel)return '<select id="'+p.id+'">'+p.sel.map(function(v){return '<option'+(v===p.df?' selected':'')+'>'+v+'</option>';}).join('')+'</select>';
      return '<input type="range" id="'+p.id+'" min="'+p.min+'" max="'+p.max+'" step="'+p.st+'" value="'+p.df+'">';
    }).join('');
    document.body.appendChild(cont);
  }
  var si=document.getElementById('si'),siText=si?si.textContent:'';
  var saved=window.ctx;
  try{window.ctx=o;seed(sd);window.ENGINES[name](W,H,pal);}
  finally{window.ctx=saved;if(cont)cont.remove();if(si)si.textContent=siText;}
  return off;
}

var EXIMG={};
function loadImg(url){
  return new Promise(function(res,rej){
    var im=new Image();
    im.onload=function(){res(im);};
    im.onerror=function(){rej(new Error('Could not load '+url));};
    im.src=url;
  });
}
function coverDraw(g,img,w,h){
  var iw=img.naturalWidth||img.width,ih=img.naturalHeight||img.height;
  var k=Math.max(w/iw,h/ih),dw=iw*k,dh=ih*k;
  g.drawImage(img,(w-dw)/2,(h-dh)/2,dw,dh);
}

async function makeLayer(L,W,H){
  var wd=workDims(W,H),img;
  if(L.type==='engine'){
    var full=renderEngine(L.engine,L.pal,L.seed,W,H);
    if(wd[0]===W&&wd[1]===H)img=full;
    else{img=mkCanvas(wd[0],wd[1]);img.getContext('2d').drawImage(full,0,0,wd[0],wd[1]);}
  } else {
    var src;
    if(L.type==='example'){
      if(!EXIMG[L.id])EXIMG[L.id]=loadImg('assets/examples/'+L.id+'.jpg');
      src=await EXIMG[L.id];
    } else src=await L.file.img;
    img=mkCanvas(wd[0],wd[1]);
    var g=img.getContext('2d');g.imageSmoothingQuality='high';coverDraw(g,src,wd[0],wd[1]);
  }
  return {img:img,mask:detailMap(img)};
}

/* ── Detail map: where a layer has something to show ──
   High where a pixel stands out from the layer's overall colour or
   from its surroundings; low across flat background. */
function detailMap(img){
  var w=img.width,h=img.height,k=Math.min(1,MASK_MAX/Math.max(w,h));
  var mw=Math.max(1,Math.round(w*k)),mh=Math.max(1,Math.round(h*k)),n=mw*mh;
  var c=mkCanvas(mw,mh),g=c.getContext('2d',{willReadFrequently:true});
  g.drawImage(img,0,0,mw,mh);
  var im=g.getImageData(0,0,mw,mh),d=im.data;
  var L=new Float32Array(n),A=new Float32Array(n),mr=0,mg=0,mb=0,ma=0,i;
  for(i=0;i<n;i++){
    var a=d[i*4+3]/255,r=d[i*4],gg=d[i*4+1],b=d[i*4+2];
    A[i]=a;L[i]=(0.299*r+0.587*gg+0.114*b)/255;
    mr+=r*a;mg+=gg*a;mb+=b*a;ma+=a;
  }
  if(ma>0){mr/=ma;mg/=ma;mb/=ma;}
  var B=boxBlur(boxBlur(L,mw,mh,2),mw,mh,2);
  var D=new Float32Array(n);
  for(i=0;i<n;i++){
    var dr=d[i*4]-mr,dg=d[i*4+1]-mg,db=d[i*4+2]-mb;
    var distinct=Math.sqrt(dr*dr+dg*dg+db*db)/441.7;
    var local=Math.abs(L[i]-B[i])*2.5;
    D[i]=A[i]*Math.max(distinct,local);
  }
  /* scale so the layer's strongest tenth counts as full detail */
  var sorted=Array.prototype.slice.call(D).sort(function(x,y){return x-y;});
  var top=sorted[Math.floor(n*0.9)]||sorted[n-1]||1;
  if(top<0.02)top=0.02;
  for(i=0;i<n;i++){
    var v=Math.min(1,D[i]/top);
    v=v<0.12?0:v>0.85?1:(v-0.12)/0.73;
    D[i]=v*v*(3-2*v);
  }
  D=boxBlur(D,mw,mh,1);
  for(i=0;i<n;i++){d[i*4]=d[i*4+1]=d[i*4+2]=0;d[i*4+3]=Math.round(D[i]*255);}
  g.putImageData(im,0,0);
  return c;
}
function boxBlur(src,w,h,r){
  var tmp=new Float32Array(src.length),out=new Float32Array(src.length),x,y,s,cnt;
  for(y=0;y<h;y++){
    for(x=0;x<w;x++){
      s=0;cnt=0;
      for(var k=-r;k<=r;k++){var xx=x+k;if(xx<0||xx>=w)continue;s+=src[y*w+xx];cnt++;}
      tmp[y*w+x]=s/cnt;
    }
  }
  for(y=0;y<h;y++){
    for(x=0;x<w;x++){
      s=0;cnt=0;
      for(var k2=-r;k2<=r;k2++){var yy=y+k2;if(yy<0||yy>=h)continue;s+=tmp[yy*w+x];cnt++;}
      out[y*w+x]=s/cnt;
    }
  }
  return out;
}

/* ── Layer cache ── */
var CACHE=new Map(),CACHE_MAX=Math.round(MAX_LAYERS*1.2),_freeTimer=0;
function cacheGet(k){var v=CACHE.get(k);if(v){CACHE.delete(k);CACHE.set(k,v);}return v;}
function cacheSet(k,v){CACHE.set(k,v);while(CACHE.size>CACHE_MAX){CACHE.delete(CACHE.keys().next().value);}}

/* ── Blending ── */
var _tmp=null,_mk=null;
function scratch(c,W,H){if(!c)c=mkCanvas(W,H);if(c.width!==W)c.width=W;if(c.height!==H)c.height=H;return c;}
function placeLayer(g,L,p,W,H,k){
  k=k||1;
  var u=L.u,dx=(u[0]-0.5)*p.drift/100*W,dy=(u[1]-0.5)*p.drift/100*H;
  var sc=Math.exp((u[2]*2-1)*0.7*p.scale/100),rot=(u[3]*2-1)*Math.PI*p.rotate/100;
  g.setTransform(k,0,0,k,k*(W/2+dx),k*(H/2+dy));
  if(rot)g.rotate(rot);
  if(sc!==1)g.scale(sc,sc);
}

/* ── Readability: layers compete for each spot ──
   Each layer's detail map is placed where the layer sits, on a small
   grid over the canvas. At every spot the layer with the most detail
   there keeps full strength and the others step back in proportion,
   more sharply as Readability rises. So a dense stack shows, place by
   place, the layers that have something to say there, instead of an
   average of all of them. */
var COMP_MAX=160,_comp={key:'',masks:[]};
function competition(plan,layers,p,W,H,baseDet){
  var key=[plan.map(function(L){return L.key;}).join(','),p.read,p.drift,p.scale,p.rotate,layers.map(function(l){return l?1:0;}).join(''),W,H,baseDet?baseDet.id:'-'].join('|');
  if(_comp.key===key)return _comp.masks;
  var k=Math.min(1,COMP_MAX/Math.max(W,H)),aw=Math.max(1,Math.round(W*k)),ah=Math.max(1,Math.round(H*k)),n=aw*ah;
  var a=mkCanvas(aw,ah),g=a.getContext('2d',{willReadFrequently:true});
  var maps=[],mx=new Float32Array(n),i,j;
  /* the base image competes too, so its strongest parts survive */
  if(baseDet){
    g.setTransform(1,0,0,1,0,0);g.clearRect(0,0,aw,ah);g.drawImage(baseDet.c,0,0,aw,ah);
    var bd=g.getImageData(0,0,aw,ah).data;
    for(j=0;j<n;j++)mx[j]=bd[j*4+3]/255;
  }
  for(i=0;i<plan.length;i++){
    if(!layers[i]){maps.push(null);continue;}
    g.setTransform(1,0,0,1,0,0);g.clearRect(0,0,aw,ah);
    placeLayer(g,plan[i],p,W,H,k);g.drawImage(layers[i].mask,-W/2,-H/2,W,H);
    var d=g.getImageData(0,0,aw,ah).data,s=new Float32Array(n);
    for(j=0;j<n;j++){s[j]=d[j*4+3]/255;if(s[j]>mx[j])mx[j]=s[j];}
    maps.push(s);
  }
  var gam=1+4*p.read/100,masks=[];
  for(i=0;i<maps.length;i++){
    if(!maps[i]){masks.push(null);continue;}
    var c=mkCanvas(aw,ah),cg=c.getContext('2d'),im=cg.createImageData(aw,ah),od=im.data,s2=maps[i];
    for(j=0;j<n;j++){
      var v=s2[j]/(mx[j]+0.04);
      od[j*4+3]=Math.round(Math.min(1,Math.pow(v,gam))*255);
    }
    cg.putImageData(im,0,0);
    masks.push(c);
  }
  _comp={key:key,masks:masks};
  return masks;
}
function composite(plan,layers,base,p,out,baseDet){
  var W=out.width,H=out.height,g=out.getContext('2d');
  _tmp=scratch(_tmp,W,H);_mk=scratch(_mk,W,H);
  var t=_tmp.getContext('2d'),m=_mk.getContext('2d');
  g.setTransform(1,0,0,1,0,0);g.globalAlpha=1;g.globalCompositeOperation='source-over';
  g.clearRect(0,0,W,H);
  if(base)g.drawImage(base,0,0,W,H);
  else{var bg=window._canvasBg;if(bg&&bg!=='transparent'){g.fillStyle=bg;g.fillRect(0,0,W,H);}}
  var r=p.read/100,op=p.opacity/100,fade=p.fade/100,n=plan.length,wsum=base?1:0,op2=blendOp(p.blend),used=0;
  var comp=r>0?competition(plan,layers,p,W,H,base?baseDet:null):null;
  for(var i=0;i<n;i++){
    var Ly=layers[i];if(!Ly)continue;
    var f=n>1?1-fade*(1-i/(n-1)):1,a;
    if(p.blend==='even'){var w=op*f;a=w/(wsum+w);wsum+=w;}
    else a=op*f;
    if(!(a>0.001))continue;
    t.setTransform(1,0,0,1,0,0);t.globalAlpha=1;t.globalCompositeOperation='source-over';t.clearRect(0,0,W,H);
    t.imageSmoothingQuality='high';
    placeLayer(t,plan[i],p,W,H);t.drawImage(Ly.img,-W/2,-H/2,W,H);
    if(r>0){
      m.setTransform(1,0,0,1,0,0);m.globalCompositeOperation='source-over';m.clearRect(0,0,W,H);
      /* flat areas keep (1-r)² of their strength: that falls away
         quickly, since many faint flat layers still pile up */
      var floor=(1-r)*(1-r);
      if(floor>0){m.globalAlpha=floor;m.fillStyle='#000';m.fillRect(0,0,W,H);}
      m.globalCompositeOperation='lighter';m.globalAlpha=1-floor;
      m.imageSmoothingQuality='high';m.drawImage(comp[i],0,0,W,H);
      t.setTransform(1,0,0,1,0,0);t.globalCompositeOperation='destination-in';t.globalAlpha=1;t.drawImage(_mk,0,0);
    }
    g.globalAlpha=Math.min(1,a);g.globalCompositeOperation=op2;g.drawImage(_tmp,0,0);
    used++;
  }
  g.globalAlpha=1;g.globalCompositeOperation='source-over';
  if(p.punch>0)punch(out,p.punch/100);
  return used;
}
/* Punch: stretch the tones back out to full range, since a dense
   stack drifts toward the middle */
function punch(c,amt){
  var W=c.width,H=c.height,g=c.getContext('2d'),im=g.getImageData(0,0,W,H),d=im.data;
  var hist=new Uint32Array(256),tot=0;
  for(var i=0;i<d.length;i+=16){
    if(d[i+3]<8)continue;
    hist[Math.round(0.299*d[i]+0.587*d[i+1]+0.114*d[i+2])]++;tot++;
  }
  if(!tot)return;
  var lo=0,hi=255,acc=0;
  for(lo=0;lo<255;lo++){acc+=hist[lo];if(acc>tot*0.005)break;}
  acc=0;
  for(hi=255;hi>0;hi--){acc+=hist[hi];if(acc>tot*0.005)break;}
  if(hi-lo<8)return;
  var lut=new Uint8ClampedArray(256),s=255/(hi-lo);
  for(var v=0;v<256;v++){var st=(v-lo)*s;lut[v]=v+(st-v)*amt;}
  for(var j=0;j<d.length;j+=4){d[j]=lut[d[j]];d[j+1]=lut[d[j+1]];d[j+2]=lut[d[j+2]];}
  g.putImageData(im,0,0);
}

/* ── Preview state ── */
var S={active:false,ov:new AP.Overlay('dens-pv'),base:null,baseDet:null,fp:null,plan:[],layers:[],planKey:'',
  token:0,running:false,raf:0,poll:0,progress:''};

function planKey(p){
  return [p.engines,p.examples,p.mine,MINE.length,p.engMode,p.palMode,p.layers,p.seed,cv.width,cv.height,
    String(window._canvasBg),palKeyNow(),currentEngine(),paramSig(currentEngine())].join('|');
}
var _detId=0;
function baseDetail(c){return {c:detailMap(c),id:++_detId};}
function refreshBase(){
  var fp=AP.fingerprint();
  if(!P.base){S.base=null;S.baseDet=null;S.fp=fp;return false;}
  if(!S.base||fp!==S.fp){S.base=AP.capture();S.baseDet=baseDetail(S.base);S.fp=fp;return true;}
  return false;
}
function show(){
  refreshBase();
  var c=S.ov.canvas();
  if(c.width!==cv.width)c.width=cv.width;
  if(c.height!==cv.height)c.height=cv.height;
  composite(S.plan,S.layers,S.base,P,c,S.baseDet);
}

function frame(){
  S.raf=0;
  if(!S.active){S.active=true;S.base=null;S.ov.show();startPoll();}
  var k=planKey(P);
  if(k!==S.planKey){S.planKey=k;build();}
  else{show();say(summary());}
}
function schedule(){
  if(S.raf)return;
  S.raf=requestAnimationFrame(frame);
}
/* make every layer the plan needs, showing the stack as it grows */
async function build(){
  var my=++S.token,W=cv.width,H=cv.height;
  S.plan=planLayers(P,W,H);
  S.layers=new Array(S.plan.length);
  if(!S.plan.length){S.running=false;setRunning(false);show();say('Choose at least one source of images');return;}
  var missing=0;
  S.plan.forEach(function(L,i){var hit=cacheGet(L.key);if(hit)S.layers[i]=hit;else missing++;});
  show();
  if(!missing){S.running=false;setRunning(false);say(summary());return;}
  S.running=true;setRunning(true);
  var made=0,last=0,failed=0,plan=S.plan,layers=S.layers;
  for(var i=0;i<plan.length;i++){
    if(layers[i])continue;
    var L=plan[i],ly=null;
    say('Making layer '+(made+1)+' of '+missing+': '+L.label+'…');
    await new Promise(function(r){setTimeout(r,0);});
    if(my!==S.token)return;
    try{ly=await makeLayer(L,W,H);cacheSet(L.key,ly);}
    catch(e){failed++;console.warn('Image Density: layer skipped',L.label,e);}
    /* a newer build may have started while this layer was being made:
       the layer stays in the cache, but this build stops here */
    if(my!==S.token)return;
    if(ly)layers[i]=ly;
    made++;
    var now=performance.now();
    if(now-last>350){last=now;show();}
  }
  S.running=false;setRunning(false);
  show();
  say(summary()+(failed?' '+failed+' could not be loaded and were left out.':''));
}
function stopBuild(){
  if(!S.running)return;
  S.token++;S.running=false;setRunning(false);
  /* keep what is made: blending controls now work on those layers,
     and changing the images (layers, sources, seed) makes the rest */
  show();
  say('Stopped. '+summary());
}
function summary(){
  var have=S.layers.filter(Boolean).length;
  return have+' layer'+(have===1?'':'s')+' blended ('+(BLENDS.filter(function(b){return b[0]===P.blend;})[0]||BLENDS[0])[1]+', opacity '+P.opacity+'%, readability '+P.read+'%). Apply to keep it.';
}
function startPoll(){
  stopPoll();
  S.poll=setInterval(function(){
    if(!S.active)return stopPoll();
    if(S.running)return;
    if(P.base&&AP.fingerprint()!==S.fp)show();
  },800);
}
function stopPoll(){if(S.poll){clearInterval(S.poll);S.poll=0;}}
function endPreview(){
  if(S.raf){cancelAnimationFrame(S.raf);S.raf=0;}
  S.token++;S.running=false;setRunning(false);
  stopPoll();
  S.active=false;S.base=null;S.planKey='';
  S.ov.hide();
}

function applyDensity(){
  /* run a preview update that is still waiting for the next frame */
  if(S.raf){cancelAnimationFrame(S.raf);frame();}
  if(!S.active){AP.status('Move a control first to preview Image Density');return false;}
  if(S.running){say('Still making layers. Wait for them, or press Stop to use the ones made so far, then Apply.');return false;}
  refreshBase();
  var out=mkCanvas(cv.width,cv.height);
  var used=composite(S.plan,S.layers,S.base,P,out,S.baseDet);
  if(!used){say('There are no layers to apply yet.');return false;}
  endPreview();
  AP.commit(out,'Image Density');
  AP.status('Image Density applied: '+used+' layers');
  say('Applied '+used+' layers. Move any control to start again from the new image.');
  return true;
}

/* ── Panel ── */
var el=null,open=false,pos=null;
function say(t){
  S.progress=t;
  var p=el&&el.querySelector('#dens-msg');if(p)p.textContent=t;
  AP.status('Image Density: '+t);
}
function setRunning(on){
  if(!el)return;
  el.querySelector('#dens-stop').hidden=!on;
  el.querySelector('#dens-apply').disabled=!!on;
}
function row(label,id,min,max,val,unit,hint){
  return '<label class="dens-row" for="'+id+'"><span class="dens-lab">'+label+'</span>'
    +'<input type="range" id="'+id+'" min="'+min+'" max="'+max+'" value="'+val+'"'+(hint?' title="'+hint+'"':'')+'>'
    +'<span class="dens-val" id="'+id+'-v">'+val+unit+'</span></label>';
}
function seg(name,opts,val,label){
  return '<div class="dens-seg" role="radiogroup" aria-label="'+label+'" data-name="'+name+'">'+opts.map(function(o){
    return '<button type="button" role="radio" data-v="'+o[0]+'" aria-checked="'+(o[0]===val)+'">'+o[1]+'</button>';
  }).join('')+'</div>';
}
var SLIDERS={'dens-layers':['layers',''],'dens-opacity':['opacity','%'],'dens-read':['read','%'],'dens-fade':['fade','%'],
  'dens-punch':['punch','%'],'dens-drift':['drift','%'],'dens-scale':['scale','%'],'dens-rotate':['rotate','%']};

function buildPanel(){
  if(el)return;
  var css=document.createElement('style');
  css.textContent=[
    '#dens-panel{display:none;position:fixed;z-index:610;width:350px;max-height:calc(100vh - 40px);background:#2a1f33;',
    '  border:1px solid rgba(255,255,255,0.22);border-radius:8px;box-shadow:0 10px 50px rgba(0,0,0,0.85);',
    '  font-family:inherit;overflow:hidden;flex-direction:column;color:#fff;}',
    '#dens-panel.open{display:flex;}',
    '#dens-head{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:10px 14px;',
    '  border-bottom:1px solid rgba(255,255,255,0.12);background:rgba(0,0,0,0.2);cursor:grab;user-select:none;-webkit-user-select:none;}',
    '#dens-head h2{margin:0;font-size:13px;letter-spacing:.16em;text-transform:uppercase;font-weight:700;color:#fff;}',
    '#dens-head p{margin:2px 0 0;font-size:12px;color:#fff;line-height:1.4;}',
    '#dens-body{padding:12px 14px;overflow-y:auto;flex:1;}',
    '.dens-sec{font-size:12px;letter-spacing:.12em;text-transform:uppercase;color:#fff;font-weight:700;margin:12px 0 6px;}',
    '.dens-sec:first-child{margin-top:0;}',
    '.dens-row{display:flex;align-items:center;gap:8px;margin-bottom:8px;}',
    '.dens-lab{font-size:12px;color:#fff;min-width:82px;}',
    '.dens-val{font-size:12px;color:#fff;min-width:40px;text-align:right;}',
    '.dens-row input[type=range]{flex:1;min-width:0;accent-color:#e7a8ff;}',
    '.dens-seg{display:flex;gap:4px;margin-bottom:8px;flex-wrap:wrap;}',
    '.dens-seg button,.dens-tog{flex:1 1 auto;min-height:32px;padding:6px 8px;font:inherit;font-size:12px;color:#fff;background:rgba(255,255,255,0.06);',
    '  border:1px solid rgba(255,255,255,0.25);border-radius:4px;cursor:pointer;}',
    '.dens-seg.blend{display:grid;grid-template-columns:repeat(3,1fr);}',
    '.dens-seg button[aria-checked=true],.dens-tog[aria-pressed=true]{background:rgba(231,168,255,0.28);border-color:#e7a8ff;}',
    '#dens-panel button:focus-visible,#dens-panel input:focus-visible{outline:2px solid #e7a8ff;outline-offset:2px;}',
    '.dens-togs{display:flex;gap:4px;margin-bottom:8px;}',
    '.dens-sub{margin:0 0 8px 0;padding:8px;border:1px solid rgba(255,255,255,0.15);border-radius:4px;}',
    '.dens-sub .dens-lab{display:block;margin-bottom:4px;}',
    '.dens-check{display:flex;align-items:center;gap:8px;font-size:12px;color:#fff;margin:4px 0 8px;cursor:pointer;}',
    '.dens-check input{width:18px;height:18px;accent-color:#e7a8ff;}',
    '.dens-seedrow{display:flex;gap:6px;align-items:center;}',
    '#dens-seed{width:110px;font:inherit;font-size:16px;padding:4px 6px;background:rgba(0,0,0,0.3);color:#fff;border:1px solid rgba(255,255,255,0.3);border-radius:4px;}',
    '.dens-btn{min-height:34px;padding:6px 10px;font:inherit;font-size:12px;color:#fff;background:rgba(255,255,255,0.08);',
    '  border:1px solid rgba(255,255,255,0.3);border-radius:4px;cursor:pointer;}',
    '.dens-btn:disabled{opacity:.5;cursor:default;}',
    '.dens-btn.main{background:rgba(231,168,255,0.25);border-color:#e7a8ff;font-weight:700;letter-spacing:.08em;text-transform:uppercase;}',
    '.dens-actions{display:flex;gap:6px;margin-top:12px;padding-top:10px;border-top:1px solid rgba(255,255,255,0.12);}',
    '.dens-actions .dens-btn{flex:1;}',
    '#dens-msg{font-size:12px;color:#fff;line-height:1.5;margin:10px 0 0;min-height:18px;}',
    '.dens-msgrow{display:flex;gap:8px;align-items:flex-start;}',
    '.dens-msgrow #dens-msg{flex:1;}',
    '#dens-stop{margin-top:8px;}',
    '.dens-note{font-size:12px;color:#fff;line-height:1.5;margin:10px 0 0;}'
  ].join('\n');
  document.head.appendChild(css);

  el=document.createElement('section');
  el.id='dens-panel';
  el.setAttribute('aria-label','Image Density');
  el.innerHTML=[
    '<div id="dens-head"><div><h2>Image Density</h2><p>Layer many images into one dense image</p></div>',
    '<button type="button" class="dens-btn" id="dens-close">Close</button></div>',
    '<div id="dens-body">',
    '<div class="dens-sec">Images</div>',
    '<div class="dens-togs">',
    '<button type="button" class="dens-tog" data-src="engines" aria-pressed="true">Engine renders</button>',
    '<button type="button" class="dens-tog" data-src="examples" aria-pressed="false">Examples</button>',
    ALLOW_MINE?'<button type="button" class="dens-tog" data-src="mine" aria-pressed="false">My images</button>':'',
    '</div>',
    '<div class="dens-sub" id="dens-engopts">',
    '<span class="dens-lab">Engines</span>',seg('engMode',[['this','This engine'],['all','All engines']],P.engMode,'Engines'),
    '<span class="dens-lab">Palettes</span>',seg('palMode',[['this','This palette'],['mixed','Mixed palettes']],P.palMode,'Palettes'),
    '</div>',
    ALLOW_MINE?['<div class="dens-sub" id="dens-mineopts" hidden>',
    '<button type="button" class="dens-btn" id="dens-pick">Choose images…</button> ',
    '<span id="dens-picked" style="font-size:12px;color:#fff;">None chosen</span>',
    '<input type="file" id="dens-files" accept="image/*" multiple hidden>',
    '<p class="dens-note" style="margin-top:6px">Your images are read in this browser only. They are not uploaded.</p>',
    '</div>'].join(''):'',
    '<label class="dens-check"><input type="checkbox" id="dens-base" checked> Keep the current image underneath</label>',
    '<div class="dens-sec">Density</div>',
    row('Layers','dens-layers',2,MAX_LAYERS,P.layers,'','How many images are stacked'),
    row('Opacity','dens-opacity',1,100,P.opacity,'%','How strongly each layer is laid on'),
    row('Readability','dens-read',0,100,P.read,'%','Each layer keeps its strongest marks and lets flat areas go, so shapes stay readable as layers pile up'),
    row('Fade back','dens-fade',0,100,P.fade,'%','Earlier layers fade, so the stack reads from back to front'),
    row('Punch','dens-punch',0,100,P.punch,'%','Restores contrast a dense stack loses'),
    '<span class="dens-lab" style="display:block;font-size:12px;margin:2px 0 4px">Blend</span>',
    seg('blend',BLENDS.map(function(b){return [b[0],b[1]];}),P.blend,'Blend').replace('class="dens-seg"','class="dens-seg blend"'),
    '<div class="dens-sec">Arrangement</div>',
    row('Drift','dens-drift',0,100,P.drift,'%','Moves each layer off centre'),
    row('Scale','dens-scale',0,100,P.scale,'%','Makes layers larger and smaller'),
    row('Rotate','dens-rotate',0,100,P.rotate,'%','Turns layers'),
    '<div class="dens-sec">Seed</div>',
    '<div class="dens-seedrow"><label for="dens-seed" class="dens-lab" style="min-width:0">Seed</label>',
    '<input id="dens-seed" type="number" min="1" max="999999" step="1" value="'+P.seed+'" inputmode="numeric">',
    '<button type="button" class="dens-btn" id="dens-again" style="flex:1">New mix</button></div>',
    '<p id="dens-msg" role="status" aria-live="polite">Move any control to start. Engine renders can take a moment each.</p>',
    '<button type="button" class="dens-btn" id="dens-stop" hidden>Stop making layers</button>',
    '<div class="dens-actions">',
    '<button type="button" class="dens-btn main" id="dens-apply">Apply</button>',
    '<button type="button" class="dens-btn" id="dens-compare" aria-pressed="false" title="Hold to see the original">Hold: original</button>',
    '<button type="button" class="dens-btn" id="dens-revert">Revert</button>',
    '<button type="button" class="dens-btn" id="dens-reset">Reset</button>',
    '</div>',
    '<p class="dens-note">Lighting, atmosphere and colour grading stay on top and can still be changed. Apply saves an undo step.</p>',
    '</div>'
  ].join('');
  document.body.appendChild(el);
  if(window.registerPanel)window.registerPanel('dens-panel');

  var head=el.querySelector('#dens-head');
  head.addEventListener('pointerdown',function(e){
    if(e.target.closest('button'))return;
    e.preventDefault();head.style.cursor='grabbing';
    var r=el.getBoundingClientRect(),sx=e.clientX,sy=e.clientY;
    function mv(ev){
      var nl=Math.max(0,Math.min(window.innerWidth-60,r.left+ev.clientX-sx));
      var nt=Math.max(0,Math.min(window.innerHeight-40,r.top+ev.clientY-sy));
      el.style.left=nl+'px';el.style.top=nt+'px';pos={left:nl,top:nt};
    }
    function up(){head.style.cursor='grab';document.removeEventListener('pointermove',mv);document.removeEventListener('pointerup',up);document.removeEventListener('pointercancel',up);}
    document.addEventListener('pointermove',mv);document.addEventListener('pointerup',up);document.addEventListener('pointercancel',up);
  });
  el.querySelector('#dens-close').addEventListener('click',close);

  Object.keys(SLIDERS).forEach(function(id){
    var inp=el.querySelector('#'+id),v=el.querySelector('#'+id+'-v');
    inp.addEventListener('input',function(){
      P[SLIDERS[id][0]]=parseInt(inp.value,10)||0;
      v.textContent=inp.value+SLIDERS[id][1];
      schedule();
    });
  });
  el.querySelectorAll('.dens-seg').forEach(function(sg){
    sg.addEventListener('click',function(e){
      var b=e.target.closest('button');if(!b)return;
      P[sg.dataset.name]=b.dataset.v;syncUI();schedule();
    });
  });
  el.querySelectorAll('.dens-tog').forEach(function(b){
    b.addEventListener('click',function(){
      var k=b.dataset.src;P[k]=!P[k];
      if(k==='mine'&&P.mine&&!MINE.length)el.querySelector('#dens-files').click();
      syncUI();schedule();
    });
  });
  el.querySelector('#dens-base').addEventListener('change',function(e){P.base=e.target.checked;S.base=null;schedule();});
  if(ALLOW_MINE){
    el.querySelector('#dens-pick').addEventListener('click',function(){el.querySelector('#dens-files').click();});
    el.querySelector('#dens-files').addEventListener('change',function(e){chooseFiles(e.target.files);e.target.value='';});
  }
  var seedIn=el.querySelector('#dens-seed');
  seedIn.addEventListener('change',function(){
    var v=parseInt(seedIn.value,10);P.seed=(isNaN(v)||v<1)?1:Math.min(999999,v);seedIn.value=P.seed;schedule();
  });
  el.querySelector('#dens-again').addEventListener('click',function(){
    P.seed=1+Math.floor(Math.random()*999999);seedIn.value=P.seed;schedule();
  });
  el.querySelector('#dens-stop').addEventListener('click',stopBuild);
  el.querySelector('#dens-apply').addEventListener('click',applyDensity);
  el.querySelector('#dens-revert').addEventListener('click',function(){
    var was=S.active;endPreview();say(was?'Preview removed: the image is unchanged.':'Nothing to revert.');
  });
  el.querySelector('#dens-reset').addEventListener('click',function(){
    var keep={engines:P.engines,examples:P.examples,mine:P.mine,seed:P.seed};
    P=clone(DEFAULTS);Object.assign(P,keep);syncUI();if(S.active)schedule();
  });
  AP.wireCompare(el.querySelector('#dens-compare'),S.ov,function(){return S.active;});
  syncUI();
}

function chooseFiles(list){
  var files=Array.prototype.filter.call(list||[],function(f){return /^image\//.test(f.type)&&f.size<=MAX_FILE_BYTES;});
  var skipped=(list?list.length:0)-files.length;
  if(!files.length){say('No usable images were chosen'+(skipped?' ('+skipped+' were not images or were over 30 MB)':'')+'.');return;}
  MINE.forEach(function(m){try{URL.revokeObjectURL(m.url);}catch(e){}});
  MINE=files.slice(0,MAX_FILES).map(function(f){
    var url=URL.createObjectURL(f);
    var m={name:f.name,size:f.size,mod:f.lastModified,url:url};
    m.img=loadImg(url);
    m.img.catch(function(){});
    return m;
  });
  P.mine=true;
  var extra=files.length>MAX_FILES?' (the first '+MAX_FILES+' are used)':'';
  el.querySelector('#dens-picked').textContent=MINE.length+' image'+(MINE.length===1?'':'s')+' chosen'+extra+(skipped?', '+skipped+' skipped':'');
  syncUI();schedule();
}

function syncUI(){
  if(!el)return;
  el.querySelectorAll('.dens-seg').forEach(function(sg){
    sg.querySelectorAll('button').forEach(function(b){b.setAttribute('aria-checked',b.dataset.v===P[sg.dataset.name]?'true':'false');});
  });
  el.querySelectorAll('.dens-tog').forEach(function(b){b.setAttribute('aria-pressed',P[b.dataset.src]?'true':'false');});
  el.querySelector('#dens-engopts').hidden=!P.engines;
  var mo=el.querySelector('#dens-mineopts');if(mo)mo.hidden=!P.mine;
  el.querySelector('#dens-base').checked=!!P.base;
  Object.keys(SLIDERS).forEach(function(id){
    var inp=el.querySelector('#'+id),v=el.querySelector('#'+id+'-v');
    inp.value=P[SLIDERS[id][0]];v.textContent=P[SLIDERS[id][0]]+SLIDERS[id][1];
  });
  el.querySelector('#dens-seed').value=P.seed;
}

function openPanel(){
  buildPanel();
  if(_freeTimer){clearTimeout(_freeTimer);_freeTimer=0;}
  if(open)return;
  open=true;
  if(pos){el.style.left=pos.left+'px';el.style.top=pos.top+'px';}
  else{
    var tb=document.getElementById('tb');
    if(tb){var r=tb.getBoundingClientRect();el.style.left=Math.max(4,r.left-358)+'px';el.style.top='10px';}
    else{el.style.left='50px';el.style.top='40px';}
  }
  el.classList.add('open');
  if(window.bringToFront)window.bringToFront('dens-panel');
  AP.status('Image Density: choose images and move any control to preview');
}
function close(){
  var wasOpen=open;
  open=false;
  if(el)el.classList.remove('open');
  if(S.active){endPreview();AP.status('Image Density closed: the image is unchanged');}
  /* layers can use a lot of memory; let them go a minute after closing */
  if(wasOpen){
    if(_freeTimer)clearTimeout(_freeTimer);
    _freeTimer=setTimeout(function(){CACHE.clear();_tmp=_mk=null;_freeTimer=0;},60000);
  }
}

var _prevSetToolPS=window.setTool_ps;
window.setTool_ps=function(t){
  if(_prevSetToolPS)_prevSetToolPS(t);
  if(t==='density')openPanel();
  else close();
};

/* ── Scripting hooks (Examples gallery, tests) ──
   _DENS.render(params) resolves to a canvas with the blend, without
   touching the page; _DENS.apply(params) does what Apply does. */
async function renderOffscreen(params,onProgress){
  var p=Object.assign(clone(DEFAULTS),params||{}),W=cv.width,H=cv.height;
  var plan=planLayers(p,W,H),layers=[];
  for(var i=0;i<plan.length;i++){
    var hit=cacheGet(plan[i].key);
    if(!hit){
      if(onProgress)onProgress(i+1,plan.length,plan[i].label);
      await new Promise(function(r){setTimeout(r,0);});
      try{hit=await makeLayer(plan[i],W,H);cacheSet(plan[i].key,hit);}catch(e){hit=null;}
    }
    layers.push(hit);
  }
  var out=mkCanvas(W,H);
  var b=p.base?AP.capture():null;
  composite(plan,layers,b,p,out,b?baseDetail(b):null);
  return out;
}
window._DENS={
  defaults:function(){return clone(DEFAULTS);},
  render:renderOffscreen,
  apply:async function(params,onProgress){
    var out=await renderOffscreen(params,onProgress);
    endPreview();
    AP.commit(out,'Image Density');
    return true;
  },
  open:openPanel,close:close
};

})();
