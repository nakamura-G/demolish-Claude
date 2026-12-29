// ショベルカー。見た目のモデル、関節(IK)、足回り、バケットの動きをまとめる。
import * as THREE from 'three';
import { BUCKET, makePose, finishPose, copyPose, S, LIMIT } from './physics.js';

const L1 = 5.35, L2 = 3.05;                 // ブームとアームの長さ
const FOOT = { x: 0.35, y: 1.75 };          // ブームの付け根（旋回体基準）
export const REACH = { min: 3.35, max: 8.15 };
const CLOSED = 1.46, DUMP = -1.5;
const CARRY_Y = 3.95, LOW = 1.91;
export const HALF = { x: 2.2, z: 1.42 };

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const wrap = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };

export class Excavator {
  constructor(mats) {
    this.root = new THREE.Group();
    this.buildModel(mats);
    this.pose = makePose(); this.prev = makePose();
    this.reset(0, 3.2);
  }

  reset(x, z) {
    this.x = x; this.z = z; this.track = Math.PI / 2; this.vel = 0; this.turn = 0;
    this.r = 6.2; this.yaw = Math.PI / 2; this.y = 3.2; this.c = 0;
    this.vr = 0; this.vyaw = 0; this.vy = 0; this.vc = 0;
    this.mode = 'open'; this.modeT = 0;
    this.target = null; this.planted = false; this.load = 0; this.drag = 0; this.hitSlow = 0;
    this.trackPos = [0, 0]; this.bob = 0; this.tilt = [0, 0]; this.speed = 0; this.moving = false; this.blocked = 0;
    this.syncPose(); copyPose(this.prev, this.pose);
    this.updateModel(0);
  }

  syncPose() {
    const P = this.pose;
    P.yaw = this.yaw; P.c = this.c;
    P.x = this.x + Math.cos(this.yaw) * this.r; P.z = this.z - Math.sin(this.yaw) * this.r; P.y = this.y;
    finishPose(P);
  }

  scoop() { if (this.mode === 'open') { this.mode = 'closed'; this.modeT = 0; } }
  dump() { if (this.mode === 'closed') { this.mode = 'dump'; this.modeT = 0; } }

  // 1/60秒。input: { stick:{x,y}, target:{x,y,z,kind}|null }
  update(dt, input, env) {
    copyPose(this.prev, this.pose);
    this.modeT += dt;
    if (this.mode === 'dump' && this.modeT > 1.35) { this.mode = 'open'; this.modeT = 0; }

    // --- 走行 ---
    let dx = input.stick.x, dz = input.stick.y;
    let want = Math.hypot(dx, dz), manual = want > .08;
    const t = input.target;
    let auto = 0;
    if (!manual && t) {
      // 届かない所を押さえている間は、自分で近づく／下がる
      const ex = t.x - this.x, ez = t.z - this.z, d = Math.hypot(ex, ez);
      const off = this.mode === 'open' ? 0 : (t.kind === 'hopper' ? .25 : .8);
      const far = REACH.max + (t.kind === 'cell' ? .3 : -.1) - off, near = this.mode === 'open' ? 2.7 : 4.15;
      if (d > far) {
        const w = env.route(this, t), wx = w[0] - this.x, wz = w[1] - this.z, wl = Math.hypot(wx, wz) || 1; dx = wx / wl; dz = wz / wl; want = clamp((d - far) * 1.2, .25, 1); auto = 1; }
      else if (d < near && d > .3) { dx = -ex / d; dz = -ez / d; want = clamp((near - d) * 1.3, .2, .7); auto = 1; }
    }
    let tv = 0, tw = 0;
    if (want > .08) {
      want = Math.min(1, want);
      let da = wrap(Math.atan2(-dz, dx) - this.track), sgn = 1;
      if (Math.abs(da) > (auto ? 1.6 : 2.0)) { da = wrap(da + Math.PI); sgn = -1; }
      tw = clamp(da * 3.2, -1.9, 1.9);
      tv = sgn * want * 3.9 * Math.max(0, Math.cos(da)) ** 2;
    }
    this.vel += clamp(tv - this.vel, -9 * dt, 9 * dt);
    this.turn += clamp(tw - this.turn, -9 * dt, 9 * dt);
    const px = this.x, pz = this.z;
    this.track += this.turn * dt;
    this.x += Math.cos(this.track) * this.vel * dt;
    this.z -= Math.sin(this.track) * this.vel * dt;
    env.blockChassis(this);
    this.moving = Math.abs(this.x - px) + Math.abs(this.z - pz) > .0008 || Math.abs(this.turn) > .02;
    this.trackPos[0] += (this.vel - this.turn * 1.15) * dt; this.trackPos[1] += (this.vel + this.turn * 1.15) * dt;

    // --- 腕の目標 ---
    let tr = this.r, tyaw = this.yaw, ty = this.y, tc = 0, rise = 1;
    const closed = this.mode !== 'open';
    if (this.mode === 'closed') tc = CLOSED; else if (this.mode === 'dump') tc = DUMP + (this.modeT > .5 ? Math.sin(this.modeT * 34) * .28 : 0);   // 揺すって落としきる
    const overHopper = env.hopperDist(this.pose.x, this.pose.z);
    if (t) {
      const ex = t.x - this.x, ez = t.z - this.z, d = Math.hypot(ex, ez);
      if (d > .5) tyaw = this.yaw + wrap(Math.atan2(-ez, ex) - this.yaw);
      if (t.kind === 'cell') { tr = d - .45; ty = t.y + .75; if (closed) { tr = d + .5; ty = t.y + .4; } this.planted = false; }
      else if (closed) { tr = d + (t.kind === 'hopper' ? .2 : .8); ty = CARRY_Y; }
      else {
        tr = d + .22; ty = LOW;
        const e = Math.hypot((tr - this.r), wrap(tyaw - this.yaw) * this.r);
        if (this.planted && this.sided && e > 1.4) this.planted = false;   // 回収機に引っかかったら持ち上げて越える
        if (!this.planted) {
          if (e < .4 && this.y < LOW + .5) this.planted = true;
          else { ty = LOW + clamp((e - .4) * 2.4, 0, 2.3); if (e > 1.1) rise = clamp((this.y - LOW) / 1.3, .12, 1); }   // 持ち上げて運び、真上から突き立てる
        }
        if (t.kind === 'hopper') ty = 4.2;
      }
    } else {
      this.planted = this.mode === 'open' && this.y < LOW + .22;
      if (this.mode === 'closed') ty = CARRY_Y;
      else if (this.mode === 'dump') ty = Math.max(this.y, CARRY_Y);
      else if (this.y < LOW + .5) ty = LOW; else ty = Math.max(this.y, 3.2);
    }
    if (this.mode === 'closed') {
      // すくい始めは地面を這わせたまま手首を返し、それから持ち上げる
      if (this.c < 1.0) { ty = Math.min(this.y, LOW + .06); if (!t) tr = this.r - .7; }
      tr = Math.max(tr, 4.4);
    }
    if (this.mode === 'open' && overHopper < 3.6 && this.y > 2.2) ty = Math.max(ty, overHopper < 3.0 ? 4.0 : ty);
    // 抱えて旋回する間は腕をたたみ、こぼれにくくする
    if (this.mode === 'closed' && Math.abs(tyaw - this.yaw) > .7) tr = Math.min(tr, 5.6);
    tr = clamp(tr, REACH.min, REACH.max);

    // --- 動かす（目標へ素早く、荷が重いほど少し鈍く）---
    const slow = 1 / (1 + this.drag * .9);
    const w = 10.5 * (0.55 + .45 * slow);
    const spring = (v, e, max, acc) => { const wantV = clamp(e * w, -max, max); return v + clamp(wantV - v, -acc * dt, acc * dt); };
    this.vyaw = spring(this.vyaw, tyaw - this.yaw, (closed ? Math.min(2.2, 10.5 / this.r) : Math.min(2.5, 14 / this.r) * (.6 + .4 * slow)) * rise, closed ? 6.5 : 13);
    this.vr = spring(this.vr, tr - this.r, (closed ? 5 : 9 * (.5 + .5 * slow)) * rise, closed ? 16 : 60);
    this.vy = spring(this.vy, ty - this.y, 7.5, 50);
    const cw = this.mode === 'dump' ? 7 : this.mode === 'closed' ? 3.4 * (.7 + .3 * slow) : 4.2;
    this.vc += clamp(clamp((tc - this.c) * 9, -cw, cw) - this.vc, -30 * dt, 30 * dt);

    const old = [this.yaw, this.r, this.y, this.c];
    this.yaw += this.vyaw * dt; this.r += this.vr * dt; this.y += this.vy * dt; this.c += this.vc * dt;
    this.limit();
    this.syncPose();

    // --- 建物にぶつかる ---
    const res = env.hitBuilding(this, dt); this.sided = res === 'side';
    if (res === 'side') {
      this.yaw = old[0]; this.r = old[1]; this.vyaw *= .2; this.vr *= .2;
      if (this.mode !== 'open') this.c = Math.min(this.c, old[3]);
      this.y = Math.max(this.y, old[2]); this.limit(); this.syncPose();
    } else if (res === 'block') {
      this.yaw = old[0]; this.r = old[1]; this.y = old[2]; this.c = old[3];
      this.vyaw *= .25; this.vr *= .25; this.vy *= .25; this.vc *= .5;
      this.limit(); this.syncPose();
      this.blocked = 1;
    } else { this.blocked *= .85; if (res > 0) { const k = Math.max(.72, 1 - res * .03); this.vyaw *= k; this.vr *= k; this.vy *= k; } }
    const P = this.pose, Q = this.prev;
    this.speed = Math.hypot(P.x - Q.x, P.y - Q.y, P.z - Q.z) / dt + Math.abs(P.c - Q.c) / dt * .7;
  }

  limit() {
    this.r = clamp(this.r, 2.9, REACH.max);
    // 地面にめり込まない
    let low = 1e9; const c = Math.cos(this.c), s = Math.sin(this.c);
    for (const p of BUCKET.pts) low = Math.min(low, -p[0] * s + p[1] * c);
    if (this.y + low < .035) { this.y = .035 - low; if (this.vy < 0) this.vy = 0; }
    // 腕の長さの範囲に収める
    const ex = this.r - FOOT.x, ey = this.y - FOOT.y, d = Math.hypot(ex, ey), m = L1 + L2 - .06;
    if (d > m) { this.y = FOOT.y + Math.sign(ey) * Math.sqrt(Math.max(0, m * m - ex * ex)); if (ex > m) this.r = FOOT.x + m; if (this.vy > 0) this.vy = 0; }
  }

  solveIK() {
    const ex = this.r - FOOT.x, ey = this.y - FOOT.y, d = Math.min(Math.hypot(ex, ey), L1 + L2 - .02);
    const a = Math.atan2(ey, ex) + Math.acos(clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1));
    const kx = FOOT.x + Math.cos(a) * L1, ky = FOOT.y + Math.sin(a) * L1;
    return { a, kx, ky, b: Math.atan2(this.y - ky, this.r - kx) };
  }
  // 腕に沿った点（建物との当たり用）
  armPoints(out) {
    const k = this.solveIK(), c = Math.cos(this.yaw), s = Math.sin(this.yaw);
    const add = (r, y) => out.push([this.x + c * r, y, this.z - s * r]);
    for (let i = 1; i <= 6; i++) { const t = .25 + i / 6 * .75, bend = Math.sin(t * Math.PI) * .7; add(FOOT.x + (k.kx - FOOT.x) * t - Math.sin(k.a) * bend, FOOT.y + (k.ky - FOOT.y) * t + Math.cos(k.a) * bend); }
    for (let i = 1; i <= 4; i++) { const t = i / 5; add(k.kx + (this.r - k.kx) * t, k.ky + (this.y - k.ky) * t); }
    return out;
  }

  // ================= 見た目 =================
  buildModel(M) {
    const V = (w, h, d, m, x = 0, y = 0, z = 0, p = this.root) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; p.add(o); return o; };
    const CY = (r1, r2, h, m, x, y, z, p, axis = 'y', seg = 16) => {
      const g = new THREE.CylinderGeometry(r1, r2, h, seg); if (axis === 'z') g.rotateX(Math.PI / 2); if (axis === 'x') g.rotateZ(Math.PI / 2);
      const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; p.add(o); return o;
    };
    const EX = (pts, depth, m, p, bevel = .03) => {
      const s = new THREE.Shape(); pts.forEach((q, i) => i ? s.lineTo(q[0], q[1]) : s.moveTo(q[0], q[1])); s.closePath();
      const g = new THREE.ExtrudeGeometry(s, { depth: depth - bevel * 2, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1, curveSegments: 6 });
      g.translate(0, 0, -(depth - bevel * 2) / 2);
      const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; p.add(o); return o;
    };
    const { paint, dark, steel, chrome, glass, rubber, lamp, red, decal, hazard, worn } = M;

    // 足回り
    const U = this.under = new THREE.Group(); this.root.add(U);
    V(2.4, .34, 1.7, dark, 0, .62, 0, U); V(1.5, .3, 2.3, dark, 0, .7, 0, U);
    CY(.92, .98, .2, dark, 0, .98, 0, U, 'y', 28);
    this.shoes = new THREE.InstancedMesh(shoeGeo(), rubber, 88); this.shoes.castShadow = this.shoes.receiveShadow = true; U.add(this.shoes);
    for (const s of [-1, 1]) {
      const z = s * 1.14;
      EX([[-1.75, .3], [1.75, .3], [1.9, .5], [1.6, .72], [-1.6, .72], [-1.9, .5]], .36, dark, U).position.z = z;
      CY(.36, .36, .4, steel, 1.72, .47, z, U, 'z', 14); CY(.36, .36, .4, steel, -1.72, .47, z, U, 'z', 14);
      CY(.15, .15, .46, paint, 1.72, .47, z, U, 'z', 12); CY(.15, .15, .46, paint, -1.72, .47, z, U, 'z', 12);
      for (let i = 0; i < 6; i++) CY(.13, .13, .44, steel, -1.2 + i * .48, .24, z, U, 'z', 10);
      for (let i = 0; i < 2; i++) CY(.09, .09, .44, steel, -.6 + i * 1.2, .8, z, U, 'z', 8);
    }

    // 旋回体
    const H = this.house = new THREE.Group(); this.root.add(H);
    V(3.5, .22, 2.6, dark, -.45, 1.2, 0, H);
    // カウンターウェイト（丸み）
    EX([[-2.45, 1.12], [-2.05, 1.12], [-1.55, 1.12], [-1.55, 2.12], [-2.25, 2.12], [-2.5, 1.85], [-2.56, 1.5]], 2.62, paint, H, .08);
    const d1 = V(.02, .42, 1.7, decal, -2.655, 1.62, 0, H); d1.castShadow = false;
    d1.rotation.z = .0;
    V(.03, .14, 2.5, hazard, -2.6, 1.26, 0, H);
    // エンジンフード
    EX([[-1.55, 1.3], [.1, 1.3], [.1, 2.02], [-.25, 2.2], [-1.45, 2.2], [-1.55, 2.12]], 1.55, paint, H, .06).position.z = .5;
    for (let i = 0; i < 6; i++) V(.05, .5, .02, dark, -1.35 + i * .2, 1.72, 1.29, H);
    V(.9, .05, .8, dark, -.95, 2.28, .55, H);
    CY(.07, .07, .55, steel, -1.2, 2.5, .95, H); CY(.1, .1, .3, dark, -1.2, 2.42, .95, H);
    // 右側の燃料タンクと踏み板
    V(1.25, .62, .62, paint, .72, 1.62, .98, H); V(1.1, .04, .5, dark, .72, 1.95, .98, H);
    // 手すり
    const rail = (pts) => { const c = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p)), false, 'catmullrom', .05); const m = new THREE.Mesh(new THREE.TubeGeometry(c, 20, .024, 5), dark); m.castShadow = true; H.add(m); };
    rail([[1.28, 1.95, 1.24], [1.28, 2.42, 1.24], [.2, 2.42, 1.24], [.2, 1.95, 1.24]]);
    rail([[-.2, 2.2, 1.22], [-.2, 2.55, 1.22], [-1.5, 2.55, 1.22], [-1.5, 2.2, 1.22]]);
    // 運転室
    const cab = new THREE.Group(); cab.position.set(.62, 1.3, -.82); H.add(cab);
    V(1.5, .5, .92, paint, 0, .25, 0, cab);
    EX([[-.75, .5], [.75, .5], [.62, 1.62], [.45, 1.74], [-.7, 1.74], [-.75, 1.6]], .84, glass, cab, .02);
    for (const z of [-.44, .44]) { V(.08, 1.2, .06, dark, -.72, 1.1, z, cab); V(.06, 1.2, .06, dark, -.1, 1.1, z, cab); const p = V(.07, 1.2, .06, dark, .69, 1.08, z, cab); p.rotation.z = .11; V(1.4, .07, .06, dark, -.03, 1.72, z, cab); }
    V(1.42, .07, .98, paint, -.06, 1.79, 0, cab); V(.5, .05, .5, glass, .2, 1.84, 0, cab);
    V(.4, .55, .45, dark, -.35, .75, 0, cab);                          // 座席
    CY(.13, .15, .3, paint, -.32, 1.05, 0, cab, 'y', 8); CY(.12, .12, .22, lamp, -.32, 1.36, 0, cab, 'y', 10);  // 運転者（ヘルメット）
    for (const z of [-.3, .3]) V(.08, .12, .16, lamp, .62, 1.88, z, cab);
    this.beacon = CY(.08, .09, .16, red, -.5, 1.91, .25, cab, 'y', 10);

    // ブーム
    const B = this.boom = new THREE.Group(); H.add(B); B.position.set(FOOT.x, FOOT.y, 0);
    EX([[-.22, -.16], [.1, -.24], [1.2, .02], [2.3, .42], [3.0, .4], [4.2, .1], [L1 + .1, -.2], [L1 + .24, 0], [L1 + .06, .2], [4.2, .56], [2.95, 1.02], [2.2, 1.0], [1.1, .52], [0, .22], [-.22, .16]], .56, paint, B, .035);
    const dc = new THREE.PlaneGeometry(1.25, .34);
    for (const s of [-1, 1]) { const q = new THREE.Mesh(dc, decal); q.position.set(3.65, .52, s * .286); q.rotation.set(0, s < 0 ? Math.PI : 0, s < 0 ? .235 : -.235); B.add(q); CY(.17, .17, .1, dark, 2.45, .68, s * .3, B, 'z', 14); }
    CY(.2, .2, .74, dark, 0, 0, 0, B, 'z', 14); CY(.19, .19, .74, dark, L1, 0, 0, B, 'z', 14);
    // 油圧ホース
    const hose = (pts, p) => { const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(q => new THREE.Vector3(...q))), 24, .03, 5), rubber); p.add(m); };
    for (const z of [-.12, 0, .12]) hose([[.1, .3, z], [1.1, .62, z], [2.2, 1.09, z], [3, 1.09, z], [4.2, .64, z], [5.1, .3, z]], B);

    // アーム
    const A = this.arm = new THREE.Group(); H.add(A);
    EX([[-.78, .08], [-.6, -.06], [0, -.24], [.6, -.24], [L2 + .02, -.13], [L2 + .15, 0], [L2 + .02, .14], [1.0, .34], [.2, .42], [-.6, .36], [-.8, .26]], .42, paint, A, .03);
    CY(.15, .15, .58, dark, L2, 0, 0, A, 'z', 12); CY(.12, .12, .5, dark, -.66, .2, 0, A, 'z', 12);

    // バケット
    const K = this.bucket = new THREE.Group(); H.add(K);
    const P = BUCKET.pts, W = BUCKET.hw * 2;
    for (let k = 0; k < P.length - 1; k++) {
      const l = BUCKET.len[k], o = V(l + .05, .07, W, worn, (P[k][0] + P[k + 1][0]) / 2 - BUCKET.nx[k] * .035, (P[k][1] + P[k + 1][1]) / 2 - BUCKET.ny[k] * .035, 0, K);
      o.rotation.z = Math.atan2(BUCKET.ty[k], BUCKET.tx[k]);
    }
    for (const s of [-1, 1]) EX(P, .07, worn, K, .01).position.z = s * (BUCKET.hw + .02);
    // 補強リブと爪
    for (const z of [-.9, -.3, .3, .9]) { const o = V(.62, .06, .08, dark, 1.33, -.8, z, K); o.rotation.z = Math.PI / 2 - .14; }
    const ta = Math.atan2(P[5][1] - P[4][1], P[5][0] - P[4][0]);
    const edge = V(.22, .1, W + .1, steel, P[5][0] + .06, P[5][1] - .01, 0, K); edge.rotation.z = ta;
    for (let i = 0; i < 6; i++) {
      const g = new THREE.ConeGeometry(.1, .36, 4); g.rotateY(Math.PI / 4); g.scale(1, 1, 1.1); g.rotateZ(Math.PI / 2);
      const o = new THREE.Mesh(g, steel); o.position.set(P[5][0] - .14, P[5][1] - .03, -W / 2 + .1 + i * (W - .2) / 5); o.rotation.z = .2; o.castShadow = true; K.add(o);
    }
    for (const s of [-1, 1]) EX([[-.14, -.02], [.62, -.02], [.55, .3], [.38, .34], [.1, .16], [-.14, .14]], .07, dark, K, .01).position.z = s * .27;
    CY(.11, .11, .72, dark, 0, 0, 0, K, 'z', 12);

    // 油圧シリンダー: 筒とロッド
    const cyl = (r) => {
      const g = new THREE.Group(); H.add(g);
      const bg = new THREE.CylinderGeometry(r, r, 1, 14); bg.rotateZ(Math.PI / 2); bg.translate(.5, 0, 0);
      const rg = new THREE.CylinderGeometry(r * .55, r * .55, 1, 12); rg.rotateZ(Math.PI / 2); rg.translate(.5, 0, 0);
      const barrel = new THREE.Mesh(bg, dark), rod = new THREE.Mesh(rg, chrome), cap = CY(r * 1.18, r * 1.18, .1, paint, 0, 0, 0, g, 'x', 14);
      const e1 = CY(r * 1.05, r * 1.05, r * 2.1, dark, 0, 0, 0, g, 'z', 10), e2 = CY(r * 1.0, r * 1.0, r * 2, dark, 0, 0, 0, g, 'z', 10);
      barrel.castShadow = rod.castShadow = true; g.add(barrel, rod);
      return { g, barrel, rod, cap, e1, e2 };
    };
    this.cBoom = [cyl(.11), cyl(.11)]; this.cArm = cyl(.115); this.cBucket = cyl(.095);
    this.link1 = V(1, .09, .09, dark, 0, 0, 0, H); this.link2 = V(1, .1, .3, dark, 0, 0, 0, H);
  }

  setCyl(c, x1, y1, x2, y2, z, blen) {
    const l = Math.hypot(x2 - x1, y2 - y1);
    c.g.position.set(x1, y1, z); c.g.rotation.z = Math.atan2(y2 - y1, x2 - x1);
    c.barrel.scale.x = blen; c.cap.position.x = blen; c.rod.position.x = blen - .1; c.rod.scale.x = Math.max(.05, l - blen + .1); c.e2.position.x = l;
  }

  updateModel(time) {
    const k = this.solveIK(), R = this.root;
    R.position.set(this.x, this.bob, this.z); R.rotation.x = this.tilt[0]; R.rotation.z = this.tilt[1];
    this.under.rotation.y = this.track; this.house.rotation.y = this.yaw;
    this.boom.rotation.z = k.a;
    this.arm.position.set(k.kx, k.ky, 0); this.arm.rotation.z = k.b;
    this.bucket.position.set(this.r, this.y, 0); this.bucket.rotation.z = -this.c;
    const on = (a, ox, oy, x, y) => [ox + x * Math.cos(a) - y * Math.sin(a), oy + x * Math.sin(a) + y * Math.cos(a)];
    const m = on(k.a, FOOT.x, FOOT.y, 2.45, .68);
    this.setCyl(this.cBoom[0], 1.05, 1.32, m[0], m[1], .36, 1.35); this.setCyl(this.cBoom[1], 1.05, 1.32, m[0], m[1], -.36, 1.35);
    const a1 = on(k.a, FOOT.x, FOOT.y, 2.75, 1.16), a2 = on(k.b, k.kx, k.ky, -.66, .22);
    this.setCyl(this.cArm, a1[0], a1[1], a2[0], a2[1], 0, 1.75);
    // バケットのリンク
    const rk = on(k.b, k.kx, k.ky, L2 - .55, .08), hn = on(-this.c, this.r, this.y, .46, .24);
    const j = circ(rk[0], rk[1], .62, hn[0], hn[1], .6), b1 = on(k.b, k.kx, k.ky, .55, .5);
    this.setCyl(this.cBucket, b1[0], b1[1], j[0], j[1], 0, 1.15);
    const bar = (o, p, q) => { o.position.set((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, 0); o.scale.x = Math.hypot(q[0] - p[0], q[1] - p[1]); o.rotation.z = Math.atan2(q[1] - p[1], q[0] - p[0]); };
    bar(this.link1, rk, j); bar(this.link2, j, hn);
    // 履帯
    const n = 44, len = 2 * 3.44 + 2 * Math.PI * .44, o = _o;
    for (let s = 0; s < 2; s++) for (let i = 0; i < n; i++) {
      let t = ((i / n * len + this.trackPos[s]) % len + len) % len, x, y, a;
      if (t < 3.44) { x = -1.72 + t; y = .91; a = 0; }
      else if (t < 3.44 + Math.PI * .44) { const f = (t - 3.44) / .44; x = 1.72 + Math.sin(f) * .44; y = .47 + Math.cos(f) * .44; a = -f; }
      else if (t < 6.88 + Math.PI * .44) { x = 1.72 - (t - 3.44 - Math.PI * .44); y = .03; a = Math.PI; }
      else { const f = (t - 6.88 - Math.PI * .44) / .44; x = -1.72 - Math.sin(f) * .44; y = .47 - Math.cos(f) * .44; a = Math.PI - f; }
      // s=0 が旋回中心から見て左(-z)
      o.position.set(x, y, s ? 1.14 : -1.14); o.rotation.set(0, 0, a); o.updateMatrix(); this.shoes.setMatrixAt(s * n + i, o.matrix);
    }
    this.shoes.instanceMatrix.needsUpdate = true;
    this.beacon.visible = (time * 2.2 % 1) < .5;
  }
}
const _o = new THREE.Object3D();
function circ(x1, y1, r1, x2, y2, r2) {
  const dx = x2 - x1, dy = y2 - y1; let d = Math.hypot(dx, dy) || .001; const dd = Math.min(d, r1 + r2 - .001);
  const a = (r1 * r1 - r2 * r2 + dd * dd) / (2 * dd), h = Math.sqrt(Math.max(0, r1 * r1 - a * a));
  const ux = dx / d, uy = dy / d;
  return [x1 + ux * a - uy * h, y1 + uy * a + ux * h];   // 外側へ張り出す側
}
function shoeGeo() {
  const g = new THREE.BoxGeometry(.21, .07, .62), h = new THREE.BoxGeometry(.05, .06, .62); h.translate(.05, .055, 0);
  const pos = [], nor = [], uv = [], ind = [];
  let base = 0;
  for (const q of [g, h]) { pos.push(...q.attributes.position.array); nor.push(...q.attributes.normal.array); uv.push(...q.attributes.uv.array); for (const i of q.index.array) ind.push(i + base); base += q.attributes.position.count; }
  const r = new THREE.BufferGeometry(); r.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); r.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); r.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); r.setIndex(ind);
  return r;
}
