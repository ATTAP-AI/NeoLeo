/*  js/engines/nature-engines.js  -- Process-simulation engines that read as natural material:
 *    fluid_ink      Fluid Ink (Stable Fluids)    Stam 1999 solver, vorticity confinement, MacCormack dye
 *    crack_network  Drying Cracks                hierarchical shrinkage cracks with T-junctions
 *    frost          Frost / Dendrites            Kobayashi 1993 anisotropic phase field
 *    lenia          Lenia                        Chan's continuous cellular automaton (FFT convolution)
 *    turing_ms      Multi-scale Turing           McCabe's multi-scale activator/inhibitor patterns
 *    weathering     Weathering                   gammaton-style rain tracing, rust / patina / lichen
 *  Loaded via <script> tag AFTER engine-registry.js; registers into ENGINES, ENAMES and PD.
 *  Uses window globals: ctx, rng, rr, ri, fbm, setPr, setI (optional), document.
 *  Every random draw comes from the seeded rng(), so a seed plus params recreates identical pixels.
 *  Each engine simulates on a reduced grid (typed arrays) and renders full-resolution ImageData.
 */
const _NATURE_ENGINES=(function(){
'use strict';

/* ════════════════════════ shared helpers ════════════════════════ */

/* Robust colour parse: '#rgb', '#rrggbb', 'rgb(a)(...)' -> [r,g,b] 0..255 */
function hex(c){
  if(typeof c!=='string')return [0,0,0];
  c=c.trim();
  if(c[0]==='#'){
    let h=c.slice(1);
    if(h.length===3||h.length===4)h=h[0]+h[0]+h[1]+h[1]+h[2]+h[2];
    const n=parseInt(h.slice(0,6),16);
    return isNaN(n)?[0,0,0]:[(n>>16)&255,(n>>8)&255,n&255];
  }
  const m=c.match(/[\d.]+/g);
  return m&&m.length>=3?[+m[0],+m[1],+m[2]]:[0,0,0];
}
function palCols(p){const c=(p&&p.c&&p.c.length)?p.c:['#ffffff'];return c.map(hex);}
function lumOf(c){return (0.299*c[0]+0.587*c[1]+0.114*c[2])/255;}
/* n-entry RGB ramp through a list of colours (Float32, 0..255) */
function ramp(cols,n){
  const L=new Float32Array(n*3),m=cols.length;
  for(let i=0;i<n;i++){
    if(m===1){L[i*3]=cols[0][0];L[i*3+1]=cols[0][1];L[i*3+2]=cols[0][2];continue;}
    const s=i/(n-1)*(m-1),k=Math.min(m-2,s|0),f=s-k,a=cols[k],b=cols[k+1];
    L[i*3]=a[0]+(b[0]-a[0])*f;L[i*3+1]=a[1]+(b[1]-a[1])*f;L[i*3+2]=a[2]+(b[2]-a[2])*f;
  }
  return L;
}
/* palette colours sorted dark -> light (useful for tonal ramps) */
function palByLum(p){return palCols(p).slice().sort((a,b)=>lumOf(a)-lumOf(b));}
const sstep=(a,b,x)=>{x=(x-a)/(b-a);x=x<0?0:x>1?1:x;return x*x*(3-2*x);};
const cl01=x=>x<0?0:x>1?1:x;
function gauss(){let u=rng();if(u<1e-12)u=1e-12;return Math.sqrt(-2*Math.log(u))*Math.cos(6.283185307179586*rng());}
function prog(v){if(typeof setPr==='function')setPr(v);}
function info(s){if(typeof setI==='function'){try{setI(s);}catch(e){}}}
function num(id,d){const v=(typeof gp==='function')?gp(id):NaN;return (typeof v==='number'&&isFinite(v))?v:d;}
function sel(id,opts){const v=(typeof gp==='function')?gp(id):'';return opts.indexOf(v)>=0?v:opts[0];}
function paintBg(p,W,H){ctx.fillStyle=p.bg||'#000000';ctx.fillRect(0,0,W,H);}
/* Put a full-canvas ImageData. putImageData ignores globalAlpha, which keeps
   gallery recreation exact; when an uploaded image sits underneath in
   'replace' mode the engine-opacity blend is honoured through a temp canvas. */
function blit(img,W,H){
  if(ctx.globalAlpha<1&&window.uploadedImg&&window.uploadedEngOn&&window.uploadedMode==='replace'&&typeof document!=='undefined'){
    const t=document.createElement('canvas');t.width=W;t.height=H;
    t.getContext('2d').putImageData(img,0,0);ctx.drawImage(t,0,0,W,H);
  } else ctx.putImageData(img,0,0);
}

/* Catmull-Rom weights */
function crw(t,w){const t2=t*t,t3=t2*t;w[0]=-.5*t3+t2-.5*t;w[1]=1.5*t3-2.5*t2+1;w[2]=-1.5*t3+2*t2+.5*t;w[3]=.5*t3-.5*t2;}
/* Separable bicubic upsample of a sw*sh field to W*H. sx/sy = source cells per
   output pixel (default: stretch to fit). wrap: true (both axes), 'x' or 'y' = periodic. */
function upsample(src,sw,sh,W,H,wrap,sx,sy){
  sx=sx||sw/W;sy=sy||sh/H;
  const ix=new Int32Array(W*4),wx=new Float32Array(W*4),iy=new Int32Array(H*4),wy=new Float32Array(H*4),w=[0,0,0,0];
  const fill=(n,sn,s,I,Wt,wr)=>{for(let o=0;o<n;o++){const u=(o+.5)*s-.5,b=Math.floor(u),t=u-b;crw(t,w);
    for(let k=0;k<4;k++){let j=b-1+k;if(wr)j=((j%sn)+sn)%sn;else j=j<0?0:j>=sn?sn-1:j;I[o*4+k]=j;Wt[o*4+k]=w[k];}}};
  fill(W,sw,sx,ix,wx,wrap===true||wrap==='x');fill(H,sh,sy,iy,wy,wrap===true||wrap==='y');
  /* only the source rows actually referenced are filtered horizontally */
  const tmp=new Float32Array(sh*W);
  for(let y=0;y<sh;y++){const r=y*sw,o=y*W;
    for(let x=0;x<W;x++){const q=x*4;tmp[o+x]=src[r+ix[q]]*wx[q]+src[r+ix[q+1]]*wx[q+1]+src[r+ix[q+2]]*wx[q+2]+src[r+ix[q+3]]*wx[q+3];}}
  const out=new Float32Array(W*H);
  for(let y=0;y<H;y++){const q=y*4,a=iy[q]*W,b=iy[q+1]*W,c=iy[q+2]*W,d=iy[q+3]*W,w0=wy[q],w1=wy[q+1],w2=wy[q+2],w3=wy[q+3],o=y*W;
    for(let x=0;x<W;x++)out[o+x]=tmp[a+x]*w0+tmp[b+x]*w1+tmp[c+x]*w2+tmp[d+x]*w3;}
  return out;
}
/* Separable running-sum box blur (radius r cells). wrap = periodic. */
function boxBlur(a,w,h,r,wrap,out){
  out=out||new Float32Array(w*h);r=Math.max(0,Math.round(r));
  if(r===0){out.set(a);return out;}
  const tmp=new Float32Array(w*h),inv=1/(2*r+1);
  const ix=(k,n)=>wrap?((k%n)+n)%n:(k<0?0:k>=n?n-1:k);
  const addX=new Int32Array(w),remX=new Int32Array(w),addY=new Int32Array(h),remY=new Int32Array(h);
  for(let x=0;x<w;x++){addX[x]=ix(x+r+1,w);remX[x]=ix(x-r,w);}
  for(let y=0;y<h;y++){addY[y]=ix(y+r+1,h)*w;remY[y]=ix(y-r,h)*w;}
  for(let y=0;y<h;y++){const o=y*w;let s=0;
    for(let k=-r;k<=r;k++)s+=a[o+ix(k,w)];
    for(let x=0;x<w;x++){tmp[o+x]=s*inv;s+=a[o+addX[x]]-a[o+remX[x]];}}
  for(let x=0;x<w;x++){let s=0;
    for(let k=-r;k<=r;k++)s+=tmp[ix(k,h)*w+x];
    for(let y=0;y<h;y++){out[y*w+x]=s*inv;s+=tmp[addY[y]+x]-tmp[remY[y]+x];}}
  return out;
}
/* Smooth tileable value-noise texture (n*n, power of two), built from rng(). */
function noiseTex(n,cells,oct){
  const t=new Float32Array(n*n);let amp=1,tot=0;
  for(let o=0;o<oct;o++){
    const c=cells<<o,lat=new Float32Array(c*c);for(let i=0;i<c*c;i++)lat[i]=rng();
    const s=c/n;
    for(let y=0;y<n;y++){const fy=y*s,y0=fy|0,ty=fy-y0,v=ty*ty*(3-2*ty),r0=y0%c*c,r1=(y0+1)%c*c;
      for(let x=0;x<n;x++){const fx=x*s,x0=fx|0,tx=fx-x0,u=tx*tx*(3-2*tx),x1=(x0+1)%c,xa=x0%c;
        const a=lat[r0+xa]+(lat[r0+x1]-lat[r0+xa])*u,b=lat[r1+xa]+(lat[r1+x1]-lat[r1+xa])*u;
        t[y*n+x]+=(a+(b-a)*v)*amp;}}
    tot+=amp;amp*=.5;
  }
  for(let i=0;i<n*n;i++)t[i]/=tot;
  return t;
}
/* bilinear periodic lookup into a noiseTex (n must be power of two) */
function tex(t,n,x,y){
  const m=n-1,xf=Math.floor(x),yf=Math.floor(y),fx=x-xf,fy=y-yf,x0=xf&m,y0=yf&m,x1=(x0+1)&m,y1=(y0+1)&m;
  const a=t[y0*n+x0],b=t[y0*n+x1],c=t[y1*n+x0],d=t[y1*n+x1];
  return a+(b-a)*fx+(c-a)*fy+(a-b-c+d)*fx*fy;
}
/* fBm field on a w*h grid via the global value-noise fbm (scale = cells per noise unit) */
function fbmGrid(w,h,scale,sd,ax,ay){
  ax=ax||1;ay=ay||1;const f=new Float32Array(w*h);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++)f[y*w+x]=fbm(x/scale*ax+7.3,y/scale*ay+3.1,sd);
  return f;
}
function normalize(f){let mn=Infinity,mx=-Infinity;for(let i=0;i<f.length;i++){const v=f[i];if(v<mn)mn=v;if(v>mx)mx=v;}const s=mx>mn?1/(mx-mn):0;for(let i=0;i<f.length;i++)f[i]=(f[i]-mn)*s;return f;}

/* ════════════════════════ 1. FLUID INK — stable fluids ════════════════════════ */
/* The tank is periodic left-right (no side walls to pile dye against) and
   walled top and bottom. Velocity lives on a coarse ghost-bordered grid,
   dye on a finer grid advected with MacCormack so filaments stay crisp. */

/* MacCormack advection of 3 dye channels (fu/fv in fine cells per step, x periodic).
   Pass 1 traces back, pass 2 traces forward from that estimate, pass 3 corrects
   half the round-trip error and clamps to the 4 source samples (limiter). */
function dyeAdvect(C,Hh,Bb,fu,fv,bx,by,dw,dh,fade){
  const C0=C[0],C1=C[1],C2=C[2],H0=Hh[0],H1=Hh[1],H2=Hh[2],B0=Bb[0],B1=Bb[1],B2=Bb[2];
  const mxY=dh-1.0001,DN=dw*dh;
  for(let j=0,k=0;j<dh;j++)for(let i=0;i<dw;i++,k++){
    let X=i-fu[k],Y=j-fv[k];if(X<0)X+=dw;else if(X>=dw)X-=dw;Y=Y<0?0:Y>mxY?mxY:Y;bx[k]=X;by[k]=Y;
    const x0=X|0,y0=Y|0,tx=X-x0,ty=Y-y0,r=y0*dw,a=r+x0,b=r+(x0+1<dw?x0+1:0),c=a+dw,d=b+dw,wa=(1-tx)*(1-ty),wb=tx*(1-ty),wc=(1-tx)*ty,wd=tx*ty;
    H0[k]=C0[a]*wa+C0[b]*wb+C0[c]*wc+C0[d]*wd;H1[k]=C1[a]*wa+C1[b]*wb+C1[c]*wc+C1[d]*wd;H2[k]=C2[a]*wa+C2[b]*wb+C2[c]*wc+C2[d]*wd;
  }
  for(let j=0,k=0;j<dh;j++)for(let i=0;i<dw;i++,k++){
    let X=i+fu[k],Y=j+fv[k];if(X<0)X+=dw;else if(X>=dw)X-=dw;Y=Y<0?0:Y>mxY?mxY:Y;
    const x0=X|0,y0=Y|0,tx=X-x0,ty=Y-y0,r=y0*dw,a=r+x0,b=r+(x0+1<dw?x0+1:0),c=a+dw,d=b+dw,wa=(1-tx)*(1-ty),wb=tx*(1-ty),wc=(1-tx)*ty,wd=tx*ty;
    B0[k]=H0[a]*wa+H0[b]*wb+H0[c]*wc+H0[d]*wd;B1[k]=H1[a]*wa+H1[b]*wb+H1[c]*wc+H1[d]*wd;B2[k]=H2[a]*wa+H2[b]*wb+H2[c]*wc+H2[d]*wd;
  }
  for(let k=0;k<DN;k++){
    const x0=bx[k]|0,r=(by[k]|0)*dw,a=r+x0,b=r+(x0+1<dw?x0+1:0),c=a+dw,d=b+dw;
    let lo,hi,n,p,q,s,t;
    p=C0[a];q=C0[b];s=C0[c];t=C0[d];lo=p<q?p:q;lo=lo<s?lo:s;lo=lo<t?lo:t;hi=p>q?p:q;hi=hi>s?hi:s;hi=hi>t?hi:t;n=H0[k]+.5*(C0[k]-B0[k]);B0[k]=(n<lo?lo:n>hi?hi:n)*fade;
    p=C1[a];q=C1[b];s=C1[c];t=C1[d];lo=p<q?p:q;lo=lo<s?lo:s;lo=lo<t?lo:t;hi=p>q?p:q;hi=hi>s?hi:s;hi=hi>t?hi:t;n=H1[k]+.5*(C1[k]-B1[k]);B1[k]=(n<lo?lo:n>hi?hi:n)*fade;
    p=C2[a];q=C2[b];s=C2[c];t=C2[d];lo=p<q?p:q;lo=lo<s?lo:s;lo=lo<t?lo:t;hi=p>q?p:q;hi=hi>s?hi:s;hi=hi>t?hi:t;n=H2[k]+.5*(C2[k]-B2[k]);B2[k]=(n<lo?lo:n>hi?hi:n)*fade;
  }
}
/* red-black Gauss-Seidel / SOR sweep for (c*x - a*sum(neighbours)) = x0 on a ghost-bordered grid */
function rbSolve(x,x0,a,c,om,nx,ny){
  const NX=nx+2,ic=1/c;
  for(let col=0;col<2;col++)for(let j=1;j<=ny;j++){let i=1+((j+col)&1),q=j*NX+i;
    for(;i<=nx;i+=2,q+=2){const g=(x0[q]+a*(x[q-1]+x[q+1]+x[q-NX]+x[q+NX]))*ic;x[q]+=om*(g-x[q]);}}
}
/* separable bilinear lift of a ghost-bordered coarse field (NX*NY) to the fine grid */
function liftVel(f,NX,NY,dw,dh,out,tmp,ix,wx,iy,wy,scale){
  for(let j=0;j<NY;j++){const r=j*NX,o=j*dw;for(let i=0;i<dw;i++){const a=r+ix[i];tmp[o+i]=f[a]+(f[a+1]-f[a])*wx[i];}}
  for(let j=0;j<dh;j++){const a=iy[j]*dw,b=a+dw,t=wy[j],o=j*dw;for(let i=0;i<dw;i++)out[o+i]=(tmp[a+i]+(tmp[b+i]-tmp[a+i])*t)*scale;}
}
function fluid_ink(W,H,p){
  const style=sel('fl_s',['ink in water','smoke','marbling']);
  const nSrc=Math.max(1,Math.round(num('fl_n',5))),G=Math.max(32,Math.round(num('fl_g',128))),steps=Math.max(10,Math.round(num('fl_t',120)));
  const vort=num('fl_v',2.5),buoy=num('fl_b',1),visc=num('fl_vi',.1),dens=num('fl_d',1.2),mode=sel('fl_m',['auto','pigment','glow']);
  paintBg(p,W,H);
  const bg=hex(p.bg),cols=palCols(p);
  const darkBg=lumOf(bg)<=.5,pigment=mode==='pigment'||(mode==='auto'&&!darkBg);
  const M=Math.max(W,H),marb=style==='marbling',smoke=style==='smoke';
  /* coarse velocity grid with a 1-cell ghost border */
  const nx=Math.max(16,Math.round(G*W/M)),ny=Math.max(16,Math.round(G*H/M)),NX=nx+2,NY=ny+2,NN=NX*NY,nmax=Math.max(nx,ny);
  const u=new Float32Array(NN),v=new Float32Array(NN),u0=new Float32Array(NN),v0=new Float32Array(NN);
  const pr=new Float32Array(NN),dv=new Float32Array(NN),cu=new Float32Array(NN);
  const rho=new Float32Array(NN),rho0=new Float32Array(NN),rh1=new Float32Array(NN),rh2=new Float32Array(NN);
  /* fine dye grid: 3 linear colour quantities (absorbance or emission per channel) */
  const DR=Math.min(288,Math.max(G,Math.round(M/4)));
  const dw=Math.max(16,Math.round(DR*W/M)),dh=Math.max(16,Math.round(DR*H/M)),DN=dw*dh,sx=nx/dw,sy=ny/dh;
  const mk=()=>[new Float32Array(DN),new Float32Array(DN),new Float32Array(DN)];
  let C=mk(),Hh=mk(),Bb=mk();
  const fu=new Float32Array(DN),fv=new Float32Array(DN),bx=new Float32Array(DN),by=new Float32Array(DN),ltmp=new Float32Array(NY*dw);
  const lix=new Int32Array(dw),lwx=new Float32Array(dw),liy=new Int32Array(dh),lwy=new Float32Array(dh);
  for(let i=0;i<dw;i++){const c=(i+.5)*sx+.5,b=Math.floor(c);lix[i]=b;lwx[i]=c-b;}
  for(let j=0;j<dh;j++){const c=Math.min(ny+.4999,Math.max(.5,(j+.5)*sy+.5)),b=Math.floor(c);liy[j]=b;lwy[j]=c-b;}
  /* per-colour quantities: pigment -> absorbance, otherwise colour fraction */
  const Q=cols.map(c=>pigment?c.map(x=>-Math.log(.035+.965*x/255)):c.map(x=>x/255));

  /* boundaries: x periodic, y walls (b=2 -> v reflects) */
  const setBnd=(b,x)=>{
    for(let j=1;j<=ny;j++){const r=j*NX;x[r]=x[r+nx];x[r+nx+1]=x[r+1];}
    const t=(ny+1)*NX,s=ny*NX;
    for(let i=0;i<NX;i++){x[i]=b===2?-x[i+NX]:x[i+NX];x[t+i]=b===2?-x[s+i]:x[s+i];}
  };
  const linSolve=(b,x,x0,a,c,it,om)=>{for(let k=0;k<it;k++){rbSolve(x,x0,a,c,om,nx,ny);setBnd(b,x);}};
  const project=it=>{
    for(let j=1;j<=ny;j++){let q=j*NX+1;for(let i=1;i<=nx;i++,q++)dv[q]=-.5*(u[q+1]-u[q-1]+v[q+NX]-v[q-NX]);}
    setBnd(0,dv);
    linSolve(0,pr,dv,1,4,it,1.7);   /* pressure warm-starts from the previous step */
    for(let j=1;j<=ny;j++){let q=j*NX+1;for(let i=1;i<=nx;i++,q++){u[q]-=.5*(pr[q+1]-pr[q-1]);v[q]-=.5*(pr[q+NX]-pr[q-NX]);}}
    setBnd(1,u);setBnd(2,v);
  };
  const samp=(f,x,y)=>{
    if(x<.5)x+=nx;else if(x>=nx+.5)x-=nx;if(y<.5)y=.5;else if(y>ny+.5)y=ny+.5;
    const i=x|0,j=y|0,s=x-i,t=y-j,k=i+j*NX;
    return (1-s)*((1-t)*f[k]+t*f[k+NX])+s*((1-t)*f[k+1]+t*f[k+NX+1]);
  };
  const advect=(b,d,d0,uu,vv)=>{
    for(let j=1;j<=ny;j++){let q=j*NX+1;for(let i=1;i<=nx;i++,q++)d[q]=samp(d0,i-uu[q],j-vv[q]);}
    setBnd(b,d);
  };
  /* MacCormack advection of the coarse buoyancy carrier, so it stays concentrated */
  const advectMC=(d,fd)=>{
    rho0.set(d);advect(0,rh1,rho0,u,v);
    for(let j=1;j<=ny;j++){let q=j*NX+1;for(let i=1;i<=nx;i++,q++)rh2[q]=samp(rh1,i+u[q],j+v[q]);}
    for(let j=1;j<=ny;j++){let q=j*NX+1;for(let i=1;i<=nx;i++,q++){
      let x=i-u[q],y=j-v[q];if(x<.5)x+=nx;else if(x>=nx+.5)x-=nx;y=y<.5?.5:y>ny+.5?ny+.5:y;
      const k=(x|0)+(y|0)*NX,a=rho0[k],b=rho0[k+1],c=rho0[k+NX],e=rho0[k+NX+1];
      const lo=Math.min(a,b,c,e),hi=Math.max(a,b,c,e),n=rh1[q]+.5*(rho0[q]-rh2[q]);
      d[q]=(n<lo?lo:n>hi?hi:n)*fd;}}
    setBnd(0,d);
  };
  const wrapI=i=>((i-1)%nx+nx)%nx+1;
  /* gaussian splat on a coarse field; cx,cy in physical coarse units (x periodic) */
  const splatC=(f,cx,cy,r,amt)=>{
    const R=Math.ceil(r*2.5),i0=Math.floor(cx-R),i1=Math.ceil(cx+R),j0=Math.max(1,Math.floor(cy-R)),j1=Math.min(ny,Math.ceil(cy+R)),ir=1/(r*r);
    for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){const dx=i-.5-cx,dy=j-.5-cy;f[wrapI(i)+j*NX]+=amt*Math.exp(-(dx*dx+dy*dy)*ir);}
  };
  /* soft dye splat on the fine grid, with a little internal grain so plumes break up */
  const splatD=(cx,cy,r,amt,q,grain)=>{
    const fx=cx/sx,fy=cy/sy,fr=r/sx,R=Math.ceil(fr*2.6),i0=Math.floor(fx-R),i1=Math.ceil(fx+R),j0=Math.max(0,Math.floor(fy-R)),j1=Math.min(dh-1,Math.ceil(fy+R)),ir=1/(fr*fr);
    const D0=C[0],D1=C[1],D2=C[2];
    for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){
      const dx=i+.5-fx,dy=j+.5-fy;let g=amt*Math.exp(-(dx*dx+dy*dy)*ir);
      if(grain)g*=1-grain+grain*2*rng();
      const k=j*dw+((i%dw)+dw)%dw;D0[k]+=g*q[0];D1[k]+=g*q[1];D2[k]+=g*q[2];
    }
  };
  /* velocity constraint (stylus / comb tine): pull local fluid toward (tu,tv) */
  const drag=(cx,cy,r,tu,tv,s)=>{
    const R=Math.ceil(r*2.2),i0=Math.floor(cx-R),i1=Math.ceil(cx+R),j0=Math.max(1,Math.floor(cy-R)),j1=Math.min(ny,Math.ceil(cy+R)),ir=1/(r*r);
    for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){const dx=i-.5-cx,dy=j-.5-cy,g=s*Math.exp(-(dx*dx+dy*dy)*ir),q=wrapI(i)+j*NX;u[q]+=(tu-u[q])*g;v[q]+=(tv-v[q])*g;}
  };

  /* gentle divergence-free ambient drift from a stream function that is periodic in x */
  {const sd=ri(0,99999),sc=nmax/3,amp=marb?.02:.12,R=nx/(6.2832*sc);
    const psi=new Float32Array(NN);
    for(let j=0;j<NY;j++)for(let i=0;i<NX;i++){const a=(i-.5)/nx*6.2832;psi[i+j*NX]=fbm(R*Math.cos(a)+20,R*Math.sin(a)+j/sc,sd)*sc;}
    for(let j=1;j<=ny;j++)for(let i=1;i<=nx;i++){const q=i+j*NX;u[q]=amp*.5*(psi[q+NX]-psi[q-NX]);v[q]=-amp*.5*(psi[q+1]-psi[q-1]);}
    setBnd(1,u);setBnd(2,v);}

  const drops=[],emit=[],tines=[];
  if(style==='ink in water'){
    /* drops released over the first third of the run, sinking (dense) with an entry impulse */
    const off=ri(0,cols.length-1);
    for(let k=0;k<nSrc;k++)drops.push({t:Math.round(k*steps*.3/nSrc)+ri(0,3),x:rr(0,1)*nx,y:rr(.04,.3)*ny,
      r:rr(.022,.045)*nmax,q:Q[(off+k)%Q.length],imp:rr(1.2,2.2),lat:rr(-.5,.5),amt:rr(1,1.6)});
  } else if(smoke){
    /* hot, buoyant emitters near the floor, wobbling sideways */
    const off=ri(0,cols.length-1);
    for(let k=0;k<nSrc;k++)emit.push({t0:ri(0,Math.round(steps*.2)),t1:Math.round(steps*rr(.6,.85)),x:((k+.5)/nSrc+rr(-.3,.3)/nSrc)*nx,y:rr(.8,.95)*ny,
      r:rr(.012,.022)*nmax,q:Q[(off+k)%Q.length],w:rr(.05,.16),ph:rr(0,6.283),a:rr(.15,.45)});
  } else {
    /* marbling: thin colour bands (periodic in x) with noisy edges ... */
    const sd=ri(0,99999),nb=ri(7,15),order=[],wa=rr(0,.025),wf=ri(1,3),wp=rr(0,6.283),vert=rng()<.35;
    let last=-1;for(let i=0;i<nb;i++){let c=ri(0,Q.length-1);if(c===last&&Q.length>1)c=(c+1)%Q.length;order.push(Q[c]);last=c;}
    const edges=[],bh=[];let tot=0;for(let i=0;i<nb;i++){const h=rr(.4,1.6);bh.push(h);tot+=h;}
    let acc=0;for(let i=0;i<nb;i++){acc+=bh[i]/tot;edges.push(acc);}
    for(let j=0;j<dh;j++)for(let i=0;i<dw;i++){
      const fx=i/dw,fy=j/dh,ang=fx*6.2832,nz=fbm(1.2*Math.cos(ang)+5,1.2*Math.sin(ang)+fy*3,sd)-.5;
      let yy=vert?fx+.05*nz+wa*Math.sin(fy*6.283*wf+wp):fy+.05*nz+wa*Math.sin(ang*wf+wp);
      if(vert)yy-=Math.floor(yy);
      let n=0;while(n<nb-1&&yy>edges[n])n++;
      const k=j*dw+i,q=order[n];C[0][k]=q[0];C[1][k]=q[1];C[2][k]=q[2];}
    /* ... then drops of concentric rings that push the paint outward (s -> sqrt(s^2+r^2)) */
    const nd=nSrc*2+ri(0,2);
    for(let d=0;d<nd;d++){
      const cx=rr(0,1)*dw,cy=rr(.06,.94)*dh,rings=ri(1,4);let R=0;
      for(let rg=0;rg<rings;rg++){
        const dr=rr(.02,.05)*Math.max(dw,dh),q=Q[ri(0,Q.length-1)];R=Math.sqrt(R*R+dr*dr);
        for(let c=0;c<3;c++)Hh[c].set(C[c]);
        const lim=16*(R+2*dr)*(R+2*dr),dr2=dr*dr;
        for(let j=0;j<dh;j++)for(let i=0;i<dw;i++){
          let dx=i+.5-cx;dx-=dw*Math.round(dx/dw);const dy=j+.5-cy,s2=dx*dx+dy*dy;if(s2>lim)continue;const k=j*dw+i;
          if(s2<=dr2){const e=Math.sqrt(s2)/dr,g=e>.85?1-(e-.85)/.15*.5:1;for(let c=0;c<3;c++)C[c][k]=q[c]*g+Hh[c][k]*(1-g);continue;}
          const f=Math.sqrt(s2-dr2)/Math.sqrt(s2);
          let X=cx+dx*f-.5,Y=cy+dy*f-.5;X-=Math.floor(X/dw)*dw;Y=Y<0?0:Y>dh-1.001?dh-1.001:Y;
          const x0=X|0,x1=x0+1<dw?x0+1:0,y0=Y|0,tx=X-x0,ty=Y-y0,a=y0*dw;
          for(let c=0;c<3;c++){const h=Hh[c];C[c][k]=(h[a+x0]*(1-tx)+h[a+x1]*tx)*(1-ty)+(h[a+dw+x0]*(1-tx)+h[a+dw+x1]*tx)*ty;}
        }
      }
    }
    /* stirring: comb passes (the first goes across the bands), then an optional meandering stylus */
    const passes=ri(1,2),swirl=rng()<.6,seg=swirl?passes+.8:passes;
    let across=!vert;
    for(let ps=0;ps<passes;ps++){
      const t0=Math.round(ps/seg*steps*.92),t1=Math.round((ps+.85)/seg*steps*.92),dir=rng()<.5?1:-1,nt=ri(6,16),ph=rng()<.5?.5:0,wob=rng()<.4?rr(.01,.04):0;
      for(let t=0;t<nt;t++)tines.push({t0,t1,move:across?'v':'h',dir,pos:(t+.5+ph*.5)/nt,wob,wf:rr(2,5)});
      if(rng()<.6)across=!across;
    }
    if(swirl){const t0=Math.round(passes/seg*steps*.92),t1=Math.round(steps*.92);
      for(let s=0,ns=ri(1,2);s<ns;s++)tines.push({t0,t1,move:'s',cx:rr(.3,.7),cy:rr(.3,.7),rx:rr(.15,.32),ry:rr(.15,.32),f1:rr(.7,1.8),f2:rr(.7,1.8),ph:rr(0,6.283)});}
  }

  const eps=marb?vort*.004:vort*.03,nu=marb?.6+visc*3:visc*.3,pit=Math.max(6,Math.min(13,Math.round(10*G/128)));
  const g=smoke?-.38*buoy:.18*buoy,fade=smoke?.9995:1,rfade=smoke?.997:1;
  for(let st=0;st<steps;st++){
    /* ---- sources & forces ---- */
    for(const d of drops)if(d.t===st){
      splatD(d.x,d.y,d.r,d.amt,d.q,.3);splatC(rho,d.x,d.y,d.r,d.amt);
      splatC(v,d.x,d.y,d.r,d.imp);splatC(u,d.x,d.y,d.r,d.lat);
    }
    for(const e of emit)if(st>=e.t0&&st<=e.t1){
      const wx=e.x+Math.sin(st*e.w+e.ph)*e.r*1.5;
      splatD(wx,e.y,e.r,.08,e.q,.4);splatC(rho,wx,e.y,e.r,.12);
      splatC(v,wx,e.y,e.r,-.6);splatC(u,wx,e.y,e.r,Math.sin(st*e.w*1.7+e.ph)*e.a*.3);
    }
    for(const tn of tines)if(st>=tn.t0&&st<=tn.t1){
      const T=Math.max(1,tn.t1-tn.t0),f=(st-tn.t0)/T;
      if(tn.move==='s'){
        const a=f*6.283*tn.f1+tn.ph,b=f*6.283*tn.f2,cx=(tn.cx+tn.rx*Math.sin(a))*nx,cy=(tn.cy+tn.ry*Math.sin(b))*ny;
        drag(cx,cy,1.4,tn.rx*nx*6.283*tn.f1*Math.cos(a)/T,tn.ry*ny*6.283*tn.f2*Math.cos(b)/T,.85);
      } else if(tn.move==='h'){
        /* horizontal tines sweep exactly one period of the wrapped tank */
        drag(tn.dir>0?f*nx:(1-f)*nx,(tn.pos+tn.wob*Math.sin(f*6.283*tn.wf))*ny,1.2,nx/T*tn.dir,0,.85);
      } else {
        const span=ny*1.12,along=tn.dir>0?-.06*ny+f*span:1.06*ny-f*span;
        drag((tn.pos+tn.wob*Math.sin(f*6.283*tn.wf))*nx,along,1.2,0,span/T*tn.dir,.85);
      }
    }
    if(g!==0&&!marb)for(let j=1;j<=ny;j++){let q=j*NX+1;for(let i=1;i<=nx;i++,q++)v[q]+=g*rho[q];}
    /* ---- vorticity confinement ---- */
    if(eps>0){
      for(let j=1;j<=ny;j++){let q=j*NX+1;for(let i=1;i<=nx;i++,q++)cu[q]=.5*((v[q+1]-v[q-1])-(u[q+NX]-u[q-NX]));}
      setBnd(0,cu);
      for(let j=2;j<ny;j++){let q=j*NX+1;for(let i=1;i<=nx;i++,q++){
        const gx=.5*(Math.abs(cu[q+1])-Math.abs(cu[q-1])),gy=.5*(Math.abs(cu[q+NX])-Math.abs(cu[q-NX])),l=Math.sqrt(gx*gx+gy*gy)+1e-6,w=cu[q];
        u[q]+=eps*(gy/l)*w;v[q]-=eps*(gx/l)*w;}}
    }
    /* ---- velocity: diffuse (implicit), self-advect, project ---- */
    setBnd(1,u);setBnd(2,v);
    if(nu>1e-4){u0.set(u);v0.set(v);linSolve(1,u,u0,nu,1+4*nu,4,1);linSolve(2,v,v0,nu,1+4*nu,4,1);}
    u0.set(u);v0.set(v);advect(1,u,u0,u0,v0);advect(2,v,v0,u0,v0);
    project(pit);
    if(!marb)advectMC(rho,rfade);
    /* ---- dye on the fine grid ---- */
    liftVel(u,NX,NY,dw,dh,fu,ltmp,lix,lwx,liy,lwy,1/sx);
    liftVel(v,NX,NY,dw,dh,fv,ltmp,lix,lwx,liy,lwy,1/sy);
    dyeAdvect(C,Hh,Bb,fu,fv,bx,by,dw,dh,fade);
    const t=C;C=Bb;Bb=t;
    if(st%10===0)prog(5+st/steps*80);
  }

  /* ---- render: bicubic upsample, then Beer-Lambert (pigment), emission (glow) or opaque paint ---- */
  const R0=upsample(C[0],dw,dh,W,H,'x'),R1=upsample(C[1],dw,dh,W,H,'x'),R2=upsample(C[2],dw,dh,W,H,'x');
  const img=ctx.createImageData(W,H),o=img.data,nq=Q.length;
  const kk=dens*(pigment?.9:2),br=bg[0],bgg=bg[1],bb=bg[2],sb=255-br,sg=255-bgg,sbb=255-bb,cover=.55+.45*Math.min(1,dens);
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){
    const i=y*W+x;let e0=R0[i]>0?R0[i]:0,e1=R1[i]>0?R1[i]:0,e2=R2[i]>0?R2[i]:0,vein=0;
    if(marb){
      /* marbled paint has crisp edges: sharpen the mix between the two nearest paints */
      let a=0,b=0,da=1e9,db=1e9;
      for(let n=0;n<nq;n++){const q=Q[n],d=(e0-q[0])*(e0-q[0])+(e1-q[1])*(e1-q[1])+(e2-q[2])*(e2-q[2]);if(d<da){db=da;b=a;da=d;a=n;}else if(d<db){db=d;b=n;}}
      const qa=Q[a],qb=Q[b],l2=(qb[0]-qa[0])**2+(qb[1]-qa[1])**2+(qb[2]-qa[2])**2;
      if(l2>1e-6){
        const t=((e0-qa[0])*(qb[0]-qa[0])+(e1-qa[1])*(qb[1]-qa[1])+(e2-qa[2])*(qb[2]-qa[2]))/l2,ts=sstep(.32,.68,t);
        const res=Math.sqrt(Math.max(0,da-t*t*l2)),k=Math.min(1,res*3);
        e0=(qa[0]+(qb[0]-qa[0])*ts)*(1-k)+e0*k;e1=(qa[1]+(qb[1]-qa[1])*ts)*(1-k)+e1*k;e2=(qa[2]+(qb[2]-qa[2])*ts)*(1-k)+e2*k;
        vein=Math.exp(-(t-.5)*(t-.5)*40)*(t>0&&t<1?1:0);
      }
    }
    let r,gg,b;
    if(pigment&&!darkBg){r=br*Math.exp(-kk*e0);gg=bgg*Math.exp(-kk*e1);b=bb*Math.exp(-kk*e2);}
    else if(pigment){
      /* pigment chosen over a dark ground: show the ink as it would look on white,
         laid over the ground with its own coverage */
      const t0=Math.exp(-kk*e0),t1=Math.exp(-kk*e1),t2=Math.exp(-kk*e2),al=1-(t0+t1+t2)/3;
      r=br+(255*t0-br)*al;gg=bgg+(255*t1-bgg)*al;b=bb+(255*t2-bb)*al;}
    else if(marb){r=255*e0*cover+br*(1-cover);gg=255*e1*cover+bgg*(1-cover);b=255*e2*cover+bb*(1-cover);}
    else if(darkBg){r=br+sb*(1-Math.exp(-kk*e0));gg=bgg+sg*(1-Math.exp(-kk*e1));b=bb+sbb*(1-Math.exp(-kk*e2));}
    else{
      /* glow chosen over a light ground: the dye's colour laid over it by its strength */
      const a0=1-Math.exp(-kk*e0),a1=1-Math.exp(-kk*e1),a2=1-Math.exp(-kk*e2),am=Math.max(a0,a1,a2);
      r=br*(1-am)+255*a0;gg=bgg*(1-am)+255*a1;b=bb*(1-am)+255*a2;}
    if(vein>0){const f=1-.22*vein;r*=f;gg*=f;b*=f;}
    const n=(rng()-.5)*3,q=i*4;o[q]=r+n;o[q+1]=gg+n;o[q+2]=b+n;o[q+3]=255;
  }
  blit(img,W,H);
  info(`Fluid ${style}: ${nx}×${ny} solver, ${dw}×${dh} dye, ${steps} steps`);
}

/* ════════════════════════ 2. DRYING CRACKS ════════════════════════ */
/* Shrinkage cracks grown one at a time on a sim grid. Each new crack starts at
   the flaw farthest from existing cracks (largest unrelieved plate, read from a
   chamfer distance transform), runs both ways along the plate's shortest chord,
   wanders, turns to meet older cracks at right angles and stops on contact
   (T-junctions). Width follows the plate size it relieved: early cracks are wide
   and deep, later ones fine. Bark runs the same process in a vertically
   compressed space, so plates come out long and junctions oblique. */
function chamferWin(dt,Sx,Sy,x0,y0,x1,y1){
  const D2=1.41421;
  x0=Math.max(0,x0);y0=Math.max(0,y0);x1=Math.min(Sx-1,x1);y1=Math.min(Sy-1,y1);
  for(let y=y0;y<=y1;y++){let i=y*Sx+x0;for(let x=x0;x<=x1;x++,i++){
    let d=dt[i],e;
    if(x>0){e=dt[i-1]+1;if(e<d)d=e;if(y>0){e=dt[i-Sx-1]+D2;if(e<d)d=e;}}
    if(y>0){e=dt[i-Sx]+1;if(e<d)d=e;if(x<Sx-1){e=dt[i-Sx+1]+D2;if(e<d)d=e;}}
    dt[i]=d;}}
  for(let y=y1;y>=y0;y--){let i=y*Sx+x1;for(let x=x1;x>=x0;x--,i--){
    let d=dt[i],e;
    if(x<Sx-1){e=dt[i+1]+1;if(e<d)d=e;if(y<Sy-1){e=dt[i+Sx+1]+D2;if(e<d)d=e;}}
    if(y<Sy-1){e=dt[i+Sx]+1;if(e<d)d=e;if(x>0){e=dt[i+Sx-1]+D2;if(e<d)d=e;}}
    dt[i]=d;}}
}
function crack_network(W,H,p){
  const style=sel('cr_s',['mud','glaze crazing','bark']);
  const bark=style==='bark',glaze=style==='glaze crazing';
  const plateP=num('cr_p',70),wMax=num('cr_w',5),wander=num('cr_c',.4),branchP=num('cr_b',.25),depth=num('cr_d',1),elong=num('cr_e',0),hier=num('cr_g',.6);
  const cmode=sel('cr_m',['natural','palette']);
  paintBg(p,W,H);
  const K=Math.max(W,H)/1200,cs=3*K;
  const A=(bark?3.6:1)*(1+2*elong);                    /* vertical compression of crack space */
  const Sx=Math.max(40,Math.round(W/cs)),Sy=Math.max(12,Math.round(H/(cs*A))),N=Sx*Sy,csx=W/Sx,csy=H/Sy;
  const plate=plateP*K/cs*(glaze?.8:1);                 /* target plate size in sim cells */
  const wand=wander*(glaze?.8:bark?.8:1);
  const occ=new Int32Array(N),stamp=new Int32Array(N),dt=new Float32Array(N);
  /* image borders act like cracks lying a little outside the frame */
  const margin=plate*.45;
  for(let y=0;y<Sy;y++)for(let x=0;x<Sx;x++)dt[y*Sx+x]=Math.min(x+.5,Sx-x-.5,y+.5,Sy-y-.5)+margin;
  const cracks=[];let stampN=0;
  const inside=(x,y)=>x>=0&&y>=0&&x<Sx&&y<Sy;
  const rayLen=(x,y,dx,dy)=>{let t=0;for(let it=0;it<400;it++){const px=x+dx*t,py=y+dy*t;if(!inside(px,py))return t+margin;const d=dt[(py|0)*Sx+(px|0)];if(d<1)return t;t+=Math.max(.7,d*.85);}return t;};
  const stopD=Math.max(1.6,plate*.5);
  /* a crack tip blocked by an existing crack cell? (own recent cells and cells
     near its own start or its parent junction are ignored) */
  const blocked=(cx,cy,id,par,sx0,sy0,now)=>{
    if(cx<0||cy<0||cx>=Sx||cy>=Sy)return false;
    const c=occ[cy*Sx+cx];if(c===0)return false;
    const near=(cx-sx0)*(cx-sx0)+(cy-sy0)*(cy-sy0)<9;
    if(c===id+1)return !near&&stamp[cy*Sx+cx]<now-10;
    if(c===par+1&&near)return false;
    return true;
  };
  const pending=[];let cur=[];
  /* grow one direction; returns flat [x,y,...] polyline in sim coords */
  const grow=(x,y,dir,id,par,steer)=>{
    const pts=[x,y];let px=x,py=y,curv=0;
    for(let st=0;st<Sx*4;st++){
      curv=curv*.85+gauss()*wand*.045;dir+=curv;
      const ix=px|0,iy=py|0,ci=iy*Sx+ix,d=dt[ci];
      if(d<steer&&ix>0&&iy>0&&ix<Sx-1&&iy<Sy-1){
        const gx=dt[ci+1]-dt[ci-1],gy=dt[ci+Sx]-dt[ci-Sx],gl=Math.sqrt(gx*gx+gy*gy);
        if(gl>1e-3){let da=Math.atan2(-gy,-gx)-dir;da-=6.2832*Math.round(da/6.2832);
          if(Math.abs(da)<1.45)dir+=da*(1-d/steer)*.3;}
      }
      const nx=px+Math.cos(dir)*.8,ny=py+Math.sin(dir)*.8;
      if(!inside(nx,ny)){pts.push(nx,ny);break;}
      const ax=px|0,ay=py|0,bx2=nx|0,by2=ny|0;
      let hit=-1,hx=0,hy=0;
      if(bx2!==ax||by2!==ay){
        const now=stampN;
        if(blocked(bx2,by2,id,par,x,y,now)){hit=1;hx=bx2;hy=by2;}
        else if(bx2!==ax&&by2!==ay){
          if(blocked(bx2,ay,id,par,x,y,now)){hit=1;hx=bx2;hy=ay;}
          else if(blocked(ax,by2,id,par,x,y,now)){hit=1;hx=ax;hy=by2;}
        }
      }
      if(hit>0){pts.push(hx+.5,hy+.5);break;}
      const k=by2*Sx+bx2;if(occ[k]===0){occ[k]=id+1;stamp[k]=++stampN;cur.push(k);}
      if(bx2!==ax&&by2!==ay){const k2=ay*Sx+bx2;if(occ[k2]===0){occ[k2]=id+1;stamp[k2]=++stampN;cur.push(k2);}}
      pts.push(nx,ny);px=nx;py=ny;
      if(branchP>0&&st>5&&rng()<branchP*.01)pending.push({x:px,y:py,dir:dir+(rng()<.5?-1:1)*rr(.7,1.25),par:id});
    }
    return pts;
  };
  const finish=(pts,id,w,d0)=>{
    let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;
    for(let i=0;i<pts.length;i+=2){const cx=Math.min(Sx-1,Math.max(0,pts[i]|0)),cy=Math.min(Sy-1,Math.max(0,pts[i+1]|0));dt[cy*Sx+cx]=0;
      if(occ[cy*Sx+cx]===0){occ[cy*Sx+cx]=id+1;stamp[cy*Sx+cx]=++stampN;cur.push(cy*Sx+cx);}
      if(cx<x0)x0=cx;if(cx>x1)x1=cx;if(cy<y0)y0=cy;if(cy>y1)y1=cy;}
    for(const k of cur)dt[k]=0;cur=[];
    const m=Math.ceil(d0*1.6)+3;chamferWin(dt,Sx,Sy,x0-m,y0-m,x1+m,y1+m);
    cracks.push({pts,w,id});
  };
  let d0=0,guard=0;const wMin=.5*K;
  while(guard++<4000){
    let sx0,sy0,dir,par=-1,ds,w,flaw=-1;
    if(pending.length){
      const b=pending.pop();sx0=b.x;sy0=b.y;dir=b.dir;par=b.par;
      const pc=cracks.find(c=>c.id===par);w=(pc?pc.w:wMin)*.72;ds=dt[Math.min(Sy-1,sy0|0)*Sx+Math.min(Sx-1,sx0|0)]||plate*.5;
      if(w<wMin*.7)continue;
    } else {
      let best=-1,bi=-1;
      for(let k=0;k<64;k++){const i=ri(0,N-1);if(occ[i])continue;const s=dt[i]*(.75+.5*rng());if(s>best){best=s;bi=i;}}
      if(bi<0||dt[bi]<stopD){bi=-1;let mx=stopD;for(let i=0;i<N;i++)if(!occ[i]&&dt[i]>mx){mx=dt[i];bi=i;}}
      if(bi<0)break;
      sx0=bi%Sx+rng();sy0=(bi/Sx|0)+rng();ds=dt[bi];flaw=bi;
      if(!d0)d0=ds;
      /* run along the shortest chord through the flaw (splits the plate across) */
      let bl=1e9;dir=0;
      for(let a=0;a<18;a++){const th=a*Math.PI/18,c=Math.cos(th),s=Math.sin(th);
        const L=(rayLen(sx0,sy0,c,s)+rayLen(sx0,sy0,-c,-s))*(1+.3*rng());if(L<bl){bl=L;dir=th;}}
      /* early cracks in a still-open field have no preferred direction */
      const open=Math.min(1,ds/d0);
      dir+=gauss()*(wand*.25+(glaze?.5:.25)*open*open);
      const hh=Math.min(1,bark?hier+.25:glaze?hier+.25:hier);
      w=Math.max(wMin,wMax*K*(glaze?.5:bark?1.7:1)*(1-hh+hh*Math.pow(open,bark?1.8:1.3)));
    }
    const id=cracks.length,steer=Math.max(3,Math.min(14,ds*.7));
    const a=grow(sx0,sy0,dir,id,par,steer);
    let pts=a;
    if(par<0){const b=grow(sx0,sy0,dir+Math.PI,id,par,steer);pts=[];for(let i=b.length-2;i>=2;i-=2)pts.push(b[i],b[i+1]);for(let i=0;i<a.length;i++)pts.push(a[i]);}
    if(pts.length<4){for(const k of cur){occ[k]=0;}cur=[];if(flaw>=0)dt[flaw]=0;continue;}   /* never retry a dead flaw */
    finish(pts,id,w,ds);
    if((cracks.length&15)===0)prog(5+Math.min(45,cracks.length/4));
  }
  prog(50);

  /* ---- signed distance to crack walls at full resolution ---- */
  const NP=W*H,SD=new Float32Array(NP).fill(1e6),HW=new Float32Array(NP),REL=new Float32Array(NP);
  const curlW=glaze?3.5*K:bark?Math.max(8*K,plateP*K*.28):Math.max(5*K,Math.min(16*K,plateP*K*.14));
  const nsd=ri(0,99999);
  for(const c of cracks){
    const P=c.pts,n=P.length/2;
    /* screen-space points (sim cell (i,j) spans [i,i+1) x [j,j+1)) and noisy width profile */
    let prevX=P[0]*csx,prevY=P[1]*csy,prevW=c.w*(.7+.6*vn(0,c.id*7.1,nsd));
    for(let k=1;k<n;k++){
      if(k<n-1&&(k%3)!==0)continue;   /* merge short steps into ~2.4-cell segments */
      const X=P[2*k]*csx,Y=P[2*k+1]*csy,wv=c.w*(.7+.6*vn(k*.12,c.id*7.1,nsd));
      const R=Math.max(prevW,wv)+Math.max(curlW*3,10*K)+2,bx0=Math.max(0,Math.floor(Math.min(prevX,X)-R)),bx1=Math.min(W-1,Math.ceil(Math.max(prevX,X)+R)),by0=Math.max(0,Math.floor(Math.min(prevY,Y)-R)),by1=Math.min(H-1,Math.ceil(Math.max(prevY,Y)+R));
      const ex=X-prevX,ey=Y-prevY,el=ex*ex+ey*ey||1e-6;
      /* relief of this crack: curled-up rim (mud) or valley depth (bark), max over cracks keeps it continuous */
      const Rc=glaze?0:Math.min(.5*(prevW+wv),9*K)*(bark?2.2:1.5)*depth,cut=curlW*3,icw=1/curlW;
      for(let y=by0;y<=by1;y++){let o=y*W+bx0;for(let x=bx0;x<=bx1;x++,o++){
        const qx=x+.5-prevX,qy=y+.5-prevY;let t=(qx*ex+qy*ey)/el;t=t<0?0:t>1?1:t;
        const dx=qx-t*ex,dy=qy-t*ey,hw=prevW+(wv-prevW)*t,s=Math.sqrt(dx*dx+dy*dy)-hw;
        if(s<SD[o]){SD[o]=s;HW[o]=hw;}
        if(Rc>0&&s<cut){const z=(s>0?s:0)*icw,e=Rc/(1+z*(1+z*(.5+z*.1667)));if(e>REL[o])REL[o]=e;}}}
      prevX=X;prevY=Y;prevW=wv;
    }
  }
  prog(70);
  /* ---- plates: connected regions of the sim grid, each with its own tone ---- */
  const lab=new Int32Array(N),q=new Int32Array(N);let nl=0;const tone=[0];
  for(let s=0;s<N;s++){if(occ[s]||lab[s])continue;nl++;tone.push(rng());let h=0,t=0;q[t++]=s;lab[s]=nl;
    while(h<t){const c=q[h++],x=c%Sx;
      if(x>0&&!occ[c-1]&&!lab[c-1]){lab[c-1]=nl;q[t++]=c-1;}
      if(x<Sx-1&&!occ[c+1]&&!lab[c+1]){lab[c+1]=nl;q[t++]=c+1;}
      if(c>=Sx&&!occ[c-Sx]&&!lab[c-Sx]){lab[c-Sx]=nl;q[t++]=c-Sx;}
      if(c<N-Sx&&!occ[c+Sx]&&!lab[c+Sx]){lab[c+Sx]=nl;q[t++]=c+Sx;}}}

  /* ---- height field: rounded plate relief (blurred), sharp crack trenches, surface grain ---- */
  const TN=256,T1=noiseTex(TN,8,4),T2=noiseTex(TN,32,3);
  const Hf=new Float32Array(NP),toneF=new Float32Array(NP);
  const ts=TN/(420*K);
  if(!glaze){
    for(let o=0;o<NP;o++)Hf[o]=bark?-REL[o]:REL[o];
    const r=Math.max(1,Math.round(bark?3*K:1.5*K));boxBlur(Hf,W,H,r,false,Hf);boxBlur(Hf,W,H,r,false,Hf);
  }
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){
    const o=y*W+x,s=SD[o],hw=HW[o];
    let h=Hf[o];
    if(s<0)h-=hw*(1.2+1.6*depth)*Math.sqrt(Math.min(1,-s/(hw+.3)));
    /* surface texture (bark is fibrous: stretched along the grain) */
    const tx=bark?x*ts*3:x*ts,ty=bark?y*ts*.3:y*ts;
    h+=(tex(T2,TN,tx*4,ty*4)-.5)*(glaze?.15:bark?3:1.6)*K+(tex(T1,TN,tx,ty)-.5)*(glaze?.6:2)*K;
    Hf[o]=h;
    /* plate tone: plate id under the pixel (pushed off the crack along the SD gradient) */
    let L=0;
    if(s>=0){
      let sx=x/csx|0,sy=y/csy|0;
      if(occ[sy*Sx+sx]&&x>0&&y>0&&x<W-1&&y<H-1){
        const gx=SD[o+1]-SD[o-1],gy=SD[o+W]-SD[o-W],gl=Math.sqrt(gx*gx+gy*gy)||1;
        for(let k=1;k<=3&&occ[sy*Sx+sx];k++){sx=Math.min(Sx-1,Math.max(0,(x+gx/gl*csx*.8*k)/csx|0));sy=Math.min(Sy-1,Math.max(0,(y+gy/gl*csy*.8*k)/csy|0));}
      }
      L=lab[sy*Sx+sx];
    }
    toneF[o]=L?tone[L]:.5;
  }
  prog(85);

  /* ---- shade ---- */
  const bgc=hex(p.bg),pl=palByLum(p);
  let base,base2,deep,stain;
  if(cmode==='palette'){
    base=pl[Math.max(0,pl.length-2)];base2=pl[Math.max(0,pl.length-4)];deep=pl[0].map((c,i)=>c*.5+bgc[i]*.5);stain=pl[0];
  } else if(glaze){base=[228,222,204];base2=[206,214,196];deep=[52,40,32];stain=[70,52,40];}
  else if(bark){base=[132,116,98];base2=[96,84,72];deep=[46,36,28];stain=[50,40,32];}
  else{base=[166,128,92];base2=[128,96,66];deep=[48,34,24];stain=[60,44,30];}
  const Lx=-.5,Ly=-.62,Lz=.6,img=ctx.createImageData(W,H),out=img.data;
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){
    const o=y*W+x,s=SD[o],hw=HW[o];
    const xm=x>0?o-1:o,xp=x<W-1?o+1:o,ym=y>0?o-W:o,yp=y<H-1?o+W:o;
    const nx=-(Hf[xp]-Hf[xm])*.5,ny=-(Hf[yp]-Hf[ym])*.5,nl2=1/Math.sqrt(nx*nx+ny*ny+1);
    const dif=(nx*Lx+ny*Ly+Lz)*nl2,shade=1+(dif-Lz)*(glaze?.8:1.25);
    /* plate colour with per-plate tone and broad mottling */
    const m=tex(T1,TN,x*ts*.35+50,y*ts*.35+50),tn=toneF[o];
    const f=cl01(.25+.5*m+(tn-.5)*.45);
    let r=base[0]+(base2[0]-base[0])*f,g=base[1]+(base2[1]-base[1])*f,b=base[2]+(base2[2]-base[2])*f;
    const lift=bark?cl01(1+Hf[o]/(9*K*2.2*depth+1))*.2-.1:0;
    r*=shade*(1+lift);g*=shade*(1+lift);b*=shade*(1+lift);
    if(glaze&&s>=0){
      /* stain seeped into the glaze beside each crack, plus a soft broad sheen */
      const a=Math.exp(-s/curlW)*.45*Math.min(1,hw/(1.2*K));r+=(stain[0]-r)*a;g+=(stain[1]-g)*a;b+=(stain[2]-b)*a;
      const sh=Math.exp(-((x/W-.3)*(x/W-.3)+(y/H-.25)*(y/H-.25))*6)*22;r+=sh;g+=sh;b+=sh;
    } else if(!glaze&&s>=0&&s<curlW*2){
      /* plate edges are a touch lighter (dried first), shadowed on the far side */
      const e=Math.exp(-s/(curlW*.6))*.08;r*=1+e;g*=1+e;b*=1+e;
    }
    /* crack interior: darker with depth, anti-aliased edge */
    const cov=cl01(.5-s);
    if(cov>0){
      const dd=s<0?Math.min(1,-s/(hw+.3)):0,dk=.55+.45*dd;
      const cr=deep[0]*(1.3-.6*dk),cg=deep[1]*(1.3-.6*dk),cb=deep[2]*(1.3-.6*dk);
      r+=(cr*Math.max(.6,shade)-r)*cov;g+=(cg*Math.max(.6,shade)-g)*cov;b+=(cb*Math.max(.6,shade)-b)*cov;
    }
    const n=(rng()-.5)*(glaze?4:9),k=o*4;out[k]=r+n;out[k+1]=g+n;out[k+2]=b+n;out[k+3]=255;
  }
  blit(img,W,H);
  info(`Drying cracks (${style}): ${cracks.length} cracks, ${nl} plates`);
}

/* ════════════════════════ 3. FROST / DENDRITES — Kobayashi phase field ════════════════════════ */
/* Kobayashi (1993): tau dphi/dt = -d/dx(e e' phi_y) + d/dy(e e' phi_x) + e^2 lap(phi)
   + phi(1-phi)(phi - 1/2 + m(T) + a*chi),  dT/dt = lap(T) + K dphi/dt,
   e = eb(1 + delta cos(j(theta - theta0))), m = alpha/pi atan(gamma(Teq - T)).
   cos/sin(j theta) come from (grad phi / |grad phi|)^j, so no trig per cell; each
   crystal (nearest seed) has its own orientation theta0. Only the active box
   around the growing crystals is updated. */
/* one explicit Kobayashi step over the active window [x0,x1]x[y0,y1] (Neumann edges) */
function kobStep(ph,T,ph2,T2,E2,P,Q,C0,S0,age,mL,LT,nx,ny,x0,x1,y0,y1,J,eb,ebd,ebjd,i2dx,idx2,dt,dtt,Kl,noiseA,tnow){
  /* pass 1: anisotropic coefficients from the phase gradient */
  const e0=eb*eb,lt4=LT/4;
  for(let y=y0;y<=y1;y++){const ym=y>0?-nx:0,yp=y<ny-1?nx:0;
    for(let x=x0,k=y*nx+x0;x<=x1;x++,k++){
      const gx=(ph[x<nx-1?k+1:k]-ph[x>0?k-1:k])*i2dx,gy=(ph[k+yp]-ph[k+ym])*i2dx,g2=gx*gx+gy*gy;
      if(g2<1e-8){E2[k]=e0;P[k]=0;Q[k]=0;continue;}
      const il=1/Math.sqrt(g2),cx=gx*il,sy=gy*il;let cr=cx,ci=sy;
      for(let n=1;n<J;n++){const t=cr*cx-ci*sy;ci=cr*sy+ci*cx;cr=t;}
      const c=cr*C0[k]+ci*S0[k],s=ci*C0[k]-cr*S0[k];
      const e=eb+ebd*c,ep=-ebjd*s;E2[k]=e*e;P[k]=e*ep*gx;Q[k]=e*ep*gy;
    }}
  /* pass 2: phase and temperature update */
  for(let y=y0;y<=y1;y++){const ym=y>0?-nx:0,yp=y<ny-1?nx:0;
    for(let x=x0,k=y*nx+x0;x<=x1;x++,k++){
      const xm=x>0?-1:0,xp=x<nx-1?1:0,f=ph[k],t=T[k];
      const fl=ph[k+xm],fr=ph[k+xp],fu=ph[k+ym],fd=ph[k+yp];
      const lapT=(T[k+xm]+T[k+xp]+T[k+ym]+T[k+yp]-4*t)*idx2;
      const ff=f*(1-f);
      /* settled solid or untouched liquid: snap and skip the phase work */
      if(ff<1e-4){const dd=(fl>f?fl-f:f-fl)+(fr>f?fr-f:f-fr)+(fu>f?fu-f:f-fu)+(fd>f?fd-f:f-fd);if(dd<4e-4){ph2[k]=f<.5?0:1;T2[k]=t+dt*lapT;continue;}}
      const lap=(fl+fr+fu+fd-4*f)*idx2;
      const t1=(P[k+yp]-P[k+ym])*i2dx,t2=-(Q[k+xp]-Q[k+xm])*i2dx;
      let ti=(t+1)*lt4;ti=ti<0?0:ti>LT-1?LT-1:ti;const i0=ti|0,m=mL[i0]+(mL[i0+1]-mL[i0])*(ti-i0);
      const chi=ff>1e-4?noiseA*(rng()-.5):0;
      const dphi=dtt*(t1+t2+E2[k]*lap+ff*(f-.5+m+chi));
      let nf=f+dphi;nf=nf<0?0:nf>1?1:nf;
      ph2[k]=nf;T2[k]=t+dt*lapT+Kl*(nf-f);
      if(nf>=.5&&f<.5)age[k]=tnow;
    }}
}
function frost(W,H,p){
  const style=sel('fr_s',['snowflake','window frost','crystals']);
  const J=Math.max(2,Math.round(num('fr_j',6))),Kl=num('fr_k',1.6),noiseA=num('fr_n',.01);
  /* anisotropy as a fraction of the critical strength 1/(j^2-1), beyond which the
     surface stiffness turns negative and arms grow corners */
  const delta=num('fr_d',.7)/(J*J-1);
  /* several seeds meet sooner than one flake fills the frame, so they get fewer steps */
  const steps=Math.max(50,Math.round(num('fr_t',1400)*(sel('fr_s',['snowflake','window frost','crystals'])==='snowflake'?1:.72))),res=Math.round(num('fr_r',200)),nSeed=Math.max(1,Math.round(num('fr_c',4)));
  const cmode=sel('fr_m',['ice','palette','temperature']);
  paintBg(p,W,H);
  const M=Math.max(W,H),nx=Math.max(48,Math.round(res*W/M)),ny=Math.max(48,Math.round(res*H/M)),N=nx*ny;
  const dx=.04,dt=2.6e-4,tau=3e-4,eb=.01,alpha=.9,gamma=10,Teq=1;
  const idx2=1/(dx*dx),i2dx=1/(2*dx),dtt=dt/tau;
  let ph=new Float32Array(N),T=new Float32Array(N),ph2=new Float32Array(N),T2=new Float32Array(N);
  const E2=new Float32Array(N),P=new Float32Array(N),Q=new Float32Array(N),age=new Float32Array(N).fill(1);
  const C0=new Float32Array(N),S0=new Float32Array(N);
  /* m(T) lookup table over T in [-1, 3] */
  const LT=2048,mL=new Float32Array(LT+1);for(let i=0;i<=LT;i++){const t=-1+4*i/LT;mL[i]=alpha/Math.PI*Math.atan(gamma*(Teq-t));}
  /* seeds */
  const seeds=[];
  if(style==='snowflake')seeds.push({x:nx*rr(.46,.54),y:ny*rr(.46,.54),r:4,th:rr(0,6.283)});
  else if(style==='window frost'){
    const ne=nSeed*2+2;for(let k=0;k<ne;k++){const e=rng();
      if(e<.6)seeds.push({x:nx*rr(0,1),y:ny-1-rr(0,2),r:rr(2,4),th:rr(0,6.283)});
      else if(e<.8)seeds.push({x:rr(0,2),y:ny*rr(.35,1),r:rr(2,4),th:rr(0,6.283)});
      else seeds.push({x:nx-1-rr(0,2),y:ny*rr(.35,1),r:rr(2,4),th:rr(0,6.283)});}
    for(let k=0;k<Math.max(1,nSeed>>1);k++)seeds.push({x:nx*rr(.1,.9),y:ny*rr(.15,.7),r:2.5,th:rr(0,6.283)});
  } else for(let k=0;k<nSeed;k++)seeds.push({x:nx*rr(.06,.94),y:ny*rr(.06,.94),r:rr(2.5,4),th:rr(0,6.283)});
  for(let y=0;y<ny;y++)for(let x=0;x<nx;x++){
    let best=1e18,bs=0;
    for(let s=0;s<seeds.length;s++){const d=(x-seeds[s].x)**2+(y-seeds[s].y)**2;if(d<best){best=d;bs=s;}}
    const k=y*nx+x,s=seeds[bs];C0[k]=Math.cos(J*s.th);S0[k]=Math.sin(J*s.th);
    if(best<=s.r*s.r){ph[k]=1;age[k]=0;}
  }
  /* active window */
  let x0=0,x1=nx-1,y0=0,y1=ny-1;
  const box=()=>{let a=nx,b=-1,c=ny,d=-1;
    for(let y=0;y<ny;y++)for(let x=0;x<nx;x++){const k=y*nx+x;if(ph[k]>.002||T[k]>.002){if(x<a)a=x;if(x>b)b=x;if(y<c)c=y;if(y>d)d=y;}}
    const m=10;x0=Math.max(0,a-m);x1=Math.min(nx-1,b+m);y0=Math.max(0,c-m);y1=Math.min(ny-1,d+m);};
  box();
  const ebd=eb*delta,ebjd=eb*J*delta;
  let done=steps;
  for(let st=0;st<steps;st++){
    if(st%12===0)box();
    /* once ice covers more than ~55% of the pane further steps only thicken it */
    if(st%60===59){let c=0;for(let y=y0;y<=y1;y++)for(let x=x0,k=y*nx+x0;x<=x1;x++,k++)if(ph[k]>.5)c++;if(c>N*.55){done=st;break;}}
    kobStep(ph,T,ph2,T2,E2,P,Q,C0,S0,age,mL,LT,nx,ny,x0,x1,y0,y1,J,eb,ebd,ebjd,i2dx,idx2,dt,dtt,Kl,noiseA,st/steps);
    let s=ph;ph=ph2;ph2=s;s=T;T=T2;T2=s;
    if(st%40===0)prog(3+st/steps*72);
  }
  /* ---- render ---- */
  const bgc=hex(p.bg),dark=lumOf(bgc)<.5,pc=palCols(p);
  const Phi=upsample(ph,nx,ny,W,H),Ag=upsample(age,nx,ny,W,H);
  const b1=boxBlur(ph,nx,ny,2,false);boxBlur(b1,nx,ny,2,false,b1);const Bh=upsample(b1,nx,ny,W,H);
  const g1=boxBlur(ph,nx,ny,6,false);boxBlur(g1,nx,ny,6,false,g1);const Gl=upsample(g1,nx,ny,W,H);
  let Tf=null,TL=null,tmax=1e-6;
  if(cmode==='temperature'){for(let i=0;i<N;i++)if(T[i]>tmax)tmax=T[i];Tf=upsample(T,nx,ny,W,H);TL=ramp(pc,256);}
  const AL=ramp(cmode==='palette'?pc:dark?[[96,140,190],[150,192,230],[205,228,248],[240,248,255]]:[[30,58,92],[58,96,138],[100,142,180],[150,186,214]],256);
  const spec=dark?[255,255,255]:[250,252,255],scale=nx/W,top=AL.length-3;
  const img=ctx.createImageData(W,H),o=img.data;
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){
    const i=y*W+x;
    let r=bgc[0],g=bgc[1],b=bgc[2];
    if(Tf){const t=cl01(Tf[i]/tmax),q=(t*255|0)*3,a=.6*Math.sqrt(t);r+=(TL[q]-r)*a;g+=(TL[q+1]-g)*a;b+=(TL[q+2]-b)*a;}
    /* faint frost haze around the crystals */
    const hz=Math.min(1,(Gl[i]>0?Gl[i]:0)*1.3)*.2;
    r+=(AL[top]-r)*hz;g+=(AL[top+1]-g)*hz;b+=(AL[top+2]-b)*hz;
    const f=Phi[i],a=sstep(.4,.6,f);
    if(a>0){
      const xm=x>0?i-1:i,xp=x<W-1?i+1:i,ym=y>0?i-W:i,yp=y<H-1?i+W:i;
      /* relief from the smoothed phase: arm spines catch the light */
      const hx=(Bh[xp]-Bh[xm])/(scale*2),hy=(Bh[yp]-Bh[ym])/(scale*2),il=1/Math.sqrt((hx*hx+hy*hy)*.05+1);
      const nxv=-hx*.2236*il,nyv=-hy*.2236*il,nz=il,d=nxv*-.45+nyv*-.55+nz*.7;
      const sp=Math.pow(Math.max(0,2*d*nz-.7),14)*.8;
      const bh=Bh[i],rim=1-sstep(.5,.95,bh);
      const ag=cl01(Ag[i]),tq=cmode==='palette'?ag:cl01(.15+.45*ag+.45*rim),q=(tq*255|0)*3;
      const sh=.7+.35*(d-.7)/.3*.5+.4*rim;
      let cr=AL[q]*sh,cg=AL[q+1]*sh,cb=AL[q+2]*sh;
      cr+=(spec[0]-cr)*sp;cg+=(spec[1]-cg)*sp;cb+=(spec[2]-cb)*sp;
      /* thin ice is translucent: interiors let the backdrop through, rims are dense */
      const al=a*(.55+.45*rim)*(dark?1:.92);r+=(cr-r)*al;g+=(cg-g)*al;b+=(cb-b)*al;
      if(rng()<.004*a){const tw=.5+.5*rng();r+=(255-r)*tw;g+=(255-g)*tw;b+=(255-b)*tw;}
    }
    const n=(rng()-.5)*3,k=i*4;o[k]=r+n;o[k+1]=g+n;o[k+2]=b+n;o[k+3]=255;
  }
  blit(img,W,H);
  info(`Frost (${style}): ${nx}×${ny} phase field, ${done} steps, j=${J}`);
}

/* ════════════════════════ 4. LENIA ════════════════════════ */
/* radix-2 complex FFT of length n (in place on re/im), forward = exp(-2 pi i kn/n) */
function makeFFT(n){
  const lg=Math.round(Math.log2(n)),rev=new Int32Array(n),cs=new Float64Array(n>>1),sn=new Float64Array(n>>1);
  for(let i=0;i<n;i++){let r=0;for(let b=0;b<lg;b++)r|=((i>>b)&1)<<(lg-1-b);rev[i]=r;}
  for(let i=0;i<n>>1;i++){cs[i]=Math.cos(2*Math.PI*i/n);sn[i]=Math.sin(2*Math.PI*i/n);}
  return function(re,im,inv){
    for(let i=0;i<n;i++){const j=rev[i];if(j>i){let t=re[i];re[i]=re[j];re[j]=t;t=im[i];im[i]=im[j];im[j]=t;}}
    const sg=inv?1:-1;
    for(let size=2;size<=n;size<<=1){const half=size>>1,step=n/size;
      for(let i=0;i<n;i+=size)for(let j=0,k=0;j<half;j++,k+=step){
        const wr=cs[k],wi=sg*sn[k],a=i+j,b=a+half,tr=re[b]*wr-im[b]*wi,ti=re[b]*wi+im[b]*wr;
        re[b]=re[a]-tr;im[b]=im[a]-ti;re[a]+=tr;im[a]+=ti;}}
  };
}
/* Periodic convolution of a real n*n field with a fixed real kernel via FFT.
   Rows are transformed two at a time (packed as re/im), and only the n/2+1
   non-redundant columns of the half spectrum are transformed. */
function makeConv2(n){
  const fft=makeFFT(n),h=(n>>1)+1,Sre=new Float64Array(n*h),Sim=new Float64Array(n*h);
  const re=new Float64Array(n),im=new Float64Array(n),Kre=new Float64Array(n*h),Kim=new Float64Array(n*h);
  const fwd=(A)=>{
    for(let y=0;y<n;y+=2){
      const ra=y*n,rb=ra+n;for(let x=0;x<n;x++){re[x]=A[ra+x];im[x]=A[rb+x];}
      fft(re,im,false);
      for(let k=0;k<h;k++){const m=(n-k)&(n-1),zr=re[k],zi=im[k],nr=re[m],ni=im[m];
        Sre[y*h+k]=.5*(zr+nr);Sim[y*h+k]=.5*(zi-ni);Sre[(y+1)*h+k]=.5*(zi+ni);Sim[(y+1)*h+k]=-.5*(zr-nr);}
    }
    for(let k=0;k<h;k++){for(let y=0;y<n;y++){re[y]=Sre[y*h+k];im[y]=Sim[y*h+k];}fft(re,im,false);for(let y=0;y<n;y++){Sre[y*h+k]=re[y];Sim[y*h+k]=im[y];}}
  };
  const inv=(out)=>{
    for(let k=0;k<h;k++){for(let y=0;y<n;y++){re[y]=Sre[y*h+k];im[y]=Sim[y*h+k];}fft(re,im,true);for(let y=0;y<n;y++){Sre[y*h+k]=re[y];Sim[y*h+k]=im[y];}}
    const sc=1/(n*n);
    for(let y=0;y<n;y+=2){
      const a=y*h,b=a+h;
      for(let k=0;k<h;k++){const ar=Sre[a+k],ai=Sim[a+k],br=Sre[b+k],bi=Sim[b+k];re[k]=ar-bi;im[k]=ai+br;}
      for(let k=h;k<n;k++){const m=n-k,ar=Sre[a+m],ai=Sim[a+m],br=Sre[b+m],bi=Sim[b+m];re[k]=ar+bi;im[k]=br-ai;}
      fft(re,im,true);
      const ra=y*n,rb=ra+n;for(let x=0;x<n;x++){out[ra+x]=re[x]*sc;out[rb+x]=im[x]*sc;}
    }
  };
  return {
    setKernel(Kf){fwd(Kf);Kre.set(Sre);Kim.set(Sim);},
    conv(A,out){fwd(A);for(let i=0;i<n*h;i++){const r=Sre[i],m=Sim[i];Sre[i]=r*Kre[i]-m*Kim[i];Sim[i]=r*Kim[i]+m*Kre[i];}inv(out);}
  };
}
/* Lenia (Chan 2019): A <- clip(A + dt*G(K*A)), smooth ring kernel with 1-3 peaks,
   Gaussian growth G(u) = 2 exp(-(u-mu)^2 / 2 sigma^2) - 1, on a 256-cell torus. */
function lenia(W,H,p){
  const R=Math.max(3,num('le_r',18)),rings=Math.max(1,Math.min(3,Math.round(num('le_b',3)))),mu=num('le_m',.26),sig=Math.max(.001,num('le_sg',.03));
  const dt=num('le_dt',.1),steps=Math.max(1,Math.round(num('le_t',160))),nP=Math.max(1,Math.round(num('le_n',10))),trail=num('le_tr',.35);
  const cmode=sel('le_c',['palette','growth','glow']);
  paintBg(p,W,H);
  const n=256,NN=n*n;
  /* kernel: smooth exponential bumps on concentric shells */
  const betas=rings===1?[1]:rings===2?[1,.5]:[1,2/3,1/3];
  const Kf=new Float64Array(NN);let ks=0;
  const core=r=>r<=0||r>=1?0:Math.exp(4-1/(r*(1-r)));
  for(let y=-Math.ceil(R);y<=Math.ceil(R);y++)for(let x=-Math.ceil(R);x<=Math.ceil(R);x++){
    const r=Math.sqrt(x*x+y*y)/R;if(r>=1)continue;
    const br=r*rings,bi=Math.min(rings-1,br|0),v=betas[bi]*core(br-bi);
    Kf[((y+n)%n)*n+(x+n)%n]+=v;ks+=v;}
  for(let i=0;i<NN;i++)Kf[i]/=ks;
  const cv=makeConv2(n);cv.setKernel(Kf);
  /* initial soup: noisy patches about a kernel diameter across */
  const A=new Float64Array(NN),U=new Float64Array(NN),Tr=new Float32Array(NN),Gr=new Float32Array(NN);
  /* patches of smooth noise (blob scale ~R/2), not white noise, which mostly dissolves */
  const NZ=noiseTex(n,Math.max(4,Math.round(n/(R*.55))),2);
  const seedPatches=()=>{for(let k=0;k<nP;k++){
    const cx=ri(0,n-1),cy=ri(0,n-1),hw=Math.round(R*rr(.9,1.6)),hh=Math.round(R*rr(.9,1.6)),amp=rr(.75,1),ox=ri(0,n-1),oy=ri(0,n-1);
    for(let y=-hh;y<=hh;y++)for(let x=-hw;x<=hw;x++){const e=(x*x)/(hw*hw)+(y*y)/(hh*hh);if(e>1)continue;
      const v=amp*sstep(.3,.75,NZ[((oy+y+n)%n)*n+(ox+x+n)%n])*(1-e*e);
      const i=((cy+y+n)%n)*n+(cx+x+n)%n;if(v>A[i])A[i]=v;}}};
  seedPatches();
  const i2s=1/(2*sig*sig);let reseeds=0,snap=null,mass=0;
  for(let st=0;st<steps;st++){
    cv.conv(A,U);
    mass=0;
    for(let i=0;i<NN;i++){const d=U[i]-mu,g=2*Math.exp(-d*d*i2s)-1;let a=A[i]+dt*g;a=a<0?0:a>1?1:a;A[i]=a;Gr[i]=g;mass+=a;
      Tr[i]=Tr[i]*(1-.04)+a*.04;}
    /* a soup that died out is re-seeded (at most twice) so the frame is never empty */
    if(mass<NN*1e-4&&reseeds<2&&st<steps*.7){reseeds++;seedPatches();}
    if(st%10===0&&mass>NN*1e-3){if(!snap)snap=new Float64Array(NN);snap.set(A);}
    if(st%10===0)prog(5+st/steps*80);
  }
  /* parameters this world cannot sustain: show the last living state rather than an empty dish */
  if(mass<NN*1e-4&&snap){A.set(snap);cv.conv(A,U);}
  /* ---- render on the torus: the grid spans the longer side, the shorter side is a window ---- */
  const M=Math.max(W,H),sc=n/M;
  const Af=boxBlur(new Float32Array(A),n,n,1,true),Uf=new Float32Array(U);   /* 3x3 soften: no cell-sized steps */
  const Hl=boxBlur(Af,n,n,Math.max(1,Math.round(R*.25)),true);boxBlur(Hl,n,n,Math.max(1,Math.round(R*.25)),true,Hl);
  const Au=upsample(Af,n,n,W,H,true,sc,sc),Uu=upsample(Uf,n,n,W,H,true,sc,sc),Tu=upsample(Tr,n,n,W,H,true,sc,sc);
  const Gu=cmode==='growth'?upsample(Gr,n,n,W,H,true,sc,sc):null,Hu=upsample(Hl,n,n,W,H,true,sc,sc);
  const bgc=hex(p.bg),pc=palCols(p),L=ramp(pc,256),dark=lumOf(bgc)<.5;
  const pa=pc[0],pb=pc[pc.length-1],ui=1/Math.max(.05,mu*1.6);
  const img=ctx.createImageData(W,H),o=img.data,TN=128,Tx=noiseTex(TN,8,3);
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){
    const i=y*W+x,a=cl01(Au[i]),u=cl01(Uu[i]*ui),tr=cl01(Tu[i]*2.5)*trail,hl=cl01(Hu[i]);
    let r=bgc[0],g=bgc[1],b=bgc[2];
    /* faint wake where the creatures have been, and a soft halo around living tissue */
    const w=Math.min(.6,tr*.6+hl*.35);
    if(w>0){const q=(Math.min(1,.2+.6*u+.2*tr)*255|0)*3;r+=(L[q]-r)*w*.6;g+=(L[q+1]-g)*w*.6;b+=(L[q+2]-b)*w*.6;}
    if(a>.002){
      const xm=x>0?i-1:i,xp=x<W-1?i+1:i,ym=y>0?i-W:i,yp=y<H-1?i+W:i;
      const gx=(Au[xp]-Au[xm])/(2*sc),gy=(Au[yp]-Au[ym])/(2*sc),sh=.82+cl01(.5+(-gx*.5-gy*.6)*.8)*.36;
      /* colour follows the smooth potential (organism scale); density sets opacity */
      let t=cmode==='growth'?cl01((Gu[i]+1)/2):cl01(.15+.85*u*(.6+.4*a));
      const q=(t*255|0)*3;let cr=L[q],cg=L[q+1],cb=L[q+2];
      const tx=.9+.2*tex(Tx,TN,x*sc*1.5,y*sc*1.5),m=sh*tx*(.75+.35*a);cr*=m;cg*=m;cb*=m;
      if(cmode==='glow'&&dark){const e=1-Math.exp(-a*2.2);r+=(255-r)*e*cr/255;g+=(255-g)*e*cg/255;b+=(255-b)*e*cb/255;}
      else if(cmode==='glow'){const e=1-Math.exp(-a*2.2);r+=(cr-r)*e;g+=(cg-g)*e;b+=(cb-b)*e;}
      else{const al=sstep(0,.28,a)*(dark?.95:.88);r+=(cr-r)*al;g+=(cg-g)*al;b+=(cb-b)*al;}
    }
    const nn=(rng()-.5)*3,k=i*4;o[k]=r+nn;o[k+1]=g+nn;o[k+2]=b+nn;o[k+3]=255;
  }
  blit(img,W,H);
  info(`Lenia R=${R} μ=${mu} σ=${sig} rings=${rings}, ${steps} steps${reseeds?`, reseeded ${reseeds}×`:''}`);
}

/* ════════════════════════ 5. MULTI-SCALE TURING (McCabe) ════════════════════════ */
/* Several activator/inhibitor pairs at different radii (box-blur approximations,
   periodic). Each step every cell finds the scale whose |activator - inhibitor|
   is smallest and moves by that scale's small amount toward the activator side;
   the field is renormalised to [-1,1]. Each cell's colour drifts toward the colour
   of the scale that keeps winning there, which gives the soft coloured regions. */
function turing_ms(W,H,p){
  const nS=Math.max(2,Math.min(5,Math.round(num('tm_n',4)))),Rpx=num('tm_r',100),ratio=Math.max(1.2,num('tm_f',2));
  const amt=num('tm_a',.04),iters=Math.max(1,Math.round(num('tm_i',60))),sym=sel('tm_y',['none','2','4','6']);
  const blend=num('tm_b',.3),G=Math.max(64,Math.round(num('tm_g',320))),cmode=sel('tm_m',['scale colours','gradient','relief']);
  paintBg(p,W,H);
  const M=Math.max(W,H),gw=Math.max(32,Math.round(G*W/M)),gh=Math.max(32,Math.round(G*H/M)),N=gw*gh;
  const cellPx=M/G,K=M/1200;
  /* scales: activator radius r, inhibitor 2r, step amount shrinking with scale */
  const sc=[],cols=palCols(p);
  const off=ri(0,cols.length-1);
  for(let i=0;i<nS;i++){
    const ra=Math.max(1,Rpx*K/cellPx/Math.pow(ratio,i));
    sc.push({ra,rh:ra*2,amt:amt*(1-.55*i/Math.max(1,nS-1)),col:cols[(off+i)%cols.length].map(v=>v/255)});
  }
  let g=new Float32Array(N);for(let i=0;i<N;i++)g[i]=rng()*2-1;
  const cr=new Float32Array(N).fill(.5),cg=new Float32Array(N).fill(.5),cb=new Float32Array(N).fill(.5);
  /* one buffer per distinct box radius (two box passes approximate a smooth disc) */
  const bufs=new Map(),bOf=r=>Math.max(1,Math.round(r*.62));
  for(const s of sc){for(const r of [s.ra,s.rh]){const b=bOf(r);if(!bufs.has(b))bufs.set(b,new Float32Array(N));}}
  const blurOf=r=>bufs.get(bOf(r));
  /* rotational symmetry: nearest-cell index maps around the centre */
  const nf=sym==='none'?1:+sym,maps=[];
  if(nf>1){const cx=(gw-1)/2,cy=(gh-1)/2;
    for(let j=1;j<nf;j++){const a=2*Math.PI*j/nf,ca=Math.cos(a),sa=Math.sin(a),mp=new Int32Array(N);
      for(let y=0;y<gh;y++)for(let x=0;x<gw;x++){const dx=x-cx,dy=y-cy,X=Math.round(cx+dx*ca-dy*sa),Y=Math.round(cy+dx*sa+dy*ca);
        mp[y*gw+x]=X>=0&&Y>=0&&X<gw&&Y<gh?Y*gw+X:-1;}
      maps.push(mp);}}
  const best=new Uint8Array(N),bv=new Float32Array(N),dir=new Int8Array(N),tmp=new Float32Array(N);
  for(let it=0;it<iters;it++){
    for(const [b,buf] of bufs){boxBlur(g,gw,gh,b,true,buf);boxBlur(buf,gw,gh,b,true,buf);}
    bv.fill(1e9);
    for(let s=0;s<nS;s++){
      const A=blurOf(sc[s].ra),I=blurOf(sc[s].rh);
      for(let i=0;i<N;i++){const d=A[i]-I[i],v=d<0?-d:d;if(v<bv[i]){bv[i]=v;best[i]=s;dir[i]=d>0?1:-1;}}
    }
    let mn=1e9,mx=-1e9;
    for(let i=0;i<N;i++){const s=sc[best[i]];const v=g[i]+dir[i]*s.amt;g[i]=v;if(v<mn)mn=v;if(v>mx)mx=v;
      const c=s.col;cr[i]+=(c[0]-cr[i])*blend;cg[i]+=(c[1]-cg[i])*blend;cb[i]+=(c[2]-cb[i])*blend;}
    const sp=mx>mn?2/(mx-mn):1;for(let i=0;i<N;i++)g[i]=(g[i]-mn)*sp-1;
    if(nf>1){
      tmp.set(g);
      for(let i=0;i<N;i++){let s=tmp[i],c=1;for(let j=0;j<maps.length;j++){const q=maps[j][i];if(q>=0){s+=tmp[q];c++;}}g[i]=s/c;}
      if(it%2===1||it===iters-1)for(const arr of [cr,cg,cb]){tmp.set(arr);for(let i=0;i<N;i++){let s=tmp[i],c=1;for(let j=0;j<maps.length;j++){const q=maps[j][i];if(q>=0){s+=tmp[q];c++;}}arr[i]=s/c;}}
    }
    if(it%5===0)prog(5+it/iters*75);
  }
  /* ---- render ---- */
  /* light 3x3 smoothing removes cell-level steps before the bicubic upsample */
  const sm=a=>boxBlur(a,gw,gh,1,true);
  const V=upsample(sm(g),gw,gh,W,H,true),R0=upsample(sm(cr),gw,gh,W,H,true),R1=upsample(sm(cg),gw,gh,W,H,true),R2=upsample(sm(cb),gw,gh,W,H,true);
  const L=ramp(palByLum(p),256),bgc=hex(p.bg);
  const img=ctx.createImageData(W,H),o=img.data,s2=1/(2*gw/W);
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){
    const i=y*W+x,v=V[i]<-1?-1:V[i]>1?1:V[i],t=(v+1)/2;
    let r,gg,b;
    if(cmode==='gradient'){const q=(t*255|0)*3;r=L[q];gg=L[q+1];b=L[q+2];}
    else{
      const br=cmode==='relief'?1:.28+.82*t;
      r=R0[i]*255*br;gg=R1[i]*255*br;b=R2[i]*255*br;
      if(cmode==='relief'){
        const xm=x>0?i-1:i,xp=x<W-1?i+1:i,ym=y>0?i-W:i,yp=y<H-1?i+W:i;
        const hx=(V[xp]-V[xm])*s2,hy=(V[yp]-V[ym])*s2,il=1/Math.sqrt((hx*hx+hy*hy)*2.2+1);
        const d=(-hx*1.48*-.5+-hy*1.48*-.6+.62)*il,sh=.35+.85*d,spc=Math.pow(Math.max(0,d),24)*.35;
        r=r*sh+255*spc;gg=gg*sh+255*spc;b=b*sh+255*spc;
        const f=.15*(1-t);r+=(bgc[0]-r)*f;gg+=(bgc[1]-gg)*f;b+=(bgc[2]-b)*f;
      }
    }
    const n=(rng()-.5)*3,k=i*4;o[k]=r+n;o[k+1]=gg+n;o[k+2]=b+n;o[k+3]=255;
  }
  blit(img,W,H);
  info(`Multi-scale Turing: ${nS} scales, ${gw}×${gh}, ${iters} steps${nf>1?`, ${nf}-fold`:''}`);
}

/* ════════════════════════ 6. WEATHERING — rust, patina, lichen ════════════════════════ */
/* First-passage growth: arrival time from seeds through per-cell costs (Dijkstra,
   8-neighbour). Random costs give rough, fractal-edged colonies; each cell keeps
   the label of the seed that reached it first, so colonies meet along borders. */
function fppGrow(Sx,Sy,cost,seeds,limit,T,lab){
  const N=Sx*Sy;T.fill(Infinity);lab.fill(-1);
  let cap=1<<16,hk=new Float64Array(cap),hv=new Int32Array(cap),hn=0;
  const push=(k,v)=>{if(hn>=cap){cap*=2;const a=new Float64Array(cap);a.set(hk);hk=a;const b=new Int32Array(cap);b.set(hv);hv=b;}
    let i=hn++;while(i>0){const pa=(i-1)>>1;if(hk[pa]<=k)break;hk[i]=hk[pa];hv[i]=hv[pa];i=pa;}hk[i]=k;hv[i]=v;};
  const pop=()=>{const v=hv[0],lk=hk[--hn],lv=hv[hn];let i=0;
    for(;;){let c=2*i+1;if(c>=hn)break;if(c+1<hn&&hk[c+1]<hk[c])c++;if(hk[c]>=lk)break;hk[i]=hk[c];hv[i]=hv[c];i=c;}
    hk[i]=lk;hv[i]=lv;return v;};
  for(const s of seeds){if(s.t0<T[s.i]){T[s.i]=s.t0;lab[s.i]=s.id;push(s.t0,s.i);}}
  while(hn>0){
    const t0=hk[0],i=pop();if(t0>T[i])continue;if(t0>limit)break;
    const x=i%Sx,y=(i/Sx)|0,ci=cost[i];
    for(let d=0;d<8;d++){
      const dx=d<4?(d===0?1:d===1?-1:0):(d===4||d===6?1:-1),dy=d<4?(d===2?1:d===3?-1:0):(d===4||d===5?1:-1);
      const nx=x+dx,ny=y+dy;if(nx<0||ny<0||nx>=Sx||ny>=Sy)continue;
      const j=ny*Sx+nx,nt=t0+.5*(ci+cost[j])*(d<4?1:1.4142);
      if(nt<T[j]){T[j]=nt;lab[j]=lab[i];push(nt,j);}
    }
  }
}
function weathering(W,H,p){
  const mat=sel('we_m',['iron rust','copper patina','stone + lichen']),cmode=sel('we_c',['natural','palette']);
  const age=num('we_a',.6),nRain=num('we_r',50),streak=num('we_s',.6),pit=num('we_p',.4),nCol=Math.round(num('we_l',28)),feat=num('we_f',.5),tsc=Math.max(.25,num('we_x',1));
  paintBg(p,W,H);
  const iron=mat==='iron rust',copper=mat==='copper patina',stone=!iron&&!copper;
  const M=Math.max(W,H),K=M/1200,cs=3*K,Sx=Math.max(40,Math.round(W/cs)),Sy=Math.max(40,Math.round(H/cs)),N=Sx*Sy;
  const pc=1/3;   /* sim cells per reference pixel (sim cell = 3 px at 1200) */
  const h=new Float32Array(N),src=new Float32Array(N),wet=new Float32Array(N),stain=new Float32Array(N),pitF=new Float32Array(N),grv=new Float32Array(N),blk=new Float32Array(N);
  const sd=ri(0,99999);
  /* ---- surface relief ---- */
  {const s1=Sx/(3*tsc),s2=Sx/(14*tsc);
    for(let y=0;y<Sy;y++)for(let x=0;x<Sx;x++){const k=y*Sx+x;
      h[k]=(fbm(x/s1,y/s1,sd)-.5)*(stone?3:1.4)+(fbm(x/s2,y/s2,sd+7)-.5)*(stone?1.6:.3);}}
  const groove=(x0,y0,x1,y1,wd,dep,sv)=>{   /* straight groove: the deepest cut wins, applied once at the end */
    const L=Math.hypot(x1-x0,y1-y0),n=Math.ceil(L*2),R=Math.ceil(wd+1);
    for(let s=0;s<=n;s++){const t=s/n,cx=x0+(x1-x0)*t,cy=y0+(y1-y0)*t;
      for(let dy=-R;dy<=R;dy++)for(let dx=-R;dx<=R;dx++){const X=Math.round(cx)+dx,Y=Math.round(cy)+dy;if(X<0||Y<0||X>=Sx||Y>=Sy)continue;
        const d=Math.hypot(X-cx,Y-cy);if(d>wd)continue;const k=Y*Sx+X,f=Math.cos(d/wd*1.5708);
        if(dep*f<grv[k])grv[k]=dep*f;if(sv*f>src[k])src[k]=sv*f;}}
  };
  const dome=(cx,cy,r,ht,sv)=>{const R=Math.ceil(r+2);
    for(let dy=-R;dy<=R;dy++)for(let dx=-R;dx<=R;dx++){const X=Math.round(cx)+dx,Y=Math.round(cy)+dy;if(X<0||Y<0||X>=Sx||Y>=Sy)continue;
      const d=Math.hypot(X-cx,Y-cy),k=Y*Sx+X;
      if(d<r)h[k]+=ht*Math.sqrt(1-d*d/(r*r));
      if(d<r+1.5&&d>r*.5)src[k]=Math.max(src[k],sv);}};
  const scratch=(len,dep,sv)=>{let x=rr(0,Sx),y=rr(0,Sy),a=rr(0,6.283);const n=Math.round(len);
    for(let s=0;s<n;s++){a+=gauss()*.06;x+=Math.cos(a)*.7;y+=Math.sin(a)*.7;if(x<0||y<0||x>=Sx||y>=Sy)break;
      const k=(y|0)*Sx+(x|0);if(dep<grv[k])grv[k]=dep;if(sv>src[k])src[k]=sv;}};
  if(iron){
    /* riveted steel plates: seams with rivet rows, an overlapping panel edge, scratches */
    const nV=Math.round(rr(0,1.2+feat*1.6)),nH=Math.max(1,Math.round(rr(.6,1.2+feat*1.4))),sp=Math.max(6,(60-28*feat)*pc),rv=3.2*pc*3;
    for(let i=0;i<nH;i++){const y=Math.round(Sy*(i+rr(.7,1.3)*.5)/nH);
      groove(0,y,Sx,y,2,-1,.5);
      if(rng()<.6)for(let Y=0;Y<y;Y++)for(let x=0;x<Sx;x++)h[Y*Sx+x]+=.8;    /* upper panel laps over */
      for(let x=sp*rr(.3,.7);x<Sx;x+=sp){dome(x,y-3.2,rv,2.2,1);if(rng()<.85)dome(x,y+3.2,rv,2.2,1);}}
    for(let i=0;i<nV;i++){const x=Math.round(Sx*rr(.12,.88));groove(x,0,x,Sy,2,-.9,.4);
      for(let y=sp*rr(.3,.7);y<Sy;y+=sp)dome(x-3.2,y,rv,2.2,.9);}
    const nsc=Math.round(feat*9*rr(.6,1.4));for(let i=0;i<nsc;i++)scratch(rr(30,140)*pc*3,-.45,.8);
  } else if(copper){
    /* copper cladding: raised standing seams, lapped cross seams with a few nails */
    const sw=Math.max(18,(330-170*feat)*pc);let x=rr(.2,.8)*sw;
    while(x<Sx){for(let y=0;y<Sy;y++)for(let d=-3;d<=3;d++){const X=Math.round(x)+d;if(X<0||X>=Sx)continue;const k=y*Sx+X;h[k]+=2*Math.cos(d/3.5*1.5708);if(Math.abs(d)>=2)src[k]=Math.max(src[k],.45);}x+=sw*rr(.92,1.08);}
    const nH=Math.round(rr(.3,1.2+feat));
    for(let i=0;i<nH;i++){const y=Math.round(Sy*rr(.2,.8));
      for(let Y=0;Y<y;Y++)for(let X=0;X<Sx;X++)h[Y*Sx+X]+=.9;
      for(let X=0;X<Sx;X++)src[y*Sx+X]=Math.max(src[y*Sx+X],.8);
      for(let X=rr(4,12);X<Sx;X+=rr(25,50)*pc*3)dome(X,y-2.5,2.2,1.2,1);}
    for(let y=0;y<Sy;y++)for(let x=0;x<Sx;x++)h[y*Sx+x]+=(vn(x*.7/tsc,y*.7/tsc,sd+3)-.5)*.5;   /* hammer dimples */
  } else {
    /* ashlar stone: mortar courses, staggered joints, each block its own tone, a few fractures */
    const ch=Math.max(18,(420-190*feat)*pc*rr(.85,1.15)),bw=ch*rr(1.5,2.3);let row=0;
    const y0=-rr(.1,.8)*ch;
    for(let y=y0;y<Sy+ch;y+=ch,row++){
      groove(0,y,Sx,y,1.8,-1.6,.55);
      const off=(row%2?.5:0)*bw+rr(-.12,.12)*bw;let xs=[];
      for(let x=off-bw;x<Sx+bw;x+=bw*rr(.85,1.15)){xs.push(x);groove(x,y,x,y+ch,1.8,-1.6,.55);}
      for(let j=0;j+1<xs.length;j++){const t=rng();
        for(let Y=Math.max(0,Math.ceil(y));Y<Math.min(Sy,y+ch);Y++)for(let X=Math.max(0,Math.ceil(xs[j]));X<Math.min(Sx,xs[j+1]);X++)blk[Y*Sx+X]=t;}
    }
    const nf=Math.round(feat*6*rr(.5,1.5));for(let i=0;i<nf;i++)scratch(rr(30,130)*pc*3,-1,.6);
  }
  /* pitting: craters, more where the surface is prone; the larger ones bleed */
  if(!stone&&pit>0){const np=Math.round(pit*N/(iron?900:1600));
    for(let i=0;i<np;i++){const x=rr(0,Sx),y=rr(0,Sy);if(fbm(x/(Sx/5),y/(Sx/5),sd+11)<.55-.25*pit)continue;
      const sz=Math.pow(rng(),2.2),r=.6+2.2*sz,R=Math.ceil(r+1);
      for(let dy=-R;dy<=R;dy++)for(let dx=-R;dx<=R;dx++){const X=Math.round(x)+dx,Y=Math.round(y)+dy;if(X<0||Y<0||X>=Sx||Y>=Sy)continue;
        const d=Math.hypot(X-x,Y-y);if(d>r+1)continue;const k=Y*Sx+X;
        if(d<r){h[k]-=.8*(1-d/r);pitF[k]=Math.max(pitF[k],1-d/r);}src[k]=Math.max(src[k],.25+.75*sz);}}}
  for(let i=0;i<N;i++)h[i]+=grv[i];
  for(let x=0;x<Sx;x++)for(let y=0;y<3;y++)src[y*Sx+x]=Math.max(src[y*Sx+x],.3);   /* exposed top edge */
  prog(20);

  /* ---- rain (gammaton-style): particles run down the face, deflected by relief and drawn
     into already-wet rivulets, picking agent up at sources and depositing it downstream ---- */
  const nP=Math.round(nRain*1000*N/160000),evap=1-.03/(.15+streak*1.4),dep=.05;
  for(let n=0;n<nP;n++){
    let x=rng()*Sx,y=rng()*Sy*.97,vx=0,w=1,load=0;
    for(let st=0;st<500;st++){
      const ix=x|0,iy=y|0;if(ix<1||iy<1||ix>=Sx-1||iy>=Sy-1)break;
      const i=iy*Sx+ix,gx=h[i+1]-h[i-1],gy=h[i+Sx]-h[i-Sx];
      wet[i]+=w;
      if(src[i]>0)load+=src[i]*.12*w*(1-load);
      const d=load*dep;stain[i]+=d;load-=d;
      const wl=wet[i-1],wr=wet[i+1];
      vx=vx*.55-gx*.7+(rng()-.5)*.45+.35*(wr-wl)/(wl+wr+wet[i]+4);
      let vy=1-(gy>0?gy*1.6:0);
      if(vy<.12){vy=.12;vx+=vx>=0?.9:-.9;stain[i]+=load*.15;wet[i]+=w*.5;}   /* pools above a ledge or rivet */
      const l=.85/Math.sqrt(vx*vx+vy*vy);x+=vx*l;y+=vy*l;
      w*=evap;if(w<.05){stain[i]+=load;break;}
    }
    if(n%20000===0)prog(20+30*n/nP);
  }
  let wm=0,sm2=0;for(let i=0;i<N;i++){wm+=wet[i];sm2+=stain[i];}wm=wm/N||1;sm2=sm2/N||1;
  const wetB=boxBlur(wet,Sx,Sy,1,false),stB=boxBlur(stain,Sx,Sy,1,false),wetW=boxBlur(wet,Sx,Sy,3,false);boxBlur(wetW,Sx,Sy,3,false,wetW);
  for(let i=0;i<N;i++){wetB[i]=1-Math.exp(-wetB[i]/(wm*2.2));wetW[i]=1-Math.exp(-wetW[i]/(wm*1.6));stB[i]=1-Math.exp(-stB[i]/(sm2*4)*(.35+age));}
  prog(55);

  /* ---- blooms: rust scabs / verdigris / lichen colonies by first-passage growth ---- */
  const T=new Float32Array(N),lab=new Int32Array(N),cost=new Float32Array(N),seeds=[];
  const lob=fbmGrid(Sx,Sy,Sx/(10*tsc),sd+21),fing=fbmGrid(Sx,Sy,Sx/(45*tsc),sd+29);
  for(let i=0;i<N;i++)cost[i]=(.5+rng())*(stone?(.5+1.4*lob[i]*lob[i]+.8*stB[i])*(.4+1.4*fing[i]*fing[i]):(1.4-wetB[i]*.8)*(.5+lob[i]));
  let limit;
  if(stone){
    for(let c=0;c<nCol;c++){let best=-1,bs=-1;for(let t=0;t<5;t++){const i=ri(0,N-1),s=(1-Math.abs(wetB[i]-.4))*(1-stB[i]*.6)*rng();if(s>bs){bs=s;best=i;}}
      seeds.push({i:best,t0:rr(0,1)*rr(0,1)*(14+40*age),id:c});}
    limit=(10+50*age)/Math.sqrt(tsc);
  } else {
    const nb=Math.round(nCol*(.3+age));
    for(let c=0;c<nb*6&&seeds.length<nb;c++){const i=ri(0,N-1);if(src[i]<.35)continue;seeds.push({i,t0:rr(0,1)*rr(0,1)*20,id:seeds.length});}
    limit=(5+28*age)/Math.sqrt(tsc);
  }
  fppGrow(Sx,Sy,cost,seeds,limit,T,lab);
  const cov=new Float32Array(N),border=new Float32Array(N),spc=new Float32Array(N),ageF=new Float32Array(N);
  const sTone=seeds.map(()=>rng());
  for(let i=0;i<N;i++){const t=T[i];cov[i]=t<=limit?sstep(limit,limit*.8,t):0;ageF[i]=t<=limit?t/limit:1;
    const l=lab[i];if(l>=0)spc[i]=sTone[l];
    const x=i%Sx;if(l>=0&&x>0&&x<Sx-1&&i>=Sx&&i<N-Sx){
      if((lab[i+1]>=0&&lab[i+1]!==l)||(lab[i-1]>=0&&lab[i-1]!==l)||(lab[i+Sx]>=0&&lab[i+Sx]!==l)||(lab[i-Sx]>=0&&lab[i-Sx]!==l))border[i]=1;}}
  prog(65);

  /* ---- render at full resolution ---- */
  const up=f=>upsample(f,Sx,Sy,W,H);
  const mot=fbmGrid(Sx,Sy,Sx/(4*tsc),sd+41),mot2=fbmGrid(Sx,Sy,Sx/(16*tsc),sd+43);
  normalize(mot);normalize(mot2);
  const Mu=up(mot),M2=up(mot2);
  const Hu=up(h),Wu=up(wetW),Su=up(stB),Cu=up(cov),Au=up(ageF),Pu=up(pitF),Xu=up(spc),Bu=stone?up(boxBlur(border,Sx,Sy,1,false)):null,Ku=stone?up(blk):null;
  prog(80);
  const TN=256,T1=noiseTex(TN,6,5),T2=noiseTex(TN,40,3),ts=TN/(380*K*tsc);
  const pl=palByLum(p),pal=cmode==='palette',P=i=>pl[Math.max(0,Math.min(pl.length-1,i))];
  const mix=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t];
  let B0,B1,A0,A1,A2,A3,STK,DK,MS;
  if(iron){B0=pal?P(1):[84,88,92];B1=pal?P(2):[132,132,128];MS=pal?P(1):[70,80,94];A0=pal?P(0):[58,26,14];A1=pal?P(3):[112,46,18];A2=pal?P(4):[166,78,30];A3=pal?P(5):[198,128,60];STK=pal?P(3):[150,70,28];DK=[26,14,8];}
  else if(copper){B0=pal?P(0):[52,34,26];B1=pal?P(2):[132,80,50];MS=pal?P(1):[78,50,36];A0=pal?P(3):[44,92,78];A1=pal?P(4):[78,136,114];A2=pal?P(5):[122,172,148];A3=pal?P(5):[170,204,184];STK=pal?P(4):[96,158,132];DK=[34,26,20];}
  else{B0=pal?P(1):[122,116,106];B1=pal?P(3):[178,172,158];MS=pal?P(2):[164,158,142];A0=[214,138,48];A1=[184,190,78];A2=[148,160,138];A3=[214,208,190];STK=pal?P(0):[40,40,36];DK=[22,20,18];}
  const LICH=pal?[P(3),P(4),P(5),P(2)]:[A0,A1,A2,A3,[118,138,88],[200,160,60]];
  const img=ctx.createImageData(W,H),o=img.data,hs=Sx/W,hk=stone?.22:.38;
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){
    const i=y*W+x,xm=x>0?i-1:i,xp=x<W-1?i+1:i,ym=y>0?i-W:i,yp=y<H-1?i+W:i;
    /* large-scale mottling comes from non-repeating fields; the tiles only add fine grain */
    const n1=.7*Mu[i]+.3*tex(T1,TN,x*ts,y*ts),n2=.65*M2[i]+.35*tex(T2,TN,x*ts*1.7+40,y*ts*1.7+40),n3=tex(T2,TN,x*ts*6+9,y*ts*6+17),gr=rng();
    const wv=cl01(Wu[i]),sv=cl01(Su[i]),cv=cl01(Cu[i]),ag=cl01(Au[i]),pv=cl01(Pu[i]);
    /* height with micro grain -> light from the upper left */
    const mh=(n3-.5)*(stone?1.2:copper?.35:.25);
    const hx=(Hu[xp]-Hu[xm])/(2*hs)+(tex(T2,TN,(x+1)*ts*6+9,y*ts*6+17)-n3)*(stone?14:4),hy=(Hu[yp]-Hu[ym])/(2*hs);
    const il=1/Math.sqrt((hx*hx+hy*hy)*hk*hk+1),d=(hx*hk*.5+hy*hk*.62+.6)*il,sh=1+(d-.6)*1.6+mh*.2;
    let c;
    if(stone){
      const bt=Ku[i];
      c=mix(B0,B1,cl01(.25+.5*n1+.35*(bt-.5)+.3*(n2-.5)));
      if(Hu[i]<-.6)c=mix(c,MS,cl01((-.6-Hu[i])*1.5));               /* recessed mortar */
      if(gr<.05)c=mix(c,[70,66,62],.55);else if(gr>.96)c=mix(c,[214,208,196],.5);
      c=mix(c,STK,sv*.8*(.6+.4*n2));                                    /* dark biofilm runs */
      c=mix(c,pal?P(2):[74,92,56],cl01((wv-.5)*1.8)*.5*(.5+n1));          /* algae where it stays wet */
      if(cv>0){
        const sp=cl01(Xu[i]),L=LICH[Math.min(LICH.length-1,(sp*LICH.length)|0)];
        /* crustose / foliose lichen: older centre duller and patchy, lobed bright margin,
           areolae split by fine cracks, dark fruiting dots */
        const ar=tex(T2,TN,x*ts*5,y*ts*5),rim=sstep(.7,.97,ag);
        let lc=mix(L,[L[0]*.62,L[1]*.64,L[2]*.6],cl01((1-ag)*.55+(ar-.5)*.9));
        lc=mix(lc,[Math.min(255,L[0]*1.2+10),Math.min(255,L[1]*1.2+10),Math.min(255,L[2]*1.15+10)],rim*.55);
        if(Math.abs(ar-.5)<.03&&rim<.6)lc=mix(lc,DK,.55);
        if(n3>.78&&ag<.6)lc=mix(lc,[L[0]*.45,L[1]*.3,L[2]*.2],.7);
        let a=sstep(.05,.35,cv)*(.85+.15*n1);if(ag<.35&&n2<.38)a*=.35;    /* old centres die back */
        c=mix(c,lc,a);
        c=mix(c,DK,sstep(.02,.15,cv)*(1-sstep(.15,.4,cv))*.55);          /* dark rim of the thallus */
      }
      c=mix(c,DK,cl01(Bu[i])*.8);                                       /* prothallus lines where colonies meet */
    } else {
      /* metal base: mottled, mill scale / tarnish patches, brushed grain */
      c=mix(B0,B1,cl01(.4+.7*(n1-.5)+.25*(n2-.5)+.12*(n3-.5)));
      if(iron)c=mix(c,MS,sstep(.55,.7,n1)*.5);
      if(copper)c=mix(c,MS,sstep(.35,.75,n2)*(.7-.4*wv));
      c=mix(c,[c[0]*.72,c[1]*.72,c[2]*.76],wv*.4);
      /* general corrosion grows with exposure; scabs where blooms took hold; runs below sources */
      const gen=sstep(.5,.64,age*(.25+.75*wv)+.55*(n1-.5)+.3*(n2-.5)+(copper?.06:.16));
      const thick=cl01(cv*(1.1-ag*.5));
      const amt=cl01(gen*(iron?.85:.95)+thick+sv*(iron?.8:.7)*(.6+.5*n2));
      const tone=cl01(.55+.8*(n2-.5)+.4*(n3-.5)-.45*thick-.2*wv+.25*sv*(1-thick)+(copper?.08:0));
      const ac=tone<.33?mix(A0,A1,tone/.33):tone<.66?mix(A1,A2,(tone-.33)/.33):mix(A2,A3,(tone-.66)/.34);
      c=mix(c,ac,sstep(.05,.75,amt));
      if(pv>0)c=mix(c,DK,sstep(.1,.7,pv)*.9);
    }
    const g2=(gr-.5)*(stone?(cv>.3?6:12):6),k=i*4;o[k]=c[0]*sh+g2;o[k+1]=c[1]*sh+g2;o[k+2]=c[2]*sh+g2;o[k+3]=255;
  }
  blit(img,W,H);
  info(`Weathering (${mat}): ${nP} rain particles, ${seeds.length} ${stone?'lichen colonies':'blooms'}`);
}

return {fluid_ink,crack_network,frost,lenia,turing_ms,weathering};
})();

ENGINES.fluid_ink=_NATURE_ENGINES.fluid_ink;
ENAMES.fluid_ink='Fluid Ink (Stable Fluids)';
PD.fluid_ink=[
  {id:'fl_s',n:'Style',sel:['ink in water','smoke','marbling'],df:'ink in water'},
  {id:'fl_n',n:'Drops / Sources',min:1,max:12,st:1,df:5},
  {id:'fl_g',n:'Solver Grid',min:64,max:192,st:16,df:128,rmin:96},
  {id:'fl_t',n:'Steps',min:40,max:240,st:10,df:120,rmin:80},
  {id:'fl_v',n:'Vorticity',min:0,max:6,st:.1,df:2.5},
  {id:'fl_b',n:'Buoyancy',min:0,max:3,st:.1,df:1},
  {id:'fl_vi',n:'Viscosity',min:0,max:1,st:.05,df:.1},
  {id:'fl_d',n:'Ink Density',min:.2,max:3,st:.1,df:1.2,rmin:.6},
  {id:'fl_m',n:'Render',sel:['auto','pigment','glow'],df:'auto'}
];

ENGINES.crack_network=_NATURE_ENGINES.crack_network;
ENAMES.crack_network='Drying Cracks';
PD.crack_network=[
  {id:'cr_s',n:'Style',sel:['mud','glaze crazing','bark'],df:'mud'},
  {id:'cr_p',n:'Plate Size',min:20,max:200,st:5,df:70,rmin:35},
  {id:'cr_w',n:'Crack Width',min:.5,max:12,st:.5,df:5},
  {id:'cr_c',n:'Wander',min:0,max:1,st:.05,df:.4},
  {id:'cr_b',n:'Branching',min:0,max:1,st:.05,df:.25},
  {id:'cr_g',n:'Generations',min:0,max:1,st:.05,df:.6},
  {id:'cr_d',n:'Depth / Relief',min:0,max:2,st:.1,df:1},
  {id:'cr_e',n:'Elongation',min:0,max:1,st:.05,df:0},
  {id:'cr_m',n:'Colour',sel:['natural','palette'],df:'natural'}
];

ENGINES.frost=_NATURE_ENGINES.frost;
ENAMES.frost='Frost / Dendrites';
PD.frost=[
  {id:'fr_s',n:'Style',sel:['snowflake','window frost','crystals'],df:'snowflake'},
  {id:'fr_j',n:'Symmetry (j)',min:2,max:8,st:1,df:6},
  {id:'fr_d',n:'Anisotropy',min:0,max:1.5,st:.05,df:.7,rmin:.3},
  {id:'fr_k',n:'Latent Heat K',min:.8,max:2.2,st:.05,df:1.6,rmin:1.2},
  {id:'fr_n',n:'Noise',min:0,max:.08,st:.005,df:.01},
  {id:'fr_t',n:'Growth Steps',min:300,max:2000,st:100,df:1400,rmin:700},
  {id:'fr_r',n:'Grid Resolution',min:120,max:260,st:20,df:200},
  {id:'fr_c',n:'Seeds',min:1,max:12,st:1,df:4},
  {id:'fr_m',n:'Colour',sel:['ice','palette','temperature'],df:'ice'}
];

ENGINES.lenia=_NATURE_ENGINES.lenia;
ENAMES.lenia='Lenia';
PD.lenia=[
  {id:'le_r',n:'Kernel Radius',min:6,max:28,st:1,df:18},
  {id:'le_b',n:'Kernel Rings',min:1,max:3,st:1,df:3},
  {id:'le_m',n:'Growth Centre \u03bc',min:.05,max:.45,st:.005,df:.26},
  {id:'le_sg',n:'Growth Width \u03c3',min:.005,max:.06,st:.001,df:.03},
  {id:'le_dt',n:'Time Step',min:.02,max:.5,st:.01,df:.1},
  {id:'le_t',n:'Steps',min:20,max:400,st:10,df:160,rmin:80},
  {id:'le_n',n:'Seed Patches',min:1,max:30,st:1,df:10},
  {id:'le_tr',n:'Trails',min:0,max:1,st:.05,df:.35},
  {id:'le_c',n:'Colour',sel:['palette','growth','glow'],df:'palette'}
];

ENGINES.turing_ms=_NATURE_ENGINES.turing_ms;
ENAMES.turing_ms='Multi-scale Turing';
PD.turing_ms=[
  {id:'tm_n',n:'Scales',min:2,max:5,st:1,df:4},
  {id:'tm_r',n:'Largest Radius',min:20,max:200,st:5,df:100,rmin:40},
  {id:'tm_f',n:'Scale Ratio',min:1.4,max:3,st:.1,df:2},
  {id:'tm_a',n:'Step Amount',min:.01,max:.1,st:.005,df:.04},
  {id:'tm_i',n:'Iterations',min:10,max:120,st:5,df:60,rmin:30},
  {id:'tm_y',n:'Symmetry',sel:['none','2','4','6'],df:'none'},
  {id:'tm_b',n:'Colour Blend',min:.02,max:1,st:.02,df:.3},
  {id:'tm_g',n:'Grid Resolution',min:160,max:384,st:16,df:320},
  {id:'tm_m',n:'Colour',sel:['scale colours','gradient','relief'],df:'scale colours'}
];

ENGINES.weathering=_NATURE_ENGINES.weathering;
ENAMES.weathering='Weathering (rust, patina, lichen)';
PD.weathering=[
  {id:'we_m',n:'Material',sel:['iron rust','copper patina','stone + lichen'],df:'iron rust'},
  {id:'we_c',n:'Colour',sel:['natural','palette'],df:'natural'},
  {id:'we_a',n:'Age / Exposure',min:.1,max:1,st:.05,df:.6},
  {id:'we_r',n:'Rain Particles (k)',min:5,max:150,st:5,df:50},
  {id:'we_s',n:'Streak Length',min:.1,max:1,st:.05,df:.6},
  {id:'we_p',n:'Pitting',min:0,max:1,st:.05,df:.4},
  {id:'we_l',n:'Colonies / Blooms',min:0,max:60,st:1,df:28},
  {id:'we_f',n:'Features',min:0,max:1,st:.05,df:.5},
  {id:'we_x',n:'Texture Scale',min:.5,max:2,st:.1,df:1}
];
