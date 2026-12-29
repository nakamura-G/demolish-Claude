// 現場の舞台: 空、地面、仮囲い、道路、まわりに続く廃墟の街、回収口
import * as THREE from 'three';
import { NX, NZ, S, OX, OZ, Debris } from './physics.js';
import { Cells } from './building.js';
import { Plan } from './ruins.js';
import { farGeometry } from './mesh.js';
import { LOTS, buildLot } from './sites.js';
import { groundMaterial, gearMaterial, mergeStatic, buildingMaterial, setUnit, label, photo, L } from './looks.js';
import { chamfer } from './kit.js';
import { Truck, pileMaterial, pileGeometry } from './truck.js';
void NX, NZ, S, OX, OZ, Debris;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, rand = (a, b) => a + Math.random() * (b - a);
const RND = s => () => (s = s * 16807 % 2147483647) / 2147483647;

// ---------- 回収口。地面に口を開けた穴。押しても、上から落としても入る ----------
export class Pit {
  constructor() { this.x = 12.6; this.z = 7.6; this.hx = 3.3; this.hz = 3.3; this.queue = []; this.active = 0; this.eaten = 0; this.open = true; }
  dist(x, z) { return this.open ? Math.max(Math.abs(x - this.x) - this.hx, Math.abs(z - this.z) - this.hz) : 99; }   // 縁までの距離。中なら負
  hole(D, i) { return this.open && Math.abs(D.x[i] - this.x) < this.hx - D.r[i] * .25 && Math.abs(D.z[i] - this.z) < this.hz - D.r[i] * .25; }
  collide(D, i) {
    if (!this.open) return; const dx = D.x[i] - this.x, dz = D.z[i] - this.z, r = D.r[i], ax = Math.abs(dx), az = Math.abs(dz), y = D.y[i]; if (this.guide && this.guide[i]) {   // 回収口の上であけた荷。縁にかかったら中へ寄せる（こぼさない）
      if (ax > this.hx + 3 || az > this.hz + 3) this.guide[i] = 0; else { const mx = this.hx - .45, mz = this.hz - .45; if (y < 1.6) { if (ax > mx) { D.x[i] -= Math.sign(dx) * Math.min(ax - mx, .05); D.ox[i] = D.x[i]; } if (az > mz) { D.z[i] -= Math.sign(dz) * Math.min(az - mz, .05); D.oz[i] = D.z[i]; } } D.still[i] = 0; if (D.loose[i] < 4) D.loose[i] = 4; } }
    // 右手の送り板。塀との間に押し込まれた瓦礫を、揺すりながら口へ送る（ここは重機が入れない）
    if (dx > this.hx - .2 && az < this.hz + 1.7 && y < r + 1) { const vx = -.03, vz = az > this.hz - .5 ? -Math.sign(dz) * .02 : 0; D.x[i] += vx; D.ox[i] += vx; D.z[i] += vz; D.oz[i] += vz; D.still[i] = 0; if (D.loose[i] < 4) D.loose[i] = 4; }
    if (ax > this.hx || az > this.hz || y > r + .25) return;
    D.still[i] = 0; if (D.loose[i] < 4) D.loose[i] = 4; if (y >= r) return;
    // 斜めの壁に沿って中央へ寄せる。勢いは与えない
    const t = clamp(1 + (y - r) / 1.9, 0, 1), lx = (this.hx - .1) * (.34 + .66 * t) - r * .6, lz = (this.hz - .1) * (.62 + .38 * t) - r * .6;
    if (ax > lx) { const k = -Math.sign(dx) * Math.min(ax - lx, .08); D.x[i] += k; D.ox[i] = D.x[i]; } if (az > lz) { const k = -Math.sign(dz) * Math.min(az - lz, .08); D.z[i] += k; D.oz[i] = D.z[i]; }
    D.touch[i] = 1; if (y < -1.35) { if (y < -1.5) D.y[i] = -1.5; this.queue.push(i); }
  }
}

const MN = 256;
export class Stage {
  constructor(scene, M, AS) {
    this.scene = scene; this.M = M; this.pit = new Pit(); this.mask = new Uint8Array(MN * MN * 2); this.maskTex = new THREE.DataTexture(this.mask, MN, MN, THREE.RGFormat); this.maskTex.magFilter = this.maskTex.minFilter = THREE.LinearFilter; this.maskTex.unpackAlignment = 1; this.dirty = true;
    // 空: 地平線ほどかすむ
    this.skyU = { a: { value: new THREE.Color() }, b: { value: new THREE.Color() }, s: { value: new THREE.Vector3(-21, 23, 10).normalize() } };
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(420, 24, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: this.skyU, vertexShader: 'varying vec3 d; void main(){ d=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: `uniform vec3 a,b,s; varying vec3 d; float h(vec2 p){ return fract(sin(dot(p,vec2(12.9,78.2)))*43758.5); } float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
      void main(){ vec3 v=normalize(d); float t=smoothstep(.0,.55,v.y); vec3 c=mix(a,b,t); vec2 q=v.xz/max(.08,v.y+.12); float cl=n(q*1.1)*.5+n(q*2.3+4.)*.3+n(q*5.1)*.2; c=mix(c,vec3(1.,.985,.95)*mix(.86,1.,cl),smoothstep(.5,.78,cl)*.55*smoothstep(.02,.25,v.y)); c+=vec3(1.,.82,.55)*pow(max(0.,dot(v,s)),14.)*.22; gl_FragColor=vec4(c,1.);
      #include <colorspace_fragment>
      }` })); this.sky.frustumCulled = false; this.sky.renderOrder = -10; scene.add(this.sky);
    this.groundMat = groundMaterial(this.maskTex); this.ground = new THREE.Mesh(new THREE.BufferGeometry(), this.groundMat); this.ground.receiveShadow = true; scene.add(this.ground); this.cutGround(true);
    this.around(AS); this.pitModel(); this.far = new THREE.Group(); scene.add(this.far); this.farMat = buildingMaterial(false, THREE.DoubleSide); this.farCache = new Map(); this.C2 = null;
    this.weeds();
  }
  // 地面。回収口の所だけ穴をあける
  cutGround(hole) {
    const { x, z, hx, hz } = this.pit, R = 170, P = [], N = [], I = [], q = (x0, z0, x1, z1) => { const k = P.length / 3; P.push(x0, 0, z0, x1, 0, z0, x1, 0, z1, x0, 0, z1); for (let i = 0; i < 4; i++) N.push(0, 1, 0); I.push(k, k + 2, k + 1, k, k + 3, k + 2); };
    if (hole) { q(-R, -R, R, z - hz); q(-R, z + hz, R, R); q(-R, z - hz, x - hx, z + hz); q(x + hx, z - hz, R, z + hz); } else q(-R, -R, R, R);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setIndex(I); this.ground.geometry.dispose(); this.ground.geometry = g; this.pit.open = hole; if (this.pm) this.pm.visible = hole;
  }
  stamp(x, z, r, amt, ch = 0) {   // amt>0 で汚れる / <0 で綺麗になる
    const k = MN / 48, cx = (x + 24) * k, cz = (z + 24) * k, R = r * k, m = this.mask;
    for (let b = Math.max(0, cz - R | 0); b <= Math.min(MN - 1, cz + R + 1 | 0); b++) for (let a = Math.max(0, cx - R | 0); a <= Math.min(MN - 1, cx + R + 1 | 0); a++) { const d = Math.hypot(a - cx, b - cz) / R; if (d > 1) continue; const i = (a + b * MN) * 2 + ch, f = amt < 0 ? Math.min(1, (1 - d) * 3) : (1 - d); m[i] = clamp(m[i] + amt * 255 * f, 0, 255); }
    this.dirty = true;
  }
  fillMask(clean) { const m = this.mask; for (let b = 0; b < MN; b++) for (let a = 0; a < MN; a++) { const i = (a + b * MN) * 2; m[i] = clean ? clamp(26 + Math.sin(a * .13) * Math.cos(b * .11) * 18 + rand(-8, 8), 0, 255) : clamp(130 + Math.sin(a * .13) * Math.cos(b * .11) * 42 + Math.sin(a * .05 + b * .07) * 30 + rand(-10, 10), 0, 255); m[i + 1] = 0; } this.dirty = true; }
  flush() { if (this.dirty) { this.maskTex.needsUpdate = true; this.dirty = false; } }

  around(AS) {
    const { scene, M } = this, G0 = this.outer = new THREE.Group(), FG = this.fence = new THREE.Group(); let G = FG; scene.add(G0, FG); const r = RND(11);
    const inst = (g, m, n, f, shadow = true) => { const o = new THREE.InstancedMesh(g, m, n), d = new THREE.Object3D(); for (let i = 0; i < n; i++) { d.scale.set(1, 1, 1); d.rotation.set(0, 0, 0); f(d, i); d.updateMatrix(); o.setMatrixAt(i, d.matrix); } o.frustumCulled = false; o.castShadow = shadow; o.receiveShadow = true; G.add(o); return o; };
    const F = 21.2, W = 2.12, N = 20, put = (d, i, off, y) => { const s = i / N | 0, k = (i % N) * W - F + W / 2, e = F + off; d.position.set(s < 2 ? k : (s === 2 ? -e : e), y, s < 2 ? (s ? e : -e) : k); d.rotation.y = s < 2 ? 0 : Math.PI / 2; if (s === 3 && Math.abs(k - this.pit.z) < 6) d.scale.setScalar(0); };   // 右手は搬出口をあける
    const rib = new THREE.BoxGeometry(W - .02, 2.7, .05, 12, 1, 1), p = rib.attributes.position; for (let i = 0; i < p.count; i++) { const k = Math.round((p.getX(i) / (W - .02) + .5) * 12); p.setZ(i, p.getZ(i) + (k % 2 ? .035 : -.035)); } rib.computeVertexNormals();
    const miss = i => r() < .1; const gone = Array.from({ length: N * 4 }, (_, i) => miss(i));
    inst(rib, M.fence, N * 4, (d, i) => { put(d, i, 0, 1.42); d.rotation.z = (r() - .5) * .04; d.rotation.x = (r() - .5) * .03; d.position.y += (r() - .5) * .08; if (gone[i]) { d.scale.setScalar(0); } });
    inst(chamfer(.1, 3.0, .1, .015), M.rust, N * 4, (d, i) => { put(d, i, .12, 1.45); const s = i / N | 0; if (s < 2) d.position.x -= W / 2; else d.position.z -= W / 2; }); inst(chamfer(W, .07, .07, .012), M.rust, N * 8, (d, i) => put(d, i % (N * 4), .12, i < N * 4 ? .7 : 2.3));
    for (let i = 0; i < 6; i++) { const o = AS.models.barrier.clone(); o.scale.setScalar(1.15); const s = i < 3; o.position.set(s ? 20.4 : -20.2, 0, s ? 14.5 + i * 2 : -13 + i * 3.4); o.rotation.y = Math.PI / 2 + (r() - .5) * .3; G.add(o); }
    for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) for (const k of [-1, 1]) { const o = AS.models.barrier.clone(); o.scale.setScalar(1.15); o.position.set(a * (17.4 + k * 1.02), 0, b * (17.4 - k * 1.02)); o.rotation.y = a * b * Math.PI / 4 + (r() - .5) * .1; G.add(o); }   // 隅は斜めにふさぐ
    G = G0;
    // 敷地のまわりの道路
    const road = gearMaterial({ name: 'road', layer: L.ASPHALT, rep: .3, tint: [.62, .62, .62], grime: .4, bump: .8 }), curb = M.conc, R0 = 22.6, R1 = 29.5; const strip = (x0, z0, x1, z1, y, m) => { const o = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2), m); o.position.set((x0 + x1) / 2, y, (z0 + z1) / 2); o.receiveShadow = true; G.add(o); };
    strip(-170, R0, 170, R1, .03, road); strip(-170, -R1, 170, -R0, .03, road); strip(R0, -170, R1, 170, .035, road); strip(-R1, -170, -R0, 170, .035, road); void curb;
    const line = new THREE.MeshStandardMaterial({ color: 0xa8a396, roughness: 1 }); for (const [x, z, a] of [[0, 26, 0], [0, -26, 0], [26, 0, 1], [-26, 0, 1]]) { const o = new THREE.InstancedMesh(new THREE.PlaneGeometry(2.6, .13).rotateX(-Math.PI / 2), line, 34), d = new THREE.Object3D(); for (let i = 0; i < 34; i++) { const t = -92 + i * 5.6; d.position.set(a ? x : t, .05, a ? t : z); d.rotation.y = a ? Math.PI / 2 : 0; d.scale.set(r() < .25 ? .001 : .6 + r() * .4, 1, 1); d.updateMatrix(); o.setMatrixAt(i, d.matrix); } o.receiveShadow = true; o.frustumCulled = false; G.add(o); }
    // 傾いた電柱とたるんだ電線
    const pole = new THREE.CylinderGeometry(.13, .19, 9, 10), poles = []; for (let i = 0; i < 7; i++) { const o = new THREE.Mesh(pole, M.conc), a = -34 + i * 12; o.position.set(a, 4.4, -31.2); o.rotation.set((r() - .5) * .12, 0, (r() - .5) * .22); o.castShadow = true; G.add(o); const c = new THREE.Mesh(chamfer(1.9, .1, .1, .01), M.rust); c.position.y = 3.6; o.add(c); const c2 = c.clone(); c2.position.y = 3.0; o.add(c2); o.updateMatrixWorld(true); poles.push([new THREE.Vector3(-.8, 3.7, 0).applyMatrix4(o.matrixWorld), new THREE.Vector3(.8, 3.7, 0).applyMatrix4(o.matrixWorld)]); }
    for (let i = 0; i < 6; i++) for (let k = 0; k < 2; k++) { if (i === 3 && k) continue; const A = poles[i][k], B = poles[i + 1][k], m = A.clone().lerp(B, .5); m.y -= 1.2 + r() * 1.6; G.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(A, m, B), 10, .025, 3), M.rubber)); }
    // 道の外に積もった瓦礫の山
    const hg = new THREE.PlaneGeometry(200, 200, 80, 80).rotateX(-Math.PI / 2), hp = hg.attributes.position; for (let i = 0; i < hp.count; i++) { const x = hp.getX(i), z = hp.getZ(i), m = Math.max(Math.abs(x), Math.abs(z)), n = Math.max(0, Math.sin(x * .23 + 1) * Math.cos(z * .19) + .15), t = clamp((Math.min(Math.abs(Math.abs(x) - 26), Math.abs(Math.abs(z) - 26)) - 5) / 7, 0, 1); hp.setY(i, m < 18.5 ? -9 : m < 24 ? -.5 : -.3 + t * (n * 1.4 + r() * .3 + .15)); } hg.computeVertexNormals(); const hill = new THREE.Mesh(hg, gearMaterial({ name: 'hill', layer: 7, rep: .36, bump: 1.4, grime: .12 })); hill.receiveShadow = true; scene.add(hill); this.hill = hill;
  }

  // 雑草。はり付けた絵ではなく、細い葉の形
  weeds() {
    const P = [], N = [], T = [], r = RND(77); for (let i = 0; i < 11; i++) { const a = r() * 6.283, h = .25 + r() * .5, w = .016 + r() * .014, b = .08 + r() * .22, x0 = Math.cos(a) * r() * .1, z0 = Math.sin(a) * r() * .1, px = -Math.sin(a) * w, pz = Math.cos(a) * w, Q = [0, .5, 1].map(t => [x0 + Math.cos(a) * b * t * t, h * t * (1 - t * .15), z0 + Math.sin(a) * b * t * t, 1 - t * .9]); for (let k = 0; k < 2; k++) { const u = Q[k], v = Q[k + 1], A = [u[0] - px * u[3], u[1], u[2] - pz * u[3]], B = [u[0] + px * u[3], u[1], u[2] + pz * u[3]], C = [v[0] + px * v[3], v[1], v[2] + pz * v[3]], D = [v[0] - px * v[3], v[1], v[2] - pz * v[3]]; for (const p of [A, B, C, A, C, D]) { P.push(...p); N.push(Math.cos(a) * .3, .95, Math.sin(a) * .3); T.push(p[1] / .7); } } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('aH', new THREE.Float32BufferAttribute(T, 1));
    const m = photo({ side: THREE.DoubleSide }, { key: 'weed', vcommon: 'attribute float aH; varying float vH; varying float vS;', vert: 'vec3 transformed=position; vH=aH; vS=fract(instanceMatrix[3].x*3.7+instanceMatrix[3].z*1.9);', fcommon: 'varying float vH; varying float vS;', frag: 'pCol=mix(vec3(.05,.052,.02),mix(vec3(.17,.2,.06),vec3(.34,.29,.13),vS*vS),vH)*(.8+.5*vn(vWp.xz*3.)); pRough=.85;' });
    this.weed = new THREE.InstancedMesh(g, m, 420); this.weed.receiveShadow = true; this.weed.frustumCulled = false; this.weed.count = 0; this.scene.add(this.weed); this.wp = [];
  }
  growWeeds(C, seed, clean) {
    const r = RND(seed * 31 + 7), o = new THREE.Object3D(); this.wp = []; const n = 420; for (let i = 0; i < n; i++) { const inside = !clean && i < 210; let x, z; if (inside) { x = -19 + r() * 38; z = -19 + r() * 38; const near = C && C.near(x, .3, z, 1.2, []).length; if (!near && r() < .55) { x = (r() < .5 ? -1 : 1) * (17 + r() * 3.5); } if (C && C.near(x, .3, z, .3, []).length) z += 1.4; if (this.pit.dist(x, z) < 1) x = -19; } else { const s = r() * 4 | 0, t = -30 + r() * 60, e = 21.6 + r() * .9 + (r() < .35 ? 8.2 : 0); x = s < 2 ? t : s === 2 ? -e : e; z = s < 2 ? (s ? e : -e) : t; if (Math.abs(x) < 20 && Math.abs(z) < 20) x += 40; } const k = (.6 + r() * 1.1) / this.u; o.position.set(x, 0, z); o.rotation.y = r() * 6.28; o.scale.set(k, k * (.7 + r() * .7), k); o.updateMatrix(); this.weed.setMatrixAt(i, o.matrix); this.wp.push(inside ? [x, z] : null); }
    this.weed.count = n; this.weed.instanceMatrix.needsUpdate = true;
  }
  mow(x, z, R) { let any = false; for (let i = 0; i < this.wp.length; i++) { const p = this.wp[i]; if (p && Math.abs(p[0] - x) < R && Math.abs(p[1] - z) < R) { this.wp[i] = null; this.weed.setMatrixAt(i, ZERO); any = true; } } if (any) this.weed.instanceMatrix.needsUpdate = true; }

  // まわりの街区: 同じ街の別の敷地をそのまま並べ、奥には巨大な廃墟がそびえる
  city(id) {
    const d = LOTS[id].d; if (this.farD !== d) {
      this.farD = d; this.far.clear(); for (const g of this.farCache.values()) g.dispose(); this.farCache.clear();
      const C2 = this.C2 || (this.C2 = new Cells(9000)), P = this.P2 || (this.P2 = new Plan()); C2.on = {};
      const geo = i => { if (!this.farCache.has(i)) { C2.reset(); const r = buildLot(P, i, 3); P.commit(C2, r); const g = farGeometry(C2); g.computeBoundingSphere(); this.farCache.set(i, g); } return this.farCache.get(i); }, put = (i, x, z, rot, k, y = 0) => { const o = new THREE.Mesh(geo(i), this.farMat); o.position.set(x, y, z); o.rotation.y = rot * Math.PI / 2; o.scale.setScalar(k); o.updateMatrixWorld(); o.matrixAutoUpdate = false; this.far.add(o); };
      const L0 = d.lots.map(l => l.id), n = L0.length, A = L0[0], B = L0[1 % n], Ct = L0[2 % n]; put(B, 0, -52, 0, 1); put(Ct, -53, -50, 1, 1); put(A, 53, -51, 3, 1); put(A, -54, 4, 1, 1); put(B, 55, 2, 3, 1); put(Ct, 2, 54, 2, 1);
      const T = LOTS.findIndex(l => l.d.id === 'kousou'), T2 = T + 1, Y = LOTS.findIndex(l => l.d.id === 'kyodai'), big = d.id === 'kousou' || d.id === 'kyodai' ? 1.6 : Math.min(4.2, 2.6 / d.u); put(T, -34, -128, 0, big); put(T2, 48, -136, 0, big * .9); if (Y >= 0) put(Y, 112, -88, 3, big * .75); put(T2, -118, -70, 1, big * .8);
    }
  }
  setLook(d, u) { this.u = u; setUnit(u); const [a, b] = d.haze; this.haze = new THREE.Color(a); this.skyU.a.value.set(a); this.skyU.b.value.set(b); this.scene.fog.color.set(a); this.scene.background = null; }

  // ---------- 回収口の見た目 ----------
  pitModel() {
    const { M, pit } = this, g = this.pm = new THREE.Group(); this.scene.add(g); g.position.set(pit.x, 0, pit.z); const X = pit.hx, Z = pit.hz;
    const B = (w, h, d, m, x, y, z, rx = 0, rz = 0, r) => { const o = new THREE.Mesh(chamfer(w, h, d, r ?? Math.min(.03, w * .2, h * .2, d * .2)), m); o.position.set(x, y, z); o.rotation.set(rx, 0, rz); o.castShadow = o.receiveShadow = true; g.add(o); return o; };
    for (const s of [-1, 1]) { B(X * 2 + .9, .07, .45, M.hazard, 0, .0, s * (Z + .2)); B(.45, .07, Z * 2, M.hazard, s * (X + .2), .0, 0); B(X * 2 + 1.5, .05, .4, M.worn, 0, -.005, s * (Z + .58)); B(.4, .05, Z * 2 + .9, M.worn, s * (X + .58), -.005, 0); { const o = B(X * 2, 2.2, .08, M.worn, 0, -.95, s * (Z - .5), s * .5); o.castShadow = false; } { const o = B(.08, 2.9, Z * 2, M.worn, s * (X - 1.05), -.95, 0, 0, -s * .82); o.castShadow = false; } }
    B(X * 2, .1, Z * 2, M.dark, 0, -2.25, 0); this.belt = B(1.9, .1, Z * 2 - 1.2, M.rubber, 0, -1.78, 0); this.cleats = new THREE.InstancedMesh(chamfer(1.8, .07, .08, .01), M.dark, 12); this.cleats.frustumCulled = false; g.add(this.cleats);
    this.rolls = [-1, 1].map(s => { const r = new THREE.Group(); r.position.set(s * .62, -1.5, 0); g.add(r); const Lz = Z * 2 - 1.5, c = new THREE.Mesh(new THREE.CylinderGeometry(.42, .42, Lz, 18).rotateX(Math.PI / 2), M.steel); c.receiveShadow = true; r.add(c); const n = 108, t = new THREE.InstancedMesh(chamfer(.18, .3, .18, .04), M.worn, n), d = new THREE.Object3D(); for (let i = 0; i < n; i++) { const a = (i % 6) / 6 * 6.283 + (i / 6 | 0) * .5; d.position.set(Math.sin(a) * .5, Math.cos(a) * .5, -Lz / 2 + .15 + (i / 6 | 0) * (Lz - .3) / 17); d.rotation.set(0, 0, -a); d.updateMatrix(); t.setMatrixAt(i, d.matrix); } t.receiveShadow = true; r.add(t); return r; });
    // 右へ上がる搬出コンベアと、積み込み口
    const x0 = X + .9, y0 = .15, x1 = X + 6.4, y1 = 4.6, a = Math.atan2(y1 - y0, x1 - x0), l = Math.hypot(x1 - x0, y1 - y0), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2; this.ramp = { x0, y0, x1, y1, l, a };
    B(3.5, .05, Z * 2 + 3.2, M.worn, X + 2.2, -.004, 0); for (const s of [-1, 1]) B(3.5, .09, .16, M.green, X + 2.2, .02, s * (Z + 1.6)); for (let k = 0; k < 6; k++) if (Math.abs(-Z - 1 + k * (Z * 2 + 2) / 5) > 1.2) B(3.1, .03, .1, M.dark, X + 2.2, .03, -Z - 1 + k * (Z * 2 + 2) / 5);   // 送り板
    B(1.5, 1.0, 2.0, M.green, X + 1.1, .5, 0); for (const s of [-1, 1]) { const o = B(l, .34, .09, M.green, cx, cy, s * .72, 0, a); void o; B(l, .05, .05, M.hazard, cx - Math.sin(a) * .62, cy + Math.cos(a) * .62, s * .78, 0, a); for (let k = 0; k < 5; k++) { const t = .1 + k * .2; B(.06, .5, .06, M.green, x0 + (x1 - x0) * t - Math.sin(a) * .35, y0 + (y1 - y0) * t + Math.cos(a) * .35, s * .76, 0, a); } B(.16, y1 - .5, .16, M.dark, x1 - 1.0, (y1 - .5) / 2, s * .74); B(.16, y1 * .5, .16, M.dark, cx - .2, y1 * .25, s * .74); } B(l, .07, 1.3, M.rubber, cx, cy + .1, 0, 0, a); B(.1, .1, 1.6, M.dark, x1 - 1, 1.6, 0); B(1.2, .9, 1.5, M.green, x1 + .15, y1 - .1, 0, 0, -.2);
    this.clods = new THREE.InstancedMesh(chamfer(.42, .3, .4, .09), pileMaterial(), 16); this.clods.castShadow = true; this.clods.frustumCulled = false; g.add(this.clods);
    this.light = new THREE.Mesh(new THREE.CylinderGeometry(.09, .09, .2, 14), M.red.clone()); this.light.position.set(X + 1.1, 1.12, .8); g.add(this.light); const post = B(.1, 2.6, .1, M.dark, -X - .55, 1.3, -Z - .45); void post;
    const sm = new THREE.MeshStandardMaterial({ map: label('回 収 口', 512, 128, '#e9e4d2', '#27483a', '900 84px "Hiragino Sans","Noto Sans JP","Yu Gothic",sans-serif'), roughness: .7, side: THREE.DoubleSide }), sg = new THREE.Mesh(new THREE.PlaneGeometry(1.9, .48), sm); sg.position.set(-X + .42, 2.25, -Z - .4); g.add(sg);
    mergeStatic(g, [...this.rolls, this.cleats, this.clods, this.light, sg]); this.truck = new Truck(M, this.scene); this.tr = { s: 0, t: 0, load: 0 }; this.mv = 0; this.setPit(false);
  }
  setPit(rolls) { this.hasRolls = rolls; for (const r of this.rolls) r.visible = rolls; this.cleats.visible = !rolls; }
  // 搬出トラックが来て、いっぱいになったら走り去る（見た目だけ。待たせない）
  update(dt, time) {
    const p = this.pit, act = p.active, o = _o, k = 1 / this.u; p.active = Math.max(0, act - dt * .8); if (!p.open) { this.truck.root.visible = false; return; }
    for (let i = 0; i < 2; i++) this.rolls[i].rotation.z += (i ? 1 : -1) * dt * (1.2 + act * 7); this.mv += dt * (.25 + act * 1.6);
    if (!this.hasRolls) { for (let i = 0; i < 12; i++) { const t = (i / 12 + this.mv * .3) % 1; o.position.set(0, -1.7, -2.5 + t * 5); o.rotation.set(0, 0, 0); o.scale.setScalar(1); o.updateMatrix(); this.cleats.setMatrixAt(i, o.matrix); } this.cleats.instanceMatrix.needsUpdate = true; }
    this.flow = Math.max(0, (this.flow || 0) + (act > .1 ? dt * 1.2 : -dt * .35)); this.flow = Math.min(1, this.flow); const R = this.ramp; for (let i = 0; i < 16; i++) { const t = (i / 16 + this.mv * .16) % 1, s = this.flow > ((i * 7) % 16) / 16 ? 1 : 0; o.position.set(R.x0 + (R.x1 - R.x0) * t - Math.sin(R.a) * .3, R.y0 + (R.y1 - R.y0) * t + Math.cos(R.a) * .32, ((i * 13) % 7 - 3) * .1); o.rotation.set(i, i * 2, R.a); o.scale.setScalar(s * (.7 + (i * 5 % 4) * .14)); o.updateMatrix(); this.clods.setMatrixAt(i, o.matrix); } this.clods.instanceMatrix.needsUpdate = true;
    this.light.visible = act > .05 ? time * 5 % 1 < .55 : true;
    const T = this.tr, tr = this.truck, kk = clamp(k, .7, 1.25), X = p.x + R.x1 + .3, Z0 = p.z + 2.6 * kk; tr.root.visible = true; if (this.flow > .05 && T.s === 1) T.load = Math.min(1, T.load + dt * .11 * this.flow); let z = Z0, mv = 0;
    if (T.s === 0) { T.t += dt / 4.2; const e = 1 - (1 - Math.min(1, T.t)) ** 2; z = Z0 + 60 * (1 - e); mv = dt * 14 * (1 - e); if (T.t >= 1) { T.s = 1; T.t = 0; } } else if (T.s === 1) { if (T.load >= 1) { T.s = 2; T.t = 0; } } else { T.t += dt / 5; const e = T.t * T.t; z = Z0 - 80 * e; mv = dt * 30 * T.t; if (T.t >= 1) { T.s = 0; T.t = 0; T.load = 0; } }
    tr.setFill(T.load); tr.place(X, 0, z, Math.PI / 2, kk, mv); this.truckMoving = T.s !== 1;
  }
}
const _o = new THREE.Object3D(), ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
export { MN, pileGeometry };
