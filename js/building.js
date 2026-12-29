// 建物。0.6m角のセルの集まりで、壊れると瓦礫になる。
// 支えを失った部分は塊のまま傾いて落ち、地面や瓦礫にぶつかった所から砕けていく。
import { S, NX, NY, NZ, OX, OZ, BUCKET } from './physics.js';

export const T = { WALL: 1, COL: 2, SLAB: 3, BRICK: 4, WIN: 5, ROOF: 6 };
// 壊れにくさ。どれもバケットで削れるが、柱と梁(COL)は鉄筋コンクリートなので2回ほど当てる必要がある
const HP = [0, 3, 8, 3, 2, 0.05, 0.4];
const DIR = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
const idx = (a, b, c) => a + NX * (c + NZ * b);

export class Cells {
  constructor(max) {
    this.max = max; this.grid = new Int32Array(NX * NY * NZ).fill(-1);
    const F = () => new Float32Array(max), U = () => new Uint8Array(max);
    this.gx = U(); this.gy = U(); this.gz = U();
    this.x = F(); this.y = F(); this.z = F();
    this.hx = F(); this.hy = F(); this.hz = F();
    this.type = U(); this.hp = F(); this.state = U(); this.bld = U();
    this.orig = U(); this.open = U(); this.ext = U(); this.tint = F();
    this.cost = new Int16Array(max); this.comp = new Int32Array(max);
    this.reset();
  }
  reset() {
    this.n = 0; this.grid.fill(-1); this.blds = []; this.islands = []; this.dirtyVis = new Set();
    this.decor = new Map(); this.standing = 0; this.t = 0; this.needSolve = new Set(); this.solveT = 0;
  }
  at(a, b, c) { return a < 0 || b < 0 || c < 0 || a >= NX || b >= NY || c >= NZ ? -1 : this.grid[idx(a, b, c)]; }

  add(a, b, c, type, bld, ext = 0, dim = null) {
    const k = idx(a, b, c);
    if (this.grid[k] >= 0 || this.n >= this.max) return this.grid[k];
    const i = this.n++;
    this.grid[k] = i; this.gx[i] = a; this.gy[i] = b; this.gz[i] = c;
    this.type[i] = type; this.hp[i] = HP[type]; this.state[i] = 1; this.bld[i] = bld; this.ext[i] = ext;
    let x = OX + (a + .5) * S, y = (b + .5) * S, z = OZ + (c + .5) * S, hx = S / 2, hy = S / 2, hz = S / 2;
    if (dim) { x += dim[0]; y += dim[1]; z += dim[2]; hx = dim[3]; hy = dim[4]; hz = dim[5]; }
    this.x[i] = x; this.y[i] = y; this.z[i] = z; this.hx[i] = hx; this.hy[i] = hy; this.hz[i] = hz;
    this.tint[i] = Math.random(); this.open[i] = 0; this.orig[i] = 0;
    this.standing++;
    return i;
  }

  finish() {
    for (let i = 0; i < this.n; i++) {
      let m = 0;
      for (let d = 0; d < 6; d++) if (this.at(this.gx[i] + DIR[d][0], this.gy[i] + DIR[d][1], this.gz[i] + DIR[d][2]) >= 0) m |= 1 << d;
      this.orig[i] = m;
    }
    this.total = this.n;
    this.blds.forEach((b, bi) => {
      b.cells = []; b.layers = [];
      for (let i = 0; i < this.n; i++) if (this.bld[i] === bi) {
        b.cells.push(i);
        if (this.isVert(i)) { const g = this.gy[i]; b.layers[g] = (b.layers[g] || 0) + 1; }
      }
    });
  }
  isVert(i) { const t = this.type[i]; return t === T.WALL || t === T.COL || t === T.BRICK; }

  // 瓦礫1個と建物の衝突
  collide(D, i) {
    const r = D.r[i], gy = (D.y[i] / S) | 0;
    if (gy >= NY) return;
    const a0 = Math.floor((D.x[i] - r - OX) / S), a1 = Math.floor((D.x[i] + r - OX) / S);
    const c0 = Math.floor((D.z[i] - r - OZ) / S), c1 = Math.floor((D.z[i] + r - OZ) / S);
    const b0 = Math.max(0, Math.floor((D.y[i] - r) / S)), b1 = Math.min(NY - 1, Math.floor((D.y[i] + r) / S));
    if (a0 < 0 || c0 < 0 || a1 >= NX || c1 >= NZ) return;
    for (let b = b0; b <= b1; b++) for (let c = c0; c <= c1; c++) for (let a = a0; a <= a1; a++) {
      const k = this.grid[idx(a, b, c)];
      if (k < 0) continue;
      const dx = D.x[i] - this.x[k], dy = D.y[i] - this.y[k], dz = D.z[i] - this.z[k];
      const hx = this.hx[k], hy = this.hy[k], hz = this.hz[k];
      const qx = dx > hx ? hx : dx < -hx ? -hx : dx, qy = dy > hy ? hy : dy < -hy ? -hy : dy, qz = dz > hz ? hz : dz < -hz ? -hz : dz;
      let ex = dx - qx, ey = dy - qy, ez = dz - qz;
      const l2 = ex * ex + ey * ey + ez * ez;
      if (l2 >= r * r) continue;
      let p;
      if (l2 < 1e-8) {   // 中に埋まった: 薄い方向へ少しずつ
        const px = hx - Math.abs(dx), pz = hz - Math.abs(dz), py = hy - Math.abs(dy);
        ex = ey = ez = 0; p = .05;
        if (py <= px && py <= pz) ey = Math.sign(dy) || 1; else if (px < pz) ex = Math.sign(dx) || 1; else ez = Math.sign(dz) || 1;
      } else {
        const l = Math.sqrt(l2); p = Math.min(.1, r - l); ex /= l; ey /= l; ez /= l;
      }
      D.x[i] += ex * p; D.y[i] += ey * p; D.z[i] += ez * p; D.touch[i] = 1;
      let tx = D.x[i] - D.ox[i], ty = D.y[i] - D.oy[i], tz = D.z[i] - D.oz[i];
      const tn = tx * ex + ty * ey + tz * ez; tx -= tn * ex; ty -= tn * ey; tz -= tn * ez;
      const tl = Math.hypot(tx, ty, tz);
      if (tl > 1e-7) { const f = Math.min(1, .5 * (p + .001) / tl); D.x[i] -= tx * f; D.y[i] -= ty * f; D.z[i] -= tz * f; }
    }
  }

  // 球状の範囲に入っている立っているセルを列挙
  near(x, y, z, R, out) {
    const a0 = Math.max(0, Math.floor((x - R - OX) / S)), a1 = Math.min(NX - 1, Math.floor((x + R - OX) / S));
    const b0 = Math.max(0, Math.floor((y - R) / S)), b1 = Math.min(NY - 1, Math.floor((y + R) / S));
    const c0 = Math.max(0, Math.floor((z - R - OZ) / S)), c1 = Math.min(NZ - 1, Math.floor((z + R - OZ) / S));
    for (let b = b0; b <= b1; b++) for (let c = c0; c <= c1; c++) for (let a = a0; a <= a1; a++) {
      const k = this.grid[idx(a, b, c)];
      if (k >= 0) out.push(k);
    }
    return out;
  }

  // バケットに重なっているセル
  overlapBucket(P, out) {
    const B = BUCKET, tmp = [];
    const a = B.cx * P.cc + B.cy * P.sc, b = -B.cx * P.sc + B.cy * P.cc;
    this.near(P.x + a * P.dx, P.y + b, P.z + a * P.dz, 1.85, tmp);
    for (const k of tmp) {
      const rx = this.x[k] - P.x, ry = this.y[k] - P.y, rz = this.z[k] - P.z;
      const aa = rx * P.dx + rz * P.dz, w = rx * P.sx + rz * P.sz;
      if (Math.abs(w) > B.hw + .24) continue;
      const u = aa * P.cc - ry * P.sc, v = aa * P.sc + ry * P.cc;
      let ok = true;
      for (let e = 0; e < B.n && ok; e++) if ((u - B.pts[e][0]) * B.nx[e] + (v - B.pts[e][1]) * B.ny[e] < -.26) ok = false;
      if (ok) out.push(k);
    }
    return out;
  }

  // 視線が最初に当たるセル
  raycast(o, d, maxT) {
    let t = 0;
    if (d.y < 0 && o.y > NY * S) t = (NY * S - o.y) / d.y;
    for (; t < maxT; t += 0.15) {
      const y = o.y + d.y * t;
      if (y < 0) return -1;
      if (this.at(Math.floor((o.x + d.x * t - OX) / S), Math.floor(y / S), Math.floor((o.z + d.z * t - OZ) / S)) >= 0) return t;
    }
    return -1;
  }

  // セルを1個壊す（立っているもの）
  break(i, vx, vy, vz, speed) {
    if (this.state[i] !== 1) return;
    this.state[i] = 3; this.standing--;
    const a = this.gx[i], b = this.gy[i], c = this.gz[i];
    this.grid[idx(a, b, c)] = -1;
    this.exposeAround(a, b, c);
    this.dirtyVis.add(i);
    this.needSolve.add(this.bld[i]);
    this.on.broke(i, this.x[i], this.y[i], this.z[i], vx, vy, vz, speed, false);
  }
  exposeAround(a, b, c) {
    for (let d = 0; d < 6; d++) {
      const j = this.at(a + DIR[d][0], b + DIR[d][1], c + DIR[d][2]);
      if (j < 0) continue;
      const o = d ^ 1;   // 相手から見た向き
      this.open[j] |= 1 << o; this.dirtyVis.add(j); if (this.on && this.state[j] === 1) this.on.exposed(j, o, DIR[o]);
      // 接していた窓は割れやすくする
      if (this.type[j] === T.WIN) this.hp[j] = .01;
    }
  }

  // 低い残骸か（重機が乗り上げて砕いてよい、壊し残しのかけら）
  isStub(i) {
    if (this.type[i] === T.COL && this.gy[i] > 0) return false;
    const seen = new Set([i]), q = [i]; let high = 0;
    for (let m = 0; m < q.length; m++) {
      const k = q[m]; if (this.gy[k] > 2) { high++; if (this.type[k] === T.COL) return false; } if (high && q.length > 26) return false; if (q.length > 300) return true;
      for (let d = 0; d < 6; d++) { const j = this.at(this.gx[k] + DIR[d][0], this.gy[k] + DIR[d][1], this.gz[k] + DIR[d][2]); if (j >= 0 && !seen.has(j)) { seen.add(j); q.push(j); } }
    }
    return true;
  }
  damage(i, amount, vx, vy, vz, speed) {
    this.hp[i] -= amount;
    if (this.hp[i] <= 0) { this.break(i, vx, vy, vz, speed); return true; }
    return false;
  }
  splash(x, y, z, R, amount, vx, vy, vz, speed) {
    const l = this.near(x, y, z, R, []);
    let n = 0;
    for (const k of l) {
      if (this.state[k] !== 1) continue;
      const d = Math.hypot(this.x[k] - x, this.y[k] - y, this.z[k] - z);
      if (d > R + .2) continue;
      const f = 1 - d / (R + .5);
      if (this.damage(k, amount * f, vx * f, vy * f, vz * f, speed)) n++;
    }
    return n;
  }

  // 支えの計算。地面から力が伝わらないセルを落とす。
  solve(bi) {
    const B = this.blds[bi], { gx, gy, gz, type, state, cost } = this;
    const lim = B.limit;
    const buckets = Array.from({ length: lim + 3 }, () => []);
    let alive = 0;
    for (const i of B.cells) { cost[i] = 999; if (state[i] === 1) { alive++; if (gy[i] === 0 && type[i] !== T.WIN) { cost[i] = 0; buckets[0].push(i); } } }
    if (!alive) return;
    if (alive <= Math.max(6, B.cells.length * .06)) { this.release(B.cells.filter(i => state[i] === 1), null, false); return; }   // 壊し残しがわずかなら、ひとりでに崩れる
    for (let k = 0; k <= lim; k++) {
      const q = buckets[k];
      for (let m = 0; m < q.length; m++) {
        const i = q[m];
        if (cost[i] !== k) continue;
        if (type[i] === T.WIN) continue;
        for (let d = 0; d < 6; d++) {
          const j = this.at(gx[i] + DIR[d][0], gy[i] + DIR[d][1], gz[i] + DIR[d][2]);
          if (j < 0) continue;
          const nk = k + (d === 2 ? 0 : d === 3 ? 2 : 1);
          if (nk < cost[j] && nk <= lim) { cost[j] = nk; buckets[nk].push(j); }
        }
      }
    }
    const fall = [];
    // 骨組みがほとんど残っていない階か、重心が支えの外へ出た時だけ、上ごと崩れる。ふだんは支えを失った所だけが落ちる
    const maxG = B.layers.length, sup = new Int32Array(maxG), sx = new Float32Array(maxG), sz = new Float32Array(maxG);
    const bb = Array.from({ length: maxG }, () => [1e9, -1e9, 1e9, -1e9]);
    for (const i of B.cells) if (state[i] === 1 && cost[i] < 999 && this.isVert(i)) {
      const g = gy[i]; sup[g]++; sx[g] += this.x[i]; sz[g] += this.z[i];
      const b = bb[g]; b[0] = Math.min(b[0], this.x[i]); b[1] = Math.max(b[1], this.x[i]); b[2] = Math.min(b[2], this.z[i]); b[3] = Math.max(b[3], this.z[i]);
    }
    let cut = 999, lean = [0, 0];
    for (let g = 0; g < maxG - 2 && cut === 999; g++) {
      if (!B.layers[g] || B.layers[g] < 5) continue;
      let mx = 0, mz = 0, m = 0;
      for (const i of B.cells) if (state[i] === 1 && gy[i] > g && cost[i] < 999) { mx += this.x[i]; mz += this.z[i]; m++; }
      if (m < 6) break;
      mx /= m; mz /= m;
      const b = bb[g], r = sup[g] / B.layers[g];
      const rc = !B.tall, out = !rc && (mx < b[0] + .1 || mx > b[1] - .1 || mz < b[2] + .1 || mz > b[3] - .1);   // 建物はまとめて倒れない。倒れるのは煙突と塀だけ
      if ((rc ? sup[g] < 2 : r < B.ratio) || out) {
        cut = g;
        if (sup[g]) { lean = [mx - sx[g] / sup[g], mz - sz[g] / sup[g]]; }
      }
    }
    for (const i of B.cells) if (state[i] === 1 && (cost[i] >= 999 || gy[i] > cut)) fall.push(i);
    if (fall.length) this.release(fall, lean, cut !== 999);
  }

  release(list, lean, big) {
    for (const i of list) {
      this.state[i] = 2; this.standing--; this.grid[idx(this.gx[i], this.gy[i], this.gz[i])] = -1;
    }
    for (const i of list) this.exposeAround(this.gx[i], this.gy[i], this.gz[i]);
    this.split(list, null, lean, big);
  }

  // つながっている塊ごとに分ける
  split(list, from, lean, big) {
    const key = new Map();
    for (const i of list) { key.set(idx(this.gx[i], this.gy[i], this.gz[i]), i); }
    const seen = new Set();
    for (const s of list) {
      if (seen.has(s)) continue;
      const comp = [s]; seen.add(s);
      for (let m = 0; m < comp.length; m++) {
        const i = comp[m];
        for (let d = 0; d < 6; d++) {
          const a = this.gx[i] + DIR[d][0], b = this.gy[i] + DIR[d][1], c = this.gz[i] + DIR[d][2];
          if (a < 0 || b < 0 || c < 0 || a >= NX || b >= NY || c >= NZ) continue;
          const j = key.get(idx(a, b, c));
          if (j !== undefined && !seen.has(j)) { seen.add(j); comp.push(j); }
        }
      }
      this.makeIsland(comp, from, lean, big);
    }
  }

  makeIsland(cells, from, lean, big) {
    let cx = 0, cy = 0, cz = 0;
    for (const i of cells) { cx += this.x[i]; cy += this.y[i]; cz += this.z[i]; }
    const n = cells.length; cx /= n; cy /= n; cz /= n;
    let I;
    if (from) {
      const p = xf(from, cx, cy, cz);
      const rx = p[0] - from.p[0], ry = p[1] - from.p[1], rz = p[2] - from.p[2];
      I = {
        cells, c: [cx, cy, cz], p, q: from.q.slice(),
        v: [from.v[0] + from.w[1] * rz - from.w[2] * ry, from.v[1] + from.w[2] * rx - from.w[0] * rz, from.v[2] + from.w[0] * ry - from.w[1] * rx],
        w: [from.w[0] + (Math.random() - .5) * .8, from.w[1], from.w[2] + (Math.random() - .5) * .8], hit: from.hit, t: 0,
      };
    } else {
      const L = lean ? Math.hypot(lean[0], lean[1]) : 0, k = L > .05 ? Math.min(.55, L * .3) / L : 0;
      const lx = lean ? lean[0] * k : 0, lz = lean ? lean[1] * k : 0;
      I = {
        cells, c: [cx, cy, cz], p: [cx, cy, cz], q: [0, 0, 0, 1], v: [lx, 0, lz],
        w: [lz * .55 + (Math.random() - .5) * .16, 0, -lx * .55 + (Math.random() - .5) * .16], hit: false, t: 0,
      };
    }
    if (n < 4) { for (const i of cells) this.crush(I, i); return; }
    this.islands.push(I);
    if (!from) this.on.release(n, cx, cy, cz, big);
  }

  crush(I, i, dx = 0, dz = 0) {
    this.state[i] = 3; this.dirtyVis.add(i);
    const p = xf(I, this.x[i], this.y[i], this.z[i]);
    this.on.broke(i, p[0], p[1], p[2], I.v[0] * .4 + dx, Math.min(0, I.v[1]) * .35, I.v[2] * .4 + dz, Math.abs(I.v[1]), true);
  }

  update(dt, D, bodies) {
    this.solveT -= dt;
    if (this.needSolve.size && this.solveT <= 0) {
      this.solveT = .1;
      const l = [...this.needSolve]; this.needSolve.clear();
      for (const b of l) this.solve(b);
    }
    if (!this.islands.length) return;
    const list = this.islands; this.islands = [];
    const next = [];
    for (const I of list) {
      I.t += dt;
      I.v[1] -= 10.5 * dt;
      for (let k = 0; k < 3; k++) I.p[k] += I.v[k] * dt;
      rot(I.q, I.w, dt);
      const N = I.cells.length, keep = [];
      let nc = 0, tx = 0, tz = 0;
      const budget = 70;
      for (const i of I.cells) {
        const p = xf(I, this.x[i], this.y[i], this.z[i]);
        let h = D.heightAt(p[0], p[2]);
        let ch = 0; for (const c of bodies) if (Math.hypot(p[0] - c.x, p[2] - c.z) < 1.9) ch = 2.9;
        if (ch > h) h = ch;
        let dead = false;
        if (p[1] - .2 < h && nc < budget) dead = true;
        else {
          const k = this.at(Math.floor((p[0] - OX) / S), Math.floor(p[1] / S), Math.floor((p[2] - OZ) / S));
          if (k >= 0 && I.t > .12) {
            if (I.v[1] < -2) this.damage(k, .7, I.v[0] * .3, -2, I.v[2] * .3, 3);
            if (nc < budget) dead = true;
          }
        }
        if (dead) {
          nc++;
          const ox = p[0] - I.p[0], oz = p[2] - I.p[2], l = Math.hypot(ox, oz) + .3;
          tx += ox; tz += oz;
          const out = Math.min(1.4, Math.abs(I.v[1]) * .2) * Math.random();
          this.crush(I, i, ox / l * out, oz / l * out);
        } else keep.push(i);
      }
      I.cells = keep;
      if (nc) {
        const f = nc / N;
        I.v[1] *= Math.max(.8, 1 - f * 1.6);
        if (I.v[1] > -2.2) I.v[1] = -2.2;
        // 先に当たった側を支点に、反対側へ傾く
        I.w[2] += tx / N * .12; I.w[0] -= tz / N * .12;
        I.w[0] *= .985; I.w[2] *= .985;
        // 衝撃で全体にひびが入り、いくつかに割れる
        if (!I.hit && Math.abs(I.v[1]) > 2.4 && keep.length > 14) {
          I.hit = true;
          const left = [], frac = .1;
          for (const i of keep) if (Math.random() < frac) this.crush(I, i); else left.push(i);
          this.split(left, I, null, false);
          continue;
        }
      }
      if (keep.length < 4) { for (const i of keep) this.crush(I, i); continue; }
      next.push(I);
    }
    this.islands.push(...next);
  }
}

export function xf(I, x, y, z) {
  const q = I.q, vx = x - I.c[0], vy = y - I.c[1], vz = z - I.c[2];
  const tx = 2 * (q[1] * vz - q[2] * vy), ty = 2 * (q[2] * vx - q[0] * vz), tz = 2 * (q[0] * vy - q[1] * vx);
  return [I.p[0] + vx + q[3] * tx + q[1] * tz - q[2] * ty, I.p[1] + vy + q[3] * ty + q[2] * tx - q[0] * tz, I.p[2] + vz + q[3] * tz + q[0] * ty - q[1] * tx];
}
function rot(q, w, dt) {
  const hx = w[0] * dt * .5, hy = w[1] * dt * .5, hz = w[2] * dt * .5, [X, Y, Z, W] = q;
  const a = X + hx * W + hy * Z - hz * Y, b = Y + hy * W + hz * X - hx * Z, c = Z + hz * W + hx * Y - hy * X, d = W - hx * X - hy * Y - hz * Z;
  const l = 1 / Math.hypot(a, b, c, d); q[0] = a * l; q[1] = b * l; q[2] = c * l; q[3] = d * l;
}

// ---- 現場の生成 ----
const EXT = { px: 1, nx: 2, py: 4, ny: 8, pz: 16, nz: 32 };
const TH = .19;   // 壁の半分の厚み

// 箱形の建物。x0,z0 は格子座標、w,d はセル数、fh は1階あたりのセル数
function block(C, o) {
  const bi = C.blds.length;
  C.blds.push({ limit: o.limit, ratio: o.ratio, kind: o.wall });
  const { x0, z0, w, d, floors, fh, wall } = o, H = floors * fh;
  const isDoor = (a, b) => o.door && b < 4 && a >= o.door[0] && a < o.door[1];
  const win = (s, k, len, b) => {
    if (k < 2 || k >= len - 2) return false;
    const f = b % fh; if (f < 1 || f > 2) return false;
    if (s === 'pz' && b < fh && o.door && k >= o.door[0] - 1 && k <= o.door[1]) return false;
    return o.win(s, k, len, (b / fh) | 0);
  };
  for (let b = 0; b < H; b++) {
    for (let a = 0; a < w; a++) for (let c = 0; c < d; c++) {
      const eX = a === 0 || a === w - 1, eZ = c === 0 || c === d - 1;
      const X = x0 + a, Z = z0 + c;
      if (eX && eZ) { C.add(X, b, Z, wall === T.BRICK ? T.BRICK : T.COL, bi, (a ? EXT.px : EXT.nx) | (c ? EXT.pz : EXT.nz)); continue; }
      if (eX || eZ) {
        const s = eZ ? (c ? 'pz' : 'nz') : (a ? 'px' : 'nx'), k = eZ ? a : c, len = eZ ? w : d;
        if (s === 'pz' && isDoor(a, b)) continue;
        if (wall === T.WALL && b % fh === fh - 1) { C.add(X, b, Z, T.COL, bi, EXT[s]); continue; }   // 梁: 柱どうしをつなぐ骨組み
        const o2 = S / 2 - TH;
        const dim = eZ ? [0, 0, c ? o2 : -o2, S / 2, S / 2, TH] : [a ? o2 : -o2, 0, 0, TH, S / 2, S / 2];
        if (win(s, k, len, b)) {
          if (o.broken && ((k * 7 + b * 13 + a) % 5) < 2) continue;
          const wd = eZ ? [0, 0, c ? .2 : -.2, S / 2, S / 2, .05] : [a ? .2 : -.2, 0, 0, .05, S / 2, S / 2];
          C.add(X, b, Z, T.WIN, bi, EXT[s], wd); continue;
        }
        // 柱形を等間隔に出す
        const pil = o.pil && k % o.pil === 0;
        C.add(X, b, Z, pil ? T.COL : wall, bi, EXT[s], pil ? null : dim); continue;
      }
      if (b % fh === fh - 1) { C.add(X, b, Z, T.SLAB, bi, b === H - 1 ? EXT.py : 0, [0, .13, 0, S / 2, .17, S / 2]); continue; }
      if (o.cols && o.cols.some(p => p[0] === a && p[1] === c)) C.add(X, b, Z, T.COL, bi, 0, [0, 0, 0, .24, S / 2, .24]);
    }
  }
  if (o.parapet) for (let a = 0; a < w; a++) for (let c = 0; c < d; c++) {
    const eX = a === 0 || a === w - 1, eZ = c === 0 || c === d - 1;
    if (!eX && !eZ) continue;
    const o2 = S / 2 - TH;
    const e = (a === 0 ? EXT.nx : 0) | (a === w - 1 ? EXT.px : 0) | (c === 0 ? EXT.nz : 0) | (c === d - 1 ? EXT.pz : 0);
    C.add(x0 + a, H, z0 + c, wall, bi, e, eX && eZ ? null : eZ ? [0, 0, c ? o2 : -o2, S / 2, S / 2, TH] : [a ? o2 : -o2, 0, 0, TH, S / 2, S / 2]);
  }
  return bi;
}
function chimney(C, x0, z0, h) {
  const bi = C.blds.length; C.blds.push({ limit: 4, ratio: .3, tall: true, kind: T.BRICK });
  for (let b = 0; b < h; b++) for (let a = 0; a < 3; a++) for (let c = 0; c < 3; c++) {
    if (a === 1 && c === 1) continue;
    C.add(x0 + a, b, z0 + c, T.BRICK, bi, (a === 0 ? 2 : 0) | (a === 2 ? 1 : 0) | (c === 0 ? 32 : 0) | (c === 2 ? 16 : 0));
  }
}
function wallRun(C, x0, z0, len, h, alongZ) {
  const bi = C.blds.length; C.blds.push({ limit: 4, ratio: .1, tall: true, kind: T.BRICK });
  for (let k = 0; k < len; k++) {
    const hh = h - ((k * 5 + 1) % 7 === 0 ? 1 : 0);
    for (let b = 0; b < hh; b++) C.add(x0 + (alongZ ? 0 : k), b, z0 + (alongZ ? k : 0), T.BRICK, bi, alongZ ? 3 : 48, alongZ ? [0, 0, 0, .16, .3, .3] : [0, 0, 0, .3, .3, .16]);
  }
}

export const SITES = [
  {
    name: '第1現場　雑居ビル跡',
    build(C) {
      block(C, { x0: 31, z0: 23, w: 16, d: 10, floors: 3, fh: 5, wall: T.WALL, limit: 7, ratio: .02, pil: 5, parapet: true, broken: true,
        door: [7, 9], cols: [[5, 4], [10, 4]], win: (s, k, len) => (s === 'pz' || s === 'nz') ? k % 5 !== 0 : k % 5 > 1 });
      block(C, { x0: 51, z0: 25, w: 9, d: 8, floors: 2, fh: 5, wall: T.BRICK, limit: 5, ratio: .14, parapet: false,
        door: [3, 5], win: (s, k) => k % 3 !== 1 });
      chimney(C, 22, 25, 15);
      wallRun(C, 21, 35, 7, 4, true);
    },
    tank: true,
  },
  {
    name: '第2現場　れんが倉庫と塔屋',
    build(C) {
      block(C, { x0: 28, z0: 22, w: 21, d: 11, floors: 2, fh: 5, wall: T.BRICK, limit: 5, ratio: .14, pil: 0, parapet: true, broken: true,
        door: [9, 12], cols: [[5, 5], [10, 5], [15, 5]], win: (s, k) => k % 4 > 1 });
      block(C, { x0: 53, z0: 24, w: 7, d: 7, floors: 4, fh: 4, wall: T.WALL, limit: 7, ratio: .02, parapet: true,
        door: [3, 5], win: (s, k) => k === 3 });
      chimney(C, 21, 23, 19);
    },
    tank: false,
  },
  {
    name: '第3現場　五階建て団地',
    build(C) {
      block(C, { x0: 30, z0: 23, w: 19, d: 8, floors: 5, fh: 4, wall: T.WALL, limit: 7, ratio: .02, pil: 5, parapet: true, broken: true,
        door: [8, 10], cols: [], win: (s, k) => k % 5 > 1 });
      wallRun(C, 22, 24, 9, 4, true);
      wallRun(C, 54, 30, 8, 4, false);
    },
    tank: true,
  },
];
