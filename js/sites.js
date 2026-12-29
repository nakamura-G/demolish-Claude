// 街区と敷地。それぞれ、見た目も構造も違う廃墟を組み立てる
import * as R from './ruins.js';
import { T } from './building.js';
import { SKIN } from './looks.js';
const { rc, house, shed, wall, chimney, round, container, viaduct, tint, ivy, rng } = R, { TILE, BRICK, MORTAR, SHEET, SIDING, KAWARA, CONC, TIN } = SKIN, pick = (r, a) => a[r() * a.length | 0];
const glassy = fh => (s, k, len, f, q) => k > 0 && k < len - 1 && q >= 1 && q <= fh - 2 && k % 5 !== 0;

// lots: 建物の範囲はおおむね x 14〜66, z 6〜40（手前=z大 は作業場所と回収口）
export const DISTRICTS = [
  { id: 'jutaku', name: '廃住宅街', u: .62, note: '木造の家とブロック塀。大槌でも壊せる', haze: [0xb9b09f, 0x8fa3b3], lots: [
    { name: '角の平屋', build(P, r) {
      const B = house(P, r, { x: 24, z: 22, w: 17, d: 12, n: 1, fh: 6, skin: MORTAR, tint: tint('cream'), inTint: tint('green'), ivy: ivy(5, .9, 7), sag: 1.4, door: 9 }); void B;
      P.bite(38, 9, 30, 6, 6, 6, 1.1, 3); P.bite(27, 8, 24, 3.4, 3, 4, 1, 6);
      wall(P, r, 20, 40, 12, 4, false); wall(P, r, 19, 24, 16, 4, true);
      house(P, r, { x: 46, z: 24, w: 8, d: 9, n: 1, fh: 6, skin: SHEET, roof: SHEET, tint: tint('grey'), pitch: .3, sag: .8, alongX: false }); P.plane(50, 5, 32, .7, .7, .8, 1, 8);
    } },
    { name: '二階建ての空き家', build(P, r) {
      house(P, r, { x: 20, z: 20, w: 20, d: 14, n: 2, fh: 6, tint: [205, 188, 160], ivy: ivy(5, 1, 6), sag: 1.6, door: 6 }); P.bite(37, 15, 29, 8, 9, 8, 1.2, 3); P.bite(23, 19, 30, 4, 3.4, 4, 1, 6); P.slab(33, 5, 27, 4, 2, 5, 5, T.SLAB, SKIN.BOARD);
      house(P, r, { x: 47, z: 24, w: 13, d: 12, n: 1, fh: 6, skin: MORTAR, roof: SHEET, tint: tint('cream'), pitch: .35, sag: 1 }); P.plane(56, 6, 30, 1, .8, .5, 1.1, 8);
      wall(P, r, 17, 42, 16, 4, false); wall(P, r, 42, 19, 5, 4, true);
    } },
    { name: '崩れた長屋', build(P, r) {
      house(P, r, { x: 14, z: 20, w: 34, d: 11, n: 1, fh: 6, tint: [190, 176, 152], ivy: ivy(9, 1, 7), sag: 2, door: 4 }); P.bite(30, 7, 26, 7, 7, 8, 1.3, 13); P.bite(46, 9, 24, 5, 5, 5, 1, 2);
      house(P, r, { x: 52, z: 16, w: 13, d: 17, n: 2, fh: 6, skin: MORTAR, tint: tint('sand'), roofTint: [230, 170, 140], ivy: ivy(4, 1, 7), sag: 1.4, alongX: false }); P.plane(56, 11, 29, -.6, .9, .7, 1.3, 5); P.slab(57, 5, 30, 1, 5, 5, 4, T.SLAB, SKIN.BOARD);
      wall(P, r, 14, 38, 22, 4, false);
    } },
  ] },
  { id: 'shoten', name: '商店街', u: .78, note: '軒を連ねた店舗。壁を共有し、連なって崩れる', haze: [0xb6ab9b, 0x93a2ab], lots: [
    { name: '看板建築の三軒', build(P, r) {
      const S = [['pink', T.WALL, TILE], ['cream', T.WALL, SKIN.RC], ['white', T.BRICK, BRICK]]; let x = 16;
      for (let i = 0; i < 3; i++) { const w = [14, 16, 13][i], n = [2, 3, 2][i]; rc(P, r, { x, z: 20, w, d: 13, n, fh: 5, bay: 5, wall: S[i][1], skin: S[i][2], tint: tint(S[i][0]), inTint: tint(pick(r, ['green', 'cream', 'blue'])), ivy: ivy(3 + i, .8, 7), door: [2, w - 3], win: (s, k, len, f, q) => s === 'pz' ? k > 0 && k < len - 1 && q > 0 && q < 4 && k % 5 : s === 'mz' && k % 4 === 2 && q === 2 }); if (i === 0) P.plane(20, 8, 26, -.9, .8, .3, 1.2, 4); if (i === 1) { P.bite(x + 9, 14, 31, 6, 7, 6, 1.2, 9); P.slab(x + 6, 9, 30, 0, 5, 9, 5); } if (i === 2) P.plane(x + 7, 8, 25, .8, .9, -.2, 1.3, 7); x += w; }
      wall(P, r, 61, 22, 10, 4, true);
    } },
    { name: '市場の大屋根', build(P, r) {
      shed(P, r, { x: 16, z: 14, w: 36, d: 18, h: 9, bay: 6, door: [0, 36, 'pz', 7], mid: true, tint: tint('green'), roofTint: tint('grey'), pitch: .4, thinWall: true }); P.bite(36, 13, 24, 8, 6, 8, 1.4, 6); P.plane(20, 9, 28, -1, .6, .5, 1.2, 9);
      rc(P, r, { x: 54, z: 18, w: 11, d: 12, n: 3, fh: 5, bay: 5, wall: T.BRICK, skin: BRICK, inTint: tint('cream'), ivy: ivy(7, 1, 9), door: [4, 7] }); P.plane(60, 11, 26, .9, .7, .5, 1.3, 2);
      for (let i = 0; i < 4; i++) { house(P, r, { x: 17 + i * 9, z: 36, w: 7, d: 5, n: 1, fh: 5, skin: SHEET, roof: SHEET, tint: pick(r, [tint('cream'), tint('blue'), tint('pink')]), pitch: .25, sag: .4 }); P.bite(18 + i * 9 + r() * 6, 5, 38, 3, 3, 3, .9, i); }
    } },
    { name: '映画館跡', build(P, r) {
      rc(P, r, { x: 20, z: 12, w: 30, d: 20, n: 3, fh: 6, bay: 6, wall: T.WALL, skin: TILE, tint: tint('sand'), inTint: tint('pink'), ivy: ivy(8, 1, 8), door: [10, 20], win: (s, k, len, f, q) => s === 'pz' && f === 1 && k % 6 > 1 && q > 0 && q < 5, shaft: [6, 24, 6, 18] }); P.bite(35, 19, 20, 11, 8, 9, 1.4, 5); P.plane(46, 13, 30, .8, .8, .6, 1.3, 8); P.slab(40, 11, 30, 5, 3, 11, 6);
      rc(P, r, { x: 53, z: 20, w: 11, d: 12, n: 4, fh: 5, bay: 5, tint: tint('blue'), ivy: ivy(2, .8, 7) }); P.plane(58, 16, 24, .7, .9, -.4, 1.2, 3);
    } },
  ] },
  { id: 'danchi', name: '団地', u: 1, note: '五階建ての住棟。ベランダと床板が何層も重なる', haze: [0xb3aa9a, 0x8ea0ae], lots: [
    { name: '五号棟', build(P, r) {
      rc(P, r, { x: 18, z: 18, w: 36, d: 11, n: 5, fh: 4, bay: 5, tint: tint('cream'), inTint: tint('green'), ivy: ivy(3, 1, 9), balcony: 2, win: (s, k, len, f, q) => (s === 'pz' ? k % 5 > 0 && q < 3 : k % 5 > 1 && k % 5 < 4 && q > 0 && q < 3) && s[1] === 'z', limit: 10 }); P.plane(41, 13, 24, .9, .8, .25, 1.4, 4); P.bite(26, 21, 30, 6, 6, 5, 1.3, 9); P.bite(33, 6, 30, 3.4, 3, 3, 1, 12); P.slab(43, 11, 22, 8, 1, 11, 5); P.slab(48, 7, 20, 5, 1, 7, 4);
      rc(P, r, { x: 60, z: 24, w: 6, d: 7, n: 1, fh: 5, bay: 5, tint: tint('grey'), win: () => false, door: [2, 4] });
    } },
    { name: '給水塔と十号棟', build(P, r) {
      rc(P, r, { x: 14, z: 17, w: 26, d: 11, n: 5, fh: 4, bay: 5, tint: tint('pink'), inTint: tint('cream'), ivy: ivy(13, 1, 8), balcony: 2, win: (s, k, len, f, q) => s[1] === 'z' && k % 5 > 0 && q < 3 }); P.bite(28, 16, 26, 8, 9, 8, 1.5, 4); P.slab(26, 11, 24, 6, 3, 11, 5);
      round(P, r, { x: 53, z: 22, h: 26, R: y => y < 17 ? 2.6 : 2.6 + Math.min(4, (y - 16) * 1.3) - Math.max(0, y - 23) * .8, t: 1.5, lid: true, floor: 17, tint: tint('white'), ivy: ivy(6, 1, 10) }); P.plane(57, 24, 25, .8, .7, .7, 1, 6);
      wall(P, r, 42, 34, 18, 4, false);
    } },
    { name: '向かい合う二棟', build(P, r) {
      rc(P, r, { x: 16, z: 8, w: 40, d: 10, n: 5, fh: 4, bay: 5, tint: tint('sand'), inTint: tint('blue'), ivy: ivy(23, 1, 9), win: (s, k, len, f, q) => s[1] === 'z' && k % 5 > 0 && q > 0 && q < 3 }); P.plane(24, 14, 13, -.9, .8, .3, 1.4, 14); P.bite(44, 18, 14, 7, 6, 7, 1.4, 2);
      rc(P, r, { x: 24, z: 27, w: 28, d: 9, n: 4, fh: 4, bay: 5, tint: tint('cream'), inTint: tint('green'), ivy: ivy(33, 1, 7), win: (s, k, len, f, q) => s[1] === 'z' && k % 5 > 0 && q > 0 && q < 3 }); P.plane(42, 9, 31, 1, .7, .2, 1.5, 7); P.slab(43, 7, 30, 8, 0, 7, 5);
    } },
  ] },
  { id: 'kogyo', name: '工業地帯', u: 1.05, note: '鉄骨の工場。鉄がたくさん採れる', haze: [0xb0a28e, 0x9a9f9f], lots: [
    { name: 'のこぎり屋根の工場', build(P, r) {
      shed(P, r, { x: 15, z: 13, w: 40, d: 20, h: 10, bay: 5, saw: 7, door: [16, 23, 'pz', 8], mid: true, tint: tint('grey'), ivy: ivy(5, .8, 7) }); P.bite(28, 15, 24, 9, 7, 9, 1.5, 7); P.plane(50, 11, 26, .9, .9, .5, 1.5, 4); chimney(P, r, 60, 16, 32);
    } },
    { name: 'れんが倉庫', build(P, r) {
      rc(P, r, { x: 16, z: 14, w: 38, d: 16, n: 2, fh: 7, bay: 6, wall: T.BRICK, skin: BRICK, inTint: tint('white'), ivy: ivy(15, 1.1, 10), door: [14, 20], win: (s, k, len, f, q) => k % 4 === 2 || k % 4 === 3 ? q > 1 && q < 5 : false, limit: 8 }); P.bite(34, 14, 22, 11, 6, 8, 1.6, 3); P.plane(20, 9, 26, -.8, .8, .6, 1.4, 5); P.slab(30, 6, 22, 6, 2, 6, 6, T.SLAB, SKIN.BOARD);
      round(P, r, { x: 61, z: 20, h: 17, R: y => 4.2 - Math.max(0, y - 14) * .9, t: 1.2, lid: true, type: T.SHEET, skin: TIN, tint: tint('white', 1.05) }); P.bite(64, 12, 24, 4, 4, 4, .9, 3); chimney(P, r, 58, 30, 26);
    } },
    { name: '製鉄所の一角', build(P, r) {
      shed(P, r, { x: 14, z: 8, w: 30, d: 16, h: 16, bay: 6, pitch: .4, door: [8, 18, 'pz', 12], mid: false, tint: tint('brown') }); P.bite(30, 20, 18, 9, 8, 9, 1.5, 6);
      round(P, r, { x: 53, z: 18, h: 30, R: y => y < 6 ? 6 : y < 20 ? 5 - (y - 6) * .06 : 4.2 - (y - 20) * .16, t: 1.6, floor: 9, type: T.SHEET, skin: SKIN.STEEL, tint: [180, 170, 160] }); P.bite(57, 25, 22, 5, 6, 5, 1, 3);
      shed(P, r, { x: 16, z: 28, w: 26, d: 9, h: 6, bay: 5, pitch: .3, tint: tint('blue'), door: [3, 10, 'pz', 5] }); P.plane(36, 6, 32, 1, .8, .1, 1.3, 2); chimney(P, r, 64, 30, 30, false);
    } },
  ] },
  { id: 'office', name: 'オフィス街', u: 1.55, note: '八階建ての骨組み。柱を抜くと上が落ちてくる', haze: [0xaeaaa2, 0x8798a8], lots: [
    { name: '中央ビル', build(P, r) {
      rc(P, r, { x: 24, z: 12, w: 26, d: 17, n: 10, fh: 3, bay: 5, skin: TILE, tint: tint('grey'), inTint: tint('cream'), ivy: ivy(3, .8, 7), win: glassy(3), limit: 11, shaft: [11, 15, 6, 10], door: [11, 15] }); P.plane(41, 20, 24, .9, .8, .5, 1.6, 4); P.bite(27, 24, 29, 6, 8, 6, 1.5, 9); P.bite(39, 7, 29, 4, 3.4, 4, 1.1, 5); P.slab(42, 14, 20, 9, 2, 14, 5); P.slab(43, 8, 24, 7, 2, 8, 4);
      rc(P, r, { x: 55, z: 20, w: 11, d: 12, n: 5, fh: 3, bay: 5, tint: tint('sand'), win: glassy(3), ivy: ivy(8, 1, 7) }); P.plane(60, 12, 24, .8, .8, .3, 1.3, 7);
    } },
    { name: '銀行と雑居ビル', build(P, r) {
      rc(P, r, { x: 15, z: 14, w: 22, d: 16, n: 4, fh: 4, bay: 4, wall: T.BRICK, skin: BRICK, inTint: tint('white'), ivy: ivy(5, 1, 9), door: [8, 13], win: (s, k, len, f, q) => k % 4 === 2 && q > 0 && q < 3 }); P.bite(26, 16, 22, 8, 7, 7, 1.5, 3); P.plane(18, 11, 28, -.7, .8, .7, 1.3, 6);
      rc(P, r, { x: 42, z: 12, w: 20, d: 16, n: 11, fh: 3, bay: 5, tint: tint('blue'), inTint: tint('green'), win: glassy(3), ivy: ivy(9, .8, 7), limit: 11 }); P.plane(50, 24, 20, -.7, .8, .6, 1.7, 8); P.bite(60, 14, 27, 7, 8, 7, 1.5, 13); P.slab(58, 11, 26, 3, 6, 11, 5);
    } },
    { name: '高架下', build(P, r) {
      viaduct(P, r, { x: 12, z: 30, len: 56, w: 8, h: 9, span: 14, ivy: ivy(3, 1, 9) }); P.bite(46, 10, 34, 7, 6, 9, 1.5, 4); P.slab(38, 9, 31, 7, 0, 9, 6, T.SLAB, CONC);
      rc(P, r, { x: 18, z: 8, w: 22, d: 14, n: 9, fh: 3, bay: 5, tint: tint('cream'), inTint: tint('blue'), win: glassy(3), ivy: ivy(12, .8, 8), limit: 11 }); P.plane(32, 18, 18, .9, .7, .6, 1.6, 9); P.slab(33, 11, 16, 8, 2, 11, 5);
    } },
  ] },
  { id: 'kowan', name: '港湾地区', u: 1.25, note: '積み上がった貨物箱と荷さばき場。鉄の山', haze: [0xa9aaa6, 0x7f97a8], lots: [
    { name: '貨物置き場', build(P, r) {
      for (let row = 0; row < 3; row++) for (let i = 0; i < 4; i++) { const h = 1 + (r() * 4 | 0); for (let k = 0; k < h; k++) if (r() > .08) container(P, r, 14 + i * 12 + (k ? (r() * 2 | 0) : 0), k * 4, 10 + row * 7, r() < .4 && i < 3 ? 11 : 10, false); }
      rc(P, r, { x: 62, z: 14, w: 6, d: 9, n: 3, fh: 4, bay: 5, tint: tint('white'), ivy: ivy(4, .6, 6) }); P.plane(65, 9, 20, .6, .8, .5, 1.1, 3);
      for (let i = 0; i < 3; i++) container(P, r, 18 + i * 14, 0, 33, 10, false);
    } },
    { name: '冷凍倉庫', build(P, r) {
      rc(P, r, { x: 16, z: 10, w: 34, d: 18, n: 4, fh: 5, bay: 6, skin: CONC, tint: tint('white'), inTint: tint('blue'), ivy: ivy(8, .7, 7), door: [6, 28], win: (s, k, len, f, q) => k % 6 === 3 && q === 3 }); P.plane(42, 13, 22, .8, .9, .4, 1.6, 5); P.bite(23, 20, 26, 8, 7, 7, 1.5, 3); P.slab(42, 9, 16, 8, 3, 9, 7);
      for (let i = 0; i < 5; i++) container(P, r, 54 + (i % 2), (i / 2 | 0) * 4, 14 + (i % 2) * 6, 10, false); container(P, r, 20, 0, 33, 10, false); container(P, r, 34, 0, 34, 10, false);
    } },
  ] },
  { id: 'kousou', name: '高層ビル街', u: 2.3, note: '見上げるほどの塔。大型機でなければ途方もない', haze: [0xa9a8a4, 0x7a90a4], lots: [
    { name: '傾いだ高層棟', build(P, r) {
      rc(P, r, { x: 28, z: 13, w: 21, d: 16, n: 19, fh: 2, bay: 5, skin: TILE, tint: tint('grey', 1.05), inTint: tint('cream'), win: (s, k, len, f, q) => k % 5 > 0 && q === 0, limit: 12, shaft: [8, 13, 6, 10], parapet: 1, ivy: ivy(3, .6, 6) }); P.plane(40, 27, 22, .8, .7, .7, 1.8, 4); P.bite(30, 34, 28, 7, 8, 7, 1.6, 9); P.bite(47, 13, 20, 5, 6, 6, 1.4, 5); P.slab(43, 19, 20, 11, 2, 19, 5); P.slab(44, 11, 25, 8, 3, 11, 4);
      rc(P, r, { x: 54, z: 20, w: 12, d: 11, n: 8, fh: 2, bay: 4, tint: tint('blue'), win: (s, k, len, f, q) => k % 4 > 0 && q === 0 }); P.plane(60, 12, 25, .8, .9, .2, 1.3, 7); rc(P, r, { x: 13, z: 18, w: 11, d: 13, n: 9, fh: 2, bay: 5, tint: tint('sand'), win: (s, k, len, f, q) => k % 5 > 0 && q === 0 }); P.plane(17, 13, 26, -.7, .8, .6, 1.4, 8);
    } },
    { name: '双子の塔', build(P, r) {
      for (let i = 0; i < 2; i++) { const x = 17 + i * 25; rc(P, r, { x, z: 14, w: 17, d: 15, n: i ? 19 : 14, fh: 2, bay: 4, tint: tint(i ? 'white' : 'grey'), inTint: tint('green'), win: (s, k, len, f, q) => k % 4 > 0 && q === 0, limit: 12, shaft: [6, 11, 5, 10] }); if (i) { P.plane(x + 6, 27, 22, -.8, .7, .6, 1.8, 5); P.bite(x + 14, 14, 27, 6, 7, 6, 1.5, 6); P.slab(x + 14, 17, 25, 6, 5, 17, 5); } else { P.plane(x + 9, 19, 20, .7, .9, .3, 1.8, 3); P.slab(x + 12, 13, 20, 8, 1, 13, 5); } }
      rc(P, r, { x: 34, z: 16, w: 8, d: 10, n: 3, fh: 3, bay: 4, tint: tint('sand'), win: glassy(3) }); P.bite(38, 9, 24, 4, 3, 4, 1.1, 2);
    } },
  ] },
  { id: 'kyodai', name: '巨大産業施設', u: 2.6, note: '冷却塔と発電所。街でいちばん大きな仕事', haze: [0xa8a296, 0x8394a2], lots: [
    { name: '冷却塔', build(P, r) {
      round(P, r, { x: 30, z: 20, h: 37, R: y => 9.3 + Math.pow((y - 26) / 26, 2) * 5.2, t: 1.9, skin: CONC, tint: tint('white', 1.02), ivy: ivy(6, 1, 9), limit: 14 }); P.plane(36, 29, 25, .8, .9, .7, 1.9, 6); P.bite(20, 5, 30, 5, 6, 5, 1.4, 4);
      shed(P, r, { x: 48, z: 12, w: 19, d: 20, h: 13, bay: 5, pitch: .4, tint: tint('blue'), door: [5, 13, 'pz', 9] }); P.bite(60, 16, 26, 8, 7, 8, 1.5, 3); round(P, r, { x: 55, z: 37, h: 9, R: () => 3.6, t: 1.2, lid: true, type: T.SHEET, skin: TIN, tint: tint('white') });
    } },
    { name: '発電所本館', build(P, r) {
      shed(P, r, { x: 14, z: 10, w: 36, d: 20, h: 20, bay: 6, pitch: .35, tint: tint('grey'), door: [12, 24, 'pz', 14], mid: true }); P.plane(42, 18, 24, .8, .8, .5, 1.8, 6); P.bite(24, 26, 20, 9, 7, 9, 1.5, 3);
      rc(P, r, { x: 51, z: 12, w: 15, d: 16, n: 10, fh: 3, bay: 5, tint: tint('cream'), win: glassy(3), ivy: ivy(5, .7, 7) }); P.plane(58, 22, 24, .7, .8, .6, 1.5, 5); round(P, r, { x: 20, z: 36, h: 38, R: y => 2.9 - y * .025, t: 1.4, skin: CONC, tint: tint('white') }); P.plane(20, 35, 36, .7, 1, .3, .8, 3); round(P, r, { x: 60, z: 36, h: 36, R: y => 2.9 - y * .025, t: 1.4, skin: CONC, tint: tint('white') }); P.plane(60, 29, 36, -.7, 1, .3, .8, 3);
    } },
  ] },
];
export const LOTS = []; DISTRICTS.forEach((d, di) => { d.idx = di; d.lots.forEach((l, li) => { l.id = LOTS.length; l.d = d; l.li = li; LOTS.push(l); }); });
export const seedOf = (id, gen) => id * 131 + gen * 977 + 7;
export function buildLot(P, id, gen = 0) { P.reset(); const r = rng(seedOf(id, gen)); LOTS[id].build(P, r); return r; }
