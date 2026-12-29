(()=>{const g=__g,D=g.D,C=g.C,ex=g.ex;
const T=(x,y,z,k)=>g.setAim({id:1,p:{x,y,z,kind:k||'ground'},dx:0,dy:0,raw:true});
const st={loads:[],mx:0,ms:0,n:0}; const run=n=>{for(let i=0;i<n;i++){const r=g.run(1);st.ms+=r[0];st.n++;st.mx=Math.max(st.mx,r[1])}};
g.demolish=(maxF)=>{let f=0;while(C.standing&&f<maxF){let b=-1,bd=1e9;for(let i=0;i<C.n;i++)if(C.state[i]===1){const d=Math.hypot(C.x[i]-ex.x,C.z[i]-ex.z)+Math.abs(C.y[i]-1.5)*.6;if(d<bd){bd=d;b=i}}T(C.x[b],C.y[b],C.z[b],'cell');run(12);f+=12}g.setAim(null);run(240);return f};
g.cycle=()=>{ // いちばん濃い所を選んで掻き込む
 const H=20,h=new Float32Array(H*H);for(let i=0;i<D.hi;i++)if(D.alive[i]){const a=(D.x[i]+22)/44*H|0,b=(D.z[i]+22)/44*H|0;h[a+b*H]+=1}
 let b=0,bs=-1;for(let i=0;i<H*H;i++){const x=(i%H+.5)/H*44-22,z=((i/H|0)+.5)/H*44-22;if(g.tabu&&g.tabu[i])continue;const s=Math.min(h[i],60)-Math.hypot(x-ex.x,z-ex.z)*.6-(Math.hypot(x-ex.x,z-ex.z)<5.2?45:0)-(Math.max(Math.abs(x-g.hopper.x),Math.abs(z-g.hopper.z))<4?20:0);if(h[i]&&s>bs){bs=s;b=i}}
 let cx=0,cz=0,n=0;const x0=(b%H+.5)/H*44-22,z0=((b/H|0)+.5)/H*44-22;for(let i=0;i<D.hi;i++)if(D.alive[i]&&Math.hypot(D.x[i]-x0,D.z[i]-z0)<1.8){cx+=D.x[i];cz+=D.z[i];n++}cx/=n||1;cz/=n||1;
 const t0=st.n;let dx=cx-ex.x,dz=cz-ex.z,l=Math.hypot(dx,dz)||1;dx/=l;dz/=l;
 const cl=v=>Math.max(-19.8,Math.min(19.8,v));const s=[cl(cx+dx*1.6),cl(cz+dz*1.6)];ex.planted=false;T(s[0],0,s[1]);let k=0;while(!ex.planted&&k++<360)run(1);run(10);
 for(let i=0;i<70;i++){const q=i/70*4.4;T(s[0]-dx*q,0,s[1]-dz*q);run(1)}run(12);
 g.setAim(null);g.action();run(75);const L=D.load(ex.pose).n;const kk0=st.n;T(g.hopper.x,g.hopper.R,g.hopper.z,'hopper');k=0;while(k++<900&&Math.hypot(ex.pose.x-g.hopper.x,ex.pose.z-g.hopper.z)>.9)run(1);run(8);if(st.n-kk0>700)st.stuck=[ex.x,ex.z,ex.r,ex.y,ex.track,ex.vel,ex.pose.x,ex.pose.z].map(v=>+v.toFixed(2));const L2=D.load(ex.pose).n;g.action();run(85);g.setAim(null);st.loads.push([L,L2,st.n-t0]);if(L2<4){g.tabu=g.tabu||{};g.tabu[b]=1;g.tn=(g.tn||0)+1;if(g.tn>25){g.tabu={};g.tn=0}};return [L,L2]};
g.stat2=st;})()
