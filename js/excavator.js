// ショベルカー。見た目のモデル、関節(IK)、足回り、バケットの動きをまとめる。
import * as THREE from 'three';
import { mergeStatic } from './looks.js';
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
    this.mode = 'open'; this.modeT = 0; this.stage = 1; this.bite = 0; this.behind = 1.15; this.loadN = 0; this.biting = false; this.curling = false; this.sided = false; this.home = null;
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

  scoop() { if (this.mode === 'open') { this.mode = 'closed'; this.modeT = 0; this.stage = this.y < LOW + 1.2 ? 0 : 1; this.bite = 0; this.home = wrap(this.yaw - this.track) || .001; } }
  dump() { if (this.mode === 'closed') { this.mode = 'dump'; this.modeT = 0; } }

  // 1/60秒。input: { stick:{x,y}（x=右, y=手前）, target:{x,y,z,kind}|null }
  update(dt, input, env) {
    copyPose(this.prev, this.pose);
    this.modeT += dt;
    if (this.mode === 'dump' && this.modeT > 1.3) { this.mode = 'open'; this.modeT = 0; this.hold = null; }
    const t = input.target; if (t && this.mode === 'open') this.home = null; const sx = input.stick.x, sy = input.stick.y;

    // --- 走行。スティックは「上=前進、左右=曲がる、下=後退」---
    let tv = 0, tw = 0; const manual = Math.hypot(sx, sy) > .12;
    if (manual) { tv = -sy * 3.9; if (Math.abs(sy) < .25) tv *= .3; tw = -sx * 1.55 * (tv < -.3 ? -1 : 1); }
    else if (t && t.kind !== 'hopper') {
      const ex = t.x - this.x, ez = t.z - this.z, d = Math.hypot(ex, ez), da = wrap(Math.atan2(-ez, ex) - this.track);
      const far = REACH.max - (t.kind === 'cell' ? -.3 : this.mode === 'open' ? 1.0 : 1.2), near = this.mode === 'open' ? 3.1 : 4.15;
      if (d > far) { tw = clamp(da * 2.2, -1.3, 1.3); tv = clamp((d - far) * 1.4, .4, 3.6) * Math.max(0, Math.cos(da)) ** 2; }
      else if (d < near && d > .3 && Math.abs(da) < 1.2) tv = -clamp((near - d) * 2.2, .3, 2.4);
      else if (Math.abs(da) > .95) tw = clamp(da * .8, -.8, .8);     // 横のものを狙い続けると、ゆっくり向き直る
    }
    if ((this.biting || this.curling) && this.r < 4.7) tv = -2.8;                       // すくう時に手前が詰まっていたら下がる
    this.vel += clamp(tv - this.vel, -8 * dt, 8 * dt);
    this.turn += clamp(tw - this.turn, -6 * dt, 6 * dt);
    const px = this.x, pz = this.z;
    this.track += this.turn * dt;
    if (manual && !t) this.yaw += this.turn * dt;                     // 走っている間は腕も車体と一緒に回る
    this.x += Math.cos(this.track) * this.vel * dt;
    this.z -= Math.sin(this.track) * this.vel * dt;
    env.blockChassis(this);
    this.moving = Math.abs(this.x - px) + Math.abs(this.z - pz) > .0008 || Math.abs(this.turn) > .02;
    this.trackPos[0] += (this.vel - this.turn * 1.15) * dt; this.trackPos[1] += (this.vel + this.turn * 1.15) * dt;

    // --- 腕の目標 ---
    let tr = this.r, tyaw = this.yaw, ty = this.y, tc = 0, rise = 1;
    const closed = this.mode !== 'open', hop = env.hopperDist(this.pose.x, this.pose.z);
    if (this.mode === 'closed') tc = CLOSED; else if (this.mode === 'dump') tc = DUMP + (this.modeT > .5 ? Math.sin(this.modeT * 34) * .28 : 0);
    this.biting = false; this.curling = false;
    if (this.mode === 'closed' && this.stage === 0) {
      // すくう: 刃を寝かせて手前へ引き込み、いっぱいになるか引ききったら手首を返す
      this.bite += Math.max(0, -this.vr) * dt + Math.max(0, -this.vel) * dt * .8;
      this.biting = true; tc = 0; ty = LOW - .05;   // 刃先は地面につけたまま（先に寝かせると小さい瓦礫が下を抜ける）
      tr = this.r - .6; rise = .8;
      if (this.bite > 2.6 || this.modeT > .95 || (this.loadN > 95 && this.bite > .8)) { this.stage = 1; this.modeT = 0; }
    } else if (t) {
      const ex = t.x - this.x, ez = t.z - this.z, d = Math.hypot(ex, ez);
      if (d > .5) tyaw = this.yaw + wrap(Math.atan2(-ez, ex) - this.yaw);
      if (t.kind === 'cell') { tr = d - .45; ty = t.y + .75; if (closed) { tr = d + .5; ty = t.y + .4; } this.planted = false; }
      else if (closed) { tr = d + (t.kind === 'hopper' ? .15 : .8); ty = CARRY_Y; }
      else {
        // 触れた瓦礫の「奥」に刃を下ろす。だから触れた所がそのままバケットに入る
        tr = d + .3 + this.behind; ty = LOW;
        const e = Math.hypot((Math.min(tr, REACH.max) - this.r), wrap(tyaw - this.yaw) * this.r);
        if (this.planted && this.sided && e > 1.4) this.planted = false;
        if (!this.planted) {
          if (e < .4 && this.y < LOW + .5) this.planted = true;
          else { ty = LOW + clamp((e - .4) * 2.4, 0, 2.3); if (e > 1.1) rise = clamp((this.y - LOW) / 1.3, .12, 1); }
        }
        if (t.kind === 'hopper') ty = 4.2;
      }
    } else if (this.home && this.mode === 'open') {
      // 投入が済んだら、さっき掻いていた向きへ腕を戻す
      const e = wrap(this.track + this.home - this.yaw); tyaw = this.yaw + e; tr = 6.6; ty = 3.6; if (Math.abs(e) < .08 && Math.abs(this.vyaw) < .3) this.home = null;
    } else {
      this.planted = this.mode === 'open' && this.y < LOW + .22;
      if (this.mode === 'closed') ty = CARRY_Y;
      else if (this.mode === 'dump') { ty = Math.max(this.y, CARRY_Y); }
      else if (this.y < LOW + .5) ty = LOW; else ty = Math.max(this.y, 3.2);
    }
    if (this.sided) this.sideT = .5; else this.sideT = Math.max(0, (this.sideT || 0) - dt);
    if (this.mode === 'closed' && this.sideT > 0) { this.stage = 1; ty = CARRY_Y; tr = Math.min(tr, this.r); }   // 破砕機の横腹に当たったら、まず真上へ逃がす
    else if (this.mode === 'closed' && this.stage === 1) { if (this.c < 1.05) { this.curling = true; ty = Math.min(this.y, LOW - .1 - .35 * Math.sin(this.c)); tr = Math.max(this.r - .9, 3.9); } else tr = Math.max(tr, 4.4); }   // 返しながらも手前へ押し込み、口の前の分まで乗せる
    if (this.mode === 'open' && hop < 3.8 && this.y > 2.2) ty = Math.max(ty, hop < 3.2 ? 4.2 : ty);
    // 抱えて旋回する間は腕をたたみ、こぼれにくくする
    if (this.mode === 'closed' && this.stage === 1 && Math.abs(tyaw - this.yaw) > .7) tr = Math.min(tr, 5.6);
    tr = clamp(tr, REACH.min, REACH.max);

    // --- 動かす（目標へ素早く、荷が重いほど少し鈍く）---
    const slow = 1 / (1 + this.drag * .9);
    const w = 10.5 * (0.55 + .45 * slow);
    const spring = (v, e, max, acc) => { const wantV = clamp(e * w, -max, max); return v + clamp(wantV - v, -acc * dt, acc * dt); };
    this.vyaw = spring(this.vyaw, tyaw - this.yaw, (closed ? Math.min(2.2, 10.5 / this.r) : Math.min(2.5, 14 / this.r) * (.6 + .4 * slow)) * rise, closed ? 6.5 : 13);
    this.vr = spring(this.vr, tr - this.r, (closed ? 5 : 9 * (.5 + .5 * slow)) * rise, closed ? 16 : 60);
    this.vy = spring(this.vy, ty - this.y, 7.5, 50);
    const cw = this.biting ? 1.6 : this.curling ? 4.6 : this.mode === 'dump' ? 7 : this.mode === 'closed' ? 3.4 * (.7 + .3 * slow) : 4.2;
    this.vc += clamp(clamp((tc - this.c) * 9, -cw, cw) - this.vc, -30 * dt, 30 * dt);

    const old = [this.yaw, this.r, this.y, this.c];
    this.yaw += this.vyaw * dt; this.r += this.vr * dt; this.y += this.vy * dt; this.c += this.vc * dt;
    this.limit();
    this.syncPose();

    // --- 建物にぶつかる ---
    const res = env.hitBuilding(this, dt); this.sided = res === 'side';
    if (res === 'side') {
      this.yaw = old[0]; this.r = old[1]; this.vyaw *= .2; this.vr *= .2;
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
    const add = (g, m, x, y, z, p) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; p.add(o); return o; };
    // 角を落とした箱（鉄板の溶接構造らしい縁になる）
    const V = (w, h, d, m, x = 0, y = 0, z = 0, p = this.root, r) => add(chamfer(w, h, d, r ?? Math.min(.035, w * .2, h * .2, d * .2)), m, x, y, z, p);
    const CY = (r1, r2, h, m, x, y, z, p, axis = 'y', seg = 18) => { const g = new THREE.CylinderGeometry(r1, r2, h, seg); if (axis === 'z') g.rotateX(Math.PI / 2); if (axis === 'x') g.rotateZ(Math.PI / 2); return add(g, m, x, y, z, p); };
    const EX = (pts, depth, m, p, bevel = .03, z = 0) => { const s = new THREE.Shape(pts.map(q => new THREE.Vector2(q[0], q[1]))); const g = new THREE.ExtrudeGeometry(s, { depth: depth - bevel * 2, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 2, curveSegments: 6 }); g.translate(0, 0, -(depth - bevel * 2) / 2); return add(g, m, 0, 0, z, p); };
    const tube = (pts, r, m, p, n = 20, tension = .5) => { const o = add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(q => new THREE.Vector3(...q)), false, 'catmullrom', tension), n, r, 6), m, 0, 0, 0, p); return o; };
    const bolt = (x, y, z, p, axis = 'z', r = .03) => CY(r, r, .03, steel, x, y, z, p, axis, 6);
    const tag = (w, h, m, x, y, z, ry, p, rz = 0) => { const o = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); o.position.set(x, y, z); o.rotation.set(0, ry, rz); o.receiveShadow = true; p.add(o); return o; };
    const { paint, dark, steel, chrome, glass, rubber, lamp, red, decal, hazard, worn, track, warn, seat, vest, helm } = M;

    // ---- 足回り ----
    const U = this.under = new THREE.Group(); this.root.add(U);
    EX([[-1.05, .52], [1.05, .52], [.85, .92], [-.85, .92]], 1.5, dark, U, .05);
    for (const s of [-1, 1]) for (const t of [-1, 1]) { const o = V(1.3, .26, .5, dark, t * .72, .66, s * .72, U); o.rotation.y = -s * t * .55; }
    CY(.95, 1.02, .2, dark, 0, .98, 0, U, 'y', 32); CY(1.06, 1.06, .05, steel, 0, .92, 0, U, 'y', 32);
    this.shoes = new THREE.InstancedMesh(shoeGeo(), track, 88); this.shoes.castShadow = this.shoes.receiveShadow = true; this.shoes.frustumCulled = false; U.add(this.shoes);
    for (const s of [-1, 1]) {
      const z = s * 1.14;
      EX([[-1.62, .3], [1.62, .3], [1.86, .46], [1.6, .7], [1.0, .76], [-1.0, .76], [-1.6, .7], [-1.86, .46]], .34, dark, U, .03, z); V(2.3, .1, .4, paint, 0, .6, z, U);
      // 起動輪（歯つき）と遊動輪
      const sp = CY(.33, .33, .3, steel, -1.72, .47, z, U, 'z', 22); for (let i = 0; i < 11; i++) { const a = i / 11 * 6.283, o = V(.12, .1, .12, steel, Math.cos(a) * .36, Math.sin(a) * .36, 0, sp, .02); o.rotation.z = a; }
      CY(.17, .17, .42, dark, -1.72, .47, z, U, 'z', 16); for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283; bolt(-1.72 + Math.cos(a) * .12, .47 + Math.sin(a) * .12, z + s * .215, U); }
      CY(.35, .35, .24, steel, 1.72, .47, z, U, 'z', 24); CY(.2, .2, .34, dark, 1.72, .47, z, U, 'z', 16);
      for (let i = 0; i < 7; i++) { CY(.12, .12, .4, steel, -1.23 + i * .41, .22, z, U, 'z', 14); CY(.055, .055, .46, dark, -1.23 + i * .41, .22, z, U, 'z', 8); }
      for (let i = 0; i < 2; i++) CY(.075, .075, .4, steel, -.6 + i * 1.2, .82, z, U, 'z', 12);
      V(1.5, .06, .1, dark, 0, .1, z + s * .2, U);
    }

    // ---- 旋回体 ----
    const H = this.house = new THREE.Group(); this.root.add(H);
    V(3.55, .2, 2.62, dark, -.45, 1.2, 0, H, .04); V(3.0, .1, 2.3, dark, -.4, 1.07, 0, H);
    // カウンターウェイト（鋳物の丸み）
    { const pts = []; for (let i = 0; i <= 12; i++) { const a = Math.PI / 2 + i / 12 * Math.PI; pts.push([-1.75 + Math.cos(a) * .86, Math.sin(a) * 1.31]); } const s = new THREE.Shape([[-1.55, -1.31], [-1.55, 1.31], ...pts].map(q => new THREE.Vector2(q[0], q[1]))); const g = new THREE.ExtrudeGeometry(s, { depth: .8, bevelEnabled: true, bevelThickness: .09, bevelSize: .09, bevelOffset: -.09, bevelSegments: 4, curveSegments: 8 }); g.rotateX(-Math.PI / 2); add(g, paint, 0, 1.24, 0, H); }
    tag(1.35, .4, decal, -2.625, 1.72, 0, -Math.PI / 2, H); for (const z of [-.55, .55]) { CY(.055, .055, .1, dark, -2.0, 2.26, z, H, 'y', 10); tube([[-2.1, 2.24, z], [-2.0, 2.36, z], [-1.9, 2.24, z]], .025, steel, H, 8); }
    { const o = V(.03, .11, 1.5, hazard, -2.6, 1.34, 0, H, .004); o.castShadow = false; }
    for (const z of [-.95, .95]) CY(.05, .05, .02, red, -2.37, 1.95, z, H, 'x', 12);
    // エンジンフード: 天板、側面の扉、網、取っ手、ちょうつがい
    EX([[-1.55, 1.3], [.05, 1.3], [.05, 2.0], [-.18, 2.2], [-1.55, 2.2]], 1.72, paint, H, .05, .43);
    V(1.18, .04, 1.05, paint, -.86, 2.225, .43, H); V(.62, .05, .7, dark, -1.0, 2.25, .5, H); for (let i = 0; i < 9; i++) V(.035, .02, .62, steel, -1.26 + i * .065, 2.285, .5, H, .004);
    for (let k = 0; k < 2; k++) { const x = -1.17 + k * .74; V(.68, .66, .025, paint, x, 1.72, 1.3, H, .012); V(.4, .3, .02, dark, x, 1.8, 1.315, H, .004); for (let i = 0; i < 7; i++) { const o = V(.38, .025, .03, dark, x, 1.68 + i * .04, 1.325, H, .004); o.rotation.x = .5; } V(.1, .03, .04, steel, x + .24, 1.5, 1.325, H, .008); for (const y of [1.5, 1.95]) CY(.018, .018, .07, dark, x - .33, y, 1.32, H, 'y', 6); }
    tag(.26, .26, warn, -.16, 1.62, 1.297, 0, H);
    CY(.075, .075, .42, dark, -.42, 2.42, .95, H, 'y', 14); { const o = CY(.055, .055, .3, steel, -.42, 2.74, .95, H, 'y', 14); o.rotation.z = .25; } CY(.17, .17, .24, dark, -.5, 2.34, .02, H, 'y', 16); CY(.19, .19, .05, dark, -.5, 2.48, .02, H, 'y', 16);
    // 右前: 燃料タンク、工具箱、踏み段
    V(1.2, .62, .66, paint, .72, 1.62, .96, H, .05); V(.52, .4, .5, paint, 1.46, 1.42, .98, H, .04); V(1.1, .025, .56, dark, .7, 1.95, .96, H, .006); for (let i = 0; i < 6; i++) V(1.0, .012, .02, steel, .7, 1.968, .74 + i * .09, H, .002); CY(.07, .07, .07, dark, .3, 1.98, .78, H, 'y', 12); V(.3, .04, .34, dark, 1.5, 1.64, .98, H, .008); V(.3, .04, .3, dark, 1.6, 1.24, .98, H, .008);
    for (const [x, y] of [[.2, 1.42], [1.24, 1.42], [.2, 1.84], [1.24, 1.84]]) bolt(x, y, 1.295, H);
    const rail = p => tube(p, .021, dark, H, 26, .08);
    rail([[1.62, 1.5, 1.2], [1.62, 2.3, 1.2], [1.5, 2.46, 1.2], [.3, 2.46, 1.2], [.18, 2.34, 1.2], [.18, 1.98, 1.2]]); rail([[1.62, 1.98, 1.2], [.18, 2.12, 1.2]]); rail([[-.1, 2.2, 1.18], [-.1, 2.6, 1.18], [-1.5, 2.6, 1.18], [-1.5, 2.2, 1.18]]); rail([[-.8, 2.2, 1.18], [-.8, 2.6, 1.18]]);
    // 旋回モーターと配管の見える中央部
    V(1.2, .5, .5, dark, .1, 1.52, -.18, H); CY(.16, .16, .45, steel, .15, 1.62, -.12, H, 'y', 14); for (let i = 0; i < 4; i++) tube([[-.2, 1.7, -.3 + i * .1], [.05, 1.95 + i * .03, -.25 + i * .09], [.3, 1.9, -.12 + i * .07]], .02, rubber, H, 10);

    // ---- 運転室 ----
    const cab = this.cab = new THREE.Group(); cab.position.set(.66, 1.3, -.84); H.add(cab);
    EX([[-.78, 0], [.8, 0], [.8, .42], [.74, .5], [-.78, .5]], .98, paint, cab, .035); EX([[-.8, 1.62], [.42, 1.62], [.5, 1.68], [.44, 1.78], [-.74, 1.78], [-.8, 1.72]], 1.0, paint, cab, .035);
    EX([[-.72, .5], [.72, .5], [.6, 1.3], [.4, 1.63], [-.72, 1.63]], .86, glass, cab, .01).castShadow = false;
    for (const s of [-1, 1]) { const z = s * .455; const bar = (x1, y1, x2, y2, w = .075) => { const l = Math.hypot(x2 - x1, y2 - y1), o = V(l, w, .07, paint, (x1 + x2) / 2, (y1 + y2) / 2, z, cab, .012); o.rotation.z = Math.atan2(y2 - y1, x2 - x1); }; bar(.76, .46, .63, 1.32); bar(.63, 1.3, .42, 1.66); bar(-.74, .46, -.74, 1.66, .12); bar(-.08, .5, -.08, 1.63, .06); bar(-.74, .52, .74, .52, .05); }
    V(.05, .05, .9, paint, .755, .49, 0, cab, .01); V(.05, .05, .9, dark, .63, 1.31, 0, cab, .01);
    V(.66, .46, .015, paint, -.4, .28, -.497, cab, .008); V(.025, .28, .05, dark, -.12, .72, -.505, cab, .008); tube([[.72, .1, -.52], [.72, .75, -.56], [.6, 1.2, -.54]], .018, dark, cab, 14, .2);   // 扉と手すり
    tube([[.77, .62, .1], [.7, .95, -.05], [.645, 1.25, -.2]], .012, dark, cab, 8); V(.02, .5, .025, dark, .74, .8, -.18, cab, .004);   // ワイパー
    V(.42, .1, .46, seat, -.3, .72, 0, cab, .04); { const o = V(.12, .62, .44, seat, -.52, 1.04, 0, cab, .05); o.rotation.z = .12; } for (const z of [-.3, .3]) { V(.36, .16, .12, dark, -.12, .72, z, cab); CY(.015, .02, .2, dark, .03, .88, z, cab, 'y', 8); CY(.028, .022, .07, seat, .03, 1.0, z, cab, 'y', 8); }
    { V(.24, .4, .36, vest, -.36, 1.0, 0, cab, .08); CY(.085, .09, .16, new THREE.MeshStandardMaterial({ color: 0xa9785a, roughness: .8 }), -.34, 1.28, 0, cab, 'y', 12); const g = new THREE.SphereGeometry(.13, 18, 10, 0, 6.3, 0, 1.7); add(g, helm, -.34, 1.33, 0, cab); CY(.15, .15, .015, helm, -.32, 1.33, 0, cab, 'y', 18); for (const z of [-.24, .24]) { const o = V(.4, .09, .09, vest, -.16, .98, z, cab, .03); o.rotation.z = -.35; } }
    for (const z of [-.32, .32]) { V(.1, .11, .17, dark, .44, 1.85, z, cab, .02); V(.015, .08, .13, lamp, .495, 1.85, z, cab, .004); } V(.4, .06, .4, dark, -.3, 1.81, 0, cab); this.beacon = CY(.06, .07, .13, red, -.62, 1.86, .3, cab, 'y', 14); CY(.075, .08, .03, dark, -.62, 1.79, .3, cab, 'y', 14);
    { tube([[.72, .95, -.52], [.86, 1.05, -.72], [.86, 1.22, -.74]], .014, dark, cab, 8); V(.03, .26, .17, dark, .87, 1.2, -.76, cab, .012); }  // ミラー

    // ---- ブーム（箱桁。側板・当て板・ピン・配管）----
    const B = this.boom = new THREE.Group(); H.add(B); B.position.set(FOOT.x, FOOT.y, 0);
    EX([[-.22, -.16], [.1, -.24], [1.2, .02], [2.3, .42], [3.0, .4], [4.2, .1], [L1 + .1, -.2], [L1 + .24, 0], [L1 + .06, .2], [4.2, .56], [2.95, 1.02], [2.2, 1.0], [1.1, .52], [0, .22], [-.22, .16]], .54, paint, B, .03);
    for (const s of [-1, 1]) {
      EX([[1.95, .42], [2.35, .52], [2.9, .5], [3.0, .8], [2.7, .92], [2.2, .88], [1.9, .66]], .03, paint, B, .006, s * .285); EX([[-.2, -.14], [.35, -.12], [.6, .16], [.0, .2], [-.2, .14]], .05, paint, B, .008, s * .29); EX([[4.75, -.06], [L1 + .12, -.17], [L1 + .2, 0], [L1 + .04, .17], [4.8, .28]], .04, paint, B, .008, s * .285);
      CY(.17, .17, .06, dark, 2.45, .68, s * .32, B, 'z', 18); CY(.1, .1, .08, steel, 2.45, .68, s * .335, B, 'z', 14); CY(.16, .16, .05, dark, L1, 0, s * .33, B, 'z', 18); for (let i = 0; i < 5; i++) { const a = i / 5 * 6.28; bolt(L1 + Math.cos(a) * .1, Math.sin(a) * .1, s * .36, B, 'z', .018); }
      tag(1.15, .33, decal, 3.72, .5, s * .287, s < 0 ? Math.PI : 0, B, s < 0 ? .235 : -.235);
      tube([[.2, .1, s * .315], [1.2, .34, s * .315], [2.0, .72, s * .315], [2.4, .84, s * .315]], .024, steel, B, 18);
    }
    CY(.18, .18, .78, steel, 0, 0, 0, B, 'z', 18); CY(.1, .1, .5, steel, 2.75, 1.16, 0, B, 'z', 14); for (const s of [-1, 1]) EX([[2.5, .95], [3.0, .95], [2.86, 1.26], [2.64, 1.26]], .06, paint, B, .01, s * .16);
    for (const z of [-.2, -.14, .14, .2]) tube([[.05, .3, z], [1.1, .58, z], [2.15, 1.04, z], [3.0, 1.05, z], [4.2, .6, z], [4.95, .32, z]], .021, z < 0 ? steel : rubber, B, 34);
    for (const [x, y, a] of [[.9, .5, .3], [1.8, .87, .4], [3.4, .92, -.33], [4.3, .57, -.33]]) { const o = V(.07, .05, .5, dark, x, y, 0, B, .01); o.rotation.z = a; }
    for (let i = 0; i < 2; i++) tube([[4.9, .32, -.16 + i * .32], [5.5, .62, -.18 + i * .36], [5.75, .2, -.16 + i * .32], [5.55, -.25, -.14 + i * .28]], .024, rubber, B, 16);
    { V(.12, .1, .16, dark, 2.3, .34, .2, B); const o = V(.02, .07, .12, lamp, 2.36, .34, .2, B, .004); }

    // ---- アーム ----
    const A = this.arm = new THREE.Group(); H.add(A);
    EX([[-.78, .1], [-.6, -.04], [0, -.24], [.6, -.24], [L2 + .02, -.13], [L2 + .15, 0], [L2 + .02, .14], [1.0, .34], [.2, .42], [-.6, .36], [-.8, .28]], .4, paint, A, .025);
    for (const s of [-1, 1]) { EX([[-.3, -.1], [.3, -.2], [.55, .05], [.2, .3], [-.3, .28]], .03, paint, A, .006, s * .212); EX([[L2 - .75, -.12], [L2 + .1, -.1], [L2 + .1, .1], [L2 - .7, .18]], .03, paint, A, .006, s * .21); for (const [x, y] of [[-.66, .21], [L2 - .55, .08]]) { CY(.09, .09, .05, dark, x, y, s * .235, A, 'z', 14); } }
    CY(.12, .12, .62, steel, L2, 0, 0, A, 'z', 16); CY(.08, .08, .52, steel, -.66, .2, 0, A, 'z', 14); for (const s of [-1, 1]) EX([[.38, .3], [.72, .26], [.62, .62], [.48, .62]], .05, paint, A, .01, s * .12);
    for (const z of [-.1, .1]) tube([[.1, .46, z], [.9, .4, z], [1.6, .3, z]], .02, steel, A, 12);

    // ---- バケット（厚板、補強、サイドカッター、爪）----
    const K = this.bucket = new THREE.Group(); H.add(K);
    const P = BUCKET.pts, W = BUCKET.hw * 2;
    { const s = new THREE.Shape([...P, ...P.slice().reverse().map((p, i, a) => { const k = P.length - 1 - i, n1 = [BUCKET.nx[Math.max(0, k - 1)], BUCKET.ny[Math.max(0, k - 1)]], n2 = [BUCKET.nx[Math.min(P.length - 2, k)], BUCKET.ny[Math.min(P.length - 2, k)]], m = [n1[0] + n2[0], n1[1] + n2[1]], l = Math.hypot(...m); return [p[0] - m[0] / l * .07, p[1] - m[1] / l * .07]; })].map(q => new THREE.Vector2(q[0], q[1]))); const g = new THREE.ExtrudeGeometry(s, { depth: W, bevelEnabled: false }); g.translate(0, 0, -W / 2); add(g, worn, 0, 0, 0, K); }
    for (const s of [-1, 1]) { EX(P, .06, worn, K, .008, s * (BUCKET.hw + .02)); EX([[-.45, -1.95], [-.18, -1.9], [.1, -.2], [-.06, -.1], [-.2, -1.1]], .07, steel, K, .012, s * (BUCKET.hw + .06)); }
    for (let k = 1; k < 4; k++) for (const z of [-1.0, -.35, .35, 1.0]) { const o = V(BUCKET.len[k] * .96, .05, .1, steel, (P[k][0] + P[k + 1][0]) / 2 - BUCKET.nx[k] * .1, (P[k][1] + P[k + 1][1]) / 2 - BUCKET.ny[k] * .1, z, K, .012); o.rotation.z = Math.atan2(BUCKET.ty[k], BUCKET.tx[k]); }
    const ta = Math.atan2(P[5][1] - P[4][1], P[5][0] - P[4][0]), edge = V(.3, .07, W + .12, steel, P[5][0] + .1, P[5][1] - .0, 0, K, .015); edge.rotation.z = ta;
    for (let i = 0; i < 7; i++) { const z = -W / 2 + .12 + i * (W - .24) / 6, g = new THREE.Group(); g.position.set(P[5][0] - .02, P[5][1] - .015, z); g.rotation.z = ta; K.add(g); V(.24, .13, .17, dark, .02, 0, 0, g, .025); const c = new THREE.CylinderGeometry(.03, .1, .34, 4, 1); c.rotateY(Math.PI / 4); c.rotateZ(-Math.PI / 2); c.scale(1, .75, 1); add(c, steel, .24, 0, 0, g); }
    for (const s of [-1, 1]) for (const t of [.22, .33]) EX([[-.15, -.02], [.66, -.02], [.6, .3], [.4, .36], [.1, .16], [-.15, .15]], .05, dark, K, .01, s * t);
    CY(.09, .09, .86, steel, 0, 0, 0, K, 'z', 16); CY(.08, .08, .86, steel, .46, .24, 0, K, 'z', 14); V(.7, .06, .9, worn, .3, .02, 0, K);

    // ---- 油圧シリンダー ----
    const cyl = (r) => {
      const g = new THREE.Group(); H.add(g); const c = (a, h) => { const q = new THREE.CylinderGeometry(a, a, h, 18); q.rotateZ(Math.PI / 2); q.translate(.5 * h, 0, 0); return q; };
      const barrel = add(c(r, 1), dark, 0, 0, 0, g), rod = add(c(r * .56, 1), chrome, 0, 0, 0, g), cap = CY(r * 1.2, r * 1.2, .11, dark, 0, 0, 0, g, 'x', 18), pipe = CY(.016, .016, 1, steel, .5, r * 1.35, 0, g, 'x', 6); const e1 = CY(r * 1.05, r * 1.05, r * 2.1, steel, 0, 0, 0, g, 'z', 14), e2 = CY(r, r, r * 2, steel, 0, 0, 0, g, 'z', 14);
      return { g, barrel, rod, cap, e1, e2, pipe };
    };
    this.cBoom = [cyl(.105), cyl(.105)]; this.cArm = cyl(.115); this.cBucket = cyl(.095);
    this.link1 = V(1, .09, .07, dark, 0, 0, 0, H, .01); this.link2 = V(1, .12, .34, dark, 0, 0, 0, H, .012);
    const cy = [...this.cBoom, this.cArm, this.cBucket].map(c => c.g); this.root.updateMatrixWorld(true);
    this.root.attach(this.beacon); mergeStatic(U, [this.shoes]); mergeStatic(A); mergeStatic(B); mergeStatic(K); mergeStatic(H, [B, A, K, ...cy, this.link1, this.link2]); H.attach(this.beacon);
  }

  setCyl(c, x1, y1, x2, y2, z, blen) {
    const l = Math.hypot(x2 - x1, y2 - y1);
    c.g.position.set(x1, y1, z); c.g.rotation.z = Math.atan2(y2 - y1, x2 - x1);
    c.barrel.scale.x = blen; c.pipe.scale.y = 1; c.pipe.scale.x = blen * .8; c.pipe.position.x = blen * .5; c.cap.position.x = blen; c.rod.position.x = blen - .1; c.rod.scale.x = Math.max(.05, l - blen + .1); c.e2.position.x = l;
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
// 角を45度に落とした箱
export function chamfer(w, h, d, r) {
  const x = w / 2, y = h / 2, z = d / 2, a = x - r, b = y - r, c = z - r, P = [], I = [];
  const q = (...v) => { const k = P.length / 3; for (const p of v) P.push(...p); I.push(k, k + 1, k + 2); if (v.length > 3) I.push(k, k + 2, k + 3); };
  q([x, -b, c], [x, -b, -c], [x, b, -c], [x, b, c]); q([-x, -b, -c], [-x, -b, c], [-x, b, c], [-x, b, -c]); q([-a, y, c], [a, y, c], [a, y, -c], [-a, y, -c]); q([-a, -y, -c], [a, -y, -c], [a, -y, c], [-a, -y, c]); q([-a, -b, z], [a, -b, z], [a, b, z], [-a, b, z]); q([a, -b, -z], [-a, -b, -z], [-a, b, -z], [a, b, -z]);
  for (const s of [1, -1]) for (const t of [1, -1]) {
    const f = s * t > 0, o = (...v) => q(...(f ? v : v.reverse()));
    o([s * x, t * b, -c], [s * a, t * y, -c], [s * a, t * y, c], [s * x, t * b, c]); o([s * a, t * b, z], [s * x, t * b, c], [s * a, t * y, c].map((v, i) => v)); 
    q(...(f ? [[-a, s * y, t * c], [-a, s * b, t * z], [a, s * b, t * z], [a, s * y, t * c]] : [[a, s * y, t * c], [a, s * b, t * z], [-a, s * b, t * z], [-a, s * y, t * c]]));
    q(...(f ? [[s * a, -b, t * z], [s * x, -b, t * c], [s * x, b, t * c], [s * a, b, t * z]] : [[s * x, -b, t * c], [s * a, -b, t * z], [s * a, b, t * z], [s * x, b, t * c]]));
    q(...(f ? [[s * a, t * b, -z], [s * a, t * y, -c], [s * x, t * b, -c]] : [[s * a, t * b, -z], [s * x, t * b, -c], [s * a, t * y, -c]]));
  }
  for (let i = 0; i < I.length; i += 3) {   // 向きをそろえる（中心から外向き）
    const [A, B, C] = [I[i] * 3, I[i + 1] * 3, I[i + 2] * 3], e = k => P[B + k] - P[A + k], f = k => P[C + k] - P[A + k];
    const n = (e(1) * f(2) - e(2) * f(1)) * (P[A] + P[B] + P[C]) + (e(2) * f(0) - e(0) * f(2)) * (P[A + 1] + P[B + 1] + P[C + 1]) + (e(0) * f(1) - e(1) * f(0)) * (P[A + 2] + P[B + 2] + P[C + 2]);
    if (n < 0) { const t = I[i + 1]; I[i + 1] = I[i + 2]; I[i + 2] = t; }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals();
  const n = g.attributes.normal, uv = []; for (let i = 0; i < n.count; i++) { const X = Math.abs(n.getX(i)), Y = Math.abs(n.getY(i)), Z = Math.abs(n.getZ(i)), p = [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], [a1, a2] = X > Y && X > Z ? [2, 1] : Y > Z ? [0, 2] : [0, 1], sw = [w, h, d][a1] < [w, h, d][a2]; uv.push(p[sw ? a2 : a1] * .55, p[sw ? a1 : a2] / [w, h, d][sw ? a1 : a2] + .5); }
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); return g;
}
function shoeGeo() {   // 三本突起の履板
  const L = []; const b = (w, h, d, x, y, z) => { const g = chamfer(w, h, d, .008); g.translate(x, y, z); L.push(g); };
  b(.205, .035, .62, 0, 0, 0); for (const x of [-.07, .0, .07]) b(.022, .045, .62, x, .035, 0); b(.13, .07, .07, 0, -.045, .1); b(.13, .07, .07, 0, -.045, -.1);
  const P = [], N = [], I = []; let k = 0; for (const g of L) { P.push(...g.attributes.position.array); N.push(...g.attributes.normal.array); for (const i of g.index.array) I.push(i + k); k += g.attributes.position.count; }
  const r = new THREE.BufferGeometry(); r.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); r.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); r.setIndex(I); return r;
}
