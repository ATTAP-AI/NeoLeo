/* ══════════════════════════════════════════════════════════════
   PAINT FROM A PICTURE — repaint what is on the canvas in a real medium
     oil         layered brush strokes, broad to fine, that follow the
                 forms of the picture (after Hertzmann's painterly
                 rendering), each a bundle of bristle lines with ridges
     watercolour tonal washes glazed light to dark, wobbled edges that dry
                 darker, granulation, white paper kept for highlights
     pencil      hatching that builds tone in up to four directions, and
                 contour lines that follow the picture's edges
     charcoal    smudged tones caught on the paper's tooth, bold strokes
                 on the strongest edges, highlights lifted in white
     pastel      short strokes of colour along the forms, broken by the
                 grain of a toned paper

   It works only from what is already on the canvas, so the picture it
   repaints is something made in NeoLeo; it has no way to bring in
   outside images. Strokes follow the edge tangent flow: the direction
   along the picture's edges, from its smoothed structure tensor.
   Everything is seeded; the preview sits on its own canvas and Apply
   saves one undo step.
   ══════════════════════════════════════════════════════════════ */
(function(){

var AP=window._artworkPreview;
var DEFAULTS={medium:'oil',detail:60,size:50,loose:35,texture:55,ground:'auto',seed:1};
function clone(o){return JSON.parse(JSON.stringify(o));}
var P=clone(DEFAULTS);
function c01(v){return v<0?0:v>1?1:v;}
function cl(v){return v<0?0:v>255?255:v;}
function sstep(a,b,x){x=(x-a)/(b-a);x=x<0?0:x>1?1:x;return x*x*(3-2*x);}
function rgba(c,a){return 'rgba('+Math.round(cl(c[0]))+','+Math.round(cl(c[1]))+','+Math.round(cl(c[2]))+','+c01(a).toFixed(3)+')';}

/* ── Analysis: the picture at a working size, its tones, colours and flow ── */
function blurF(a,w,h,r){
  if(r<1)return a.slice();
  var t=new Float32Array(a.length),o=new Float32Array(a.length),i,j,s,n;
  /* separable box blur, three times ≈ Gaussian */
  var cur=a.slice();
  for(var it=0;it<3;it++){
    for(j=0;j<h;j++){
      s=0;n=0;
      for(i=-r;i<=r;i++){if(i>=0&&i<w){s+=cur[j*w+i];n++;}}
      for(i=0;i<w;i++){
        t[j*w+i]=s/n;
        var ai=i-r,bi=i+r+1;
        if(ai>=0){s-=cur[j*w+ai];n--;}
        if(bi<w){s+=cur[j*w+bi];n++;}
      }
    }
    for(i=0;i<w;i++){
      s=0;n=0;
      for(j=-r;j<=r;j++){if(j>=0&&j<h){s+=t[j*w+i];n++;}}
      for(j=0;j<h;j++){
        o[j*w+i]=s/n;
        var aj=j-r,bj=j+r+1;
        if(aj>=0){s-=t[aj*w+i];n--;}
        if(bj<h){s+=t[bj*w+i];n++;}
      }
    }
    cur=o.slice();
  }
  return cur;
}
function analyse(src,maxSide){
  var W=src.width,H=src.height,k=Math.min(1,maxSide/Math.max(W,H));
  var w=Math.max(8,Math.round(W*k)),h=Math.max(8,Math.round(H*k));
  var c=document.createElement('canvas');c.width=w;c.height=h;
  var g=c.getContext('2d',{willReadFrequently:true});g.imageSmoothingQuality='high';g.drawImage(src,0,0,w,h);
  var d=g.getImageData(0,0,w,h).data,n=w*h;
  var R=new Float32Array(n),G=new Float32Array(n),B=new Float32Array(n),L=new Float32Array(n);
  for(var i=0;i<n;i++){
    var a=d[i*4+3]/255;
    R[i]=d[i*4]*a+255*(1-a);G[i]=d[i*4+1]*a+255*(1-a);B[i]=d[i*4+2]*a+255*(1-a);
    L[i]=(0.299*R[i]+0.587*G[i]+0.114*B[i])/255;
  }
  /* structure tensor of the smoothed luminance */
  var Ls=blurF(L,w,h,1),E=new Float32Array(n),F=new Float32Array(n),Gt=new Float32Array(n),M=new Float32Array(n);
  for(var y=1;y<h-1;y++)for(var x=1;x<w-1;x++){
    var p=y*w+x;
    var gx=(Ls[p-w+1]+2*Ls[p+1]+Ls[p+w+1]-Ls[p-w-1]-2*Ls[p-1]-Ls[p+w-1])/8;
    var gy=(Ls[p+w-1]+2*Ls[p+w]+Ls[p+w+1]-Ls[p-w-1]-2*Ls[p-w]-Ls[p-w+1])/8;
    E[p]=gx*gx;F[p]=gx*gy;Gt[p]=gy*gy;M[p]=Math.sqrt(gx*gx+gy*gy);
  }
  var rad=Math.max(2,Math.round(Math.max(w,h)/120));
  E=blurF(E,w,h,rad);F=blurF(F,w,h,rad);Gt=blurF(Gt,w,h,rad);
  var ang=new Float32Array(n),coh=new Float32Array(n);
  for(var q=0;q<n;q++){
    /* the direction along the edges is perpendicular to the dominant gradient */
    ang[q]=0.5*Math.atan2(2*F[q],E[q]-Gt[q])+Math.PI/2;
    var tr=E[q]+Gt[q],det=Math.sqrt((E[q]-Gt[q])*(E[q]-Gt[q])+4*F[q]*F[q]);
    coh[q]=tr>1e-6?det/tr:0;
  }
  var mmax=0;for(q=0;q<n;q++)if(M[q]>mmax)mmax=M[q];
  if(mmax>0)for(q=0;q<n;q++)M[q]/=mmax;
  return {w:w,h:h,sx:w/W,sy:h/H,R:R,G:G,B:B,L:L,ang:ang,coh:coh,mag:M};
}
function sample(A,arr,x,y){
  var fx=x*A.sx,fy=y*A.sy,i=Math.max(0,Math.min(A.w-2,fx|0)),j=Math.max(0,Math.min(A.h-2,fy|0));
  var tx=c01(fx-i),ty=c01(fy-j),k=j*A.w+i;
  return arr[k]*(1-tx)*(1-ty)+arr[k+1]*tx*(1-ty)+arr[k+A.w]*(1-tx)*ty+arr[k+A.w+1]*tx*ty;
}
function angleAt(A,x,y){var i=Math.max(0,Math.min(A.w-1,(x*A.sx)|0)),j=Math.max(0,Math.min(A.h-1,(y*A.sy)|0));return A.ang[j*A.w+i];}
function colAt(A,x,y){return [sample(A,A.R,x,y),sample(A,A.G,x,y),sample(A,A.B,x,y)];}

/* blurred copies of the colour channels, for broad passes */
function blurred(A,r){
  var key='b'+r;if(A[key])return A[key];
  A[key]={w:A.w,h:A.h,sx:A.sx,sy:A.sy,R:blurF(A.R,A.w,A.h,r),G:blurF(A.G,A.w,A.h,r),B:blurF(A.B,A.w,A.h,r),L:blurF(A.L,A.w,A.h,r),ang:A.ang,coh:A.coh,mag:A.mag};
  return A[key];
}

/* ── Paper and canvas grounds ── */
var toothCache=null;
function tooth(W,H){
  if(toothCache&&toothCache.W===W&&toothCache.H===H)return toothCache.t;
  var R=AP.rng(0x7ea5e1),t=new Float32Array(W*H);
  function grid(s){var gw=(W/s|0)+3,gh=(H/s|0)+3,g=new Float32Array(gw*gh);for(var i=0;i<g.length;i++)g[i]=R();return {g:g,gw:gw,s:s};}
  function vn(G,x,y){var fx=x/G.s,fy=y/G.s,xi=fx|0,yi=fy|0,ax=fx-xi,ay=fy-yi;ax=ax*ax*(3-2*ax);ay=ay*ay*(3-2*ay);
    var g=G.g,gw=G.gw,k=yi*gw+xi;return g[k]+(g[k+1]-g[k])*ax+(g[k+gw]-g[k])*ay+(g[k]-g[k+1]-g[k+gw]+g[k+gw+1])*ax*ay;}
  /* paper grain: two scales of smooth bumps, very little pixel noise */
  var G1=grid(5),G2=grid(2);
  for(var y=0;y<H;y++)for(var x=0;x<W;x++)t[y*W+x]=0.6*vn(G1,x,y)+0.32*vn(G2,x,y)+0.08*R();
  toothCache={W:W,H:H,t:t};return t;
}
var GROUNDS={white:[250,248,244],cream:[240,232,214],grey:[176,174,168],warm:[184,150,116],blue:[120,138,156]};
function groundFor(p){
  if(p.ground!=='auto')return GROUNDS[p.ground]||GROUNDS.white;
  return {oil:[214,196,168],watercolor:GROUNDS.white,pencil:GROUNDS.white,charcoal:GROUNDS.cream,pastel:GROUNDS.warm}[p.medium];
}
function fillGround(g,W,H,col,p,weave){
  g.fillStyle=rgba(col,1);g.fillRect(0,0,W,H);
  var T=tooth(W,H),img=g.getImageData(0,0,W,H),d=img.data,amt=p.texture/100;
  for(var i=0;i<W*H;i++){
    var v=(T[i]-0.5)*28*amt;
    if(weave){var x=i%W,y=(i/W)|0;v+=((x%4<2)!==(y%4<2)?6:-6)*amt;}
    d[i*4]=cl(d[i*4]+v);d[i*4+1]=cl(d[i*4+1]+v);d[i*4+2]=cl(d[i*4+2]+v);
  }
  g.putImageData(img,0,0);
}
/* graphite, charcoal and pastel catch the peaks of the tooth: thin a
   stroke layer where the paper dips */
function applyTooth(layer,W,H,amt,thr){
  var g=layer.getContext('2d'),img=g.getImageData(0,0,W,H),d=img.data,T=tooth(W,H);
  for(var i=0;i<W*H;i++){
    var a=d[i*4+3];if(!a)continue;
    var keep=sstep(thr-0.4*amt,thr+0.4*amt,T[i]+(a/255-0.5)*0.7);
    d[i*4+3]=a*(1-amt+amt*keep);
  }
  g.putImageData(img,0,0);
}

/* ── Stroke tracing along the flow ── */
function trace(A,ref,x,y,len,step,stopDiff,c0){
  var pts=[[x,y]],a=angleAt(A,x,y),dx=Math.cos(a),dy=Math.sin(a);
  for(var dir=0;dir<2;dir++){
    var px=x,py=y,vx=dir?-dx:dx,vy=dir?-dy:dy,list=[];
    for(var s=0;s<len/2;s++){
      var na=angleAt(A,px,py),nx=Math.cos(na),ny=Math.sin(na);
      if(nx*vx+ny*vy<0){nx=-nx;ny=-ny;}
      vx=vx*0.5+nx*0.5;vy=vy*0.5+ny*0.5;var l=Math.hypot(vx,vy)||1;vx/=l;vy/=l;
      px+=vx*step;py+=vy*step;
      if(px<0||py<0||px>=A.w/A.sx||py>=A.h/A.sy)break;
      if(c0){var c=colAt(ref,px,py);if(Math.abs(c[0]-c0[0])+Math.abs(c[1]-c0[1])+Math.abs(c[2]-c0[2])>stopDiff)break;}
      list.push([px,py]);
    }
    if(dir)pts=list.reverse().concat(pts);else pts=pts.concat(list);
  }
  return pts;
}
function polyline(g,pts){g.beginPath();g.moveTo(pts[0][0],pts[0][1]);for(var i=1;i<pts.length-1;i++){var mx=(pts[i][0]+pts[i+1][0])/2,my=(pts[i][1]+pts[i+1][1])/2;g.quadraticCurveTo(pts[i][0],pts[i][1],mx,my);}g.lineTo(pts[pts.length-1][0],pts[pts.length-1][1]);}

/* ── The media ── */
async function paintOil(out,A,p,R,tick){
  var W=out.width,H=out.height,g=out.getContext('2d');
  fillGround(g,W,H,groundFor(p),p,true);
  var base=Math.max(W,H)*(0.006+0.018*p.size/100);
  var passes=[base*2.4,base*1.2,base*0.6];
  if(p.detail>55)passes.push(base*0.33);
  g.lineCap='round';
  for(var pi=0;pi<passes.length;pi++){
    var r=passes[pi],ref=blurred(A,Math.max(1,Math.round(r*A.sx*0.6)));
    var spacing=r*(pi===0?0.9:1.1),pts=[];
    for(var y=-spacing/2;y<H+spacing;y+=spacing)for(var x=-spacing/2;x<W+spacing;x+=spacing){
      var jx=x+(R()-0.5)*spacing,jy=y+(R()-0.5)*spacing;
      if(jx<0||jy<0||jx>=W||jy>=H)continue;
      /* finer passes only where the picture has detail at that scale */
      if(pi>0){var m=sample(A,A.mag,jx,jy);if(m<(0.01+0.12*(1-p.detail/100))*(pi/passes.length+0.4))continue;}
      pts.push([jx,jy,R()]);
    }
    pts.sort(function(a,b){return a[2]-b[2];});
    for(var s=0;s<pts.length;s++){
      var x0=pts[s][0],y0=pts[s][1],c=colAt(ref,x0,y0);
      var jit=(R()-0.5)*40*p.loose/100;
      c=[c[0]+jit+(R()-0.5)*10,c[1]+jit+(R()-0.5)*10,c[2]+jit+(R()-0.5)*10];
      var len=Math.round(4+8*(1-pi/passes.length)*(0.5+p.loose/100));
      var path=trace(A,ref,x0,y0,len,r*0.6,60+p.loose,c);
      if(path.length<2)path.push([x0+1,y0]);
      /* a bundle of bristle lines across the stroke */
      var nb=Math.max(3,Math.min(9,Math.round(r/3)));
      for(var b=0;b<nb;b++){
        var off=((b+0.5)/nb-0.5)*r*1.6,v=(R()-0.5)*24;
        var shifted=path.map(function(q,qi){
          var nq=path[Math.min(path.length-1,qi+1)],pq=path[Math.max(0,qi-1)],tx=nq[0]-pq[0],ty=nq[1]-pq[1],tl=Math.hypot(tx,ty)||1;
          return [q[0]-ty/tl*off,q[1]+tx/tl*off];
        });
        g.strokeStyle=rgba([c[0]+v,c[1]+v,c[2]+v],0.82);g.lineWidth=r*1.9/nb*1.4;
        polyline(g,shifted);g.stroke();
      }
      /* the ridge of thick paint catches light along one side */
      if(pi<2&&p.texture>20){
        g.strokeStyle=rgba([c[0]+40,c[1]+40,c[2]+40],0.16*p.texture/100);g.lineWidth=Math.max(1,r*0.18);
        var hl=path.map(function(q){return [q[0]-r*0.45,q[1]-r*0.45];});polyline(g,hl);g.stroke();
      }
      if(s%600===599&&await tick((pi+s/pts.length)/passes.length))return false;
    }
  }
  return true;
}

async function paintWatercolour(out,A,p,R,tick){
  var W=out.width,H=out.height,g=out.getContext('2d');
  fillGround(g,W,H,groundFor(p),p,false);
  var ref=blurred(A,Math.max(1,Math.round(Math.max(A.w,A.h)/(90+p.detail*1.6)))),w=A.w,h=A.h,n=w*h;
  var broad=blurred(A,Math.max(2,Math.round(Math.max(A.w,A.h)/(30+p.detail*0.4))));
  /* hand-painted edges: wobble the tones with low-frequency noise */
  var N=new Float32Array(n),gw=12,g1=[];for(var i=0;i<(gw+2)*(gw+2);i++)g1.push(R());
  for(var y=0;y<h;y++)for(var x=0;x<w;x++){
    var fx=x/w*gw,fy=y/h*gw,xi=fx|0,yi=fy|0,ax=fx-xi,ay=fy-yi;
    N[y*w+x]=g1[yi*(gw+2)+xi]*(1-ax)*(1-ay)+g1[yi*(gw+2)+xi+1]*ax*(1-ay)+g1[(yi+1)*(gw+2)+xi]*(1-ax)*ay+g1[(yi+1)*(gw+2)+xi+1]*ax*ay;
  }
  var layers=3+Math.round(p.detail/35),T=tooth(W,H);
  var sheet=document.createElement('canvas');sheet.width=w;sheet.height=h;var sg=sheet.getContext('2d');
  for(var k=0;k<layers;k++){
    var thr=1-(k+1)/(layers+1)*0.92;
    var mask=new Float32Array(n);
    for(var q=0;q<n;q++){var v=ref.L[q]+(N[q]-0.5)*0.08*(0.5+p.loose/100);mask[q]=sstep(thr+0.02,thr-0.02,v);}
    var soft=blurF(mask,w,h,Math.max(1,Math.round(Math.max(w,h)/220)));
    var img=sg.createImageData(w,h),d=img.data;
    for(q=0;q<n;q++){
      var m=soft[q];if(m<=0.01)continue;
      /* pigment gathers at the drying edge */
      var rim=c01((m-0.15)*3)*c01((0.95-m)*4)*0.6;
      var a=(0.14+rim*0.2)*Math.min(1,m*2);
      /* colour: the area's broad colour, pushed toward its own hue so glazes build richly */
      var r0=broad.R[q],g0=broad.G[q],b0=broad.B[q],lum=(r0*0.3+g0*0.59+b0*0.11);
      var sat=1.2;
      d[q*4]=cl(lum+(r0-lum)*sat);d[q*4+1]=cl(lum+(g0-lum)*sat);d[q*4+2]=cl(lum+(b0-lum)*sat);d[q*4+3]=a*255;
    }
    sg.putImageData(img,0,0);
    var layer=document.createElement('canvas');layer.width=W;layer.height=H;
    var lg=layer.getContext('2d');lg.imageSmoothingQuality='high';lg.drawImage(sheet,0,0,W,H);
    /* granulation into the paper's valleys */
    var li=lg.getImageData(0,0,W,H),ld=li.data,amt=p.texture/100;
    for(var z=0;z<W*H;z++){var aa=ld[z*4+3];if(!aa)continue;ld[z*4+3]=aa*(1+(0.5-T[z])*0.5*amt);}
    lg.putImageData(li,0,0);
    g.save();g.globalCompositeOperation='multiply';g.drawImage(layer,0,0);g.restore();
    if(await tick((k+1)/(layers+2)))return false;
  }
  /* a few dark accents with a small brush along the strongest edges */
  g.save();g.globalCompositeOperation='multiply';g.lineCap='round';
  var acc=Math.round((W*H/9000)*(0.3+p.detail/100));
  for(var s=0;s<acc;s++){
    var x0=R()*W,y0=R()*H;if(sample(A,A.mag,x0,y0)<0.35)continue;
    var c=colAt(ref,x0,y0),path=trace(A,ref,x0,y0,6,4,80,null);
    if(path.length<2)continue;
    g.strokeStyle=rgba([c[0]*0.75,c[1]*0.75,c[2]*0.75],0.35);g.lineWidth=1+R()*2.5;
    polyline(g,path);g.stroke();
  }
  g.restore();
  return true;
}

async function paintPencil(out,A,p,R,tick){
  var W=out.width,H=out.height,g=out.getContext('2d');
  fillGround(g,W,H,groundFor(p),p,false);
  var ref=blurred(A,1),layer=document.createElement('canvas');layer.width=W;layer.height=H;
  var lg=layer.getContext('2d');lg.lineCap='round';
  var graphite=[46,46,52];
  var spacing=Math.max(2.2,Math.max(W,H)*(0.0024+0.004*p.size/100));
  var levels=[0.18,0.38,0.58,0.78],baseAng=-0.6+(R()-0.5)*0.2;
  for(var li=0;li<levels.length;li++){
    var ang=baseAng+li*0.85,ca=Math.cos(ang),sa=Math.sin(ang),diag=Math.hypot(W,H);
    lg.strokeStyle=rgba(graphite,0.55+0.1*li);lg.lineWidth=0.9+0.3*li;
    for(var o=-diag/2;o<diag/2;o+=spacing*(1+li*0.12)){
      var seg=null,wob=(R()-0.5)*1.2;
      for(var t=-diag/2;t<diag/2;t+=3){
        var x=W/2+ca*t-sa*o+wob,y=H/2+sa*t+ca*o;
        var inside=x>=0&&y>=0&&x<W&&y<H;
        var dark=inside?1-sample(A,ref.L,x,y):0;
        var on=inside&&dark>levels[li]+(R()-0.5)*0.04;
        if(on){if(!seg)seg=[[x,y]];else seg.push([x,y]);}
        if((!on||t+3>=diag/2)&&seg){
          if(seg.length>1){lg.beginPath();lg.moveTo(seg[0][0],seg[0][1]);lg.lineTo(seg[seg.length-1][0]+(R()-0.5),seg[seg.length-1][1]+(R()-0.5));lg.stroke();}
          seg=null;
        }
      }
    }
    if(await tick((li+1)/(levels.length+2)))return false;
  }
  /* contour lines along the picture's edges */
  var n=Math.round((W*H/1500)*(0.4+p.detail/100));
  for(var s=0;s<n;s++){
    var x0=R()*W,y0=R()*H,m=sample(A,A.mag,x0,y0);
    if(m<0.18+0.3*(1-p.detail/100))continue;
    var path=trace(A,ref,x0,y0,8+Math.round(8*p.loose/100),3,999,null);
    if(path.length<2)continue;
    lg.strokeStyle=rgba(graphite,0.35+c01(m*1.6)*0.55);lg.lineWidth=0.8+m*1.8;
    polyline(lg,path);lg.stroke();
  }
  applyTooth(layer,W,H,p.texture/100*0.7,0.4);
  g.drawImage(layer,0,0);
  return true;
}

async function paintCharcoal(out,A,p,R,tick){
  var W=out.width,H=out.height,g=out.getContext('2d');
  var ground=groundFor(p);
  fillGround(g,W,H,ground,p,false);
  var soft=blurred(A,Math.max(2,Math.round(Math.max(A.w,A.h)/(60+p.detail))));
  /* powdery tone: charcoal laid and rubbed where the picture is dark */
  var tone=document.createElement('canvas');tone.width=A.w;tone.height=A.h;
  var tg=tone.getContext('2d'),img=tg.createImageData(A.w,A.h),d=img.data;
  for(var q=0;q<A.w*A.h;q++){var dark=Math.pow(1-soft.L[q],1.1);d[q*4]=24;d[q*4+1]=22;d[q*4+2]=22;d[q*4+3]=c01(dark*1.5)*245;}
  tg.putImageData(img,0,0);
  var layer=document.createElement('canvas');layer.width=W;layer.height=H;var lg=layer.getContext('2d');
  lg.imageSmoothingQuality='high';lg.drawImage(tone,0,0,W,H);
  if(await tick(0.3))return false;
  /* bold strokes on the strongest edges */
  lg.lineCap='round';
  var ref=blurred(A,1),n=Math.round((W*H/2600)*(0.4+p.detail/100));
  for(var s=0;s<n;s++){
    var x0=R()*W,y0=R()*H,m=sample(A,A.mag,x0,y0);
    if(m<0.22+0.25*(1-p.detail/100))continue;
    var path=trace(A,ref,x0,y0,6+Math.round(10*p.loose/100),4,999,null);
    if(path.length<2)continue;
    lg.strokeStyle=rgba([20,18,18],0.5+0.4*m);lg.lineWidth=1.5+m*Math.max(W,H)*0.006*(0.5+p.size/100);
    polyline(lg,path);lg.stroke();
  }
  applyTooth(layer,W,H,p.texture/100,0.5);
  g.drawImage(layer,0,0);
  if(await tick(0.7))return false;
  /* highlights lifted with white chalk on toned paper */
  var lum=(ground[0]*0.3+ground[1]*0.59+ground[2]*0.11)/255;
  if(lum<0.92){
    var hi=document.createElement('canvas');hi.width=W;hi.height=H;var hg=hi.getContext('2d');hg.lineCap='round';
    var m2=Math.round((W*H/1800));
    for(var k=0;k<m2;k++){
      var x=R()*W,y=R()*H,L=sample(A,soft.L,x,y);
      if(L<0.78)continue;
      var a=angleAt(A,x,y),len=Math.max(W,H)*0.012*(0.6+R());
      hg.strokeStyle=rgba([250,248,240],(L-0.78)*3);hg.lineWidth=2+R()*3;
      hg.beginPath();hg.moveTo(x-Math.cos(a)*len,y-Math.sin(a)*len);hg.lineTo(x+Math.cos(a)*len,y+Math.sin(a)*len);hg.stroke();
    }
    applyTooth(hi,W,H,p.texture/100,0.55);
    g.drawImage(hi,0,0);
  }
  return true;
}

async function paintPastel(out,A,p,R,tick){
  var W=out.width,H=out.height,g=out.getContext('2d');
  fillGround(g,W,H,groundFor(p),p,false);
  var base=Math.max(W,H)*(0.006+0.014*p.size/100);
  var passes=[[base*1.8,0.7],[base,0.85],[base*0.55,0.95]];
  for(var pi=0;pi<passes.length;pi++){
    var w=passes[pi][0],op=passes[pi][1],ref=blurred(A,Math.max(1,Math.round(w*A.sx*0.8)));
    var layer=document.createElement('canvas');layer.width=W;layer.height=H;var lg=layer.getContext('2d');lg.lineCap='round';
    var spacing=w*1.3,count=0;
    for(var y=0;y<H;y+=spacing)for(var x=0;x<W;x+=spacing){
      var jx=x+(R()-0.5)*spacing*1.4,jy=y+(R()-0.5)*spacing*1.4;
      if(pi===2&&sample(A,A.mag,jx,jy)<0.12+0.4*(1-p.detail/100))continue;
      var c=colAt(ref,jx,jy),l=(c[0]*0.3+c[1]*0.59+c[2]*0.11);
      /* pastel colour is pure and bright: lift saturation a little */
      var sat=1.25,j=(R()-0.5)*30*p.loose/100;
      c=[l+(c[0]-l)*sat+j,l+(c[1]-l)*sat+j,l+(c[2]-l)*sat+j];
      var a=angleAt(A,jx,jy)+(R()-0.5)*0.4*(0.3+p.loose/100),len=w*(1.6+R()*1.4);
      lg.strokeStyle=rgba(c,op);lg.lineWidth=w*(0.7+R()*0.5);
      lg.beginPath();lg.moveTo(jx-Math.cos(a)*len/2,jy-Math.sin(a)*len/2);lg.lineTo(jx+Math.cos(a)*len/2,jy+Math.sin(a)*len/2);lg.stroke();
      count++;
    }
    applyTooth(layer,W,H,p.texture/100,0.5-pi*0.08);
    g.drawImage(layer,0,0);
    if(await tick((pi+1)/passes.length))return false;
  }
  return true;
}
var MEDIA={oil:paintOil,watercolor:paintWatercolour,pencil:paintPencil,charcoal:paintCharcoal,pastel:paintPastel};
var NAMES={oil:'oil painting',watercolor:'watercolour',pencil:'pencil drawing',charcoal:'charcoal drawing',pastel:'pastel'};

/* ── Render (async, cancellable) ── */
async function render(src,p,out,token,onProgress){
  var A=analyse(src,640);
  var R=AP.stream(p.seed,1);
  var last=performance.now();
  async function tick(f){
    if(onProgress)onProgress(f);
    if(performance.now()-last>40){await new Promise(function(r){setTimeout(r,0);});last=performance.now();}
    return token&&token.cancelled;
  }
  return MEDIA[p.medium](out,A,p,R,tick);
}

/* ── Preview / apply ── */
var S={active:false,ov:new AP.Overlay('rp-pv'),src:null,fp:null,token:null,running:false,raf:0,poll:0,timer:0,result:null};
function say(t){var m=el&&el.querySelector('#rp-msg');if(m)m.textContent=t;AP.status('Paint from a Picture: '+t);}
function schedule(){
  if(S.timer)clearTimeout(S.timer);
  S.timer=setTimeout(run,250);
}
async function run(){
  S.timer=0;
  if(!S.active){S.active=true;S.src=null;S.ov.show();startPoll();}
  if(!S.src||AP.fingerprint()!==S.fp){S.src=AP.capture();S.fp=AP.fingerprint();}
  if(S.token)S.token.cancelled=true;
  var token={cancelled:false};S.token=token;S.running=true;setRunning(true);
  var c=S.ov.canvas();if(c.width!==cv.width)c.width=cv.width;if(c.height!==cv.height)c.height=cv.height;
  var out=document.createElement('canvas');out.width=cv.width;out.height=cv.height;
  var t0=performance.now();
  say('Painting a '+NAMES[P.medium]+'…');
  var ok=await render(S.src,clone(P),out,token,function(f){say('Painting a '+NAMES[P.medium]+'… '+Math.round(f*100)+'%');});
  if(token.cancelled||!ok)return;
  c.getContext('2d').clearRect(0,0,c.width,c.height);c.getContext('2d').drawImage(out,0,0);
  S.result=out;S.running=false;setRunning(false);
  say('A '+NAMES[P.medium]+' of the canvas, painted in '+((performance.now()-t0)/1000).toFixed(1)+' s. Apply to keep it.');
}
function startPoll(){
  stopPoll();
  S.poll=setInterval(function(){
    if(!S.active)return stopPoll();
    if(S.running)return;
    if(AP.fingerprint()!==S.fp){S.src=null;schedule();}
  },1000);
}
function stopPoll(){if(S.poll){clearInterval(S.poll);S.poll=0;}}
function endPreview(){
  if(S.timer){clearTimeout(S.timer);S.timer=0;}
  if(S.token)S.token.cancelled=true;
  S.running=false;setRunning(false);stopPoll();
  S.active=false;S.src=null;S.result=null;S.ov.hide();
}
function apply(){
  if(!S.active||!S.result){say(S.running?'Still painting: wait for it to finish, then Apply.':'Press Paint first.');return false;}
  if(AP.fingerprint()!==S.fp){say('The canvas changed: painting it again…');S.src=null;schedule();return false;}
  var r=S.result;
  endPreview();
  AP.commit(r,'Paint from a Picture');
  say('Applied. The canvas is now a '+NAMES[P.medium]+'.');
  return true;
}

/* ── Panel ── */
var el=null,open=false,pos=null;
function setRunning(on){if(!el)return;el.querySelector('#rp-apply').disabled=!!on;}
var SL={'rp-detail':['detail','%'],'rp-size':['size','%'],'rp-loose':['loose','%'],'rp-texture':['texture','%']};
function build(){
  if(el)return;
  var css=document.createElement('style');
  css.textContent=[
    '#rp-panel{display:none;position:fixed;z-index:610;width:340px;max-height:calc(100vh - 40px);background:#2b2419;',
    '  border:1px solid rgba(255,255,255,0.22);border-radius:8px;box-shadow:0 10px 50px rgba(0,0,0,0.85);font-family:inherit;overflow:hidden;flex-direction:column;color:#fff;}',
    '#rp-panel.open{display:flex;}',
    '#rp-head{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:10px 14px;border-bottom:1px solid rgba(255,255,255,0.12);background:rgba(0,0,0,0.2);cursor:grab;user-select:none;-webkit-user-select:none;}',
    '#rp-head h2{margin:0;font-size:13px;letter-spacing:.14em;text-transform:uppercase;font-weight:700;color:#fff;}',
    '#rp-head p{margin:2px 0 0;font-size:12px;color:#fff;line-height:1.4;}',
    '#rp-body{padding:12px 14px;overflow-y:auto;flex:1;}',
    '.rp-sec{font-size:12px;letter-spacing:.12em;text-transform:uppercase;color:#fff;font-weight:700;margin:12px 0 6px;}',
    '.rp-sec:first-child{margin-top:0;}',
    '.rp-row{display:flex;align-items:center;gap:8px;margin-bottom:8px;}',
    '.rp-lab{font-size:12px;color:#fff;min-width:82px;}',
    '.rp-val{font-size:12px;color:#fff;min-width:40px;text-align:right;}',
    '.rp-row input[type=range]{flex:1;min-width:0;accent-color:#f0c27a;}',
    '.rp-seg{display:grid;grid-template-columns:repeat(3,1fr);gap:4px;margin-bottom:8px;}',
    '.rp-seg button{min-height:32px;padding:6px;font:inherit;font-size:12px;color:#fff;background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.25);border-radius:4px;cursor:pointer;}',
    '.rp-seg button[aria-checked=true]{background:rgba(240,194,122,0.28);border-color:#f0c27a;}',
    '#rp-panel button:focus-visible,#rp-panel input:focus-visible{outline:2px solid #f0c27a;outline-offset:2px;}',
    '.rp-btn{min-height:34px;padding:6px 10px;font:inherit;font-size:12px;color:#fff;background:rgba(255,255,255,0.08);border:1px solid rgba(255,255,255,0.3);border-radius:4px;cursor:pointer;}',
    '.rp-btn:disabled{opacity:.5;cursor:default;}',
    '.rp-btn.main{background:rgba(240,194,122,0.25);border-color:#f0c27a;font-weight:700;letter-spacing:.08em;text-transform:uppercase;}',
    '.rp-actions{display:flex;gap:6px;margin-top:12px;padding-top:10px;border-top:1px solid rgba(255,255,255,0.12);}',
    '.rp-actions .rp-btn{flex:1;}',
    '#rp-seed{width:110px;font:inherit;font-size:16px;padding:4px 6px;background:rgba(0,0,0,0.3);color:#fff;border:1px solid rgba(255,255,255,0.3);border-radius:4px;}',
    '#rp-msg{font-size:12px;color:#fff;line-height:1.5;margin:10px 0 0;min-height:18px;}',
    '.rp-note{font-size:12px;color:#fff;line-height:1.5;margin:10px 0 0;}'
  ].join('\n');
  document.head.appendChild(css);
  function row(label,id,val,hint){
    return '<label class="rp-row" for="'+id+'"><span class="rp-lab">'+label+'</span><input type="range" id="'+id+'" min="0" max="100" value="'+val+'" title="'+hint+'"><span class="rp-val" id="'+id+'-v">'+val+'%</span></label>';
  }
  function seg(name,list,label){
    return '<div class="rp-seg" role="radiogroup" aria-label="'+label+'" data-name="'+name+'">'+list.map(function(o){return '<button type="button" role="radio" data-v="'+o[0]+'" aria-checked="'+(P[name]===o[0])+'">'+o[1]+'</button>';}).join('')+'</div>';
  }
  el=document.createElement('section');el.id='rp-panel';el.setAttribute('aria-label','Paint from a Picture');
  el.innerHTML=[
    '<div id="rp-head"><div><h2>Paint from a Picture</h2><p>Repaint what is on the canvas in a real medium</p></div><button type="button" class="rp-btn" id="rp-close">Close</button></div>',
    '<div id="rp-body">',
    '<div class="rp-sec">Medium</div>',
    seg('medium',[['oil','Oil'],['watercolor','Watercolour'],['pencil','Pencil'],['charcoal','Charcoal'],['pastel','Pastel']],'Medium'),
    '<div class="rp-sec">Strokes</div>',
    row('Detail','rp-detail',P.detail,'How much fine detail is painted'),
    row('Stroke size','rp-size',P.size,'Brush or stick size'),
    row('Looseness','rp-loose',P.loose,'Longer, freer strokes and more colour variation'),
    row('Texture','rp-texture',P.texture,'How much the canvas weave or paper grain shows'),
    '<div class="rp-sec">Ground</div>',
    seg('ground',[['auto','Usual'],['white','White'],['cream','Cream'],['grey','Grey'],['warm','Warm'],['blue','Blue']],'Ground'),
    '<div class="rp-sec">Seed</div>',
    '<div class="rp-row"><label for="rp-seed" class="rp-lab" style="min-width:0">Seed</label><input id="rp-seed" type="number" min="1" max="999999" step="1" value="'+P.seed+'" inputmode="numeric"><button type="button" class="rp-btn" id="rp-again" style="flex:1">Paint again</button></div>',
    '<p id="rp-msg" role="status" aria-live="polite">Choose a medium and press Paint. Painting takes a few seconds.</p>',
    '<div class="rp-actions">',
    '<button type="button" class="rp-btn" id="rp-paint">Paint</button>',
    '<button type="button" class="rp-btn main" id="rp-apply">Apply</button>',
    '<button type="button" class="rp-btn" id="rp-compare" aria-pressed="false" title="Hold to see the original">Hold: original</button>',
    '<button type="button" class="rp-btn" id="rp-revert">Revert</button>',
    '</div>',
    '<p class="rp-note">It repaints only what is already on the canvas, such as a render from the Scene engines. Lighting, atmosphere and colour grading stay on top. Apply saves an undo step.</p>',
    '</div>'
  ].join('');
  document.body.appendChild(el);
  if(window.registerPanel)window.registerPanel('rp-panel');
  var head=el.querySelector('#rp-head');
  head.addEventListener('pointerdown',function(e){
    if(e.target.closest('button'))return;
    e.preventDefault();var r=el.getBoundingClientRect(),sx=e.clientX,sy=e.clientY;
    function mv(ev){var nl=Math.max(0,Math.min(window.innerWidth-60,r.left+ev.clientX-sx)),nt=Math.max(0,Math.min(window.innerHeight-40,r.top+ev.clientY-sy));el.style.left=nl+'px';el.style.top=nt+'px';pos={left:nl,top:nt};}
    function up(){document.removeEventListener('pointermove',mv);document.removeEventListener('pointerup',up);document.removeEventListener('pointercancel',up);}
    document.addEventListener('pointermove',mv);document.addEventListener('pointerup',up);document.addEventListener('pointercancel',up);
  });
  el.querySelector('#rp-close').addEventListener('click',close);
  Object.keys(SL).forEach(function(id){
    var inp=el.querySelector('#'+id),v=el.querySelector('#'+id+'-v');
    inp.addEventListener('input',function(){P[SL[id][0]]=+inp.value;v.textContent=inp.value+'%';});
    inp.addEventListener('change',function(){if(S.active)schedule();});
  });
  el.querySelectorAll('.rp-seg').forEach(function(sg){
    sg.addEventListener('click',function(e){var b=e.target.closest('button');if(!b)return;P[sg.dataset.name]=b.dataset.v;sync();if(S.active)schedule();});
  });
  var seedIn=el.querySelector('#rp-seed');
  seedIn.addEventListener('change',function(){var v=parseInt(seedIn.value,10);P.seed=(isNaN(v)||v<1)?1:Math.min(999999,v);seedIn.value=P.seed;if(S.active)schedule();});
  el.querySelector('#rp-again').addEventListener('click',function(){P.seed=1+Math.floor(Math.random()*999999);seedIn.value=P.seed;schedule();});
  el.querySelector('#rp-paint').addEventListener('click',function(){schedule();});
  el.querySelector('#rp-apply').addEventListener('click',apply);
  el.querySelector('#rp-revert').addEventListener('click',function(){var was=S.active;endPreview();say(was?'Preview removed: the canvas is unchanged.':'Nothing to revert.');});
  AP.wireCompare(el.querySelector('#rp-compare'),S.ov,function(){return S.active&&!!S.result;});
  sync();
}
function sync(){
  if(!el)return;
  el.querySelectorAll('.rp-seg').forEach(function(sg){sg.querySelectorAll('button').forEach(function(b){b.setAttribute('aria-checked',b.dataset.v===P[sg.dataset.name]?'true':'false');});});
  Object.keys(SL).forEach(function(id){el.querySelector('#'+id).value=P[SL[id][0]];el.querySelector('#'+id+'-v').textContent=P[SL[id][0]]+'%';});
  el.querySelector('#rp-seed').value=P.seed;
}
function openPanel(){
  build();if(open)return;open=true;
  if(pos){el.style.left=pos.left+'px';el.style.top=pos.top+'px';}
  else{var tb=document.getElementById('tb');if(tb){var r=tb.getBoundingClientRect();el.style.left=Math.max(4,r.left-348)+'px';el.style.top='10px';}else{el.style.left='50px';el.style.top='40px';}}
  el.classList.add('open');if(window.bringToFront)window.bringToFront('rp-panel');
  AP.status('Paint from a Picture: choose a medium and press Paint');
}
function close(){
  open=false;if(el)el.classList.remove('open');
  if(S.active){endPreview();AP.status('Paint from a Picture closed: the canvas is unchanged');}
}
var _prev=window.setTool_ps;
window.setTool_ps=function(t){if(_prev)_prev(t);if(t==='repaint')openPanel();else close();};

/* scripting hooks: _REPAINT.render(params) resolves to a canvas without
   touching the page; _REPAINT.apply(params) paints and applies */
window._REPAINT={
  defaults:function(){return clone(DEFAULTS);},
  render:async function(params){
    var p=Object.assign(clone(DEFAULTS),params||{}),out=document.createElement('canvas');
    out.width=cv.width;out.height=cv.height;
    await render(AP.capture(),p,out,null,null);return out;
  },
  apply:async function(params){
    var out=await this.render(params);endPreview();AP.commit(out,'Paint from a Picture');return true;
  },
  open:openPanel,close:close
};

})();
