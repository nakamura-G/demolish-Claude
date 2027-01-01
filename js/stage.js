// 作業中の敷地の舞台: 細かい地面、雑草、回収口、搬出のダンプ（まわりの世界は world.js）
import * as THREE from 'three';
import { mergeStatic, label, photo } from './looks.js';
import { patchMaterial } from './land.js';
import { chamfer } from './kit.js';
import { Truck, pileMaterial, pileGeometry } from './truck.js';
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, rand = (a, b) => a + Math.random() * (b - a);
const RND = s => () => (s = s * 16807 % 2147483647) / 2147483647;

// ---------- 回収口。地面に口を開けた穴。押しても、上から落としても入る ----------
export class Pit {
  constructor() { this.x = 12.6; this.z = 7.6; this.hx = 3.3; this.hz = 3.3; this.queue = []; this.active = 0; this.eaten = 0; this.open = true; }
  dist(x, z) { return this.open ? Math.max(Math.abs(x - this.x) - this.hx, Math.abs(z - this.z) - this.hz) : 99; }   // 縁までの距離。中なら負
  hole(D, i) { return this.open && Math.abs(D.x[i] - this.x) < this.hx - D.r[i] * .25 && Math.abs(D.z[i] - this.z) < this.hz - D.r[i] * .25; }
  collide(D, i) {
    if (!this.open) return; const dx = D.x[i] - this.x, dz = D.z[i] - this.z, r = D.r[i], ax = Math.abs(dx), az = Math.abs(dz), y = D.y[i]; if (this.guide && this.guide[i]) {   // 回収口の上であけた荷。縁にかかったら中へ寄せる（こぼさない）
      if (ax > this.hx + 3 || az > this.hz + 3) this.guide[i] = 0; else { const mx = this.hx - .45, mz = this.hz - .45, push = this.guide[i] === 2, sp = push ? .022 : .05; if (y < (push ? 5 : 1.6)) { if (ax > mx) { D.x[i] -= Math.sign(dx) * Math.min(ax - mx, sp); D.ox[i] = D.x[i]; } if (az > mz) { D.z[i] -= Math.sign(dz) * Math.min(az - mz, sp); D.oz[i] = D.z[i]; } } D.still[i] = 0; if (D.loose[i] < 4) D.loose[i] = 4; } }
    // 右手の送り板。塀との間に押し込まれた瓦礫を、揺すりながら口へ送る（ここは重機が入れない）
    if (dx > this.hx - .2 && az < this.hz + 1.7 && y < r + 1) { const vx = -.03, vz = az > this.hz - .5 ? -Math.sign(dz) * .02 : 0; D.x[i] += vx; D.ox[i] += vx; D.z[i] += vz; D.oz[i] += vz; D.still[i] = 0; if (D.loose[i] < 4) D.loose[i] = 4; }
    // 口の上と縁。積み重なって橋になったり、縁に引っかかったりした瓦礫を眠らせず、滑らせて落とす
    const ed = Math.max(ax - this.hx, az - this.hz); if (ed < r * .8 && !D.held[i]) {
      D.still[i] = 0; if (D.loose[i] < 4) D.loose[i] = 4;
      if (ed > -r * .5) { const k = .016; if (ax - this.hx > -r * .5) { const s = -Math.sign(dx) * k; D.x[i] += s; D.ox[i] += s * .5; } if (az - this.hz > -r * .5) { const s = -Math.sign(dz) * k; D.z[i] += s; D.oz[i] += s * .5; } }
    }
    if (ax > this.hx || az > this.hz || y > r + .25) return;
    D.still[i] = 0; if (D.loose[i] < 4) D.loose[i] = 4; if (y >= r) return;
    // 斜めの壁に沿って中央へ寄せる。勢いは与えない
    const t = clamp(1 + (y - r) / 1.9, 0, 1), lx = (this.hx - .1) * (.34 + .66 * t) - r * .6, lz = (this.hz - .1) * (.62 + .38 * t) - r * .6;
    if (ax > lx) { const k = -Math.sign(dx) * Math.min(ax - lx, .08); D.x[i] += k; D.ox[i] = D.x[i]; } if (az > lz) { const k = -Math.sign(dz) * Math.min(az - lz, .08); D.z[i] += k; D.oz[i] = D.z[i]; }
    D.touch[i] = 1; if (y < -1.35) { if (y < -1.5) D.y[i] = -1.5; this.queue.push(i); }
  }
}

const MN = 256; let MW = MN;   // MW: 汚れの地図の横幅
export class Stage {
  constructor(scene, M, AS) {
    this.scene = scene; this.M = M; this.pit = new Pit(); this.mask = new Uint8Array(MN * MN * 2); this.maskTex = new THREE.DataTexture(this.mask, MN, MN, THREE.RGFormat); this.maskTex.magFilter = this.maskTex.minFilter = THREE.LinearFilter; this.maskTex.unpackAlignment = 1; this.dirty = true;
    this.u = 1; this.hAt = () => 0; this.groundMat = patchMaterial(this.maskTex); this.ground = new THREE.Mesh(new THREE.BufferGeometry(), this.groundMat); this.ground.receiveShadow = true; scene.add(this.ground); this.cutGround(true);
    this.pitModel(); this.weeds(); void AS;
  }
  // 敷地の横の広さに合わせる。回収口はいつも右端
  widen(xr) {
    if (this.xr === xr) return; const d = xr - (this.xr || 0); this.xr = xr; this.pit.x += d; this.pm.position.x += d; this.bin.position.x += d; MW = Math.round(MN * (48 + xr) / 48); this.mask = new Uint8Array(MW * MN * 2); this.maskTex.dispose(); const t = this.maskTex = new THREE.DataTexture(this.mask, MW, MN, THREE.RGFormat); t.magFilter = t.minFilter = THREE.LinearFilter; t.unpackAlignment = 1; this.groundMat.userData.uniforms.tMask.value = t; this.dirty = true;
  }
  // 地面。回収口の所だけ穴をあける
  cutGround(hole) {
    const { x, z, hx, hz } = this.pit, R = 21, RX = 21 + (this.xr || 0), P = [], N = [], I = [], q = (x0, z0, x1, z1) => { const k = P.length / 3; P.push(x0, 0, z0, x1, 0, z0, x1, 0, z1, x0, 0, z1); for (let i = 0; i < 4; i++) N.push(0, 1, 0); I.push(k, k + 2, k + 1, k, k + 3, k + 2); };
    if (hole) { q(-R, -R, RX, z - hz); q(-R, z + hz, RX, R); q(-R, z - hz, x - hx, z + hz); q(x + hx, z - hz, RX, z + hz); } else q(-R, -R, RX, R);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setIndex(I); this.ground.geometry.dispose(); this.ground.geometry = g; this.pit.open = hole; if (this.pm) { this.pm.visible = hole; this.bin.visible = hole && this.hasBin; this.truck.root.visible = false; }
  }
  stamp(x, z, r, amt, ch = 0) {   // amt>0 で汚れる / <0 で綺麗になる
    const k = MN / 48, cx = (x + 24) * k, cz = (z + 24) * k, R = r * k, m = this.mask;
    for (let b = Math.max(0, cz - R | 0); b <= Math.min(MN - 1, cz + R + 1 | 0); b++) for (let a = Math.max(0, cx - R | 0); a <= Math.min(MW - 1, cx + R + 1 | 0); a++) { const d = Math.hypot(a - cx, b - cz) / R; if (d > 1) continue; const i = (a + b * MW) * 2 + ch, f = amt < 0 ? Math.min(1, (1 - d) * 3) : (1 - d); m[i] = clamp(m[i] + amt * 255 * f, 0, 255); }
    this.dirty = true;
  }
  fillMask(clean) { const m = this.mask; for (let b = 0; b < MN; b++) for (let a = 0; a < MW; a++) { const i = (a + b * MW) * 2; m[i] = clean ? clamp(26 + Math.sin(a * .13) * Math.cos(b * .11) * 18 + rand(-8, 8), 0, 255) : clamp(130 + Math.sin(a * .13) * Math.cos(b * .11) * 42 + Math.sin(a * .05 + b * .07) * 30 + rand(-10, 10), 0, 255); m[i + 1] = 0; } this.dirty = true; }
  flush() { if (this.dirty) { this.maskTex.needsUpdate = true; this.dirty = false; } }

  // 雑草。はり付けた絵ではなく、細い葉の形
  weeds() {
    const P = [], N = [], T = [], r = RND(77); for (let i = 0; i < 11; i++) { const a = r() * 6.283, h = .25 + r() * .5, w = .016 + r() * .014, b = .08 + r() * .22, x0 = Math.cos(a) * r() * .1, z0 = Math.sin(a) * r() * .1, px = -Math.sin(a) * w, pz = Math.cos(a) * w, Q = [0, .5, 1].map(t => [x0 + Math.cos(a) * b * t * t, h * t * (1 - t * .15), z0 + Math.sin(a) * b * t * t, 1 - t * .9]); for (let k = 0; k < 2; k++) { const u = Q[k], v = Q[k + 1], A = [u[0] - px * u[3], u[1], u[2] - pz * u[3]], B = [u[0] + px * u[3], u[1], u[2] + pz * u[3]], C = [v[0] + px * v[3], v[1], v[2] + pz * v[3]], D = [v[0] - px * v[3], v[1], v[2] - pz * v[3]]; for (const p of [A, B, C, A, C, D]) { P.push(...p); N.push(Math.cos(a) * .3, .95, Math.sin(a) * .3); T.push(p[1] / .7); } } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('aH', new THREE.Float32BufferAttribute(T, 1));
    const m = photo({ side: THREE.DoubleSide }, { key: 'weed', vcommon: 'attribute float aH; varying float vH; varying float vS;', vert: 'vec3 transformed=position; vH=aH; vS=fract(instanceMatrix[3].x*3.7+instanceMatrix[3].z*1.9);', fcommon: 'varying float vH; varying float vS;', frag: 'pCol=mix(vec3(.05,.052,.02),mix(vec3(.17,.2,.06),vec3(.34,.29,.13),vS*vS),vH)*(.8+.5*vn(vWp.xz*3.)); pRough=.85;' });
    this.weed = new THREE.InstancedMesh(g, m, 1000); this.weed.receiveShadow = true; this.weed.frustumCulled = false; this.weed.count = 0; this.scene.add(this.weed); this.wp = [];
  }
  growWeeds(C, seed, clean) {
    const r = RND(seed * 31 + 7), o = new THREE.Object3D(); this.wp = []; const xr = this.xr || 0, n = (clean ? 60 : 330) * (xr ? 3 : 1); for (let i = 0; i < n; i++) { let x = -19 + r() * (38 + xr), z = -19 + r() * 38; const near = C && C.near(x, .3, z, 1.2, []).length; if (clean || (!near && r() < .55)) { x = (r() < .5 ? -1 : 1) * (17 + r() * 3.7); if (r() < .5) [x, z] = [z, x]; if (xr) { x = -19 + r() * (38 + xr); z = 14 + r() * 6; } } if (C && C.near(x, .3, z, .3, []).length) z += 1.4; if (this.pit.dist(x, z) < 1 || (x > this.pit.x && Math.abs(z - this.pit.z) < 5)) x = -19; const k = (.6 + r() * 1.1) / this.u * Math.pow(this.u, .4); o.position.set(x, 0, z); o.rotation.y = r() * 6.28; o.scale.set(k, k * (.7 + r() * .7), k); o.updateMatrix(); this.weed.setMatrixAt(i, o.matrix); this.wp.push([x, z]); }
    this.weed.count = n; this.weed.instanceMatrix.needsUpdate = true;
  }
  mow(x, z, R) { let any = false; for (let i = 0; i < this.wp.length; i++) { const p = this.wp[i]; if (p && Math.abs(p[0] - x) < R && Math.abs(p[1] - z) < R) { this.wp[i] = null; this.weed.setMatrixAt(i, ZERO); any = true; } } if (any) this.weed.instanceMatrix.needsUpdate = true; }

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
    mergeStatic(g, [...this.rolls, this.cleats, this.clods, this.light, sg]); this.truck = new Truck(M, this.scene);
    { const b = this.bin = new THREE.Group(), K = 1 / .62, W = 3.5 * K, D2 = 1.9 * K, h = 1.25 * K; this.scene.add(b); const q = (w, hh, d, m, x, y, z, rx = 0) => { const o = new THREE.Mesh(chamfer(w, hh, d, .02), m); o.position.set(x, y, z); o.rotation.x = rx; o.castShadow = o.receiveShadow = true; b.add(o); }; q(D2, .12, W, M.rust, 0, .2, 0); for (const s of [-1, 1]) { q(.08, h, W, M.rust, s * D2 / 2, .2 + h / 2, 0); q(.2, .16, W + .1, M.rust, s * (D2 / 2 + .02), .2 + h, 0); for (let k = 0; k < 7; k++) q(.16, h, .12, M.rust, s * (D2 / 2 + .06), .2 + h / 2, -W / 2 + .3 + k * (W - .6) / 6); q(D2, h, .08, M.rust, 0, .2 + h / 2, s * W / 2); q(D2 + .2, .16, .2, M.rust, 0, .2 + h, s * W / 2); } for (const s of [-1, 1]) q(.25, .3, W, M.dark, s * D2 * .35, .1, 0); mergeStatic(b); this.binFill = new THREE.Mesh(pileGeometry(D2 - .1, W - .1, .9), pileMaterial()); this.binFill.castShadow = this.binFill.receiveShadow = true; b.add(this.binFill); b.position.set(pit.x + X + 6.7, 0, pit.z); b.visible = false; } this.tr = { s: 0, t: 0, load: 0 }; this.mv = 0; this.setPit(false);
  }
  setPit(rolls, bin) { this.hasBin = !!bin; this.bin.visible = !!bin && this.pit.open; this.hasRolls = rolls; for (const r of this.rolls) r.visible = rolls; this.cleats.visible = !rolls; }
  // 搬出トラックが来て、いっぱいになったら走り去る（見た目だけ。待たせない）
  update(dt, time) {
    const p = this.pit, act = p.active, o = _o, k = 1 / this.u; p.active = Math.max(0, act - dt * .8); if (!p.open) return;
    for (let i = 0; i < 2; i++) this.rolls[i].rotation.z += (i ? 1 : -1) * dt * (1.2 + act * 7); this.mv += dt * (.25 + act * 1.6);
    if (!this.hasRolls) { for (let i = 0; i < 12; i++) { const t = (i / 12 + this.mv * .3) % 1; o.position.set(0, -1.7, -2.5 + t * 5); o.rotation.set(0, 0, 0); o.scale.setScalar(1); o.updateMatrix(); this.cleats.setMatrixAt(i, o.matrix); } this.cleats.instanceMatrix.needsUpdate = true; }
    this.flow = Math.max(0, (this.flow || 0) + (act > .1 ? dt * 1.2 : -dt * .35)); this.flow = Math.min(1, this.flow); const R = this.ramp; for (let i = 0; i < 16; i++) { const t = (i / 16 + this.mv * .16) % 1, s = this.flow > ((i * 7) % 16) / 16 ? 1 : 0; o.position.set(R.x0 + (R.x1 - R.x0) * t - Math.sin(R.a) * .3, R.y0 + (R.y1 - R.y0) * t + Math.cos(R.a) * .32, ((i * 13) % 7 - 3) * .1); o.rotation.set(i, i * 2, R.a); o.scale.setScalar(s * (.7 + (i * 5 % 4) * .14)); o.updateMatrix(); this.clods.setMatrixAt(i, o.matrix); } this.clods.instanceMatrix.needsUpdate = true;
    this.light.visible = act > .05 ? time * 5 % 1 < .55 : true;
    const T = this.tr, tr = this.truck; if (this.hasBin) { tr.root.visible = false; this.truckMoving = false; this.binT = Math.min(1, (this.binT || 0) + dt * .02 * this.flow); this.binFill.position.y = .5 + this.binT * 1.2; this.binFill.scale.y = .4 + this.binT * .7; return; }
    const kk = clamp(k, .7, 1.25), X = p.x + R.x1 + .3, Z0 = p.z - 2.6 * kk; tr.root.visible = true; if (this.flow > .05 && T.s === 1) T.load = Math.min(1, T.load + dt * .11 * this.flow); let z = Z0, mv = 0;   // 後ろ向きに寄せて積み、前へ走り去る（奥の街を横切らない）
    if (T.s === 0) { T.t += dt / 4.2; const e = 1 - (1 - Math.min(1, T.t)) ** 2; z = Z0 + 60 * (1 - e); mv = -dt * 14 * (1 - e); if (T.t >= 1) { T.s = 1; T.t = 0; } } else if (T.s === 1) { if (T.load >= 1) { T.s = 2; T.t = 0; } } else { T.t += dt / 5; const e = T.t * T.t; z = Z0 + 70 * e; mv = dt * 30 * T.t; if (T.t >= 1) { T.s = 0; T.t = 0; T.load = 0; } }
    tr.setFill(T.load); tr.place(X, this.hAt(X, z), z, -Math.PI / 2, kk, mv); this.truckMoving = T.s !== 1;
  }
}
const _o = new THREE.Object3D(), ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
export { MN, pileGeometry };
