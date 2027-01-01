// 鉄球クレーン。指の動きで腕先を振ると、鉄球が遅れてついてきて、勢いのまま壁に突っ込む。
import * as THREE from 'three';
import { mergeStatic } from './looks.js';
import { kit, chamfer } from './kit.js';
import { CART, makePose, finishPose, copyPose } from './physics.js';
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, wrap = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
const NONE = { ...CART, hw: 0, rad: 0, reach2: -9, cap: 1 }, BL = 13.5, FX = .9, FY = 1.75, BR = .82;   // 腕の長さ、付け根、鉄球の半径

export class Crane {
  constructor(mats, o = {}) { this.kind = 'crn'; this.id = 1; this.o = { speed: 3.6, ...o }; this.B = NONE; this.root = new THREE.Group(); this.buildModel(o.paint ? { ...mats, paint: o.paint } : mats); this.pose = makePose(); this.prev = makePose(); this.ball = { x: 0, y: 5, z: 0, vx: 0, vy: 0, vz: 0, hot: 0 }; this.setScale(1); this.reset(0, 0); }
  setScale(K) { this.K = K; this.hx = 2.4 * K; this.hz = 1.6 * K; this.body = [[0, 2.2 * K]]; this.clear = 2.4 * K; this.reach = (BL * .92 + FX) * K; this.top = this.o.speed * Math.pow(K, .5); this.root.scale.setScalar(K); this.ballM.scale.setScalar(K); this.rope.scale.set(K, 1, K); this.view = 12 + 20 * K; this.br = BR * K; }
  reset(x, z) {
    this.x = x; this.z = z; this.track = Math.PI / 2; this.yaw = Math.PI / 2; this.r = 8; this.len = 7; this.vyaw = this.vr = this.vl = 0; this.vel = this.vx = this.vz = this.turn = 0; this.mode = 'open'; this.modeT = 0; this.held = false; this.settle = 0; this.drag = 0; this.loadN = 0; this.blocked = 0; this.speed = 0; this.moving = false; this.bob = 0; this.tilt = [0, 0]; this.trackPos = [0, 0]; this.on = true;
    const t = this.tipAt(); Object.assign(this.ball, { x: t[0], y: t[1] - this.len * this.K, z: t[2], vx: 0, vy: 0, vz: 0 }); this.syncPose(); copyPose(this.prev, this.pose); this.updateModel(0);
  }
  scoop() { } dump() { }
  get ang() { return Math.acos(clamp((this.r - FX) / BL, .05, .98)); }
  tipAt() { const a = this.ang, r = (FX + Math.cos(a) * BL) * this.K; return [this.x + Math.cos(this.yaw) * r, (FY + Math.sin(a) * BL) * this.K, this.z - Math.sin(this.yaw) * r]; }
  syncPose() { const P = this.pose; P.yaw = this.yaw; P.c = 0; P.x = this.ball.x; P.y = 60; P.z = this.ball.z; finishPose(P); }
  tip() { const b = this.ball; return [b.x, b.y, b.z]; }
  update(dt, input, env) {
    copyPose(this.prev, this.pose); const K = this.K, m = Math.hypot(input.move.x, input.move.z), top = this.top, k = 16 * dt; this.vx += clamp(input.move.x * top - this.vx, -k, k); this.vz += clamp(input.move.z * top - this.vz, -k, k);
    let tn = 0; if (m > .12) { let da = wrap(Math.atan2(-input.move.z, input.move.x) - this.track); if (da > Math.PI / 2) da -= Math.PI; else if (da < -Math.PI / 2) da += Math.PI; tn = clamp(da * 12, -4, 4); } this.turn = tn; this.track = wrap(this.track + tn * dt);
    const px = this.x, pz = this.z; this.x += this.vx * dt; this.z += this.vz * dt; env.blockChassis(this); const gx = (this.x - px) / dt, gz = (this.z - pz) / dt; this.vel = Math.hypot(gx, gz); if (this.vel < Math.hypot(this.vx, this.vz) * .5) { this.vx = gx; this.vz = gz; } this.moving = this.vel > .05 || Math.abs(tn) > .02; const go = gx * Math.cos(this.track) - gz * Math.sin(this.track); this.trackPos[0] += (go / K - tn * 1.15) * dt; this.trackPos[1] += (go / K + tn * 1.15) * dt;
    // 指が動いている間だけ、腕先を輪の上へ動かす
    const t = input.target; let ey = 0, er = 0, el = 0; if (t) { const ex = (t.x - this.x) / K, ez = (t.z - this.z) / K, d = Math.hypot(ex, ez); if (d > .5) ey = wrap(Math.atan2(-ez, ex) - this.yaw); er = clamp(d, 3.4, BL * .92 + FX) - this.r; const top2 = FY + Math.sin(this.ang) * BL; el = clamp(top2 - Math.max(t.y / K, .9), 2.2, top2 - .9) - this.len; }
    const s = (v, e, mx, ac) => v + clamp(clamp(e * 9, -mx, mx) - v, -ac * dt, ac * dt); this.vyaw = s(this.vyaw, ey, 2.3, t ? 9 : 7); this.vr = s(this.vr, er, 9, 40); this.vl = s(this.vl, el, 9, 40); this.yaw += this.vyaw * dt; this.r = clamp(this.r + this.vr * dt, 3.4, BL * .92 + FX); this.len = clamp(this.len + this.vl * dt, 2, 13);
    // 鉄球: ロープの長さを保つ振り子。ぶつかると、勢いの分だけ壊して遅くなる
    const b = this.ball, T = this.tipAt(), L = this.len * K, SUB = 3, h = dt / SUB; const v0 = Math.hypot(b.vx, b.vy, b.vz);
    for (let q = 0; q < SUB; q++) {
      b.vy -= 13 * h; const ox = b.x, oy = b.y, oz = b.z; b.x += b.vx * h; b.y += b.vy * h; b.z += b.vz * h;
      const hit = env.ballHit(this, b); if (hit) { b.x += hit[0]; b.y += hit[1]; b.z += hit[2]; }
      if (b.y < this.br) b.y = this.br; let dx = b.x - T[0], dy = b.y - T[1], dz = b.z - T[2], l = Math.hypot(dx, dy, dz) || 1; if (l > L) { const f = L / l; b.x = T[0] + dx * f; b.y = T[1] + dy * f; b.z = T[2] + dz * f; }
      b.vx = (b.x - ox) / h * .9992; b.vy = (b.y - oy) / h * .9992; b.vz = (b.z - oz) / h * .9992; const v = Math.hypot(b.vx, b.vy, b.vz), mx = 26 * Math.sqrt(K); if (v > mx) { const f = mx / v; b.vx *= f; b.vy *= f; b.vz *= f; }
    }
    if (!t) { const f = Math.exp(-dt * .55); b.vx *= f; b.vz *= f; }
    this.blocked *= .85; this.syncPose(); this.speed = v0 / Math.sqrt(K) * .4;
  }
  buildModel(M) {
    const { add, V, CY, EX, tube, tag, cyl } = kit(M, this.root), { paint, dark, steel, glass, red, decal, hazard, track, rust, lamp, seat, vest, helm } = M; void cyl;
    const U = this.under = new THREE.Group(); this.root.add(U); this.shoes = new THREE.InstancedMesh(chamfer(.2, .05, .6, .008), track, 104); this.shoes.castShadow = this.shoes.receiveShadow = true; this.shoes.frustumCulled = false; U.add(this.shoes); V(2.2, .5, 1.7, dark, 0, .7, 0, U, .06); CY(.95, 1.0, .25, dark, 0, 1.02, 0, U, 'y', 28);
    for (const s of [-1, 1]) { const z = s * 1.28; EX([[-1.85, .28], [1.85, .28], [2.1, .46], [1.7, .76], [-1.7, .76], [-2.1, .46]], .36, dark, U, .03, z); V(2.8, .12, .42, paint, 0, .62, z, U); CY(.35, .35, .3, steel, -1.95, .47, z, U, 'z', 22); CY(.35, .35, .26, steel, 1.95, .47, z, U, 'z', 22); for (let i = 0; i < 8; i++) CY(.12, .12, .4, steel, -1.4 + i * .4, .22, z, U, 'z', 14); }
    const H = this.house = new THREE.Group(); this.root.add(H); V(4.3, .22, 2.6, dark, -.7, 1.24, 0, H, .04); EX([[-2.7, 1.34], [-.3, 1.34], [-.3, 2.5], [-.6, 2.66], [-2.55, 2.66], [-2.7, 2.5]], 2.5, paint, H, .07); for (const s of [-1, 1]) for (let k = 0; k < 3; k++) { V(.62, .86, .03, paint, -.85 - k * .7, 1.95, s * 1.26, H, .012); for (let i = 0; i < 8; i++) { const o = V(.44, .026, .03, dark, -.85 - k * .7, 1.8 + i * .05, s * 1.28, H, .004); o.rotation.x = s * .5; } }
    V(.95, 1.3, 2.7, paint, -3.0, 1.95, 0, H, .08); V(.03, .14, 2.2, hazard, -3.49, 1.4, 0, H, .004).castShadow = false; tag(1.3, .38, decal, -3.49, 2.1, 0, -Math.PI / 2, H); CY(.09, .09, .55, dark, -1.6, 2.9, .7, H, 'y', 14);
    { const C = new THREE.Group(); C.position.set(.55, 1.34, -.86); H.add(C); EX([[-.75, 0], [.75, 0], [.78, .5], [-.75, .5]], .96, paint, C, .035); EX([[-.7, .5], [.72, .5], [.62, 1.55], [-.7, 1.55]], .84, glass, C, .01).castShadow = false; EX([[-.8, 1.55], [.66, 1.55], [.7, 1.64], [-.72, 1.7], [-.8, 1.62]], 1.0, paint, C, .03); for (const s of [-1, 1]) { V(.07, 1.1, .07, paint, .69, 1.02, s * .43, C, .01); V(.1, 1.1, .07, paint, -.72, 1.02, s * .43, C, .01); } V(.42, .1, .46, seat, -.24, .6, 0, C, .04); V(.24, .4, .36, vest, -.3, .9, 0, C, .08); add(new THREE.SphereGeometry(.13, 16, 10, 0, 6.3, 0, 1.7), helm, -.28, 1.24, 0, C); CY(.09, .09, .14, M.skin, -.28, 1.16, 0, C, 'y', 12); V(.1, .12, .2, dark, .7, 1.7, 0, C, .02); V(.015, .09, .16, lamp, .756, 1.7, 0, C, .004); }
    // 巻き上げ機と、後ろの支柱
    CY(.32, .32, .9, dark, -.1, 1.75, .35, H, 'z', 20); CY(.26, .26, .8, steel, -.1, 1.75, .35, H, 'z', 20); for (const s of [-1, 1]) { const o = V(.1, 2.6, .1, dark, -1.15, 3.7, s * .5, H, .02); o.rotation.z = .5; const p = V(.1, 2.3, .1, dark, -2.0, 3.6, s * .5, H, .02); p.rotation.z = -.12; } CY(.12, .12, 1.2, steel, -1.82, 4.75, 0, H, 'z', 14); this.apex = [-1.82, 4.75];
    // 鉄骨の腕（トラス）
    const B = this.boom = new THREE.Group(); H.add(B); B.position.set(FX, FY, 0); const w = x => .34 * Math.min(1, x / 2 + .35, (BL - x) / 2 + .35); for (const s of [-1, 1]) for (const t of [-1, 1]) tube([[0, t * .1, s * .3], [2, t * .34, s * .34], [BL - 2.2, t * .34, s * .34], [BL, t * .1, s * .14]], .05, paint, B, 6, .01);
    const n = 15; for (let i = 0; i < n; i++) { const x0 = .3 + i * (BL - .6) / n, x1 = .3 + (i + 1) * (BL - .6) / n, h0 = w(x0), h1 = w(x1); for (const s of [-1, 1]) { tube([[x0, (i & 1 ? 1 : -1) * h0, s * h0], [x1, (i & 1 ? -1 : 1) * h1, s * h1]], .024, paint, B, 1); tube([[x0, s * h0, (i & 1 ? 1 : -1) * h0], [x1, s * h1, (i & 1 ? -1 : 1) * h1]], .024, paint, B, 1); } }
    for (const s of [-1, 1]) EX([[-.2, -.2], [.3, -.22], [.5, 0], [.3, .22], [-.2, .2]], .06, dark, B, .01, s * .34); CY(.24, .24, .12, dark, BL, -.08, 0, B, 'z', 20); CY(.1, .1, .4, steel, BL, -.08, 0, B, 'z', 14); { const o = CY(.06, .06, .12, red, BL - .1, .28, 0, B, 'y', 12); this.beacon = o; }
    this.stay = new THREE.Mesh(new THREE.CylinderGeometry(.018, .018, 1, 5), dark); this.stay.castShadow = true; H.add(this.stay);
    // 鉄球とロープ（腕とは別に動く）
    const Q = this.ballM = new THREE.Group(); { const g = new THREE.SphereGeometry(BR, 36, 26); const o = add(g, M.steel, 0, 0, 0, Q); void o; CY(.2, .26, .24, dark, 0, BR + .02, 0, Q, 'y', 18); const r = new THREE.TorusGeometry(.13, .035, 8, 18); add(r, steel, 0, BR + .22, 0, Q); } mergeStatic(Q); this.rope = new THREE.Mesh(new THREE.CylinderGeometry(.03, .03, 1, 6), dark); this.rope.castShadow = true; this.extra = [Q, this.rope];
    this.root.updateMatrixWorld(true); this.root.attach(this.beacon); mergeStatic(U, [this.shoes]); mergeStatic(B); mergeStatic(H, [B, this.stay]); B.attach(this.beacon); void rust;
  }
  updateModel(time) {
    const R = this.root, K = this.K, a = this.ang; R.position.set(this.x, this.bob + (this.gy || 0), this.z); R.rotation.x = this.tilt[0] + (this.sl ? this.sl[0] : 0); R.rotation.z = this.tilt[1] + (this.sl ? this.sl[1] : 0); this.under.rotation.y = this.track; this.house.rotation.y = this.yaw; this.boom.rotation.z = a;
    const line = (o, x1, y1, x2, y2) => { const l = Math.hypot(x2 - x1, y2 - y1); o.position.set((x1 + x2) / 2, (y1 + y2) / 2, 0); o.scale.y = l; o.rotation.z = Math.atan2(y2 - y1, x2 - x1) - Math.PI / 2; }; line(this.stay, this.apex[0], this.apex[1], FX + Math.cos(a) * BL, FY + Math.sin(a) * BL);
    const b = this.ball, T = this.tipAt(), d = _v.set(T[0] - b.x, T[1] - b.y - this.br, T[2] - b.z), l = d.length(); const gy = this.gy || 0; this.ballM.position.set(b.x, b.y + gy, b.z); this.rope.position.set((T[0] + b.x) / 2, (T[1] + b.y + this.br) / 2 + gy, (T[2] + b.z) / 2); this.rope.scale.set(K, l, K); this.rope.quaternion.setFromUnitVectors(_u, d.normalize()); this.ballM.quaternion.copy(this.rope.quaternion);
    const n = 52, A = 1.95, R0 = .44, len = 4 * A + 2 * Math.PI * R0, o = _o; for (let s = 0; s < 2; s++) for (let i = 0; i < n; i++) { let t = ((i / n * len + this.trackPos[s]) % len + len) % len, x, y, r; if (t < 2 * A) { x = -A + t; y = .91; r = 0; } else if (t < 2 * A + Math.PI * R0) { const f = (t - 2 * A) / R0; x = A + Math.sin(f) * R0; y = .47 + Math.cos(f) * R0; r = -f; } else if (t < 4 * A + Math.PI * R0) { x = A - (t - 2 * A - Math.PI * R0); y = .03; r = Math.PI; } else { const f = (t - 4 * A - Math.PI * R0) / R0; x = -A - Math.sin(f) * R0; y = .47 - Math.cos(f) * R0; r = Math.PI - f; } o.position.set(x, y, s ? 1.28 : -1.28); o.rotation.set(0, 0, r); o.updateMatrix(); this.shoes.setMatrixAt(s * n + i, o.matrix); } this.shoes.instanceMatrix.needsUpdate = true;
    this.beacon.visible = (time * 1.6 % 1) < .5;
  }
}
const _o = new THREE.Object3D(), _v = new THREE.Vector3(), _u = new THREE.Vector3(0, 1, 0);
