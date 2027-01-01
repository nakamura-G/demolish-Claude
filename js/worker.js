// 作業員。大槌を振るう・電動ハンマーでなぞる・手で抱えて運ぶ・一輪車を押す。寸法は実寸(m)で作り、敷地の縮尺に合わせて K 倍する。
import * as THREE from 'three';
import { mergeStatic } from './looks.js';
import { Human, toRig } from './human.js';
import { kit, chamfer } from './kit.js';
import { CART, makePose, finishPose, copyPose } from './physics.js';
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, wrap = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; }, mix = (a, b, t) => a + (b - a) * t, ease = t => t * t * (3 - 2 * t);
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const NONE = { ...CART, hw: 0, rad: 0, reach2: -9, cap: 1 };
// 槌の一振り: 振りかぶり → 当たり → 戻し。向きごとの槌頭の位置（前, 高さ, 横）
const SW = {
  down: { back: [-.35, 2.15, .12], hit: [1.12, 1.05, 0], end: [.95, .55, -.05] },
  right: { back: [.1, 1.45, -1.05], hit: [1.15, 1.15, .15], end: [.35, 1.2, 1.1] },
  left: { back: [.1, 1.45, 1.05], hit: [1.15, 1.15, -.15], end: [.35, 1.2, -1.1] },
  up: { back: [.1, .45, .55], hit: [1.05, 1.95, 0], end: [.45, 2.35, -.35] },
};
const REST = [.38, .98, .3], HAND = { R: 1.15, rate: 3 }, BARROW = { R: 1.5, rate: 8 }, CARRY1 = 1, CARRY5 = 5, AX = 1.42;   // 手は1個、一輪車は5個（作者の指定。敷地が大きくなっても変えない）。AX = 車輪の位置

export class Worker {
  constructor(mats) {
    this.kind = 'man'; this.id = 1; this.o = {}; this.root = new THREE.Group(); this.tool = 'hammer'; this.push = false; this.buildModel(mats);
    this.pose = makePose(); this.prev = makePose(); this.setScale(1); this.reset(0, 0);
  }
  setScale(K) { this.K = K; this.cap = this.snow ? CARRY5 : CARRY1; this.handB = { ...NONE, cap: this.cap }; this.B = NONE; this.hx = .3 * K; this.hz = .3 * K; this.body = [[0, .34 * K]]; this.top = 3.3 * K; this.reach = 2.2 * K; this.root.scale.setScalar(K); this.view = Math.max(12, 10 * K); }
  reset(x, z) {
    this.x = x; this.z = z; this.yaw = this.track = Math.PI / 2; this.vel = this.vx = this.vz = this.turn = 0; this.mode = 'open'; this.modeT = 0; this.held = false; this.settle = 0; this.loadN = 0; this.drag = 0; this.blocked = 0; this.speed = 0; this.moving = false; this.bob = 0; this.tilt = [0, 0]; this.on = true;
    this.sw = null; this.next = null; this.ph = 0; this.head = REST.slice(); this.jab = 0; this.cur = [1.2, 0]; this.y = .02; this.gy = this.vy = 0; this.lean = 0; this.recoil = 0; this.setPush(false); this.syncPose(); copyPose(this.prev, this.pose); this.updateModel(0);
  }
  setPush(v) { this.push = v; this.hands = v && !this.pull; this.barrow = this.hands && !!this.snow; this.cap = this.handB.cap = this.snow ? CARRY5 : CARRY1; this.B = this.hands ? this.handB : NONE; this.body = this.barrow ? [[0, .34 * this.K], [1.15 * this.K, .32 * this.K]] : [[0, .34 * this.K]]; this.sw = this.next = null; this.dumpM.visible = this.barrow; this.hammer.visible = !v && this.tool === 'hammer'; this.drill.visible = !v && this.tool === 'drill'; this.syncPose(); copyPose(this.prev, this.pose); }
  setTool(t) { this.tool = t; this.setPush(this.push); }
  // 手で運ぶ: 近い瓦礫から両腕に抱える（積む処理は play.js の carrying。リヤカーと同じ）
  get bed() { return this.barrow ? BARROW : HAND; }
  slot(k) { if (this.barrow) { const g = this.f || 1, q = [[-.2, 0, -.19], [.2, 0, .17], [-.18, .02, .2], [.2, .02, -.2], [0, .3, 0]][k % 5]; return q.map(v => v * g); } const g = this.f || 1, a = k % 3, b = k / 3 | 0, r = i => (Math.sin(k * 12.9 + i * 78.2) * 43758.5 % 1) * .05; return [.12 * this.K + ((a === 1 ? .1 : 0) + r(1)) * g, (b * .36 + r(2)) * g, ((a === 1 ? 0 : a ? 1 : -1) * (.36 - b * .06) + r(3)) * g]; }
  scoop() { } dump() { if (this.hands && this.held && this.mode === 'open') { this.mode = 'dump'; this.modeT = 0; } }
  syncPose() { const P = this.pose, r = (this.barrow ? 1.06 : this.hands ? .34 : this.push ? .62 : .9) * this.K; P.yaw = this.yaw; P.c = 0; P.x = this.x + Math.cos(this.yaw) * r; P.z = this.z - Math.sin(this.yaw) * r; P.y = this.barrow ? .62 * this.K + (this.gy || 0) : this.hands ? 1.0 * this.K + (this.gy || 0) : this.push ? this.y * this.K + (this.gy || 0) : 60; finishPose(P); }
  // 指を払った向きに一振り。振っている途中なら、次の一振りとして1つだけ覚える
  swing(dir) { if (this.push || this.tool !== 'hammer') return; if (this.sw) { if (this.sw.t > .16) this.next = dir; return; } this.sw = { t: 0, dir, hit: false, from: this.head.slice() }; }
  // 電動ハンマー: 指の動きで、壁の上の当て先をずらす（m）
  // 電動: 向く方角(face)と、砕く所 [高さ, 横]。手先はなめらかに寄せる
  drillAt(h, w) { this.cur[0] += (clamp(h, .25, 2.35) - this.cur[0]) * .35; this.cur[1] += (clamp(w, -1.3, 1.3) - this.cur[1]) * .35; this.jab = .12; }

  update(dt, input, env) {
    copyPose(this.prev, this.pose); const K = this.K, m = Math.hypot(input.move.x, input.move.z), sw = this.sw;
    const top = this.top * (sw ? .35 : this.hands ? (this.barrow ? .95 : 1.32) - .12 * (this.held ? this.num / this.cap : 0) : this.push ? .92 / (1 + this.drag * .35) : 1), k = 34 * K * dt; this.vx += clamp(input.move.x * top - this.vx, -k, k); this.vz += clamp(input.move.z * top - this.vz, -k, k);
    this.turn = 0; if (this.face !== null && this.face !== undefined) { const da = wrap(this.face - this.yaw); this.turn = clamp(da * 6, -8, 8); this.yaw = wrap(this.yaw + clamp(da, -16 * dt, 16 * dt)); } else if (m > .12 && !sw) { const da = wrap(Math.atan2(-input.move.z, input.move.x) - this.yaw); this.turn = clamp(da * 13, -1, 1) * (this.push ? 6 : 11) * Math.min(1, Math.abs(da) * 3 + .2); this.yaw = wrap(this.yaw + clamp(this.turn * dt, -Math.abs(da), Math.abs(da))); this.cur[1] *= .9; }
    this.track = this.yaw; const px = this.x, pz = this.z; this.x += this.vx * dt; this.z += this.vz * dt; this.syncPose(); env.blockChassis(this);
    const gx = (this.x - px) / dt, gz = (this.z - pz) / dt; this.vel = Math.hypot(gx, gz); if (this.vel < Math.hypot(this.vx, this.vz) * .5) { this.vx = gx; this.vz = gz; } this.moving = this.vel > .05; this.ph += this.vel / K * dt * 3.6; this.syncPose();
    this.speed = Math.hypot(this.pose.x - this.prev.x, this.pose.z - this.prev.z) / dt / Math.sqrt(K);
    this.recoil *= Math.exp(-dt * 14);
    if (this.hands) { this.modeT += dt; if (this.mode === 'dump' && this.modeT > 1.05) { this.mode = 'open'; this.modeT = 0; this.wait = [this.x, this.z]; } if (this.wait && Math.hypot(this.x - this.wait[0], this.z - this.wait[1]) > 2.6 * K) this.wait = null; }   // 下ろした物をすぐ拾い直さない
    if (sw) {
      // 振りかぶる間に、目の前の壁へ踏み込んで正面に向く（空振りしない）
      if (!sw.t) { const q = env.seek(this); if (q) { sw.yaw = q.yaw; sw.go = q.d; } }
      if (sw.yaw !== undefined && sw.t < .2) { const da = wrap(sw.yaw - this.yaw); this.yaw = this.track = wrap(this.yaw + clamp(da, -16 * dt, 16 * dt)); if (sw.go > .02) { const v = Math.min(sw.go / dt, 9 * K); this.vx = Math.cos(sw.yaw) * v; this.vz = -Math.sin(sw.yaw) * v; sw.go -= v * dt; } else this.vx = this.vz = 0; }
      sw.t += dt; const S = SW[sw.dir], T0 = .15, T1 = .235, T2 = .40;
      if (sw.t < T0) { const t = ease(sw.t / T0); for (let i = 0; i < 3; i++) this.head[i] = mix(sw.from[i], S.back[i], t); }
      else if (sw.t < T1) { const t = ((sw.t - T0) / (T1 - T0)) ** 1.7; for (let i = 0; i < 3; i++) this.head[i] = mix(S.back[i], S.hit[i], t); if (sw.dir === 'down' || sw.dir === 'up') this.head[0] += Math.sin(t * Math.PI) * .25; else this.head[0] += Math.sin(t * Math.PI) * .2; }
      else { if (!sw.hit) { sw.hit = true; sw.n = env.strike(this, sw.dir); this.recoil = sw.n ? 1 : 0; } const t = ease(Math.min(1, (sw.t - T1) / (T2 - T1))), e = sw.n ? [mix(S.hit[0], .55, t), mix(S.hit[1], 1.0, t), mix(S.hit[2], .25, t)] : S.end; for (let i = 0; i < 3; i++) this.head[i] = mix(S.hit[i], e[i], t); }
      this.lean = sw.t < T0 ? -.16 * sw.t / T0 : sw.t < T1 ? mix(-.16, .34, (sw.t - T0) / (T1 - T0)) : mix(.34, .06, Math.min(1, (sw.t - T1) / (T2 - T1)));
      if (sw.t >= T2) { this.sw = null; if (this.next) { const d = this.next; this.next = null; this.swing(d); } }
    } else { for (let i = 0; i < 3; i++) this.head[i] += (REST[i] - this.head[i]) * Math.min(1, dt * 9); this.tip = (this.tip || 0) + ((this.barrow && this.mode === 'dump' && this.modeT < .7 ? .6 : 0) - (this.tip || 0)) * Math.min(1, dt * 9); this.lean += ((this.barrow ? .12 + (this.vel > .3 ? .1 : 0) : this.hands ? (this.mode === 'dump' && this.modeT < .4 ? .5 : this.fly && this.fly.length ? .42 : (this.held ? -.02 : .06) + this.vel / K * .03) : this.push ? .3 : this.vel / K * .03) - this.lean) * Math.min(1, dt * 9); }
    if (this.jab > 0) { this.jab -= dt; this.jt = (this.jt || 0) - dt; if (this.jt <= 0) { this.jt = .07; env.drill(this); this.recoil = 1; } }
    this.blocked *= .85;
  }

  buildModel(M) {
    const { add, V, CY, EX, tube } = kit(M, this.root), R = this.root; const H = this.human = new Human(M.human); R.add(H.root); this.hammer = H.tool; this.two = 0;
    // 電動ハンマー: のみ、本体、横の持ち手、電源コード
    const D = this.drill = new THREE.Group(); R.add(D); CY(.02, .02, .3, M.steel, .62, 0, 0, D, 'x', 10); { const o = new THREE.CylinderGeometry(.004, .022, .1, 4); o.rotateZ(-Math.PI / 2); add(o, M.steel, .82, 0, 0, D); } CY(.045, .055, .16, M.dark, .42, 0, 0, D, 'x', 16); CY(.075, .075, .3, M.paint, .2, 0, 0, D, 'x', 18); V(.16, .2, .11, M.paint, .06, -.06, 0, D, .03); EX([[-.02, .06], [-.2, .08], [-.22, -.16], [-.14, -.18], [-.13, .0], [-.02, -.02]], .05, M.dark, D, .01); CY(.02, .02, .19, M.dark, .36, 0, -.11, D, 'z', 10); for (let i = 0; i < 5; i++) V(.012, .02, .15, M.dark, .12 + i * .035, .07, 0, D, .003); tube([[-.18, -.18, 0], [-.3, -.5, .1], [-.55, -.75, .25], [-.95, -.8, .3]], .012, M.rubber, D, 16); mergeStatic(D);
    // 一輪車: 深い鉄の荷台、前に車輪が1つ、後ろに脚と2本の握り。原点は車輪の軸
    const N = this.dumpM = new THREE.Group(); R.add(N); N.visible = false; const F = new THREE.Group(); N.add(F); const body = M.green || M.paint, sheet = (a, b2, c2, d) => { const g2 = new THREE.BufferGeometry(), n = new THREE.Vector3().subVectors(b2, a).cross(new THREE.Vector3().subVectors(d, a)).normalize().multiplyScalar(.012), P = [a, b2, c2, d], Q = P.map(p => p.clone().add(n)), f = (p, q, u, v) => [p, q, u, p, u, v]; const L2 = [...f(...Q), ...f(P[3], P[2], P[1], P[0]), ...f(P[0], P[1], Q[1], Q[0]), ...f(P[1], P[2], Q[2], Q[1]), ...f(P[2], P[3], Q[3], Q[2]), ...f(P[3], P[0], Q[0], Q[3])]; g2.setAttribute('position', new THREE.Float32BufferAttribute(L2.flatMap(p => p.toArray()), 3)); g2.setAttribute('uv', new THREE.Float32BufferAttribute(L2.flatMap(p => [p.x + p.y, p.z + p.y]), 2)); g2.computeVertexNormals(); add(g2, body, 0, 0, 0, F); };
    { const y0 = .2, y1 = .5, B4 = [V3(-.62, y0, -.2), V3(-.62, y0, .2), V3(-.14, y0, .17), V3(-.14, y0, -.17)], T4 = [V3(-.84, y1, -.34), V3(-.84, y1, .34), V3(.16, y1 + .04, .31), V3(.16, y1 + .04, -.31)]; sheet(B4[0], B4[1], B4[2], B4[3]); for (let k = 0; k < 4; k++) { const n = (k + 1) & 3; sheet(B4[n], B4[k], T4[k], T4[n]); } tube([...T4, T4[0]].map(p => [p.x, p.y, p.z]), .016, M.steel, F, 40, .02); }
    for (const z of [-1, 1]) { tube([[.02, 0, z * .07], [-.2, .12, z * .13], [-.62, .17, z * .2], [-1.02, .5, z * .27], [-1.3, .66, z * .28]], .018, M.steel, F, 20, .3); CY(.024, .024, .15, M.rubber, -1.26, .64, z * .28, F, 'x', 10).rotation.z += .5; tube([[-.5, .17, z * .19], [-.62, -.17, z * .24], [-.74, -.17, z * .24], [-.86, .36, z * .25]], .014, M.steel, F, 12, .1); } CY(.014, .014, .5, M.steel, -.68, -.17, 0, F, 'z', 8); CY(.014, .014, .22, M.steel, 0, 0, 0, F, 'z', 10); mergeStatic(F);
    const W = this.wheel = new THREE.Group(); N.add(W); { const g2 = new THREE.TorusGeometry(.155, .045, 10, 24); add(g2, M.tire || M.rubber, 0, 0, 0, W); } CY(.12, .12, .045, M.steel, 0, 0, 0, W, 'z', 18); CY(.03, .03, .1, M.dark, 0, 0, 0, W, 'z', 10); for (let i = 0; i < 4; i++) V(.2, .02, .05, M.dark, 0, 0, 0, W, .004).rotation.z = i * .785; mergeStatic(W);
  }
  // 姿勢。ゲームの向き（+x が前、+z が右）で考え、human.js の骨へ渡す
  updateModel(time) {
    const R = this.root, K = this.K, H = this.human; if (H.want && H.mesh.geometry !== H.want) H.mesh.geometry = H.want; R.position.set(this.x, this.bob + (this.gy || 0), this.z); R.rotation.y = this.yaw; const v = clamp(this.vel / K / 3.3, 0, 1), ph = this.ph, sw = this.sw, lunge = sw && sw.t > .14 ? 1 : 0; this.lg = (this.lg || 0) + (lunge - (this.lg || 0)) * .3; const lg = this.lg, jab = this.jab > 0 ? Math.sin(time * 90) * .012 : 0, drill = this.tool === 'drill' && !this.push, still = 1 - v, breathe = Math.sin(time * 1.9) * .006 * still;
    const tw = sw ? clamp(-this.head[2] * .5, -.55, .55) : Math.sin(ph) * .1 * v, hipX = lg * .1, hipY = .862 - .045 * v + Math.abs(Math.cos(ph)) * .03 * v - lg * .07 - (drill ? .05 : 0) - (this.hands && !this.barrow && !this.held && this.fly && this.fly.length ? .1 : 0); H.trunk(hipX, hipY, this.lean, tw, .05 + (sw ? .12 : 0) - this.lean * .5);
    for (let i = 0; i < 2; i++) { const s = i ? 1 : -1, p = ph + (i ? Math.PI : 0), st = Math.sin(p) * .31 * v, li = Math.max(0, Math.cos(p)) * .13 * v, toe = clamp(-Math.sin(p) - .35, 0, 1) * v; H.leg_(i, toRig(V3(st + (i ? -.05 : .05) * still + (i ? -.2 : .24) * lg, .147 + li + toe * .07, s * (.115 + still * .035))), toe * .75 - clamp(Math.sin(p) - .5, 0, 1) * .35 * v); }
    const pole = s => toRig(V3(-.55, -.55, s * .75)), side = (i, amp = 1) => { const s = i ? 1 : -1, w = Math.sin(ph + (i ? 0 : Math.PI)) * .2 * v * amp; H.free(i, toRig(V3(.05 + hipX + w + this.lean * .3, .9 + breathe + Math.abs(w) * .25 + v * .04 - lg * .05, s * (.305 - v * .035))), toRig(V3(-.9, -.1, s * .35))); }, grip = (i, p, dir, q = pole(i ? 1 : -1)) => H.hold(i, toRig(p), toRig(dir).normalize(), q);
    if (this.barrow) { const N = this.dumpM, lift = v > .06 || this.held ? .05 : 0, a = -(this.tip || 0) - lift, ax = V3(0, 0, 1); N.position.set(AX, .2, 0); N.rotation.z = a; this.wheel.rotation.z = -ph * .28 / .2; for (const i of [0, 1]) grip(i, V3(-1.27, .65, i ? .28 : -.28).applyAxisAngle(ax, a).add(N.position), V3(1, 0, 0).applyAxisAngle(ax, a)); }
    else if (this.pull) for (const i of [0, 1]) { const s = i ? 1 : -1; grip(i, V3(.13, 1.02, s * .17), V3(0, 0, -s), toRig(V3(-.7, -.3, s))); }   // リヤカーの引き手
    else if (this.hands) { if (!this.held && !(this.fly && this.fly.length) && this.mode !== 'dump') { side(0); side(1); } else { const dn = this.mode === 'dump' && this.modeT < .4 ? .2 : 0, h = this.held ? .98 : .74, w = this.held ? .24 : .2; for (const i of [0, 1]) grip(i, V3(.38 + dn, h - dn * .6, (i ? 1 : -1) * w), V3(.5, .85, 0)); } }
    else if (drill) { const h = this.cur[0], w = this.cur[1], D = this.drill, o = V3(.26, clamp(h, .7, 1.4) - .05, .13 + w * .25), t = V3(1.05, h, w); D.position.copy(o); D.position.x += jab; const d = t.sub(o).normalize(); D.quaternion.setFromUnitVectors(V3(1, 0, 0), d); D.updateMatrix(); grip(0, V3(.36, 0, -.14).applyMatrix4(D.matrix), V3(0, 0, 1).applyQuaternion(D.quaternion)); grip(1, V3(-.17, -.05, 0).applyMatrix4(D.matrix), V3(.25, 1, 0).applyQuaternion(D.quaternion)); }
    else this.wield(side, grip);
  }
  // 槌: ふだんは右肩にかつぎ、頭を肩の上へ出す（真後ろから見ても持っていると分かるように。作者の指定）。振る時は両手で握る。頭に近い方を持つ手は、頭のある側の手にする（腕が交差しない）
  wield(side, grip) {
    const H = this.human, S = this.hammer, sw = this.sw; this.two += ((sw ? 1 : 0) - this.two) * (sw ? .45 : .16); if (!sw && this.two < .02) this.two = 0; const t = this.two;
    side(0, 1); side(1, .55); const p0 = V3(), q0 = new THREE.Quaternion(), sh0 = H.w.upper_armR.p, c0 = V3(sh0.z - .03, sh0.y + .115, -sh0.x + .02), d0 = V3(-.62, .62, .34).normalize(), sway = Math.sin(this.ph * 2) * .012 * clamp(this.vel / this.K / 3.3, 0, 1), G0 = .66; d0.y += sway; d0.normalize(); H.aim(toRig(c0.clone().addScaledVector(d0, .3)), toRig(d0.clone()), toRig(V3(0, .3, 1)), p0, q0);
    if (!t) { S.position.copy(p0); S.quaternion.copy(q0); H.hold(1, S.position.clone().add(H.H.head.clone().addScaledVector(H.H.dir, -G0).applyQuaternion(q0)), H.H.dir.clone().applyQuaternion(q0), toRig(V3(-.1, -1, .55))); return; }
    const h = V3(...this.head), mid = V3(.1 + this.lean * .35, 1.2, 0), d = h.clone().sub(mid); d.z *= .6; d.normalize(); const near = sw && sw.dir === 'right' ? 0 : 1, far = 1 - near, N = .27, F = .47;   // 頭の中心から、手前の手・奥の手までの長さ
    // 腕が届く所まで、槌ごと体へ寄せる
    for (let k = 0; k < 4; k++) for (const [i, l] of [[near, N], [far, F]]) { const L = i ? 'R' : 'L', sh = H.w['upper_arm' + L].p, g = toRig(h.clone().addScaledVector(d, -l)), e = g.sub(sh), m = e.length(), lim = .55; if (m > lim) { e.multiplyScalar((lim - m) / m); h.add(V3(e.z, e.y, -e.x)); } }
    const face = sw && (sw.dir === 'left' || sw.dir === 'right') ? V3(0, 0, sw.dir === 'left' ? -1 : 1) : sw && sw.dir === 'up' ? V3(.4, 1, 0) : V3(.6, -1, 0), p1 = V3(), q1 = new THREE.Quaternion(), dr = toRig(d.clone()); H.aim(toRig(h.clone()), dr, toRig(face), p1, q1); S.position.lerpVectors(p0, p1, t); S.quaternion.slerpQuaternions(q0, q1, t);
    const at = l => S.position.clone().add(H.H.head.clone().addScaledVector(H.H.dir, -l).applyQuaternion(S.quaternion)), hd = H.H.dir.clone().applyQuaternion(S.quaternion), pole = s => toRig(V3(-.45, -.7, s * .9)); H.hold(1, at(near ? N : F).lerp(at(G0), 1 - t), hd, pole(1)); if (t > .35) H.hold(0, at(near ? F : N), hd, pole(-1));
  }
}
