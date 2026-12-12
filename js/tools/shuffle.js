/* ══════════════════════════════════════════════════════════════
   SHUFFLE — cut the artwork into pieces and put them back at random
   Cuts: grid, strips, shards (straight random cracks), jigsaw.
   Reassembly: share of pieces that move, how far they may travel,
   loose scatter, quarter or free turns, flips, and gaps.

   Every random choice comes from the seed, so the same settings
   always give the same result. The preview is drawn on its own
   canvas above the artwork, and nothing changes until Apply, which
   saves one undo step first.

   What is cut up is the artwork itself: the uploaded image, the
   engine render and the drawing layers. Lighting, atmosphere and
   colour grading are live overlays redrawn from their own settings,
   so they stay where they are, on top, and remain adjustable.
   ══════════════════════════════════════════════════════════════ */
(function(){

var DEFAULTS={cut:'grid',dir:'v',pieces:36,moved:100,dist:100,scatter:0,
  turn:0,turnStyle:'quarter',flip:0,gap:0,gapCol:'bg',seed:1};
var P=JSON.parse(JSON.stringify(DEFAULTS));

var AP=window._artworkPreview;
/* Separate random streams per purpose, so moving one slider does not
   reshuffle choices another slider controls. */
var stream=AP.stream;

/* ── Polygon helpers (convex polygons as [[x,y],...]) ── */
function clipHalf(poly,px,py,nx,ny){
  /* keep points where (p-P)·n <= 0 */
  var out=[],n=poly.length;
  for(var i=0;i<n;i++){
    var a=poly[i],b=poly[(i+1)%n];
    var da=(a[0]-px)*nx+(a[1]-py)*ny, db=(b[0]-px)*nx+(b[1]-py)*ny;
    if(da<=0)out.push(a);
    if((da<0&&db>0)||(da>0&&db<0)){
      var t=da/(da-db);
      out.push([a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t]);
    }
  }
  return out;
}
function polyArea(poly){
  var s=0;
  for(var i=0,n=poly.length;i<n;i++){var a=poly[i],b=poly[(i+1)%n];s+=a[0]*b[1]-b[0]*a[1];}
  return Math.abs(s)/2;
}
function polyCentroid(poly){
  var cx=0,cy=0,s=0;
  for(var i=0,n=poly.length;i<n;i++){
    var a=poly[i],b=poly[(i+1)%n],c=a[0]*b[1]-b[0]*a[1];
    s+=c;cx+=(a[0]+b[0])*c;cy+=(a[1]+b[1])*c;
  }
  if(Math.abs(s)<1e-9){return [poly[0][0],poly[0][1]];}
  return [cx/(3*s),cy/(3*s)];
}

/* ── Grid dimensions close to square cells for about n pieces ── */
function gridDims(n,W,H){
  var cols=Math.max(1,Math.round(Math.sqrt(n*W/H)));
  var rows=Math.max(1,Math.round(n/cols));
  return [cols,rows];
}
function cuts(n,len){var a=[];for(var i=0;i<=n;i++)a.push(Math.round(i*len/n));return a;}

/* ── Cut: rectangles (grid and strips) ── */
function cutRects(cols,rows,W,H){
  var xs=cuts(cols,W),ys=cuts(rows,H),pieces=[];
  for(var r=0;r<rows;r++)for(var c=0;c<cols;c++){
    var x=xs[c],y=ys[r],w=xs[c+1]-x,h=ys[r+1]-y;
    if(w<1||h<1)continue;
    pieces.push({kind:'rect',x:x,y:y,w:w,h:h,cx:x+w/2,cy:y+h/2});
  }
  return pieces;
}

/* ── Cut: shards — keep splitting a piece along a random straight
   crack through its middle. Bigger pieces are more likely to break
   again, which leaves a natural mix of large and small shards. ── */
function cutShards(n,W,H,R){
  var polys=[[[0,0],[W,0],[W,H],[0,H]]];
  var guard=0;
  while(polys.length<n&&guard<n*8){
    guard++;
    var tot=0,wts=[];
    for(var i=0;i<polys.length;i++){var w=Math.pow(polyArea(polys[i]),1.3);wts.push(w);tot+=w;}
    var pick=R()*tot,k=0;
    while(k<polys.length-1&&pick>wts[k]){pick-=wts[k];k++;}
    var poly=polys[k],c=polyCentroid(poly),a0=polyArea(poly);
    var ok=false;
    for(var tries=0;tries<6&&!ok;tries++){
      var ang=R()*Math.PI;
      var sz=Math.sqrt(a0)*0.18;
      var px=c[0]+(R()-0.5)*sz,py=c[1]+(R()-0.5)*sz;
      var nx=Math.cos(ang),ny=Math.sin(ang);
      var A=clipHalf(poly,px,py,nx,ny),B=clipHalf(poly,px,py,-nx,-ny);
      if(A.length<3||B.length<3)continue;
      var aa=polyArea(A),ab=polyArea(B);
      if(aa<a0*0.12||ab<a0*0.12)continue;
      polys[k]=A;polys.push(B);ok=true;
    }
  }
  return polys.map(function(poly){
    var c=polyCentroid(poly),path=new Path2D();
    path.moveTo(poly[0][0],poly[0][1]);
    for(var i=1;i<poly.length;i++)path.lineTo(poly[i][0],poly[i][1]);
    path.closePath();
    var x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
    poly.forEach(function(p){x0=Math.min(x0,p[0]);y0=Math.min(y0,p[1]);x1=Math.max(x1,p[0]);y1=Math.max(y1,p[1]);});
    return {kind:'path',path:path,cx:Math.round(c[0]),cy:Math.round(c[1]),
      bx:Math.max(0,Math.floor(x0)-2),by:Math.max(0,Math.floor(y0)-2),
      bx1:Math.min(W,Math.ceil(x1)+2),by1:Math.min(H,Math.ceil(y1)+2)};
  });
}

/* ── Cut: jigsaw — a grid whose inner edges carry a tab, pointing
   one way or the other at random. Each edge is made once and shared
   by the two pieces either side of it, so unmoved pieces fit. ── */
var TAB=[ /* cubic segments in edge space: u along, v across */
  [0.35,0.00, 0.42,0.04, 0.40,0.08],
  [0.36,0.16, 0.40,0.22, 0.50,0.22],
  [0.60,0.22, 0.64,0.16, 0.60,0.08],
  [0.58,0.04, 0.65,0.00, 1.00,0.00]
];
function makeEdge(ax,ay,bx,by,sign,L,R){
  /* Returns a list of cubic segments [c1x,c1y,c2x,c2y,x,y] from A to B */
  var dx=bx-ax,dy=by-ay,len=Math.hypot(dx,dy);
  var ux=dx/len,uy=dy/len,nx=-uy*sign,ny=ux*sign;
  var shift=(R()-0.5)*0.12,hgt=0.9+R()*0.25;
  var scale=L/len;
  function map(u,v,isEnd){
    var uu=isEnd?u:0.5+(u-0.5)*scale+shift*scale;
    var along=uu*len,across=v*L*hgt;
    return [ax+ux*along+nx*across, ay+uy*along+ny*across];
  }
  return TAB.map(function(s,i){
    var c1=map(s[0],s[1]),c2=map(s[2],s[3]),p=map(s[4],s[5],i===3);
    return [c1[0],c1[1],c2[0],c2[1],p[0],p[1]];
  });
}
function reverseEdge(segs,ax,ay){
  /* segs run from A to B; return the same curve from B to A */
  var pts=[[ax,ay]];
  segs.forEach(function(s){pts.push([s[4],s[5]]);});
  var out=[];
  for(var i=segs.length-1;i>=0;i--){
    var s=segs[i],start=pts[i];
    out.push([s[2],s[3],s[0],s[1],start[0],start[1]]);
  }
  return out;
}
function cutJigsaw(cols,rows,W,H,R){
  var xs=cuts(cols,W),ys=cuts(rows,H);
  var L=Math.min(W/cols,H/rows);
  var hE=[],vE=[];
  /* horizontal edges between row r-1 and r, running left to right */
  for(var r=1;r<rows;r++){hE[r]=[];for(var c=0;c<cols;c++)
    hE[r][c]=makeEdge(xs[c],ys[r],xs[c+1],ys[r],R()<0.5?1:-1,L,R);}
  /* vertical edges between column c-1 and c, running top to bottom */
  for(var c2=1;c2<cols;c2++){vE[c2]=[];for(var r2=0;r2<rows;r2++)
    vE[c2][r2]=makeEdge(xs[c2],ys[r2],xs[c2],ys[r2+1],R()<0.5?1:-1,L,R);}
  var pieces=[],pad=Math.ceil(L*0.3)+2;
  for(var rr=0;rr<rows;rr++)for(var cc=0;cc<cols;cc++){
    var x0=xs[cc],x1=xs[cc+1],y0=ys[rr],y1=ys[rr+1];
    var path=new Path2D();
    path.moveTo(x0,y0);
    var add=function(segs){segs.forEach(function(s){path.bezierCurveTo(s[0],s[1],s[2],s[3],s[4],s[5]);});};
    if(rr>0)add(hE[rr][cc]);else path.lineTo(x1,y0);            /* top, left→right */
    if(cc<cols-1)add(vE[cc+1][rr]);else path.lineTo(x1,y1);     /* right, top→bottom */
    if(rr<rows-1)add(reverseEdge(hE[rr+1][cc],x0,y1));else path.lineTo(x0,y1); /* bottom, right→left */
    if(cc>0)add(reverseEdge(vE[cc][rr],x0,y0));else path.lineTo(x0,y0);        /* left, bottom→top */
    path.closePath();
    pieces.push({kind:'path',path:path,cx:Math.round((x0+x1)/2),cy:Math.round((y0+y1)/2),
      cw:x1-x0,ch:y1-y0,
      bx:Math.max(0,x0-pad),by:Math.max(0,y0-pad),bx1:Math.min(W,x1+pad),by1:Math.min(H,y1+pad)});
  }
  return pieces;
}

/* ── Build the cut (geometry plus a bitmap for each curved piece) ── */
function buildCut(src,p){
  var W=src.width,H=src.height,R=stream(p.seed,1),pieces,n=p.pieces;
  if(p.cut==='strips'){
    pieces=p.dir==='h'?cutRects(1,Math.min(n,H),W,H):cutRects(Math.min(n,W),1,W,H);
  } else if(p.cut==='shards'){
    pieces=cutShards(n,W,H,R);
  } else if(p.cut==='jigsaw'){
    var d=gridDims(n,W,H);pieces=cutJigsaw(d[0],d[1],W,H,R);
  } else {
    var g=gridDims(n,W,H);pieces=cutRects(g[0],g[1],W,H);
  }
  /* Curved pieces are cut out once into their own small canvas. The
     mask is grown by half a pixel so neighbours that stay home meet
     without a hairline seam. */
  pieces.forEach(function(pc){
    if(pc.kind!=='path')return;
    var bw=Math.max(1,pc.bx1-pc.bx),bh=Math.max(1,pc.by1-pc.by);
    var c=document.createElement('canvas');c.width=bw;c.height=bh;
    var g2=c.getContext('2d');
    g2.translate(-pc.bx,-pc.by);
    g2.fillStyle='#000';g2.strokeStyle='#000';g2.lineWidth=1.2;g2.lineJoin='round';
    g2.fill(pc.path);g2.stroke(pc.path);
    g2.globalCompositeOperation='source-in';
    g2.drawImage(src,0,0);
    pc.bmp=c;
  });
  return {W:W,H:H,pieces:pieces,size:Math.sqrt(W*H/Math.max(1,pieces.length))};
}

/* ── Decide where every piece goes ── */
function layout(cut,p){
  var pcs=cut.pieces,n=pcs.length;
  /* Per-piece random values, drawn in a fixed order so each slider
     only changes what it controls: the pieces that move at 30% are
     among those that move at 60%. */
  var Rp=stream(p.seed,2),props=[];
  for(var i=0;i<n;i++)props.push({mv:Rp(),tr:Rp(),tq:1+Math.floor(Rp()*3),ta:(Rp()*2-1)*Math.PI,
    fl:Rp(),fa:Rp()<0.5,sa:Rp()*Math.PI*2,sm:Math.sqrt(Rp())});
  var target=[];for(var t=0;t<n;t++)target.push(t);
  var movers=[];
  for(var m=0;m<n;m++)if(props[m].mv<p.moved/100)movers.push(m);
  var Rl=stream(p.seed,3);
  /* random order of movers */
  for(var s=movers.length-1;s>0;s--){var j=Math.floor(Rl()*(s+1)),tmp=movers[s];movers[s]=movers[j];movers[j]=tmp;}
  if(movers.length>1&&p.dist>=100){
    /* full shuffle: one long cycle, so every moving piece leaves home */
    var first=movers[0];
    for(var q=0;q<movers.length-1;q++)target[movers[q]]=movers[q+1];
    target[movers[movers.length-1]]=first;
  } else if(movers.length>1&&p.dist>0){
    /* drift: pieces trade places only with pieces within reach */
    var reach=p.dist/100*Math.hypot(cut.W,cut.H),reach2=reach*reach,done={};
    movers.forEach(function(a){
      if(done[a])return;
      var cands=[];
      movers.forEach(function(b){
        if(b===a||done[b])return;
        var dx=pcs[a].cx-pcs[b].cx,dy=pcs[a].cy-pcs[b].cy;
        if(dx*dx+dy*dy<=reach2)cands.push(b);
      });
      if(!cands.length)return;
      var b=cands[Math.floor(Rl()*cands.length)];
      target[a]=b;target[b]=a;done[a]=done[b]=true;
    });
  }
  var out=[];
  for(var k=0;k<n;k++){
    var pr=props[k],pc=pcs[k],dest=pcs[target[k]];
    var off=p.scatter/100*0.5*cut.size*pr.sm;
    var ang=0;
    if(pr.tr<p.turn/100){
      if(p.turnStyle==='free')ang=pr.ta;
      else{
        var quarter=pr.tq; /* 1,2,3 quarter turns */
        var w=pc.kind==='rect'?pc.w:(pc.cw||0),h=pc.kind==='rect'?pc.h:(pc.ch||0);
        /* long thin pieces can only turn half way round without stretching */
        if(pc.kind==='rect'&&Math.max(w,h)/Math.max(1,Math.min(w,h))>1.25)quarter=2;
        ang=quarter*Math.PI/2;
      }
    }
    var fx=1,fy=1;
    if(pr.fl<p.flip/100){if(pr.fa)fx=-1;else fy=-1;}
    out.push({i:k,moved:target[k]!==k||off>0.5||ang!==0||fx<0||fy<0,
      /* only the scatter is rounded: a slot's own centre can sit on a
         half pixel, and keeping it exact keeps every edge on a pixel */
      dx:dest.cx+Math.round(Math.cos(pr.sa)*off),dy:dest.cy+Math.round(Math.sin(pr.sa)*off),
      dest:dest,ang:ang,fx:fx,fy:fy,order:Rl()});
  }
  /* pieces that stay home go down first; moved ones land on top */
  out.sort(function(a,b){return (a.moved-b.moved)||(a.order-b.order);});
  return out;
}

function gapColour(p){
  if(p.gapCol==='black')return '#000000';
  if(p.gapCol==='white')return '#ffffff';
  if(p.gapCol==='none')return null;
  var bg=window._canvasBg;
  return (!bg||bg==='transparent')?null:bg;
}

/* ── Draw the reassembled image ── */
function renderShuffle(src,cut,p,outCanvas){
  var W=cut.W,H=cut.H;
  var c=outCanvas||document.createElement('canvas');
  if(c.width!==W)c.width=W;
  if(c.height!==H)c.height=H;
  var g=c.getContext('2d');
  g.setTransform(1,0,0,1,0,0);
  g.globalCompositeOperation='source-over';
  var col=gapColour(p);
  g.clearRect(0,0,W,H);
  if(col){g.fillStyle=col;g.fillRect(0,0,W,H);}
  var plan=layout(cut,p),gap=p.gap;
  g.imageSmoothingQuality='high';
  plan.forEach(function(pl){
    var pc=cut.pieces[pl.i];
    g.setTransform(1,0,0,1,0,0);
    g.translate(pl.dx,pl.dy);
    if(pl.ang)g.rotate(pl.ang);
    if(pl.fx<0||pl.fy<0)g.scale(pl.fx,pl.fy);
    if(pc.kind==='rect'){
      /* fill the slot it lands in; slots differ by a pixel at most,
         and a quarter turn swaps width and height */
      var d=pl.dest,dw=d.w,dh=d.h,q=Math.round(pl.ang/(Math.PI/2));
      if(p.turnStyle!=='free'&&(q===1||q===3)){dw=d.h;dh=d.w;}
      if(p.turnStyle==='free'&&pl.ang){dw=pc.w;dh=pc.h;}
      g.drawImage(src,pc.x,pc.y,pc.w,pc.h,-dw/2,-dh/2,dw,dh);
      if(gap>0)strokeGap(g,col,gap,function(){g.beginPath();g.rect(-dw/2,-dh/2,dw,dh);});
    } else {
      g.drawImage(pc.bmp,pc.bx-pc.cx,pc.by-pc.cy);
      if(gap>0){
        g.translate(-pc.cx,-pc.cy);
        strokeGap(g,col,gap,null,pc.path);
      }
    }
  });
  g.setTransform(1,0,0,1,0,0);
  return c;
}
function strokeGap(g,col,gap,mkPath,path2d){
  g.save();
  g.lineWidth=gap;g.lineJoin='round';
  if(col){g.strokeStyle=col;}
  else{g.globalCompositeOperation='destination-out';g.strokeStyle='#000';}
  if(path2d)g.stroke(path2d);
  else{mkPath();g.stroke();}
  g.restore();
}

/* ── Preview state ── */
var S={src:null,fp:null,cut:null,cutKey:'',ov:new AP.Overlay('shuf-pv'),active:false,raf:0,poll:0};
function cutKey(p){return [p.cut,p.dir,p.pieces,p.seed].join('|');}

function ensureSource(force){
  if(force||!S.src||AP.fingerprint()!==S.fp){
    S.src=AP.capture();S.fp=AP.fingerprint();S.cut=null;S.cutKey='';
  }
}
function renderPreview(){
  ensureSource(false);
  var k=cutKey(P);
  if(!S.cut||S.cutKey!==k){S.cut=buildCut(S.src,P);S.cutKey=k;}
  renderShuffle(S.src,S.cut,P,S.ov.canvas());
}
function previewFrame(){
  S.raf=0;
  if(!S.active){
    S.active=true;
    S.src=null;
    S.ov.show();
    startPoll();
  }
  renderPreview();
  status('Shuffle preview: '+describe(P)+'. Apply to keep it.');
}
function schedulePreview(){
  if(S.raf)return;
  S.raf=requestAnimationFrame(previewFrame);
}
/* run a preview update that is still waiting for the next frame */
function flushPreview(){if(S.raf){cancelAnimationFrame(S.raf);previewFrame();}}
function startPoll(){
  stopPoll();
  /* while the preview shows, pick up any change made underneath it */
  S.poll=setInterval(function(){
    if(!S.active)return stopPoll();
    if(AP.fingerprint()!==S.fp)renderPreview();
  },700);
}
function stopPoll(){if(S.poll){clearInterval(S.poll);S.poll=0;}}

function endPreview(){
  if(S.raf){cancelAnimationFrame(S.raf);S.raf=0;}
  stopPoll();
  S.active=false;S.src=null;S.cut=null;S.cutKey='';
  S.ov.hide();
}

function describe(p){
  var names={grid:'grid',strips:(p.dir==='h'?'horizontal':'vertical')+' strips',shards:'shards',jigsaw:'jigsaw'};
  return (S.cut?S.cut.pieces.length:p.pieces)+' '+names[p.cut]+' pieces, '+p.moved+'% moved, seed '+p.seed;
}
var status=AP.status;

/* ── Apply: save an undo step, then replace the artwork ── */
function applyShuffle(){
  flushPreview();
  if(!S.active){status('Move a control first to preview a shuffle');return false;}
  ensureSource(false);
  var k=cutKey(P);
  if(!S.cut||S.cutKey!==k){S.cut=buildCut(S.src,P);S.cutKey=k;}
  var result=renderShuffle(S.src,S.cut,P);
  var label=describe(P);
  endPreview();
  AP.commit(result,'Shuffle');
  status('Shuffle applied: '+label);
  return true;
}

/* ── Panel ── */
var el=null,open=false,userClosed=false,pos=null;

function row(label,id,min,max,val,unit,hint){
  return '<label class="shuf-row" for="'+id+'"><span class="shuf-lab">'+label+'</span>'
    +'<input type="range" id="'+id+'" min="'+min+'" max="'+max+'" value="'+val+'"'+(hint?' title="'+hint+'"':'')+'>'
    +'<span class="shuf-val" id="'+id+'-v">'+val+unit+'</span></label>';
}
function seg(name,opts,val){
  return '<div class="shuf-seg" role="radiogroup" data-name="'+name+'">'+opts.map(function(o){
    return '<button type="button" role="radio" data-v="'+o[0]+'" aria-checked="'+(o[0]===val)+'"'+(o[0]===val?' class="on"':'')+'>'+o[1]+'</button>';
  }).join('')+'</div>';
}

function build(){
  if(el)return;
  var css=document.createElement('style');
  css.textContent=[
    '#shuf-panel{display:none;position:fixed;z-index:610;width:340px;max-height:calc(100vh - 40px);background:#1d2438;',
    '  border:1px solid rgba(255,255,255,0.22);border-radius:8px;box-shadow:0 10px 50px rgba(0,0,0,0.85);',
    '  font-family:inherit;overflow:hidden;flex-direction:column;color:#fff;}',
    '#shuf-panel.open{display:flex;}',
    '#shuf-head{display:flex;align-items:center;justify-content:space-between;padding:10px 14px;',
    '  border-bottom:1px solid rgba(255,255,255,0.12);background:rgba(0,0,0,0.2);cursor:grab;user-select:none;-webkit-user-select:none;}',
    '#shuf-head h2{margin:0;font-size:13px;letter-spacing:.16em;text-transform:uppercase;font-weight:700;color:#fff;}',
    '#shuf-head p{margin:2px 0 0;font-size:12px;color:#fff;line-height:1.4;}',
    '#shuf-body{padding:12px 14px;overflow-y:auto;flex:1;}',
    '.shuf-sec{font-size:12px;letter-spacing:.12em;text-transform:uppercase;color:#fff;font-weight:700;margin:12px 0 6px;}',
    '.shuf-sec:first-child{margin-top:0;}',
    '.shuf-row{display:flex;align-items:center;gap:8px;margin-bottom:8px;}',
    '.shuf-lab{font-size:12px;color:#fff;min-width:74px;}',
    '.shuf-val{font-size:12px;color:#fff;min-width:44px;text-align:right;}',
    '.shuf-row input[type=range]{flex:1;min-width:0;accent-color:#7fd8ff;}',
    '.shuf-seg{display:flex;gap:4px;margin-bottom:8px;flex-wrap:wrap;}',
    '.shuf-seg button{flex:1;min-height:32px;padding:6px 6px;font:inherit;font-size:12px;color:#fff;background:rgba(255,255,255,0.06);',
    '  border:1px solid rgba(255,255,255,0.25);border-radius:4px;cursor:pointer;}',
    '.shuf-seg button.on{background:rgba(127,216,255,0.28);border-color:#7fd8ff;}',
    '#shuf-panel button:focus-visible,#shuf-panel input:focus-visible{outline:2px solid #7fd8ff;outline-offset:2px;}',
    '.shuf-seedrow{display:flex;gap:6px;align-items:center;}',
    '#shuf-seed{width:110px;font:inherit;font-size:16px;padding:4px 6px;background:rgba(0,0,0,0.3);color:#fff;border:1px solid rgba(255,255,255,0.3);border-radius:4px;}',
    '.shuf-btn{min-height:34px;padding:6px 10px;font:inherit;font-size:12px;color:#fff;background:rgba(255,255,255,0.08);',
    '  border:1px solid rgba(255,255,255,0.3);border-radius:4px;cursor:pointer;}',
    '.shuf-btn.main{background:rgba(127,216,255,0.25);border-color:#7fd8ff;font-weight:700;letter-spacing:.08em;text-transform:uppercase;}',
    '.shuf-actions{display:flex;gap:6px;margin-top:12px;padding-top:10px;border-top:1px solid rgba(255,255,255,0.12);}',
    '.shuf-actions .shuf-btn{flex:1;}',
    '.shuf-note{font-size:12px;color:#fff;line-height:1.5;margin:10px 0 0;}'
  ].join('\n');
  document.head.appendChild(css);

  el=document.createElement('section');
  el.id='shuf-panel';
  el.setAttribute('aria-label','Shuffle');
  el.innerHTML=[
    '<div id="shuf-head"><div><h2>Shuffle</h2><p>Cut the image into pieces and put them back at random</p></div>',
    '<button type="button" class="shuf-btn" id="shuf-close">Close</button></div>',
    '<div id="shuf-body">',
    '<div class="shuf-sec">Cut</div>',
    seg('cut',[['grid','Grid'],['strips','Strips'],['shards','Shards'],['jigsaw','Jigsaw']],P.cut),
    '<div id="shuf-dirwrap" style="display:none">'+seg('dir',[['v','Vertical strips'],['h','Horizontal strips']],P.dir)+'</div>',
    row('Pieces','shuf-pieces',4,400,P.pieces,'','About how many pieces to cut'),
    '<div class="shuf-sec">Reassemble</div>',
    row('Moved','shuf-moved',0,100,P.moved,'%','Share of pieces that leave home'),
    row('Distance','shuf-dist',0,100,P.dist,'%','How far a piece may travel. 100% means anywhere; low values only trade places with neighbours'),
    row('Scatter','shuf-scatter',0,100,P.scatter,'%','Loosens pieces off their spot'),
    row('Turn','shuf-turn',0,100,P.turn,'%','Share of pieces that turn'),
    seg('turnStyle',[['quarter','Quarter turns'],['free','Any angle']],P.turnStyle),
    row('Flip','shuf-flip',0,100,P.flip,'%','Share of pieces mirrored'),
    row('Gap','shuf-gap',0,40,P.gap,' px','Space between pieces'),
    '<div class="shuf-sec">Gap colour</div>',
    seg('gapCol',[['bg','Background'],['black','Black'],['white','White'],['none','Clear']],P.gapCol),
    '<div class="shuf-sec">Seed</div>',
    '<div class="shuf-seedrow"><label for="shuf-seed" class="shuf-lab" style="min-width:0">Seed</label>',
    '<input id="shuf-seed" type="number" min="1" max="999999" step="1" value="'+P.seed+'" inputmode="numeric">',
    '<button type="button" class="shuf-btn" id="shuf-again" style="flex:1">Shuffle again</button></div>',
    '<div class="shuf-actions">',
    '<button type="button" class="shuf-btn main" id="shuf-apply">Apply</button>',
    '<button type="button" class="shuf-btn" id="shuf-compare" aria-pressed="false" title="Hold to see the original">Hold: original</button>',
    '<button type="button" class="shuf-btn" id="shuf-revert">Revert</button>',
    '<button type="button" class="shuf-btn" id="shuf-reset">Reset</button>',
    '</div>',
    '<p class="shuf-note">Lighting, atmosphere and colour grading stay on top and can still be changed. Apply saves an undo step.</p>',
    '</div>'
  ].join('');
  document.body.appendChild(el);
  if(window.registerPanel)window.registerPanel('shuf-panel');

  /* drag by the header */
  var head=el.querySelector('#shuf-head');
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

  el.querySelector('#shuf-close').addEventListener('click',function(){userClosed=true;close();});

  var sliders={'shuf-pieces':['pieces',''],'shuf-moved':['moved','%'],'shuf-dist':['dist','%'],'shuf-scatter':['scatter','%'],
    'shuf-turn':['turn','%'],'shuf-flip':['flip','%'],'shuf-gap':['gap',' px']};
  Object.keys(sliders).forEach(function(id){
    var inp=el.querySelector('#'+id),v=el.querySelector('#'+id+'-v');
    inp.addEventListener('input',function(){
      P[sliders[id][0]]=parseInt(inp.value,10)||0;
      v.textContent=inp.value+sliders[id][1];
      schedulePreview();
    });
  });
  el.querySelectorAll('.shuf-seg').forEach(function(sg){
    sg.addEventListener('click',function(e){
      var b=e.target.closest('button');if(!b)return;
      P[sg.dataset.name]=b.dataset.v;
      syncUI();
      schedulePreview();
    });
  });
  var seedIn=el.querySelector('#shuf-seed');
  seedIn.addEventListener('change',function(){
    var v=parseInt(seedIn.value,10);
    P.seed=(isNaN(v)||v<1)?1:Math.min(999999,v);
    seedIn.value=P.seed;schedulePreview();
  });
  el.querySelector('#shuf-again').addEventListener('click',function(){
    P.seed=1+Math.floor(Math.random()*999999);seedIn.value=P.seed;schedulePreview();
  });
  el.querySelector('#shuf-apply').addEventListener('click',applyShuffle);
  el.querySelector('#shuf-revert').addEventListener('click',function(){
    var was=S.active;endPreview();status(was?'Shuffle preview removed: the image is unchanged':'Nothing to revert');
  });
  el.querySelector('#shuf-reset').addEventListener('click',function(){
    var seed=P.seed;P=JSON.parse(JSON.stringify(DEFAULTS));P.seed=seed;syncUI();
    if(S.active)schedulePreview();
  });
  /* hold to compare with the original */
  AP.wireCompare(el.querySelector('#shuf-compare'),S.ov,function(){return S.active;});
  syncUI();
}

function syncUI(){
  if(!el)return;
  el.querySelectorAll('.shuf-seg').forEach(function(sg){
    sg.querySelectorAll('button').forEach(function(b){
      var on=b.dataset.v===P[sg.dataset.name];
      b.classList.toggle('on',on);b.setAttribute('aria-checked',on?'true':'false');
    });
  });
  var map={'shuf-pieces':['pieces',''],'shuf-moved':['moved','%'],'shuf-dist':['dist','%'],'shuf-scatter':['scatter','%'],
    'shuf-turn':['turn','%'],'shuf-flip':['flip','%'],'shuf-gap':['gap',' px']};
  Object.keys(map).forEach(function(id){
    var inp=el.querySelector('#'+id),v=el.querySelector('#'+id+'-v');
    inp.value=P[map[id][0]];v.textContent=P[map[id][0]]+map[id][1];
  });
  el.querySelector('#shuf-seed').value=P.seed;
  el.querySelector('#shuf-dirwrap').style.display=P.cut==='strips'?'':'none';
  var pc=el.querySelector('#shuf-pieces');
  pc.max=P.cut==='strips'?200:400;
}

function openPanel(){
  build();
  if(open)return;
  open=true;
  if(pos){el.style.left=pos.left+'px';el.style.top=pos.top+'px';}
  else{
    var tb=document.getElementById('tb');
    if(tb){var r=tb.getBoundingClientRect();el.style.left=Math.max(4,r.left-348)+'px';el.style.top='10px';}
    else{el.style.left='50px';el.style.top='40px';}
  }
  el.classList.add('open');
  if(window.bringToFront)window.bringToFront('shuf-panel');
  status('Shuffle: choose a cut and move any control to preview');
}
function close(){
  open=false;
  if(el)el.classList.remove('open');
  if(S.active){endPreview();status('Shuffle closed: the image is unchanged');}
}

/* ── Tool selection ── */
var _prevSetToolPS=window.setTool_ps;
window.setTool_ps=function(t){
  if(_prevSetToolPS)_prevSetToolPS(t);
  if(t==='shuffle'){userClosed=false;openPanel();}
  else close();
};

/* ── Scripting hooks (Examples gallery, tests) ──
   _SHUF.render(params) returns a canvas with the current artwork
   shuffled, without touching the page; _SHUF.apply(params) does what
   the Apply button does with those settings. */
window._SHUF={
  defaults:function(){return JSON.parse(JSON.stringify(DEFAULTS));},
  render:function(params){
    var p=Object.assign(JSON.parse(JSON.stringify(DEFAULTS)),params||{});
    var src=AP.capture();
    return renderShuffle(src,buildCut(src,p),p);
  },
  apply:function(params){
    build();
    P=Object.assign(JSON.parse(JSON.stringify(DEFAULTS)),params||{});
    syncUI();
    S.active=true;S.src=null;S.fp=null;
    return applyShuffle();
  },
  open:openPanel,close:close
};

})();
