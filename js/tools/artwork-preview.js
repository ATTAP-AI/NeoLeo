/* ══════════════════════════════════════════════════════════════
   ARTWORK PREVIEW — shared by Shuffle and Image Density
   capture()      the artwork as one image: the uploaded image, the
                  engine render and the drawing layers. Lighting,
                  atmosphere and colour grading are live overlays
                  redrawn from their own settings, so they are left
                  out and stay on top.
   fingerprint()  a tiny summary of the artwork, to notice when
                  something else redraws it (a new render, an undo).
   Overlay        a preview canvas in the artwork's place, so nothing
                  is changed until the result is kept.
   commit()       saves one undo step, then puts the result on the
                  canvas in place of the artwork.
   ══════════════════════════════════════════════════════════════ */
(function(){

function capture(){
  var W=cv.width,H=cv.height;
  if(typeof compositeLayers==='function')compositeLayers();
  var c=document.createElement('canvas');c.width=W;c.height=H;
  var g=c.getContext('2d');
  g.drawImage(uv,0,0);g.drawImage(cv,0,0);g.drawImage(dv,0,0);
  return c;
}

var _fpC=null;
function fingerprint(){
  if(!_fpC){_fpC=document.createElement('canvas');_fpC.width=48;_fpC.height=48;}
  var g=_fpC.getContext('2d',{willReadFrequently:true});
  g.clearRect(0,0,48,48);
  g.drawImage(uv,0,0,48,48);g.drawImage(cv,0,0,48,48);g.drawImage(dv,0,0,48,48);
  var d=g.getImageData(0,0,48,48).data,h=2166136261;
  for(var i=0;i<d.length;i++){h^=d[i];h=Math.imul(h,16777619);}
  return cv.width+'x'+cv.height+':'+(h>>>0);
}

/* the same, for the engine canvas alone: scene engines stamp their depth
   maps with it, so tools can tell whether a depth map still matches */
var _cvC=null;
function cvPrint(){
  if(!_cvC){_cvC=document.createElement('canvas');_cvC.width=48;_cvC.height=48;}
  var g=_cvC.getContext('2d',{willReadFrequently:true});
  g.clearRect(0,0,48,48);g.drawImage(cv,0,0,48,48);
  var d=g.getImageData(0,0,48,48).data,h=2166136261;
  for(var i=0;i<d.length;i++){h^=d[i];h=Math.imul(h,16777619);}
  return cv.width+'x'+cv.height+':'+(h>>>0);
}

/* The preview canvas sits where the engine canvas is, under lighting
   and atmosphere, while the artwork canvases underneath are hidden
   (not changed). */
function Overlay(id){this.id=id;this.cv=null;this.comparing=false;this.shown=false;}
Overlay.prototype.canvas=function(){
  if(!this.cv){
    this.cv=document.createElement('canvas');
    this.cv.id=this.id;
    this.cv.style.cssText='position:absolute;top:0;left:0;z-index:1;pointer-events:none;display:block;';
  }
  return this.cv;
};
Overlay.prototype.show=function(){
  var c=this.canvas(),wrap=document.getElementById('cvwrap');
  if(c.parentNode!==wrap)wrap.insertBefore(c,cv.nextSibling);
  this.shown=true;
  this._sync();
};
Overlay.prototype._sync=function(){
  var hide=this.shown&&!this.comparing;
  if(this.cv)this.cv.style.display=hide?'block':'none';
  [uv,cv,dv].forEach(function(el){el.style.visibility=hide?'hidden':'';});
};
Overlay.prototype.compare=function(on){this.comparing=!!on;if(this.shown)this._sync();};
Overlay.prototype.hide=function(){
  this.shown=false;this.comparing=false;
  if(this.cv&&this.cv.parentNode)this.cv.parentNode.removeChild(this.cv);
  [uv,cv,dv].forEach(function(el){el.style.visibility='';});
};

function commit(result,label){
  if(window.genUndoPush)window.genUndoPush();
  var g=cv.getContext('2d');
  g.save();g.setTransform(1,0,0,1,0,0);g.globalCompositeOperation='source-over';g.globalAlpha=1;
  g.clearRect(0,0,cv.width,cv.height);g.drawImage(result,0,0,cv.width,cv.height);g.restore();
  uv.getContext('2d').clearRect(0,0,uv.width,uv.height);
  if(window._layersReset)window._layersReset();
  else dv.getContext('2d').clearRect(0,0,dv.width,dv.height);
  if(window._natClearSnap)window._natClearSnap();
  if(window._onCvRender)window._onCvRender(label);
  if(typeof updateGlobalUndoBtns==='function')updateGlobalUndoBtns();
}

/* A "hold to see the original" button */
function wireCompare(btn,overlay,isActive){
  function on(e){if(!isActive())return;if(e&&e.preventDefault)e.preventDefault();btn.setAttribute('aria-pressed','true');overlay.compare(true);}
  function off(){if(!overlay.comparing)return;btn.setAttribute('aria-pressed','false');overlay.compare(false);}
  btn.addEventListener('pointerdown',on);
  ['pointerup','pointerleave','pointercancel','blur'].forEach(function(ev){btn.addEventListener(ev,off);});
  btn.addEventListener('keydown',function(e){if((e.key===' '||e.key==='Enter')&&!e.repeat)on(e);});
  btn.addEventListener('keyup',function(e){if(e.key===' '||e.key==='Enter')off();});
}

/* Seeded random numbers (mulberry32), with separate streams per
   purpose so moving one control does not reshuffle another's choices */
function rng(seed){
  var a=seed>>>0;
  return function(){
    a=(a+0x6D2B79F5)|0;
    var t=Math.imul(a^(a>>>15),1|a);
    t=(t+Math.imul(t^(t>>>7),61|t))^t;
    return((t^(t>>>14))>>>0)/4294967296;
  };
}
function stream(seed,k){return rng((Math.imul(seed>>>0,0x9E3779B1)^Math.imul(k,0x85EBCA77))>>>0);}

function status(t){var si=document.getElementById('si');if(si)si.textContent=t;}

window._artworkPreview={capture:capture,fingerprint:fingerprint,cvPrint:cvPrint,Overlay:Overlay,commit:commit,
  wireCompare:wireCompare,rng:rng,stream:stream,status:status};

})();
