// 質感。実物を撮影した素材(assets/)を1つの配列テクスチャにまとめ、全部の物に同じ仕組みで貼る。
import * as THREE from 'three';
import { GLTFLoader } from '../lib/GLTFLoader.js';
import { prepare } from './human.js';
import { mergeGeometries, mergeVertices } from '../lib/BufferGeometryUtils.js';
import { S, NX, NY, NZ, OX, OZ } from './physics.js';

// 素材の番号（assets/cNN.webp = 色, nNN.jpg = 凹凸(RG)+ざらつき(B)）
export const L = { WALL: 0, PEEL: 1, SLAB: 2, FRAC: 3, BRICK: 4, BRICKP: 5, SOIL: 6, DUSTY: 7, RUBBLE: 8, RUST: 9, PAINT: 10, STEEL: 11, FENCE: 12, GREEN: 13, INNER: 14, IRON: 15, CLAY: 16, WOOD: 17, TIMBER: 18, KAWARA: 19, SHEET: 20, ASPHALT: 21, GRASS: 22 };
const N = 23;
export const U = { uHole: { value: new THREE.Vector4(0, .4, 0, 0) }, uHBox: { value: new THREE.Vector4(1, 1, -1, -1) }, uHead: { value: new THREE.Vector4(0, 0, 0, 0) }, uHeadD: { value: new THREE.Vector4(1, 0, 0, .02) }, uGX: { value: 0 }, tDome: { value: null }, uO: { value: new THREE.Vector3() }, uT: { value: 0 }, tC: { value: null }, tN: { value: null }, tSky: { value: null }, uMach: { value: [new THREE.Vector4(0, 0, 1, 0), new THREE.Vector4(0, 0, 1, 0)] }, tNo: { value: noiseTex() }, uSee: { value: new THREE.Vector3(0, 0, 0) }, uIn: { value: new THREE.Vector4(0, 0, 0, 1) }, uBox: { value: new THREE.Vector4(0, 0, 0, 0) }, uCut: { value: 0 }, uU: { value: 1 } };
// 1単位が何mか（敷地ごとの縮尺）。写真の貼り方を実寸にそろえる
export const setUnit = u => { U.uU.value = u; };
// 重機と視点の間をふさぐ建物を、網目状に透かす。
// 透かす素材(see=true)はiPhoneのGPUでとても重い（隠れた所を描かずに済ませる仕組みが効かなくなる）ので、本当に隠れている間だけ使う
export const seeThrough = (x, y, z) => U.uSee.value.set(x, y, z);
// 透かし。uIn = 天井の下面の高さ・足元の高さ・室内の明かり(0なら外)・人の大きさ、uBox = 今いる建物の範囲(x0,z0,x1,z1)
// 人が建物の中に居る時は、その建物を縦の断面で見せる: 人より手前を、下から屋上まで取り払う。奥の部屋・階段・上の階は残る。大きく見下ろした時だけ、天井から上も奥へ uCut ぶん開いて間取りを見せる。外に居て物陰に隠れた時は、間に丸い窓をあける（uHole）。
// 窓は「画面の上での丸」で決め、その中では手前の建物を裏の壁まで丸ごと取り払う。筒の形で削ると、壁の断面や部屋の中が見えてしまう。カメラが建物に入った時は、その建物(uHBox)の手前を全部取り払う
const INBOX = '(uIn.z>.001&&vWp.x>uBox.x&&vWp.z>uBox.y&&vWp.x<uBox.z&&vWp.z<uBox.w)';
const SEE = `if(max(uHole.x,uHole.z)>.001){ vec2 hd=normalize(cameraPosition.xz-uSee.xz); if(vWp.y>uHole.w&&dot(vWp.xz-uSee.xz,hd)>uHole.y){ vec3 ha=uSee-cameraPosition, hv=vWp-cameraPosition; float hl=length(ha), ht=max(1e-4,dot(hv,ha)/hl), hr=length(hv-ha/hl*ht)/ht*hl, hR=vWp.x>uHBox.x&&vWp.z>uHBox.y&&vWp.x<uHBox.z&&vWp.z<uHBox.w?max(uHole.x,uHole.z):uHole.x, sa=smoothstep(hR*.95,hR,hr); if(sa<1.&&sa<=fract(52.9829189*fract(dot(floor(gl_FragCoord.xy),vec2(.06711056,.00583715))))) discard; } }`;
// 取り払って見せている壁を、うっすらした膜で残す。本当に壊した所には何も出ないので、見分けがつく
export function ghostMaterial() { return new THREE.ShaderMaterial({ uniforms: { uSee: U.uSee, uHole: U.uHole, uHBox: U.uHBox, uGh: { value: .07 } }, transparent: true, depthWrite: false, vertexShader: 'varying vec3 vWp, vN; void main(){ vec4 w=modelMatrix*vec4(position,1.); vWp=w.xyz; vN=normal; gl_Position=projectionMatrix*viewMatrix*w; }', fragmentShader: `uniform vec3 uSee; uniform vec4 uHole; uniform vec4 uHBox; uniform float uGh; varying vec3 vWp, vN; void main(){ float gk=0.; if(max(uHole.x,uHole.z)>.001){ vec2 hd=normalize(cameraPosition.xz-uSee.xz); if(vWp.y>uHole.w&&dot(vWp.xz-uSee.xz,hd)>uHole.y){ vec3 ha=uSee-cameraPosition, hv=vWp-cameraPosition; float hl=length(ha), ht=max(1e-4,dot(hv,ha)/hl), hr=length(hv-ha/hl*ht)/ht*hl, hR=vWp.x>uHBox.x&&vWp.z>uHBox.y&&vWp.x<uHBox.z&&vWp.z<uHBox.w?max(uHole.x,uHole.z):uHole.x; gk=1.-smoothstep(hR*.96,hR,hr); } } if(gk<.01) discard; gl_FragColor=vec4(vec3(.9,.93,.97),uGh*gk*(abs(vN.y)>.5?.5:abs(vN.x)>.5?1.7:1.)); }` }); }
// むら模様（R=なめらかな1段, G=3段重ね）。毎画素で計算すると重いので先に作っておく
function noiseTex() {
  const n = 256, d = new Uint8Array(n * n * 2), lat = (k, s) => { const a = new Float32Array(k * k); let v = s; for (let i = 0; i < k * k; i++) { v = v * 16807 % 2147483647; a[i] = v / 2147483647; } return (x, y) => { x *= k; y *= k; const X = Math.floor(x), Y = Math.floor(y); let f = x - X, g = y - Y; f = f * f * (3 - 2 * f); g = g * g * (3 - 2 * g); const q = (i, j) => a[(i % k) + (j % k) * k]; return (q(X, Y) * (1 - f) + q(X + 1, Y) * f) * (1 - g) + (q(X, Y + 1) * (1 - f) + q(X + 1, Y + 1) * f) * g; }; };
  const a = lat(16, 77), b = lat(37, 991), c = lat(82, 4711); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const u = x / n, v = y / n, i = (x + y * n) * 2, p = a(u, v); d[i] = p * 255; d[i + 1] = (p * .55 + b(u, v) * .3 + c(u, v) * .15) * 255; }
  const t = new THREE.DataTexture(d, n, n, THREE.RGFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.unpackAlignment = 1; t.needsUpdate = true; return t;
}

export async function loadAssets(renderer, progress) {
  const gl = renderer.getContext(), base = new URL('../assets/', import.meta.url);
  let done = 0; const total = N * 2 + 7, tick = () => progress(++done / total);
  const bitmap = async u => { const r = await fetch(new URL(u, base)); if (!r.ok) throw new Error(u); const b = await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }); return b; };
  const array = async (pre, ext, size) => {
    const g = gl.createTexture(), T = gl.TEXTURE_2D_ARRAY;
    renderer.state.bindTexture(T, g); gl.texStorage3D(T, Math.log2(size) + 1, gl.RGBA8, size, size, N);
    for (let i = 0; i < N; i += 4) await Promise.all([0, 1, 2, 3].map(async k => {
      const l = i + k; if (l >= N) return; const b = await bitmap(`${pre}${String(l).padStart(2, '0')}.${ext}`);
      renderer.state.bindTexture(T, g); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texSubImage3D(T, 0, 0, 0, l, size, size, 1, gl.RGBA, gl.UNSIGNED_BYTE, b); b.close(); tick();
    }));
    renderer.state.bindTexture(T, g); gl.generateMipmap(T);
    gl.texParameteri(T, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(T, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(T, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(T, gl.TEXTURE_WRAP_T, gl.REPEAT);
    const an = gl.getExtension('EXT_texture_filter_anisotropic'); if (an) gl.texParameterf(T, an.TEXTURE_MAX_ANISOTROPY_EXT, 2);
    const t = new THREE.DataArrayTexture(null, 1, 1, 1); renderer.properties.get(t).__webglTexture = g; renderer.properties.get(t).__webglInit = true; return t;
  };
  U.tC.value = await array('c', 'webp', 1024); U.tN.value = await array('n', 'jpg', 512);
  // 撮影された廃墟の空の光（太陽は別に置くので弱めてある）
  { const b = await bitmap('env.png'), c = document.createElement('canvas'); c.width = 256; c.height = 128; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(b, 0, 0); const d = x.getImageData(0, 0, 256, 128).data, f = new Float32Array(256 * 128 * 4);
    for (let y = 0; y < 128; y++) for (let i = 0; i < 256; i++) { const s = (y * 256 + i) * 4, o = ((127 - y) * 256 + i) * 4; for (let k = 0; k < 3; k++) f[o + k] = (d[s + k] / 255) ** 3 * 9; const l = (f[o] + f[o + 1] + f[o + 2]) / 3; f[o] = f[o] * .55 + l * .50; f[o + 1] = f[o + 1] * .55 + l * .46; f[o + 2] = f[o + 2] * .55 + l * .40; f[o + 3] = 1; }
    const t = new THREE.DataTexture(f, 256, 128, THREE.RGBAFormat, THREE.FloatType); t.mapping = THREE.EquirectangularReflectionMapping; t.magFilter = t.minFilter = THREE.NearestFilter; t.needsUpdate = true;
    const half = new Uint16Array(f.length); for (let i = 0; i < f.length; i++) half[i] = THREE.DataUtils.toHalfFloat(f[i]); const h = new THREE.DataTexture(half, 256, 128, THREE.RGBAFormat, THREE.HalfFloatType); h.mapping = t.mapping; h.magFilter = h.minFilter = THREE.LinearFilter; h.needsUpdate = true;
    const p = new THREE.PMREMGenerator(renderer); U.env = p.fromEquirectangular(h).texture; tick(); }
  { const t = U.tDome.value = new THREE.Texture(await bitmap('sky.webp')); t.wrapS = THREE.RepeatWrapping; t.generateMipmaps = false; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; tick(); }
  const models = {}, gltf = new GLTFLoader();
  await Promise.all(['aircon'].map(async n => { models[n] = (await gltf.loadAsync(new URL(n + '.glb', base).href)).scene; models[n].traverse(o => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; skyLit(o.material); } }); tick(); }));
  const human = prepare(await gltf.loadAsync(new URL('worker.glb', base).href), skyLit); return { env: U.env, models, human };
}

// ---- 奥まった所が暗くなる環境光。0.6mの格子に「上からどれだけ光が届くか」を持つ ----
export class Sky {
  constructor() {
    this.px = this.x0 = 0; this.x1 = 79; this.widen(80);
  }
  widen(w) {   // 横に長い敷地では、格子ごと作り直す
    if (this.w === w) return; this.w = w; const NX = w; if (this.tex) this.tex.dispose(); U.uGX.value = (w - 80) * S;
    this.occ = new Float32Array(NX * NY * NZ); this.lit = new Float32Array(NX * NY * NZ).fill(1); this.data = new Uint8Array(NX * NY * NZ).fill(255);
    this.tex = new THREE.Data3DTexture(this.data, NX, NZ, NY); this.tex.format = THREE.RedFormat; this.tex.minFilter = this.tex.magFilter = THREE.LinearFilter; this.tex.unpackAlignment = 1; this.tex.needsUpdate = true; U.tSky.value = this.tex; this.y = -1;
  }
  blank() { this.did = false; this.was = -1; this.lit.fill(1); this.data.fill(255); this.tex.needsUpdate = true; this.y = -1; }
  at(a, b, c) { return a < 0 || b < 0 || c < 0 || a >= this.w || b >= NY || c >= NZ ? 1 : this.lit[a + this.w * (c + NZ * b)]; }
  // 横に長い敷地では、今いる所の前後だけを計算し直す（x0〜x1）。全部やり直すのは組み立てた時だけ
  fill(C, D, all) {
    const NX = this.w, o = this.occ, W = NX * NZ, wide = NX > 80 && !all, g = Math.round((this.px - OX) / S), x0 = this.x0 = wide ? Math.max(0, g - 48) : 0, x1 = this.x1 = wide ? Math.min(NX - 1, g + 48) : NX - 1;
    if (wide) for (let k = 0; k < W * NY; k += NX) o.fill(0, k + x0, k + x1 + 1); else o.fill(0);
    for (let i = 0; i < C.n; i++) if (C.state[i] === 1) { const a = C.gx[i]; if (a >= x0 && a <= x1) o[a + NX * C.gz[i] + W * C.gy[i]] = C.type[i] === 5 ? .2 : .92; }
    for (const I of C.islands) for (const i of I.cells) { const a = C.gx[i], c = C.gz[i], b = Math.max(0, C.gy[i] + Math.round((I.p[1] - I.c[1]) / S)); if (b < NY && a >= x0 && a <= x1) o[a + NX * c + W * b] = .8; }
    for (let i = 0; i < D.hi; i++) { if (!D.alive[i]) continue; const a = (D.x[i] - OX) / S | 0, b = D.y[i] / S | 0, c = (D.z[i] - OZ) / S | 0; if (a < x0 || c < 0 || a > x1 || c >= NZ || b >= NY || b < 0) continue; const k = a + NX * c + W * b, r = D.r[i]; o[k] = Math.min(.92, o[k] + r * r * r * 21); }
  }
  // 数フレームに分けて更新する。建物が壊れていない間（瓦礫だけが動いている時）は、間をあけてやり直す
  step(C, D, all) {
    do {
      if (this.y < 0) { if (!all && this.was === C.standing && !C.islands.length && (this.rest = (this.rest || 0) + 1) < 26) return; this.rest = 0; this.was = C.standing; this.fill(C, D, all || !this.did); this.did = true; this.y = NY - 1; }
      for (let n = 0; n < 5 && this.y >= 0; n++, this.y--) this.layer(this.y);
      if (this.y < 0) { this.tex.needsUpdate = true; if (all) return; }
    } while (all);
  }
  layer(y) {   // 上の段から届いた光(t)を先に1面ぶん作り、まわり9マスを決まった割合で混ぜる
    const NX = this.w, W = NX * NZ, o = this.occ, l = this.lit, d = this.data, k0 = W * y, x0 = this.x0, x1 = this.x1, t = this.t && this.t.length === W ? this.t : (this.t = new Float32Array(W));
    if (y === NY - 1) { l.fill(1, k0, k0 + W); return; }
    const u = k0 + W, p0 = x0 > 0 ? x0 - 1 : 0, p1 = x1 < NX - 1 ? x1 + 1 : x1, a0 = x0 > 1 ? x0 : 1, a1 = x1 < NX - 2 ? x1 : NX - 2;
    for (let z = 0; z < NZ; z++) for (let i = NX * z + p0, e = NX * z + p1; i <= e; i++) t[i] = l[u + i] * (1 - o[u + i]);
    for (let z = 0; z < NZ; z++) {
      const r = NX * z; if (!z || z === NZ - 1) { l.fill(1, k0 + r + x0, k0 + r + x1 + 1); d.fill(255, k0 + r + x0, k0 + r + x1 + 1); continue; } if (!x0) { l[k0 + r] = 1; d[k0 + r] = 255; } if (x1 === NX - 1) { l[k0 + r + x1] = 1; d[k0 + r + x1] = 255; }
      let i = r + a0, A = t[i - 1 - NX] + t[i - 1 + NX], a = t[i - 1], B = t[i - NX] + t[i + NX], b = t[i];
      for (const e = r + a1; i <= e; i++) { const D = t[i + 1 - NX] + t[i + 1 + NX], c = t[i + 1], v = .32 * b + .12 * (a + c + B) + .05 * (A + D); l[k0 + i] = v; d[k0 + i] = 255 * Math.sqrt(v); A = B; B = D; a = b; b = c; }
    }
  }
}

// ---- 共通の貼り付け処理 ----
const FUN = `
uniform highp sampler2DArray tC; uniform highp sampler2DArray tN; uniform highp sampler3D tSky; uniform vec4 uMach[2];
varying vec3 vWp;
vec3 pc(vec2 u,float l){ vec3 c=texture(tC,vec3(u,l)).rgb; return c*c*(c*.3053+.6822)+c*.01252; }
vec4 pn(vec2 u,float l){ vec3 n=texture(tN,vec3(u,l)).rgb; vec2 q=n.xy*2.-1.; return vec4(q,sqrt(max(.05,1.-dot(q,q))),n.z); }
uniform sampler2D tNo; uniform float uU; uniform vec3 uO; uniform float uT; uniform vec4 uHead; uniform vec4 uHeadD; uniform float uGX; uniform vec4 uIn; uniform vec4 uBox; uniform float uCut; uniform vec4 uHole; uniform vec4 uHBox; uniform vec3 uSee;
float vn(vec2 p){ return texture(tNo,p*.0625).r; }
float fb(vec2 p){ return texture(tNo,p*.0625).g; }
float skyAt(vec3 p){ vec3 q=(p-vec3(${OX}.,0.,${OZ}.))/vec3(48.+uGX,${(NY * S).toFixed(1)},${(NZ * S).toFixed(1)}); if(q.x<0.||q.z<0.||q.x>1.||q.z>1.||q.y>1.) return 1.; float s=texture(tSky,vec3(q.x,q.z,max(q.y,.018))).r; return s*s; }
vec3 pCol; vec3 pNor; float pRough; float pMetal=0.; float pAO=1.;`;
const VERTW = `{ vec4 wq=vec4(transformed,1.);
#ifdef USE_INSTANCING
wq=instanceMatrix*wq;
#endif
vWp=(modelMatrix*wq).xyz; }`;
const AO = (off) => `
{ vec3 gn=normalize(cross(dFdx(vWp),dFdy(vWp))); float s=skyAt(vWp+gn*${off}); s=mix(.06,1.,s)*pAO; reflectedLight.indirectDiffuse*=s; reflectedLight.indirectSpecular*=s*s; reflectedLight.directDiffuse*=mix(.72,1.,min(1.,s*1.6));
  if(uHead.w>.001){ vec3 hl=uHead.xyz-vWp; float hd=length(hl); hl/=max(hd,.01); vec3 hn=inverseTransformDirection(geometryNormal,viewMatrix); float hc=smoothstep(-.45,.6,dot(-hl,uHeadD.xyz)); reflectedLight.directDiffuse+=diffuseColor.rgb*vec3(1.,.93,.80)*(max(dot(hn,hl),0.)*.85+.15)*uHead.w*(.3+hc)/(1.+hd*hd*uHeadD.w); }
  if(${INBOX}&&vWp.y<uIn.x+.3){ vec3 fl=vec3(uSee.x,min(uIn.x-.1,uIn.y+2.3*uIn.w),uSee.z)-vWp; float fd=length(fl)/uIn.w; vec3 fn=inverseTransformDirection(geometryNormal,viewMatrix); reflectedLight.indirectDiffuse+=diffuseColor.rgb*vec3(1.,.96,.88)*uIn.z*(.42+.58*max(0.,dot(fn,normalize(fl))*.6+.4))/(1.+fd*fd*.045); } }`;   // ヘッドライト: 前だけでなく横まで広く届く（105度まで）

// 空からの光。撮影した空の明るさを9つの数にまとめた物（tools の sh で求めた）。つやのない面はこれで足り、画像を何度も読まずに済む
const ENV = `
vec3 envSH(vec3 n){ return max(vec3(0.),vec3(.3607,.3563,.3773)+vec3(-.1038,-.1107,-.1276)*n.x+vec3(.0759,.1007,.1704)*n.y+vec3(.0543,.0589,.0698)*n.z+vec3(-.1240,-.1317,-.1544)*n.x*n.y+vec3(.0656,.0713,.0867)*n.y*n.z+vec3(.0063,.0053,.0051)*(3.*n.y*n.y-1.)+vec3(-.0405,-.0450,-.0563)*n.x*n.z+vec3(.0262,.0267,.0297)*(n.x*n.x-n.z*n.z)); }`;
const ENVL = `{ vec3 wn=inverseTransformDirection(geometryNormal,viewMatrix); iblIrradiance+=PI*envSH(wn)*envMapIntensity; if(material.roughness<.6) radiance+=getIBLRadiance(geometryViewDir,geometryNormal,material.roughness); else radiance+=envSH(inverseTransformDirection(normalize(mix(reflect(-geometryViewDir,geometryNormal),geometryNormal,pow4(material.roughness))),viewMatrix))*envMapIntensity; }`;
export function photo(o, { vert = '', vcommon = '', fcommon = '', frag, off = '.34', key, see = false, fog = '' }) {
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, ...o });
  m.customProgramCacheKey = () => key;
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { tC: U.tC, tN: U.tN, tSky: U.tSky, uMach: U.uMach, tNo: U.tNo, uSee: U.uSee, uIn: U.uIn, uBox: U.uBox, uCut: U.uCut, uHole: U.uHole, uHBox: U.uHBox, uU: U.uU, uO: U.uO, uT: U.uT, uHead: U.uHead, uHeadD: U.uHeadD, uGX: U.uGX }, m.userData.uniforms || {});
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;\n' + vcommon).replace('#include <begin_vertex>', vert || '#include <begin_vertex>').replace('#include <project_vertex>', '#include <project_vertex>\n' + VERTW);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + FUN + fcommon)
      .replace('#include <map_fragment>', `${see ? SEE : ''} pNor=vec3(0.,0.,1.); pRough=.9; vec3 pT=vec3(0.),pB=vec3(0.);\n${frag}\n ${see ? 'if(!gl_FrontFacing){ pCol=vec3(.045,.042,.04); pNor=vec3(0.,0.,1.); }' : ''} diffuseColor.rgb*=pCol;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=clamp(roughness*pRough,.05,1.);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=pMetal;')
      .replace('#include <normal_fragment_maps>', 'if(dot(pT,pT)>0.) normal=normalize(pT*pNor.x+pB*pNor.y+normal*pNor.z);')
      .replace('#include <lights_fragment_maps>', ENVL).replace('#include <lights_physical_pars_fragment>', '#include <lights_physical_pars_fragment>' + ENV)
      .replace('#include <aomap_fragment>', AO(off)); if (fog) s.fragmentShader = s.fragmentShader.replace('#include <fog_fragment>', fog);
  };
  return m;
}
export function skyLit(m) {
  m.customProgramCacheKey = () => 'skylit'; m.envMapIntensity = 1;
  m.onBeforeCompile = s => { Object.assign(s.uniforms, { tC: U.tC, tN: U.tN, tSky: U.tSky, uMach: U.uMach, tNo: U.tNo, uSee: U.uSee, uIn: U.uIn, uBox: U.uBox, uCut: U.uCut, uHole: U.uHole, uHBox: U.uHBox, uU: U.uU, uO: U.uO, uT: U.uT, uHead: U.uHead, uHeadD: U.uHeadD, uGX: U.uGX }); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;').replace('#include <project_vertex>', '#include <project_vertex>\n' + VERTW); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + FUN).replace('#include <aomap_fragment>', '#include <aomap_fragment>\n' + AO('.34')); };
  return m;
}
export const machineShadow = (x, z, c, s, k = 0) => U.uMach.value[k].set(x, z, c, s);

// 箱に貼る: 元の位置(vRest)と面の向き(vFace)から、面ごとにまっすぐ貼る
const BOXV = 'varying vec3 vRest; varying vec3 vFace; varying vec3 vAx; varying vec3 vAy; varying vec3 vAz;';
const BOXF = `vec3 an=abs(vFace); vec2 q; if(an.x>an.y&&an.x>an.z){ q=vRest.zy; pT=normalize(vAz); pB=normalize(vAy);} else if(an.y>an.z){ q=vRest.xz; pT=normalize(vAx); pB=normalize(vAz);} else { q=vRest.xy; pT=normalize(vAx); pB=normalize(vAy);}`;

// ---- 建物の仕上げ ----
// A=表の素材, B=はげた所の素材, ra/rb=1mあたりの繰り返し, ta/tb=色味, bias=はげやすさ, kind=汚れ方
export const SURF = {}, SURFS = [];
{
  const add = (name, o) => { SURF[name] = SURFS.length; SURFS.push({ A: 0, B: -1, ra: .31, rb: .36, ta: [1, 1, 1], tb: [1, 1, 1], bias: 0, bump: 1, metal: 0, rough: 1, kind: 0, streak: 1, ...o }); };
  add('PLASTER', { A: L.WALL, B: L.PEEL, ta: [1.5, 1.5, 1.46], tb: [.88, .86, .82], bias: -.05, kind: 8 });
  add('CONC', { A: L.PEEL, B: L.SLAB, ta: [.95, .94, .9], tb: [.85, .84, .8], rb: .3, bias: .0 });
  add('BRICK', { A: L.BRICK, B: L.BRICKP, ra: .4, ta: [.92, 1.12, 1.18], tb: [.95, .93, .88], bias: -.02, streak: .8 });
  add('SIDING', { A: L.WOOD, B: L.TIMBER, ra: .42, rb: .4, ta: [1.35, 1.32, 1.28], tb: [.62, .58, .54], bias: -.16, streak: .8 });
  add('KAWARA', { A: L.KAWARA, B: L.TIMBER, ra: .36, rb: .5, ta: [2.5, 2.5, 2.6], tb: [.45, .42, .38], bias: -.2, kind: 2, bump: 1.5, rough: .8 });
  add('SHEET', { A: L.SHEET, B: L.RUST, ra: .42, rb: .5, ta: [1, 1, .97], tb: [1.05, .98, .94], bias: -.02, kind: 3, metal: .35, bump: 1.3 });
  add('RUST', { A: L.RUST, B: L.IRON, ra: .55, rb: .6, ta: [.95, .92, .9], tb: [.36, .34, .33], bias: .02, kind: 3, metal: .45, streak: .4 });
  add('ROOFC', { A: L.SLAB, B: L.DUSTY, ra: .3, rb: .45, ta: [.8, .8, .77], tb: [.8, .78, .72], kind: 2 });
  add('FLOOR', { A: L.SLAB, B: L.DUSTY, ra: .4, rb: .45, ta: [.72, .7, .66], tb: [.78, .75, .7], bias: .06, kind: 6 });
  add('CEIL', { A: L.SLAB, B: L.PEEL, ra: .33, rb: .4, ta: [.7, .69, .66], tb: [.5, .49, .46], kind: 6 });
  add('INNER', { A: L.INNER, B: L.SLAB, ra: .33, rb: .4, ta: [1.5, 1.52, 1.42], tb: [.95, .93, .88], bias: -.04, kind: 7 });
  add('BOARD', { A: L.TIMBER, B: L.WOOD, ra: .4, rb: .4, ta: [.62, .58, .52], tb: [.8, .76, .7], kind: 6 });
  add('FRAC', { A: L.FRAC, B: L.FRAC, ra: .5, rb: 1.3, ta: [1.02, .99, .93], tb: [.8, .76, .7], bias: -.1, bump: 1.7, kind: 1 });
  add('CLAYCUT', { A: L.BRICK, B: L.CLAY, ra: .5, rb: .6, ta: [.95, 1.05, 1.1], tb: [.95, .95, .95], bias: .1, bump: 1.7, kind: 1 });
  add('WOODCUT', { A: L.TIMBER, B: L.WOOD, ra: .9, rb: .9, ta: [1.0, .9, .78], tb: [1.1, 1, .9], bias: -.06, bump: 1.6, kind: 1 });
  add('RUSTCUT', { A: L.RUST, B: L.RUST, ra: .7, rb: 1.2, ta: [.95, .85, .8], tb: [.5, .46, .44], bias: .04, kind: 1 });
  add('REBAR', { A: L.RUST, B: -1, ra: .9, ta: [1.25, 1.1, 1], metal: .35, kind: 1 });
  add('TIMBER', { A: L.TIMBER, B: -1, ra: .9, ta: [.95, .86, .74], kind: 1 });
  add('FRAME', { A: L.IRON, B: L.RUST, ra: .7, rb: .6, ta: [.6, .6, .6], tb: [1, .9, .8], bias: -.05, metal: .5, rough: .7, kind: 1 });
  add('GLASS', { A: L.WALL, kind: 4 });
  add('LEAF', { A: L.GRASS, ra: 1.4, ta: [1.1, 1.1, 1.0], kind: 5, bump: .4 });
  add('PAINTM', { A: L.SHEET, B: L.RUST, ra: .42, rb: .5, ta: [1.5, 1.5, 1.5], tb: [1.3, 1.15, 1.05], bias: -.1, kind: 3, metal: .2, bump: 1.4 });
  add('BLOCK', { A: L.SLAB, B: L.PEEL, ra: .5, rb: .4, ta: [.92, .91, .87], tb: [.75, .74, .7], bias: -.02 });
  add('FORT', { A: L.SLAB, B: L.SLAB, ra: .33, rb: .13, ta: [.95, .95, .94], tb: [.7, .68, .66], streak: 1.3, bias: -.02, kind: 9 });
  add('FORTTOP', { A: L.SLAB, B: L.DUSTY, ra: .3, rb: .4, ta: [.8, .8, .78], tb: [.8, .77, .72], bias: .02, kind: 12 });
  add('FORTIN', { A: L.SLAB, B: L.DUSTY, ra: .33, rb: .4, ta: [.8, .8, .78], tb: [.7, .68, .64], kind: 10 });
  add('FORTCUT', { A: L.FRAC, B: L.FRAC, ra: .5, rb: 1.3, ta: [1.02, .99, .93], tb: [.8, .76, .7], bias: -.1, bump: 1.7, kind: 11 });
  add('TILE', { A: L.WALL, B: L.FRAC, ra: .3, rb: .5, ta: [1.45, 1.42, 1.36], tb: [.8, .78, .74], bias: -.13, streak: 1.1, kind: 8 });
}
// セルの仕上げ: 外側 / 上 / 床 / 下 / 内側 / 割れ口
const K0 = (ext, top, floor, under, inn, cut, o = {}) => ({ ext: SURF[ext], top: SURF[top], floor: SURF[floor], under: SURF[under], in: SURF[inn], cut: SURF[cut], ...o });
export const SKIN = { RC: 0, BRICK: 1, SIDING: 2, KAWARA: 3, SHEET: 4, STEEL: 5, CONC: 6, MORTAR: 7, BOARD: 8, BOX: 9, BLOCK: 10, TILE: 11, TIN: 12, FORT: 13 };
export const SKINS = [
  K0('PLASTER', 'ROOFC', 'FLOOR', 'CEIL', 'INNER', 'FRAC', { rebar: true }), K0('BRICK', 'ROOFC', 'FLOOR', 'CEIL', 'BRICK', 'CLAYCUT'), K0('SIDING', 'BOARD', 'BOARD', 'BOARD', 'INNER', 'WOODCUT', { lath: true }),
  K0('BOARD', 'KAWARA', 'KAWARA', 'BOARD', 'BOARD', 'WOODCUT', { lath: true }), K0('SHEET', 'SHEET', 'SHEET', 'SHEET', 'SHEET', 'RUSTCUT'), K0('RUST', 'RUST', 'RUST', 'RUST', 'RUST', 'RUSTCUT'),
  K0('CONC', 'ROOFC', 'FLOOR', 'CEIL', 'CONC', 'FRAC', { rebar: true }), K0('PLASTER', 'BOARD', 'BOARD', 'BOARD', 'INNER', 'WOODCUT', { lath: true }), K0('BOARD', 'BOARD', 'BOARD', 'BOARD', 'BOARD', 'WOODCUT', { lath: true }),
  K0('PAINTM', 'PAINTM', 'RUST', 'RUST', 'PAINTM', 'RUSTCUT'), K0('BLOCK', 'BLOCK', 'BLOCK', 'BLOCK', 'BLOCK', 'FRAC'), K0('TILE', 'ROOFC', 'FLOOR', 'CEIL', 'INNER', 'FRAC', { rebar: true }), K0('SHEET', 'PAINTM', 'SHEET', 'BOARD', 'SHEET', 'RUSTCUT', { lath: true }),
  K0('FORT', 'FORTTOP', 'FORTTOP', 'FORTTOP', 'FORTIN', 'FORTCUT', { rebar: true }),
];
export function buildingMaterial(see = false, side = THREE.FrontSide) {
  const n = SURFS.length, u = new Float32Array(n * 16); SURFS.forEach((q, i) => u.set([q.A, q.B, q.ra, q.rb, ...q.ta, q.streak, ...q.tb, q.bias, q.bump, q.metal, q.rough, q.kind], i * 16));
  const fl = 'flat varying vec4 g0; flat varying vec4 g1; flat varying vec4 g2; flat varying vec4 g3; varying vec3 vTint;';
  const m = photo({ flatShading: true, side }, {
    see, fog: '{ float ff=1.-exp(-fogDensity*fogDensity*vFogDepth*vFogDepth); if(g3.w>8.5) ff*=.48; gl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor,ff); }',   // 奥の巨大廃墟だけは、かすみを薄くして黒い影として見せる
    key: 'bld' + see + side, vcommon: BOXV + fl + `attribute vec4 aS; uniform vec4 uS[${n * 4}]; uniform float uU;`,
    vert: `vec3 transformed=position; vRest=position*pow(length(modelMatrix[0].xyz)*uU,.6); vFace=normal; { int k=int(aS.x+.5)*4; g0=uS[k]; g1=uS[k+1]; g2=uS[k+2]; g3=uS[k+3]; vTint=aS.yzw*.005; } vAx=normalMatrix[0]; vAy=normalMatrix[1]; vAz=normalMatrix[2];`,
    fcommon: BOXV + fl,
    frag: BOXF + `
      vec3 R=vRest; bool nr=length(vWp-cameraPosition)*uU<130.; int kd=int(g3.w+.5); float big=fb(q*.23+3.), mid=fb(q*.9+11.); vec4 n;
      if(kd==4){ float d=dot(pc(q*.3,0.),vec3(.33)), g=smoothstep(.1,.42,d+vn(q*1.4)*.25); pCol=mix(vec3(.018,.024,.026),vec3(.3,.29,.25),g*.7); pRough=.08+g*.6; pMetal=mix(.35,0.,g); n=vec4(0.,0.,1.,1.); pNor=vec3(0.,0.,1.); }
      else {
        int fk=kd; if(kd==9) kd=0; else if(kd==10||kd==12) kd=6; else if(kd==11) kd=1;
        pCol=pc(q*g0.z,g0.x); if(kd==7) pCol=vec3(dot(pCol,vec3(.4,.4,.2))); else if(kd==8){ pCol=mix(pCol,vec3(dot(pCol,vec3(.4,.4,.2))),.72); kd=0; } pCol*=g1.rgb*vTint; n=nr?pn(q*g0.z,g0.x):vec4(0.,0.,1.,.9);
        if(g0.y>-.5){ vec3 b=pc(q*g0.w+.3,g0.y)*g2.rgb; if(fk>8) b*=vTint; float m=smoothstep(.44,.55,big*.7+mid*.3+(dot(b,vec3(.33))-.3)*.4+g2.w); if(m>0.){ pCol=mix(pCol,b,m); if(nr) n=mix(n,pn(q*g0.w+.3,g0.y),m); pMetal=-m*.6; } }
        n.xy*=g3.x; pMetal=max(0.,g3.y*(1.+pMetal)); pRough=n.w*g3.z;
        if(kd==1){ pCol*=.6+.75*vn(q*3.1); }
        else if(kd==5){ pCol*=.75+.5*vn(q*5.); pRough=.8; }
        else if(an.y<.5){   // 雨だれ・足元の泥・緑
          float st=vn(vec2(q.x*2.6,q.y*.22))*vn(vec2(q.x*7.,q.y*.35+4.)), w=g1.w*smoothstep(.2,.56,st); pCol*=1.-.72*w; if(kd==3) pCol=mix(pCol,pc(q*.7,9.)*1.2,w*.6);
          if(kd<6){ pCol*=mix(vec3(.46,.42,.36),vec3(1.),smoothstep(-.2,1.6+big,R.y)); float mo=smoothstep(.55,.78,mid*.75+.22*smoothstep(2.2,.0,R.y)+.2*w); if(fk>8) mo*=.16; pCol=mix(pCol,pc(q*.8,22.)*vec3(.6,.62,.42),mo*.62); }
          else pCol*=.8+.35*big;
        } else if(vFace.y>0.){ float du=smoothstep(.4,.66,mid*.6+big*.5+(kd>5?.12:0.)); pCol=mix(pCol,pc(q*.45,7.)*(fk>8?.4:.85),du*(kd==3?.35:.6)); if(kd==2||kd==3){ float mo=smoothstep(.55,.72,fb(q*.5+21.)*.7+mid*.35); pCol=mix(pCol,pc(q*.7,22.)*vec3(.58,.58,.4),mo*.7); n.xy*=1.-.4*mo; } }
        if(fk>8&&an.y<.5){   // 奥の巨大廃墟。1マス9mの壁に、人の階の高さの窓や床の線を刻んで、本当の大きさを伝える
          vec2 m=q*2.954, w=fwidth(m)+.001; float fy=m.y/4.5, fl=floor(fy), ly=fract(fy)*4.5, near=smoothstep(3.2,.7,w.y);
          if(fk==9){ float bx=m.x/3., id=floor(bx), lx=fract(bx)*3., band=step(.5,mod(fl+1.,9.)), pil=step(.5,mod(id,9.)), r=fract(sin(dot(vec2(id,fl),vec2(12.9898,78.233)))*43758.5453);
            float wn=smoothstep(.55-w.x,.55+w.x,lx)*smoothstep(2.45+w.x,2.45-w.x,lx)*smoothstep(1.1-w.y,1.1+w.y,ly)*smoothstep(3.5+w.y,3.5-w.y,ly)*band*pil*step(r,.9);
            float av=.36*band*pil; wn=mix(av,wn,near); pCol*=1.-.86*wn; pCol*=mix(1.,.62,(1.-smoothstep(.25,.25+w.y,ly))*near); pCol*=1.+.28*(1.-pil)+.22*(1.-band); n.xy*=1.-wn; }
          else if(fk==10){ float s=1.-smoothstep(.7,.7+w.y,ly); pCol*=mix(.8,mix(.62,1.35,s),near); }
          else { float s=1.-smoothstep(.8,.8+w.y,ly), h=vn(vec2(m.x*.16,fl*7.)); pCol*=mix(.8,mix(.45+.35*h,1.25,s),near); } }
        pNor=n.xyz;
      }` });
  m.userData.uniforms = { uS: { value: u } }; return m;
}

// ---- 地面。mask: R=粉塵と細かい破片, G=履帯の跡 ----
export function groundMaterial(mask) {
  const m = photo({}, {
    key: 'ground', off: '.2', fcommon: 'uniform sampler2D tMask;',
    vert: '#include <begin_vertex>',
    frag: `vec2 mu=vWp.xz/48.+.5; vec2 q=vWp.xz*pow(uU,.55); bool in_=mu.x>0.&&mu.x<1.&&mu.y>0.&&mu.y<1.; vec4 mk=in_?texture2D(tMask,mu):vec4(.62,0.,0.,1.);
      float b1=fb(q*.11+2.), b2=fb(q*.45);
      vec3 s=mix(pc(q*.37,6.),pc(q.yx*.21+.4,6.),.45)*(1.0+.75*b1); vec3 d=pc(q*.4,7.)*(.8+.55*b2), r=pc(q*.42+.3,8.)*.72;
      vec4 ns=pn(q*.37,6.), nd=pn(q*.4,7.); ns.xy*=1.3;
      float hd=dot(d,vec3(.33)), k=smoothstep(.12,.5,mk.r+(hd-.16)*.9+(b2-.5)*.35), k2=smoothstep(.62,.86,mk.r+(b1-.5)*.5);
      pCol=mix(s,d,k); vec4 n=mix(ns,nd,k); pCol=mix(pCol,r,k2*.8); n.xy*=1.+.5*k2;
      pCol*=1.-.45*mk.g; n.xy*=1.-.5*mk.g;
      pT=normalize((viewMatrix*vec4(1.,0.,0.,0.)).xyz); pB=normalize((viewMatrix*vec4(0.,0.,1.,0.)).xyz);
      pNor=n.xyz; pRough=n.w; float bx=9.; for(int k=0;k<2;k++){ vec4 mc=uMach[k]; vec2 e=vWp.xz-mc.xy; vec2 lm=abs(vec2(e.x*mc.z-e.y*mc.w,e.x*mc.w+e.y*mc.z)); bx=min(bx,length(max(lm-vec2(2.,1.3),0.))); } pAO=mix(.25,1.,smoothstep(0.,1.3,bx));` });
  m.userData.uniforms = { tMask: { value: mask } }; return m;
}

// ---- 機械や塀。物体の座標でまっすぐ貼る ----
// layer: 素材, tint: 色味, rep: 1mあたりの繰り返し, mud: 下の方の泥汚れ
export function gearMaterial(o) {
  const { layer, tint = [1, 1, 1], rep = .5, mud = 0, metal = 0, rough = 1, grime = .5, flat = false, bump = 1, name, base = null, keep = 1, lum = .3, see = false } = o;
  const f = v => Number(v).toFixed(3);
  const m = gearShader({ side: o.side, flat, see, name, rough }, { layer: f(layer), tint: `vec3(${tint.map(f)})`, rep: f(rep), mud: f(mud), metal: f(metal), grime: f(grime), bump: f(bump), lum: f(lum), base: base && `vec3(${base.map(f)})`, keep: f(keep) });
  // まとめて描く時(GEAR_ALL)に使う値。素材ごとに4組
  if (!flat && !see) { m.userData.gear = GEARS.length / 16; GEARS.push(layer, rep, mud, metal, ...tint, grime, ...(base || [0, 0, 0]), base ? keep : 1, bump, lum, rough, 0); }
  return m;
}
const GEARS = [], GMAX = 64;
function gearShader({ side, flat, see, name, rough }, p, all = false) {
  const flats = 'flat varying vec4 vG0; flat varying vec4 vG1; flat varying vec4 vG2; flat varying vec4 vG3;';
  return photo({ flatShading: flat, side: side || THREE.FrontSide, roughness: rough }, {
    see, key: 'gear' + name, vcommon: BOXV + (all ? flats + `attribute float aMat; uniform vec4 uG[${GMAX * 4}];` : ''),
    vert: `vec3 transformed=position; vRest=position; vFace=normal; ${all ? 'int gk=int(aMat+.5)*4; vG0=uG[gk]; vG1=uG[gk+1]; vG2=uG[gk+2]; vG3=uG[gk+3];' : ''}
      #ifdef USE_INSTANCING
      vRest=position*vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz))+vec3(instanceMatrix[3].x*.37,0.,instanceMatrix[3].z*.37); mat3 iq=mat3(instanceMatrix); vAx=normalMatrix*iq[0]; vAy=normalMatrix*iq[1]; vAz=normalMatrix*iq[2];
      #else
      vAx=normalMatrix[0]; vAy=normalMatrix[1]; vAz=normalMatrix[2];
      #endif`,
    fcommon: BOXV + (all ? flats : ''),
    frag: BOXF + `
      vec4 n=pn(q*${p.rep},${p.layer}); pCol=pc(q*${p.rep},${p.layer})*${p.tint}; n.xy*=${p.bump}; ${p.base ? `{ float l0=dot(pCol,vec3(.33)); pCol=mix(${p.base}*(.82+.36*l0/${p.lum}),pCol,${p.keep}); }` : ''}
      float ph=dot(pc(q*.8+.3,0.),vec3(.33)), g=fb(q*1.7+vRest.yz*.6)+(.22-ph)*.9, wet=vn(vec2(q.x*5.,q.y*.7)); pCol*=1.-${p.grime}*smoothstep(.45,.8,g*.7+wet*.4);
      float upf=normalize(cross(dFdx(vWp),dFdy(vWp))).y; float md=${p.mud}*(smoothstep(1.5+g*1.1,.1,vWp.y)*(.55+.6*g)+.42*smoothstep(.5,1.,upf)*smoothstep(.35,.8,g))*smoothstep(-5.,-1.,vWp.y); vec3 mu2=pc(q*.8,6.)*1.55; pCol=mix(pCol,mu2,clamp(md,0.,.92)); pMetal=${p.metal}*(1.-md); n.w=mix(n.w,.95,clamp(md+${p.grime}*.35*g,0.,1.));
      pNor=n.xyz; pRough=n.w${all ? '*vG3.z' : ''};` });
}
// 機械の部品は、素材の違いを頂点に持たせて1回で描く（描画命令を減らす）。[片面, 両面]
let GEAR_ALL = null;
function gearAll(double) {
  if (!GEAR_ALL) { const u = { uG: { value: new Float32Array(GMAX * 16) } }; GEAR_ALL = [0, 1].map(k => { const m = gearShader({ side: k ? THREE.DoubleSide : THREE.FrontSide, flat: false, see: false, name: 'ALL' + k, rough: 1 }, { layer: 'vG0.x', rep: 'vG0.y', mud: 'vG0.z', metal: 'vG0.w', tint: 'vG1.rgb', grime: 'vG1.w', base: 'vG2.rgb', keep: 'vG2.w', bump: 'vG3.x', lum: 'vG3.y' }, true); m.userData.uniforms = u; return m; }); }
  if (GEARS.length > GMAX * 16) throw new Error('GMAX'); GEAR_ALL[0].userData.uniforms.uG.value.set(GEARS); return GEAR_ALL[double ? 1 : 0];
}
export function makeMaterials() {
  const g = gearMaterial, M = {};
  M.paint = g({ name: 'paint', layer: L.PAINT, tint: [.95, .82, .5], rep: .5, base: [.60, .315, .018], keep: .22, lum: .42, mud: .85, rough: 1.7, grime: .62 });
  M.white = g({ name: 'white', layer: L.FENCE, tint: [.8, .8, .78], rep: .11, mud: .5, rough: 1.4, grime: .4, bump: .1 });
  M.dark = g({ name: 'dark', layer: L.IRON, tint: [.17, .175, .185], rep: .6, mud: .95, metal: .3, rough: 1.4, grime: .3 });
  M.steel = g({ name: 'steel', layer: L.IRON, tint: [.75, .72, .68], rep: .6, mud: .75, metal: .75, rough: 1.1 });
  M.worn = g({ name: 'worn', layer: L.STEEL, tint: [1.15, 1.12, 1.1], rep: .45, mud: .35, metal: .55, rough: .9, side: THREE.DoubleSide });
  M.track = g({ name: 'track', layer: L.STEEL, tint: [.75, .74, .74], rep: 1.2, mud: 1.1, metal: .5, rough: 1 });
  M.rubber = g({ name: 'rubber', layer: L.IRON, tint: [.07, .07, .072], rep: 1.5, mud: .3, rough: 2.2, grime: .1 });
  M.tire = g({ name: 'tire', layer: L.IRON, tint: [.1, .1, .1], rep: .9, mud: 1.0, rough: 2.4, grime: .1 });
  M.fender = g({ name: 'fender', layer: L.PAINT, tint: [.95, .82, .5], rep: .5, base: [.60, .315, .018], keep: .22, lum: .42, mud: .9, rough: 1.7, grime: .62, side: THREE.DoubleSide });
  M.green = g({ name: 'green', layer: L.GREEN, tint: [.95, .95, .95], rep: .42, base: [.075, .115, .085], keep: .34, lum: .13, mud: .8, rough: 1.6, grime: .6 });
  M.rust = g({ name: 'rust', layer: L.RUST, tint: [1.2, 1.15, 1.1], rep: .5, metal: .35 });
  M.rod = M.rust; M.rodSee = g({ name: 'rodSee', layer: L.RUST, tint: [1.2, 1.15, 1.1], rep: .5, metal: .35, see: true });
  M.fence = g({ name: 'fence', layer: L.FENCE, tint: [.86, .86, .83], rep: .5, mud: .7, rough: 1.3, grime: .7 });
  M.conc = g({ name: 'conc', layer: L.WALL, tint: [1, 1, .97], rep: .35, mud: .6, grime: .6 });
  const m = o => new THREE.MeshStandardMaterial(o);
  M.chrome = g({ name: 'chrome', layer: L.IRON, base: [.74, .76, .79], keep: 0, lum: .3, metal: .95, rough: .3, grime: 0, bump: 0 });
  M.glass = skyLit(m({ color: 0x141b1c, roughness: .1, metalness: .35, transparent: true, opacity: .72 }));
  M.lamp = m({ color: 0xfff6df, emissive: 0xffe2a0, emissiveIntensity: .5, roughness: .3 });
  M.red = m({ color: 0xff7a1a, emissive: 0xff5a00, emissiveIntensity: 1.8, roughness: .3 });
  M.seat = g({ name: 'seat', layer: L.IRON, base: [.012, .012, .013], keep: 0, rough: 1.8, grime: 0, bump: .3 }); M.vest = g({ name: 'vest', layer: L.IRON, base: [.58, .08, .01], keep: 0, rough: 1.8, grime: 0, bump: .3 }); M.helm = g({ name: 'helm', layer: L.IRON, base: [.81, .81, .77], keep: 0, rough: .7, grime: 0, bump: 0 });
  M.hazard = skyLit(m({ map: hazard(), roughness: .75 })); M.decal = skyLit(m({ map: label('解体 07', 512, 150, '#24262a', null, '900 118px "Hiragino Sans","Noto Sans JP","Yu Gothic",sans-serif'), roughness: .6, transparent: true, polygonOffset: true, polygonOffsetFactor: -2 }));
  M.skin = g({ name: 'skin', layer: L.IRON, base: [.4, .19, .1], keep: 0, rough: 1.6, grime: 0, bump: .2 });
  M.decal2 = skyLit(m({ map: label('積込 02', 512, 150, '#24262a', null, '900 118px "Hiragino Sans","Noto Sans JP","Yu Gothic",sans-serif'), roughness: .6, transparent: true, polygonOffset: true, polygonOffsetFactor: -2 }));
  M.warn = skyLit(m({ map: label('旋回範囲内\n立入禁止', 256, 256, '#1b1b1b', '#e8b91c', '900 46px "Hiragino Sans","Noto Sans JP","Yu Gothic",sans-serif'), roughness: .6, polygonOffset: true, polygonOffsetFactor: -2 }));
  return M;
}
function hazard() { const c = document.createElement('canvas'); c.width = 512; c.height = 64; const g = c.getContext('2d'); g.fillStyle = '#c99a1c'; g.fillRect(0, 0, 512, 64); g.fillStyle = '#1c1c1d'; for (let i = -1; i < 9; i++) { g.beginPath(); g.moveTo(i * 64, 64); g.lineTo(i * 64 + 32, 64); g.lineTo(i * 64 + 96, 0); g.lineTo(i * 64 + 64, 0); g.fill(); } for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(${Math.random() < .5 ? '92,58,34' : '70,64,56'},${Math.random() * .6})`; g.fillRect(Math.random() * 512, Math.random() * 64, 1 + Math.random() * 14, 1 + Math.random() * 5); } const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; return t; }
export function label(text, w, h, fg, bg, font) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); if (bg) { g.fillStyle = bg; g.fillRect(0, 0, w, h); } g.fillStyle = fg; g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle'; const T = text.split('\n'); T.forEach((s, i) => g.fillText(s, w / 2, h * (i + .5) / T.length + 4, w * .94));
  g.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 160; i++) { g.fillStyle = `rgba(0,0,0,${Math.random() * .5})`; g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * w * .05, 1 + Math.random() * 4); }
  if (bg) { g.globalCompositeOperation = 'destination-over'; g.fillStyle = '#6d655a'; g.fillRect(0, 0, w, h); g.globalCompositeOperation = 'source-over'; const q = g.createLinearGradient(0, 0, 0, h); q.addColorStop(0, 'rgba(60,48,34,.0)'); q.addColorStop(1, 'rgba(60,48,34,.5)'); g.fillStyle = q; g.fillRect(0, 0, w, h); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

// ---- 瓦礫。箱を平面で何度も割って、割れ口だけ細かく崩した破片を作る ----
let R = 1; const rnd = () => (R = (R * 16807) % 2147483647) / 2147483647;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
function shard(w, h, d, cuts, seed, depth) {   // -> [{pts:[Vector3], cut:bool}]
  R = seed; const a = w / 2, b = h / 2, c = d / 2; const v = [V(-a, -b, -c), V(a, -b, -c), V(a, b, -c), V(-a, b, -c), V(-a, -b, c), V(a, -b, c), V(a, b, c), V(-a, b, c)];
  let F = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [3, 7, 6, 2], [0, 4, 7, 3], [1, 2, 6, 5]].map((q, i) => ({ pts: q.map(k => v[k].clone()), cut: !(i === 2 || i === 3) }));
  for (let k = 0; k < cuts; k++) {
    const n = V(rnd() - .5, (rnd() - .5) * (h / w) * 1.2, rnd() - .5).normalize(), s = Math.abs(n.x) * a + Math.abs(n.y) * b + Math.abs(n.z) * c, D = s * (1 - depth * (.35 + rnd() * .65)); const G = [], cap = [];
    for (const f of F) {
      const out = []; for (let i = 0; i < f.pts.length; i++) { const p = f.pts[i], q = f.pts[(i + 1) % f.pts.length], dp = p.dot(n) - D, dq = q.dot(n) - D; if (dp <= 0) out.push(p); if ((dp < 0 && dq > 0) || (dp > 0 && dq < 0)) { const x = p.clone().lerp(q, dp / (dp - dq)); out.push(x); cap.push(x); } }
      if (out.length > 2) G.push({ pts: out, cut: f.cut });
    }
    if (cap.length > 2) { const m = cap.reduce((s, p) => s.add(p), V(0, 0, 0)).multiplyScalar(1 / cap.length), t = V(n.y, n.z, n.x).cross(n).normalize(), u = n.clone().cross(t), U2 = []; for (const p of cap) if (!U2.some(q => q.distanceToSquared(p) < 1e-8)) U2.push(p); U2.sort((p, q) => Math.atan2(p.clone().sub(m).dot(u), p.clone().sub(m).dot(t)) - Math.atan2(q.clone().sub(m).dot(u), q.clone().sub(m).dot(t))); if (U2.length > 2) G.push({ pts: U2, cut: true }); }
    F = G;
  }
  return F;
}
const hash3 = (p, s) => { const f = (a, b, c) => { const v = Math.sin(Math.round(p.x * 50) * a + Math.round(p.y * 50) * b + Math.round(p.z * 50) * c + s) * 43758.5453; return v - Math.floor(v) - .5; }; return V(f(12.9, 78.2, 37.7), f(39.3, 11.1, 83.1), f(73.1, 52.2, 9.1)); };
class Mesh { constructor() { this.P = []; this.N = []; this.T = []; this.U = []; this.A = []; }
  tri(a, b, c, layer, tone = 1) { const n = b.clone().sub(a).cross(c.clone().sub(a)); if (n.lengthSq() < 1e-10) return; n.normalize(); const t = Math.abs(n.y) > .7 ? V(1, 0, 0) : V(n.z, 0, -n.x); t.addScaledVector(n, -t.dot(n)).normalize(); const u = n.clone().cross(t); for (const p of [a, b, c]) { this.P.push(p.x, p.y, p.z); this.N.push(n.x, n.y, n.z); this.T.push(t.x, t.y, t.z); this.U.push(p.dot(t), p.dot(u)); this.A.push(layer, tone); } }
  poly(F, lc, lo, rough, sub) {
    if (this.lo) { const J = p => rough ? p.clone().add(hash3(p, 1.7).multiplyScalar(rough)) : p; for (const f of F) for (let i = 1; i + 1 < f.pts.length; i++) this.tri(J(f.pts[0]), J(f.pts[i]), J(f.pts[i + 1]), f.cut ? lc : lo); return this; }   // 小さく映る用と影用: 面を最少にする
    const J = p => rough ? p.clone().add(hash3(p, 1.7).multiplyScalar(rough)) : p; for (const f of F) { const m = f.pts.reduce((s, p) => s.add(p), V(0, 0, 0)).multiplyScalar(1 / f.pts.length), l = f.cut ? lc : lo; for (let i = 0; i < f.pts.length; i++) { const a = f.pts[i], b = f.pts[(i + 1) % f.pts.length]; if (sub && f.cut) { const ab = a.clone().lerp(b, .5), k = [J(a), J(ab), J(b), J(a.clone().lerp(m, .5)), J(b.clone().lerp(m, .5)), J(m)]; this.tri(k[0], k[1], k[3], l); this.tri(k[1], k[4], k[3], l); this.tri(k[1], k[2], k[4], l); this.tri(k[3], k[4], k[5], l); } else { const ab = sub ? J(a.clone().lerp(b, .5)) : null; if (ab) { this.tri(J(a), ab, J(m), l); this.tri(ab, J(b), J(m), l); } else this.tri(J(a), J(b), J(m), l); } } } return this; }
  geo(g, l, tone) { const q = g.index ? g.toNonIndexed() : g, p = q.attributes.position; for (let i = 0; i < p.count; i += 3) this.tri(V(0, 0, 0).fromBufferAttribute(p, i), V(0, 0, 0).fromBufferAttribute(p, i + 1), V(0, 0, 0).fromBufferAttribute(p, i + 2), l, tone); return this; }
  done() { const g = new THREE.BufferGeometry(), F = (n, a, k) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, k)); F('position', this.P, 3); F('normal', this.N, 3); F('aT', this.T, 3); F('uv', this.U, 2); F('aLay', this.A, 2); return g; }
}
export const SHAPES = { CHUNK: 0, BLOCK: 1, SLAB: 2, BRICK: 3, REBAR: 4, BEAM: 5, CLUSTER: 6, SPLIT: 7, PLATE: 8, CHIP: 9, BIT: 10, PLANK: 11, TIMBER: 12, TILE: 13, SHEET: 14, CABLE: 15 };
// 影の境目だけを丁寧にぼかす。周りの4点と中心が全部同じ（完全に日なた・日かげ）なら、そこで計算を終える
{ const C = THREE.ShaderChunk, a = 'shadow = (\n\t\t\t\ttexture2DCompare( shadowMap, uv, shadowCoord.z ) +', k = C.shadowmap_pars_fragment.indexOf(a), e = ') * ( 1.0 / 9.0 );', j = C.shadowmap_pars_fragment.indexOf(e, k);
  if (k > 0 && j > 0) C.shadowmap_pars_fragment = C.shadowmap_pars_fragment.slice(0, k) + `{ vec2 o4 = texelSize * 1.6; vec2 c4 = shadowCoord.xy; float q4 = texture2DCompare( shadowMap, c4 - o4, shadowCoord.z ) + texture2DCompare( shadowMap, c4 + o4, shadowCoord.z ) + texture2DCompare( shadowMap, c4 + vec2( o4.x, -o4.y ), shadowCoord.z ) + texture2DCompare( shadowMap, c4 + vec2( -o4.x, o4.y ), shadowCoord.z );
    if ( q4 < .5 ) shadow = 0.; else if ( q4 > 3.5 ) shadow = 1.; else ` + C.shadowmap_pars_fragment.slice(k, j + e.length) + ' }' + C.shadowmap_pars_fragment.slice(j + e.length); else console.warn('shadow chunk'); }
const stack = (a, b) => { const g = new THREE.BufferGeometry(); for (const k in a.attributes) { const x = a.attributes[k], y = b.attributes[k], f = new Float32Array(x.array.length + y.array.length); f.set(x.array); f.set(y.array, x.array.length); g.setAttribute(k, new THREE.BufferAttribute(f, x.itemSize)); } return g; };
export function debrisShapes() {
  const make = lo => {
  const bar = (pts, r, seg = 7) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => V(...p))), lo ? Math.ceil(seg / 2) : seg, r, lo ? 3 : 5), box = (x, y, z, w, h, d, ry = 0) => { const g = new THREE.BoxGeometry(w, h, d); g.rotateY(ry); g.translate(x, y, z); return g; };
  const M = () => { const m = new Mesh(); m.lo = lo; return m; }, F = L.FRAC;
  const chunk = M().poly(shard(2.5, 1.7, 1.9, 11, 4417, .72), F, L.WALL, .2, !lo).done();
  const block = M().poly(shard(2.9, 1.15, 1.8, 7, 911, .6), F, L.PEEL, .17, !lo).done();
  const split = M().poly(shard(2.9, 1.3, 1.35, 9, 60013, .75), F, L.SLAB, .2, !lo).geo(bar([[-.3, .1, .1], [.9, .25, .15], [1.7, .7, .3]], .055), L.RUST).done();
  const slab = M().poly(shard(3.2, .62, 2.5, 5, 77, .5), F, L.WALL, .12, !lo); for (const z of [-.7, 0, .65]) slab.geo(bar([[.6, .02, z], [1.6, .05, z], [2.1, .25 + z * .25, z * 1.15], [2.35, .6 + z * .2, z * 1.3]], .055), L.RUST); for (const x of [-.6, .3]) slab.geo(bar([[x, 0, -.8], [x + .05, .04, -1.4], [x + .2, -.12, -1.8]], .05), L.RUST);
  const plate = M().poly(shard(2.6, .34, 1.8, 5, 31337, .55), F, L.INNER, .06, false).done();
  const chip = M().poly(shard(2.7, 1.5, 1.8, 7, 7717, .74), F, L.WALL, .1, false).done(), bit = M().poly(shard(2.8, .95, 1.7, 6, 515, .7), F, L.PEEL, .1, false).done();
  const brick = M().poly(shard(2.05, .95, 1.05, 2, 5, .25), L.CLAY, L.CLAY, .035, !lo).done();
  const cl = M(); { let k = 0; for (let y = 0; y < 3; y++) for (let x = 0; x < 2; x++) { if (y === 2 && x) continue; const f = shard(.95, .42, 1.0, 2, 40 + k * 97, .3), o = V(-.5 + x * 1.0 + (y % 2 ? .28 : -.1), -.5 + y * .49, (y % 2) * .12 + (rnd() - .5) * .1); for (const q of f) for (const p of q.pts) p.multiplyScalar(1); const seen = new Set(); for (const q of f) for (const p of q.pts) if (!seen.has(p)) { seen.add(p); p.add(o); } cl.poly(f, L.CLAY, L.CLAY, .03, false); k++; } cl.poly(shard(1.75, 1.2, .84, 3, 9001, .3), L.FRAC, L.FRAC, .06, !lo); }
  const reb = M().geo(bar([[-3.6, 0, .1], [-1.4, .5, -.2], [.4, -.05, .5], [2.2, .7, -.1], [3.5, .1, .4]], .1, 11), L.RUST).geo(bar([[-2.8, .1, -.5], [-.6, .4, -.1], [1.2, .02, -.7], [3.1, .8, -.3]], .09, 10), L.RUST).geo(bar([[-1.9, .05, 1.0], [0, .8, .2], [1.4, .1, -.6], [2.0, .5, -1.4]], .08, 9), L.RUST).done();
  const hb = M(); { const s = [[-.1, 0], [.12, .05], [.3, .22]]; for (let i = 0; i < 3; i++) { const x = -1.6 + i * 1.6, y = s[i][1], r = s[i][0]; const add = (dy, h, d) => { const g = new THREE.BoxGeometry(1.75, h, d); g.translate(0, dy, 0); g.rotateZ(r); g.translate(x, y, 0); hb.geo(g, L.RUST); }; add(.5, .1, 1.05); add(-.5, .1, 1.05); add(0, .95, .1); } }
  // 木材・瓦・波板・電線
  const plank = M().poly(shard(3.6, .26, .95, 3, 2027, .3), L.TIMBER, L.WOOD, .05, false).poly(shard(2.6, .22, .5, 3, 815, .4).map(f => ({ ...f, pts: f.pts.map(p => V(p.x * .8 + p.z * .5 + .3, p.y + .24, p.z * .9 - p.x * .35)) })), L.TIMBER, L.WOOD, .03, false).done();
  const timber = M().poly(shard(3.5, .8, .8, 4, 3511, .35), L.TIMBER, L.TIMBER, .07, !lo).done();
  const tl = M(); for (let i = 0; i < 4; i++) { const f = shard(1.5, .16, 1.35, 2, 900 + i * 71, .5), a = i * 1.3, c = Math.cos(a), n = Math.sin(a), y = -.4 + i * .27; tl.poly(f.map(q => ({ ...q, pts: q.pts.map(p => V(p.x * c + p.z * n + Math.cos(a * 2) * .5, y + p.y + p.x * .16 + Math.max(0, .1 - p.z * p.z * .2), -p.x * n + p.z * c + Math.sin(a * 2) * .5)) })), L.KAWARA, L.KAWARA, .02, false); }
  const st = M(); { const nx = lo ? 5 : 9, nz = lo ? 2 : 4, at = (i, j, o) => { const x = -1.8 + i / nx * 3.6, z = -1.1 + j / nz * 2.2; return V(x * .92, Math.sin(x * 1.1 + .6) * .45 + z * x * .16 + Math.sin(z * 2) * .16 + (lo ? 0 : (i & 1 ? .07 : -.07)) + o, z * (1 - .08 * x)); }; for (const o of [.03, -.03]) for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { const a = at(i, j, o), b = at(i + 1, j, o), c = at(i + 1, j + 1, o), d = at(i, j + 1, o); if (o > 0) { st.tri(a, c, b, L.SHEET); st.tri(a, d, c, L.SHEET); } else { st.tri(a, b, c, L.SHEET); st.tri(a, c, d, L.SHEET); } } }
  const cb = M(); { const p = []; for (let i = 0; i < 16; i++) { const a = i * .85, r = 1.1 + Math.sin(i * 1.7) * .35; p.push([Math.cos(a) * r, -.35 + (i % 5) * .16, Math.sin(a) * r * .8]); } p.push([1.7, .3, .9], [2.3, -.2, 1.4]); cb.geo(bar(p, .085, lo ? 40 : 66), L.IRON); }
    return [chunk, block, slab.done(), brick, reb, hb.done(), cl.done(), split, plate, chip, bit, plank, timber, tl.done(), st.done(), cb.done()];
  }, HI = make(false), LO = make(true);
  const mat = photo({ vertexColors: false }, {
    key: 'debris', off: '.3', vcommon: 'attribute float aSeed; attribute vec3 aT; attribute vec2 aLay; varying vec3 vT; varying vec3 vB; varying vec2 vQ; varying vec2 vLay; varying float vI;',
    vert: `#include <begin_vertex>
      { mat3 iq=mat3(instanceMatrix); float s=length(iq[0]); vT=normalMatrix*(iq*aT)/s; vB=normalMatrix*(iq*cross(normal,aT))/s; vI=aSeed; vQ=uv*s+vec2(vI*7.3,fract(vI*31.7)*5.1); vLay=aLay; }`,
    fcommon: 'varying vec3 vT; varying vec3 vB; varying vec2 vQ; varying vec2 vLay; varying float vI;',
    frag: `float l=floor(vLay.x+.5); vec2 q=vQ*mix(1.,uU,.6); pT=normalize(vT); pB=normalize(vB); vec4 n; float dst=vn(vWp.xz*.7)*.5+vn(q*4.)*.5;
      if(l<2.5){ l=vI<.4?0.:vI<.7?1.:2.; pCol=pc(q*.55,l)*.95; n=pn(q*.55,l); }
      else if(l<3.5){ vec3 c1=pc(q*1.3,3.), c2=pc(q*.9,8.); pCol=mix(c1,c2*.8,smoothstep(.35,.7,vn(q*3.+vI*9.)))*mix(vec3(1.06,1.,.9),vec3(.82,.74,.64),vI*vI)*(.5+.85*vn(q*6.)); n=mix(pn(q*1.3,3.),pn(q*.9,8.),.6); n.xy*=2.1; }
      else if(l<9.5&&l>8.5){ pCol=pc(q*.9,9.)*1.4; n=pn(q*.9,9.); pMetal=.35; }
      else if(l>13.5&&l<14.5){ float g=dot(pc(q*.6,14.),vec3(.4,.4,.2)); pCol=g*(vI<.5?vec3(1.75,1.9,1.7):vec3(2.2,2.05,1.75)); n=pn(q*.6,14.); }
      else if(l>16.5&&l<18.5){ pCol=pc(q*1.1,l)*mix(vec3(1.05,.98,.88),vec3(.72,.66,.6),fract(vI*13.))*(l>17.5?.85:1.25)*(.7+.6*vn(q*2.5)); n=pn(q*1.1,l); n.xy*=1.3; }
      else if(l>18.5&&l<19.5){ pCol=pc(q*.8,19.)*2.3*mix(vec3(1.),vec3(1.25,.95,.8),fract(vI*29.)); n=pn(q*.8,19.); }
      else if(l>19.5&&l<20.5){ float t=fract(vI*41.); vec3 tc=t<.4?vec3(1.):t<.6?vec3(.5,.72,.9):t<.8?vec3(.95,.6,.45):vec3(.6,.82,.62); vec3 r1=pc(q*.7,9.)*1.1; pCol=mix(pc(q*.6,20.)*tc,r1,smoothstep(.42,.62,vn(q*2.+vI*9.))); n=pn(q*.6,20.); pMetal=.25; }
      else if(l>14.5&&l<15.5){ pCol=mix(vec3(.62,.27,.11),vec3(.05,.045,.04),smoothstep(.45,.6,vn(q*4.+vI*7.)))*(.8+.4*vn(q*9.)); n=vec4(0.,0.,1.,.5); pMetal=.6; }
      else { pCol=pc(q*1.3,16.)*(.7+.75*fract(vI*17.))*mix(vec3(1.),vec3(1.2,1.0,.86),fract(vI*53.)); n=pn(q*1.3,16.); }
      vec3 gn2=normalize(cross(dFdx(vWp),dFdy(vWp))); pCol=mix(pCol,pc(vWp.xz*uU*.6,7.)*1.35,clamp(smoothstep(.1,1.,gn2.y)*(.1+.7*dst)-(l>8.5&&l<9.5?.25:0.),0.,.6));   // 上を向いた面には粉塵が積もる
      pNor=n.xyz; pRough=n.w;` });
  return HI.map((hi, i) => ({ geo: stack(hi, LO[i]), hi: hi.attributes.position.count, lo: LO[i].attributes.position.count, mat }));
}

const SHADOW_ONLY = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
// 動かない部品を素材ごとに1つにまとめる（描画の呼び出し回数を減らす）。skip に入れた物と、その中身は残す
export function mergeStatic(root, skip = []) {
  root.updateMatrixWorld(true); const inv = root.matrixWorld.clone().invert(), by = new Map(), gone = [], caster = [], box = new THREE.Vector3();
  const walk = o => {
    for (const c of o.children.slice()) {
      if (skip.includes(c)) continue; if (!c.isMesh || c.isInstancedMesh || Array.isArray(c.material) || !c.visible) { walk(c); continue; }
      const gear = c.material.userData.gear, all = gear !== undefined; let g = c.geometry.clone();
      for (const k of Object.keys(g.attributes)) if (!(k === 'position' || k === 'normal' || (k === 'uv' && !all))) g.deleteAttribute(k);
      if (!all && !g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      if (!g.index) g = mergeVertices(g, 1e-4);   // 同じ頂点は1つにまとめる
      const m = inv.clone().multiply(c.matrixWorld); g.applyMatrix4(m); if (m.determinant() < 0) { const I = g.index; for (let i = 0; i < I.count; i += 3) { const x = I.getX(i + 1); I.setX(i + 1, I.getX(i + 2)); I.setX(i + 2, x); } }
      g.clearGroups(); g.computeBoundingSphere();
      if (c.castShadow && g.boundingSphere.radius > .11) { let q = new THREE.BufferGeometry(); q.setAttribute('position', g.attributes.position); q.setIndex(g.index); q = mergeVertices(q, 1e-3); caster.push(q); }   // ボルトのような小さい物は影を落とさない
      if (all) g.setAttribute('aMat', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count).fill(gear), 1));
      const m2 = all ? gearAll(c.material.side === THREE.DoubleSide) : c.material; if (!by.has(m2)) by.set(m2, []); by.get(m2).push(g); gone.push(c); walk(c);
    }
  };
  walk(root); for (const c of gone) { const kids = c.children.slice(); for (const k of kids) c.parent.attach(k); c.parent.remove(c); }
  for (const [m, G] of by) { const o = new THREE.Mesh(mergeGeometries(G), m); o.receiveShadow = true; root.add(o); }
  // 影は素材に関係ないので、全部まとめた1つの形で落とす（ふだんの描画では何も描かない）
  if (caster.length) { const g = mergeGeometries(caster), o = new THREE.Mesh(g, SHADOW_ONLY), n = g.index.count; g.setDrawRange(0, 0); o.castShadow = true; o.onBeforeShadow = () => g.setDrawRange(0, n); o.onAfterShadow = () => g.setDrawRange(0, 0); root.add(o); }
}
