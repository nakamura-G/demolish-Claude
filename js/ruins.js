// 廃墟の設計。まず無傷の建物を組み、それを大きく崩す。
// 壁は早く、床は少し残り、柱と梁はさらに残るので、骨組みと部屋の中が外から見える。
import { S, NX, NY, NZ, OX, OZ } from './physics.js';
import { T, idx, DIR } from './building.js';
import { SKIN } from './looks.js';
import { layStairs } from './stairs.js';

export const PX = 1, MX = 2, PY = 4, MY = 8, PZ = 16, MZ = 32;
export const rng = s => { s = (s * 7919 + 13) % 2147483647 || 1; return () => (s = s * 16807 % 2147483647) / 2147483647; };
const h3 = (x, y, z, s) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177) ^ Math.imul(s, 69069); h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const sm = t => t * t * (3 - 2 * t);
// なめらかな3次元のむら（-1〜1）
export function noise(x, y, z, s = 1) {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), f = sm(x - X), g = sm(y - Y), h = sm(z - Z), q = (a, b, c) => h3(X + a, Y + b, Z + c, s), l = (a, b, t) => a + (b - a) * t;
  return l(l(l(q(0, 0, 0), q(1, 0, 0), f), l(q(0, 1, 0), q(1, 1, 0), f), g), l(l(q(0, 0, 1), q(1, 0, 1), f), l(q(0, 1, 1), q(1, 1, 1), f), g), h) * 2 - 1;
}
const rough = (x, y, z, s) => noise(x * .22, y * .22, z * .22, s) * 1.7 + noise(x * .6, y * .6, z * .6, s + 5) * .9;

export class Plan {
  constructor() { const n = NX * NY * NZ; this.t = new Uint8Array(n); this.e = new Uint8Array(n); this.h = new Uint8Array(n); this.s = new Uint8Array(n); this.b = new Uint8Array(n); this.reset(); }
  reset() { this.ox = 0; this.x0 = 0; this.x1 = NX; this.t.fill(0); this.blds = []; this.cuts = []; this.late = []; this.decor = []; this.bi = 0; }
  bld(o) { this.blds.push({ limit: 8, ratio: .02, cuts: [], ...o }); this.bi = this.blds.length - 1; return this.blds[this.bi]; }
  put(a, b, c, t, e = 0, h = 0, s = 0) { if (a < this.x0 || a >= this.x1 || a < 0 || b < 0 || c < 0 || a >= NX || b >= NY || c >= NZ) return; const k = idx(a, b, c); if (this.t[k] && this.b[k] !== this.bi) return; this.t[k] = t; this.e[k] = e; this.h[k] = h; this.s[k] = s; this.b[k] = this.bi; }
  del(a, b, c) { if (a >= 0 && b >= 0 && c >= 0 && a < NX && b < NY && c < NZ) this.t[idx(a, b, c)] = 0; }
  at(a, b, c) { return a < 0 || b < 0 || c < 0 || a >= NX || b >= NY || c >= NZ ? 0 : this.t[idx(a, b, c)]; }
  // 崩れ方。どれも「正なら無い」を返す関数。壁・床・柱で残り方が違う
  cut(f) { this.blds[this.bi].cuts.push(f); }
  // 平面で斜めに切る。n は外向き、(x,y,z) を通る
  plane(x, y, z, nx, ny, nz, amp = 1, sd = 1) { const l = Math.hypot(nx, ny, nz), ox = this.ox; this.cut((a, b, c) => ((a - x) * nx + (b - y) * ny + (c - z) * nz) / l + rough(a + ox, b, c, sd) * amp); }
  // かたまりでえぐる
  bite(x, y, z, rx, ry, rz, amp = 1, sd = 1) { const m = Math.min(rx, ry, rz), ox = this.ox; this.cut((a, b, c) => (1 - Math.hypot((a - x) / rx, (b - y) / ry, (c - z) / rz)) * m + rough(a + ox, b, c, sd) * amp); }
  // 崩れた床板が斜めに寄りかかる。(x,y,z) から (dx,dz) の向きへ下り、幅 w
  slab(x, y, z, dx, dz, drop, w, t = T.SLAB, s = SKIN.RC) { this.late.push({ x, y, z, dx, dz, drop, w, t, s, b: this.bi }); }

  // 設計図をセルに写し、崩す。落ちた分の場所を返す（足元の瓦礫の山に使う）
  commit(C, r) {
    C.blds = this.blds; const at = (a, b, c) => C.at(a, b, c), KEEP = { [T.WALL]: -.2, [T.BRICK]: .1, [T.WOOD]: 0, [T.SHEET]: -.6, [T.ROOF]: .2, [T.SLAB]: 1.3, [T.COL]: 2.9, [T.STEEL]: 4.2, [T.WIN]: -1.4 };
    for (let b = 0; b < NY; b++) for (let c = 0; c < NZ; c++) for (let a = 0; a < NX; a++) { const k = idx(a, b, c); if (this.t[k]) C.add(a, b, c, this.t[k], this.b[k], this.e[k], this.h[k], this.s[k]); }
    C.seal(); const fell = [];
    for (let i = 0; i < C.n; i++) { const L = C.blds[C.bld[i]].cuts; let v = -99; for (const f of L) v = Math.max(v, f(C.gx[i], C.gy[i], C.gz[i])); if (v > KEEP[C.type[i]] + (C.type[i] === T.COL ? h3(C.gx[i], 0, C.gz[i], 3) * 3 - 1 : 0)) { fell.push(i); C.drop(i); } }
    for (const q of this.late) {
      const L = Math.ceil(Math.hypot(q.dx, q.dz)), ux = q.dx / L, uz = q.dz / L;
      for (let k = 0; k <= L; k++) for (let w = 0; w < q.w; w++) {
        if ((k > L - 2 || w === 0 || w === q.w - 1) && h3(k, w, q.x, 9) < .35) continue; const a = Math.round(q.x + ux * k - uz * w), c = Math.round(q.z + uz * k + ux * w), y0 = Math.max(0, Math.round(q.y - q.drop * k / L)), y1 = Math.max(0, Math.round(q.y - q.drop * Math.max(0, k - 1) / L));
        for (let b = y0; b <= Math.max(y0, y1 - 1); b++) if (at(a, b, c) < 0 && C.n < C.max && a >= 0 && c >= 0 && a < NX && c < NZ && b < NY) { const i = C.add(a, b, c, q.t, q.b, 0, 0, q.s); C.orig[i] = 63; }
      }
    }
    C.finish(); for (const i of C.prune()) fell.push(i); C.finish(); C.stairs = layStairs(C, this.blds, this.u || 1); if (C.stairs.length) { C.finish(); for (const i of C.prune()) fell.push(i); C.finish(); } return fell;
  }
}

const TINTS = { cream: [214, 200, 164], grey: [184, 187, 188], green: [156, 184, 160], blue: [146, 172, 192], pink: [210, 170, 154], white: [218, 218, 212], brown: [172, 140, 112], sand: [204, 178, 134] };
export const tint = (n, k = 1) => TINTS[n].map(v => v * k);

// ---- 鉄筋コンクリートの建物 ----
// x,z: 左奥の角, w,d: 幅と奥行き, n: 階数, fh: 1階の高さ, bay: 柱の間隔
export function rc(P, r, o) {
  const { x, z, w, d, n, fh = 4, bay = 5, skin = SKIN.RC, wall = T.WALL } = o, H = n * fh, B = P.bld({ limit: o.limit || 9, tint: o.tint, inTint: o.inTint, frame: o.frame, ivy: o.ivy, roofTint: o.roofTint });
  const win = o.win || ((s, k, len, f, b) => k % bay && k % bay !== bay - 1 && b >= 1 && b <= fh - 2), brick = wall === T.BRICK;
  if (o.y) { const q = P; P = { put: (a, b, ...v) => q.put(a, b + o.y, ...v) }; }   // y: 何段目の上に載せるか
  const parts = []; for (let k = bay; k < w - 2; k += bay) if (r() < .6) parts.push([0, k]); if (d > 9 && r() < .8) parts.push([1, d >> 1]);
  const doorF = Array.from({ length: n * 9 }, () => r());
  for (let b = 0; b < H; b++) {
    const f = b / fh | 0, q = b % fh, deck = q === fh - 1, top = b === H - 1;
    for (let a = 0; a < w; a++) for (let c = 0; c < d; c++) {
      const eX = a === 0 || a === w - 1, eZ = c === 0 || c === d - 1, X = x + a, Z = z + c, e = (a === 0 ? MX : 0) | (a === w - 1 ? PX : 0) | (c === 0 ? MZ : 0) | (c === d - 1 ? PZ : 0), cX = a % bay === 0 || a === w - 1, cZ = c % bay === 0 || c === d - 1;
      if (eX && eZ) { P.put(X, b, Z, brick ? T.BRICK : T.COL, e | (top ? PY : 0), 0, skin); continue; }
      if (eX || eZ) {
        const side = eZ ? (c ? 'pz' : 'mz') : (a ? 'px' : 'mx'), k = eZ ? a : c, len = eZ ? w : d, th = eZ ? (c ? MZ : PZ) : (a ? MX : PX);
        if (o.door && side === (o.door[2] || 'pz') && f === 0 && k >= o.door[0] && k < o.door[1] && q < fh - 1) continue;
        if (deck) { P.put(X, b, Z, brick ? T.BRICK : k % bay ? T.SLAB : T.COL, e | (top ? PY : 0), 0, skin); continue; }
        if (!brick && k % bay === 0) { P.put(X, b, Z, T.COL, e, 0, skin); continue; }
        if (win(side, k, len, f, q, r)) { if (o.open && o.open(side, k, f)) continue; P.put(X, b, Z, T.WIN, e); continue; }
        P.put(X, b, Z, wall, e, th, skin); continue;
      }
      if (deck) { if (o.shaft && a >= o.shaft[0] && a < o.shaft[1] && c >= o.shaft[2] && c < o.shaft[3] && !top) continue; P.put(X, b, Z, T.SLAB, top ? PY : 0, MY, skin); continue; }
      if (cX && cZ) { P.put(X, b, Z, T.COL, 0, 0, skin); continue; }
      for (const [ax, k] of parts) if ((ax ? c : a) === k) { const t = ax ? a : c, g = doorF[(f * 9 + k) % doorF.length], dr = 2 + (g * ((ax ? w : d) - 5) | 0); if (g < .16 || (t >= dr && t < dr + 2 && q < fh - 1)) continue; P.put(X, b, Z, T.WALL, 0, ax ? PZ | MZ : PX | MX, SKIN.RC); }
    }
  }
  if (o.parapet !== 0) for (let b = 0; b < (o.parapet || 1); b++) for (let a = 0; a < w; a++) for (let c = 0; c < d; c++) { const eX = a === 0 || a === w - 1, eZ = c === 0 || c === d - 1; if (!eX && !eZ) continue; const e = (a === 0 ? MX : 0) | (a === w - 1 ? PX : 0) | (c === 0 ? MZ : 0) | (c === d - 1 ? PZ : 0); P.put(x + a, H + b, z + c, wall, e | PY, eX && eZ ? 0 : eZ ? (c ? MZ : PZ) : (a ? MX : PX), skin); }
  if (o.balcony) for (let f = 1; f < n; f++) for (let a = 1; a < w - 1; a++) for (let c = 0; c < o.balcony; c++) { const Z = z + d + c, b = f * fh - 1; P.put(x + a, b, Z, T.SLAB, PZ | PY, MY, skin); if (c === o.balcony - 1) P.put(x + a, b + 1, Z, T.WALL, PZ | PY, MZ, skin); else if (a % bay === 0) for (let q = 1; q < fh; q++) P.put(x + a, b + q, Z, T.WALL, 0, PX | MX, skin); }
  return Object.assign(B, { x, z, w, d, H, fl: { n, fh, y: o.y || 0 }, box: [x, 0, z, x + w, H, z + d] });
}
// ---- 木造の家 ----
export function house(P, r, o) {
  const { x, z, w, d, n = 2, fh = 6, skin = SKIN.SIDING, roof = SKIN.KAWARA, pitch = .5, sag = 1 } = o, H = n * fh, eave = 2, alongX = o.alongX ?? w >= d, half = (alongX ? d : w) / 2, mid = (alongX ? z + d / 2 : x + w / 2), B = P.bld({ limit: 8, tint: o.tint, inTint: o.inTint, ivy: o.ivy, roofTint: o.roofTint, frame: [170, 160, 146] });
  const cx = x + w / 2 + (r() - .5) * w * .4, cz = z + d / 2; B.roofY = (X, Z) => { const t = Math.abs((alongX ? Z : X) - mid), l = alongX ? X - cx : Z - cz; return H + .4 + (half - t) * pitch - sag * Math.exp(-l * l / (w * w * .06)) * Math.max(0, 1 - t / (half + 2)); };
  const wins = {}; const W = (s, k, f) => { const key = s + f + (k / 5 | 0); return wins[key] ?? (wins[key] = r()); };
  for (let b = 0; b < H; b++) {
    const f = b / fh | 0, q = b % fh, deck = q === fh - 1 && b < H - 1;
    for (let a = 0; a < w; a++) for (let c = 0; c < d; c++) {
      const eX = a === 0 || a === w - 1, eZ = c === 0 || c === d - 1, X = x + a, Z = z + c, e = (a === 0 ? MX : 0) | (a === w - 1 ? PX : 0) | (c === 0 ? MZ : 0) | (c === d - 1 ? PZ : 0);
      if (eX && eZ) { P.put(X, b, Z, T.WOOD, e, 0, skin); continue; }
      if (eX || eZ) {
        const s = eZ ? (c ? 'pz' : 'mz') : (a ? 'px' : 'mx'), k = eZ ? a : c, len = eZ ? w : d, m = k % 5, on = W(s, k, f) < .72 && k > 1 && k < len - 2 && m > 0 && m < 4;
        if (o.door && s === 'pz' && f === 0 && k >= o.door && k < o.door + 3 && q < 5) continue;
        if (on && q > (s === 'pz' && f === 0 ? 0 : 1) && q < 5) { if (W(s, k + 50, f) < .35) continue; P.put(X, b, Z, T.WIN, e); continue; }
        P.put(X, b, Z, T.WOOD, e, eZ ? (c ? MZ : PZ) : (a ? MX : PX), skin); continue;
      }
      if (deck) { P.put(X, b, Z, T.SLAB, 0, MY, SKIN.BOARD); continue; }
      if ((a === (w >> 1) || (c === (d >> 1) && f === 0)) && !(q < 5 && (a + c) % 7 < 3)) P.put(X, b, Z, T.WOOD, 0, a === (w >> 1) ? PX | MX : PZ | MZ, SKIN.MORTAR);
    }
  }
  // 屋根と、妻側の三角の壁
  for (let a = -eave; a < w + eave; a++) for (let c = -eave; c < d + eave; c++) {
    const X = x + a, Z = z + c, y = B.roofY(X + .5, Z + .5), t = Math.ceil(y) - 1, e = (a === -eave ? MX : 0) | (a === w + eave - 1 ? PX : 0) | (c === -eave ? MZ : 0) | (c === d + eave - 1 ? PZ : 0);
    P.put(X, t, Z, T.ROOF, e | PY, 0, roof); const y2 = Math.min(B.roofY(X, Z), B.roofY(X + 1, Z), B.roofY(X, Z + 1), B.roofY(X + 1, Z + 1)); if (Math.ceil(y2) - 1 < t) P.put(X, t - 1, Z, T.ROOF, e | PY, 0, roof);
    if (a >= 0 && a < w && c >= 0 && c < d && (alongX ? a === 0 || a === w - 1 || a === (w >> 1) : c === 0 || c === d - 1 || c === (d >> 1))) for (let b = H; b < t; b++) if (!P.at(X, b, Z)) P.put(X, b, Z, T.WOOD, alongX ? (a ? PX : MX) : (c ? PZ : MZ), 0, skin);
  }
  return Object.assign(B, { x, z, w, d, H, fl: { n, fh, y: 0, wood: true }, roofed: false, box: [x, 0, z, x + w, H + half * pitch, z + d] });
}
// ---- 鉄骨の工場・倉庫 ----
export function shed(P, r, o) {
  const { x, z, w, d, h = 9, bay = 5, pitch = .35, skin = SKIN.SHEET } = o, alongX = o.alongX ?? w >= d, half = (alongX ? d : w) / 2, mid = alongX ? z + d / 2 : x + w / 2, saw = o.saw, B = P.bld({ limit: 12, tint: o.tint, ivy: o.ivy, roofTint: o.roofTint, frame: [150, 130, 110] });
  B.roofY = (X, Z) => { const v = alongX ? Z : X, u = alongX ? Z - z : X - x; return saw ? h + 1 + ((u % saw + saw) % saw) * .55 : h + 1 + (half - Math.abs(v - mid)) * pitch; };
  for (let a = 0; a < w; a++) for (let c = 0; c < d; c++) {
    const eX = a === 0 || a === w - 1, eZ = c === 0 || c === d - 1, X = x + a, Z = z + c, e = (a === 0 ? MX : 0) | (a === w - 1 ? PX : 0) | (c === 0 ? MZ : 0) | (c === d - 1 ? PZ : 0), fr = (alongX ? a : c) % bay === 0 || (alongX ? a === w - 1 : c === d - 1), side = alongX ? eZ : eX, y = B.roofY(X + .5, Z + .5), t = Math.ceil(y) - 1;
    P.put(X, t, Z, T.ROOF, PY | e, 0, skin); const y2 = Math.min(B.roofY(X + .01, Z + .01), B.roofY(X + .99, Z + .01), B.roofY(X + .01, Z + .99), B.roofY(X + .99, Z + .99)); if (Math.ceil(y2) - 1 < t) P.put(X, t - 1, Z, T.ROOF, e | PY, 0, skin);
    if (fr) for (const b of [t - 2, t - 1]) if (!P.at(X, b, Z)) P.put(X, b, Z, T.STEEL, 0, alongX ? PX | MX : PZ | MZ, SKIN.STEEL);
    const mc = o.mid && fr && Math.abs((alongX ? Z : X) - Math.floor(mid)) < .6;
    for (let b = 0; b < t; b++) { if (P.at(X, b, Z)) continue; if ((fr && (side || (eX || eZ) && (alongX ? c : a) % bay === 0)) || mc) P.put(X, b, Z, T.STEEL, 0, PX | MX | PZ | MZ, SKIN.STEEL); else if (eX || eZ) { const k = eZ ? a : c, s = eZ ? (c ? 'pz' : 'mz') : (a ? 'px' : 'mx'); if (o.door && s === (o.door[2] || 'pz') && k >= o.door[0] && k < o.door[1] && b < (o.door[3] || 7)) continue; if (b > h - 4 && b < h - 1 && (alongX ? eZ : eX)) { P.put(X, b, Z, T.WIN, e); continue; } if (b < 2 && !o.thinWall) P.put(X, b, Z, T.WALL, e, eZ ? (c ? MZ : PZ) : (a ? MX : PX), SKIN.CONC); else P.put(X, b, Z, T.SHEET, e, eZ ? (c ? MZ : PZ) : (a ? MX : PX), skin); } }
  }
  return Object.assign(B, { x, z, w, d, H: h, box: [x, 0, z, x + w, h + half * pitch, z + d] });
}
// ---- 塀 ----
export function wall(P, r, x, z, len, h, alongZ, skin = SKIN.BLOCK) { P.bld({ limit: 5, ratio: .1, tall: true, tint: tint('grey', .95) }); for (let k = 0; k < len; k++) { const hh = h - (r() < .22 ? 1 + (r() * 2 | 0) : 0); for (let b = 0; b < hh; b++) P.put(x + (alongZ ? 0 : k), b, z + (alongZ ? k : 0), T.BRICK, (alongZ ? PX | MX : PZ | MZ) | (b === h - 1 ? PY : 0), alongZ ? PX | MX : PZ | MZ, skin); } }
// ---- 煙突 ----
export function chimney(P, r, x, z, h, brick = true) { P.bld({ limit: 4, ratio: .3, tall: true }); for (let b = 0; b < h; b++) for (let a = 0; a < 3; a++) for (let c = 0; c < 3; c++) if (a !== 1 || c !== 1) P.put(x + a, b, z + c, T.BRICK, (a === 0 ? MX : 0) | (a === 2 ? PX : 0) | (c === 0 ? MZ : 0) | (c === 2 ? PZ : 0) | (b === h - 1 ? PY : 0), 0, brick ? SKIN.BRICK : SKIN.CONC); P.plane(x + 1, h - 1.5, z + 1, .8, 1, .4, .8, x); }
// ---- 丸い塔・タンク・サイロ。R(y) は高さごとの半径 ----
export function round(P, r, o) {
  const { x, z, h, R, t = 1.5, skin = SKIN.CONC, type = T.WALL } = o, B = P.bld({ limit: o.limit || 7, ring: { x: x + .5, z: z + .5, R, t }, tint: o.tint, ivy: o.ivy, roofTint: o.tint }), m = Math.ceil(Math.max(R(0), R(h), R(h / 2))) + 1;
  for (let b = 0; b < h; b++) for (let a = -m; a <= m; a++) for (let c = -m; c <= m; c++) { const l = Math.hypot(a, c), q = R(b); if (l > q || (l < q - t && !(o.lid && b === h - 1) && !(o.floor && b % o.floor === 0 && b))) continue; const A = Math.abs(a) >= Math.abs(c); P.put(x + a, b, z + c, l < q - t ? T.SLAB : type, (l > q - 1.3 ? PX | MX | PZ | MZ : 0) | PY, 0, skin); void A; }
  return Object.assign(B, { box: [x - m, 0, z - m, x + m, h, z + m] });
}
// ---- 貨物コンテナ ----
const CT = [[150, 62, 44], [50, 86, 122], [58, 104, 74], [168, 120, 40], [120, 122, 122], [92, 52, 48], [40, 60, 84]];
export function container(P, r, x, y, z, len, alongZ, hh = 4) { const q = CT[r() * CT.length | 0].map(v => v * 1.35), w = alongZ ? 4 : len, d = alongZ ? len : 4; P.bld({ limit: 22, tint: q, roofTint: q.map(v => v * .9), inTint: q.map(v => v * .5) }); const open = r() < .35; for (let a = 0; a < w; a++) for (let b = 0; b < hh; b++) for (let c = 0; c < d; c++) { const e = (a === 0 ? MX : 0) | (a === w - 1 ? PX : 0) | (c === 0 ? MZ : 0) | (c === d - 1 ? PZ : 0) | (b === hh - 1 ? PY : 0), side = e & 51; if (!side && b && b < hh - 1) continue; if (open && (alongZ ? c === d - 1 : a === w - 1) && b && b < hh - 1 && (alongZ ? a && a < w - 1 : c && c < d - 1)) continue; P.put(x + a, y + b, z + c, T.SHEET, e, side ? (side & PX ? MX : 0) | (side & MX ? PX : 0) | (side & PZ ? MZ : 0) | (side & MZ ? PZ : 0) : b ? MY : PY, SKIN.BOX); } }
// ---- 高架橋 ----
export function viaduct(P, r, o) { const { x, z, len, w = 7, h = 9, span = 12 } = o, B = P.bld({ limit: 9, tint: tint('grey'), ivy: o.ivy }); for (let a = 0; a < len; a++) for (let c = 0; c < w; c++) { const X = x + a, Z = z + c, e = (c === 0 ? MZ : 0) | (c === w - 1 ? PZ : 0) | (a === 0 ? MX : 0) | (a === len - 1 ? PX : 0), col = a % span < 2 && a % span >= 0 && (c === 1 || c === w - 2 || c === 2 || c === w - 3); if (col) for (let b = 0; b < h; b++) P.put(X, b, Z, T.COL, PX | MX | PZ | MZ, 0, SKIN.CONC); if (a % span < 2) P.put(X, h - 1, Z, T.COL, e | MY, 0, SKIN.CONC); P.put(X, h, Z, T.SLAB, e | PY | MY, 0, SKIN.CONC); if (c === 0 || c === w - 1) { P.put(X, h + 1, Z, T.WALL, e | PY, c ? MZ : PZ, SKIN.CONC); P.put(X, h + 2, Z, T.WALL, e | PY, c ? MZ : PZ, SKIN.CONC); } if ((c === 2 || c === w - 3) && w > 5) P.put(X, h + 1, Z, T.STEEL, PY, PZ | MZ | PY, SKIN.STEEL); } return Object.assign(B, { box: [x, 0, z, x + len, h + 3, z + w] }); }

// つたの生え方: 地面と日かげの側から、むらを作って這い上がる
export const ivy = (sd, k = 1, top = 6) => (x, y, z, d) => k * Math.max(0, noise(x * .35, y * .16, z * .35, sd) * 1.5 + .25 - y / top + (d === 5 || d === 1 ? .25 : 0));

export { h3 };
