// 質感づくり。画像ファイルは使わず、起動時にテクスチャと形を生成する。
import * as THREE from 'three';

function noiseTile(n, seed) {
  const g = new Float32Array(n * n); let s = seed * 9301 + 49297;
  for (let i = 0; i < n * n; i++) { s = (s * 16807) % 2147483647; g[i] = s / 2147483647; }
  return (x, y) => {
    x *= n; y *= n; const xi = Math.floor(x), yi = Math.floor(y); let fx = x - xi, fy = y - yi;
    fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    const a = ((xi % n) + n) % n, b = ((yi % n) + n) % n, a1 = (a + 1) % n, b1 = (b + 1) % n;
    return (g[a + b * n] * (1 - fx) + g[a1 + b * n] * fx) * (1 - fy) + (g[a + b1 * n] * (1 - fx) + g[a1 + b1 * n] * fx) * fy;
  };
}
function fbm(seed, base = 4, oct = 5) {
  const L = []; for (let i = 0; i < oct; i++) L.push(noiseTile(base << i, seed + i * 7));
  return (x, y) => { let v = 0, a = .5, t = 0; for (const f of L) { v += f(x, y) * a; t += a; a *= .55; } return v / t; };
}
function tex(size, fn, after) {
  const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d'), im = g.createImageData(size, size), d = im.data;
  for (let y = 0, k = 0; y < size; y++) for (let x = 0; x < size; x++, k += 4) { const p = fn(x / size, y / size, x, y); d[k] = p[0]; d[k + 1] = p[1]; d[k + 2] = p[2]; d[k + 3] = 255; }
  g.putImageData(im, 0, 0); if (after) after(g, size);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t), cl = v => v < 0 ? 0 : v > 1 ? 1 : v;
let R = 1; const rnd = () => (R = (R * 16807) % 2147483647) / 2147483647;

export function makeTextures() {
  const T = {}, n1 = fbm(3), n2 = fbm(11, 8, 4), n3 = fbm(23, 32, 3), n4 = fbm(31, 3, 4);
  // 割れたコンクリートの断面: 骨材の粒が見える
  T.rough = tex(512, (x, y) => { const a = n1(x, y), b = n3(x, y), s = b > .62 ? 1.16 : b < .36 ? .72 : 1; const v = (112 + a * 78) * s; return [v * 1.02, v * .985, v * .93]; }, (g, s) => {
    for (let i = 0; i < 420; i++) { const x = rnd() * s, y = rnd() * s, r = 2 + rnd() * 6, v = 95 + rnd() * 115 | 0; g.fillStyle = `rgb(${v},${v - 5},${v - 16})`; g.beginPath(); g.ellipse(x, y, r, r * (.6 + rnd() * .4), rnd() * 3, 0, 7); g.fill(); g.strokeStyle = 'rgba(40,36,30,.35)'; g.lineWidth = 1; g.stroke(); }
  });
  // 外壁: 古びた塗装。雨だれ、ひび、型枠の目地
  T.wall = tex(512, (x, y) => { const a = n1(x, y), b = n4(x, y * .35), st = cl((n2(x * 1, y * .06) - .5) * 3.2) * cl(1.1 - y * .6), k = n3(x, y); let c = [206, 199, 182]; c = mix(c, [150, 143, 128], cl((a - .42) * 1.7)); c = mix(c, [96, 90, 80], st * .55); if (b > .63) c = mix(c, [163, 158, 148], cl((b - .63) * 14)); const m = .93 + k * .12; return c.map(v => v * m); }, (g, s) => {
    g.strokeStyle = 'rgba(60,54,46,.42)'; g.lineWidth = 2; for (const y of [0, s / 2]) { g.beginPath(); g.moveTo(0, y + 1); g.lineTo(s, y + 1); g.stroke(); } g.beginPath(); g.moveTo(1, 0); g.lineTo(1, s); g.stroke();
    g.strokeStyle = 'rgba(48,42,36,.6)'; for (let i = 0; i < 7; i++) { let x = rnd() * s, y = rnd() * s, a = rnd() * 6; g.lineWidth = .8 + rnd(); g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 14; k++) { a += (rnd() - .5) * 1.1; x += Math.cos(a) * 11; y += Math.sin(a) * 11; g.lineTo(x, y); } g.stroke(); }
    g.fillStyle = 'rgba(96,60,34,.32)'; for (let i = 0; i < 6; i++) { const x = rnd() * s, y = rnd() * s * .6; const q = g.createLinearGradient(0, y, 0, y + 120); q.addColorStop(0, 'rgba(110,62,30,.5)'); q.addColorStop(1, 'rgba(110,62,30,0)'); g.fillStyle = q; g.fillRect(x, y, 5 + rnd() * 9, 120); }
  });
  // れんが: 1.2m四方ぶん
  T.brick = tex(512, (x, y, px, py) => {
    const rows = 14, cols = 5, ry = y * rows, r = Math.floor(ry), rx = x * cols + (r % 2) * .5, c = Math.floor(rx) % cols, fy = ry - r, fx = rx - Math.floor(rx);
    const m = fy < .13 || fx < .045, a = n1(x, y), k = n3(x, y), h = Math.abs(Math.sin((r * 12.9898 + c * 78.233) * 43.7)) % 1;
    if (m) { const v = 150 + k * 45 - a * 30; return [v, v * .95, v * .86]; }
    let q = mix([158, 78, 54], [112, 50, 38], h); if (h > .82) q = [186, 112, 78]; if (h < .08) q = [84, 48, 42];
    const e = Math.min(fy - .13, 1 - fy, (fx - .045) * 2, (1 - fx) * 2) < .08 ? .84 : 1, s = (.78 + k * .42) * e; q = mix(q, [120, 108, 96], cl((a - .56) * 2.2)); return q.map(v => v * s);
  });
  // 片付いた地面: 締め固めた土
  T.soil = tex(512, (x, y) => { const a = n1(x, y), b = n3(x, y), c = n4(x, y); const v = .86 + a * .2 + (b - .5) * .13; return mix([133, 98, 66], [116, 84, 57], c).map(q => q * v); });
  // 粉塵と細かい破片で汚れた地面
  T.dusty = tex(512, (x, y) => { const a = n1(x, y), b = n3(x, y), c = n2(x, y); let v = .8 + a * .28 + (b - .5) * .3; return mix([172, 160, 140], [146, 134, 115], c).map(q => q * v); }, (g, s) => {
    for (let i = 0; i < 1100; i++) { const x = rnd() * s, y = rnd() * s, r = .6 + rnd() * rnd() * 2.6, br = rnd() < .16, v = 95 + rnd() * 120 | 0; g.fillStyle = 'rgba(50,44,38,.4)'; g.fillRect(x + 1, y + 1.4, r * 1.5, r); g.fillStyle = br ? `rgb(${v * .9 | 0},${v * .55 | 0},${v * .42 | 0})` : `rgb(${v},${v - 4},${v - 14})`; g.save(); g.translate(x, y); g.rotate(rnd() * 3); g.fillRect(-r * .7, -r * .5, r * 1.5, r); g.restore(); }
  });
  // 重機の塗装: 擦れと油汚れ
  T.paint = tex(256, (x, y) => { const a = n1(x, y), b = n3(x, y); let v = 1 - cl((a - .5) * 1.5) * .3; if (b > .7 && a > .5) return [120, 112, 102]; return [255 * v, 252 * v, 245 * v]; });
  T.steel = tex(256, (x, y) => { const a = n1(x, y), b = n3(x, y * .2); let c = mix([132, 128, 122], [92, 74, 60], cl((a - .45) * 2.4)); const v = .82 + b * .36; return c.map(q => q * v); });
  T.hazard = (() => { const c = document.createElement('canvas'); c.width = 256; c.height = 32; const g = c.getContext('2d'); g.fillStyle = '#e9b410'; g.fillRect(0, 0, 256, 32); g.fillStyle = '#191a1c'; for (let i = -1; i < 9; i++) { g.beginPath(); g.moveTo(i * 32, 32); g.lineTo(i * 32 + 16, 32); g.lineTo(i * 32 + 48, 0); g.lineTo(i * 32 + 32, 0); g.fill(); } const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; return t; })();
  T.decal = label('KAITAI 07', 512, 140, '#26282b', '#f3a712', 'italic 900 92px "Arial Black",Arial,sans-serif');
  T.facade = (() => {
    const c = document.createElement('canvas'); c.width = 128; c.height = 256; const g = c.getContext('2d'); g.fillStyle = '#8d867a'; g.fillRect(0, 0, 128, 256);
    for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(${rnd() < .5 ? '40,36,32' : '190,180,165'},.05)`; g.fillRect(rnd() * 128, rnd() * 256, 3 + rnd() * 14, 8 + rnd() * 50); }
    for (let y = 0; y < 8; y++) for (let x = 0; x < 4; x++) { g.fillStyle = rnd() < .18 ? '#6f6a61' : rnd() < .5 ? '#23262a' : '#343a3f'; g.fillRect(8 + x * 31, 9 + y * 32, 21, 17); g.fillStyle = 'rgba(30,26,22,.25)'; g.fillRect(9 + x * 31, 26 + y * 32, 19, 9); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
  })();
  return T;
}
export function label(text, w, h, fg, bg, font) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
  if (bg) { g.fillStyle = bg; g.fillRect(0, 0, w, h); } g.fillStyle = fg; g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle';
  const L = text.split('\n'); L.forEach((s, i) => g.fillText(s, w / 2, h * (i + .5) / L.length + 4, w * .94));
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

export function makeMaterials(T) {
  const m = (o) => new THREE.MeshStandardMaterial(o), M = {};
  M.paint = m({ color: 0xf2a00c, map: T.paint, roughness: .48, metalness: .12 });
  M.dark = m({ color: 0x33363a, roughness: .62, metalness: .45 });
  M.steel = m({ color: 0xa9a49b, map: T.steel, roughness: .42, metalness: .75 });
  M.worn = m({ color: 0x8b8880, map: T.steel, roughness: .5, metalness: .62, side: THREE.DoubleSide });
  M.chrome = m({ color: 0xe8edf0, roughness: .12, metalness: 1 });
  M.glass = m({ color: 0x1b2a31, roughness: .08, metalness: .55, transparent: true, opacity: .62 });
  M.rubber = m({ color: 0x2a2b2c, roughness: .8, metalness: .35 });
  M.lamp = m({ color: 0xfff6df, emissive: 0xffe2a0, emissiveIntensity: .7, roughness: .4 });
  M.red = m({ color: 0xff7a1a, emissive: 0xff6a00, emissiveIntensity: 1.6, roughness: .4 });
  M.decal = m({ map: T.decal, roughness: .5 });
  M.hazard = m({ map: T.hazard, roughness: .55 });
  M.green = m({ color: 0x2f6d5a, map: T.paint, roughness: .55, metalness: .2 });
  return M;
}

// 建物セル用の素材。建物全体で模様がつながり、壊れて露出した面だけが割れたコンクリートになる。
export function cellMaterial(T, brick) {
  const mat = new THREE.MeshStandardMaterial({ roughness: .92, metalness: 0, flatShading: true, map: brick ? T.brick : T.wall });
  mat.onBeforeCompile = (s) => {
    s.uniforms.tRough = { value: T.rough };
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      attribute vec4 iInfo; attribute vec3 iRest;
      varying vec3 vRest; varying vec3 vFace; varying vec4 vInfo2;
      float h31(vec3 p){ p=fract(floor(p*10.+.5)*vec3(.1031,.11369,.13787)); p+=dot(p,p.yzx+19.19); return fract((p.x+p.y)*p.z); }`)
      .replace('#include <begin_vertex>', `
      vec3 transformed = position;
      vec3 scl = vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
      vRest = iRest + position*scl; vFace = normal; vInfo2 = iInfo;
      int op = int(iInfo.x+.5) & int(iInfo.y+.5);
      if(op>0){ float h=.06+.42*h31(vRest), g=.06+.42*h31(vRest+7.3);
        if((op&1)>0 && position.x>.4) transformed.x-=h;  if((op&2)>0 && position.x<-.4) transformed.x+=h;
        if((op&4)>0 && position.y>.4) transformed.y-=g;  if((op&8)>0 && position.y<-.4) transformed.y+=g;
        if((op&16)>0 && position.z>.4) transformed.z-=h; if((op&32)>0 && position.z<-.4) transformed.z+=h; }`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      uniform sampler2D tRough; varying vec3 vRest; varying vec3 vFace; varying vec4 vInfo2; float cellH=0.;`)
      .replace('#include <map_fragment>', `
      vec3 an=abs(vFace); vec2 q = an.x>.5? vRest.zy : an.y>.5? vRest.xz : vRest.xy;
      int f = vFace.x>.5?1: vFace.x<-.5?2: vFace.y>.5?4: vFace.y<-.5?8: vFace.z>.5?16:32;
      bool rough=(int(vInfo2.y+.5)&f)>0, ext=(int(vInfo2.z+.5)&f)>0;
      vec3 col;
      if(rough){ col=texture2D(tRough,q*.55).rgb*${brick ? 'vec3(.95,.62,.5)' : 'vec3(.98)'}; }
      else if(ext){ ${brick
        ? 'col=texture2D(map,q*.82).rgb;'
        : 'col=texture2D(map,q*.33).rgb; float b=fract(vRest.y/3.); col=mix(col,col*vec3(.62,.66,.68),step(.9,b)*.8); if(an.y>.5) col*=vec3(.62,.66,.64);'} }
      else { col=texture2D(tRough,q*.21).rgb*.35+vec3(.47,.47,.41); if(an.y<.5 && fract(vRest.y/3.)<.36) col*=vec3(.62,.72,.68); }
      col*=.93+.12*vInfo2.w; cellH=dot(col,vec3(.33));
      diffuseColor.rgb*=col;`)
      .replace('#include <normal_fragment_maps>', `
      { vec2 dH=vec2(dFdx(cellH),dFdy(cellH))*${brick ? '.05' : '.035'}; vec3 sx=dFdx(-vViewPosition), sy=dFdy(-vViewPosition);
        vec3 r1=cross(sy,normal), r2=cross(normal,sx); float det=dot(sx,r1);
        normal=normalize(abs(det)*normal-sign(det)*(dH.x*r1+dH.y*r2)); }`);
  };
  return mat;
}

export function groundMaterial(T, mask) {
  const mat = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, map: T.soil });
  mat.onBeforeCompile = (s) => {
    s.uniforms.tDust = { value: T.dusty }; s.uniforms.tMask = { value: mask };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW=(modelMatrix*vec4(position,1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D tDust; uniform sampler2D tMask; varying vec3 vW;')
      .replace('#include <map_fragment>', `
      vec3 a=texture2D(map,vW.xz*.21).rgb, big=texture2D(map,vW.xz*.037).rgb; a*=.62+big*1.35;
      vec3 b=texture2D(tDust,vW.xz*.23).rgb;
      vec2 mu=vW.xz/48.+.5; float k=(mu.x>0.&&mu.x<1.&&mu.y>0.&&mu.y<1.)?texture2D(tMask,mu).r:.55;
      float n=dot(b,vec3(.33)); k=smoothstep(.0,.55,k*1.25-(.62-n)*.5);
      diffuseColor.rgb*=mix(a,b,k);`);
  };
  return mat;
}

// ---- 瓦礫の形 ----
function bake(geos) {   // [{g, color:fn(faceIndex,normal)->[r,g,b]}] を1つにまとめ、面ごとに平らな陰影とUVを付ける
  const P = [], N = [], U = [], C = []; const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  for (const { g, color } of geos) {
    const q = g.index ? g.toNonIndexed() : g, p = q.attributes.position;
    for (let i = 0; i < p.count; i += 3) {
      a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2);
      n.copy(b).sub(a).cross(c.clone().sub(a)).normalize();
      const col = color(i / 3, n), ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z);
      for (const v of [a, b, c]) { P.push(v.x, v.y, v.z); N.push(n.x, n.y, n.z); C.push(...col); if (ax > ay && ax > az) U.push(v.z * .22 + .3, v.y * .22); else if (ay > az) U.push(v.x * .22, v.z * .22 + .6); else U.push(v.x * .22 + .1, v.y * .22); }
    }
  }
  const r = new THREE.BufferGeometry(); r.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); r.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); r.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); r.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); return r;
}
function jitter(g, amt, seed) {
  const p = g.attributes.position, m = new Map(); R = seed;
  for (let i = 0; i < p.count; i++) { const k = [p.getX(i), p.getY(i), p.getZ(i)].map(v => v.toFixed(3)).join(); if (!m.has(k)) m.set(k, [(rnd() - .5) * amt, (rnd() - .5) * amt, (rnd() - .5) * amt]); const d = m.get(k); p.setXYZ(i, p.getX(i) + d[0], p.getY(i) + d[1], p.getZ(i) + d[2]); }
  return g;
}
export const SHAPES = { CHUNK: 0, BLOCK: 1, SLAB: 2, BRICK: 3, REBAR: 4, BEAM: 5, CLUSTER: 6 };
export function debrisShapes(T) {
  const con = new THREE.MeshStandardMaterial({ map: T.rough, vertexColors: true, roughness: .95 });
  const met = new THREE.MeshStandardMaterial({ map: T.steel, vertexColors: true, roughness: .55, metalness: .55 });
  const grey = [1.12, 1.1, 1.05], paint = [1.5, 1.44, 1.28];
  const box = (x, y, z, w, h, d, ry = 0) => { const g = new THREE.BoxGeometry(w, h, d); g.rotateY(ry); g.translate(x, y, z); return g; };
  const bar = (pts, r) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p))), 5, r, 4);
  const rust = () => [.72, .44, .3], brick = (f) => { const v = .85 + ((f * 7) % 5) * .06; return [1.25 * v, .6 * v, .44 * v]; }, mort = () => [1.2, 1.14, 1.02];
  const br = [];
  for (let y = 0; y < 3; y++) for (let x = 0; x < 2; x++) if (!(y === 2 && x === 1)) br.push({ g: jitter(box(-.47 + x * .94 + (y % 2 ? .3 : -.12), -.5 + y * .47, (y % 2) * .1, .9, .42, 1.05), .1, 5 + x + y * 3), color: brick });
  br.push({ g: box(0, -.1, 0, 1.45, 1.05, .86), color: mort });
  const slab = [{ g: jitter(new THREE.BoxGeometry(2.0, .62, 1.7, 2, 1, 2), .34, 17), color: (f, n) => n.y > .75 ? paint : grey }];
  for (const z of [-.45, .15, .6]) slab.push({ g: bar([[.7, .02, z], [1.15, .05, z], [1.5, .16 + z * .2, z * 1.1]], .05), color: rust });
  return [
    { mat: con, geo: bake([{ g: jitter(new THREE.IcosahedronGeometry(1.1, 0), .55, 41), color: () => grey }]) },
    { mat: con, geo: bake([{ g: jitter(new THREE.BoxGeometry(1.75, 1.35, 1.5), .75, 77), color: (f) => f < 2 ? paint : grey }]) },
    { mat: con, geo: bake(slab) },
    { mat: con, geo: bake([{ g: jitter(box(0, 0, 0, 2.05, .95, 1.1), .12, 9), color: brick }]) },
    { mat: met, geo: bake([{ g: bar([[-3, 0, .1], [-1.2, .15, -.2], [.8, -.05, .3], [2.8, .4, .1]], .16), color: rust }, { g: bar([[-2.4, .1, -.5], [0, 0, -.2], [2.4, .1, -.7]], .14), color: rust }, { g: bar([[-1.6, .05, .9], [0, .3, .3], [1.8, .1, -.2]], .13), color: rust }]) },
    { mat: met, geo: bake([{ g: box(0, .5, 0, 4.6, .16, 1.1), color: rust }, { g: box(0, -.5, 0, 4.6, .16, 1.1), color: rust }, { g: box(0, 0, 0, 4.6, .9, .15), color: () => [.62, .42, .32] }]) },
    { mat: con, geo: bake(br) },
  ];
}
export function windowGeometry() {
  const b = (x, y, z, w, h, d) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); return g; };
  const fr = () => [.55, .55, .53], gl = () => [.12, .19, .22];
  return bake([{ g: b(0, .275, 0, .6, .05, .1), color: fr }, { g: b(0, -.275, 0, .6, .05, .1), color: fr }, { g: b(-.28, 0, 0, .04, .6, .1), color: fr }, { g: b(.28, 0, 0, .04, .6, .1), color: fr }, { g: b(0, 0, 0, .54, .52, .02), color: gl }]);
}
