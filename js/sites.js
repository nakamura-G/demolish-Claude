// 街区と敷地。それぞれ、見た目も構造も違う廃墟を組み立てる
import * as R from './ruins.js';
import { T } from './building.js';
import { SKIN } from './looks.js';
const { rc, house, shed, wall, chimney, round, container, viaduct, tint, ivy, rng } = R, { TILE, BRICK, MORTAR, SHEET, SIDING, KAWARA, CONC, TIN } = SKIN, pick = (r, a) => a[r() * a.length | 0];
const glassy = fh => (s, k, len, f, q) => k > 0 && k < len - 1 && q >= 1 && q <= fh - 2 && k % 5 !== 0;

// lots: 建物の範囲はおおむね x 14〜66, z 6〜40（手前=z大 は作業場所と回収口）
const DISTRICTS = [
  { id: 'jutaku', name: '廃住宅街', u: .62, note: '木造の家とブロック塀。大槌でも壊せる', haze: [0xb9b09f, 0x8fa3b3], lots: [
    { name: '角の平屋', build(P, r) {
      const B = house(P, r, { x: 24, z: 22, w: 17, d: 12, n: 1, fh: 6, skin: MORTAR, tint: tint('cream'), inTint: tint('green'), ivy: ivy(5, .9, 7), door: 9 }); void B;
      
      wall(P, r, 20, 40, 12, 4, false); wall(P, r, 19, 24, 16, 4, true);
      house(P, r, { x: 46, z: 24, w: 8, d: 9, n: 1, fh: 6, skin: SHEET, roof: SHEET, tint: tint('grey'), pitch: .3, alongX: false }); 
    } },
    { name: '二階建ての空き家', build(P, r) {
      house(P, r, { x: 20, z: 20, w: 20, d: 14, n: 2, fh: 6, tint: [205, 188, 160], ivy: ivy(5, 1, 6), door: 6 }); 
      house(P, r, { x: 47, z: 24, w: 13, d: 12, n: 1, fh: 6, skin: MORTAR, roof: SHEET, tint: tint('cream'), pitch: .35 }); 
      wall(P, r, 17, 42, 16, 4, false); wall(P, r, 42, 19, 5, 4, true);
    } },
    { name: '古い長屋', build(P, r) {
      house(P, r, { x: 14, z: 20, w: 34, d: 11, n: 1, fh: 6, tint: [190, 176, 152], ivy: ivy(9, 1, 7), door: 4 }); 
      house(P, r, { x: 52, z: 16, w: 13, d: 17, n: 2, fh: 6, skin: MORTAR, tint: tint('sand'), roofTint: [230, 170, 140], ivy: ivy(4, 1, 7), alongX: false }); 
      wall(P, r, 14, 38, 22, 4, false);
    } },
  ] },
  { id: 'shoten', name: '商店街', u: .78, note: '軒を連ねた店舗。壁を共有し、連なって崩れる', haze: [0xb6ab9b, 0x93a2ab], lots: [
    { name: '看板建築の三軒', build(P, r) {
      const S = [['pink', T.WALL, TILE], ['cream', T.WALL, SKIN.RC], ['white', T.BRICK, BRICK]]; let x = 16;
      for (let i = 0; i < 3; i++) { const w = [14, 16, 13][i], n = [2, 3, 2][i]; rc(P, r, { x, z: 20, w, d: 13, n, fh: 5, bay: 5, wall: S[i][1], skin: S[i][2], tint: tint(S[i][0]), inTint: tint(pick(r, ['green', 'cream', 'blue'])), ivy: ivy(3 + i, .8, 7), door: [2, w - 3], win: (s, k, len, f, q) => s === 'pz' ? k > 0 && k < len - 1 && q > 0 && q < 4 && k % 5 : s === 'mz' && k % 4 === 2 && q === 2 }); if (i === 0) if (i === 1) { } if (i === 2) x += w; }
      wall(P, r, 61, 22, 10, 4, true);
    } },
    { name: '市場の大屋根', build(P, r) {
      shed(P, r, { x: 16, z: 14, w: 36, d: 18, h: 9, bay: 6, door: [0, 36, 'pz', 7], mid: true, tint: tint('green'), roofTint: tint('grey'), pitch: .4, thinWall: true }); 
      rc(P, r, { x: 54, z: 18, w: 11, d: 12, n: 3, fh: 5, bay: 5, wall: T.BRICK, skin: BRICK, inTint: tint('cream'), ivy: ivy(7, 1, 9), door: [4, 7] }); 
      for (let i = 0; i < 4; i++) { house(P, r, { x: 17 + i * 9, z: 36, w: 7, d: 5, n: 1, fh: 5, skin: SHEET, roof: SHEET, tint: pick(r, [tint('cream'), tint('blue'), tint('pink')]), pitch: .25 }); }
    } },
    { name: '映画館跡', build(P, r) {
      rc(P, r, { x: 20, z: 12, w: 30, d: 20, n: 3, fh: 6, bay: 6, wall: T.WALL, skin: TILE, tint: tint('sand'), inTint: tint('pink'), ivy: ivy(8, 1, 8), door: [10, 20], win: (s, k, len, f, q) => s === 'pz' && f === 1 && k % 6 > 1 && q > 0 && q < 5, shaft: [6, 24, 6, 18] }); 
      rc(P, r, { x: 53, z: 20, w: 11, d: 12, n: 4, fh: 5, bay: 5, tint: tint('blue'), ivy: ivy(2, .8, 7) }); 
    } },
  ] },
  { id: 'danchi', name: '団地', u: 1, note: '五階建ての住棟。ベランダと床板が何層も重なる', haze: [0xb3aa9a, 0x8ea0ae], lots: [
    { name: '五号棟', build(P, r) {
      rc(P, r, { x: 18, z: 18, w: 36, d: 11, n: 5, fh: 4, bay: 5, tint: tint('cream'), inTint: tint('green'), ivy: ivy(3, 1, 9), balcony: 2, win: (s, k, len, f, q) => (s === 'pz' ? k % 5 > 0 && q < 3 : k % 5 > 1 && k % 5 < 4 && q > 0 && q < 3) && s[1] === 'z', limit: 10 }); 
      rc(P, r, { x: 60, z: 24, w: 6, d: 7, n: 1, fh: 5, bay: 5, tint: tint('grey'), win: () => false, door: [2, 4] });
    } },
    { name: '給水塔と十号棟', build(P, r) {
      rc(P, r, { x: 14, z: 17, w: 26, d: 11, n: 5, fh: 4, bay: 5, tint: tint('pink'), inTint: tint('cream'), ivy: ivy(13, 1, 8), balcony: 2, win: (s, k, len, f, q) => s[1] === 'z' && k % 5 > 0 && q < 3 }); 
      round(P, r, { x: 53, z: 22, h: 26, R: y => y < 17 ? 2.6 : 2.6 + Math.min(4, (y - 16) * 1.3) - Math.max(0, y - 23) * .8, t: 1.5, lid: true, floor: 17, tint: tint('white'), ivy: ivy(6, 1, 10) }); 
      wall(P, r, 42, 34, 18, 4, false);
    } },
    { name: '向かい合う二棟', build(P, r) {
      rc(P, r, { x: 16, z: 8, w: 40, d: 10, n: 5, fh: 4, bay: 5, tint: tint('sand'), inTint: tint('blue'), ivy: ivy(23, 1, 9), win: (s, k, len, f, q) => s[1] === 'z' && k % 5 > 0 && q > 0 && q < 3 }); 
      rc(P, r, { x: 24, z: 27, w: 28, d: 9, n: 4, fh: 4, bay: 5, tint: tint('cream'), inTint: tint('green'), ivy: ivy(33, 1, 7), win: (s, k, len, f, q) => s[1] === 'z' && k % 5 > 0 && q > 0 && q < 3 }); 
    } },
  ] },
  { id: 'kogyo', name: '工業地帯', u: 1.05, note: '鉄骨の工場。鉄がたくさん採れる', haze: [0xb0a28e, 0x9a9f9f], lots: [
    { name: 'のこぎり屋根の工場', build(P, r) {
      shed(P, r, { x: 15, z: 13, w: 40, d: 20, h: 10, bay: 5, saw: 7, door: [16, 23, 'pz', 8], mid: true, tint: tint('grey'), ivy: ivy(5, .8, 7) }); chimney(P, r, 60, 16, 32);
    } },
    { name: 'れんが倉庫', build(P, r) {
      rc(P, r, { x: 16, z: 14, w: 38, d: 16, n: 2, fh: 7, bay: 6, wall: T.BRICK, skin: BRICK, inTint: tint('white'), ivy: ivy(15, 1.1, 10), door: [14, 20], win: (s, k, len, f, q) => k % 4 === 2 || k % 4 === 3 ? q > 1 && q < 5 : false, limit: 8 }); 
      round(P, r, { x: 61, z: 20, h: 17, R: y => 4.2 - Math.max(0, y - 14) * .9, t: 1.2, lid: true, type: T.SHEET, skin: TIN, tint: tint('white', 1.05) }); chimney(P, r, 58, 30, 26);
    } },
    { name: '製鉄所の一角', build(P, r) {
      shed(P, r, { x: 14, z: 8, w: 30, d: 16, h: 16, bay: 6, pitch: .4, door: [8, 18, 'pz', 12], mid: false, tint: tint('brown') }); 
      round(P, r, { x: 53, z: 18, h: 30, R: y => y < 6 ? 6 : y < 20 ? 5 - (y - 6) * .06 : 4.2 - (y - 20) * .16, t: 1.6, floor: 9, type: T.SHEET, skin: SKIN.STEEL, tint: [180, 170, 160] }); 
      shed(P, r, { x: 16, z: 28, w: 26, d: 9, h: 6, bay: 5, pitch: .3, tint: tint('blue'), door: [3, 10, 'pz', 5] }); chimney(P, r, 64, 30, 30, false);
    } },
  ] },
  { id: 'office', name: 'オフィス街', u: 1.55, note: '八階建ての骨組み。柱を抜くと上が落ちてくる', haze: [0xaeaaa2, 0x8798a8], lots: [
    { name: '中央ビル', build(P, r) {
      rc(P, r, { x: 24, z: 12, w: 26, d: 17, n: 10, fh: 3, bay: 5, skin: TILE, tint: tint('grey'), inTint: tint('cream'), ivy: ivy(3, .8, 7), win: glassy(3), limit: 11, shaft: [11, 15, 6, 10], door: [11, 15] }); 
      rc(P, r, { x: 55, z: 20, w: 11, d: 12, n: 5, fh: 3, bay: 5, tint: tint('sand'), win: glassy(3), ivy: ivy(8, 1, 7) }); 
    } },
    { name: '銀行と雑居ビル', build(P, r) {
      rc(P, r, { x: 15, z: 14, w: 22, d: 16, n: 4, fh: 4, bay: 4, wall: T.BRICK, skin: BRICK, inTint: tint('white'), ivy: ivy(5, 1, 9), door: [8, 13], win: (s, k, len, f, q) => k % 4 === 2 && q > 0 && q < 3 }); 
      rc(P, r, { x: 42, z: 12, w: 20, d: 16, n: 11, fh: 3, bay: 5, tint: tint('blue'), inTint: tint('green'), win: glassy(3), ivy: ivy(9, .8, 7), limit: 11 }); 
    } },
    { name: '高架下', build(P, r) {
      viaduct(P, r, { x: 12, z: 30, len: 56, w: 8, h: 9, span: 14, ivy: ivy(3, 1, 9) }); 
      rc(P, r, { x: 18, z: 8, w: 22, d: 14, n: 9, fh: 3, bay: 5, tint: tint('cream'), inTint: tint('blue'), win: glassy(3), ivy: ivy(12, .8, 8), limit: 11 }); 
    } },
  ] },
  { id: 'kowan', name: '港湾地区', u: 1.25, note: '積み上がった貨物箱と荷さばき場。鉄の山', haze: [0xa9aaa6, 0x7f97a8], lots: [
    { name: '貨物置き場', build(P, r) {
      for (let row = 0; row < 3; row++) for (let i = 0; i < 4; i++) { const h = 1 + (r() * 4 | 0); for (let k = 0; k < h; k++) container(P, r, 14 + i * 12 + (k ? (r() * 2 | 0) : 0), k * 4, 10 + row * 7, r() < .4 && i < 3 ? 11 : 10, false); }
      rc(P, r, { x: 62, z: 14, w: 6, d: 9, n: 3, fh: 4, bay: 5, tint: tint('white'), ivy: ivy(4, .6, 6) }); 
      for (let i = 0; i < 3; i++) container(P, r, 18 + i * 14, 0, 33, 10, false);
    } },
    { name: '冷凍倉庫', build(P, r) {
      rc(P, r, { x: 16, z: 10, w: 34, d: 18, n: 4, fh: 5, bay: 6, skin: CONC, tint: tint('white'), inTint: tint('blue'), ivy: ivy(8, .7, 7), door: [6, 28], win: (s, k, len, f, q) => k % 6 === 3 && q === 3 }); 
      for (let i = 0; i < 5; i++) container(P, r, 54 + (i % 2), (i / 2 | 0) * 4, 14 + (i % 2) * 6, 10, false); container(P, r, 20, 0, 33, 10, false); container(P, r, 34, 0, 34, 10, false);
    } },
  ] },
  { id: 'kousou', name: '高層ビル街', u: 2.3, note: '見上げるほどの塔。大型機でなければ途方もない', haze: [0xa9a8a4, 0x7a90a4], lots: [
    { name: '高層オフィス棟', build(P, r) {
      rc(P, r, { x: 28, z: 13, w: 21, d: 16, n: 13, fh: 3, bay: 5, skin: TILE, tint: tint('grey', 1.05), inTint: tint('cream'), win: (s, k, len, f, q) => k % 5 > 0 && q < 2, limit: 12, shaft: [8, 13, 6, 10], parapet: 1, ivy: ivy(3, .6, 6) }); 
      rc(P, r, { x: 54, z: 20, w: 12, d: 11, n: 5, fh: 3, bay: 4, tint: tint('blue'), win: (s, k, len, f, q) => k % 4 > 0 && q < 2 }); rc(P, r, { x: 13, z: 18, w: 11, d: 13, n: 6, fh: 3, bay: 5, tint: tint('sand'), win: (s, k, len, f, q) => k % 5 > 0 && q < 2 }); 
    } },
    { name: '双子の塔', build(P, r) {
      for (let i = 0; i < 2; i++) { const x = 17 + i * 25; rc(P, r, { x, z: 14, w: 17, d: 15, n: i ? 13 : 9, fh: 3, bay: 4, tint: tint(i ? 'white' : 'grey'), inTint: tint('green'), win: (s, k, len, f, q) => k % 4 > 0 && q < 2, limit: 12, shaft: [6, 11, 5, 10] }); if (i) { } else { } }
      rc(P, r, { x: 34, z: 16, w: 8, d: 10, n: 3, fh: 3, bay: 4, tint: tint('sand'), win: glassy(3) }); 
    } },
  ] },
  { id: 'kyodai', name: '巨大産業施設', u: 2.6, note: '冷却塔と発電所。街でいちばん大きな仕事', haze: [0xa8a296, 0x8394a2], lots: [
    { name: '冷却塔', build(P, r) {
      round(P, r, { x: 30, z: 20, h: 37, R: y => 9.3 + Math.pow((y - 26) / 26, 2) * 5.2, t: 1.9, skin: CONC, tint: tint('white', 1.02), ivy: ivy(6, 1, 9), limit: 14 }); 
      shed(P, r, { x: 48, z: 12, w: 19, d: 20, h: 13, bay: 5, pitch: .4, tint: tint('blue'), door: [5, 13, 'pz', 9] }); round(P, r, { x: 55, z: 37, h: 9, R: () => 3.6, t: 1.2, lid: true, type: T.SHEET, skin: TIN, tint: tint('white') });
    } },
    { name: '発電所本館', build(P, r) {
      shed(P, r, { x: 14, z: 10, w: 36, d: 20, h: 20, bay: 6, pitch: .35, tint: tint('grey'), door: [12, 24, 'pz', 14], mid: true }); 
      rc(P, r, { x: 51, z: 12, w: 15, d: 16, n: 10, fh: 3, bay: 5, tint: tint('cream'), win: glassy(3), ivy: ivy(5, .7, 7) }); round(P, r, { x: 20, z: 36, h: 38, R: y => 2.9 - y * .025, t: 1.4, skin: CONC, tint: tint('white') }); round(P, r, { x: 60, z: 36, h: 36, R: y => 2.9 - y * .025, t: 1.4, skin: CONC, tint: tint('white') }); 
    } },
  ] },
];
const LOTS = []; DISTRICTS.forEach(d => d.lots.forEach(l => { l.d = d; LOTS.push(l); }));

// ---------- 世界のための新しい設計 ----------
const { PX, MX, PY, MY, PZ, MZ } = R, open = () => true;
// 最初の1棟: 小さな二階建て
function office0(P, r) {
  rc(P, r, { x: 22, z: 19, w: 23, d: 13, n: 2, fh: 6, bay: 6, skin: SKIN.RC, tint: tint('white', .98), inTint: tint('cream'), ivy: ivy(5, 1.15, 13), limit: 9, win: (s, k, len, f, q) => k % 6 > 1 && k % 6 < 5 && q > 1 && q < 5, door: [13, 17] });
  
}
// 廃駅: ホーム、上屋、駅舎、取り残された客車
function station(P, r) {
  const B = P.bld({ limit: 12, tint: tint('grey') }); void B; for (let a = 0; a < 46; a++) for (let c = 0; c < 8; c++) for (let b = 0; b < 2; b++) if (!(b === 0 && a % 6 && c > 0 && c < 7)) P.put(14 + a, b, 14 + c, b ? T.SLAB : T.WALL, (b ? PY : 0) | (a === 0 ? MX : 0) | (a === 45 ? PX : 0) | (c === 0 ? MZ : 0) | (c === 7 ? PZ : 0), 0, SKIN.CONC); 
  P.bld({ limit: 13, tint: tint('white'), roofTint: tint('brown'), frame: [150, 130, 110] }); for (let a = 0; a < 38; a++) for (let c = 0; c < 10; c++) { const fr = a % 7 === 1; if (fr && (c === 3 || c === 6)) for (let b = 2; b < 9; b++) P.put(18 + a, b, 13 + c, T.STEEL, 0, PX | MX | PZ | MZ, SKIN.STEEL); if (fr) P.put(18 + a, 9, 13 + c, T.STEEL, 0, PX | MX, SKIN.STEEL); P.put(18 + a, 10, 13 + c, T.ROOF, PY | (a === 0 ? MX : 0) | (a === 37 ? PX : 0) | (c === 0 ? MZ : 0) | (c === 9 ? PZ : 0), 0, SHEET); } 
  train(P, 16, 26, 38, 'blue'); 
  house(P, r, { x: 56, z: 24, w: 10, d: 14, n: 1, fh: 6, skin: MORTAR, tint: tint('cream'), roofTint: [220, 170, 145], ivy: ivy(9, 1, 7), alongX: false }); 
}
function train(P, x, z, len, col) {   // 客車。鉄の箱に窓が並ぶ
  P.bld({ limit: 20, tint: tint(col), roofTint: tint('grey'), inTint: tint('cream') }); for (let a = 0; a < len; a++) for (let c = 0; c < 6; c++) for (let b = 0; b < 7; b++) { const eX = a === 0 || a === len - 1, eZ = c === 0 || c === 5, e = (a === 0 ? MX : 0) | (a === len - 1 ? PX : 0) | (c === 0 ? MZ : 0) | (c === 5 ? PZ : 0) | (b === 6 ? PY : 0); if (b === 0) { if (a % 9 < 3 && eZ) P.put(x + a, 0, z + c, T.STEEL, e, 0, SKIN.STEEL); continue; } if (b > 1 && b < 6 && !eX && !eZ) continue; if ((b === 3 || b === 4) && eZ && a % 6 && !eX) { P.put(x + a, b, z + c, T.WIN, e); continue; } P.put(x + a, b, z + c, b === 1 ? T.STEEL : T.SHEET, e, 0, b === 1 ? SKIN.STEEL : SKIN.BOX); }
}
// 高架道路。世界の高架と同じ高さ・向きで、南北にのびる
export const HWY = { h: 13, w: 13 };
function highway(P, r, k) {
  const { h, w } = HWY, x = 34, B = P.bld({ limit: 9, tint: tint('grey', 1.05), ivy: ivy(3 + k, 1.1, 14) }); void B;
  for (let c = 4; c < 76; c++) for (let a = 0; a < w; a++) { const X = x + a, e = (a === 0 ? MX : 0) | (a === w - 1 ? PX : 0) | (c === 4 ? MZ : 0) | (c === 75 ? PZ : 0), q = (c - 10) % 19; if (q >= 0 && q < 3) { if (a > 3 && a < w - 4) for (let b = 0; b < h - 2; b++) P.put(X, b, c, T.COL, PX | MX | PZ | MZ, 0, CONC); if (a > 0 && a < w - 1) for (const b of [h - 2, h - 1]) if (b === h - 1 || (a > 1 && a < w - 2)) P.put(X, b, c, T.COL, PX | MX | PZ | MZ | MY, 0, CONC); } P.put(X, h, c, T.SLAB, e | PY | MY, 0, CONC); if (a === 0 || a === w - 1) for (const b of [h + 1, h + 2]) P.put(X, b, c, T.WALL, e | (b === h + 2 ? PY : 0), a ? MX : PX, CONC); }
  if (k === 0) { house(P, r, { x: 55, z: 16, w: 10, d: 13, n: 1, fh: 5, skin: SHEET, roof: SHEET, tint: tint('blue'), pitch: .3, alongX: false }); }
  else if (k === 1) { for (let i = 0; i < 3; i++) container(P, r, 54, 0, 14 + i * 9, 10, false); }
  else { rc(P, r, { x: 14, z: 20, w: 12, d: 12, n: 2, fh: 5, bay: 5, tint: tint('sand'), ivy: ivy(8, 1, 9) }); }
}
// 岸壁の荷役クレーンと、打ち上げられた貨物船の船首
function quay(P, r) {
  P.bld({ limit: 16, tint: [214, 120, 80], tall: true }); const st = (a, b, c) => P.put(a, b, c, T.STEEL, PX | MX | PZ | MZ, 0, SKIN.STEEL);
  for (const X of [18, 32]) for (const Z of [14, 28]) for (let b = 0; b < 27; b++) for (let i = 0; i < 2; i++) for (let k = 0; k < 2; k++) st(X + i, b, Z + k); for (const b of [12, 13, 25, 26]) { for (let a = 18; a < 34; a++) for (const Z of [14, 15, 28, 29]) st(a, b, Z); for (let c = 14; c < 30; c++) for (const X of [18, 19, 32, 33]) st(X, b, c); }
  for (let c = 4; c < 46; c++) for (const X of [22, 28]) { st(X, 27, c); st(X + 1, 27, c); if (c % 3 === 0) for (let a = X; a < 29 && X === 22; a++) st(a, 27, c); } for (let b = 28; b < 36; b++) for (const X of [22, 28]) { st(X, b, 26); st(X + 1, b, 26); } for (let a = 22; a < 30; a++) st(a, 35, 26); 
  P.bld({ limit: 14, tint: [120, 96, 92], roofTint: tint('brown'), inTint: tint('brown') }); const L0 = 34; for (let c = 0; c < L0; c++) for (let b = 0; b < 15; b++) { const t = c / L0, k = Math.min(1, (1 - t) * 2.1), hw = Math.max(0, (7.2 * Math.sqrt(k)) * (.62 + .38 * b / 14)), H = 12 + (t > .7 ? 3 : 0); if (b >= H) continue; for (let a = -8; a <= 8; a++) { const d = Math.abs(a); if (d > hw) continue; const shell = d > hw - 1.25 || c === 0 || (1 - t) * 2.1 < .35, deck = b === 9; if (b === H - 1 && !shell) continue; if (!shell && !deck && b > 0) continue; P.put(50 + a, b, 6 + c, deck && !shell ? T.SLAB : T.SHEET, (a < 0 ? MX : PX) | (c === L0 - 1 || k < .5 ? PZ : 0) | (c === 0 ? MZ : 0) | (b === H - 1 || deck ? PY : 0), 0, deck && !shell ? SKIN.CONC : SKIN.STEEL); } } 
}
// ---------- 山の上の巨大廃墟。柱と床だけになった、とてつもなく大きな建物の一部ずつ ----------
const frame = (P, r, x, z, w, d, n, fh, bay, o = {}) => rc(P, r, { x, z, w, d, n, fh, bay, skin: CONC, tint: tint('grey', (o.k || .94) * .86), inTint: tint('grey', .6), limit: 14, parapet: o.parapet ?? 1, ivy: ivy(x + z, .8, 9), win: (s, k, len, f, q) => s !== 'mz' && k % bay > 1 && k % bay < bay - (bay > 6 ? 1 : 0) && q < fh - 1 - (o.sill || 0) && !(o.solid && o.solid(s, k, f)), open: open, ...o.rc });
// 横350マス・高さ59マスの、1つの建物。計算も1つの敷地で行う（2.19 から。区間に分けない）
// g は建物全体での横の位置。裂けた主塔、脇の塔、円筒の塔、アーチの並ぶ台座、その上に折れ残った列柱でできている。
// 欠けた姿・折れた柱は作者の指定（2.25）。足元に瓦礫は置かない。主塔の奥の左側は、屋上までの階段が通るので欠かない
function fort(P) {
  const ox = P.ox = -5; P.x0 = 5; P.x1 = 355; const X = g => g - ox, FT = SKIN.FORT;
  const F = (sd, g, z, w, d, y, n, fh, bay, o) => frame(P, rng(sd * 977 + 31), X(g), z, w, d, n, fh, bay, { ...o, rc: { y, ivy: null, skin: FT, ...(o.rc || {}) } });
  const B = (g, ...a) => P.bite(X(g), ...a), C = (g, ...a) => P.plane(X(g), ...a), pil = m => ({ solid: (s, q, f) => q % m > m - 4 || f % 4 === 3 }), put = (g, b, c, t, e) => P.put(X(g), b, c, t, e, 0, FT), block = (k, l = 30) => P.bld({ limit: l, tint: tint('grey', k), roofTint: tint('grey', k * .94) });
  // 縦に細長い窓の間を、下から上まで通る柱が埋める（主塔の顔）。アーチ: 窓の上を丸く
  const slit = (m, fh) => (s, k, len, f, q) => s !== 'mz' && k % m > 0 && k % m < m - 1 && !(f % 4 === 3 && q > 1) && q < fh - 1, arch = (m, fh) => (s, k, len, f, q) => { const t = Math.abs(k % m - m / 2) / (m / 2 - 1.2); return s !== 'mz' && t < 1 && q < fh - 1.2 - (1 - Math.sqrt(1 - t * t)) * (fh * .55); };
  // 塔。中へ台座の床が入り込まないよう、塔の場所を先に取っておく（階段が最上階まで通るため）
  const tower = (...a) => { const b = F(...a); P.hold.push([b.x, b.z, b.x + b.w, b.z + b.d, b.H, P.bi]); };
  // 主塔: 正面の右上から中ほどまで大きく裂けて、中の床がむき出し。左の肩は斜めに折れている
  tower(1, 228, 9, 28, 23, 0, 11, 5, 7, { k: 1.03, parapet: 2, rc: { win: slit(4, 5) } }); B(247, 49, 33, 8.5, 14, 13, 1.9, 4); B(245, 31, 33, 5.5, 9, 6.5, 1.6, 7); B(257, 38, 21, 4, 7, 6, 1.6, 2); C(230, 53, 31, -.8, .75, .8, 1.7, 9);
  // 第2の塔（左）: 右の肩が大きく斜めに落ち、正面の下のほうに穴
  tower(2, 98, 10, 17, 19, 0, 10, 4, 5, { k: 1, parapet: 2, rc: { win: slit(4, 4) } }); C(112, 38, 24, .8, .75, .6, 1.7, 5); B(101, 20, 29, 4.5, 6, 5, 1.4, 3);
  tower(3, 6, 10, 11, 17, 0, 4, 4, 5, { k: .92 }); C(9, 14, 24, -.8, .8, .6, 1.5, 2); tower(4, 291, 10, 12, 17, 0, 7, 4, 5, { k: .97, ...pil(5) }); C(300, 25, 22, .8, .8, .6, 1.6, 7); tower(5, 332, 10, 12, 18, 0, 5, 4, 5, { k: .9 }); C(340, 17, 24, .9, .7, .5, 1.6, 3); tower(6, 172, 10, 11, 16, 0, 8, 4, 5, { k: .95, rc: { win: slit(5, 4) } }); C(174, 30, 22, -.6, .9, .7, 1.6, 6); tower(7, 52, 10, 10, 15, 0, 5, 4, 4, { k: .93 }); C(59, 18, 20, .7, .8, .6, 1.5, 9);
  // 主塔の両肩。段々に低くなる
  tower(8, 214, 12, 14, 18, 0, 8, 5, 6, { k: .98, rc: { win: slit(5, 5) } }); C(217, 37, 26, -.7, .8, .5, 1.7, 3); tower(9, 256, 12, 13, 18, 0, 6, 5, 6, { k: .96, rc: { win: slit(5, 5) } }); B(268, 28, 24, 6, 6, 9, 1.6, 8);
  // 円筒の塔（縦のひだつき）。上が斜めに割れて、中の空洞が見える
  const drum = (g, z, h, r0, fl, k) => { R.round(P, null, { x: X(g), z, h, R: y => r0 + (y < 3 ? 1 : 0) + (y % 12 > 9 ? .9 : 0) - y * .012, t: 1.7, skin: FT, tint: tint('grey', k), floor: fl, limit: 20 }); for (let a = 0; a < 16; a++) { const x = Math.round(Math.cos(a * .3927) * (r0 + 1.2)), c = Math.round(Math.sin(a * .3927) * (r0 + 1.2)); for (let b = 0; b < h - 3 - a * 7 % 9; b++) put(g + x, b, z + c, T.WALL, PX | MX | PZ | MZ); } P.hold.push([X(g) - 9, z - 9, X(g) + 10, z + 10, h, P.bi]); };
  drum(140, 20, 36, 7.4, 9, 1); C(143, 31, 23, .6, .8, .7, 1.8, 4); B(136, 14, 29, 4, 6, 4, 1.3, 6); drum(314, 19, 30, 6.6, 8, .95); C(311, 25, 22, -.7, .8, .6, 1.8, 8); drum(78, 19, 25, 6, 8, .92); C(80, 20, 22, .5, .9, .7, 1.6, 3);
  // 主塔の正面を縦に走る太い柱と、裾の控え壁。高さはばらばらに折れている
  block(.98); for (const [g, h] of [[227, 44], [231, 50], [235, 57], [239, 41], [243, 27], [247, 21], [251, 31], [255, 50]]) for (let b = 0; b < h; b++) for (let q = 0; q < 2; q++) for (let c = 0; c < (b < h - 9 ? 2 : 1); c++) if (b < h - 2 || q === (g & 2) / 2) put(g + q, b, 32 + c, T.WALL, PX | MX | PZ | (b === h - 1 ? PY : 0)); for (const [g, h] of [[98, 38], [102, 41], [106, 34], [110, 24], [114, 17]]) for (let b = 0; b < h; b++) for (let c = 0; c < (b < h - 7 ? 2 : 1); c++) put(g, b, 29 + c, T.WALL, PX | MX | PZ | (b === h - 1 ? PY : 0));
  const fin = (g, z, h, dp0, wd = 2) => { for (let b = 0; b < h; b++) { const dp = Math.round(Math.pow(1 - b / h, 1.25) * dp0); for (let c = 0; c < dp; c++) for (let q = 0; q < wd; q++) if (!(b > 1 && b < h * .3 && c > dp * .2 && c < dp * .62)) put(g + q, b, z + c, T.WALL, PX | MX | (c === dp - 1 ? PZ | PY : 0)); } };   // 中ほどに穴のあいた、大きな三角の控え壁
  for (const [g, h, d] of [[224, 27, 11], [232, 38, 12], [240, 30, 12], [248, 18, 9], [256, 33, 12]]) fin(g, 34, h, d); for (const [g, h, d] of [[97, 27, 11], [105, 32, 12], [113, 20, 10], [172, 24, 9], [181, 19, 9], [20, 13, 7], [44, 15, 8], [288, 20, 9], [302, 16, 8], [330, 14, 7]]) fin(g, 37, h, d);
  // 台座と、塔へ向かって段々に高くなる階。正面はアーチの並び。所々で大きく抜け落ちている
  const bites = L => { for (const [g, y, z, a, b, c, d] of L) B(g, y, z, a, b, c, 1.8, d); };
  F(10, 2, 6, 346, 31, 0, 1, 8, 10, { k: .9, rc: { win: arch(10, 8) } }); bites([[33, 8, 36, 9, 6, 8, 4], [70, 6, 37, 8, 7, 6, 6], [155, 7, 37, 9, 6, 7, 2], [203, 8, 36, 7, 5, 6, 5], [276, 7, 37, 10, 7, 7, 7], [321, 8, 33, 8, 6, 9, 3], [346, 6, 22, 6, 8, 9, 6]]);
  F(11, 26, 6, 304, 25, 8, 1, 7, 8, { k: .96, rc: { win: arch(8, 7) } }); bites([[31, 14, 22, 8, 7, 10, 2], [68, 14, 28, 9, 6, 7, 7], [125, 14, 28, 7, 6, 7, 4], [160, 14, 29, 8, 5, 6, 3], [196, 14, 29, 6, 5, 5, 9], [281, 14, 28, 8, 6, 7, 5], [326, 13, 19, 8, 7, 11, 8]]);
  F(12, 78, 6, 206, 20, 15, 1, 6, 8, { k: 1, rc: { win: arch(8, 6) } }); bites([[82, 20, 16, 8, 6, 10, 6], [122, 20, 23, 7, 6, 8, 2], [159, 20, 22, 8, 5, 7, 8], [205, 20, 23, 7, 5, 6, 4], [278, 20, 15, 9, 7, 10, 7]]);
  F(13, 150, 6, 120, 16, 21, 1, 6, 7, { k: .94, rc: { win: arch(7, 6) } }); bites([[152, 26, 13, 7, 6, 9, 3], [191, 26, 19, 7, 5, 7, 6], [266, 25, 13, 7, 6, 9, 2]]); F(14, 190, 7, 24, 12, 27, 1, 6, 7, { k: .98 }); bites([[192, 32, 12, 6, 6, 8, 5]]);
  // 屋根の上に骨組みだけ残った列柱。梁は所々で落ち、柱の高さもそろわない
  const bones = (g, w, y, z, h, m, sd) => { const r = rng(sd * 331 + 7); block(.97, 7); for (let k = 0; k <= w; k += m) for (const c of [z, z + 5]) { const H = h - (r() < .35 ? 2 + (r() * (h - 3) | 0) : 0), on = k + m <= w && r() < .72; for (let b = 0; b < H; b++) for (let q = 0; q < 2; q++) put(g + k + q, y + b, c, T.COL, PX | MX | PZ | MZ | (b === H - 1 ? PY : 0)); if (H === h && on) for (let q = 2; q < m; q++) for (const b of [h - 2, h - 1]) if (b === h - 1 || q < 4 || q > m - 3) put(g + k + q, y + b, c, T.COL, PZ | MZ | PY | MY); if (H === h && c === z) for (let q = 1; q < 5; q++) if (r() < .85) put(g + k, y + h - 1, z + q, T.COL, PX | MX | PY | MY); } };
  bones(4, 20, 9, 22, 7, 5, 1); bones(29, 22, 16, 20, 6, 5, 2); bones(29, 22, 16, 9, 7, 7, 3); bones(63, 8, 16, 21, 5, 4, 4); bones(84, 12, 22, 16, 7, 6, 5); bones(116, 14, 22, 15, 7, 7, 6); bones(151, 20, 28, 12, 7, 5, 7); bones(184, 5, 28, 13, 6, 5, 8); bones(192, 20, 34, 9, 8, 5, 9); bones(270, 12, 22, 14, 7, 6, 10); bones(304, 5, 16, 18, 6, 5, 11); bones(322, 8, 16, 18, 6, 4, 12); bones(118, 40, 16, 27, 5, 8, 13); bones(186, 26, 16, 27, 5, 6, 14); bones(270, 20, 16, 27, 5, 6, 15); bones(8, 90, 9, 33, 4, 9, 16); bones(120, 100, 9, 33, 4, 10, 17); bones(262, 78, 9, 33, 4, 9, 18);
  for (const b of P.blds) b.deep = true;   // 黒ずんだ色にする印
}

// ---------- 世界。敷地の置き場所（m。x=東, z=南が正, y=地面の高さ）と、入れるようになる順 ----------
// x,z は計算の原点。横に長い敷地（W マス）は、そこから右へ xr 単位だけ広い。cx,hx = 本当の中心と横の半分の長さ(m)
// u: 計算の1単位が何mか。w: 重さと値段の計算に使う縮尺（ふつうは u と同じ。巨大廃墟だけ、大きくしても稼ぎが増えすぎないよう据え置き）。need: いくつ更地にすると入れるか
const lot = (k, o) => ({ build: LOTS[k].build, d: LOTS[k].d, name: LOTS[k].name, ...o }), D0 = (id, name) => ({ id, name });
// 奥の巨大廃墟の置き場所。幅3.1km、塔の高さ510m。始まりの丘から2km以上離れていて、それでも画面の上を占める
export const MEGAP = { x: -363, z: -2300, y: 80, u: 15 };
export const SITES = [
  { name: '崖の上の廃屋', area: 'はじまりの丘', d: D0('first'), build: office0, x: -10, z: 0, y: 8, u: .62, need: 0 },
  lot(0, { area: '住宅街', x: -15, z: -34, y: 6.2, u: .64, need: 1 }), lot(1, { area: '住宅街', x: 24, z: -26, y: 6.6, u: .66, need: 2 }), lot(2, { area: '住宅街', x: 24, z: -62, y: 4.6, u: .7, need: 3 }),
  lot(3, { area: '商店街', x: -20, z: -72, y: 4.4, u: .78, need: 3 }), lot(4, { area: '商店街', x: -21, z: -112, y: 3.6, u: .8, need: 4 }),
  { name: '海見台駅', area: '鉄道', d: D0('eki'), build: station, x: 62, z: -40, y: 6, u: .9, need: 4 }, lot(5, { area: '商店街', x: 23, z: -102, y: 3.8, u: .82, need: 5 }),
  { name: '高架道路 南', area: '高架道路', d: D0('kouka'), build: (P, r) => highway(P, r, 0), x: -66, z: -60, y: 4, u: 1.1, need: 5 }, { name: '高架道路 中', area: '高架道路', d: D0('kouka'), build: (P, r) => highway(P, r, 1), x: -66, z: -108, y: 4, u: 1.1, need: 6 }, { name: '高架道路 北', area: '高架道路', d: D0('kouka'), build: (P, r) => highway(P, r, 2), x: -66, z: -156, y: 4, u: 1.1, need: 7 },
  lot(6, { area: '団地', x: -30, z: -226, y: 3, u: 1, need: 7 }), lot(7, { area: '団地', x: 30, z: -205, y: 3, u: 1, need: 8 }), lot(8, { area: '団地', x: 31, z: -258, y: 3, u: 1.05, need: 9 }),
  lot(9, { area: '工場地帯', x: 98, z: -215, y: 3, u: 1.1, need: 9 }), lot(10, { area: '工場地帯', x: 104, z: -270, y: 3, u: 1.15, need: 10 }), lot(15, { area: '港', x: -118, z: -262, y: 2.4, u: 1.3, need: 10 }),
  lot(12, { area: 'オフィス街', x: -44, z: -292, y: 3, u: 1.5, need: 11 }), lot(11, { area: '工場地帯', x: 108, z: -326, y: 3, u: 1.2, need: 11 }), lot(16, { area: '港', x: -120, z: -324, y: 2.4, u: 1.3, need: 12 }),
  lot(13, { area: 'オフィス街', x: 43, z: -318, y: 3, u: 1.5, need: 12 }), lot(14, { area: 'オフィス街', x: -46, z: -364, y: 3.4, u: 1.6, need: 13 }), { name: '岸壁のクレーンと廃船', area: '港', d: D0('kowan2'), build: quay, x: -122, z: -384, y: 2.4, u: 1.4, need: 13 },
  lot(17, { area: '高層ビル街', x: -58, z: -464, y: 4, u: 2.2, need: 15 }), lot(18, { area: '高層ビル街', x: 66, z: -421, y: 4, u: 2.3, need: 16 }), lot(19, { area: '巨大産業施設', x: 70, z: -534, y: 4.5, u: 2.6, need: 17 }), lot(20, { area: '巨大産業施設', x: -66, z: -572, y: 5, u: 2.6, need: 18 }),
  { name: '丘の巨大廃墟', area: '最後の廃墟', d: D0('mega'), build: fort, x: MEGAP.x - 84 * MEGAP.u, z: MEGAP.z, y: MEGAP.y, u: MEGAP.u, w: 5.5, need: 22, mega: true, W: 360 },
];
SITES.forEach((q, i) => { q.id = i; q.half = 21 * q.u; q.w = q.w || q.u; q.xr = ((q.W || 80) - 80) * .6; q.hx = q.half + q.xr * q.u / 2; q.cx = q.x + q.xr * q.u / 2; });
export const HW = { x: -66 + (34 + HWY.w / 2 - 40) * .6 * 1.1, y: 4 + HWY.h * .6 * 1.1, w: HWY.w * .6 * 1.1 };   // 高架の中心と路面の高さ（世界の高架とそろえる）
export const seedOf = (id, gen) => id * 131 + gen * 977 + 7;
export function buildSite(P, id, gen = 0) { P.reset(); P.u = SITES[id].u; const r = rng(seedOf(id, gen)); SITES[id].build(P, r); return r; }
