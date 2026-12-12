/* ══════════════════════════════════════════════════════════════
   CAMERA & LENS — make the canvas look photographed
   Established photographic and imaging methods, applied in linear light:
     • highlight expansion: a display image clips light sources at white;
       real lamps and suns are many times brighter, so near-white pixels
       are lifted back above 1 before any lens effect sees them
     • depth of field from the thin-lens equation: the blur circle is
       f²/(N(s−f)) · |z−s|/z, in sensor millimetres turned into pixels,
       using the depth map the Scene engines record (or a guess)
     • bokeh: bright out-of-focus points take the aperture's shape
     • lens projections: normal (rectilinear, stretching toward the edges
       at very short focal lengths), full-frame fisheye and circular
       fisheye (equidistant, r = f·θ, re-projected from the picture)
     • Brown–Conrady radial distortion (barrel or pincushion), lateral
       chromatic aberration (each colour magnified slightly differently),
       natural cos⁴ vignetting from the lens's field angle, soft corners
     • veiling glare (multi-scale bloom of the highlights), film
       halation, and diffraction starbursts on bright points
     • white balance from colour temperature (blackbody RGB), exposure in
       stops, and a filmic tone curve
     • a digital sensor (Poisson shot noise and read noise growing with
       ISO, a Bayer colour mosaic and its demosaicing) or film (stock
       curves and clumped grain), then the camera's sharpening
     • fine surface texture, since nothing in the world is flat
   The preview sits on its own canvas; Apply saves one undo step.
   ══════════════════════════════════════════════════════════════ */
(function(){

var AP=window._artworkPreview;
function clone(o){return JSON.parse(JSON.stringify(o));}
function c01(v){return v<0?0:v>1?1:v;}
function sstep(a,b,x){x=(x-a)/(b-a);x=x<0?0:x>1?1:x;return x*x*(3-2*x);}

var FSTOPS=[1.2,1.4,1.8,2,2.8,4,5.6,8,11,16,22];
var DEFAULTS={preset:'35',focal:35,fi:1,focus:50,autofocus:true,blades:'round',projection:'normal',exposure:0,wb:6500,medium:'digital',iso:400,
  distortion:0,ca:20,vignette:40,soft:20,glare:30,stars:0,halation:0,grain:30,sharpen:35,detail:35,depthFrom:'auto',sensor:36,seed:1};
/* presets: what each camera and lens would plausibly do */
var PRESETS={
  phone:   {label:'Phone camera',   focal:26, fi:2, focus:50,autofocus:true, blades:'round',sensor:6.2,medium:'digital',iso:200, distortion:0,  ca:15,vignette:20,soft:15,glare:25,stars:20,halation:0, sharpen:70,detail:30,exposure:0.2},
  '35':    {label:'35mm f/1.4',     focal:35, fi:1, focus:50,autofocus:true, blades:'round',sensor:36, medium:'digital',iso:400, distortion:-8, ca:20,vignette:45,soft:20,glare:30,stars:0, halation:0, sharpen:35,detail:35,exposure:0},
  portrait:{label:'Portrait 85mm',  focal:85, fi:2, focus:30,autofocus:true, blades:'round',sensor:36, medium:'digital',iso:200, distortion:4,  ca:10,vignette:35,soft:10,glare:20,stars:0, halation:0, sharpen:30,detail:30,exposure:0},
  land:    {label:'Landscape 24mm', focal:24, fi:8, focus:70,autofocus:false,blades:'hept', sensor:36, medium:'digital',iso:100, distortion:-14,ca:25,vignette:40,soft:25,glare:25,stars:70,halation:0, sharpen:40,detail:45,exposure:0},
  tele:    {label:'Telephoto 200mm',focal:200,fi:4, focus:55,autofocus:true, blades:'round',sensor:36, medium:'digital',iso:400, distortion:8,  ca:12,vignette:20,soft:10,glare:30,stars:0, halation:0, sharpen:30,detail:30,exposure:0},
  vintage: {label:'Vintage lens',   focal:50, fi:2, focus:45,autofocus:true, blades:'hex',  sensor:36, medium:'colour film',iso:400,distortion:-10,ca:60,vignette:75,soft:60,glare:65,stars:0,halation:40,sharpen:0, detail:30,exposure:0.1,wb:5600},
  film:    {label:'Colour film',    focal:50, fi:3, focus:50,autofocus:true, blades:'hept', sensor:36, medium:'colour film',iso:400,distortion:-4,ca:20,vignette:40,soft:20,glare:35,stars:10,halation:45,sharpen:10,detail:35,exposure:0.1},
  bw:      {label:'B&W film',       focal:50, fi:4, focus:50,autofocus:true, blades:'hept', sensor:36, medium:'bw film',iso:400,  distortion:-4,ca:0, vignette:45,soft:20,glare:30,stars:10,halation:0, sharpen:20,detail:40,exposure:0},
  ultrawide:{label:'Ultra-wide 14mm',focal:14, fi:7, focus:60,autofocus:false,blades:'hept', sensor:36, medium:'digital',iso:200, distortion:-12,ca:35,vignette:40,soft:35,glare:30,stars:60,halation:0, sharpen:40,detail:40,exposure:0},
  fisheye: {label:'Fisheye 8mm',    focal:8,  fi:6, focus:60,autofocus:false,blades:'hept', sensor:36, medium:'digital',iso:200, distortion:0,  ca:40,vignette:30,soft:30,glare:30,stars:40,halation:0, sharpen:35,detail:35,exposure:0,projection:'fisheye'},
  circular:{label:'Circular fisheye',focal:8, fi:6, focus:60,autofocus:false,blades:'hept', sensor:36, medium:'digital',iso:200, distortion:0,  ca:40,vignette:30,soft:30,glare:30,stars:40,halation:0, sharpen:35,detail:35,exposure:0,projection:'circular'},
  night:   {label:'Night street',   focal:35, fi:0, focus:40,autofocus:true, blades:'round',sensor:36, medium:'digital',iso:3200,distortion:-6, ca:30,vignette:50,soft:25,glare:60,stars:30,halation:0, sharpen:30,detail:25,exposure:0.3}
};
var P=clone(DEFAULTS);
function applyPreset(k){var pr=PRESETS[k];if(!pr)return;var seed=P.seed;P=clone(DEFAULTS);Object.keys(pr).forEach(function(q){if(q!=='label')P[q]=pr[q];});P.preset=k;P.seed=seed;}
applyPreset('35');

/* ── Colour helpers ── */
var TO_LIN=new Float32Array(256);
for(var i0=0;i0<256;i0++){var c=i0/255;TO_LIN[i0]=c<=0.04045?c/12.92:Math.pow((c+0.055)/1.055,2.4);}
var TO_SRGB=new Uint8ClampedArray(4097);
for(var j0=0;j0<=4096;j0++){var v=j0/4096;TO_SRGB[j0]=Math.round(255*(v<=0.0031308?12.92*v:1.055*Math.pow(v,1/2.4)-0.055));}
function enc(v){return TO_SRGB[v<=0?0:v>=1?4096:(v*4096)|0];}
/* blackbody colour (Tanner Helland's fit), linear, relative */
function kelvin(K){
  var t=K/100,r,g,b;
  if(t<=66){r=255;g=99.4708025861*Math.log(t)-161.1195681661;}
  else{r=329.698727446*Math.pow(t-60,-0.1332047592);g=288.1221695283*Math.pow(t-60,-0.0755148492);}
  if(t>=66)b=255;else if(t<=19)b=0;else b=138.5177312231*Math.log(t-10)-305.0447927307;
  return [r,g,b].map(function(x){return TO_LIN[Math.max(1,Math.min(255,Math.round(x)))];});
}

/* ── Blur pyramid on float channels ── */
function boxBlur(a,w,h,r){
  if(r<1)return a;
  var n=a.length,t=new Float32Array(n),cur=a,i,j,s,c;
  /* three passes of a separable box blur approximate a Gaussian */
  for(var it=0;it<3;it++){
    var o=new Float32Array(n);
    for(j=0;j<h;j++){
      var row=j*w;s=0;c=0;
      for(i=0;i<=r&&i<w;i++){s+=cur[row+i];c++;}
      for(i=0;i<w;i++){
        t[row+i]=s/c;
        if(i-r>=0){s-=cur[row+i-r];c--;}
        if(i+r+1<w){s+=cur[row+i+r+1];c++;}
      }
    }
    for(i=0;i<w;i++){
      s=0;c=0;
      for(j=0;j<=r&&j<h;j++){s+=t[j*w+i];c++;}
      for(j=0;j<h;j++){
        o[j*w+i]=s/c;
        if(j-r>=0){s-=t[(j-r)*w+i];c--;}
        if(j+r+1<h){s+=t[(j+r+1)*w+i];c++;}
      }
    }
    cur=o;
  }
  return cur;
}
function half(a,w,h){
  var w2=Math.max(1,w>>1),h2=Math.max(1,h>>1),o=new Float32Array(w2*h2);
  for(var y=0;y<h2;y++)for(var x=0;x<w2;x++){
    var x0=x*2,y0=y*2,x1=Math.min(w-1,x0+1),y1=Math.min(h-1,y0+1);
    o[y*w2+x]=(a[y0*w+x0]+a[y0*w+x1]+a[y1*w+x0]+a[y1*w+x1])*0.25;
  }
  return {a:o,w:w2,h:h2};
}
function samp(L,arr,x,y){
  var fx=x*L.s,fy=y*L.s,i=fx|0,j=fy|0;
  if(i>L.w-2)i=L.w-2;if(j>L.h-2)j=L.h-2;if(i<0)i=0;if(j<0)j=0;
  var tx=c01(fx-i),ty=c01(fy-j),k=j*L.w+i;
  return arr[k]*(1-tx)*(1-ty)+arr[k+1]*tx*(1-ty)+arr[k+L.w]*(1-tx)*ty+arr[k+L.w+1]*tx*ty;
}
/* levels of roughly sigma 0, 1.4, 2.8, 5.6, 9, 18 px */
async function pyramid(R,G,B,W,H,tick){
  var lv=[{s:1,w:W,h:H,R:R,G:G,B:B,sig:0}];
  function bl(L,r){return {s:L.s,w:L.w,h:L.h,R:boxBlur(L.R,L.w,L.h,r),G:boxBlur(L.G,L.w,L.h,r),B:boxBlur(L.B,L.w,L.h,r)};}
  function dn(L){var r=half(L.R,L.w,L.h),g=half(L.G,L.w,L.h),b=half(L.B,L.w,L.h);return {s:L.s/2,w:r.w,h:r.h,R:r.a,G:g.a,B:b.a};}
  var a=bl(lv[0],1);a.sig=1.4;lv.push(a);if(await tick())return null;
  var b=bl(a,1);b.sig=2.8;lv.push(b);if(await tick())return null;
  var c2=bl(dn(b),1);c2.sig=5.6;lv.push(c2);if(await tick())return null;
  var d=bl(c2,2);d.sig=9;lv.push(d);if(await tick())return null;
  var e=bl(dn(d),2);e.sig=18;lv.push(e);
  return lv;
}

/* ── Depth: the scene's own, or a guess ── */
function depthFor(W,H,p){
  var sd=window._sceneDepth;
  var useScene=p.depthFrom!=='ground'&&p.depthFrom!=='point'&&sd&&sd.W===W&&sd.H===H&&sd.fp&&AP.cvPrint&&sd.fp===AP.cvPrint();
  if(useScene)return {a:sd.a,from:'scene'};
  var a=new Float32Array(W*H);
  if(p.depthFrom==='point'){a.fill(-1);return {a:a,from:'point'};}
  /* ground-plane guess: the top of the frame is far, the bottom near */
  for(var y=0;y<H;y++){var d=y<H*0.45?0.95:0.95-0.9*(y-H*0.45)/(H*0.55);for(var x=0;x<W;x++)a[y*W+x]=d;}
  return {a:a,from:'ground'};
}
function metres(d){return d>=0.995?1e7:0.8*Math.pow(5000,d);}

/* ── The whole development ── */
async function develop(src,p,token,onProgress){
  var W=src.width,H=src.height,n=W*H;
  var R0=AP.rng((p.seed>>>0)||1);
  var last=performance.now(),stage=0,stages=9;
  async function tick(){
    if(performance.now()-last>40){await new Promise(function(r){setTimeout(r,0);});last=performance.now();}
    return token&&token.cancelled;
  }
  function step(){stage++;if(onProgress)onProgress(stage/stages);}
  var sg=src.getContext('2d',{willReadFrequently:true}),sd=sg.getImageData(0,0,W,H).data;
  var R=new Float32Array(n),G=new Float32Array(n),B=new Float32Array(n);
  /* white balance and exposure, in linear light */
  var kw=kelvin(p.wb),k65=kelvin(6500),gain=[k65[0]/kw[0],k65[1]/kw[1],k65[2]/kw[2]];
  var gl=gain[0]*0.2126+gain[1]*0.7152+gain[2]*0.0722;gain=gain.map(function(x){return x/gl;});
  var ev=Math.pow(2,p.exposure);
  for(var i=0;i<n;i++){
    var r=TO_LIN[sd[i*4]],g=TO_LIN[sd[i*4+1]],b=TO_LIN[sd[i*4+2]];
    /* lift near-white back above 1: lamps and suns are far brighter than paper white */
    var l=0.2126*r+0.7152*g+0.0722*b,lift=1+3*Math.pow(sstep(0.88,1,l),3);
    R[i]=r*lift*gain[0]*ev;G[i]=g*lift*gain[1]*ev;B[i]=b*lift*gain[2]*ev;
  }
  step();if(await tick())return null;
  /* fine surface texture where the picture is flat */
  if(p.detail>0){
    var amt=p.detail/100*0.09,gw=(W/3|0)+3,g1=new Float32Array(gw*((H/3|0)+3));for(var q=0;q<g1.length;q++)g1[q]=R0()*2-1;
    for(var y=0;y<H;y++)for(var x=0;x<W;x++){
      var fx=x/3,fy=y/3,xi=fx|0,yi=fy|0,ax=fx-xi,ay=fy-yi,k=yi*gw+xi;
      var nz=g1[k]+(g1[k+1]-g1[k])*ax+(g1[k+gw]-g1[k])*ay+(g1[k]-g1[k+1]-g1[k+gw]+g1[k+gw+1])*ax*ay;
      var m=1+nz*amt+(R0()-0.5)*amt*0.4,idx=y*W+x;
      R[idx]*=m;G[idx]*=m;B[idx]*=m;
    }
  }
  step();if(await tick())return null;
  /* depth of field */
  var D=depthFor(W,H,p);
  /* focal length is given as its 35mm equivalent; the real one scales with the sensor */
  var f=p.focal/1000*(p.sensor/36),N=FSTOPS[p.fi]||2.8,pxPerM=W/(p.sensor/1000);
  /* focus: on the focus point's depth (autofocus) or at a set distance */
  var focusD;
  if(D.from==='point'){focusD=-1;}
  else if(p.autofocus){
    /* the nearest solid thing in a box around the focus point */
    var fxp=W*0.5,fyp=H*(0.35+0.4*(1-p.focus/100)),best=1;
    for(var yy=Math.max(0,fyp-H*0.06|0);yy<Math.min(H,fyp+H*0.06);yy+=3)for(var xx=Math.max(0,fxp-W*0.08|0);xx<Math.min(W,fxp+W*0.08);xx+=3){var dv=D.a[(yy|0)*W+(xx|0)];if(dv<best)best=dv;}
    focusD=Math.min(0.97,best);
  } else focusD=0.02+0.96*p.focus/100;
  var sF=focusD<0?3:metres(focusD),blurK=f*f/(N*Math.max(1e-3,sF-f))*pxPerM;
  var coc=new Float32Array(n),anyBlur=false;
  for(i=0;i<n;i++){
    var cc;
    if(D.from==='point'){
      var px=i%W,py=(i/W)|0,dd=Math.hypot(px-W/2,py-H*(0.35+0.4*(1-p.focus/100)))/Math.hypot(W,H);
      cc=Math.max(0,dd-0.12)*blurK*2.2;
    } else {var z=metres(D.a[i]);cc=blurK*Math.abs(z-sF)/z;}
    coc[i]=Math.min(36,cc);if(cc>0.6)anyBlur=true;
  }
  step();if(await tick())return null;
  var lv=await pyramid(R,G,B,W,H,tick);if(!lv)return null;
  var R2=R,G2=G,B2=B;
  if(anyBlur){
    R2=new Float32Array(n);G2=new Float32Array(n);B2=new Float32Array(n);
    var sigs=lv.map(function(L){return L.sig;});
    for(i=0;i<n;i++){
      var s=coc[i]*0.45,x0=i%W,y0=(i/W)|0;
      if(s<0.3){R2[i]=R[i];G2[i]=G[i];B2[i]=B[i];continue;}
      var li=1;while(li<sigs.length-1&&sigs[li]<s)li++;
      var La=lv[li-1],Lb=lv[li],t=c01((s-sigs[li-1])/(sigs[li]-sigs[li-1]));
      R2[i]=samp(La,La.R,x0,y0)*(1-t)+samp(Lb,Lb.R,x0,y0)*t;
      G2[i]=samp(La,La.G,x0,y0)*(1-t)+samp(Lb,Lb.G,x0,y0)*t;
      B2[i]=samp(La,La.B,x0,y0)*(1-t)+samp(Lb,Lb.B,x0,y0)*t;
      if((i&65535)===0&&await tick())return null;
    }
  }
  step();
  /* veiling glare and halation: blurred highlights added back */
  if(p.glare>0||p.halation>0){
    var HR=new Float32Array(n),HG=new Float32Array(n),HB=new Float32Array(n);
    for(i=0;i<n;i++){var lum=0.2126*R2[i]+0.7152*G2[i]+0.0722*B2[i],k2=Math.max(0,lum-0.85)/Math.max(lum,1e-4);HR[i]=R2[i]*k2;HG[i]=G2[i]*k2;HB[i]=B2[i]*k2;}
    var q1=half(HR,W,H),q2=half(HG,W,H),q3=half(HB,W,H);
    var a1=half(q1.a,q1.w,q1.h),a2=half(q2.a,q2.w,q2.h),a3=half(q3.a,q3.w,q3.h);
    var Lq={s:0.25,w:a1.w,h:a1.h};
    var small=[boxBlur(a1.a,a1.w,a1.h,2),boxBlur(a2.a,a2.w,a2.h,2),boxBlur(a3.a,a3.w,a3.h,2)];
    var wide=[boxBlur(small[0],a1.w,a1.h,10),boxBlur(small[1],a1.w,a1.h,10),boxBlur(small[2],a1.w,a1.h,10)];
    if(await tick())return null;
    var gA=p.glare/100,hA=p.halation/100;
    for(i=0;i<n;i++){
      var xq=i%W,yq=(i/W)|0;
      var sr=samp(Lq,small[0],xq,yq),sgg=samp(Lq,small[1],xq,yq),sb=samp(Lq,small[2],xq,yq);
      var wr=samp(Lq,wide[0],xq,yq),wg=samp(Lq,wide[1],xq,yq),wb=samp(Lq,wide[2],xq,yq);
      R2[i]+=gA*(sr*0.5+wr*0.9)+hA*(sr*0.9+sgg*0.2)*0.9;
      G2[i]+=gA*(sgg*0.5+wg*0.9)+hA*sgg*0.15;
      B2[i]+=gA*(sb*0.5+wb*0.9);
      if((i&131071)===0&&await tick())return null;
    }
  }
  step();
  /* the lens: distortion, lateral chromatic aberration, soft corners, cos⁴ vignetting */
  var OR=new Float32Array(n),OG=new Float32Array(n),OB=new Float32Array(n);
  /* negative distortion is barrel (the frame bulges), positive is pincushion */
  var cx=W/2,cy=H/2,hd=Math.hypot(cx,cy),k1=-p.distortion/100*0.22,ca=p.ca/100*0.0045;
  var fpx=p.focal/36*W,soft=p.soft/100,vg=p.vignette/100,L1=lv[2];
  var proj=p.projection||'normal';
  /* a rectilinear wide-angle stretches what lies toward the edges */
  var ws=proj==='normal'&&p.focal<24?(24-p.focal)/10*0.07:0;
  /* fisheye: the picture is taken as a straight-line (rectilinear) view whose
     half-diagonal spans the angle a lens of this focal length would see, and
     re-projected so distance from the centre grows with angle (equidistant,
     r = f·θ) instead of with tan θ */
  var thS=Math.atan(21.6/Math.max(6,p.focal)),tS=Math.tan(thS);
  var Rmin=Math.min(cx,cy),Rc=Rmin*0.97;
  function bil(A,x,y){
    if(x<0)x=0;if(y<0)y=0;if(x>W-1.001)x=W-1.001;if(y>H-1.001)y=H-1.001;
    var xi=x|0,yi=y|0,tx=x-xi,ty=y-yi,k=yi*W+xi;
    return A[k]*(1-tx)*(1-ty)+A[k+1]*tx*(1-ty)+A[k+W]*(1-tx)*ty+A[k+W+1]*tx*ty;
  }
  for(var yo=0;yo<H;yo++){
    for(var xo=0;xo<W;xo++){
      var dxp=xo-cx,dyp=yo-cy,rp=Math.sqrt(dxp*dxp+dyp*dyp),r2,sc,vth,inside=1;
      if(proj==='fisheye'){
        /* full frame: the frame's corners land on the picture's corners */
        var rn=rp/hd,th=rn*thS;
        sc=rn>1e-6?(Math.tan(th)/tS)/rn:thS/tS;
        r2=rn*rn;vth=th*0.45;
      } else if(proj==='circular'){
        /* the whole view inside an image circle, black around it */
        var rc=rp/Rc,th2=Math.min(rc,1)*thS;
        inside=c01((Rc+0.75-rp)/1.5);
        sc=rp>1e-6?(Rmin*Math.tan(th2)/tS)/rp:Rmin*thS/(tS*Rc);
        r2=Math.min(1,rc*rc);vth=th2*0.45;
      } else {
        r2=rp*rp/(hd*hd);sc=(1+k1*r2)*(1-ws*r2);
        vth=Math.atan(Math.sqrt(r2)*hd/fpx);
      }
      var sxr=cx+dxp*sc*(1+ca),syr=cy+dyp*sc*(1+ca);
      var sxg=cx+dxp*sc,syg=cy+dyp*sc;
      var sxb=cx+dxp*sc*(1-ca),syb=cy+dyp*sc*(1-ca);
      var o=yo*W+xo;
      if(inside<=0){OR[o]=OG[o]=OB[o]=0;continue;}
      var rr=bil(R2,sxr,syr),gg=bil(G2,sxg,syg),bb=bil(B2,sxb,syb);
      if(soft>0&&r2>0.25){var w2=soft*sstep(0.25,1,r2)*0.8;rr=rr*(1-w2)+samp(L1,L1.R,sxr,syr)*w2;gg=gg*(1-w2)+samp(L1,L1.G,sxg,syg)*w2;bb=bb*(1-w2)+samp(L1,L1.B,sxb,syb)*w2;}
      /* the cosine-fourth law for the field angle, scaled by the vignette control */
      var c4=Math.pow(Math.cos(vth),4);
      var vig=(1-vg*(1-c4)*1.6-vg*0.25*r2)*inside;
      if(vig<0)vig=0;
      OR[o]=rr*vig;OG[o]=gg*vig;OB[o]=bb*vig;
    }
    if((yo&31)===0&&await tick())return null;
  }
  step();
  /* the sensor or film: noise in linear light, before the tone curve */
  var med=p.medium,isoG=p.iso/100;
  if(med==='digital'){
    var shot=0.00025*isoG,read=0.0002*isoG;
    /* a Bayer mosaic: each photosite records one colour, with its own noise */
    var M=new Float32Array(n);
    function gauss(){var u=R0()||1e-9,v2=R0();return Math.sqrt(-2*Math.log(u))*Math.cos(6.2831853*v2);}
    for(var yb=0;yb<H;yb++)for(var xb=0;xb<W;xb++){
      var ob=yb*W+xb,ch=(yb&1)?((xb&1)?2:1):((xb&1)?1:0);
      var val=ch===0?OR[ob]:ch===1?OG[ob]:OB[ob];
      val=Math.max(0,val);
      M[ob]=val+gauss()*Math.sqrt(val*shot+read*read);
    }
    if(await tick())return null;
    /* bilinear demosaicing */
    function at(x,y){x=x<0?1:x>=W?W-2:x;y=y<0?1:y>=H?H-2:y;return M[y*W+x];}
    for(yb=0;yb<H;yb++)for(xb=0;xb<W;xb++){
      ob=yb*W+xb;var even=!(yb&1),ex=!(xb&1),m0=M[ob];
      var cross=(at(xb-1,yb)+at(xb+1,yb)+at(xb,yb-1)+at(xb,yb+1))*0.25,diag=(at(xb-1,yb-1)+at(xb+1,yb-1)+at(xb-1,yb+1)+at(xb+1,yb+1))*0.25;
      var hz=(at(xb-1,yb)+at(xb+1,yb))*0.5,vt=(at(xb,yb-1)+at(xb,yb+1))*0.5;
      if(even&&ex){OR[ob]=m0;OG[ob]=cross;OB[ob]=diag;}
      else if(!even&&!ex){OB[ob]=m0;OG[ob]=cross;OR[ob]=diag;}
      else if(even){OG[ob]=m0;OR[ob]=hz;OB[ob]=vt;}
      else{OG[ob]=m0;OB[ob]=hz;OR[ob]=vt;}
    }
    if(await tick())return null;
    /* the camera's noise reduction smooths colour noise but keeps luminance detail */
    var Yl=new Float32Array(n),CR=new Float32Array(n),CB=new Float32Array(n);
    for(i=0;i<n;i++){Yl[i]=0.299*OR[i]+0.587*OG[i]+0.114*OB[i];CR[i]=OR[i]-Yl[i];CB[i]=OB[i]-Yl[i];}
    var nr=Math.min(3,1+Math.floor(p.iso/1600));
    CR=boxBlur(CR,W,H,nr);CB=boxBlur(CB,W,H,nr);
    for(i=0;i<n;i++){OR[i]=Yl[i]+CR[i];OB[i]=Yl[i]+CB[i];OG[i]=(Yl[i]-0.299*OR[i]-0.114*OB[i])/0.587;}
  }
  step();if(await tick())return null;
  /* tone: a filmic curve (Narkowicz's ACES fit) or a film stock's response */
  var out=document.createElement('canvas');out.width=W;out.height=H;
  var og=out.getContext('2d'),img=og.createImageData(W,H),dd2=img.data;
  function aces(x){x*=0.72;return c01((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14));}
  var grainAmt=(med==='digital'?0:p.grain/100);
  var GR=null;
  if(grainAmt>0){
    /* clumped grain: white noise softened, so grains have size */
    var wn=new Float32Array(n);for(i=0;i<n;i++)wn[i]=R0()-0.5;
    GR=boxBlur(wn,W,H,1);
  }
  for(i=0;i<n;i++){
    var r3=OR[i],g3=OG[i],b3=OB[i],lr,lg2,lb;
    if(med==='bw film'){
      /* panchromatic film through a yellow filter: blue skies darken a little */
      var lum2=r3*0.34+g3*0.56+b3*0.10;
      var t2=aces(lum2*0.95);t2=t2*t2*(3-2*t2)*0.35+t2*0.65;
      lr=lg2=lb=t2;
    } else if(med==='colour film'){
      /* a negative stock printed warm: soft shoulder, lifted toe, gentle saturation */
      lr=aces(r3*1.02)*0.94+0.03;lg2=aces(g3)*0.93+0.028;lb=aces(b3*0.95)*0.9+0.035;
      var mlum=(lr+lg2+lb)/3;lr=mlum+(lr-mlum)*0.92;lg2=mlum+(lg2-mlum)*0.92;lb=mlum+(lb-mlum)*0.92;
    } else if(med==='slide film'){
      lr=aces(r3*1.05);lg2=aces(g3*1.05);lb=aces(b3*1.05);
      var sl=(lr+lg2+lb)/3;lr=sl+(lr-sl)*1.25;lg2=sl+(lg2-sl)*1.25;lb=sl+(lb-sl)*1.25;
      lr=lr*lr*(3-2*lr)*0.4+lr*0.6;lg2=lg2*lg2*(3-2*lg2)*0.4+lg2*0.6;lb=lb*lb*(3-2*lb)*0.4+lb*0.6;
    } else {lr=aces(r3);lg2=aces(g3);lb=aces(b3);}
    if(GR){
      /* grain shows most in the mid-tones */
      var gl2=(lr+lg2+lb)/3,gmag=GR[i]*grainAmt*0.55*(0.35+Math.sqrt(Math.max(0,gl2*(1-gl2)))*1.3);
      lr+=gmag;lg2+=gmag;lb+=gmag;
    }
    var o2=i*4;dd2[o2]=enc(lr);dd2[o2+1]=enc(lg2);dd2[o2+2]=enc(lb);dd2[o2+3]=255;
  }
  og.putImageData(img,0,0);
  step();if(await tick())return null;
  /* the camera's sharpening: an unsharp mask on the developed image */
  if(p.sharpen>0){
    var im2=og.getImageData(0,0,W,H),dt=im2.data,amt2=p.sharpen/100*0.9;
    var Y=new Float32Array(n);for(i=0;i<n;i++)Y[i]=dt[i*4]*0.299+dt[i*4+1]*0.587+dt[i*4+2]*0.114;
    var Yb=boxBlur(Y,W,H,1);
    for(i=0;i<n;i++){var dl=(Y[i]-Yb[i])*amt2;dt[i*4]+=dl;dt[i*4+1]+=dl;dt[i*4+2]+=dl;}
    og.putImageData(im2,0,0);
  }
  /* the aperture's rotation, shared by bokeh and starbursts */
  var rot=R0()*Math.PI;
  /* bokeh: bright out-of-focus points take the shape of the aperture */
  if(anyBlur){
    var blades=p.blades==='hex'?6:p.blades==='hept'?7:0;
    var count=0,limit=7000;
    og.save();og.globalCompositeOperation='lighter';
    for(var by=1;by<H-1&&count<limit;by+=2)for(var bx=1;bx<W-1&&count<limit;bx+=2){
      var bi=by*W+bx,cr=coc[bi];if(cr<3)continue;
      var lumb=0.2126*R[bi]+0.7152*G[bi]+0.0722*B[bi];if(lumb<1.25)continue;
      if(R0()>2/Math.max(2,cr*0.6))continue;
      var rad=cr,al=Math.min(0.5,(lumb-1)*0.18)/Math.max(1,rad*rad/40);
      if(al<0.004)continue;
      var mx=Math.max(R[bi],G[bi],B[bi]);
      og.fillStyle='rgba('+enc(R[bi]/mx*0.9)+','+enc(G[bi]/mx*0.9)+','+enc(B[bi]/mx*0.9)+','+al.toFixed(3)+')';
      og.beginPath();
      if(blades){for(var e=0;e<blades;e++){var an=rot+e*2*Math.PI/blades;if(e)og.lineTo(bx+Math.cos(an)*rad,by+Math.sin(an)*rad);else og.moveTo(bx+Math.cos(an)*rad,by+Math.sin(an)*rad);}og.closePath();}
      else og.arc(bx,by,rad,0,6.2832);
      og.fill();count++;
    }
    og.restore();
  }
  /* diffraction starbursts on the brightest small sources, more at small apertures */
  if(p.stars>0){
    var pts=[];
    for(var sy2=2;sy2<H-2;sy2+=3)for(var sx2=2;sx2<W-2;sx2+=3){
      var si=sy2*W+sx2,ls=0.2126*R[si]+0.7152*G[si]+0.0722*B[si];
      if(ls>2.6&&coc[si]<4)pts.push([sx2,sy2,ls]);
    }
    pts.sort(function(a,b){return b[2]-a[2];});
    var used=[],nb=p.blades==='hex'?6:p.blades==='hept'?14:8,str=p.stars/100*Math.min(1.5,N/8);
    og.save();og.globalCompositeOperation='lighter';
    for(var pi2=0;pi2<pts.length&&used.length<50;pi2++){
      var pt=pts[pi2];if(used.some(function(u){return Math.abs(u[0]-pt[0])<12&&Math.abs(u[1]-pt[1])<12;}))continue;
      used.push(pt);
      var len=Math.max(W,H)*0.03*Math.sqrt(pt[2]-1)*str;
      for(var ray=0;ray<nb;ray++){
        var ang=rot+ray*Math.PI*2/nb,ex2=pt[0]+Math.cos(ang)*len,ey2=pt[1]+Math.sin(ang)*len;
        var lg3=og.createLinearGradient(pt[0],pt[1],ex2,ey2);
        lg3.addColorStop(0,'rgba(255,245,230,'+(0.55*str).toFixed(3)+')');lg3.addColorStop(1,'rgba(255,245,230,0)');
        og.strokeStyle=lg3;og.lineWidth=1.2;og.beginPath();og.moveTo(pt[0],pt[1]);og.lineTo(ex2,ey2);og.stroke();
      }
    }
    og.restore();
  }
  step();
  return {canvas:out,depthFrom:D.from,focus:focusD<0?null:sF,N:N};
}

/* ── Preview / apply ── */
var S={active:false,ov:new AP.Overlay('cam-pv'),src:null,fp:null,token:null,running:false,timer:0,poll:0,result:null};
function say(t){var m=el&&el.querySelector('#cam-msg');if(m)m.textContent=t;AP.status('Camera & Lens: '+t);}
function schedule(){if(S.timer)clearTimeout(S.timer);S.timer=setTimeout(run,220);}
function fmtM(m){return m>=1e6?'infinity':m>=100?Math.round(m)+' m':m>=10?m.toFixed(0)+' m':m.toFixed(1)+' m';}
async function run(){
  S.timer=0;
  if(!S.active){S.active=true;S.src=null;S.ov.show();startPoll();}
  if(!S.src||AP.fingerprint()!==S.fp){S.src=AP.capture();S.fp=AP.fingerprint();}
  if(S.token)S.token.cancelled=true;
  var token={cancelled:false};S.token=token;S.running=true;setRunning(true);
  var t0=performance.now();
  say('Developing…');
  var res=await develop(S.src,clone(P),token,function(f){say('Developing… '+Math.round(f*100)+'%');});
  if(token.cancelled||!res)return;
  var c=S.ov.canvas();if(c.width!==cv.width)c.width=cv.width;if(c.height!==cv.height)c.height=cv.height;
  c.getContext('2d').drawImage(res.canvas,0,0);
  S.result=res.canvas;S.running=false;setRunning(false);
  var dn={scene:'depth from the scene',ground:'depth guessed (top far, bottom near)',point:'blur around the focus point'}[res.depthFrom];
  say(P.focal+'mm f/'+res.N+(res.focus?', focused at '+fmtM(res.focus):'')+', '+dn+'. Developed in '+((performance.now()-t0)/1000).toFixed(1)+' s. Apply to keep it.');
}
function startPoll(){stopPoll();S.poll=setInterval(function(){if(!S.active)return stopPoll();if(S.running)return;if(AP.fingerprint()!==S.fp){S.src=null;schedule();}},1000);}
function stopPoll(){if(S.poll){clearInterval(S.poll);S.poll=0;}}
function endPreview(){
  if(S.timer){clearTimeout(S.timer);S.timer=0;}
  if(S.token)S.token.cancelled=true;
  S.running=false;setRunning(false);stopPoll();
  S.active=false;S.src=null;S.result=null;S.ov.hide();
}
function apply(){
  if(!S.active||!S.result){say(S.running?'Still developing: wait for it, then Apply.':'Press Take photo first.');return false;}
  if(AP.fingerprint()!==S.fp){say('The canvas changed: developing again…');S.src=null;schedule();return false;}
  var r=S.result;endPreview();AP.commit(r,'Camera & Lens');say('Applied.');return true;
}

/* ── Panel ── */
var el=null,open=false,pos=null;
function setRunning(on){if(el)el.querySelector('#cam-apply').disabled=!!on;}
var SL={
  'cam-focal':['focal',8,200,1,function(v){return v+' mm';}],
  'cam-fi':['fi',0,FSTOPS.length-1,1,function(v){return 'f/'+FSTOPS[v];}],
  'cam-focus':['focus',0,100,1,function(v){return v+'%';}],
  'cam-exposure':['exposure',-20,20,1,function(v){return (v>0?'+':'')+(v/10).toFixed(1)+' EV';},10],
  'cam-wb':['wb',2500,10000,100,function(v){return v+' K';}],
  'cam-iso':['iso',100,12800,100,function(v){return 'ISO '+v;}],
  'cam-distortion':['distortion',-100,100,1,function(v){return v;}],
  'cam-ca':['ca',0,100,1,function(v){return v+'%';}],
  'cam-vignette':['vignette',0,100,1,function(v){return v+'%';}],
  'cam-soft':['soft',0,100,1,function(v){return v+'%';}],
  'cam-glare':['glare',0,100,1,function(v){return v+'%';}],
  'cam-stars':['stars',0,100,1,function(v){return v+'%';}],
  'cam-halation':['halation',0,100,1,function(v){return v+'%';}],
  'cam-grain':['grain',0,100,1,function(v){return v+'%';}],
  'cam-sharpen':['sharpen',0,100,1,function(v){return v+'%';}],
  'cam-detail':['detail',0,100,1,function(v){return v+'%';}]
};
function build(){
  if(el)return;
  var css=document.createElement('style');
  css.textContent=[
    '#cam-panel{display:none;position:fixed;z-index:610;width:350px;max-height:calc(100vh - 40px);background:#1b2226;',
    '  border:1px solid rgba(255,255,255,0.22);border-radius:8px;box-shadow:0 10px 50px rgba(0,0,0,0.85);font-family:inherit;overflow:hidden;flex-direction:column;color:#fff;}',
    '#cam-panel.open{display:flex;}',
    '#cam-head{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:10px 14px;border-bottom:1px solid rgba(255,255,255,0.12);background:rgba(0,0,0,0.2);cursor:grab;user-select:none;-webkit-user-select:none;}',
    '#cam-head h2{margin:0;font-size:13px;letter-spacing:.14em;text-transform:uppercase;font-weight:700;color:#fff;}',
    '#cam-head p{margin:2px 0 0;font-size:12px;color:#fff;line-height:1.4;}',
    '#cam-body{padding:12px 14px;overflow-y:auto;flex:1;}',
    '.cam-sec{font-size:12px;letter-spacing:.12em;text-transform:uppercase;color:#fff;font-weight:700;margin:12px 0 6px;}',
    '.cam-sec:first-child{margin-top:0;}',
    '.cam-row{display:flex;align-items:center;gap:8px;margin-bottom:8px;}',
    '.cam-lab{font-size:12px;color:#fff;min-width:96px;}',
    '.cam-val{font-size:12px;color:#fff;min-width:58px;text-align:right;}',
    '.cam-row input[type=range]{flex:1;min-width:0;accent-color:#9fd3ff;}',
    '.cam-seg{display:grid;grid-template-columns:repeat(3,1fr);gap:4px;margin-bottom:8px;}',
    '.cam-seg.two{grid-template-columns:repeat(2,1fr);}',
    '.cam-seg button{min-height:32px;padding:6px 4px;font:inherit;font-size:12px;color:#fff;background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.25);border-radius:4px;cursor:pointer;}',
    '.cam-seg button[aria-checked=true]{background:rgba(159,211,255,0.26);border-color:#9fd3ff;}',
    '#cam-panel button:focus-visible,#cam-panel input:focus-visible{outline:2px solid #9fd3ff;outline-offset:2px;}',
    '.cam-check{display:flex;align-items:center;gap:8px;font-size:12px;color:#fff;margin:0 0 8px;cursor:pointer;}',
    '.cam-check input{width:18px;height:18px;accent-color:#9fd3ff;}',
    '.cam-btn{min-height:34px;padding:6px 10px;font:inherit;font-size:12px;color:#fff;background:rgba(255,255,255,0.08);border:1px solid rgba(255,255,255,0.3);border-radius:4px;cursor:pointer;}',
    '.cam-btn:disabled{opacity:.5;cursor:default;}',
    '.cam-btn.main{background:rgba(159,211,255,0.25);border-color:#9fd3ff;font-weight:700;letter-spacing:.08em;text-transform:uppercase;}',
    '.cam-actions{display:flex;gap:6px;margin-top:12px;padding-top:10px;border-top:1px solid rgba(255,255,255,0.12);}',
    '.cam-actions .cam-btn{flex:1;}',
    '#cam-seed{width:110px;font:inherit;font-size:16px;padding:4px 6px;background:rgba(0,0,0,0.3);color:#fff;border:1px solid rgba(255,255,255,0.3);border-radius:4px;}',
    '#cam-msg{font-size:12px;color:#fff;line-height:1.5;margin:10px 0 0;min-height:18px;}',
    '.cam-note{font-size:12px;color:#fff;line-height:1.5;margin:10px 0 0;}'
  ].join('\n');
  document.head.appendChild(css);
  function row(label,id,hint){var d=SL[id],sc=d[5]||1;return '<label class="cam-row" for="'+id+'"><span class="cam-lab">'+label+'</span><input type="range" id="'+id+'" min="'+d[1]+'" max="'+d[2]+'" step="'+d[3]+'" title="'+hint+'"><span class="cam-val" id="'+id+'-v"></span></label>';}
  function seg(name,list,label,cls){return '<div class="cam-seg'+(cls?' '+cls:'')+'" role="radiogroup" aria-label="'+label+'" data-name="'+name+'">'+list.map(function(o){return '<button type="button" role="radio" data-v="'+o[0]+'">'+o[1]+'</button>';}).join('')+'</div>';}
  el=document.createElement('section');el.id='cam-panel';el.setAttribute('aria-label','Camera and Lens');
  el.innerHTML=[
    '<div id="cam-head"><div><h2>Camera &amp; Lens</h2><p>Make the canvas look photographed</p></div><button type="button" class="cam-btn" id="cam-close">Close</button></div>',
    '<div id="cam-body">',
    '<div class="cam-sec">Camera</div>',
    seg('preset',Object.keys(PRESETS).map(function(k){return [k,PRESETS[k].label];}),'Camera preset'),
    '<div class="cam-sec">Lens</div>',
    row('Focal length','cam-focal','Wide angle to telephoto; with the aperture it sets how shallow the focus is'),
    row('Aperture','cam-fi','Wider apertures (smaller f-numbers) blur more in front of and behind the focus'),
    '<span class="cam-lab" style="display:block;margin-bottom:4px">Projection</span>',
    seg('projection',[['normal','Normal'],['fisheye','Fisheye'],['circular','Circular fisheye']],'Projection'),
    '<label class="cam-check"><input type="checkbox" id="cam-af"> Autofocus on the nearest thing at the focus point</label>',
    row('Focus point','cam-focus','Low: near the bottom of the frame; high: further up (or the focus distance without autofocus)'),
    '<span class="cam-lab" style="display:block;margin-bottom:4px">Aperture shape (bokeh)</span>',
    seg('blades',[['round','Round'],['hex','6 blades'],['hept','7 blades']],'Aperture shape'),
    row('Distortion','cam-distortion','Negative: barrel (wide lenses); positive: pincushion (long lenses). Fisheye projections set their own.'),
    row('Colour fringing','cam-ca','Lateral chromatic aberration toward the corners'),
    row('Vignetting','cam-vignette','Light fall-off toward the corners (the cosine-fourth law)'),
    row('Soft corners','cam-soft','Sharpness falling off toward the edges'),
    row('Glare','cam-glare','Veiling glare: light scattering around bright areas'),
    row('Starbursts','cam-stars','Diffraction spikes on bright points, stronger at small apertures'),
    '<div class="cam-sec">Exposure</div>',
    row('Exposure','cam-exposure','In stops'),
    row('White balance','cam-wb','The colour temperature the camera assumes: lower looks cooler, higher warmer'),
    '<div class="cam-sec">Sensor or film</div>',
    seg('medium',[['digital','Digital'],['colour film','Colour film'],['slide film','Slide film'],['bw film','B&W film']],'Sensor or film','two'),
    row('ISO','cam-iso','Sensor gain: higher ISO, more noise'),
    row('Film grain','cam-grain','Grain size and strength (film only)'),
    row('Halation','cam-halation','The red glow film shows around bright lights'),
    row('Sharpening','cam-sharpen','The camera’s own sharpening'),
    row('Surface detail','cam-detail','Fine texture on flat areas, since nothing real is perfectly smooth'),
    '<div class="cam-sec">Depth</div>',
    seg('depthFrom',[['auto','From the scene'],['ground','Ground guess'],['point','Focus point']],'Depth from'),
    '<div class="cam-row"><label for="cam-seed" class="cam-lab" style="min-width:0">Seed</label><input id="cam-seed" type="number" min="1" max="999999" step="1" inputmode="numeric"><button type="button" class="cam-btn" id="cam-again" style="flex:1">New grain</button></div>',
    '<p id="cam-msg" role="status" aria-live="polite">Pick a camera and press Take photo. Scene engines record real depth, so focus falls where a lens would put it.</p>',
    '<div class="cam-actions">',
    '<button type="button" class="cam-btn" id="cam-shoot">Take photo</button>',
    '<button type="button" class="cam-btn main" id="cam-apply">Apply</button>',
    '<button type="button" class="cam-btn" id="cam-compare" aria-pressed="false" title="Hold to see the original">Hold: original</button>',
    '<button type="button" class="cam-btn" id="cam-revert">Revert</button>',
    '</div>',
    '<p class="cam-note">Works on whatever is on the canvas. Lighting, atmosphere and colour grading stay on top. Apply saves an undo step.</p>',
    '</div>'
  ].join('');
  document.body.appendChild(el);
  if(window.registerPanel)window.registerPanel('cam-panel');
  var head=el.querySelector('#cam-head');
  head.addEventListener('pointerdown',function(e){
    if(e.target.closest('button'))return;
    e.preventDefault();var r=el.getBoundingClientRect(),sx=e.clientX,sy=e.clientY;
    function mv(ev){var nl=Math.max(0,Math.min(window.innerWidth-60,r.left+ev.clientX-sx)),nt=Math.max(0,Math.min(window.innerHeight-40,r.top+ev.clientY-sy));el.style.left=nl+'px';el.style.top=nt+'px';pos={left:nl,top:nt};}
    function up(){document.removeEventListener('pointermove',mv);document.removeEventListener('pointerup',up);document.removeEventListener('pointercancel',up);}
    document.addEventListener('pointermove',mv);document.addEventListener('pointerup',up);document.addEventListener('pointercancel',up);
  });
  el.querySelector('#cam-close').addEventListener('click',close);
  Object.keys(SL).forEach(function(id){
    var d=SL[id],inp=el.querySelector('#'+id),sc=d[5]||1;
    inp.addEventListener('input',function(){P[d[0]]=+inp.value/sc;el.querySelector('#'+id+'-v').textContent=d[4](+inp.value);P.preset='custom';syncSeg();});
    inp.addEventListener('change',function(){if(S.active)schedule();});
  });
  el.querySelector('#cam-af').addEventListener('change',function(e){P.autofocus=e.target.checked;if(S.active)schedule();});
  el.querySelectorAll('.cam-seg').forEach(function(sg){
    sg.addEventListener('click',function(e){var b=e.target.closest('button');if(!b)return;
      if(sg.dataset.name==='preset')applyPreset(b.dataset.v);else{P[sg.dataset.name]=b.dataset.v;}
      sync();if(S.active||sg.dataset.name==='preset')schedule();});
  });
  var seedIn=el.querySelector('#cam-seed');
  seedIn.addEventListener('change',function(){var v=parseInt(seedIn.value,10);P.seed=(isNaN(v)||v<1)?1:Math.min(999999,v);seedIn.value=P.seed;if(S.active)schedule();});
  el.querySelector('#cam-again').addEventListener('click',function(){P.seed=1+Math.floor(Math.random()*999999);seedIn.value=P.seed;schedule();});
  el.querySelector('#cam-shoot').addEventListener('click',schedule);
  el.querySelector('#cam-apply').addEventListener('click',apply);
  el.querySelector('#cam-revert').addEventListener('click',function(){var was=S.active;endPreview();say(was?'Preview removed: the canvas is unchanged.':'Nothing to revert.');});
  AP.wireCompare(el.querySelector('#cam-compare'),S.ov,function(){return S.active&&!!S.result;});
  sync();
}
function syncSeg(){
  el.querySelectorAll('.cam-seg').forEach(function(sg){sg.querySelectorAll('button').forEach(function(b){b.setAttribute('aria-checked',String(P[sg.dataset.name])===b.dataset.v?'true':'false');});});
}
function sync(){
  if(!el)return;
  syncSeg();
  Object.keys(SL).forEach(function(id){var d=SL[id],sc=d[5]||1,v=Math.round(P[d[0]]*sc);el.querySelector('#'+id).value=v;el.querySelector('#'+id+'-v').textContent=d[4](v);});
  el.querySelector('#cam-af').checked=!!P.autofocus;
  el.querySelector('#cam-seed').value=P.seed;
}
function openPanel(){
  build();if(open)return;open=true;
  if(pos){el.style.left=pos.left+'px';el.style.top=pos.top+'px';}
  else{var tb=document.getElementById('tb');if(tb){var r=tb.getBoundingClientRect();el.style.left=Math.max(4,r.left-358)+'px';el.style.top='10px';}else{el.style.left='50px';el.style.top='40px';}}
  el.classList.add('open');if(window.bringToFront)window.bringToFront('cam-panel');
  AP.status('Camera & Lens: pick a camera and press Take photo');
}
function close(){open=false;if(el)el.classList.remove('open');if(S.active){endPreview();AP.status('Camera & Lens closed: the canvas is unchanged');}}
var _prev=window.setTool_ps;
window.setTool_ps=function(t){if(_prev)_prev(t);if(t==='camera')openPanel();else close();};

/* scripting hooks: _CAMERA.render(params) resolves to a canvas without
   touching the page; _CAMERA.apply(params) develops and applies. The
   aperture can be given as fi (an index into FSTOPS) or as fstop, an
   f-number, which takes the nearest stop (Autonomous Mode recipes use it) */
window._CAMERA={
  presets:function(){return clone(PRESETS);},
  fstops:function(){return FSTOPS.slice();},
  render:async function(params){
    var p=clone(DEFAULTS);if(params&&params.preset&&PRESETS[params.preset]){Object.keys(PRESETS[params.preset]).forEach(function(k){if(k!=='label')p[k]=PRESETS[params.preset][k];});}
    Object.assign(p,params||{});
    if(p.fstop!=null){var want=+p.fstop,best=p.fi;if(isFinite(want)){best=0;FSTOPS.forEach(function(f,i){if(Math.abs(f-want)<Math.abs(FSTOPS[best]-want))best=i;});}p.fi=best;delete p.fstop;}
    var res=await develop(AP.capture(),p,null,null);return res&&res.canvas;
  },
  apply:async function(params){var c2=await this.render(params);endPreview();AP.commit(c2,'Camera & Lens');return true;},
  open:openPanel,close:close
};

})();
