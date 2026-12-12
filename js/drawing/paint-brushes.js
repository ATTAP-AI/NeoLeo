/* ══════════════════════════════════════════════════════════════
   PAINT BRUSHES — tools that behave like real paint and drawing media
     oil         a flat bristle brush: each bristle carries its own paint,
                 picks up wet colour from the canvas as it drags and runs
                 dry, and leaves ridged, lit bristle tracks (impasto)
     watercolor  a live wet wash: water spreads and evaporates, pigment
                 travels with it, settles into the paper's grain and
                 darkens at the drying edge; strokes laid into a wet wash
                 bleed together
     charcoal    dry, dark and powdery: it catches only the peaks of the
                 paper's tooth unless pressed hard, with ragged edges
     pastel      soft and opaque, broad strokes that skip across the tooth
     blender     a finger or stump: carries colour along and softens edges

   All paint on the active drawing layer, use NeoLeo's brush size, opacity,
   colour and pen pressure, and save an undo step per stroke. The paper's
   tooth is one fixed texture, so dry media line up stroke to stroke.
   ══════════════════════════════════════════════════════════════ */
(function(){

var TOOLS=['oil','watercolor','charcoal','pastel','blender'];
var opts={load:70,mix:35,tooth:60};

function hex2rgb(h){
  h=String(h||'#000').replace('#','');if(h.length===3)h=h[0]+h[0]+h[1]+h[1]+h[2]+h[2];
  var n=parseInt(h,16);return isNaN(n)?[0,0,0]:[(n>>16)&255,(n>>8)&255,n&255];
}
function cl(v){return v<0?0:v>255?255:v;}
function c01(v){return v<0?0:v>1?1:v;}
function rgba(c,a){return 'rgba('+Math.round(cl(c[0]))+','+Math.round(cl(c[1]))+','+Math.round(cl(c[2]))+','+c01(a).toFixed(3)+')';}
function target(){return window._getActiveLayerCtx?window._getActiveLayerCtx():dctx;}
function refresh(){if(window._layersCompositeFn)window._layersCompositeFn();}

/* ── Paper tooth: a fixed seeded texture of fine grain and fibres ── */
var tooth=null,toothW=0,toothH=0;
function paperTooth(){
  var W=cv.width,H=cv.height;
  if(tooth&&toothW===W&&toothH===H)return tooth;
  toothW=W;toothH=H;tooth=new Float32Array(W*H);
  var s=0x51ed27|0;
  function r(){s=(s+0x6D2B79F5)|0;var t=Math.imul(s^(s>>>15),1|s);t=(t+Math.imul(t^(t>>>7),61|t))^t;return((t^(t>>>14))>>>0)/4294967296;}
  /* value noise at two scales */
  function grid(n){var g=new Float32Array((n+1)*(n+1));for(var i=0;i<g.length;i++)g[i]=r();return g;}
  var s1=Math.ceil(W/6),g1=grid(Math.max(W,H)/6+2|0),n1=(Math.max(W,H)/6+2|0)+1;
  var g2=grid(Math.max(W,H)/2+2|0),n2=(Math.max(W,H)/2+2|0)+1;
  function vn(g,n,x,y){var xi=x|0,yi=y|0,fx=x-xi,fy=y-yi;fx=fx*fx*(3-2*fx);fy=fy*fy*(3-2*fy);
    var a=g[yi*n+xi],b=g[yi*n+xi+1],c=g[(yi+1)*n+xi],d=g[(yi+1)*n+xi+1];return a+(b-a)*fx+(c-a)*fy+(a-b-c+d)*fx*fy;}
  for(var y=0;y<H;y++)for(var x=0;x<W;x++){
    tooth[y*W+x]=0.55*vn(g1,n1,x/6,y/6)+0.3*vn(g2,n2,x/2,y/2)+0.15*r();
  }
  /* fibres: short pale strands pressed into the sheet */
  var nf=Math.round(W*H/180);
  for(var f=0;f<nf;f++){
    var fx=r()*W,fy=r()*H,a=r()*Math.PI,len=6+r()*18,ca=Math.cos(a),sa=Math.sin(a);
    for(var t=0;t<len;t++){var px=(fx+ca*t)|0,py=(fy+sa*t)|0;if(px>=0&&py>=0&&px<W&&py<H)tooth[py*W+px]=Math.min(1,tooth[py*W+px]+0.12);}
  }
  return tooth;
}

/* ── The wet canvas: everything visible under the brush at stroke start,
   kept up to date as paint goes on, so brushes can pick colour up ── */
var wet=null,wetG=null;
function snapshotWet(){
  var W=cv.width,H=cv.height;
  if(!wet){wet=document.createElement('canvas');}
  if(wet.width!==W)wet.width=W;if(wet.height!==H)wet.height=H;
  wetG=wet.getContext('2d',{willReadFrequently:true});
  wetG.clearRect(0,0,W,H);
  if(typeof compositeLayers==='function')compositeLayers();
  wetG.drawImage(uv,0,0);wetG.drawImage(cv,0,0);wetG.drawImage(dv,0,0);
}

/* ── Stroke state ── */
var S={down:false,tool:'',x:0,y:0,dist:0,pres:1,col:[0,0,0],bristles:null,carry:null,angle:0};

function startStroke(e,pos){
  S.down=true;S.tool=curTool;S.x=pos[0];S.y=pos[1];S.dist=0;S.pres=pressureMul(e);
  S.col=hex2rgb(typeof drawCol==='string'?drawCol:'#000');S.angle=0;
  if(typeof saveU==='function')saveU();
  snapshotWet();
  if(S.tool==='oil')loadBrush();
  if(S.tool==='blender')S.carry=null;
  if(S.tool==='watercolor')WC.begin();
  dab(pos[0],pos[1],pos[0],pos[1],true);
  refresh();
}
function moveStroke(e,pos){
  var x=pos[0],y=pos[1],dx=x-S.x,dy=y-S.y,d=Math.hypot(dx,dy);
  if(d<0.5)return;
  S.pres=pressureMul(e);
  var size=Math.max(2,brushSz),step=Math.max(1,size*(S.tool==='oil'?0.12:S.tool==='watercolor'?0.2:0.22));
  if(d>2)S.angle=Math.atan2(dy,dx);
  var n=Math.max(1,Math.ceil(d/step)),px=S.x,py=S.y;
  for(var i=1;i<=n;i++){
    var t=i/n,nx=S.x+dx*t,ny=S.y+dy*t;
    dab(px,py,nx,ny,false);px=nx;py=ny;
  }
  S.x=x;S.y=y;S.dist+=d;
  refresh();
}
function endStroke(){
  if(!S.down)return;
  S.down=false;
  if(S.tool==='watercolor')WC.release();
  refresh();
  if(window._layersUpdateThumbs)window._layersUpdateThumbs();
}

function dab(x0,y0,x1,y1,first){
  if(S.tool==='oil')oilDab(x0,y0,x1,y1,first);
  else if(S.tool==='watercolor')WC.dab(x1,y1);
  else if(S.tool==='charcoal')dryDab(x1,y1,true);
  else if(S.tool==='pastel')dryDab(x1,y1,false);
  else if(S.tool==='blender')blendDab(x1,y1);
}

/* ═════════ Oil: a bristle brush ═════════ */
function loadBrush(){
  var size=Math.max(4,brushSz*1.6),nb=Math.max(8,Math.min(70,Math.round(size/2.2)));
  var b=[];
  for(var i=0;i<nb;i++){
    var v=(Math.random()-0.5)*14;
    b.push({off:(i/(nb-1))*2-1+(Math.random()-0.5)*0.06,
      col:[S.col[0]+v,S.col[1]+v,S.col[2]+v],
      load:(opts.load/100)*(0.75+Math.random()*0.25),
      w:size/nb*(1.3+Math.random()*0.8),px:null,py:null,len:0.85+Math.random()*0.3});
  }
  S.bristles=b;
}
function oilDab(x0,y0,x1,y1,first){
  var size=Math.max(4,brushSz*1.6)*(0.7+0.3*S.pres),g=target();
  var ang=S.angle,nx=-Math.sin(ang),ny=Math.cos(ang);
  /* read the wet colour under the brush once for this step */
  var r=Math.ceil(size/2)+2,bx=Math.max(0,Math.floor(x1-r)),by=Math.max(0,Math.floor(y1-r));
  var bw=Math.min(cv.width-bx,r*2+1),bh=Math.min(cv.height-by,r*2+1);
  if(bw<=0||bh<=0)return;
  /* only wet paint can be picked up: the paint on this layer, not the dry ground under it */
  var under=g.getImageData(bx,by,bw,bh).data;
  var mix=opts.mix/100*0.12,op=brushOp;
  g.save();wetG.save();
  g.lineCap='round';wetG.lineCap='round';
  for(var i=0;i<S.bristles.length;i++){
    var B=S.bristles[i];
    var hx=x1+nx*B.off*size/2,hy=y1+ny*B.off*size/2;
    if(B.px===null||first){B.px=hx-Math.cos(ang)*0.5;B.py=hy-Math.sin(ang)*0.5;}
    var ux=Math.round(hx)-bx,uy=Math.round(hy)-by;
    if(ux>=0&&uy>=0&&ux<bw&&uy<bh){
      var k=(uy*bw+ux)*4,a=under[k+3]/255;
      if(a>0.05){
        /* the bristle picks up what it drags through; a drier bristle picks up more */
        var m=mix*a*(1.3-B.load*0.6);
        B.col[0]+=(under[k]-B.col[0])*m;B.col[1]+=(under[k+1]-B.col[1])*m;B.col[2]+=(under[k+2]-B.col[2])*m;
      }
    }
    var amt=op*(0.15+0.85*Math.min(1,B.load*1.4))*(0.75+0.25*S.pres);
    if(amt>0.01){
      var w=B.w*(0.8+0.4*S.pres);
      [g,wetG].forEach(function(cx){
        cx.strokeStyle=rgba(B.col,amt);cx.lineWidth=w;
        cx.beginPath();cx.moveTo(B.px,B.py);cx.lineTo(hx,hy);cx.stroke();
      });
      /* impasto: each bristle's ridge catches light on one side, shadow on the other */
      if(opts.load>25&&B.load>0.15){
        var lx=-0.7,ly=-0.7,side=lx*nx+ly*ny>0?1:-1,o=w*0.35;
        g.strokeStyle=rgba([B.col[0]*1.25+18,B.col[1]*1.25+18,B.col[2]*1.25+18],amt*0.35*B.load);g.lineWidth=Math.max(0.5,w*0.3);
        g.beginPath();g.moveTo(B.px+nx*o*side,B.py+ny*o*side);g.lineTo(hx+nx*o*side,hy+ny*o*side);g.stroke();
        g.strokeStyle=rgba([B.col[0]*0.6,B.col[1]*0.6,B.col[2]*0.6],amt*0.3*B.load);
        g.beginPath();g.moveTo(B.px-nx*o*side,B.py-ny*o*side);g.lineTo(hx-nx*o*side,hy-ny*o*side);g.stroke();
      }
    }
    /* paint runs out as the stroke goes on */
    B.load=Math.max(0,B.load-0.0025*(1.2-opts.load/100)*(Math.hypot(hx-B.px,hy-B.py)+0.5));
    B.px=hx;B.py=hy;
  }
  g.restore();wetG.restore();
}

/* ═════════ Dry media: charcoal and pastel ═════════ */
function dryDab(x,y,charcoal){
  var T=paperTooth(),W=cv.width,H=cv.height;
  var size=Math.max(2,brushSz*(charcoal?1:1.4)),r=size/2*(0.75+0.25*S.pres);
  var bx=Math.max(0,Math.floor(x-r-2)),by=Math.max(0,Math.floor(y-r-2));
  var bw=Math.min(W,Math.ceil(x+r+2))-bx,bh=Math.min(H,Math.ceil(y+r+2))-by;
  if(bw<=0||bh<=0)return;
  var g=target(),img=g.getImageData(bx,by,bw,bh),d=img.data;
  var col=S.col,toothAmt=opts.tooth/100;
  /* pressing harder reaches down into the paper's valleys */
  var thr=1-(charcoal?0.45:0.6)*S.pres-(1-toothAmt)*0.5;
  var ca=Math.cos(S.angle),sa=Math.sin(S.angle);
  var vary=charcoal?0:(Math.random()-0.5)*16;
  for(var j=0;j<bh;j++)for(var i=0;i<bw;i++){
    var px=bx+i,py=by+j,dx=px-x,dy=py-y;
    /* a stick held at an angle: slightly elongated across the stroke, ragged at the edge */
    var along=dx*ca+dy*sa,across=-dx*sa+dy*ca;
    var dd=Math.sqrt(along*along*1.3+across*across)/r;
    var rag=T[py*W+((px+7)%W)]*0.35;
    var edge=c01((1.05+rag-dd)*3);
    if(edge<=0)continue;
    var t=T[py*W+px];
    var cover=c01((t-thr)*4+0.5);
    var a=edge*cover*brushOp*(charcoal?0.55:0.75);
    if(a<=0.003)continue;
    var k=(j*bw+i)*4,da=d[k+3]/255,oa=a+da*(1-a);
    if(oa<=0)continue;
    var cr=col[0]+vary,cg=col[1]+vary,cb=col[2]+vary;
    d[k]=(cr*a+d[k]*da*(1-a))/oa;d[k+1]=(cg*a+d[k+1]*da*(1-a))/oa;d[k+2]=(cb*a+d[k+2]*da*(1-a))/oa;d[k+3]=oa*255;
  }
  g.putImageData(img,bx,by);
  wetG.drawImage(g.canvas,bx,by,bw,bh,bx,by,bw,bh);
  /* charcoal dust drifting off the stroke */
  if(charcoal&&Math.random()<0.5){
    g.save();g.fillStyle=rgba(col,0.25*brushOp);
    for(var q=0;q<4;q++){var a2=Math.random()*6.283,rr=r*(1+Math.random()*0.8);g.fillRect(x+Math.cos(a2)*rr,y+Math.sin(a2)*rr,1,1);}
    g.restore();
  }
}

/* ═════════ Blender: carry colour along and soften ═════════ */
function blendDab(x,y){
  var size=Math.max(4,brushSz*1.5),r=size/2;
  var bx=Math.max(0,Math.floor(x-r)),by=Math.max(0,Math.floor(y-r));
  var bw=Math.min(cv.width-bx,Math.ceil(r*2)),bh=Math.min(cv.height-by,Math.ceil(r*2));
  if(bw<=0||bh<=0)return;
  var d=wetG.getImageData(bx,by,bw,bh).data,sr=0,sg=0,sb=0,sa=0;
  for(var j=0;j<bh;j+=2)for(var i=0;i<bw;i+=2){
    var dx=bx+i-x,dy=by+j-y;if(dx*dx+dy*dy>r*r)continue;
    var k=(j*bw+i)*4,a=d[k+3]/255;sr+=d[k]*a;sg+=d[k+1]*a;sb+=d[k+2]*a;sa+=a;
  }
  if(sa<=0)return;
  var avg=[sr/sa,sg/sa,sb/sa];
  if(!S.carry)S.carry=avg.slice();
  var pick=0.15+opts.mix/100*0.5;
  S.carry=[S.carry[0]+(avg[0]-S.carry[0])*pick,S.carry[1]+(avg[1]-S.carry[1])*pick,S.carry[2]+(avg[2]-S.carry[2])*pick];
  var g=target();
  [g,wetG].forEach(function(cx){
    var grd=cx.createRadialGradient(x,y,0,x,y,r);
    grd.addColorStop(0,rgba(S.carry,0.22*brushOp*S.pres));grd.addColorStop(1,rgba(S.carry,0));
    cx.fillStyle=grd;cx.beginPath();cx.arc(x,y,r,0,Math.PI*2);cx.fill();
  });
}

/* ═════════ Watercolour: a live wet simulation ═════════
   Runs on a half-resolution grid. Water spreads to wet neighbours (wet
   into wet bleeds; wet onto dry keeps a hard edge), pigment rides the
   water, evaporation is fastest at the edges, and as the wash dries the
   pigment settles: more in the paper's valleys (granulation) and in a
   dark line where the edge dried last. */
var WC=(function(){
  var sc=2,gw=0,gh=0,water,amt,cr,cg,cb,dep,dr,dg,db,ever,tmp,active=false,raf=0,box=null;
  var layerSnap=null,sheet=null,sheetG=null,lastDab=0;
  function ensure(){
    var w=Math.ceil(cv.width/sc),h=Math.ceil(cv.height/sc),n=w*h;
    if(w!==gw||h!==gh||!water){
      gw=w;gh=h;
      water=new Float32Array(n);amt=new Float32Array(n);cr=new Float32Array(n);cg=new Float32Array(n);cb=new Float32Array(n);
      dep=new Float32Array(n);dr=new Float32Array(n);dg=new Float32Array(n);db=new Float32Array(n);ever=new Uint8Array(n);tmp=new Float32Array(n);
    }
    if(!sheet)sheet=document.createElement('canvas');
    if(sheet.width!==gw)sheet.width=gw;if(sheet.height!==gh)sheet.height=gh;
    sheetG=sheet.getContext('2d');
  }
  function clear(){[water,amt,cr,cg,cb,dep,dr,dg,db].forEach(function(a){a.fill(0);});ever.fill(0);}
  function begin(){
    ensure();
    if(!active){clear();box=null;layerSnap=target().getImageData(0,0,cv.width,cv.height);}
    active=true;
    if(!raf)raf=requestAnimationFrame(step);
  }
  function grow(x0,y0,x1,y1){
    x0=Math.max(2,x0|0);y0=Math.max(2,y0|0);x1=Math.min(gw-3,Math.ceil(x1));y1=Math.min(gh-3,Math.ceil(y1));
    if(!box)box=[x0,y0,x1,y1];else{box[0]=Math.min(box[0],x0);box[1]=Math.min(box[1],y0);box[2]=Math.max(box[2],x1);box[3]=Math.max(box[3],y1);}
  }
  /* each cell carries an amount of pigment and its colour (as colour x amount),
     so washes of different colours mix where they meet */
  function dab(x,y){
    var r=Math.max(2,brushSz*1.6)/2/sc*(0.8+0.2*S.pres),cx=x/sc,cy=y/sc;
    var wAmt=0.35+opts.load/100*0.9,pAmt=(0.12+opts.mix/100*0.88)*brushOp;
    var col=S.col;
    grow(cx-r*1.5,cy-r*1.5,cx+r*1.5,cy+r*1.5);
    var ph=Math.random()*6.283;
    for(var j=Math.floor(cy-r*1.3);j<=Math.ceil(cy+r*1.3);j++)for(var i=Math.floor(cx-r*1.3);i<=Math.ceil(cx+r*1.3);i++){
      if(i<2||j<2||i>=gw-2||j>=gh-2)continue;
      var dx=i-cx,dy=j-cy,a=Math.atan2(dy,dx);
      var rim=r*(1+0.12*Math.sin(a*3+ph)+0.07*Math.sin(a*7+ph*2));
      var d=Math.hypot(dx,dy)/rim;if(d>1)continue;
      var k=j*gw+i,f=d<0.82?1:Math.max(0,1-(d-0.82)/0.18);
      water[k]=Math.min(1.5,water[k]+wAmt*f*0.3);
      var p=pAmt*f*0.22;
      amt[k]+=p;cr[k]+=col[0]*p;cg[k]+=col[1]*p;cb[k]+=col[2]*p;ever[k]=1;
    }
    lastDab=performance.now();
  }
  function moveP(k,q,f){/* move fraction f of cell k's suspended pigment into q */
    var m=amt[k]*f;if(m<=0)return;
    var r=cr[k]*f,g=cg[k]*f,b=cb[k]*f;
    amt[k]-=m;cr[k]-=r;cg[k]-=g;cb[k]-=b;amt[q]+=m;cr[q]+=r;cg[q]+=g;cb[q]+=b;
  }
  function settle(k,f){
    var m=amt[k]*f;if(m<=0)return;
    var r=cr[k]*f,g=cg[k]*f,b=cb[k]*f;
    amt[k]-=m;cr[k]-=r;cg[k]-=g;cb[k]-=b;dep[k]+=m;dr[k]+=r;dg[k]+=g;db[k]+=b;
  }
  function step(){
    raf=0;
    if(!active||!box)return;
    var x0=box[0],y0=box[1],x1=box[2],y1=box[3],T=paperTooth(),W=cv.width,H=cv.height;
    var anyWet=false,i,j,k;
    for(var it=0;it<2;it++){
      /* water evens out across the wet area only: dry paper keeps the edge crisp */
      for(j=y0;j<=y1;j++)for(i=x0;i<=x1;i++){
        k=j*gw+i;var w=water[k];
        if(w<0.02){tmp[k]=w;continue;}
        var s=0,n=0,nb=[k-1,k+1,k-gw,k+gw];
        for(var q=0;q<4;q++){if(water[nb[q]]>=0.02){s+=water[nb[q]];n++;}}
        tmp[k]=n?w+(s/n-w)*0.3:w;
      }
      for(j=y0;j<=y1;j++)for(i=x0;i<=x1;i++){k=j*gw+i;water[k]=tmp[k];}
      /* capillary flow: water lost at the drying rim is replaced from inside,
         carrying pigment outward, which is why watercolour edges darken */
      for(j=y0;j<=y1;j++)for(i=x0;i<=x1;i++){
        k=j*gw+i;if(water[k]<0.02||amt[k]<=0)continue;
        var nb2=[k-1,k+1,k-gw,k+gw];
        for(var q2=0;q2<4;q2++){
          var o=nb2[q2];
          if(water[o]>=0.02&&water[o]<water[k]*0.92)moveP(k,o,0.1);
          else if(water[o]>=0.02)moveP(k,o,0.015);
        }
      }
      for(j=y0;j<=y1;j++)for(i=x0;i<=x1;i++){
        k=j*gw+i;var w2=water[k];if(w2<=0&&amt[k]<=0)continue;
        var dryN=(water[k-1]<0.02)+(water[k+1]<0.02)+(water[k-gw]<0.02)+(water[k+gw]<0.02);
        var nw=Math.max(0,w2-(0.004+dryN*0.02));water[k]=nw;
        if(nw>0.02)anyWet=true;
        var t=T[Math.min(H-1,j*sc)*W+Math.min(W-1,i*sc)];
        /* pigment settles as the paper dries, and sooner in the grain's valleys */
        var rate=(0.01+(1-Math.min(1,nw*1.6))*0.1)*(0.6+(1-t)*0.8*(opts.tooth/100+0.3));
        settle(k,Math.min(1,rate));
        if(nw<=0.02)settle(k,1);
      }
    }
    render();
    if(anyWet||S.down||performance.now()-lastDab<250){raf=requestAnimationFrame(step);}
    else finish();
  }
  function render(){
    if(!box)return;
    var x0=box[0],y0=box[1],x1=box[2],y1=box[3],w=x1-x0+1,h=y1-y0+1;
    var img=sheetG.createImageData(w,h),d=img.data,T=paperTooth(),W=cv.width,H=cv.height,tA=opts.tooth/100;
    for(var j=0;j<h;j++)for(var i=0;i<w;i++){
      var k=(y0+j)*gw+(x0+i),m=dep[k]+amt[k];
      if(m<=0.0005){continue;}
      var t=T[Math.min(H-1,(y0+j)*sc)*W+Math.min(W-1,(x0+i)*sc)];
      /* granulation: settled pigment sits heavier in the paper's valleys */
      var gran=1+(0.5-t)*0.6*tA;
      var a=1-Math.exp(-(dep[k]*gran+amt[k]*0.8)*2.2);
      var o=(j*w+i)*4;
      d[o]=(dr[k]+cr[k])/m;d[o+1]=(dg[k]+cg[k])/m;d[o+2]=(db[k]+cb[k])/m;d[o+3]=Math.min(255,a*255);
    }
    sheetG.clearRect(0,0,gw,gh);sheetG.putImageData(img,x0,y0);
    var g=target(),X=x0*sc,Y=y0*sc,Wd=Math.min(cv.width-X,w*sc),Hd=Math.min(cv.height-Y,h*sc);
    /* put back the layer as it was, then glaze the wash over it */
    g.putImageData(layerSnap,0,0,X,Y,Wd,Hd);
    g.save();g.globalCompositeOperation='multiply';g.imageSmoothingQuality='high';
    g.drawImage(sheet,x0,y0,w,h,X,Y,Wd,Hd);
    g.restore();
    refresh();
  }
  function finish(){
    if(!active)return;
    for(var k=0;k<amt.length;k++){if(amt[k]>0)settle(k,1);water[k]=0;}
    render();
    active=false;box=null;layerSnap=null;
    if(raf){cancelAnimationFrame(raf);raf=0;}
    if(window._layersUpdateThumbs)window._layersUpdateThumbs();
  }
  function release(){lastDab=performance.now();if(!raf&&active)raf=requestAnimationFrame(step);}
  return {begin:begin,dab:dab,release:release,finish:finish,isActive:function(){return active;}};
})();
window._wcDryNow=function(){WC.finish();};

/* undo, redo or a new tool dry any wash still drying first */
['globalUndo','globalRedo'].forEach(function(fn){
  var orig=window[fn];
  if(typeof orig!=='function')return;
  window[fn]=function(){if(WC.isActive())WC.finish();return orig.apply(this,arguments);};
});

/* ── Pointer events ── */
document.addEventListener('pointerdown',function(e){
  if(TOOLS.indexOf(curTool)<0)return;
  if(window._viewportGestureActive)return;
  if(window._shouldRejectTouch&&window._shouldRejectTouch(e))return;
  if(!onCanvas(e))return;
  var pos=getCanvasPos(e);if(!pos)return;
  e.preventDefault();
  startStroke(e,pos);
},{capture:true,passive:false});
document.addEventListener('pointermove',function(e){
  if(!S.down)return;
  if(window._viewportGestureActive){endStroke();return;}
  if(window._shouldRejectTouch&&window._shouldRejectTouch(e))return;
  var pos=getCanvasPos(e);if(!pos)return;
  moveStroke(e,pos);
},{capture:false,passive:true});
['pointerup','pointercancel'].forEach(function(ev){document.addEventListener(ev,function(){endStroke();},{capture:false});});

/* ── Options row in the drawing tools panel ── */
(function(){
  var dtBody=document.getElementById('dt-body');if(!dtBody)return;
  var box=document.createElement('div');
  box.id='paint-pm';box.style.display='none';
  box.innerHTML=
    '<div class="pm"><div class="pr"><span class="pn" id="pb-l1">Paint load</span><span class="pv" id="pb-v1">70%</span></div><input type="range" id="pb-r1" min="0" max="100" value="70" aria-labelledby="pb-l1"></div>'+
    '<div class="pm"><div class="pr"><span class="pn" id="pb-l2">Colour mix</span><span class="pv" id="pb-v2">35%</span></div><input type="range" id="pb-r2" min="0" max="100" value="35" aria-labelledby="pb-l2"></div>'+
    '<div class="pm" id="pb-tooth-row"><div class="pr"><span class="pn" id="pb-l3">Paper texture</span><span class="pv" id="pb-v3">60%</span></div><input type="range" id="pb-r3" min="0" max="100" value="60" aria-labelledby="pb-l3"></div>';
  dtBody.insertBefore(box,dtBody.firstChild);
  [['pb-r1','pb-v1','load'],['pb-r2','pb-v2','mix'],['pb-r3','pb-v3','tooth']].forEach(function(r){
    var el=document.getElementById(r[0]),v=document.getElementById(r[1]);
    el.addEventListener('input',function(){opts[r[2]]=+el.value;v.textContent=el.value+'%';});
  });
})();
var LABELS={oil:['Paint load','Colour mix',null],watercolor:['Water','Pigment','Paper texture'],
  charcoal:[null,null,'Paper texture'],pastel:[null,null,'Paper texture'],blender:[null,'Pick-up',null]};
var _prevSetToolPS=window.setTool_ps;
window.setTool_ps=function(t){
  if(_prevSetToolPS)_prevSetToolPS(t);
  if(t!=='watercolor'&&WC.isActive())WC.finish();
  var box=document.getElementById('paint-pm');if(!box)return;
  var L=LABELS[t];
  box.style.display=L?'':'none';
  if(!L)return;
  [['pb-l1','pb-r1'],['pb-l2','pb-r2'],['pb-l3','pb-r3']].forEach(function(p,i){
    var row=document.getElementById(p[1]).parentNode;
    row.style.display=L[i]?'':'none';
    if(L[i])document.getElementById(p[0]).textContent=L[i];
  });
};

window._PAINT={tools:TOOLS,opts:opts,
  /* scripted strokes, for tests and demos: points in canvas pixels */
  stroke:function(tool,pts,o){
    var prev=curTool;curTool=tool;
    if(o){if(o.size)brushSz=o.size;if(o.colour)drawCol=o.colour;if(o.opacity!=null)brushOp=o.opacity;Object.assign(opts,o.opts||{});}
    var fake={pointerType:'mouse'};
    startStroke(fake,pts[0]);
    for(var i=1;i<pts.length;i++)moveStroke(fake,pts[i]);
    endStroke();
    curTool=prev;
  },
  dry:function(){WC.finish();}
};

})();
