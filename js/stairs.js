// 建物の中の階段。壊れ残った床を下から順に調べ、登っていける所にだけ階段を通す。
// 階段はセルではなく「床と床をつなぐ斜面」で、つながっている床が抜けたら一緒に崩れる。
// 床に穴をあけ、入口がなければ作る。セルは減らすだけなので、前からの保存もそのまま読める。
import { S, NY, NZ, NX, OX, OZ } from './physics.js';
import { T, DIR } from './building.js';
import { SURF } from './looks.js';
import { build as buildFree, bar, pen } from './mesh.js';

const DX = [1, 0, -1, 0], DZ = [0, 1, 0, -1];
export const manK = u => u > 2.6 ? .72 * 2.6 / u : Math.min(1.7, Math.max(.72, 1 / u));   // その敷地での人の大きさ
// 斜面の上の点。t=0〜1 が進み具合
export const slope = (q, x, z) => { const X = (x - OX) / S - q.x, Z = (z - OZ) / S - q.z, a = X * DX[q.r] + Z * DZ[q.r], w = X * DZ[q.r] * -1 + Z * DX[q.r]; return [a / q.L, w]; };   // w: 進む向きの右が正（マス）

export function layStairs(C, blds, u) {
  const out = [], K = manK(u), mh = Math.ceil(K * 1.62 / S - .15), need = Math.max(1, Math.ceil((2 * .34 * K + .04) / S)), at = (a, b, c) => C.at(a, b, c), wipe = i => { const a = C.gx[i], b = C.gy[i], c = C.gz[i]; C.drop(i); for (let d = 0; d < 6; d++) { const j = C.at(a + DIR[d][0], b + DIR[d][1], c + DIR[d][2]); if (j >= 0) C.orig[j] &= ~(1 << (d ^ 1)); } };   // 切り口は、割れた面ではなく平らに仕上げる
  blds.forEach((B, bi) => {
    if (!B.fl) return; const { x, z, w, d } = B, { n, fh, y } = B.fl, L = Math.max(3, Math.round(fh * 1.15)), deck = (a, f, c) => { const s = y + f * fh; if (!s) return true; const i = at(a, s - 1, c); return i >= 0 && C.type[i] !== T.WIN; };
    const clear = (a, f, c) => { for (let q = 0; q < Math.min(fh - 1, Math.max(2, mh)); q++) { const i = at(a, y + f * fh + q, c); if (i >= 0 && !(C.type[i] === T.WALL && !C.ext[i])) return false; } return true; };   // 部屋の仕切りは通り抜けられるように外せる
    // p: 進む向き r の始まりの角。幅 lw、前後に land マスの踊り場
    const cell = (p, i, j) => [p.x + DX[p.r] * i - DZ[p.r] * j - (p.r === 2 ? 1 : 0) - (p.r === 1 ? 1 : 0), p.z + DZ[p.r] * i + DX[p.r] * j - (p.r === 3 ? 1 : 0) - (p.r === 2 ? 1 : 0)];
    const fits = (p, f) => {
      for (let j = 0; j < p.lw; j++) for (let i = -p.land; i < L + p.land; i++) { const [a, c] = cell(p, i, j); if (a <= x || c <= z || a >= x + w - 1 || c >= z + d - 1) return false; if (i < L ? !clear(a, f, c) || !deck(a, f, c) : false) return false; if (i >= L && (!deck(a, f + 1, c) || (f + 1 < n && !clear(a, f + 1, c)))) return false; }
      for (let j = 0; j < p.lw; j++) for (let i = 0; i < L; i++) { const [a, c] = cell(p, i, j), k = at(a, y + f * fh + fh - 1, c); if (k >= 0 && C.type[k] !== T.SLAB) return false; for (let q = Math.floor(fh * i / L); q < fh - 1 + (f + 1 < n ? 2 : 0); q++) { if (q === fh - 1) continue; const e = at(a, y + f * fh + q, c); if (e >= 0 && !(C.type[e] === T.WALL && !C.ext[e])) return false; } } return true;   // 穴をあけるのは床板だけ（柱や梁は切らない）
    };
    // 上の階の階段は、隣の列を逆向きに登る（折り返し階段）
    const next = p => { const t = { ...p, r: (p.r + 2) & 3 }, ex = p.x + DX[p.r] * L, ez = p.z + DZ[p.r] * L; const k = p.s > 0 ? 2 * p.lw : 0; t.x = ex - DZ[p.r] * k; t.z = ez + DX[p.r] * k; return t; };
    // 通り道: 外から最初の階段まで、階段の終わりから次の始まりまで、人の幅で歩いて行けるか。間の仕切りは口をあければよい（いちばん少ない所を選ぶ）
    const mine = [], hh = Math.min(fh - 1, Math.max(2, mh)), x0 = x - 3, z0 = z - 3, W = w + 6, D = d + (B.deep ? 47 - z - d : 6), front = B.deep ? 42 : z + d + 1, soft = i => { const t = C.type[i]; return t === T.WALL || t === T.BRICK || (t === T.WOOD && B.fl.wood); };
    const cost = (a, f, c, busy) => { let v = 0; for (let m = 0; m < need; m++) for (let k = 0; k < need; k++) { const A = a + m, Z = c + k; if ((f && !deck(A, f, Z)) || busy.has(A + ',' + Z)) return -1; for (let q = 0; q < hh; q++) { const i = at(A, y + f * fh + q, Z); if (i < 0) continue; if (C.type[i] !== T.WIN && !soft(i)) return -1; v++; } } return v; };
    const flood = (f, from, to, busy) => {   // from=null は建物の外から。to があれば、着いた道を返す
      const best = new Map(), prev = new Map(), Q = [], K0 = (a, c) => (a - x0) + (c - z0) * W, add = (a, c, v, p) => { if (a < x0 || c < z0 || a >= x0 + W - need + 1 || c >= z0 + D - need + 1) return; const k = K0(a, c); if ((best.get(k) ?? 1e9) <= v) return; best.set(k, v); prev.set(k, p); (Q[v = Math.round(v)] = Q[v] || []).push([a, c, best.get(k)]); };
      if (from) for (const [a, c] of from) { if (cost(a, f, c, busy) >= 0) add(a, c, 0, null); } else for (let a = x0; a < x0 + W; a++) for (let c = z0; c < z0 + D; c++) if ((B.deep ? c >= front : a < x - 1 || c < z - 1 || a > x + w || c > z + d) && a >= 9 && c >= 9 && c < 71 && cost(a, f, c, busy) === 0) add(a, c, c > z + d ? 0 : 30, null);
      const goal = to && new Set(to.map(([a, c]) => K0(a, c))); for (let b = 0; b < Q.length; b++) if (Q[b]) for (let h = 0; h < Q[b].length; h++) { const [a, c, v] = Q[b][h], k = K0(a, c); if (best.get(k) < v) continue; if (goal && goal.has(k)) { const P = []; for (let p = [a, c]; p; p = prev.get(K0(...p))) P.push(p); return P; } for (let r = 0; r < 4; r++) { const A = a + DX[r], Z = c + DZ[r], e = cost(A, f, Z, busy); if (e >= 0) add(A, Z, v + .1 + e, [a, c]); } }
      return goal ? null : { has: (a, c) => best.has(K0(a, c)) };
    };
    const feet = p => { const o = new Set(); for (let j = 0; j < p.lw; j++) for (let i = 0; i < L; i++) o.add(cell(p, i, j).join()); return o; }, NONE = new Set();
    const land = (p, i0) => { const set = new Set(), o = []; for (let j = 0; j < p.lw; j++) for (let i = 0; i < p.land; i++) { const c = cell(p, i0 + i, j); set.add(c.join()); o.push(c); } return o.filter(([a, c]) => { for (let m = 0; m < need; m++) for (let k = 0; k < need; k++) if (!set.has((a + m) + ',' + (c + k))) return false; return true; }); };
    const carve = (f, P) => { for (const p of P) for (let m = 0; m < need; m++) for (let n2 = 0; n2 < need; n2++) for (let q = 0; q < hh; q++) { const i = at(p[0] + m, y + f * fh + q, p[1] + n2); if (i >= 0) wipe(i); } };
    const usable = p => p.x >= 0 && p.z >= 0; const top = B.roofed === false ? n - 1 : n; let f = 0; const step = w * d > 2500 ? 2 : 1;
    while (f < top) {
      const back = mine[mine.length - 1] || null, from = back ? land(back, L) : y ? out.filter(q => q.s1 === y).flatMap(q => land({ ...q, lw: q.lw }, q.L)) : null; let best = null, way = null; const reach = flood(f, from, null, NONE);
      for (const lw of u > 5 ? [1] : need > 1 ? [2] : [2, 1]) { const land_ = need > 1 ? 2 : 1, list = [];
        for (let r = 0; r < 4; r++) for (let a = x + 1; a < x + w; a += step) for (let c = z + 1; c < z + d; c += step) for (const s of [1, -1]) {
          let p = { x: a, z: c, r, lw, land: land_, s }, m = 0; if (!usable(p) || !fits(p, f) || !land(p, -land_).some(([A, Z]) => reach.has(A, Z))) continue; for (let g = f; g < top; g++) { if (!usable(p) || !fits(p, g)) break; m++; p = next(p); } const q = { x: a, z: c, r, lw, land: land_, s }; list.push({ m, q, v: m * 100 - (back ? Math.hypot(back.x + DX[back.r] * L - a, back.z + DZ[back.r] * L - c) : Math.abs(z + d - c) * .5 + Math.abs(x + w / 2 - a) * .2) }); }
        list.sort((a, b) => b.v - a.v); for (const t of list.slice(0, 60)) { way = flood(f, from, land(t.q, -land_), feet(t.q)); if (way) { best = t; break; } }
        if (best) break; }
      if (!best) break; carve(f, way); const gate = f || y ? null : way; let p = best.q; for (let g = 0; g < best.m; g++, f++) {
        for (let j = 0; j < p.lw; j++) { for (let i = 0; i < L; i++) { const [a, c] = cell(p, i, j), k = at(a, y + f * fh + fh - 1, c); if (k >= 0) wipe(k); } for (let i = -p.land; i < L + p.land; i++) { const [a, c] = cell(p, i, j); for (const g of [f, f + 1]) if (g < n) for (let q = 0; q < fh - 1; q++) { const k = at(a, y + g * fh + q, c); if (k >= 0 && C.type[k] === T.WALL && !C.ext[k]) wipe(k); } } }
        const s1 = y + (f + 1) * fh, end = [], beg = []; for (let j = 0; j < p.lw; j++) { const [a, c] = cell(p, L, j), k = at(a, s1 - 1, c); if (k >= 0) end.push(k); const [a2, c2] = cell(p, -1, j), k2 = s1 - fh ? at(a2, s1 - fh - 1, c2) : -1; if (k2 >= 0) beg.push(k2); }
        out.push({ x: p.x, z: p.z, r: p.r, lw: p.lw, land: p.land, L, fh, s1, end, beg, bi, wood: B.fl.wood, deep: B.deep, gate: g ? null : gate, need }); mine.push(out[out.length - 1]); p = next(p);
      }
    }
  }); void NY; void NZ; void NX; return out;
}
// 床が抜けて使えなくなった階段を除く
export const sound = (C, q) => q.end.length > 0 && q.end.every(i => C.state[i] === 1) && q.beg.every(i => C.state[i] === 1);

// 形: 踏み板、両側の桁、手すり。原点は階段の始まりの角、進む向きが +x、右が +z（計算の単位）
export function stairGeometry(q, u) {
  const L = q.L * S, H = q.fh * S, W = q.lw * S, n = Math.max(6, Math.min(q.deep ? 90 : 34, Math.round(H * u / .19))), a = Math.atan2(H, L), l = Math.hypot(L, H), rh = .95 * manK(u), t = .05 * manK(u), c = q.deep ? [74, 74, 78] : q.wood ? [190, 170, 140] : [196, 194, 186];
  return buildFree(() => {
    pen(q.wood ? SURF.TIMBER : q.deep ? SURF.FORTTOP : SURF.CONC, c); for (let k = 0; k < n; k++) bar((k + .5) / n * L, (k + 1) / n * H - H / n * .75, W / 2, L / n * 1.06, H / n * 1.5, W * .94);
    for (const s of [0, 1]) bar(L / 2, H / 2 - H / n * .8, s ? W * .97 : W * .03, l, Math.max(.16, H / n * 2.4), Math.max(.05, W * .06), 0, a);
    pen(q.wood ? SURF.TIMBER : SURF.RUST, q.wood ? c : [150, 140, 130]); for (const s of [0, 1]) { const z = s ? W * .97 : W * .03; bar(L / 2, H / 2 + rh, z, l, t, t, 0, a); const m = Math.max(3, Math.round(L / (rh * 1.1))); for (let k = 0; k <= m; k++) bar(k / m * L * .98 + L * .01, k / m * H + rh / 2, z, t * .7, rh, t * .7); }
  });
}
