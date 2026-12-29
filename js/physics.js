// 瓦礫専用の粒状物理。1個の瓦礫を球として扱い、位置ベース(PBD)で押し合い・摩擦・積み上がりを解く。
// 止まった瓦礫は眠らせ、動いているものだけを計算する。

export const S = 0.6;                       // 建物セルの一辺(m)
export const NX = 80, NY = 28, NZ = 80;     // セル格子
export const OX = -24, OZ = -24;            // 格子の原点
export const LIMIT = 20.4;                  // 仮囲いの内側

const G = 0.72, GX = 68, GZ = 68, GY = 22;  // 近傍探索用の格子
const GO = -24.5;
const MAXPAIR = 90000;

// バケットの断面(基準姿勢: 口が重機側 -u を向く)。右回りの凸多角形で、最後の辺(刃先→付け根)が口。
export const BUCKET = {
  pts: [[0, 0.11], [0.63, 0.05], [1.21, -0.46], [1.3, -1.12], [0.84, -1.65], [-0.36, -1.87]],
  hw: 1.32,
  cx: 0.48, cy: -0.89, rad: 1.43,
};
{
  const p = BUCKET.pts, n = p.length;
  BUCKET.n = n;
  BUCKET.nx = []; BUCKET.ny = []; BUCKET.len = []; BUCKET.tx = []; BUCKET.ty = [];
  for (let k = 0; k < n; k++) {
    const a = p[k], b = p[(k + 1) % n];
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy);
    BUCKET.tx.push(dx / l); BUCKET.ty.push(dy / l); BUCKET.len.push(l);
    BUCKET.nx.push(dy / l); BUCKET.ny.push(-dx / l);   // 右回りなので右手側が内側
  }
}

export function makePose() {
  return { x: 0, y: 5, z: 0, yaw: 0, c: 0, dx: 1, dz: 0, sx: 0, sz: 1, cc: 1, sc: 0 };
}
export function finishPose(P) {
  P.dx = Math.cos(P.yaw); P.dz = -Math.sin(P.yaw);
  P.sx = Math.sin(P.yaw); P.sz = Math.cos(P.yaw);
  P.cc = Math.cos(P.c); P.sc = Math.sin(P.c);
  return P;
}
export function copyPose(a, b) {
  a.x = b.x; a.y = b.y; a.z = b.z; a.yaw = b.yaw; a.c = b.c;
  return finishPose(a);
}

export class Debris {
  constructor(max) {
    this.max = max;
    const f = () => new Float32Array(max);
    this.x = f(); this.y = f(); this.z = f();
    this.ox = f(); this.oy = f(); this.oz = f();
    this.vx = f(); this.vy = f(); this.vz = f();
    this.wx = f(); this.wy = f(); this.wz = f();
    this.qx = f(); this.qy = f(); this.qz = f(); this.qw = f();
    this.r = f(); this.im = f(); this.mass = f(); this.value = f();
    this.shape = new Uint8Array(max); this.slot = new Int32Array(max);
    this.alive = new Uint8Array(max); this.awake = new Uint8Array(max);
    this.still = new Uint8Array(max); this.inB = new Uint8Array(max);
    this.touch = new Uint8Array(max); this.fresh = new Uint8Array(max);
    this.dirty = new Uint8Array(max);
    this.hi = 0; this.count = 0; this.free = [];
    this.pa = new Int32Array(MAXPAIR); this.pb = new Int32Array(MAXPAIR); this.np = 0;
    this.cellStart = new Int32Array(GX * GY * GZ + 1);
    this.cellItems = new Int32Array(max);
    this.cellOf = new Int32Array(max);
    this.act = new Int32Array(max); this.na = 0;
    this.eaten = [];
    // 1/60秒ごとの統計（音や重さに使う）
    this.stat = { bucketTouch: 0, bucketMove: 0, impact: 0, impactX: 0, impactZ: 0, impactY: 0, impactMass: 0, moving: 0 };
    // 瓦礫の高さ（崩落する塊がどこで砕けるかに使う）
    this.H = 60; this.HS = 0.8; this.height = new Float32Array(this.H * this.H);
    this.P = makePose(); this.Q = makePose();
  }

  clear() {
    this.alive.fill(0); this.awake.fill(0); this.hi = 0; this.count = 0; this.free.length = 0;
    this.eaten.length = 0; this.height.fill(0); this.np = 0; this.na = 0;
  }

  spawn(shape, r, x, y, z, vx, vy, vz, mass, value) {
    let i;
    if (this.free.length) i = this.free.pop();
    else if (this.hi < this.max) i = this.hi++;
    else return -1;
    this.alive[i] = 1; this.awake[i] = 1; this.still[i] = 0; this.inB[i] = 0; this.touch[i] = 0; this.fresh[i] = 40;
    this.shape[i] = shape; this.r[i] = r; this.im[i] = 0.04 / (r * r);
    this.x[i] = this.ox[i] = x; this.y[i] = this.oy[i] = Math.max(r, y); this.z[i] = this.oz[i] = z;
    this.vx[i] = vx; this.vy[i] = vy; this.vz[i] = vz;
    this.wx[i] = (Math.random() - .5) * 12; this.wy[i] = (Math.random() - .5) * 8; this.wz[i] = (Math.random() - .5) * 12;
    let a = Math.random() * 2 - 1, b = Math.random() * 2 - 1, c = Math.random() * 2 - 1, d = Math.random() * 2 - 1;
    const l = Math.hypot(a, b, c, d) || 1;
    this.qx[i] = a / l; this.qy[i] = b / l; this.qz[i] = c / l; this.qw[i] = d / l;
    this.mass[i] = mass; this.value[i] = value; this.dirty[i] = 1;
    this.count++;
    return i;
  }

  remove(i) {
    if (!this.alive[i]) return;
    this.alive[i] = 0; this.awake[i] = 0; this.inB[i] = 0; this.free.push(i); this.count--;
  }

  wake(i) { if (!this.awake[i]) { this.awake[i] = 1; this.still[i] = 0; } }

  wakeRegion(x, y, z, R) {
    const R2 = R * R;
    for (let i = 0; i < this.hi; i++) {
      if (!this.alive[i] || this.awake[i]) continue;
      const dx = this.x[i] - x, dy = this.y[i] - y, dz = this.z[i] - z;
      if (dx * dx + dy * dy + dz * dz < R2) this.wake(i);
    }
  }

  updateHeight() {
    const h = this.height, H = this.H, s = this.HS;
    h.fill(0);
    for (let i = 0; i < this.hi; i++) {
      if (!this.alive[i] || this.fresh[i] > 0 || Math.abs(this.vy[i]) > 1.5) continue;
      const a = ((this.x[i] + 24) / s) | 0, b = ((this.z[i] + 24) / s) | 0;
      if (a < 0 || b < 0 || a >= H || b >= H) continue;
      const t = this.y[i] + this.r[i] * .4;
      if (t > h[a + b * H]) h[a + b * H] = t;
    }
  }
  heightAt(x, z) {
    const a = ((x + 24) / this.HS) | 0, b = ((z + 24) / this.HS) | 0;
    if (a < 0 || b < 0 || a >= this.H || b >= this.H) return 0;
    return this.height[a + b * this.H];
  }

  buildGrid() {
    const { x, y, z, alive, cellStart, cellItems, cellOf, hi } = this;
    cellStart.fill(0);
    for (let i = 0; i < hi; i++) {
      if (!alive[i]) continue;
      let a = ((x[i] - GO) / G) | 0, b = (y[i] / G) | 0, c = ((z[i] - GO) / G) | 0;
      a = a < 0 ? 0 : a >= GX ? GX - 1 : a; b = b < 0 ? 0 : b >= GY ? GY - 1 : b; c = c < 0 ? 0 : c >= GZ ? GZ - 1 : c;
      const k = a + GX * (c + GZ * b);
      cellOf[i] = k; cellStart[k]++;
    }
    let sum = 0;
    for (let k = 0; k <= GX * GY * GZ; k++) { const n = cellStart[k]; sum += n; cellStart[k] = sum; }
    for (let i = hi - 1; i >= 0; i--) if (alive[i]) cellItems[--cellStart[cellOf[i]]] = i;
  }

  findPairs() {
    const { x, y, z, r, awake, alive, vx, vy, vz, cellStart, cellItems, cellOf, act, pa, pb } = this;
    let np = 0, na = 0;
    for (let i = 0; i < this.hi; i++) if (alive[i] && awake[i]) act[na++] = i;
    // 走査中に起こした瓦礫も対象にするため na は増えうる
    for (let q = 0; q < na; q++) {
      const i = act[q], k = cellOf[i];
      const a = k % GX, bc = (k / GX) | 0, c = bc % GZ, b = (bc / GZ) | 0;
      const xi = x[i], yi = y[i], zi = z[i], ri = r[i];
      const sp = vx[i] * vx[i] + vy[i] * vy[i] + vz[i] * vz[i];
      const a0 = a > 0 ? a - 1 : 0, a1 = a < GX - 1 ? a + 1 : a;
      const b0 = b > 0 ? b - 1 : 0, b1 = b < GY - 1 ? b + 1 : b;
      const c0 = c > 0 ? c - 1 : 0, c1 = c < GZ - 1 ? c + 1 : c;
      for (let bb = b0; bb <= b1; bb++) for (let cc = c0; cc <= c1; cc++) {
        const base = GX * (cc + GZ * bb);
        const e = cellStart[base + a1 + 1];
        for (let m = cellStart[base + a0]; m < e; m++) {
          const j = cellItems[m];
          if (j === i) continue;
          const wj = awake[j];
          if (wj && j < i) continue;
          const dx = x[j] - xi, dy = y[j] - yi, dz = z[j] - zi, sum = ri + r[j] + 0.05;
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 >= sum * sum) continue;
          if (!wj && sp > 0.2) {
            const t = sum - 0.035;
            if (d2 < t * t) { awake[j] = 1; this.still[j] = 0; act[na++] = j; }
          }
          if (np < MAXPAIR) { pa[np] = i; pb[np++] = j; }
        }
      }
    }
    this.np = np; this.na = na;
  }

  solvePairs(mu) {
    const { x, y, z, ox, oy, oz, r, im, awake, pa, pb, np, touch } = this;
    for (let q = 0; q < np; q++) {
      const i = pa[q], j = pb[q];
      let dx = x[i] - x[j], dy = y[i] - y[j], dz = z[i] - z[j];
      const sum = r[i] + r[j], d2 = dx * dx + dy * dy + dz * dz;
      if (d2 >= sum * sum || d2 < 1e-9) continue;
      const d = Math.sqrt(d2), pen = sum - d;
      dx /= d; dy /= d; dz /= d;
      // 上にある方を軽く扱うと、山が安定して積み上がる
      let wi = im[i], wj = awake[j] ? im[j] : 0;
      if (dy > 0) wi *= 1 + 2 * dy; else wj *= 1 - 2 * dy;
      const w = wi + wj;
      const c = (pen > 0.07 ? 0.07 : pen) * 0.92 / w;
      const ci = c * wi, cj = c * wj;
      x[i] += dx * ci; y[i] += dy * ci; z[i] += dz * ci;
      x[j] -= dx * cj; y[j] -= dy * cj; z[j] -= dz * cj;
      let tx = (x[i] - ox[i]) - (x[j] - ox[j]), ty = (y[i] - oy[i]) - (y[j] - oy[j]), tz = (z[i] - oz[i]) - (z[j] - oz[j]);
      const tn = tx * dx + ty * dy + tz * dz;
      tx -= dx * tn; ty -= dy * tn; tz -= dz * tn;
      const tl = Math.sqrt(tx * tx + ty * ty + tz * tz);
      if (tl > 1e-7) {
        const lim = mu * (pen + 0.0009);
        const f = (tl <= lim ? 1 : lim / tl) / w;
        const fi = f * wi, fj = f * wj;
        x[i] -= tx * fi; y[i] -= ty * fi; z[i] -= tz * fi;
        x[j] += tx * fj; y[j] += ty * fj; z[j] += tz * fj;
      }
      touch[i] = 1; touch[j] = 1;
    }
  }

  // バケット(凹形の容器)との衝突。中に入った瓦礫は inB で記憶し、壁を通り抜けないようにする。
  bucket(i, P, Q) {
    const B = BUCKET, r = this.r[i];
    const rx = this.x[i] - P.x, ry = this.y[i] - P.y, rz = this.z[i] - P.z;
    const a = rx * P.dx + rz * P.dz, w = rx * P.sx + rz * P.sz;
    const u = a * P.cc - ry * P.sc, v = a * P.sc + ry * P.cc;
    const hu = u - B.cx, hv = v - B.cy, R = B.rad + r;
    const n = B.n, m = n - 1;
    if (hu * hu + hv * hv > R * R || w > B.hw + r || w < -B.hw - r) { this.inB[i] = 0; if (P.c > 0.9) this.heap(i, P, Q, u, v, w); return; }
    let inside = true, minW = 1e9, minK = 0;
    for (let k = 0; k < m; k++) {
      const p = B.pts[k], d = (u - p[0]) * B.nx[k] + (v - p[1]) * B.ny[k];
      if (d < 0) inside = false;
      if (d < minW) { minW = d; minK = k; }
    }
    const pm = B.pts[m], dm = (u - pm[0]) * B.nx[m] + (v - pm[1]) * B.ny[m];
    const ds = B.hw - Math.abs(w);
    let du = 0, dv = 0, dw = 0, mu = 0.35;

    if (this.inB[i]) {
      if (dm < -0.02) this.inB[i] = 0;
      else {
        for (let k = 0; k < m; k++) {
          const p = B.pts[k], d = (u + du - p[0]) * B.nx[k] + (v + dv - p[1]) * B.ny[k];
          if (d < r) { du += B.nx[k] * (r - d); dv += B.ny[k] * (r - d); }
        }
        if (ds < r) dw = -Math.sign(w) * (r - ds);
        mu = P.c < -0.1 ? 0.03 : 0.9;      // あける時は滑り落ちる
      }
    }
    if (!this.inB[i]) {
      if (inside && dm >= 0 && ds > 0) {
        if (dm <= minW + 0.05 && dm <= ds + 0.05) { this.inB[i] = 1; this.stat.bucketTouch++; return; }
        if (ds < minW) dw = Math.sign(w) * (ds + r);
        else { du = -B.nx[minK] * (minW + r); dv = -B.ny[minK] * (minW + r); }
      } else {
        // 断面の最近点
        let cu = u, cv = v, best = 1e9, bk = 0, bt = 0;
        const inPoly = inside && dm >= 0;
        if (!inPoly) {
          for (let k = 0; k < n; k++) {
            const p = B.pts[k];
            let t = (u - p[0]) * B.tx[k] + (v - p[1]) * B.ty[k];
            t = t < 0 ? 0 : t > B.len[k] ? B.len[k] : t;
            const qu = p[0] + B.tx[k] * t, qv = p[1] + B.ty[k] * t;
            const d2 = (u - qu) * (u - qu) + (v - qv) * (v - qv);
            if (d2 < best) { best = d2; cu = qu; cv = qv; bk = k; bt = t; }
          }
          if (bk === m && bt > 0.04 && bt < B.len[m] - 0.04 && ds > -r * .3) { if (P.c > 0.9) this.heap(i, P, Q, u, v, w); return; }   // 口から入ってくる
        }
        const cw = w > B.hw ? B.hw : w < -B.hw ? -B.hw : w;
        const eu = u - cu, ev = v - cv, ew = w - cw;
        const l2 = eu * eu + ev * ev + ew * ew;
        if (l2 >= r * r || l2 < 1e-10) return;
        const l = Math.sqrt(l2), s = (r - l) / l;
        du = eu * s; dv = ev * s; dw = ew * s;
      }
    }
    let pen = Math.sqrt(du * du + dv * dv + dw * dw);
    const cap = 0.2;
    if (pen > cap) { const s = cap / pen; du *= s; dv *= s; dw *= s; pen = cap; }
    if (pen > 0) {
      const wa = du * P.cc + dv * P.sc; let wb = -du * P.sc + dv * P.cc;
      let ex = 0, ez = 0;
      // 真下に挟まったら横へ逃がす
      if (wb < -0.6 * pen && this.y[i] < r + 0.12) {
        const o = a - (B.cx * P.cc + B.cy * P.sc) >= 0 ? 0.05 : -0.05;
        ex = P.dx * o; ez = P.dz * o; wb = 0;
      }
      this.x[i] += wa * P.dx + dw * P.sx + ex; this.y[i] += wb; this.z[i] += wa * P.dz + dw * P.sz + ez;
      this.touch[i] = 1; this.stat.bucketTouch++;
    }
    // 接触面の動きに引きずられる
    if (pen > 0 || this.inB[i]) {
      const a0 = u * Q.cc + v * Q.sc, b0 = -u * Q.sc + v * Q.cc;
      const qx = Q.x + a0 * Q.dx + w * Q.sx, qy = Q.y + b0, qz = Q.z + a0 * Q.dz + w * Q.sz;
      const bx = P.x + a * P.dx + w * P.sx - qx, by = P.y + ry - qy, bz = P.z + a * P.dz + w * P.sz - qz;
      let tx = this.x[i] - this.ox[i] - bx, ty = this.y[i] - this.oy[i] - by, tz = this.z[i] - this.oz[i] - bz;
      let k;
      if (this.inB[i] && P.c > 0.7) k = 0.6;      // 抱えている間は一緒に動く（重さで少し遅れる）
      else {
        if (!pen) return;
        const l = Math.sqrt(tx * tx + ty * ty + tz * tz);
        k = l > 1e-6 ? Math.min(1, mu * pen / l) : 0;
      }
      this.x[i] -= tx * k; this.z[i] -= tz * k; if (ty > 0) this.y[i] -= ty * k * .5;
    }
  }

  // 縁より上に山盛りになった分も、旋回で振り落とされにくくする
  heap(i, P, Q, u, v, w) {
    const B = BUCKET, m = B.n - 1, p = B.pts[m], d = (u - p[0]) * B.nx[m] + (v - p[1]) * B.ny[m], t = (u - p[0]) * B.tx[m] + (v - p[1]) * B.ty[m];
    if (d > 0 || d < -0.7 || t < .05 || t > B.len[m] - .05 || w > B.hw - .05 || w < .05 - B.hw || !this.touch[i]) return;
    const a0 = u * Q.cc + v * Q.sc, b0 = -u * Q.sc + v * Q.cc, a = u * P.cc + v * P.sc, k = 0.55;
    const bx = P.x + a * P.dx + w * P.sx - Q.x - a0 * Q.dx - w * Q.sx, bz = P.z + a * P.dz + w * P.sz - Q.z - a0 * Q.dz - w * Q.sz;
    this.x[i] -= (this.x[i] - this.ox[i] - bx) * k; this.z[i] -= (this.z[i] - this.oz[i] - bz) * k;
  }

  // 1フレーム(1/60秒)進める
  step(env) {
    const { x, y, z, ox, oy, oz, vx, vy, vz, r, act, awake, touch, still, fresh } = this;
    const st = this.stat;
    st.bucketTouch = 0; st.bucketMove = 0; st.impact = 0; st.impactMass = 0; st.moving = 0;
    const SUB = 2, h = 1 / 60 / SUB, B1 = env.bucket, B0 = env.bucketPrev;

    // 動くバケットの近くは必ず起こす
    const bmove = Math.abs(B1.x - B0.x) + Math.abs(B1.y - B0.y) + Math.abs(B1.z - B0.z) + Math.abs(B1.c - B0.c) + Math.abs(B1.yaw - B0.yaw);
    const cmove = env.chassis.moving;
    if (bmove > 0.002 || cmove) {
      const bx = B1.x, by = B1.y - .8, bz = B1.z, ch = env.chassis;
      for (let i = 0; i < this.hi; i++) {
        if (!this.alive[i] || awake[i]) continue;
        if (bmove > 0.002) {
          const dx = x[i] - bx, dy = y[i] - by, dz = z[i] - bz;
          if (dx * dx + dy * dy + dz * dz < 5.6) { this.wake(i); continue; }
        }
        if (cmove) {
          const dx = x[i] - ch.x, dz = z[i] - ch.z;
          if (dx * dx + dz * dz < 10.5) this.wake(i);
        }
      }
    }
    this.buildGrid();
    this.findPairs();
    const na = this.na;

    for (let s = 0; s < SUB; s++) {
      const P = this.P, Q = this.Q, t0 = s / SUB, t1 = (s + 1) / SUB;
      lerpPose(Q, B0, B1, t0); lerpPose(P, B0, B1, t1);
      for (let q = 0; q < na; q++) {
        const i = act[q];
        vy[i] -= 11.5 * h;
        ox[i] = x[i]; oy[i] = y[i]; oz[i] = z[i];
        x[i] += vx[i] * h; y[i] += vy[i] * h; z[i] += vz[i] * h;
        touch[i] = 0;
      }
      this.solvePairs(0.8);
      this.solvePairs(0.8);
      const bx = P.x, by = P.y - .3, bz = P.z;
      const inv = 1 / h;
      for (let q = 0; q < na; q++) {
        const i = act[q], ri = r[i];
        // 建物
        env.cells.collide(this, i);
        env.hopper.collide(this, i);
        env.chassis.collide(this, i);
        const dx = x[i] - bx, dy = y[i] - by, dz = z[i] - bz;
        if (dx * dx + dy * dy + dz * dz < 8.2) this.bucket(i, P, Q);
        // 地面
        let bounce = 0;
        if (y[i] < ri) {
          const pen = ri - y[i], pvy = vy[i];
          y[i] = ri; touch[i] = 2;
          const tx = x[i] - ox[i], tz = z[i] - oz[i], tl = Math.sqrt(tx * tx + tz * tz);
          if (tl > 1e-7) {
            const lim = 0.75 * (pen + 0.0009), f = tl <= lim ? 1 : lim / tl;
            x[i] -= tx * f; z[i] -= tz * f;
          }
          if (pvy < -2.2) {
            bounce = -pvy * (0.1 + Math.random() * .16);
            const m = this.mass[i] * -pvy;
            st.impact++; st.impactMass += m;
            if (Math.random() * st.impact < 1) { st.impactX = x[i]; st.impactZ = z[i]; st.impactY = 0; }
          }
        }
        if (x[i] > LIMIT) x[i] = LIMIT; else if (x[i] < -LIMIT) x[i] = -LIMIT;
        if (z[i] > LIMIT) z[i] = LIMIT; else if (z[i] < -LIMIT) z[i] = -LIMIT;

        let ddx = x[i] - ox[i], ddy = y[i] - oy[i], ddz = z[i] - oz[i];
        let l2 = ddx * ddx + ddy * ddy + ddz * ddz;
        if (touch[i] && l2 < 1.7e-6 && !bounce) { x[i] = ox[i]; y[i] = oy[i]; z[i] = oz[i]; ddx = ddy = ddz = 0; l2 = 0; }
        let sx = ddx * inv, sy = ddy * inv, sz = ddz * inv;
        const sp = Math.sqrt(l2) * inv;
        if (sp > 18) { const k = 18 / sp; sx *= k; sy *= k; sz *= k; }
        // 重なりを解いた反動で上へ飛び出すのを抑える
        if (touch[i] && sy > 1.6 && vy[i] < 0.5) sy = 1.6;
        if (fresh[i]) { const hs = sx * sx + sz * sz; if (hs > 9) { const k = 0.93; sx *= k; sz *= k; } }
        vx[i] = sx * .999; vz[i] = sz * .999; vy[i] = sy;
        if (bounce) { vy[i] = bounce; vx[i] += (Math.random() - .5) * bounce * .9; vz[i] += (Math.random() - .5) * bounce * .9; }
      }
    }

    // 回転と眠り
    const { qx, qy, qz, qw, wx, wy, wz, shape, dirty } = this, dt = 1 / 60;
    for (let q = 0; q < na; q++) {
      const i = act[q];
      if (fresh[i]) fresh[i]--;
      dirty[i] = 1;
      const sp2 = vx[i] * vx[i] + vy[i] * vy[i] + vz[i] * vz[i];
      if (sp2 > 0.16) st.moving++;
      if (touch[i]) {
        const k = 0.35, ir = 1 / r[i];
        wx[i] += (vz[i] * ir - wx[i]) * k; wz[i] += (-vx[i] * ir - wz[i]) * k; wy[i] *= 0.85;
        if (shape[i] >= 2 && sp2 < 9) {   // 板・棒は寝かせる
          const X = qx[i], Y = qy[i], Z = qz[i], W = qw[i];
          let ux = 2 * (X * Y - W * Z), uy = 1 - 2 * (X * X + Z * Z), uz = 2 * (Y * Z + W * X);
          if (uy < 0) { ux = -ux; uz = -uz; }
          const g = 5; wx[i] = wx[i] * .5 - uz * g; wz[i] = wz[i] * .5 + ux * g;
        }
      }
      const w2 = wx[i] * wx[i] + wy[i] * wy[i] + wz[i] * wz[i];
      if (w2 > 1e-4) {
        const hx = wx[i] * dt * .5, hy = wy[i] * dt * .5, hz = wz[i] * dt * .5;
        const X = qx[i], Y = qy[i], Z = qz[i], W = qw[i];
        let a = X + hx * W + hy * Z - hz * Y, b = Y + hy * W + hz * X - hx * Z, c = Z + hz * W + hx * Y - hy * X, d = W - hx * X - hy * Y - hz * Z;
        const l = 1 / Math.sqrt(a * a + b * b + c * c + d * d);
        qx[i] = a * l; qy[i] = b * l; qz[i] = c * l; qw[i] = d * l;
      }
      if (sp2 < 0.02 && touch[i]) {
        if (still[i] < 250) still[i]++;
        if (still[i] > 22) { awake[i] = 0; vx[i] = vy[i] = vz[i] = 0; wx[i] = wy[i] = wz[i] = 0; }
      } else if (sp2 > 0.05) still[i] = 0;
    }
  }

  // バケットに載っている量（縁より上に盛られた分も数える）
  load(P) {
    const B = BUCKET, m = B.n - 1, pm = B.pts[m];
    let n = 0, mass = 0, value = 0;
    for (let i = 0; i < this.hi; i++) {
      if (!this.alive[i]) continue;
      if (!this.inB[i]) {
        const rx = this.x[i] - P.x, ry = this.y[i] - P.y, rz = this.z[i] - P.z;
        if (rx * rx + ry * ry + rz * rz > 7.6) continue;
        const w = rx * P.sx + rz * P.sz;
        if (w > B.hw || w < -B.hw) continue;
        const a = rx * P.dx + rz * P.dz, u = a * P.cc - ry * P.sc, v = a * P.sc + ry * P.cc;
        const dm = (u - pm[0]) * B.nx[m] + (v - pm[1]) * B.ny[m], t = (u - pm[0]) * B.tx[m] + (v - pm[1]) * B.ty[m];
        if (dm < -0.75 || dm > 1.5 || t < 0 || t > B.len[m]) continue;
      }
      n++; mass += this.mass[i]; value += this.value[i];
    }
    return { n, mass, value };
  }
}

function lerpPose(o, a, b, t) {
  o.x = a.x + (b.x - a.x) * t; o.y = a.y + (b.y - a.y) * t; o.z = a.z + (b.z - a.z) * t;
  o.yaw = a.yaw + (b.yaw - a.yaw) * t; o.c = a.c + (b.c - a.c) * t;
  finishPose(o);
}
