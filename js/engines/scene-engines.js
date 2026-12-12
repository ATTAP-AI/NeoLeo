/*  js/engines/scene-engines.js -- Scene engines: recognisable subjects, made from rules
 *    landscape   Landscape     mountain ranges, aerial perspective, valley mist, lake, trees
 *    seascape    Seascape      open sea, waves, sky reflection, sun glitter, headlands, surf
 *    skyscape    Skyscape      cumulus, stratocumulus, cirrus or storm clouds, light rays
 *    woodland    Woodland      trunks receding into mist, canopy, light shafts, seasons
 *    flowers     Flowers       a wildflower meadow, or close-up blooms on a soft ground
 *
 *  Nothing here is drawn from photographs, datasets or other images. Each
 *  subject is built from how it forms and how light behaves: fractal ridges for
 *  mountains, haze that grows with distance, noise density fields lit from the
 *  sun for clouds, summed wave trains and Fresnel reflection for water,
 *  branching growth for trees, the golden angle for flower heads.
 *
 *  Loaded via <script> tag AFTER engine-registry.js; registers into ENGINES,
 *  ENAMES and PD. Uses window globals: ctx, rng, setPr, setI, gp. Every random
 *  draw comes from the seeded rng(), so a seed plus params recreates identical
 *  pixels.
 */
const _SCENE_ENGINES=(function(){
'use strict';

/* ════════════════════════ shared helpers ════════════════════════ */
const cl01=x=>x<0?0:x>1?1:x;
const sstep=(a,b,x)=>{x=(x-a)/(b-a);x=x<0?0:x>1?1:x;return x*x*(3-2*x);};
const mix=(a,b,t)=>a+(b-a)*t;
function mix3(a,b,t){return [a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t];}
function num(id,d){const v=(typeof gp==='function')?gp(id):NaN;return (typeof v==='number'&&isFinite(v))?v:d;}
function sel(id,opts){const v=(typeof gp==='function')?gp(id):'';return opts.indexOf(v)>=0?v:opts[0];}
function prog(v){if(typeof setPr==='function')setPr(v);}
function info(s){if(typeof setI==='function'){try{setI(s);}catch(e){}}}
function hex(c){
  if(typeof c!=='string'||c[0]!=='#')return [0,0,0];
  let h=c.slice(1);if(h.length===3)h=h[0]+h[0]+h[1]+h[1]+h[2]+h[2];
  const n=parseInt(h.slice(0,6),16);return isNaN(n)?[0,0,0]:[(n>>16)&255,(n>>8)&255,n&255];
}
function gauss(){let u=rng();if(u<1e-12)u=1e-12;return Math.sqrt(-2*Math.log(u))*Math.cos(6.283185307179586*rng());}

/* Each scene is painted on its own off-screen canvas and copied onto the
   target in one drawImage. Two reasons:
   • Chrome can anti-alias the same strokes slightly differently on the
     visible canvas from one render to the next (an off-screen canvas
     with willReadFrequently is drawn the same way every time), so a
     seed would not always give the same pixels;
   • scenes lay their base down with putImageData, which ignores the
     opacity and blend mode NeoLeo sets before an engine runs (fading
     over an uploaded image, Multi-Pass Blend, Happy Hallucinations).
     The single drawImage honours them, compositing the finished
     scene as one picture.
   A fresh canvas also starts in the default drawing state, so whatever
   line or shadow settings earlier work left on the shared context do
   not reach the scene. */
let _pendingDepth=null;
function offscreen(fn){
  const run=function(W,H,p){
    const target=ctx;
    const oc=document.createElement('canvas');oc.width=W;oc.height=H;
    const og=oc.getContext('2d',{willReadFrequently:true});
    _pendingDepth=null;
    window.ctx=og;
    try{fn(W,H,p);}
    finally{window.ctx=target;}
    target.drawImage(oc,0,0);
    /* the depth map belongs to the main canvas only (Image Density
       renders engines off screen), with a fingerprint of the engine
       canvas so the Camera tool can tell whether it still applies */
    const D=_pendingDepth;_pendingDepth=null;
    const cvEl=document.getElementById('cv');
    if(D&&cvEl&&target.canvas===cvEl)
      window._sceneDepth={W:D.W,H:D.H,a:D.a,engine:window.eng,fp:window._artworkPreview&&window._artworkPreview.cvPrint?window._artworkPreview.cvPrint():null};
  };
  /* a whole picture: Create lays it down at full opacity unless it is
     being faded over an uploaded image (see generate.js) */
  run.isScene=true;
  return run;
}

/* Seeded 2D gradient noise (Perlin's improved fade), roughly -1..1 */
function makeNoise(){
  const P=new Uint8Array(256);for(let i=0;i<256;i++)P[i]=i;
  for(let i=255;i>0;i--){const j=Math.floor(rng()*(i+1));const t=P[i];P[i]=P[j];P[j]=t;}
  const perm=new Uint8Array(512);for(let i=0;i<512;i++)perm[i]=P[i&255];
  const GX=new Float32Array(256),GY=new Float32Array(256);
  for(let i=0;i<256;i++){const a=rng()*6.283185307179586;GX[i]=Math.cos(a);GY[i]=Math.sin(a);}
  function n2(x,y){
    const xi=Math.floor(x),yi=Math.floor(y),xf=x-xi,yf=y-yi,X=xi&255,Y=yi&255;
    const a=perm[X+perm[Y]],b=perm[X+1+perm[Y]],c=perm[X+perm[Y+1]],d=perm[X+1+perm[Y+1]];
    const u=xf*xf*xf*(xf*(xf*6-15)+10),v=yf*yf*yf*(yf*(yf*6-15)+10);
    const na=GX[a]*xf+GY[a]*yf,nb=GX[b]*(xf-1)+GY[b]*yf,nc=GX[c]*xf+GY[c]*(yf-1),nd=GX[d]*(xf-1)+GY[d]*(yf-1);
    return (na+(nb-na)*u+(nc-na)*v+(na-nb-nc+nd)*u*v)*1.42;
  }
  function fbm(x,y,oct,gain){
    gain=gain||0.5;let s=0,a=0.5,f=1,nrm=0;
    for(let o=0;o<oct;o++){s+=a*n2(x*f+o*19.17,y*f+o*7.31);nrm+=a;a*=gain;f*=2.02;}
    return s/nrm;
  }
  function ridged(x,y,oct){
    let s=0,a=0.5,f=1,w=1,nrm=0;
    for(let o=0;o<oct;o++){
      let n=1-Math.abs(n2(x*f+o*11.7,y*f+o*3.9));n*=n;n*=w;w=cl01(n*1.8);
      s+=n*a;nrm+=a;a*=0.5;f*=2.07;
    }
    return s/nrm;
  }
  return {n2,fbm,ridged};
}

/* ── Light by time of day ──
   zen/hor: sky at the zenith and at the horizon; sun: sunlight colour;
   lit/shd: cloud tops and bases; haze: what distance fades toward;
   el: sun elevation in degrees; amb: overall light level. */
const TIMES=['morning','midday','afternoon','golden hour','sunset','dawn','dusk','night'];
const LIGHT={
  'dawn':        {el:2,  zen:[62,80,132],  hor:[238,172,150],sun:[255,196,150],lit:[255,200,178],shd:[112,104,140],haze:[196,160,166],amb:0.62,glow:0.9},
  'morning':     {el:22, zen:[66,118,196], hor:[196,214,232],sun:[255,244,222],lit:[255,251,242],shd:[150,160,184],haze:[188,204,222],amb:0.92,glow:0.45},
  'midday':      {el:62, zen:[46,100,196], hor:[176,206,236],sun:[255,253,244],lit:[255,255,252],shd:[160,170,192],haze:[184,204,228],amb:1.0, glow:0.25},
  'afternoon':   {el:34, zen:[58,110,192], hor:[198,212,226],sun:[255,240,210],lit:[255,248,232],shd:[150,154,176],haze:[196,204,214],amb:0.95,glow:0.4},
  'golden hour': {el:7,  zen:[78,108,168], hor:[252,196,124],sun:[255,206,132],lit:[255,214,150],shd:[128,108,124],haze:[226,190,150],amb:0.8, glow:0.9},
  'sunset':      {el:0.5,zen:[56,66,128],  hor:[250,138,84], sun:[255,150,80], lit:[255,160,110],shd:[96,72,104], haze:[214,140,120],amb:0.6, glow:1.1},
  'dusk':        {el:-4, zen:[30,36,78],   hor:[178,110,112],sun:[230,120,100],lit:[200,120,130],shd:[60,52,82],  haze:[110,90,118],amb:0.38,glow:0.55},
  'night':       {el:-30,zen:[6,10,26],    hor:[24,34,62],   sun:[200,214,255],lit:[120,130,160],shd:[22,26,44],  haze:[34,42,66],  amb:0.18,glow:0.0}
};
function lightFor(time,W,H,hy,sunX){
  const L=LIGHT[time]||LIGHT.morning;
  const T=Object.assign({},L);
  T.sx=sunX*W;
  /* the sun sits on the horizon at el=0 and climbs out of frame by ~35 degrees */
  T.sy=hy-(L.el/30)*hy*0.9;
  T.side=sunX<0.5?-1:1;
  T.night=time==='night';
  return T;
}

/* sky colour at a pixel, written into out[0..2] */
function skyAt(T,x,y,W,hy,out){
  const t=cl01((hy-y)/hy),k=Math.pow(t,0.5);
  let r=mix(T.hor[0],T.zen[0],k),g=mix(T.hor[1],T.zen[1],k),b=mix(T.hor[2],T.zen[2],k);
  if(T.glow>0){
    const dx=(x-T.sx)/W,dy=(y-T.sy)/W,d=Math.sqrt(dx*dx+dy*dy);
    const gl=T.glow*(0.55*Math.exp(-d*14)+0.28*Math.exp(-d*3.2))*(0.6+0.4*(1-t));
    r+=T.sun[0]*gl;g+=T.sun[1]*gl;b+=T.sun[2]*gl;
    if(T.el>-1&&T.el<30){const disk=sstep(0.018,0.012,d);r=mix(r,255,disk);g=mix(g,250,disk);b=mix(b,236,disk);}
  }
  out[0]=r;out[1]=g;out[2]=b;
}

/* ── Clouds ──
   A density field in perspective: near the horizon the same noise is
   squeezed and shrunk, as cloud decks recede. Lighting compares the
   density here with the density a step toward the sun, so the sides
   facing the sun are bright and the far sides and thick bases fall into
   shadow. Computed at half resolution and returned as colour + alpha. */
function cloudField(N,T,W,H,hy,cover,type,scale){
  const s=2,cw=Math.ceil(W/s),ch=Math.max(1,Math.ceil(hy/s));
  const A=new Float32Array(cw*ch),C=new Float32Array(cw*ch*3);
  if(cover<=0.001)return {A,C,cw,ch,s};
  scale=scale||1;
  const sdx=T.sx,sdy=Math.min(T.sy,hy-2);
  function dens(px,py){
    const h=Math.max(0,(hy-py)/H);
    const z=1/(h+0.07);
    let u=(px-W/2)/W*z*0.9*scale+3.1,v=(z*0.55+h*2.2)*scale+7.9;
    if(type==='cirrus'){u*=0.45;v*=2.6;}
    if(type==='strato'){v*=1.5;}
    const wx=N.fbm(u*0.5+1.3,v*0.5,3),wy=N.fbm(u*0.5+5.7,v*0.5+2.1,3);
    let d=N.fbm(u*1.25+wx*0.9,v*1.25+wy*0.9,type==='cirrus'?5:6)*0.5+0.5;
    if(type==='cumulus'||type==='storm'){
      /* billows: square up the large shapes so they read as heaped cells */
      const big=N.fbm(u*0.45+9.1,v*0.45+4.4,3)*0.5+0.5;
      d=d*0.55+big*0.6-0.08;
    }
    if(type==='cirrus'){const streak=N.fbm(u*0.3,v*6+u*0.8,4)*0.5+0.5;d=d*0.5+streak*0.55;}
    return d;
  }
  /* the noise sits mostly between 0.3 and 0.7, so cover maps onto that band */
  const lo=0.7-0.52*cover,soft=type==='cirrus'?0.2:type==='strato'?0.12:0.08;
  for(let j=0;j<ch;j++){
    const py=j*s;
    const hfrac=cl01((hy-py)/hy);
    /* clouds thin out into the haze just above the horizon */
    const fade=sstep(0.0,0.12,hfrac);
    for(let i=0;i<cw;i++){
      const px=i*s;
      const d=dens(px,py);
      let a=sstep(lo,lo+soft,d);
      if(a<=0.002){continue;}
      /* a step toward the sun */
      const vx=sdx-px,vy=sdy-py,vl=Math.sqrt(vx*vx+vy*vy)||1;
      const st=W*0.012;
      const d2=dens(px+vx/vl*st,py+vy/vl*st);
      let lit=cl01(0.55+(d-d2)*5.5);
      const thick=sstep(lo,lo+0.45,d);
      lit*=1-0.45*thick*(type==='storm'?1.5:1);
      lit=cl01(lit+ (T.night?0:0.08));
      /* silver lining when the sun is behind the cloud */
      const near=Math.exp(-vl/(W*0.08));
      const rim=(1-thick)*near*T.glow*1.4;
      let r=mix(T.shd[0],T.lit[0],lit)+T.sun[0]*rim,g=mix(T.shd[1],T.lit[1],lit)+T.sun[1]*rim,b=mix(T.shd[2],T.lit[2],lit)+T.sun[2]*rim;
      if(type==='storm'){r*=0.78;g*=0.8;b*=0.86;}
      /* low clouds take on the horizon haze */
      const hz=1-sstep(0,0.35,hfrac);
      r=mix(r,T.haze[0],hz*0.6);g=mix(g,T.haze[1],hz*0.6);b=mix(b,T.haze[2],hz*0.6);
      const k=j*cw+i;A[k]=a*fade*(type==='cirrus'?0.75:1);C[k*3]=r;C[k*3+1]=g;C[k*3+2]=b;
    }
  }
  return {A,C,cw,ch,s};
}
/* bilinear sample of a half-res cloud field */
function cloudAt(F,x,y,out){
  const fx=x/F.s,fy=y/F.s,i=Math.min(F.cw-2,Math.max(0,Math.floor(fx))),j=Math.min(F.ch-2,Math.max(0,Math.floor(fy)));
  if(F.ch<2||F.cw<2){out[3]=0;return;}
  const tx=cl01(fx-i),ty=cl01(fy-j);
  const k00=j*F.cw+i,k10=k00+1,k01=k00+F.cw,k11=k01+1;
  const w00=(1-tx)*(1-ty),w10=tx*(1-ty),w01=(1-tx)*ty,w11=tx*ty;
  const a=F.A[k00]*w00+F.A[k10]*w10+F.A[k01]*w01+F.A[k11]*w11;
  out[3]=a;
  if(a<=0.001)return;
  /* weight colours by alpha so empty neighbours do not darken edges */
  const a00=F.A[k00]*w00,a10=F.A[k10]*w10,a01=F.A[k01]*w01,a11=F.A[k11]*w11,sa=a00+a10+a01+a11||1;
  for(let c=0;c<3;c++)out[c]=(F.C[k00*3+c]*a00+F.C[k10*3+c]*a10+F.C[k01*3+c]*a01+F.C[k11*3+c]*a11)/sa;
}

/* stars and moon for night skies, drawn into the float buffer */
function nightSky(buf,W,hy,T){
  const n=Math.round(W*hy/900);
  for(let i=0;i<n;i++){
    const x=Math.floor(rng()*W),y=Math.floor(rng()*hy*0.95),b=Math.pow(rng(),3)*230*(0.4+0.6*((hy-y)/hy));
    const k=(y*W+x)*3;buf[k]+=b;buf[k+1]+=b;buf[k+2]+=b*1.08;
  }
  const mx=T.sx,my=hy*0.28,mr=W*0.028;
  for(let y=Math.max(0,Math.floor(my-mr*6));y<Math.min(hy,Math.ceil(my+mr*6));y++){
    for(let x=Math.max(0,Math.floor(mx-mr*6));x<Math.min(W,Math.ceil(mx+mr*6));x++){
      const d=Math.hypot(x-mx,y-my)/mr,k=(y*W+x)*3;
      const glow=0.35*Math.exp(-d*0.9);
      const disk=sstep(1.02,0.96,d);
      buf[k]+=glow*150+disk*(222-buf[k]);buf[k+1]+=glow*160+disk*(226-buf[k+1]);buf[k+2]+=glow*190+disk*(236-buf[k+2]);
    }
  }
}

/* final pass: a little canvas-like tooth and colour variation so large
   areas do not look printed, then write to the canvas */
function finish(buf,W,H,N,p,colMode,grain){
  const img=ctx.createImageData(W,H),d=img.data;
  let ramp=null;
  if(colMode==='palette'){
    const cols=(p&&p.c&&p.c.length?p.c:['#000','#fff']).map(hex);
    cols.sort((a,b)=>(a[0]*.3+a[1]*.59+a[2]*.11)-(b[0]*.3+b[1]*.59+b[2]*.11));
    if(p&&p.bg)cols.unshift(hex(p.bg));
    ramp=new Float32Array(256*3);
    for(let i=0;i<256;i++){
      const s=i/255*(cols.length-1),k=Math.min(cols.length-2,Math.floor(s)),f=s-k;
      for(let c=0;c<3;c++)ramp[i*3+c]=cols[k][c]+(cols[k+1][c]-cols[k][c])*f;
    }
  }
  grain=grain==null?1:grain;
  for(let y=0;y<H;y++){
    for(let x=0;x<W;x++){
      const k=y*W+x,b=k*3;
      let r=buf[b],g=buf[b+1],bl=buf[b+2];
      if(grain>0){
        const t=(N.n2(x*0.9,y*0.9)*3+((Math.imul(k,2654435761)>>>24)-128)/128*2.2)*grain;
        r+=t;g+=t;bl+=t;
      }
      if(ramp){
        const l=Math.max(0,Math.min(255,Math.round(r*0.299+g*0.587+bl*0.114)));
        r=mix(r,ramp[l*3],0.85);g=mix(g,ramp[l*3+1],0.85);bl=mix(bl,ramp[l*3+2],0.85);
      }
      const o=k*4;d[o]=r;d[o+1]=g;d[o+2]=bl;d[o+3]=255;
    }
  }
  ctx.putImageData(img,0,0);
}

/* sky + clouds into rows [0,rows) of the float buffer */
function paintSky(buf,W,H,hy,rows,T,N,cover,type,scale){
  const F=cloudField(N,T,W,H,hy,cover,type,scale),o=[0,0,0],c=[0,0,0,0];
  for(let y=0;y<rows;y++){
    for(let x=0;x<W;x++){
      skyAt(T,x,Math.min(y,hy),W,hy,o);
      const k=(y*W+x)*3;buf[k]=o[0];buf[k+1]=o[1];buf[k+2]=o[2];
    }
  }
  if(T.night)nightSky(buf,W,Math.min(hy,rows),T);
  for(let y=0;y<Math.min(rows,hy);y++){
    for(let x=0;x<W;x++){
      cloudAt(F,x,y,c);
      if(c[3]>0.001){const k=(y*W+x)*3,a=c[3];buf[k]=mix(buf[k],c[0],a);buf[k+1]=mix(buf[k+1],c[1],a);buf[k+2]=mix(buf[k+2],c[2],a);}
    }
  }
  return F;
}

/* season colours for land */
const SEASONS=['summer','spring','autumn','winter'];
const VEG={summer:[[62,92,48],[88,112,56]],spring:[[92,128,58],[128,150,70]],autumn:[[150,96,44],[176,128,58]],winter:[[206,212,222],[232,236,242]]};
const ROCK=[[104,100,98],[86,84,88]];

/* conifer and broadleaf silhouettes for distant and middle ground */
function drawConifer(g,x,y,h,col){
  const w=h*0.34,tiers=5+Math.floor(rng()*3);
  g.fillStyle=col;g.beginPath();
  g.moveTo(x,y-h);
  for(let t=1;t<=tiers;t++){
    const f=t/tiers,yy=y-h+f*h*0.92,ww=w*f*(0.8+0.3*rng());
    g.lineTo(x+ww,yy);g.lineTo(x+ww*0.35,yy-h*0.04);
  }
  for(let t=tiers;t>=1;t--){
    const f=t/tiers,yy=y-h+f*h*0.92,ww=w*f*(0.8+0.3*rng());
    g.lineTo(x-ww*0.35,yy-h*0.04);g.lineTo(x-ww,yy);
  }
  g.closePath();g.fill();
  g.fillRect(x-h*0.03,y-h*0.1,h*0.06,h*0.12);
}
function drawBroadleaf(g,x,y,h,col,lightCol,side){
  g.fillStyle=col;
  g.fillRect(x-h*0.035,y-h*0.45,h*0.07,h*0.47);
  const n=7+Math.floor(rng()*5);
  for(let i=0;i<n;i++){
    const a=rng()*Math.PI*2,r=h*0.22*Math.sqrt(rng());
    const cx=x+Math.cos(a)*r*1.1,cy=y-h*0.62+Math.sin(a)*r*0.8,rr=h*(0.14+rng()*0.1);
    g.beginPath();g.ellipse(cx,cy,rr,rr*0.85,0,0,Math.PI*2);g.fill();
  }
  if(lightCol){
    g.fillStyle=lightCol;
    for(let i=0;i<n;i++){
      const a=rng()*Math.PI*2,r=h*0.18*Math.sqrt(rng());
      const cx=x+Math.cos(a)*r*1.1+side*h*0.06,cy=y-h*0.68+Math.sin(a)*r*0.7,rr=h*(0.07+rng()*0.06);
      g.beginPath();g.ellipse(cx,cy,rr,rr*0.85,0,0,Math.PI*2);g.fill();
    }
  }
}
function rgbStr(c,a){return 'rgba('+Math.round(cl01(c[0]/255)*255)+','+Math.round(cl01(c[1]/255)*255)+','+Math.round(cl01(c[2]/255)*255)+','+(a==null?1:a)+')';}

/* ── Aerial perspective ──
   Air scatters short (blue) wavelengths far more than long (red) ones:
   Rayleigh scattering goes as 1/wavelength^4. Light from a distant slope
   is dimmed per channel by exp(-beta*d), blue most, and the air in
   between adds its own glow (the horizon sky). So ranges turn blue-grey
   and pale with distance, as they do in a real view. */
const BETA=[0.52,0.78,1.24];
function aerial(o,d,T){
  for(let c=0;c<3;c++){const tr=Math.exp(-BETA[c]*d);o[c]=o[c]*tr+T.haze[c]*(1-tr);}
}

/* ── Trees grown by branching rules ──
   A trunk splits into two or three limbs, each shorter and thinner,
   bending a little at random, down to twigs; leaf clumps gather at the
   twig ends, darker underneath and lit on the side toward the sun. */
function growTree(g,x,y,h,o){
  const tips=[],segs=[];
  const lean=(rng()-0.5)*0.12;
  function br(x0,y0,len,ang,w,depth){
    const bend=(rng()-0.5)*0.35;
    const x1=x0+Math.sin(ang)*len,y1=y0-Math.cos(ang)*len;
    const mx=(x0+x1)/2+Math.cos(ang)*len*bend*0.3,my=(y0+y1)/2+Math.sin(ang)*len*bend*0.3;
    segs.push([x0,y0,mx,my,x1,y1,w]);
    if(depth<=0||len<h*0.02){tips.push([x1,y1]);return;}
    const n=rng()<o.fork3?3:2;
    for(let i=0;i<n;i++){
      const spread=o.spread*(0.75+rng()*0.5);
      const a=ang+(i-(n-1)/2)*spread+(rng()-0.5)*0.3+bend*0.2;
      br(x1,y1,len*(0.64+rng()*0.14),a,w*0.66,depth-1);
    }
    if(depth<o.depth-1&&rng()<0.45)tips.push([x1,y1]);
  }
  br(x,y,h*o.trunk,lean,Math.max(1,h*0.05),o.depth);
  g.lineCap='round';
  segs.forEach(s=>{g.strokeStyle=o.bark;g.lineWidth=s[6];g.beginPath();g.moveTo(s[0],s[1]);g.quadraticCurveTo(s[2],s[3],s[4],s[5]);g.stroke();});
  if(!o.leaf)return;
  const r0=h*o.clump;
  /* three passes: shadowed mass, mid tone, sunlit edge */
  [[o.leafDark,1.0,0,0.10],[o.leaf,0.8,-0.12,-0.25],[o.leafLit,0.5,-0.28,-0.45]].forEach(([col,sz,offY,offX])=>{
    g.fillStyle=col;
    tips.forEach(([tx,ty])=>{
      const k=3+Math.floor(rng()*3);
      for(let i=0;i<k;i++){
        const rr=r0*sz*(0.5+rng()*0.6);
        const cx=tx+(rng()-0.5)*r0*1.4+o.side*r0*(-offX),cy=ty+(rng()-0.5)*r0*1.1+r0*offY;
        g.beginPath();g.ellipse(cx,cy,rr,rr*(0.75+rng()*0.3),rng()*3,0,Math.PI*2);g.fill();
      }
    });
  });
}

/* ════════════════════════ 1. Landscape ════════════════════════ */
function landscape(W,H,p){
  const time=sel('lsc_t',TIMES),season=sel('lsc_s',SEASONS);
  const peaks=num('lsc_h',60)/100,nL=Math.round(num('lsc_l',5)),mist=num('lsc_m',45)/100;
  const cover=num('lsc_c',40)/100,lake=sel('lsc_w',['lake','no lake'])==='lake';
  const treeAmt=num('lsc_tr',50)/100,colMode=sel('lsc_cm',['natural','palette']);
  const N=makeNoise();
  const sunX=0.2+rng()*0.6;
  const hy=Math.round(H*(lake?0.5:0.6));
  const T=lightFor(time,W,H,hy,sunX);
  const buf=new Float32Array(W*H*3),D=new DepthMap(W,H);
  prog(10);
  paintSky(buf,W,H,hy,H,T,N,cover,'cumulus',1);
  prog(30);

  /* mountain ranges, far to near; each is a ridgeline r(x) */
  const ML=Math.max(2,nL),ranges=[];
  for(let i=0;i<ML;i++){
    const t=i/(ML-1);
    const base=hy-H*(0.004+0.02*(1-t));
    const amp=H*(0.03+0.27*peaks)*(1.05-0.6*t)*(0.7+rng()*0.5);
    const f=(1.3+2.6*t)/W*(0.8+rng()*0.4),off=rng()*100;
    const ridge=new Float32Array(W);
    for(let x=0;x<W;x++){
      let r=N.ridged(x*f+off,i*13.7,5);
      r=Math.pow(r,1+peaks*0.45)*0.95+(N.fbm(x*f*0.7+off,i*5.1+2,3)*0.5+0.5)*0.35+(N.fbm(x*f*2.6+off,i*5.1,4)*0.5+0.5)*0.12;
      ridge[x]=base-amp*r;
    }
    let top=H;for(let x=0;x<W;x++)if(ridge[x]<top)top=ridge[x];
    ranges.push({t,ridge,amp,base,top,dist:(1-t)*1.6+0.12,off});
  }
  /* rolling foreground hills */
  const hills=[],nH=lake?1:2;
  for(let i=0;i<nH;i++){
    const base=lake?H*0.88:hy+(H-hy)*(0.3+0.4*i);
    const amp=H*(lake?0.045:0.06+0.03*i);
    const f=(1.0+0.9*i)/W,off=rng()*100,ridge=new Float32Array(W);
    for(let x=0;x<W;x++)ridge[x]=base-amp*(N.fbm(x*f+off,40+i*9,4)*0.5+0.5);
    hills.push({ridge,amp,base,dist:0.1-0.04*i,i});
  }

  const veg=VEG[season];
  const snowAlt={winter:-1,spring:0.45,autumn:0.62,summer:0.74}[season];
  const sunS=T.side,amb=T.amb,tint=T.sun;
  const mistD=0.35+1.3*mist;
  const out=[0,0,0];
  const rockLit=[150,140,128],rockShd=[64,68,84],snowLit=[246,246,250],snowShd=[158,172,206];
  const forestLit=season==='autumn'?[150,98,46]:season==='spring'?[96,128,62]:[66,90,52];
  const forestShd=season==='autumn'?[70,48,32]:[30,44,34];
  function ridgeSlope(R,x,w){
    const a=Math.max(0,Math.floor(x-w)),b=Math.min(W-1,Math.ceil(x+w));
    return (R.ridge[b]-R.ridge[a])/Math.max(1,b-a);
  }
  function rangeColour(R,x,y,o){
    const dy=y-R.ridge[x],rel=dy/(R.amp+1);
    /* which way the face points: the slope of the crest above, judged over
       a wider stretch the further down the face, broken by spurs */
    const w=3+dy*0.7;
    const wx=N.fbm(x*0.004+R.off,y*0.004,2)*30;
    const spur=N.fbm((x+wx)*0.01+R.off,y*0.007,3)*0.8;
    const facing=ridgeSlope(R,x,w)*1.6+spur;
    let lit=cl01(0.5+0.5*Math.tanh(facing*sunS*1.4));
    /* gullies: broken streaks along the fall line */
    const gully=N.fbm((x+wx)*0.03+R.off,y*0.01,3);
    lit=cl01(lit+gully*0.14);
    const shade=0.35+0.75*lit;
    /* snow above a snow line that rises and falls with the terrain */
    const alt=(hy-y)/(H*0.32)+N.fbm(x*0.01+R.off,y*0.01,3)*0.18;
    let snow=season==='winter'?1:sstep(snowAlt,snowAlt+0.06,alt);
    snow*=cl01(1.15-Math.max(0,-gully)*1.2);
    /* forest on the lower slopes of the nearer ranges */
    const treeLine=0.45+N.fbm(x*0.006+R.off,y*0.01,3)*0.25;
    const forest=season==='winter'?0:sstep(treeLine,treeLine+0.12,rel)*sstep(0.25,0.75,R.t);
    let c=mix3(rockShd,rockLit,lit);
    c=mix3(c,mix3(forestShd,forestLit,lit),forest);
    c=mix3(c,mix3(snowShd,snowLit,lit),snow);
    const tex=1+N.fbm(x*0.05,y*0.05,2)*0.08;
    const L=amb*shade*tex;
    o[0]=c[0]*L*(0.6+0.4*tint[0]/255);o[1]=c[1]*L*(0.6+0.4*tint[1]/255);o[2]=c[2]*L*(0.6+0.4*tint[2]/255);
    /* distance haze, plus mist pooling in the valleys at the foot of each range */
    const pool=mist*sstep(0.35,1.3,rel)*(0.6+0.4*(N.fbm(x*0.003,y*0.012+R.off,3)*0.5+0.5));
    aerial(o,R.dist*mistD+pool*1.4,T);
  }
  function hillColour(Hh,x,y,o){
    const dy=y-Hh.ridge[x],rel=dy/(Hh.amp*4+1);
    const tex=N.fbm(x*0.012,y*0.03,4),fine=N.fbm(x*0.09,y*0.25,2);
    const s0=N.fbm(x*0.004+Hh.i*3,y*0.006,3),s1=N.fbm(x*0.004+Hh.i*3+0.01,y*0.006,3);
    const shade=0.85+cl01((s1-s0)*120*sunS*0.5+0.5)*0.3-0.3*sstep(0,1,rel);
    let c=mix3(veg[0],veg[1],cl01(0.5+tex*1.2));
    if(season==='autumn')c=mix3(c,[120,70,40],cl01(fine*0.8+0.2));
    const L=amb*(shade+fine*0.07);
    o[0]=c[0]*L*(0.72+0.28*tint[0]/255);o[1]=c[1]*L*(0.72+0.28*tint[1]/255);o[2]=c[2]*L*(0.72+0.28*tint[2]/255);
    aerial(o,Hh.dist*mistD,T);
  }
  const vis=new Int8Array(W*H).fill(-1);
  const waterY=lake?Math.round(hy+H*0.008):H;
  let yTop=H;ranges.forEach(R=>{if(R.top<yTop)yTop=R.top;});
  yTop=Math.max(0,Math.floor(yTop)-1);
  for(let y=yTop;y<H;y++){
    if(lake&&y>=waterY)break;
    for(let x=0;x<W;x++){
      let rem=1,r=0,g=0,b=0;
      for(let i=ML-1;i>=0&&rem>0.001;i--){
        const R=ranges[i],cov=cl01(y+0.5-R.ridge[x]);
        if(cov<=0)continue;
        rangeColour(R,x,y,out);
        r+=rem*cov*out[0];g+=rem*cov*out[1];b+=rem*cov*out[2];
        if(rem===1&&cov>0.5)D.a[y*W+x]=0.93-0.33*R.t;
        if(cov>=1){if(rem===1)vis[y*W+x]=i;rem=0;}else rem*=1-cov;
      }
      if(rem<1){const k=(y*W+x)*3;buf[k]=r+rem*buf[k];buf[k+1]=g+rem*buf[k+1];buf[k+2]=b+rem*buf[k+2];}
    }
    if((y&63)===0)prog(30+45*y/H);
  }
  /* the lake mirrors what is above the waterline: darker, softened, and
     broken into horizontal ripples, more so close to the viewer */
  if(lake){
    const wcol=[34,52,62];
    for(let y=waterY;y<H;y++){
      const d=(y-waterY)/(H-waterY);
      for(let x=0;x<W;x++){
        const rip=N.fbm(x*0.002,(y-waterY)*0.06/(0.04+d),2)*(1.5+d*20);
        let sy=Math.round(waterY-(y-waterY)-1+rip*0.35),sx=Math.round(x+rip*0.6);
        sy=Math.max(0,Math.min(waterY-1,sy));sx=Math.max(0,Math.min(W-1,sx));
        const s=(sy*W+sx)*3,k=(y*W+x)*3;
        const fres=0.42+0.45*(1-d);
        let r=mix(wcol[0]*T.amb,buf[s]*0.9,fres),g=mix(wcol[1]*T.amb,buf[s+1]*0.9,fres),b=mix(wcol[2]*T.amb,buf[s+2]*0.9,fres);
        const ripple=N.n2(x*0.004,y*(0.5+1.5*(1-d)));
        const streak=sstep(0.45,0.85,ripple)*0.16*(1-d*0.5);
        r+=streak*T.haze[0];g+=streak*T.haze[1];b+=streak*T.haze[2];
        if(T.glow>0&&T.el<30){
          const dx=Math.abs(x-T.sx)/(W*(0.02+0.08*d));
          const gl=sstep(0.6,0.95,ripple)*Math.exp(-dx*dx)*T.glow*0.8;
          r+=gl*T.sun[0];g+=gl*T.sun[1];b+=gl*T.sun[2];
        }
        buf[k]=r;buf[k+1]=g;buf[k+2]=b;
        D.a[y*W+x]=0.6-0.48*d;
      }
    }
  }
  for(let y=0;y<H;y++){
    for(let x=0;x<W;x++){
      for(let i=hills.length-1;i>=0;i--){
        const Hh=hills[i],cov=cl01(y+0.5-Hh.ridge[x]);
        if(cov<=0)continue;
        hillColour(Hh,x,y,out);
        const k=(y*W+x)*3;
        buf[k]=mix(buf[k],out[0],cov);buf[k+1]=mix(buf[k+1],out[1],cov);buf[k+2]=mix(buf[k+2],out[2],cov);
        if(cov>=1)vis[y*W+x]=ML+i;
        if(cov>0.5)D.a[y*W+x]=Math.max(0.03,0.42-0.4*(y-hy)/(H-hy));
        break;
      }
    }
  }
  prog(80);
  finish(buf,W,H,N,p,colMode,1);

  if(treeAmt>0){
    const g=dual(ctx,D);
    const shadeCol=(c,d)=>{const o=c.map(v=>v*T.amb);aerial(o,d*mistD,T);return rgbStr(o);};
    /* distant forest: small conifers on the nearest range's lower slopes */
    const R=ranges[ML-1];
    const far=[];
    const nFar=Math.round(treeAmt*260*(W/1200));
    for(let n=0;n<nFar;n++){
      const x=Math.floor(rng()*W),y=Math.round(R.ridge[x]+R.amp*(0.45+rng()*0.8));
      if(y<0||y>=H||vis[y*W+x]!==ML-1)continue;
      far.push([x,y]);
    }
    far.sort((a,b)=>a[1]-b[1]);
    far.forEach(([x,y])=>{
      const h=H*0.012*(0.7+0.9*(y-R.ridge[x])/(R.amp+1))*(0.7+rng()*0.6);
      g.depth=D.a[y*W+x];drawConifer(g,x,y,h,shadeCol(season==='winter'?[50,58,58]:[28,44,32],R.dist*0.9));
    });
    /* near trees on the hills, grown by branching */
    hills.forEach((Hh,hi)=>{
      const n=Math.round(treeAmt*(lake?10:12)*(W/1200));
      const xs=[];for(let k=0;k<n;k++)xs.push(Math.floor(rng()*W));
      xs.sort((a,b)=>a-b).forEach(x=>{
        const y=Math.round(Hh.ridge[x]+Hh.amp*(0.1+rng()*0.4));
        if(y<0||y>=H||vis[y*W+x]!==ML+hi)return;
        const h=H*(lake?0.1:0.12+0.06*hi)*(0.6+rng()*0.6);
        g.depth=D.a[y*W+x];
        if(season!=='winter'&&rng()<0.35){
          drawConifer(g,x,y,h*0.9,shadeCol([24,40,28],Hh.dist));
          return;
        }
        const leaf=season==='autumn'?[[92,44,22],[178,92,36],[232,160,70]]:season==='spring'?[[48,74,34],[104,146,62],[170,206,110]]:[[30,50,28],[64,98,46],[128,160,80]];
        growTree(g,x,y,h,{depth:6,trunk:0.32,spread:0.5,fork3:0.3,clump:0.07,side:T.side,
          bark:shadeCol([48,38,30],Hh.dist),
          leaf:season==='winter'?null:shadeCol(leaf[1],Hh.dist),
          leafDark:shadeCol(leaf[0],Hh.dist),
          leafLit:shadeCol(mix3(leaf[2],T.sun,0.25),Hh.dist)});
      });
    });
    /* grass at the very front */
    const Hn=hills[hills.length-1];
    const nG=Math.round(W*2.2);
    for(let n=0;n<nG;n++){
      const x=rng()*W,y=Hn.ridge[Math.floor(x)]+rng()*(H-Hn.ridge[Math.floor(x)]);
      const t=(y-Hn.ridge[Math.floor(x)])/(H-Hn.ridge[Math.floor(x)]+1);
      const len=H*(0.006+0.03*t*t)*(0.5+rng());
      const gc=season==='winter'?[[120,112,92],[168,156,124]]:veg;
      const c=mix3(gc[0],gc[1],rng()).map(v=>v*T.amb*(0.7+rng()*0.6));
      ctx.strokeStyle=rgbStr(c,0.8);ctx.lineWidth=0.6+t*1.6;
      ctx.beginPath();ctx.moveTo(x,y);ctx.quadraticCurveTo(x+(rng()-0.5)*len*0.4,y-len*0.6,x+(rng()-0.3)*len*0.5,y-len);ctx.stroke();
    }
  }
  D.publish();
  prog(100);
  info('Landscape: '+time+', '+season+', '+ML+' ranges'+(lake?', lake':''));
}

/* ════════════════════════ 2. Seascape ════════════════════════ */
/* The sea is a plane seen in perspective. Its surface is several wave
   trains added together, each a travelling sine with its own direction
   and length, plus a fine chop; waves too small to see at a distance fade
   out. Each pixel reflects the sky in the mirror direction of the local
   surface, more strongly at shallow angles (Fresnel), shows the deep
   water colour otherwise, glitters where it mirrors the sun, and turns to
   foam on steep crests when the wind is up. */
function seascape(W,H,p){
  const time=sel('ss_t',TIMES),wind=num('ss_w',40)/100,coast=sel('ss_c',['headland','open sea','beach']);
  const cover=num('ss_cl',35)/100,hazeAmt=num('ss_h',30)/100,colMode=sel('ss_cm',['natural','palette']);
  const N=makeNoise();
  const sunX=0.25+rng()*0.5;
  const hy=Math.round(H*0.46);
  const T=lightFor(time,W,H,hy,sunX);
  const buf=new Float32Array(W*H*3),D=new DepthMap(W,H);
  prog(10);
  paintSky(buf,W,H,hy,hy+1,T,N,cover,cover>0.65?'strato':'cumulus',1);
  prog(30);
  const F=W*0.95,cam=1;
  /* wave trains: mostly rolling toward the viewer */
  const waves=[];
  const baseDir=(rng()-0.5)*0.8;
  for(let k=0;k<7;k++){
    const ang=baseDir+(rng()-0.5)*1.1,lam=0.35*Math.pow(1.75,k)*(0.8+rng()*0.4);
    const fr=6.2832/lam;
    waves.push({kx:Math.sin(ang)*fr,kz:Math.cos(ang)*fr,a:lam*0.035*(0.35+wind*1.1),ph:rng()*6.2832,fr});
  }
  const sunEl=Math.max(-0.05,T.el*Math.PI/180),sAz=(T.sx-W/2)/F;
  const sun=[sAz*Math.cos(sunEl),Math.sin(sunEl),Math.cos(sunEl)];
  {const l=Math.hypot(sun[0],sun[1],sun[2]);sun[0]/=l;sun[1]/=l;sun[2]/=l;}
  const deep=[8,34,52],shallow=[24,86,96];
  /* headland: a ridge entering from one side, thinning toward the horizon */
  const hlSide=sunX>0.5?-1:1,hl=new Float32Array(W).fill(H);
  if(coast==='headland'){
    for(let x=0;x<W;x++){
      const u=hlSide<0?x/W:1-x/W; /* 0 at the headland's side */
      const prof=sstep(0.62,0.0,u)*(0.6+0.4*(N.ridged(x*0.004,3.3,4)));
      hl[x]=hy-H*0.17*prof+1;
    }
  }
  const shoreY=coast==='beach'?H*0.8:H*2;
  const out=[0,0,0];
  for(let y=hy;y<H;y++){
    const dy=(y-hy+0.6)/F,z=cam/dy;
    const foot=z/F*8;
    for(let x=0;x<W;x++){
      const X=(x-W/2)/F*z,Z=z;
      let h=0,hx=0,hz=0;
      for(let k=0;k<waves.length;k++){
        const w=waves[k],att=Math.exp(-Math.pow(w.fr*foot*0.15,2));
        if(att<0.01)continue;
        const ph=w.kx*X+w.kz*Z+w.ph,s=Math.sin(ph),c=Math.cos(ph),a=w.a*att;
        /* sharpen crests a little, as real waves do */
        h+=a*(s+0.25*s*s);hx+=a*c*w.kx*(1+0.5*s);hz+=a*c*w.kz*(1+0.5*s);
      }
      const chopAtt=Math.exp(-foot*4);
      if(chopAtt>0.02){
        const cx=N.fbm(X*3.1,Z*3.1,2),cz=N.fbm(X*3.1+5.2,Z*3.1+1.3,2);
        hx+=cx*0.25*(0.3+wind)*chopAtt;hz+=cz*0.25*(0.3+wind)*chopAtt;
      }
      let nx=-hx,ny=1,nz=-hz;const nl=Math.hypot(nx,ny,nz);nx/=nl;ny/=nl;nz/=nl;
      let vx=X,vy=-cam,vz=Z;const vl=Math.hypot(vx,vy,vz);vx/=vl;vy/=vl;vz/=vl;
      const dn=vx*nx+vy*ny+vz*nz;
      let rx=vx-2*dn*nx,ry=vy-2*dn*ny,rz=vz-2*dn*nz;
      if(ry<0.002)ry=0.002;
      const cosT=Math.max(0,-dn),fres=0.02+0.98*Math.pow(1-cosT,5);
      /* look up the sky (clouds included) in the reflected direction */
      const sy=Math.max(0,Math.min(hy-1,Math.round(hy-ry/rz*F))),sx=Math.max(0,Math.min(W-1,Math.round(W/2+rx/rz*F)));
      const s=(sy*W+sx)*3;
      const crest=cl01(h/(0.06+wind*0.1)+0.5);
      let r=mix(deep[0],shallow[0],crest*0.6)*T.amb,g=mix(deep[1],shallow[1],crest*0.6)*T.amb,b=mix(deep[2],shallow[2],crest*0.6)*T.amb;
      r=mix(r,buf[s],fres);g=mix(g,buf[s+1],fres);b=mix(b,buf[s+2],fres);
      /* the sun's glitter path */
      if(T.el>-2){
        const sp=Math.max(0,rx*sun[0]+ry*sun[1]+rz*sun[2]);
        const gl=Math.pow(sp,900)*6+Math.pow(sp,90)*0.35;
        r+=T.sun[0]*gl*T.glow*1.3;g+=T.sun[1]*gl*T.glow*1.3;b+=T.sun[2]*gl*T.glow*1.3;
      }
      if(T.night){const mg=Math.pow(Math.max(0,rx*sun[0]+ry*0.25+rz*sun[2]),400)*1.5;r+=mg*200;g+=mg*210;b+=mg*230;}
      /* whitecaps on steep crests */
      const slope=Math.hypot(hx,hz);
      const foamN=N.fbm(X*1.8,Z*1.8,3)*0.5+0.5;
      let foam=wind>0.15?sstep(0.55,0.95,slope*(0.6+wind)*foamN*1.4)*sstep(0.5,0.9,crest)*chopAtt:0;
      let fc=mix3(T.shd,T.lit,0.75);
      r=mix(r,fc[0]*T.amb*1.05,foam);g=mix(g,fc[1]*T.amb*1.05,foam);b=mix(b,fc[2]*T.amb*1.05,foam);
      out[0]=r;out[1]=g;out[2]=b;
      aerial(out,Math.min(4,z*0.012*(0.3+hazeAmt*2.4)),T);
      const k=(y*W+x)*3;buf[k]=out[0];buf[k+1]=out[1];buf[k+2]=out[2];
      D.a[y*W+x]=depthOf(z*2);
    }
    if((y&63)===0)prog(30+50*(y-hy)/(H-hy));
  }
  /* headland rock and its surf */
  if(coast==='headland'){
    for(let y=0;y<H;y++)for(let x=0;x<W;x++){
      const top=hl[x];if(y<top-1)continue;
      const u=hlSide<0?x/W:1-x/W;
      const base=hy+H*0.02*(1-u)+N.fbm(x*0.01,7,2)*H*0.01;
      if(y>base)continue;
      const cov=cl01(y+0.5-top);
      const rel=(y-top)/(base-top+1);
      const lit=cl01(0.5+N.fbm(x*0.02,y*0.02,4)*0.9+hlSide*-T.side*0.2);
      const grass=sstep(0.25,0.05,rel)*(season0()?1:1);
      let c=mix3([52,50,54],[128,118,104],lit);
      c=mix3(c,[70,96,52],grass*0.8);
      out[0]=c[0]*T.amb;out[1]=c[1]*T.amb;out[2]=c[2]*T.amb;
      aerial(out,0.35+u*1.2*(0.4+hazeAmt),T);
      const surf=sstep(0.82,1.0,rel+N.fbm(x*0.05,y*0.05,2)*0.15);
      const fc=mix3(T.shd,T.lit,0.8);
      out[0]=mix(out[0],fc[0]*T.amb,surf);out[1]=mix(out[1],fc[1]*T.amb,surf);out[2]=mix(out[2],fc[2]*T.amb,surf);
      const k=(y*W+x)*3;buf[k]=mix(buf[k],out[0],cov);buf[k+1]=mix(buf[k+1],out[1],cov);buf[k+2]=mix(buf[k+2],out[2],cov);
      if(cov>0.5)D.a[y*W+x]=0.78+0.12*u;
    }
  }
  /* beach: wet sand mirrors the sky, then dry sand; lines of surf */
  if(coast==='beach'){
    for(let y=Math.floor(shoreY-H*0.06);y<H;y++)for(let x=0;x<W;x++){
      const edge=shoreY+N.fbm(x*0.004,1.7,3)*H*0.03;
      const k=(y*W+x)*3;
      const foamBand=Math.exp(-Math.pow((y-edge)/(H*0.008),2))*(0.6+0.4*N.fbm(x*0.03,y*0.1,2));
      const surf2=Math.exp(-Math.pow((y-edge+H*0.035+N.fbm(x*0.006,3,2)*H*0.01)/(H*0.005),2))*0.7;
      if(y>edge){
        const d=(y-edge)/(H-edge);
        const wet=sstep(0.35,0.0,d);
        const sand=mix3([196,170,130],[214,192,150],cl01(0.5+N.fbm(x*0.05,y*0.08,3)));
        let c=sand.map(v=>v*T.amb*(0.85+0.15*T.sun[0]/255));
        const sy=Math.max(0,Math.min(hy-1,Math.round(hy-(y-edge)*0.9)));
        const s=(sy*W+x)*3;
        c=mix3(c.map(v=>v*0.7),[buf[s],buf[s+1],buf[s+2]],wet*0.55);
        buf[k]=c[0];buf[k+1]=c[1];buf[k+2]=c[2];
      }
      const fa=cl01(foamBand+surf2);
      if(fa>0.01){const fc=mix3(T.shd,T.lit,0.85).map(v=>v*T.amb*1.05);buf[k]=mix(buf[k],fc[0],fa);buf[k+1]=mix(buf[k+1],fc[1],fa);buf[k+2]=mix(buf[k+2],fc[2],fa);}
    }
  }
  function season0(){return true;}
  prog(90);
  finish(buf,W,H,N,p,colMode,1);
  D.publish();
  prog(100);
  info('Seascape: '+time+', wind '+Math.round(wind*100)+'%, '+coast);
}

/* ════════════════════════ 3. Skyscape ════════════════════════ */
/* Mostly sky over a low strip of land or sea. Clouds as in the other
   scenes; light rays are found by walking from each pixel toward the sun
   and counting how much cloud is in the way, so beams appear exactly
   where gaps in the cloud let the sun through. */
function skyscape(W,H,p){
  const type=sel('sk_y',['cumulus','stratocumulus','cirrus','storm','mixed']);
  const time=sel('sk_t',TIMES),cover=num('sk_c',55)/100,rays=num('sk_r',40)/100;
  const land=sel('sk_l',['fields','hills','sea','none']),colMode=sel('sk_cm',['natural','palette']);
  const N=makeNoise();
  const sunX=0.25+rng()*0.5;
  const hy=Math.round(H*(land==='none'?1.0:0.84));
  const T=lightFor(time,W,H,hy,sunX);
  /* lift the sun into the frame for low-sun times so rays have a source */
  if(T.el<30&&T.el>-3)T.sy=hy-(Math.max(1,T.el)/30)*hy*0.6-hy*0.12;
  const buf=new Float32Array(W*H*3),D=new DepthMap(W,H);
  prog(10);
  const tmap={cumulus:'cumulus',stratocumulus:'strato',cirrus:'cirrus',storm:'storm',mixed:'cumulus'};
  const puffy=type==='cumulus'||type==='storm'||type==='mixed';
  if(type==='storm'){T.zen=T.zen.map(v=>v*0.62);T.hor=mix3(T.hor,T.shd,0.35);T.haze=mix3(T.haze,T.shd,0.3);}
  const Fc=paintSky(buf,W,H,hy,H,T,N,puffy?(type==='mixed'?0:cover*0.25):cover,puffy?'cirrus':tmap[type],0.8);
  if(type==='mixed'){
    const N2=makeNoise();
    const Fh=cloudField(N2,T,W,H,hy,Math.min(1,cover*0.8),'cirrus',0.6),c=[0,0,0,0];
    for(let y=0;y<hy;y++)for(let x=0;x<W;x++){cloudAt(Fh,x,y,c);if(c[3]>0.001){const k=(y*W+x)*3,a=c[3]*0.7*(1-0.0);buf[k]=mix(buf[k],c[0],a);buf[k+1]=mix(buf[k+1],c[1],a);buf[k+2]=mix(buf[k+2],c[2],a);}}
  }
  prog(55);
  /* heaped clouds are painted puff by puff, after the sky and land */
  let puffCanvas=null;
  if(puffy){puffCanvas=paintCumulus(W,H,hy,T,N,cover,type==='storm');}
  /* crepuscular rays */
  if(rays>0&&!T.night&&!puffy){
    const steps=28,c=[0,0,0,0];
    const st=2,rw=Math.ceil(W/st),rh=Math.ceil(hy/st),R=new Float32Array(rw*rh);
    for(let j=0;j<rh;j++)for(let i=0;i<rw;i++){
      const px=i*st,py=j*st;let sum=0;
      for(let s=1;s<=steps;s++){
        const t=s/steps,qx=px+(T.sx-px)*t,qy=py+(T.sy-py)*t;
        if(qy<0||qy>=hy||qx<0||qx>=W){sum+=1;continue;}
        cloudAt(Fc,qx,qy,c);sum+=1-c[3];
      }
      R[j*rw+i]=sum/steps;
    }
    for(let y=0;y<hy;y++)for(let x=0;x<W;x++){
      const i=Math.min(rw-1,Math.floor(x/st)),j=Math.min(rh-1,Math.floor(y/st));
      const tr=R[j*rw+i];
      const d=Math.hypot(x-T.sx,y-T.sy)/W;
      const beam=Math.pow(tr,3)*Math.exp(-d*1.6)*rays*0.55*T.glow;
      const k=(y*W+x)*3;buf[k]+=T.sun[0]*beam;buf[k+1]+=T.sun[1]*beam;buf[k+2]+=T.sun[2]*beam*0.9;
    }
  }
  prog(70);
  /* the land: backlit and hazed, so it reads as a dark band with soft detail */
  if(land!=='none'){
    const top=new Float32Array(W);
    for(let x=0;x<W;x++){
      top[x]=land==='hills'?hy-H*0.05*(N.fbm(x*0.0025,9,4)*0.5+0.5)-H*0.01:land==='sea'?hy:hy-H*0.008*(N.fbm(x*0.01,9,3)*0.5+0.5);
    }
    const o=[0,0,0];
    for(let y=0;y<H;y++)for(let x=0;x<W;x++){
      const cov=cl01(y+0.5-top[x]);if(cov<=0)continue;
      const d=(y-hy)/(H-hy+1);
      if(land==='sea'){
        const sy=Math.max(0,Math.min(hy-1,Math.round(hy-(y-hy)*2.2+N.fbm(x*0.01,y*0.3,2)*6))),s=(sy*W+x)*3;
        o[0]=buf[s]*0.6+8;o[1]=buf[s+1]*0.62+16;o[2]=buf[s+2]*0.66+24;
      } else {
        /* fields: strips running to the horizon, hedges between them */
        const u=(x-W/2)/(d+0.04)*0.0025;
        const strip=N.fbm(u,d*6,2),hedge=sstep(0.82,0.95,Math.abs(Math.sin(u*9+N.fbm(u,d,2)*2)));
        let c=mix3([46,62,34],[92,104,52],cl01(0.5+strip));
        c=mix3(c,[22,30,20],hedge*0.8);
        const L=T.amb*(0.55+0.45*d);
        o[0]=c[0]*L;o[1]=c[1]*L;o[2]=c[2]*L;
        aerial(o,(1-d)*1.2,T);
      }
      const k=(y*W+x)*3;buf[k]=mix(buf[k],o[0],cov);buf[k+1]=mix(buf[k+1],o[1],cov);buf[k+2]=mix(buf[k+2],o[2],cov);
      if(cov>0.5)D.a[y*W+x]=0.95-0.55*d;
    }
  }
  prog(90);
  finish(buf,W,H,N,p,colMode==='palette'&&!puffy?'palette':'natural',1);
  if(puffCanvas){
    ctx.drawImage(puffCanvas,0,0);
    if(rays>0&&!T.night)drawRays(W,hy,T,puffCanvas,rays);
    if(colMode==='palette'){
      const img=ctx.getImageData(0,0,W,H),d=img.data,b2=new Float32Array(W*H*3);
      for(let i=0;i<W*H;i++){b2[i*3]=d[i*4];b2[i*3+1]=d[i*4+1];b2[i*3+2]=d[i*4+2];}
      finish(b2,W,H,N,p,'palette',0);
    }
  }
  D.publish();
  prog(100);
  info('Skyscape: '+type+', '+time+', cover '+Math.round(cover*100)+'%');
}

/* Cumulus as a painter builds it: a flat base where the air reaches its
   dew point, and rounded puffs heaped above it, each lit on the side
   toward the sun and shadowed underneath. Clouds low over the horizon are
   further away, so they are smaller, flatter and hazier. */
function paintCumulus(W,H,hy,T,N,cover,storm){
  const c=document.createElement('canvas');c.width=W;c.height=H;
  const g=c.getContext('2d');
  const n=storm?1+Math.round(cover*2):Math.round(3+cover*14);
  const clouds=[];
  for(let i=0;i<n;i++){
    const alt=storm?0.18+rng()*0.12:Math.pow(rng(),1.3)*0.85+0.04;
    clouds.push({alt,x:storm?W*(0.2+0.6*rng()):rng()*W*1.2-W*0.1});
  }
  clouds.sort((a,b)=>a.alt-b.alt);
  const one=document.createElement('canvas'),og=one.getContext('2d');
  clouds.forEach(cl=>{
    const s=0.25+cl.alt*1.1;
    const w=storm?W*(0.45+rng()*0.3):W*0.22*s*(0.6+rng()*0.8),h=storm?Math.min(hy*0.9,w*1.05):w*(0.38+rng()*0.25);
    const baseY=hy-cl.alt*hy*0.82;
    const haze=cl01(1-cl.alt*1.6)*(storm?0.3:0.7);
    const lit=mix3(storm?mix3(T.lit,T.shd,0.25):T.lit,T.haze,haze),shd=mix3(storm?T.shd.map(v=>v*0.5):T.shd,T.haze,haze*0.8);
    const toSun=Math.atan2(T.sy-baseY,T.sx-cl.x);
    const lx=Math.cos(toSun),ly=Math.sin(toSun);
    /* each cloud is painted on its own sheet, then laid on the sky */
    const bx=Math.floor(cl.x-w),by=Math.floor(baseY-h*1.35),bw=Math.ceil(w*2),bh=Math.ceil(h*1.45);
    if(bw<4||bh<4)return;
    one.width=bw;one.height=bh;og.setTransform(1,0,0,1,-bx,-by);
    const np=Math.round(22+w/W*(storm?220:110));
    const puffs=[];
    for(let k=0;k<np;k++){
      const t=Math.pow(rng(),0.85);
      /* a storm cell is a tall column that spreads into a flat anvil at the top */
      const spread=storm?(t>0.8?0.5:0.13+0.05*t):0.2*(1-t*0.45);
      const px=cl.x+gauss()*w*spread,py=baseY-h*t*(0.85+rng()*0.2);
      const pr=w*(storm?0.06+0.08*rng():0.05+0.1*rng())*(storm&&t>0.8?0.7:1-t*0.4);
      puffs.push([px,py,pr]);
    }
    /* 1: the silhouette, soft at the edges and flat along the base */
    puffs.forEach(([px,py,pr])=>{
      const grd=og.createRadialGradient(px,py,pr*0.55,px,py,pr);
      grd.addColorStop(0,'rgba(0,0,0,1)');grd.addColorStop(1,'rgba(0,0,0,0)');
      og.fillStyle=grd;og.beginPath();og.arc(px,py,pr,0,Math.PI*2);og.fill();
    });
    og.globalCompositeOperation='destination-in';
    const cut=og.createLinearGradient(0,baseY-h*0.05,0,baseY+h*0.03);
    cut.addColorStop(0,'rgba(0,0,0,1)');cut.addColorStop(1,'rgba(0,0,0,0)');
    og.fillStyle=cut;og.fillRect(bx,by,bw,bh);
    /* 2: one light across the whole mass: lit toward the sun and on top, dark at the base */
    og.globalCompositeOperation='source-atop';
    const shade=og.createLinearGradient(cl.x+lx*w*0.5,baseY-h+ly*h*0.3,cl.x-lx*w*0.3,baseY);
    shade.addColorStop(0,rgbStr(mix3(lit,[255,255,255],0.1)));
    shade.addColorStop(0.55,rgbStr(mix3(lit,shd,0.45)));
    shade.addColorStop(1,rgbStr(shd));
    og.fillStyle=shade;og.fillRect(bx,by,bw,bh);
    const base=og.createLinearGradient(0,baseY-h*0.3,0,baseY);
    base.addColorStop(0,rgbStr(shd,0));base.addColorStop(1,rgbStr(shd.map(v=>v*0.82),0.85));
    og.fillStyle=base;og.fillRect(bx,by,bw,bh);
    /* 3: billows, as soft highlights on the sun side of the puffs */
    puffs.forEach(([px,py,pr])=>{
      const hx=px+lx*pr*0.35,hy2=py+ly*pr*0.35-pr*0.15;
      const grd=og.createRadialGradient(hx,hy2,0,hx,hy2,pr*0.95);
      const up=cl01((baseY-py)/h);
      grd.addColorStop(0,rgbStr(mix3(lit,[255,255,255],0.15),(storm?0.1:0.22)+(storm?0.12:0.22)*up));grd.addColorStop(1,rgbStr(lit,0));
      og.fillStyle=grd;og.beginPath();og.arc(hx,hy2,pr*0.95,0,Math.PI*2);og.fill();
      const sx=px-lx*pr*0.4,sy=py-ly*pr*0.4+pr*0.2;
      const gs=og.createRadialGradient(sx,sy,0,sx,sy,pr*0.8);
      gs.addColorStop(0,rgbStr(shd,0.18));gs.addColorStop(1,rgbStr(shd,0));
      og.fillStyle=gs;og.beginPath();og.arc(sx,sy,pr*0.8,0,Math.PI*2);og.fill();
    });
    /* rim light where the sun is behind the cloud */
    if(T.glow>0){
      const near=Math.exp(-Math.hypot(T.sx-cl.x,T.sy-baseY+h*0.5)/(W*0.25));
      if(near>0.05){og.fillStyle=rgbStr(T.sun,0.3*near*T.glow);og.fillRect(bx,by,bw,bh);}
    }
    og.globalCompositeOperation='source-over';og.setTransform(1,0,0,1,0,0);
    g.drawImage(one,bx,by);
    /* rain shafts falling from a storm's base */
    if(storm){
      g.save();
      for(let k=0;k<Math.round(w/3);k++){
        const x0=cl.x+gauss()*w*0.15,len=(hy-baseY)*(0.8+rng()*0.5);
        g.strokeStyle=rgbStr(shd.map(v=>v*0.9),0.05+rng()*0.06);g.lineWidth=1+rng()*2;
        g.beginPath();g.moveTo(x0,baseY);g.lineTo(x0-len*0.12,baseY+len);g.stroke();
      }
      g.restore();
    }
  });
  return c;
}
/* crepuscular rays: from each pixel, walk toward the sun and count how
   much cloud is in the way; open lines of sight become beams */
function drawRays(W,hy,T,cloudCanvas,amt){
  const st=3,rw=Math.ceil(W/st),rh=Math.ceil(hy/st);
  const small=document.createElement('canvas');small.width=rw;small.height=rh;
  const sg=small.getContext('2d',{willReadFrequently:true});sg.drawImage(cloudCanvas,0,0,W,hy,0,0,rw,rh);
  const A=sg.getImageData(0,0,rw,rh).data;
  const sx=T.sx/st,sy=Math.min(T.sy,hy-1)/st,steps=32;
  const out=sg.createImageData(rw,rh),o=out.data;
  for(let j=0;j<rh;j++)for(let i=0;i<rw;i++){
    let sum=0;
    for(let s=1;s<=steps;s++){
      const t=s/steps,qx=Math.round(i+(sx-i)*t),qy=Math.round(j+(sy-j)*t);
      if(qx<0||qy<0||qx>=rw||qy>=rh){sum+=1;continue;}
      sum+=1-A[(qy*rw+qx)*4+3]/255;
    }
    const tr=sum/steps,d=Math.hypot(i-sx,j-sy)*st/W;
    const beam=Math.pow(tr,4)*Math.exp(-d*1.4)*amt*0.6*T.glow*(1-A[(j*rw+i)*4+3]/255*0.7);
    const k=(j*rw+i)*4;o[k]=T.sun[0];o[k+1]=T.sun[1];o[k+2]=T.sun[2]*0.9;o[k+3]=Math.min(255,beam*255);
  }
  sg.putImageData(out,0,0);
  ctx.save();ctx.globalCompositeOperation='screen';ctx.imageSmoothingQuality='high';ctx.drawImage(small,0,0,rw,rh,0,0,W,hy);ctx.restore();
}

/* ════════════════════════ 4. Woodland ════════════════════════ */
/* Looking into a wood. Trunks are drawn from far to near, and after each
   depth a thin veil of mist is laid over everything so far, the way a
   painter builds depth: the distant trunks are pale and blue-grey, the
   near ones dark and detailed. Canopy, path and light shafts follow. */
function woodland(W,H,p){
  const season=sel('wd_s',SEASONS),time=sel('wd_t',['morning','midday','afternoon','golden hour','dusk']);
  const dens=num('wd_d',55)/100,mist=num('wd_m',50)/100,shafts=num('wd_r',50)/100;
  const path=sel('wd_p',['path','no path'])==='path',colMode=sel('wd_cm',['natural','palette']);
  const N=makeNoise();
  const sunX=0.2+rng()*0.6;
  const hy=Math.round(H*0.58);
  const T=lightFor(time,W,H,hy,sunX);
  const D=new DepthMap(W,H),g=dual(ctx,D);
  const leaf={summer:[[26,48,26],[60,96,44],[150,180,90]],spring:[[46,76,34],[104,150,64],[190,220,120]],
    autumn:[[90,40,20],[184,96,34],[236,170,70]],winter:[[60,60,62],[110,108,104],[200,200,206]]}[season];
  const mistCol=mix3(T.haze,[236,238,232],0.35).map(v=>v*Math.min(1,T.amb+0.15));
  /* background: light filtering through, then the forest floor */
  const buf=new Float32Array(W*H*3);
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){
    const k=(y*W+x)*3;
    let c;
    if(y<hy){
      const t=y/hy,glow=Math.exp(-Math.pow((x-sunX*W)/(W*0.35),2))*0.25;
      c=mix3(mix3(leaf[1],mistCol,0.55),mistCol,t*0.8+glow);
    } else {
      const d=(y-hy)/(H-hy);
      const floor=season==='winter'?[[200,202,210],[236,238,244]]:season==='autumn'?[[96,56,30],[150,92,44]]:[[58,52,36],[92,84,56]];
      c=mix3(floor[0],floor[1],cl01(0.5+N.fbm(x*0.01,y*0.02,4)));
      c=mix3(c,mistCol,(1-d)*0.75*(0.4+mist*0.6));
      c=c.map(v=>v*(0.75+0.25*(1-d)));
    }
    buf[k]=c[0];buf[k+1]=c[1];buf[k+2]=c[2];
    D.a[y*W+x]=y<hy?0.97:0.95-0.92*(y-hy)/(H-hy);
  }
  finish(buf,W,H,N,p,'natural',0.6);
  prog(30);
  /* leaf litter or snow crust on the floor, smaller toward the distance */
  {
    const nL=Math.round(9000*(W/1200)),lit=season==='winter'?[[214,216,224],[244,246,250]]:season==='autumn'?[[120,56,24],[214,128,48]]:[[70,60,36],[120,104,60]];
    for(let i=0;i<nL;i++){
      const d=Math.sqrt(rng()),y=hy+(H-hy)*d,x=rng()*W,r=W*(0.0008+0.006*d*d)*(0.6+rng()*0.8);
      const c=mix3(lit[0],lit[1],rng()).map(v=>v*T.amb*(0.7+0.5*rng()));
      const o=c.slice();aerial(o,(1-d)*(0.6+mist*1.2),T);
      ctx.fillStyle=rgbStr(o,0.8);ctx.beginPath();ctx.ellipse(x,y,r,r*0.45,rng()*3,0,Math.PI*2);ctx.fill();
    }
  }
  /* a path winding to a vanishing point */
  if(path){
    const vx=W*(0.35+rng()*0.3);
    ctx.save();
    const pathCol=season==='winter'?[214,216,224]:[150,128,92];
    for(let y=hy;y<H;y+=2){
      const d=(y-hy)/(H-hy);
      const cx=vx+Math.sin(d*3+1)*W*0.05*d+(d*d)*(W*0.5-vx)*0.6;
      const half=W*(0.01+0.22*d*d);
      const c=mix3(pathCol,mistCol,(1-d)*0.7*(0.4+mist*0.6));
      ctx.fillStyle=rgbStr(c.map(v=>v*T.amb*1.1),0.85);
      ctx.fillRect(cx-half,y,half*2,2.5);
    }
    ctx.restore();
  }
  /* trunks by depth */
  const layers=7;
  const count=Math.round((18+dens*40)*(W/1200));
  for(let L=0;L<layers;L++){
    const d=L/(layers-1); /* 0 far .. 1 near */
    g.depth=0.93-0.88*d;
    const nT=Math.max(1,Math.round(count*(1-d*0.75)/layers*1.6));
    const barkBase=season==='winter'?[70,66,62]:[52,44,36];
    for(let i=0;i<nT;i++){
      const x=rng()*W,wid=W*(0.004+0.05*d*d)*(0.6+rng()*0.8);
      const baseY=hy+(H-hy)*(0.02+0.9*d*d)*(0.8+rng()*0.3);
      const lean=(rng()-0.5)*0.06;
      const top=-H*0.05;
      const lit=T.side;
      const grd=g.createLinearGradient(x-wid/2,0,x+wid/2,0);
      const dark=barkBase.map(v=>v*0.55*T.amb),light=mix3(barkBase,T.sun,0.25).map(v=>v*1.3*T.amb);
      grd.addColorStop(0,rgbStr(lit<0?light:dark));grd.addColorStop(0.55,rgbStr(mix3(dark,light,0.5)));grd.addColorStop(1,rgbStr(lit<0?dark:light));
      g.fillStyle=grd;
      g.beginPath();
      const bend=(rng()-0.5)*wid*2;
      g.moveTo(x-wid*0.62,baseY);
      g.quadraticCurveTo(x-wid*0.5+bend+lean*H,(baseY+top)/2,x-wid*0.4+lean*H*2,top);
      g.lineTo(x+wid*0.4+lean*H*2,top);
      g.quadraticCurveTo(x+wid*0.5+bend+lean*H,(baseY+top)/2,x+wid*0.62,baseY);
      g.closePath();g.fill();
      /* bark: vertical furrows on the nearer trunks */
      if(d>0.45){
        g.strokeStyle=rgbStr(dark.map(v=>v*0.7),0.45);
        g.lineWidth=Math.max(0.6,wid*0.025);
        for(let f=0;f<Math.round(wid/3);f++){
          const fx=x+(rng()-0.5)*wid*0.8,y0=top+rng()*(baseY-top),len=H*(0.02+rng()*0.08);
          g.beginPath();g.moveTo(fx,y0);g.lineTo(fx+(rng()-0.5)*2,y0+len);g.stroke();
        }
      }
      /* a few side branches on near trunks */
      if(d>0.6&&season!=='winter'){
        for(let b=0;b<2;b++){
          const by=hy*(0.1+rng()*0.5),dir=rng()<0.5?-1:1;
          g.strokeStyle=rgbStr(dark);g.lineWidth=wid*0.12;
          g.beginPath();g.moveTo(x,by);g.quadraticCurveTo(x+dir*wid*1.5,by-H*0.03,x+dir*wid*3,by-H*0.08);g.stroke();
        }
      }
    }
    /* undergrowth for this depth */
    const nU=Math.round(40*d*(W/1200)*(season==='winter'?0.4:1));
    const fern=season==='autumn'?[[110,70,30],[170,110,50]]:season==='winter'?[[120,110,90],[160,150,120]]:[leaf[0],leaf[1]];
    for(let u=0;u<nU;u++){
      const ux=rng()*W,uy=hy+(H-hy)*(0.05+0.95*d*d)*(0.8+rng()*0.3),r=W*(0.006+0.04*d*d);
      /* a fern: a few arching fronds, each with leaflets along it */
      const fronds=3+Math.floor(rng()*4);
      for(let f=0;f<fronds;f++){
        const ang=-Math.PI/2+(f-(fronds-1)/2)*0.45+(rng()-0.5)*0.3,len=r*(1.2+rng()*0.8);
        const c=mix3(fern[0],fern[1],rng()).map(v=>v*T.amb*(0.75+0.4*rng()));
        g.strokeStyle=rgbStr(c,0.9);g.lineWidth=Math.max(0.5,r*0.03);
        const ex=ux+Math.cos(ang)*len,ey=uy+Math.sin(ang)*len*0.8,mx=ux+Math.cos(ang)*len*0.5,my=uy+Math.sin(ang)*len*0.5-len*0.15;
        g.beginPath();g.moveTo(ux,uy);g.quadraticCurveTo(mx,my,ex,ey);g.stroke();
        const nl=8;
        for(let q=1;q<nl;q++){
          const t=q/nl,px=(1-t)*(1-t)*ux+2*(1-t)*t*mx+t*t*ex,py=(1-t)*(1-t)*uy+2*(1-t)*t*my+t*t*ey,ll=len*0.16*(1-t*0.7);
          g.beginPath();g.moveTo(px,py);g.lineTo(px+Math.cos(ang-1.2)*ll,py+Math.sin(ang-1.2)*ll);g.moveTo(px,py);g.lineTo(px+Math.cos(ang+1.2)*ll,py+Math.sin(ang+1.2)*ll);g.stroke();
        }
      }
    }
    /* the mist veil between this depth and the next */
    if(L<layers-1){
      /* ground nearer than this depth stays clear of its veil */
      const gy=hy+(H-hy)*(0.02+0.9*d*d)*1.12,a=(0.1+mist*0.22)*(1-d*0.6);
      const grd=g.createLinearGradient(0,gy,0,gy+H*0.06);
      grd.addColorStop(0,rgbStr(mistCol,a));grd.addColorStop(1,rgbStr(mistCol,0));
      ctx.fillStyle=grd;ctx.fillRect(0,0,W,H);
    }
    prog(30+50*(L+1)/layers);
  }
  /* canopy: leaf masses across the top, sunlit where the light comes in */
  if(season!=='winter'||rng()<1){
    g.depth=0.45;
    const nClump=Math.round((60+dens*80)*(W/1200));
    for(let i=0;i<nClump;i++){
      const cx=rng()*W,cy=rng()*hy*0.38*(rng()<0.75?1:1.7),cr=W*(0.02+rng()*0.05);
      const nearSun=Math.exp(-Math.pow((cx-sunX*W)/(W*0.3),2));
      const nLeaf=season==='winter'?6:40;
      for(let q=0;q<nLeaf;q++){
        const a=rng()*Math.PI*2,rr=cr*Math.sqrt(rng()),x=cx+Math.cos(a)*rr,y=cy+Math.sin(a)*rr*0.7;
        /* leaves on the sunward top of a clump are lit; underneath stay dark */
        const up=cl01(0.5-(y-cy)/(cr*1.4)+T.side*(x-cx)/(cr*3));
        const c=up>0.7?mix3(leaf[2],T.sun,0.3):up>0.35?leaf[1]:leaf[0];
        const r=W*(0.0025+rng()*0.004);
        g.fillStyle=rgbStr(c.map(v=>v*T.amb*(0.8+nearSun*0.4)),season==='winter'?0.3:0.9);
        g.beginPath();g.ellipse(x,y,r,r*0.55,rng()*3,0,Math.PI*2);g.fill();
      }
    }
  }
  /* light shafts through the canopy toward the floor */
  if(shafts>0){
    ctx.save();ctx.globalCompositeOperation='screen';
    const nS=4+Math.floor(rng()*5);
    for(let s=0;s<nS;s++){
      const x0=sunX*W+(rng()-0.5)*W*0.5,w0=W*(0.01+rng()*0.03);
      const x1=x0+T.side*-W*(0.15+rng()*0.15),w1=w0*3;
      const grd=g.createLinearGradient(x0,0,x1,H);
      const c=mix3(T.sun,[255,255,240],0.4);
      grd.addColorStop(0,rgbStr(c,0.0));grd.addColorStop(0.25,rgbStr(c,0.22*shafts*(0.5+mist*0.7)));grd.addColorStop(1,rgbStr(c,0.0));
      ctx.fillStyle=grd;
      ctx.beginPath();ctx.moveTo(x0-w0/2,0);ctx.lineTo(x0+w0/2,0);ctx.lineTo(x1+w1/2,H);ctx.lineTo(x1-w1/2,H);ctx.closePath();ctx.fill();
    }
    ctx.restore();
  }
  /* a falling-leaf or snow sprinkle for life */
  const nF=Math.round(160*(W/1200));
  for(let i=0;i<nF;i++){
    const x=rng()*W,y=rng()*H,r=W*0.0018*(0.5+rng());
    const c=season==='winter'?[240,242,248]:mix3(leaf[1],leaf[2],rng());
    ctx.fillStyle=rgbStr(c.map(v=>v*T.amb),0.7);ctx.beginPath();ctx.ellipse(x,y,r,r*0.6,rng()*3,0,Math.PI*2);ctx.fill();
  }
  if(colMode==='palette'){
    const img=ctx.getImageData(0,0,W,H),d=img.data,b2=new Float32Array(W*H*3);
    for(let i=0;i<W*H;i++){b2[i*3]=d[i*4];b2[i*3+1]=d[i*4+1];b2[i*3+2]=d[i*4+2];}
    finish(b2,W,H,N,p,'palette',0);
  }
  D.publish();
  prog(100);
  info('Woodland: '+season+', '+time+(path?', path':''));
}

/* ════════════════════════ 5. Flowers ════════════════════════ */
/* Flower heads follow the golden angle (137.5 degrees): each new floret
   or petal turns that far from the last, the spacing sunflowers, daisies
   and pine cones grow to. Petals are curves with a little random curl;
   poppies have four crumpled translucent petals. A meadow sets flowers in
   perspective, small and dense toward the horizon; a close-up paints a
   few large heads over a soft, out-of-focus ground. */
const GOLDEN=Math.PI*(3-Math.sqrt(5));
const FLOWERS={
  daisy:{petal:[[248,248,244],[255,255,255]],centre:[[214,160,20],[246,200,40]],n:21,len:1,wid:0.17,disc:0.28},
  sunflower:{petal:[[236,170,20],[252,206,40]],centre:[[60,36,16],[110,70,30]],n:34,len:0.75,wid:0.2,disc:0.5},
  poppy:{petal:[[196,28,22],[236,60,40]],centre:[[24,20,24],[60,50,50]],n:4,len:1,wid:0.95,disc:0.16},
  cornflower:{petal:[[48,74,190],[90,130,236]],centre:[[40,40,100],[80,70,140]],n:12,len:0.9,wid:0.3,disc:0.2},
  cosmos:{petal:[[214,90,160],[246,170,210]],centre:[[220,170,30],[250,210,60]],n:8,len:1,wid:0.42,disc:0.2}
};
function drawFlower(g,x,y,r,kind,tilt,rot,light,amb){
  const F=FLOWERS[kind];
  g.save();g.translate(x,y);g.rotate(rot);g.scale(1,tilt);
  const lc=(c,k)=>rgbStr(mix3(c,light,0.15).map(v=>v*amb*k));
  if(kind==='poppy'){
    for(let i=0;i<4;i++){
      const a=i*Math.PI/2+(rng()-0.5)*0.3;
      g.fillStyle=lc(mix3(F.petal[0],F.petal[1],rng()),0.9+rng()*0.25);
      g.globalAlpha=0.88;
      g.beginPath();
      const pts=14;
      for(let k=0;k<=pts;k++){
        const t=k/pts,ang=a-0.95+t*1.9,rr=r*(0.75+0.25*Math.sin(t*Math.PI))*(0.9+rng()*0.15);
        const px=Math.cos(ang)*rr,py=Math.sin(ang)*rr;
        if(k===0)g.moveTo(px*0.2,py*0.2);
        g.lineTo(px,py);
      }
      g.closePath();g.fill();
    }
    g.globalAlpha=1;
  } else {
    const n=F.n;
    for(let i=0;i<n;i++){
      const a=i*GOLDEN*(kind==='sunflower'||kind==='daisy'?1:0)+(kind==='sunflower'||kind==='daisy'?0:i*Math.PI*2/n)+(rng()-0.5)*0.08;
      const len=r*F.len*(0.85+rng()*0.25),wid=r*F.wid*(0.8+rng()*0.4);
      g.save();g.rotate(a);
      g.fillStyle=lc(mix3(F.petal[0],F.petal[1],rng()),0.85+rng()*0.3);
      g.beginPath();
      g.moveTo(r*F.disc*0.6,0);
      g.bezierCurveTo(len*0.4,-wid,len*0.85,-wid*0.8,len,(rng()-0.5)*wid*0.3);
      g.bezierCurveTo(len*0.85,wid*0.8,len*0.4,wid,r*F.disc*0.6,0);
      if(kind==='cornflower'){/* frilled tip */g.lineTo(len,wid*0.3);}
      g.fill();
      g.restore();
    }
  }
  /* centre: florets on the golden-angle spiral */
  const discR=r*F.disc,m=Math.max(12,Math.round(discR*discR*0.35));
  g.fillStyle=lc(F.centre[0],1);g.beginPath();g.arc(0,0,discR,0,Math.PI*2);g.fill();
  for(let i=0;i<Math.min(m,900);i++){
    const rr=discR*Math.sqrt(i/m),a=i*GOLDEN;
    g.fillStyle=lc(mix3(F.centre[0],F.centre[1],0.3+0.7*(1-rr/discR)*rng()),1);
    g.beginPath();g.arc(Math.cos(a)*rr,Math.sin(a)*rr,Math.max(0.6,discR*0.06),0,Math.PI*2);g.fill();
  }
  g.restore();
}
function flowers(W,H,p){
  const style=sel('fw_s',['meadow','close-up']),kind=sel('fw_k',['mixed','poppies','daisies','cornflowers','sunflowers','cosmos']);
  const count=num('fw_n',60)/100,time=sel('fw_t',TIMES),windAmt=num('fw_w',30)/100,colMode=sel('fw_cm',['natural','palette']);
  const N=makeNoise();
  const sunX=0.25+rng()*0.5;
  const g=ctx,D=new DepthMap(W,H);
  const kinds=kind==='mixed'?['poppy','daisy','cornflower','cosmos','daisy','poppy']:[{poppies:'poppy',daisies:'daisy',cornflowers:'cornflower',sunflowers:'sunflower',cosmos:'cosmos'}[kind]];
  if(style==='meadow'){
    const hy=Math.round(H*0.42);
    const T=lightFor(time,W,H,hy,sunX);
    const buf=new Float32Array(W*H*3);
    paintSky(buf,W,H,hy,H,T,N,0.35,'cumulus',1);
    /* a far tree line and the meadow rising toward the viewer */
    const tl=new Float32Array(W);for(let x=0;x<W;x++)tl[x]=hy-H*(0.015+0.03*(N.fbm(x*0.006,2,4)*0.5+0.5));
    const o=[0,0,0];
    for(let y=0;y<H;y++)for(let x=0;x<W;x++){
      const k=(y*W+x)*3;
      if(y>=tl[x]&&y<hy+2){
        const c=[30,48,32];o[0]=c[0]*T.amb;o[1]=c[1]*T.amb;o[2]=c[2]*T.amb;aerial(o,1.3,T);
        const cov=cl01(y+0.5-tl[x]);buf[k]=mix(buf[k],o[0],cov);buf[k+1]=mix(buf[k+1],o[1],cov);buf[k+2]=mix(buf[k+2],o[2],cov);
        if(cov>0.5)D.a[y*W+x]=0.86;
      }
      if(y>=hy){
        const d=(y-hy)/(H-hy);
        const t=N.fbm(x*0.004/(0.05+d),y*0.02,4);
        let c=mix3([70,100,44],[130,150,62],cl01(0.5+t));
        o[0]=c[0]*T.amb*(0.85+0.3*d);o[1]=c[1]*T.amb*(0.85+0.3*d);o[2]=c[2]*T.amb*(0.85+0.3*d);
        aerial(o,(1-d)*0.9,T);
        buf[k]=o[0];buf[k+1]=o[1];buf[k+2]=o[2];
        D.a[y*W+x]=Math.max(0.02,0.82-0.8*d);
      }
    }
    finish(buf,W,H,N,p,'natural',0.8);
    prog(40);
    /* flowers in perspective: rows from the horizon forward */
    const total=Math.round((1500+count*5000)*(W/1200));
    const items=[];
    for(let i=0;i<total;i++){
      const d=Math.pow(rng(),0.7);
      const y=hy+2+(H-hy)*d*1.05;
      const x=rng()*W*1.1-W*0.05;
      /* drifts: the same kind clusters together */
      const ki=Math.floor((N.fbm(x*0.003,y*0.006,2)*0.5+0.5)*kinds.length*1.4)%kinds.length;
      items.push({x,y,d,k:kinds[Math.abs(ki)]});
    }
    items.sort((a,b)=>a.y-b.y);
    items.forEach(it=>{
      const r=H*(0.002+0.028*it.d*it.d)*(0.7+rng()*0.6);
      const sway=windAmt*N.fbm(it.x*0.01,it.y*0.01,2)*r*2;
      /* stem and a blade or two of grass */
      if(r>2){
        g.strokeStyle=rgbStr([60,96,44].map(v=>v*T.amb*(0.7+rng()*0.4)));g.lineWidth=Math.max(0.6,r*0.12);
        g.beginPath();g.moveTo(it.x,it.y+r*3);g.quadraticCurveTo(it.x+sway*0.5,it.y+r*1.5,it.x+sway,it.y);g.stroke();
      }
      const light=T.sun,col=FLOWERS[it.k];
      if(r<2.2){
        const c=mix3(col.petal[0],col.petal[1],rng()).map(v=>v*T.amb);const o2=c.slice();aerial(o2,(1-it.d)*0.9,T);
        g.fillStyle=rgbStr(o2,0.9);g.beginPath();g.arc(it.x+sway,it.y,Math.max(0.7,r),0,Math.PI*2);g.fill();
      } else drawFlower(g,it.x+sway,it.y,r,it.k,0.55+rng()*0.4,(rng()-0.5)*0.6,light,T.amb);
    });
    /* tall grass blades in front */
    for(let i=0;i<W*1.5;i++){
      const x=rng()*W,y=H*(0.75+rng()*0.27),len=H*(0.02+rng()*0.07);
      g.strokeStyle=rgbStr(mix3([56,88,40],[150,170,80],rng()).map(v=>v*T.amb),0.75);g.lineWidth=0.7+rng()*1.3;
      g.beginPath();g.moveTo(x,y);g.quadraticCurveTo(x+(rng()-0.3)*len*0.3,y-len*0.6,x+(rng()-0.2)*len*0.5+windAmt*len*0.4,y-len);g.stroke();
    }
    prog(95);
    info('Flowers: meadow of '+kinds.filter((v,i,a)=>a.indexOf(v)===i).join(', '));
  } else {
    const T=lightFor(time,W,H,H*0.5,sunX);
    /* soft ground: large out-of-focus shapes and bokeh */
    const buf=new Float32Array(W*H*3);
    for(let y=0;y<H;y++)for(let x=0;x<W;x++){
      const k=(y*W+x)*3,t=N.fbm(x*0.0015,y*0.0015,4);
      const c=mix3([34,58,32],[120,150,70],cl01(0.5+t*1.4));
      const top=mix3(T.hor,[200,220,170],0.4);
      const cc=mix3(c,top,cl01(0.55-y/H)*0.8);
      buf[k]=cc[0]*T.amb;buf[k+1]=cc[1]*T.amb;buf[k+2]=cc[2]*T.amb;
      D.a[y*W+x]=0.72;
    }
    finish(buf,W,H,N,p,'natural',0.5);
    g.save();g.globalCompositeOperation='screen';
    for(let i=0;i<70;i++){
      const x=rng()*W,y=rng()*H*0.7,r=W*(0.01+rng()*0.04);
      const grd=g.createRadialGradient(x,y,0,x,y,r);
      const c=mix3(T.sun,[200,230,160],rng());
      grd.addColorStop(0,rgbStr(c,0.22));grd.addColorStop(0.7,rgbStr(c,0.12));grd.addColorStop(1,rgbStr(c,0));
      g.fillStyle=grd;g.beginPath();g.arc(x,y,r,0,Math.PI*2);g.fill();
    }
    g.restore();
    prog(40);
    const nF=Math.round(3+count*7);
    const heads=[];
    for(let i=0;i<nF;i++){
      const x=W*(0.1+rng()*0.8),y=H*(0.15+rng()*0.55),r=Math.min(W,H)*(0.06+rng()*0.08)*(1.2-count*0.4);
      heads.push({x,y,r,k:kinds[i%kinds.length],z:rng()});
    }
    heads.sort((a,b)=>a.z-b.z);
    const gd=dual(ctx,D);gd.depth=0.03;
    heads.forEach(h=>{
      /* stem curving down out of frame, with a leaf */
      const sx=h.x+(rng()-0.5)*W*0.15,sway=(rng()-0.5)*W*0.08;
      gd.strokeStyle=rgbStr([56,96,44].map(v=>v*T.amb));gd.lineWidth=h.r*0.09;gd.lineCap='round';
      gd.beginPath();gd.moveTo(h.x,h.y);gd.bezierCurveTo(h.x+sway,h.y+H*0.2,sx-sway,H*0.85,sx,H*1.02);gd.stroke();
      const ly=h.y+(H-h.y)*(0.3+rng()*0.3),lx=h.x+(sx-h.x)*0.5,dir=rng()<0.5?-1:1;
      gd.fillStyle=rgbStr([62,104,48].map(v=>v*T.amb));
      gd.beginPath();gd.moveTo(lx,ly);gd.quadraticCurveTo(lx+dir*h.r*1.2,ly-h.r*0.8,lx+dir*h.r*2.2,ly-h.r*0.2);gd.quadraticCurveTo(lx+dir*h.r*1.1,ly+h.r*0.1,lx,ly);gd.fill();
      /* a soft shadow, then the bloom */
      g.save();g.globalAlpha=0.25;g.fillStyle='#000';g.beginPath();g.ellipse(h.x+h.r*0.12,h.y+h.r*0.15,h.r*1.05,h.r*0.95,0,0,Math.PI*2);g.fill();g.restore();
      drawFlower(gd,h.x,h.y,h.r,h.k,0.75+rng()*0.25,(rng()-0.5)*0.8,T.sun,T.amb*1.05);
    });
    prog(95);
    info('Flowers: close-up of '+nF+' blooms');
  }
  if(colMode==='palette'){
    const img=ctx.getImageData(0,0,W,H),d=img.data,b2=new Float32Array(W*H*3);
    for(let i=0;i<W*H;i++){b2[i*3]=d[i*4];b2[i*3+1]=d[i*4+1];b2[i*3+2]=d[i*4+2];}
    finish(b2,W,H,N,p,'palette',0);
  }
  D.publish();
  prog(100);
}

/* ════════════════════════ Depth maps ════════════════════════
   Each scene records how far away every pixel is, 0 nearest (about a
   metre) to 1 (the sky, at infinity), on a log scale, so the Camera &
   Lens tool can place depth of field where a real lens would. Pixel
   loops write depth directly; shapes drawn on the canvas are drawn a
   second time into a depth canvas through dual(), with the same
   geometry, in a grey that encodes their depth. */
function DepthMap(W,H){
  this.W=W;this.H=H;this.a=new Float32Array(W*H).fill(1);
  this.c=document.createElement('canvas');this.c.width=W;this.c.height=H;
  this.g=this.c.getContext('2d',{willReadFrequently:true});
}
DepthMap.prototype.grey=function(d){const v=1+Math.round(cl01(d)*254);return 'rgb('+v+','+v+','+v+')';};
DepthMap.prototype.commit=function(){
  const img=this.g.getImageData(0,0,this.W,this.H).data,a=this.a;
  for(let i=0;i<a.length;i++){if(img[i*4+3]>110)a[i]=(img[i*4]-1)/254;}
  this.g.clearRect(0,0,this.W,this.H);
};
/* finish the depth map; offscreen() publishes it once the scene is on
   the target canvas */
DepthMap.prototype.publish=function(){
  this.commit();
  _pendingDepth=this;
};
/* a context that draws on the canvas and, identically, into the depth map */
function dual(g,D){
  let depth=1;
  return new Proxy(g,{
    get(t,prop){
      if(prop==='depth')return depth;
      const v=t[prop];
      if(typeof v!=='function')return v;
      return function(){
        const r=v.apply(t,arguments);
        if(prop!=='createLinearGradient'&&prop!=='createRadialGradient'&&prop!=='getImageData'&&prop!=='putImageData'&&prop!=='drawImage'){
          const f=D.g[prop];if(typeof f==='function')f.apply(D.g,arguments);
        }
        return r;
      };
    },
    set(t,prop,val){
      if(prop==='depth'){depth=val;D.g.fillStyle=D.grey(val);D.g.strokeStyle=D.grey(val);return true;}
      t[prop]=val;
      if(prop==='fillStyle'||prop==='strokeStyle')D.g[prop]=D.grey(depth);
      else if(prop==='globalAlpha')D.g.globalAlpha=val>0.35?1:0;
      else if(prop!=='globalCompositeOperation'&&prop!=='filter')D.g[prop]=val;
      return true;
    }
  });
}
/* depth for a distance in metres, on the same log scale the Camera uses */
function depthOf(m){return cl01(Math.log(Math.max(0.8,m)/0.8)/Math.log(5000));}

/* ════════════════════════ 6. Cityscape ════════════════════════ */
/* An invented city, never a real one. A skyline across a harbour: rows
   of buildings from far to near, each layer hazier with distance (the
   same scattering as the Landscape), facades lit on the side toward the
   sun, glass that reflects the sky, windows lit as evening comes, and
   the whole city mirrored in rippled water, its lights drawn out into
   streaks. Or a street in one-point perspective: facades, windows and
   lamps projected from a camera at eye height. */
const MATERIALS=[[150,146,140],[176,156,124],[62,78,94],[128,84,66],[208,206,198],[92,120,150],[110,110,116]];
function cityscape(W,H,p){
  const view=sel('cs_v',['skyline','street']),time=sel('cs_t',TIMES);
  const dens=num('cs_d',60)/100,tall=num('cs_h',55)/100,water=sel('cs_w',['harbour','no water'])==='harbour';
  const lights=num('cs_l',60)/100,haze=num('cs_z',35)/100,colMode=sel('cs_cm',['natural','palette']);
  if(view==='street')return cityStreet(W,H,p,time,dens,tall,lights,haze,colMode);
  const N=makeNoise(),sunX=0.2+rng()*0.6;
  const hy=Math.round(H*(water?0.6:0.8));
  const T=lightFor(time,W,H,hy,sunX);
  const dark=cl01((0.75-T.amb)/0.5);           /* 0 by day, 1 at night */
  const lit=Math.min(1,dark*1.2+0.04)*lights;   /* share of windows lit */
  const D=new DepthMap(W,H);
  const buf=new Float32Array(W*H*3);
  paintSky(buf,W,H,hy,H,T,N,0.25+haze*0.3,T.amb<0.5?'strato':'cumulus',1);
  /* the glow a lit city throws onto its own haze */
  if(dark>0){
    for(let y=0;y<hy;y++){const gl=Math.exp(-(hy-y)/(H*0.14))*0.55*dark*lights;
      for(let x=0;x<W;x++){const k=(y*W+x)*3;buf[k]+=230*gl;buf[k+1]+=140*gl;buf[k+2]+=80*gl;}}
  }
  finish(buf,W,H,N,p,'natural',0.5);
  prog(30);
  const g=dual(ctx,D);
  const layers=5,wl=Math.round(hy+H*0.03);
  for(let L=0;L<layers;L++){
    const t=L/(layers-1),scale=0.32+0.68*t;
    const baseY=hy+t*H*0.028;
    const dist=(1-t)*(0.55+haze*2.2)+0.05;
    const d=0.9-0.42*t;
    let x=-W*0.05;
    while(x<W*1.05){
      const w=W*(0.025+0.05*rng())*scale*(1.25-dens*0.55);
      const hb=H*(0.05+0.34*tall)*scale*Math.exp(gauss()*0.45)*(rng()<0.12?1.5:1);
      const h=Math.min(baseY-H*0.04,hb);
      const mat=MATERIALS[Math.floor(rng()*MATERIALS.length)],glass=mat[2]>mat[0]+10;
      const sideW=w*0.16,sideRight=x+w/2<W/2;
      const sunSide=T.side>0?sideRight:!sideRight;
      const shade=(k)=>{const c=mat.map((v,i)=>v*T.amb*k*(0.7+0.3*T.sun[i]/255));aerial(c,dist,T);return c;};
      const front=shade(0.78),side=shade(sunSide?1.0:0.5);
      g.depth=d;
      /* side face, then the front */
      g.fillStyle=rgbStr(side);
      g.beginPath();
      if(sideRight){g.moveTo(x+w,baseY);g.lineTo(x+w,baseY-h);g.lineTo(x+w+sideW,baseY-h+sideW*0.25);g.lineTo(x+w+sideW,baseY);}
      else{g.moveTo(x,baseY);g.lineTo(x,baseY-h);g.lineTo(x-sideW,baseY-h+sideW*0.25);g.lineTo(x-sideW,baseY);}
      g.closePath();g.fill();
      if(glass){
        const grd=ctx.createLinearGradient(0,baseY-h,0,baseY);
        const top=mix3(front,T.hor.map(v=>v*T.amb),0.45),bot=front.map(v=>v*0.85);
        grd.addColorStop(0,rgbStr(top));grd.addColorStop(1,rgbStr(bot));g.fillStyle=grd;
      } else g.fillStyle=rgbStr(front);
      g.fillRect(x,baseY-h,w,h);
      /* the top: flat, stepped, a spire, a pyramid cap */
      const r=rng();
      if(r<0.2){g.fillRect(x+w*0.2,baseY-h-h*0.08,w*0.6,h*0.08+1);g.fillRect(x+w*0.35,baseY-h-h*0.14,w*0.3,h*0.06+1);}
      else if(r<0.32){g.fillRect(x+w*0.47,baseY-h-h*0.25,Math.max(1,w*0.06),h*0.25);}
      else if(r<0.4){g.beginPath();g.moveTo(x,baseY-h);g.lineTo(x+w/2,baseY-h-w*0.45);g.lineTo(x+w,baseY-h);g.closePath();g.fill();}
      /* windows */
      const sx=Math.max(2.2,W*0.006*scale),sy=Math.max(2.6,W*0.008*scale);
      const ww=sx*0.55,wh=sy*0.55;
      if(w>sx*2.5&&scale>0.3){
        const cols=Math.floor((w-sx*0.6)/sx),rows=Math.floor((h-sy)/sy);
        const off=(w-cols*sx)/2+(sx-ww)/2;
        const darkWin=glass?mix3(front,T.hor.map(v=>v*T.amb),0.3).map(v=>v*0.9):front.map(v=>v*0.55);
        const floorLit=[];for(let rr=0;rr<rows;rr++)floorLit.push(rng()<0.7);
        for(let rr=0;rr<rows;rr++)for(let cc=0;cc<cols;cc++){
          const on=floorLit[rr]&&rng()<lit*1.3;
          const wx=x+off+cc*sx,wy=baseY-h+sy*0.6+rr*sy;
          if(on){
            const warm=rng()<0.75?[255,212,150]:[214,228,255];
            const c=mix3(warm,T.haze,cl01(dist*0.35));
            g.fillStyle=rgbStr(c.map(v=>v*(0.75+rng()*0.25)));
          } else g.fillStyle=rgbStr(darkWin);
          g.fillRect(wx,wy,ww,wh);
        }
      }
      /* warning lights on the tallest towers at night */
      if(dark>0.5&&h>H*0.25*scale){g.fillStyle='rgba(255,60,40,0.95)';g.beginPath();g.arc(x+w/2,baseY-h-(r<0.32&&r>=0.2?h*0.25:2),Math.max(1.2,2*scale),0,6.283);g.fill();}
      x+=w*(0.92+rng()*0.25)+(rng()<0.2?w*0.4:0);
    }
    /* haze between rows of the city */
    if(L<layers-1){
      ctx.save();ctx.fillStyle=rgbStr(T.haze,(0.07+haze*0.16)*(1-t));ctx.fillRect(0,0,W,baseY+H*0.03);ctx.restore();
    }
    prog(30+50*(L+1)/layers);
  }
  /* the waterfront edge */
  if(water){
    g.depth=0.5;g.fillStyle=rgbStr([40,40,44].map(v=>v*T.amb));g.fillRect(0,wl-H*0.006,W,H*0.008);
  } else {
    g.depth=0.3;g.fillStyle=rgbStr([46,46,50].map(v=>v*T.amb));g.fillRect(0,hy+H*0.028,W,H);
  }
  D.commit();
  /* the harbour mirrors the city, its lights drawn out into streaks */
  if(water){
    const src=ctx.getImageData(0,0,W,wl),sd=src.data;
    const img=ctx.getImageData(0,wl,W,H-wl),d2=img.data,wcol=[14,24,32];
    for(let y=wl;y<H;y++){
      const dd=(y-wl)/(H-wl);
      for(let x=0;x<W;x++){
        const rip=N.fbm(x*0.003,(y-wl)*0.07/(0.04+dd),2)*(1.2+dd*18);
        let r=0,gg=0,b=0,mx=0;
        for(let s=0;s<3;s++){
          let sy=Math.round(wl-(y-wl)*(1+s*0.06)-1-s*dd*6+rip*0.3),sxx=Math.round(x+rip*0.5);
          sy=Math.max(0,Math.min(wl-1,sy));sxx=Math.max(0,Math.min(W-1,sxx));
          const k=(sy*W+sxx)*4;r+=sd[k];gg+=sd[k+1];b+=sd[k+2];
          const l=sd[k]+sd[k+1]+sd[k+2];if(l>mx)mx=l;
        }
        r/=3;gg/=3;b/=3;
        const fres=0.35+0.45*(1-dd),boost=dark*sstep(450,700,mx)*0.5;
        const o=((y-wl)*W+x)*4;
        d2[o]=mix(wcol[0]*T.amb,r,fres)+boost*80;d2[o+1]=mix(wcol[1]*T.amb,gg,fres)+boost*60;d2[o+2]=mix(wcol[2]*T.amb,b,fres)+boost*40;d2[o+3]=255;
        D.a[y*W+x]=0.62-0.58*dd;
      }
    }
    ctx.putImageData(img,0,wl);
    /* quayside lamps */
    if(dark>0.3){
      for(let i=0;i<Math.round(W/60);i++){
        const lx=(i+0.5)*W/Math.round(W/60)+(rng()-0.5)*10,ly=wl-H*0.012;
        const grd=ctx.createRadialGradient(lx,ly,0,lx,ly,H*0.02);
        grd.addColorStop(0,'rgba(255,220,160,0.9)');grd.addColorStop(1,'rgba(255,200,140,0)');
        ctx.fillStyle=grd;ctx.beginPath();ctx.arc(lx,ly,H*0.02,0,6.283);ctx.fill();
      }
    }
  }
  if(colMode==='palette'){
    const img=ctx.getImageData(0,0,W,H),d=img.data,b2=new Float32Array(W*H*3);
    for(let i=0;i<W*H;i++){b2[i*3]=d[i*4];b2[i*3+1]=d[i*4+1];b2[i*3+2]=d[i*4+2];}
    finish(b2,W,H,N,p,'palette',0);
  }
  D.publish();
  prog(100);
  info('Cityscape: skyline, '+time+(water?', harbour':''));
}

/* A street in one-point perspective: a camera at eye height looks down
   the road; facades on both sides are planes projected through it, with
   floors and window bays every few metres, so everything shrinks toward
   one vanishing point. */
function cityStreet(W,H,p,time,dens,tall,lights,haze,colMode){
  const N=makeNoise(),sunX=0.2+rng()*0.6;
  const vx=W*(0.44+rng()*0.12),vy=Math.round(H*0.5);
  const T=lightFor(time,W,H,vy,sunX);
  const dark=cl01((0.75-T.amb)/0.5),lit=Math.min(1,dark*1.2+0.04)*lights;
  const D=new DepthMap(W,H);
  const buf=new Float32Array(W*H*3);
  paintSky(buf,W,H,vy,vy+1,T,N,0.3,'cumulus',1.4);
  /* road, kerbs and pavement, by projecting every pixel below the horizon onto the ground */
  const f=W*0.62,cam=1.6,road=5.5,walk=3.2;
  for(let y=vy+1;y<H;y++){
    const z=cam*f/(y-vy);
    for(let x=0;x<W;x++){
      const X=(x-vx)*z/f,ax=Math.abs(X),k=(y*W+x)*3;
      let c;
      if(ax<road){
        const tex=N.fbm(X*2,z*0.6,3)*0.08;
        c=[64,64,68].map(v=>v*(1+tex));
        /* dashed centre line */
        if(ax<0.08&&(z%6)<3)c=[206,200,180];
        if(Math.abs(ax-road+0.25)<0.08)c=[200,196,184];
      } else if(ax<road+walk)c=[124,120,114].map(v=>v*(1+N.fbm(X*1.5,z*1.5,2)*0.06));
      else c=[96,92,88];
      const shadow=(X*T.side<0?0.75:1);
      const o=c.map((v,i)=>v*T.amb*shadow*(0.75+0.25*T.sun[i]/255));
      aerial(o,Math.min(3,z*0.006*(0.4+haze*2)),T);
      buf[k]=o[0];buf[k+1]=o[1];buf[k+2]=o[2];
      D.a[y*W+x]=depthOf(z);
    }
  }
  finish(buf,W,H,N,p,'natural',0.5);
  prog(40);
  const g=dual(ctx,D);
  const proj=(X,Y,z)=>[vx+X*f/z,vy+(cam-Y)*f/z];
  /* building segments along each side, drawn far to near */
  const segs=[];
  for(const sideX of [-(road+walk),road+walk]){
    let z=4;
    while(z<320){
      const len=8+rng()*22,hgt=(9+tall*55*Math.exp(gauss()*0.4))*(0.7+0.3*dens);
      segs.push({X:sideX,z0:z,z1:z+len,h:hgt,mat:MATERIALS[Math.floor(rng()*MATERIALS.length)],seed:rng()});
      z+=len+(rng()<0.15*(1-dens)?6:0);
    }
  }
  segs.sort((a,b)=>b.z0-a.z0);
  segs.forEach(s=>{
    const [ax,ay]=proj(s.X,0,s.z0),[bx,by]=proj(s.X,s.h,s.z0),[cx,cy]=proj(s.X,s.h,s.z1),[dx,dy]=proj(s.X,0,s.z1);
    /* the left facades face right (+x) and the right ones face left */
    const faceSun=(s.X<0)===(T.side>0);
    const k=faceSun?1.0:0.58;
    const base=s.mat.map((v,i)=>v*T.amb*k*(0.7+0.3*T.sun[i]/255));
    const zm=(s.z0+s.z1)/2,dist=Math.min(3,zm*0.006*(0.4+haze*2));
    const col=base.slice();aerial(col,dist,T);
    g.depth=depthOf(zm);
    g.fillStyle=rgbStr(col);
    g.beginPath();g.moveTo(ax,ay);g.lineTo(bx,by);g.lineTo(cx,cy);g.lineTo(dx,dy);g.closePath();g.fill();
    /* the end wall where this building stands proud of the next one */
    const front=s.mat.map((v,i)=>v*T.amb*0.82*(0.7+0.3*T.sun[i]/255));aerial(front,Math.min(3,s.z0*0.006*(0.4+haze*2)),T);
    const [ex,ey]=proj(s.X+(s.X<0?-6:6),s.h,s.z0),[fx,fy]=proj(s.X+(s.X<0?-6:6),0,s.z0);
    g.fillStyle=rgbStr(front);g.beginPath();g.moveTo(ax,ay);g.lineTo(bx,by);g.lineTo(ex,ey);g.lineTo(fx,fy);g.closePath();g.fill();
    /* windows: floors every 3.4 m, bays every 2.6 m */
    const floors=Math.floor((s.h-2)/3.4),bays=Math.floor((s.z1-s.z0-1)/2.6);
    if(f/zm*2.6>3){
      const darkWin=col.map(v=>v*0.5);
      for(let fl=0;fl<floors;fl++)for(let b=0;b<bays;b++){
        const y0=2.6+fl*3.4,y1=y0+1.7,z0=s.z0+0.7+b*2.6,z1=z0+1.3;
        const q=[proj(s.X,y0,z0),proj(s.X,y1,z0),proj(s.X,y1,z1),proj(s.X,y0,z1)];
        const on=rng()<lit;
        g.fillStyle=on?rgbStr(mix3(rng()<0.75?[255,210,150]:[210,226,255],T.haze,cl01(dist*0.3))):rgbStr(darkWin);
        g.beginPath();g.moveTo(q[0][0],q[0][1]);for(let i=1;i<4;i++)g.lineTo(q[i][0],q[i][1]);g.closePath();g.fill();
      }
    }
  });
  /* street lamps down both pavements */
  for(const sideX of [-(road+0.6),road+0.6])for(let z=6;z<200;z+=22){
    const [bx,by]=proj(sideX,0,z),[tx,ty]=proj(sideX,5.5,z),w=Math.max(0.6,f*0.12/z);
    g.depth=depthOf(z);g.fillStyle=rgbStr([30,30,34].map(v=>v*T.amb));g.fillRect(bx-w/2,ty,w,by-ty);
    if(dark>0.3){
      const r=Math.max(2,f*0.6/z),grd=ctx.createRadialGradient(tx,ty,0,tx,ty,r*3);
      grd.addColorStop(0,'rgba(255,226,170,0.95)');grd.addColorStop(0.3,'rgba(255,200,130,0.35)');grd.addColorStop(1,'rgba(255,200,130,0)');
      ctx.fillStyle=grd;ctx.beginPath();ctx.arc(tx,ty,r*3,0,6.283);ctx.fill();
    }
  }
  if(colMode==='palette'){
    const img=ctx.getImageData(0,0,W,H),d=img.data,b2=new Float32Array(W*H*3);
    for(let i=0;i<W*H;i++){b2[i*3]=d[i*4];b2[i*3+1]=d[i*4+1];b2[i*3+2]=d[i*4+2];}
    finish(b2,W,H,N,p,'palette',0);
  }
  D.publish();
  prog(100);
  info('Cityscape: street, '+time);
}

return {landscape:offscreen(landscape),seascape:offscreen(seascape),skyscape:offscreen(skyscape),woodland:offscreen(woodland),flowers:offscreen(flowers),cityscape:offscreen(cityscape),_util:{DepthMap,dual,depthOf,drawFlower,FLOWERS,GOLDEN,aerial,growTree,makeNoise,lightFor,skyAt,cloudField,cloudAt,paintSky,finish,TIMES,LIGHT,SEASONS,VEG,drawConifer,drawBroadleaf,rgbStr,mix3,cl01,sstep,mix,num,sel,prog,info,gauss,hex}};
})();

ENGINES.landscape=_SCENE_ENGINES.landscape;
ENAMES.landscape='Landscape';
PD.landscape=[
  {id:'lsc_t',n:'Time of Day',sel:['morning','midday','afternoon','golden hour','sunset','dawn','dusk','night'],df:'golden hour'},
  {id:'lsc_s',n:'Season',sel:['summer','spring','autumn','winter'],df:'summer'},
  {id:'lsc_h',n:'Mountain Height',min:0,max:100,st:1,df:60},
  {id:'lsc_l',n:'Ranges',min:2,max:8,st:1,df:5},
  {id:'lsc_m',n:'Mist',min:0,max:100,st:1,df:45},
  {id:'lsc_c',n:'Cloud Cover',min:0,max:100,st:1,df:40},
  {id:'lsc_w',n:'Water',sel:['lake','no lake'],df:'lake'},
  {id:'lsc_tr',n:'Trees',min:0,max:100,st:1,df:50},
  {id:'lsc_cm',n:'Colour',sel:['natural','palette'],df:'natural'}
];

ENGINES.seascape=_SCENE_ENGINES.seascape;
ENAMES.seascape='Seascape';
PD.seascape=[
  {id:'ss_t',n:'Time of Day',sel:['morning','midday','afternoon','golden hour','sunset','dawn','dusk','night'],df:'golden hour'},
  {id:'ss_w',n:'Wind',min:0,max:100,st:1,df:40},
  {id:'ss_c',n:'Coast',sel:['headland','open sea','beach'],df:'headland'},
  {id:'ss_cl',n:'Cloud Cover',min:0,max:100,st:1,df:35},
  {id:'ss_h',n:'Haze',min:0,max:100,st:1,df:30},
  {id:'ss_cm',n:'Colour',sel:['natural','palette'],df:'natural'}
];

ENGINES.skyscape=_SCENE_ENGINES.skyscape;
ENAMES.skyscape='Skyscape';
PD.skyscape=[
  {id:'sk_y',n:'Clouds',sel:['cumulus','stratocumulus','cirrus','storm','mixed'],df:'cumulus'},
  {id:'sk_t',n:'Time of Day',sel:['morning','midday','afternoon','golden hour','sunset','dawn','dusk','night'],df:'sunset'},
  {id:'sk_c',n:'Cloud Cover',min:0,max:100,st:1,df:55},
  {id:'sk_r',n:'Light Rays',min:0,max:100,st:1,df:40},
  {id:'sk_l',n:'Land',sel:['fields','hills','sea','none'],df:'fields'},
  {id:'sk_cm',n:'Colour',sel:['natural','palette'],df:'natural'}
];

ENGINES.woodland=_SCENE_ENGINES.woodland;
ENAMES.woodland='Woodland';
PD.woodland=[
  {id:'wd_s',n:'Season',sel:['summer','spring','autumn','winter'],df:'autumn'},
  {id:'wd_t',n:'Time of Day',sel:['morning','midday','afternoon','golden hour','dusk'],df:'morning'},
  {id:'wd_d',n:'Tree Density',min:0,max:100,st:1,df:55},
  {id:'wd_m',n:'Mist',min:0,max:100,st:1,df:50},
  {id:'wd_r',n:'Light Shafts',min:0,max:100,st:1,df:50},
  {id:'wd_p',n:'Path',sel:['path','no path'],df:'path'},
  {id:'wd_cm',n:'Colour',sel:['natural','palette'],df:'natural'}
];

ENGINES.flowers=_SCENE_ENGINES.flowers;
ENAMES.flowers='Flowers';
PD.flowers=[
  {id:'fw_s',n:'View',sel:['meadow','close-up'],df:'meadow'},
  {id:'fw_k',n:'Flowers',sel:['mixed','poppies','daisies','cornflowers','sunflowers','cosmos'],df:'mixed'},
  {id:'fw_n',n:'Abundance',min:0,max:100,st:1,df:60},
  {id:'fw_t',n:'Time of Day',sel:['morning','midday','afternoon','golden hour','sunset','dawn','dusk','night'],df:'afternoon'},
  {id:'fw_w',n:'Breeze',min:0,max:100,st:1,df:30},
  {id:'fw_cm',n:'Colour',sel:['natural','palette'],df:'natural'}
];

ENGINES.cityscape=_SCENE_ENGINES.cityscape;
ENAMES.cityscape='Cityscape';
PD.cityscape=[
  {id:'cs_v',n:'View',sel:['skyline','street'],df:'skyline'},
  {id:'cs_t',n:'Time of Day',sel:['morning','midday','afternoon','golden hour','sunset','dawn','dusk','night'],df:'dusk'},
  {id:'cs_d',n:'Density',min:0,max:100,st:1,df:60},
  {id:'cs_h',n:'Building Height',min:0,max:100,st:1,df:55},
  {id:'cs_w',n:'Water',sel:['harbour','no water'],df:'harbour'},
  {id:'cs_l',n:'Lit Windows',min:0,max:100,st:1,df:60},
  {id:'cs_z',n:'Haze',min:0,max:100,st:1,df:35},
  {id:'cs_cm',n:'Colour',sel:['natural','palette'],df:'natural'}
];
