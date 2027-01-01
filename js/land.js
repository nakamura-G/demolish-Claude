// 世界の質感: 空、海、地面、道路、木、遠くの街。長さは全部 m（vWp*uU+uO が世界の座標）
import * as THREE from 'three';
import { photo, U } from './looks.js';

export const HAZE = 0xb4b9c6;   // 地平線の色。遠くの物はこの色にかすむ
const RND = s => () => (s = s * 16807 % 2147483647) / 2147483647;

// ---------- 空。実際に撮影された空(assets/sky.webp: 上半分, 横=方位, 縦=高度) ----------
const SKYF = `uniform sampler2D tDome; vec3 sky(vec3 v){ float e=asin(clamp(v.y,-1.,1.))/1.5707963; vec3 c=textureLod(tDome,vec2(atan(v.x,-v.z)/6.2831853+.916,1.-max(e,.002)),0.).rgb; return c; }`;
export function dome() {
  const o = new THREE.Mesh(new THREE.SphereGeometry(10, 40, 24), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false, uniforms: { tDome: U.tDome }, vertexShader: 'varying vec3 d; void main(){ d=position; gl_Position=(projectionMatrix*vec4(mat3(viewMatrix)*position,1.)).xyww; }', fragmentShader: SKYF + 'varying vec3 d; void main(){ gl_FragColor=vec4(sky(normalize(d)),1.); }' }));
  o.frustumCulled = false; o.renderOrder = 3.9; return o;
}

// ---------- 地面の共通部分。遠いほど大きな模様に切り替え、のっぺりも繰り返しも見えないようにする ----------
export const GFUN = `vec2 Gp,Gx,Gy; float Ge,Gm,Gd; vec3 Gw;
  vec3 g3(vec3 c){ return c*c*(c*.3053+.6822)+c*.01252; }
  void gset(){ Gw=vWp*uU+uO; Gp=Gw.xz; Gd=length(vWp-cameraPosition)*uU; float l=max(0.,log2(Gd/38.)), f=floor(l); Ge=exp2(-f); Gm=smoothstep(.3,.8,l-f); Gx=dFdx(Gp); Gy=dFdy(Gp); }
  vec3 gc(float r,float l){ float k=r*Ge; vec3 a=g3(textureGrad(tC,vec3(Gp*k,l),Gx*k,Gy*k).rgb); if(Gm>.001){ k*=.5; a=mix(a,g3(textureGrad(tC,vec3(Gp.yx*k+.37,l),Gx.yx*k,Gy.yx*k).rgb),Gm); } return a; }
  vec4 gn(float r,float l){ if(Gd>110.) return vec4(0.,0.,1.,.92); float k=r*Ge*(1.-.5*step(.5,Gm)); vec3 n=textureGrad(tN,vec3(Gp*k,l),Gx*k,Gy*k).rgb; vec2 q=n.xy*2.-1.; return vec4(q,sqrt(max(.05,1.-dot(q,q))),n.z); }
  float mach(){ float bx=9.; for(int k=0;k<2;k++){ vec4 mc=uMach[k]; vec2 e=vWp.xz-mc.xy; vec2 lm=abs(vec2(e.x*mc.z-e.y*mc.w,e.x*mc.w+e.y*mc.z)); bx=min(bx,length(max(lm-vec2(2.,1.3),0.))); } return mix(.25,1.,smoothstep(0.,1.3,bx)); }
  // d=粉塵と瓦礫の量, tr=履帯の跡, gr=草, ur=土間コンクリートらしさ
  void soil(float d,float tr,float gr,float ur){ float b1=fb(Gp*.045+2.), b2=fb(Gp*.37*Ge); vec3 s=gc(.34,6.); s=mix(s,vec3(dot(s,vec3(.36,.4,.24))),.42)*vec3(1.28,1.24,1.16); vec3 dd=gc(.42,7.); dd=mix(dd,vec3(dot(dd,vec3(.36,.4,.24))),.35)*vec3(.92,.90,.86); vec4 n=gn(.42,7.); float l=dot(dd,vec3(.33));
    if(ur>.01&&Gd<260.){ vec3 c=gc(.2,2.)*vec3(.98,.96,.91); float e=ur*smoothstep(.62,.38,b1*.6+b2*.42); s=mix(s,c,e); } vec3 col=mix(s,dd*(.82+.5*b2),smoothstep(.16,.56,d+(l-.2)*.8+(b2-.5)*.4));
    float k2=smoothstep(.6,.9,d+(b1-.5)*.5); if(k2>.01) col=mix(col,gc(.4,8.)*.86,k2*.85);
    float g=smoothstep(.36,.62,gr+(b2-.5)*.55+(fb(Gp*.012+7.)-.5)*.5-(l-.2)*.5); if(g>.01){ vec3 t=gc(.45,22.); t*=mix(vec3(.62,.86,.36),vec3(.95,1.0,.50),b1); col=mix(col,t*(.78+.55*b2),g); n.xy*=1.-.3*g; }
    pCol=col*(1.-.42*tr); n.xy*=1.-.5*tr; pNor=n.xyz; pRough=max(.72,n.w); }`;
const TAN = `pT=normalize((viewMatrix*vec4(1.,0.,0.,0.)).xyz); pB=normalize((viewMatrix*vec4(0.,0.,1.,0.)).xyz);`;
// 作業中の敷地の地面。mask: R=粉塵と細かい破片, G=履帯の跡
export function patchMaterial(mask) { const m = photo({}, { key: 'gpatch', off: '.2', fcommon: 'uniform sampler2D tMask;' + GFUN, vert: '#include <begin_vertex>', frag: `gset(); vec2 mk=texture2D(tMask,vec2((vWp.x+24.)/(48.+uGX),vWp.z/48.+.5)).rg; float ed=max(max(-vWp.x,vWp.x-uGX),abs(vWp.z)); soil(mk.r*.95,mk.g,.18+.5*smoothstep(19.,21.,ed)*(1.-mk.r),.95); pAO=mach(); ${TAN}` }); m.userData.uniforms = { tMask: { value: mask } }; return m; }
// ほかの敷地。R=汚れ, G=跡, B=建物の影
export function padsMaterial(tex) { const m = photo({}, { key: 'gpads', off: '.2', vcommon: 'attribute vec3 aP; varying vec3 vP;', vert: 'vec3 transformed=position; vP=aP;', fcommon: 'uniform highp sampler2DArray tPads; varying vec3 vP;' + GFUN, frag: `gset(); vec4 mk=texture(tPads,vP); vec2 ee=abs(vP.xy-.5)*42.; soil(mk.r*.95,mk.g,.18+.5*smoothstep(19.,21.,max(ee.x,ee.y))*(1.-mk.r),.95); pCol*=mk.b; pAO=mach()*mix(.55,1.,mk.b); ${TAN}` }); m.userData.uniforms = { tPads: { value: tex } }; return m; }
// 広い大地。aG: 草, 土間, 粉塵, 岩
export function landMaterial() { return photo({}, { key: 'gland', vcommon: 'attribute vec4 aG; varying vec4 vG; varying vec3 vNw;', vert: 'vec3 transformed=position; vG=aG; vNw=normal;', fcommon: 'varying vec4 vG; varying vec3 vNw;' + GFUN, frag: `gset(); float st=smoothstep(.80,.60,normalize(vNw).y); soil(vG.z,0.,vG.x*(1.-st),vG.y); float rk=max(vG.w,st); if(rk>.01){ vec3 r=gc(.09,3.)*vec3(1.05,1.02,.96)*(.7+.6*fb(vec2(Gp.x*.05+Gw.y*.03,Gw.y*.11))); pCol=mix(pCol,r,rk*.9); }
  float far=smoothstep(160.,520.,Gd)*smoothstep(.25,.6,vG.x); float w1=fb(Gp*.013), w2=fb(Gp.yx*.05+3.), w3=vn(Gp*.21); vec3 fo=mix(vec3(.020,.040,.014),vec3(.075,.098,.034),smoothstep(.3,.7,w1*.6+w2*.4))*(.42+1.1*w3*smoothstep(2600.,500.,Gd)+.25*w2); pCol=mix(pCol,fo,far*.92); pAO=mach(); ${TAN}` }); }
// 道路。aR: 中心からの距離, 道のり, 半分の幅, 種類(0=道路 1=砂利の軌道 2=高架)
export function roadMaterial() { return photo({ polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }, { key: 'groad', vcommon: 'attribute vec4 aR; varying vec4 vR;', vert: 'vec3 transformed=position; vR=aR;', fcommon: 'varying vec4 vR;' + GFUN, frag: `gset(); float a=abs(vR.x), w=vR.z, b=fb(Gp*.09), b2=fb(Gp*.5*Ge); vec4 n;
  if(vR.w>.5&&vR.w<1.5){ pCol=gc(.55,8.)*vec3(.62,.58,.54); n=gn(.55,8.); pCol=mix(pCol,gc(.5,22.),smoothstep(.6,.78,b2*.6+b*.5)*.7); }
  else { pCol=gc(.26,21.)*vec3(.98,.98,.99); n=gn(.26,21.); float aa=fwidth(vR.x)+.02, wear=smoothstep(.28,.6,b2+.12*b); 
    float ln=smoothstep(.075+aa,.075,abs(a-(w-.45)))+smoothstep(.07+aa,.07,a)*step(fract(vR.y/9.),.55)*step(2.8,w); pCol=mix(pCol,vec3(.52,.51,.47),clamp(ln,0.,1.)*wear*.85);
    float cr=abs(vn(Gp*.55+b*3.)-.5)+abs(vn(Gp.yx*1.3+9.)-.5)*.3; float ck=smoothstep(.035,.012,cr)*smoothstep(150.,40.,Gd); pCol*=1.-.6*ck; float pt=smoothstep(.62,.66,fb(Gp*.13+31.)); pCol*=mix(1.,.72,pt);
    float du=smoothstep(.5,.74,b2*.55+b*.4+smoothstep(w*.55,w,a)*.32); pCol=mix(pCol,gc(.42,7.)*.95,du*.75); float gs=smoothstep(.74,.9,b2*.5+smoothstep(w*.7,w*1.02,a)*.42+ck*.25+b*.2); pCol=mix(pCol,gc(.5,22.)*vec3(.95,1.,.6),gs); }
  pNor=n.xyz; pRough=max(.7,n.w); pAO=mach(); ${TAN}` }); }

// ---------- 海と川 ----------
export function waterMaterial(sun) {
  return new THREE.ShaderMaterial({ fog: true, uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), tNo: U.tNo, uU: U.uU, uO: U.uO, uT: U.uT, tDome: U.tDome, s: { value: sun } }, vertexShader: `varying vec3 w; #include <fog_pars_vertex>
    void main(){ vec4 wq=modelMatrix*vec4(position,1.); w=wq.xyz; vec4 mvPosition=viewMatrix*wq; gl_Position=projectionMatrix*mvPosition; #include <fog_vertex>
    }`.replace(/#include/g, '\n#include').replace('<fog_pars_vertex>', '<fog_pars_vertex>\n').replace('<fog_vertex>', '<fog_vertex>\n'), fragmentShader: SKYF + `uniform sampler2D tNo; uniform float uU,uT; uniform vec3 uO,s; varying vec3 w;\n#include <fog_pars_fragment>
    float nn(vec2 p){ return texture2D(tNo,p).g; } vec2 gr(vec2 p,float e){ return vec2(nn(p+vec2(e,0.))-nn(p-vec2(e,0.)),nn(p+vec2(0.,e))-nn(p-vec2(0.,e))); }
    void main(){ vec3 p=w*uU+uO, v=normalize(cameraPosition-w); float d=length(cameraPosition-w)*uU, t=uT; vec2 g=gr(p.xz*.011+t*vec2(.0022,.0014),.006)*1.3+gr(p.xz*.037+t*vec2(-.004,.005),.008)*.8+gr(p.xz*.0016-t*.0004,.006)*1.0; g*=mix(1.,.35,smoothstep(100.,900.,d)); vec3 n=normalize(vec3(-g.x*2.2,1.,-g.y*2.2)); float nv=max(dot(n,v),0.02), f=.03+.97*pow(1.-nv,5.); vec3 r=reflect(-v,n);
      r.y=abs(r.y)+.02; vec3 sk=sky(normalize(r))*.92, dp=mix(vec3(.075,.17,.215),vec3(.12,.25,.28),nn(p.xz*.004+.3)); vec3 c=mix(dp,sk,min(1.,f*.95+.10)); c+=vec3(1.,.95,.82)*pow(max(dot(r,s),0.),160.)*.8*smoothstep(1400.,200.,d); gl_FragColor=vec4(c,1.);\n#include <fog_fragment>\n}` });
}

// ---------- 木と草むら ----------
// 葉は、枝先のかたまりを描いた小さな札をたくさん重ねる。光は頂点で計算し、画素では絵を1回読むだけにして軽くする
function leafTexture() {
  const S = 512, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d'), r = RND(97531), leaf = (x, y, a, l, w, t) => { g.save(); g.translate(x, y); g.rotate(a); const k = g.createLinearGradient(0, 0, l, 0), b = 62 + t * 118, u = r() * 22; k.addColorStop(0, `rgb(${b * .60 + u * .3 | 0},${b * .82 | 0},${b * .30 | 0})`); k.addColorStop(1, `rgb(${b * .84 + u | 0},${b * 1.04 | 0},${b * .42 | 0})`); g.fillStyle = k; g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(l * .25, -w, l * .7, -w * .8, l, 0); g.bezierCurveTo(l * .7, w * .8, l * .25, w, 0, 0); g.fill(); g.strokeStyle = `rgba(${b * .5 | 0},${b * .62 | 0},${b * .25 | 0},.6)`; g.lineWidth = 1; g.beginPath(); g.moveTo(l * .05, 0); g.lineTo(l * .92, 0); g.stroke(); g.restore(); };
  for (let q = 0; q < 4; q++) {
    const ox = (q & 1) * 256 + 128, oy = (q >> 1) * 256 + 128; g.save(); g.beginPath(); g.rect(ox - 126, oy - 126, 252, 252); g.clip(); const n = 7 + q; for (let pass = 0; pass < 3; pass++) for (let b = 0; b < n; b++) { const a = b / n * 6.283 + r() * .6, L = 62 + r() * 44; if (!pass) { g.strokeStyle = 'rgb(58,48,34)'; g.lineWidth = 2.4; g.beginPath(); g.moveTo(ox, oy); g.lineTo(ox + Math.cos(a) * L, oy + Math.sin(a) * L); g.stroke(); } const m = 12 + (r() * 5 | 0); for (let i = 0; i < m; i++) { const t = (i + r()) / m, x = ox + Math.cos(a) * L * t + (r() - .5) * 26, y = oy + Math.sin(a) * L * t + (r() - .5) * 26, l = 14 + r() * 11; if (Math.hypot(x - ox, y - oy) > 100) continue; leaf(x, y, a + (r() - .5) * 2.4, l, l * (.24 + r() * .12), .12 + pass * .28 + r() * .32); } } g.restore();
  }
  // 透明な所にも葉の色を敷く（縮小した時に縁が黒くならない）
  const im = g.getImageData(0, 0, S, S), d = im.data; for (let i = 0; i < d.length; i += 4) if (d[i + 3] < 8) { d[i] = 72; d[i + 1] = 92; d[i + 2] = 36; d[i + 3] = 0; } const t = new THREE.DataTexture(new Uint8Array(d.buffer.slice(0)), S, S); t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 2; t.needsUpdate = true; return t;
}
export function leafMaterial(sun) {
  const m = new THREE.ShaderMaterial({ fog: true, side: THREE.DoubleSide, alphaToCoverage: true, uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), t: { value: leafTexture() }, s: { value: sun }, uT: U.uT }, vertexShader: `attribute vec3 aL; varying vec3 vC; varying vec2 vU; varying float vK; uniform vec3 s; uniform float uT;
#include <fog_pars_vertex>
    void main(){ vec4 p=vec4(position,1.); float sd=fract(instanceMatrix[3].x*.371+instanceMatrix[3].z*.193), sw=sin(uT*1.1+instanceMatrix[3].x*.7+position.y)*.018+sin(uT*2.3+position.x*2.+instanceMatrix[3].z)*.010; p.xz+=sw*position.y*step(.5,aL.y); mat3 im=mat3(instanceMatrix); vec3 n=normalize(im*normal); float d=dot(n,s);
      vec3 sunC=vec3(1.,.94,.82)*3.0*(smoothstep(-.35,1.,d)*.95+.05)*aL.x, sky=mix(vec3(.30,.31,.24),vec3(.62,.74,.98),n.y*.5+.5)*(.25+.95*aL.x); vC=(sunC+sky)*mix(vec3(.66,.80,.56),vec3(1.0,.97,.66),sd)*.30; if(aL.y<.5) vC=(sunC+sky)*.30; vK=aL.y; vU=uv; vec4 mvPosition=modelViewMatrix*(instanceMatrix*p); gl_Position=projectionMatrix*mvPosition;
#include <fog_vertex>
    }`, fragmentShader: `uniform sampler2D t; varying vec3 vC; varying vec2 vU; varying float vK;
#include <common>
#include <fog_pars_fragment>
    void main(){ vec4 c=texture2D(t,vU); if(vK>.5){ vec2 q=fwidth(vU)*512.; float l=max(0.,log2(max(q.x,q.y))); c.a*=1.+l*.42; float a=clamp((c.a-.42)/max(fwidth(c.a),.0001)+.5,0.,1.); if(a<.12) discard; c.a=a; } else c=vec4(.105,.085,.066,1.); gl_FragColor=vec4(c.rgb*vC,c.a);
#include <tonemapping_fragment>
#include <colorspace_fragment>
#include <fog_fragment>
    }` }); return m;
}
const T3 = THREE.Vector3;
// lobes: [x,y,z,rx,ry,rz]。cards=札の数, sz=札の大きさ
function plant(lobes, trunk, cards, seed, sz) {
  const P = [], N = [], H = [], UV = [], r = RND(seed), tri = (q, n, l, k, uv) => { for (let i = 0; i < 3; i++) { P.push(q[i].x, q[i].y, q[i].z); N.push(n[i].x, n[i].y, n[i].z); H.push(l[i], k, 0); UV.push(...(uv ? uv[i] : [0, 0])); } };
  if (trunk) for (const [x0, y0, z0, x1, y1, z1, r0, r1] of trunk) for (let i = 0; i < 5; i++) { const p = (q, t) => { const a = q / 5 * 6.283, R = r0 + (r1 - r0) * t; return new T3(x0 + (x1 - x0) * t + Math.cos(a) * R, y0 + (y1 - y0) * t, z0 + (z1 - z0) * t + Math.sin(a) * R); }, n = q => new T3(Math.cos(q / 5 * 6.283), .1, Math.sin(q / 5 * 6.283)); tri([p(i, 0), p(i, 1), p(i + 1, 0)], [n(i), n(i), n(i + 1)], [1, .6, 1], 0); tri([p(i + 1, 0), p(i, 1), p(i + 1, 1)], [n(i + 1), n(i), n(i + 1)], [1, .6, .6], 0); }
  const top = Math.max(...lobes.map(l => l[1] + l[4])), lo = Math.min(...lobes.map(l => l[1] - l[4])), cx = lobes.reduce((s, l) => s + l[0], 0) / lobes.length, cz = lobes.reduce((s, l) => s + l[2], 0) / lobes.length, V = lobes.map(l => l[3] * l[4]), Vs = V.reduce((a, b) => a + b, 0);
  for (let i = 0; i < cards; i++) {
    let w = r() * Vs, k = 0; while (k < V.length - 1 && (w -= V[k]) > 0) k++; const [x, y, z, a, b, c] = lobes[k], u = r() * 6.283, v = Math.asin(r() * 1.9 - .9), d = new T3(Math.cos(u) * Math.cos(v), Math.sin(v), Math.sin(u) * Math.cos(v)), f = .45 + .5 * Math.sqrt(r()), o = new T3(x + d.x * a * f, y + d.y * b * f, z + d.z * c * f), s = sz * (.75 + r() * .5), nn = d.clone().multiplyScalar(.75).add(new T3(r() - .5, r() * .6 - .1, r() - .5)).normalize(), e1 = new T3(r() - .5, (r() - .5) * .6, r() - .5).cross(nn).normalize().multiplyScalar(s), e2 = new T3().crossVectors(nn, e1).normalize().multiplyScalar(s), t = r() * 4 | 0, tu = (t & 1) * .5, tv = (t >> 1) * .5, uv = [[tu + .01, tv + .01], [tu + .49, tv + .01], [tu + .49, tv + .49], [tu + .01, tv + .49]], q = [o.clone().sub(e1).sub(e2), o.clone().add(e1).sub(e2), o.clone().add(e1).add(e2), o.clone().sub(e1).add(e2)];
    const nm = q.map(p => new T3((p.x - cx) * .5 + (p.x - x) / a, (p.y - lo) / (top - lo) * 1.5 - .25 + (p.y - y) / b * .6, (p.z - cz) * .5 + (p.z - z) / c).normalize()), L = q.map(p => { const h = (p.y - lo) / (top - lo), e = Math.min(1, Math.hypot((p.x - x) / a, (p.y - y) / b, (p.z - z) / c)); return Math.max(.12, Math.min(1, .10 + .55 * h + .42 * e * e - .08)); }); tri([q[0], q[1], q[2]], [nm[0], nm[1], nm[2]], [L[0], L[1], L[2]], 1, [uv[0], uv[1], uv[2]]); tri([q[0], q[2], q[3]], [nm[0], nm[2], nm[3]], [L[0], L[2], L[3]], 1, [uv[0], uv[2], uv[3]]);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('aL', new THREE.Float32BufferAttribute(H, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2)); return g;
}
const LOB = [[[0, 4.6, 0, 1.9, 1.5, 1.8], [1.2, 3.7, .5, 1.3, 1.0, 1.2], [-1.3, 3.8, -.3, 1.3, 1.0, 1.3], [.1, 3.6, -1.3, 1.2, .9, 1.1], [.3, 3.4, 1.2, 1.1, .8, .9]], [[0, 5.2, 0, 1.3, 1.7, 1.3], [.6, 3.7, .5, 1.2, 1.1, 1.1], [-.7, 3.5, -.3, 1.1, 1.0, 1.1], [0, 6.4, .1, .8, 1.0, .8]], [[0, .5, 0, 1.0, .75, .9], [.8, .36, .3, .7, .55, .7], [-.7, .4, -.35, .75, .6, .7]]];
const TRK = [[[0, 0, 0, .1, 2.9, 0, .17, .11], [.1, 2.7, 0, .9, 3.9, .4, .08, .03], [.05, 2.5, 0, -1.0, 3.8, -.2, .08, .03], [.1, 2.9, 0, 0, 4.4, 0, .1, .03]], [[0, 0, 0, -.1, 3.2, 0, .15, .09], [-.05, 2.6, 0, .5, 3.7, .4, .06, .03]], null];
// [近く, 中ほど, 遠く, とても遠く]
export const farTree = () => plant(LOB[0], null, 9, 77, 2.3);   // 奥の山の木。数で見せる
export const plants = () => LOB.map((l, i) => [plant(l, TRK[i], [190, 150, 60][i], 31 + i, [.62, .56, .44][i]), plant(l, TRK[i] && TRK[i].slice(0, 2), [74, 60, 26][i], 51 + i, [.92, .84, .62][i]), plant(l, TRK[i] && TRK[i].slice(0, 1), [24, 20, 9][i], 7, [1.5, 1.35, .95][i]), plant(l, null, [9, 8, 4][i], 7, [2.25, 2.0, 1.3][i])]);

// ---------- 遠くに広がる街（壊さない背景）----------
export function townMaterial() { return photo({ flatShading: true, side: THREE.DoubleSide }, { key: 'town', vcommon: 'attribute vec4 aW; varying vec4 vW; varying vec3 vNw;', vert: 'vec3 transformed=position; vW=aW; vNw=normal;', fcommon: 'varying vec4 vW; varying vec3 vNw;' + GFUN, frag: `gset(); float sd=vW.z, kd=vW.w; vec3 tn=mix(mix(vec3(.93,.92,.88),vec3(.80,.77,.70),fract(sd*7.3)),mix(vec3(.74,.79,.82),vec3(.86,.74,.64),fract(sd*3.1)),step(.55,fract(sd*11.7)));
  float d=dot(pc(vW.xy*.11,0.),vec3(.33)), st=vn(vec2(vW.x*.7,vW.y*.07+sd*9.))*vn(vec2(vW.x*2.1,sd*30.));
  if(kd>.5){ pCol=mix(gc(.12,2.)*.8,vec3(.09,.12,.045),smoothstep(.5,.7,fb(Gp*.08+sd*5.))*.75); } else { pCol=vec3(.27,.262,.24)*tn*(.45+1.3*d); pCol*=1.-.62*smoothstep(.16,.46,st);
    float bw=2.6+fract(sd*17.)*1.6, fh=3.1; vec2 c=vec2(vW.x/bw,vW.y/fh), f=fract(c), id=floor(c); float r=fract(sin(dot(id,vec2(12.9,78.2))+sd*99.)*43758.5), aa=fwidth(c.y)*1.2+.02; float wn=smoothstep(.16,.16+aa,f.x)*smoothstep(.84,.84-aa,f.x)*smoothstep(.28,.28+aa,f.y)*smoothstep(.82,.82-aa,f.y); wn*=step(.6,c.y)*step(r,.93); pCol=mix(pCol,mix(vec3(.022,.027,.03),vec3(.16,.17,.17),step(.8,r)*.8),wn*(1.-smoothstep(.5,1.4,fwidth(c.x))*.4)); pCol*=mix(.72,1.,smoothstep(0.,.05,f.y)); 
    pCol=mix(pCol,vec3(.07,.095,.03),smoothstep(.62,.8,fb(vec2(vW.x*.06+sd*7.,vW.y*.05))+.22*smoothstep(9.,0.,vW.y))*.8); } pRough=.92;` }); }
