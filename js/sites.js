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
const LOTS = []; DISTRICTS.forEach(d => d.lots.forEach(l => { l.d = d; LOTS.push(l); }));

// ---------- 世界のための新しい設計 ----------
const { PX, MX, PY, MY, PZ, MZ } = R, open = () => true;
// 最初の1棟: 角が崩れ、二階の床と屋根板がむき出しになった小さな建物
function office0(P, r) {
  rc(P, r, { x: 22, z: 19, w: 23, d: 13, n: 2, fh: 6, bay: 6, skin: SKIN.RC, tint: tint('white', .98), inTint: tint('cream'), ivy: ivy(5, 1.15, 13), limit: 9, win: (s, k, len, f, q) => k % 6 > 1 && k % 6 < 5 && q > 1 && q < 5, door: [13, 17] });
  P.plane(38, 7, 28, .9, .62, .75, 1.4, 4); P.bite(36, 8, 31, 8, 5, 6, 1.2, 3); P.bite(27, 12, 28, 6, 4, 5, 1.1, 9); P.slab(27, 11, 28, 10, 4, 5, 8); P.slab(39, 5, 24, 5, 5, 5, 6); P.slab(33, 5, 29, 4, 5, 5, 5);
}
// 廃駅: ホーム、上屋、駅舎、取り残された客車
function station(P, r) {
  const B = P.bld({ limit: 12, tint: tint('grey') }); void B; for (let a = 0; a < 46; a++) for (let c = 0; c < 8; c++) for (let b = 0; b < 2; b++) if (!(b === 0 && a % 6 && c > 0 && c < 7)) P.put(14 + a, b, 14 + c, b ? T.SLAB : T.WALL, (b ? PY : 0) | (a === 0 ? MX : 0) | (a === 45 ? PX : 0) | (c === 0 ? MZ : 0) | (c === 7 ? PZ : 0), 0, SKIN.CONC); P.bite(24, 1, 21, 5, 3, 4, .9, 5);
  P.bld({ limit: 13, tint: tint('white'), roofTint: tint('brown'), frame: [150, 130, 110] }); for (let a = 0; a < 38; a++) for (let c = 0; c < 10; c++) { const fr = a % 7 === 1; if (fr && (c === 3 || c === 6)) for (let b = 2; b < 9; b++) P.put(18 + a, b, 13 + c, T.STEEL, 0, PX | MX | PZ | MZ, SKIN.STEEL); if (fr) P.put(18 + a, 9, 13 + c, T.STEEL, 0, PX | MX, SKIN.STEEL); P.put(18 + a, 10, 13 + c, T.ROOF, PY | (a === 0 ? MX : 0) | (a === 37 ? PX : 0) | (c === 0 ? MZ : 0) | (c === 9 ? PZ : 0), 0, SHEET); } P.plane(46, 9, 18, .9, .5, .2, 1.4, 7); P.bite(27, 11, 17, 4, 4, 5, 1, 2);
  train(P, 16, 26, 38, 'blue'); P.bite(46, 6, 29, 6, 5, 5, 1.1, 8); P.bite(24, 9, 28, 5, 4, 4, 1, 6);
  house(P, r, { x: 56, z: 24, w: 10, d: 14, n: 1, fh: 6, skin: MORTAR, tint: tint('cream'), roofTint: [220, 170, 145], ivy: ivy(9, 1, 7), sag: 1.2, alongX: false }); P.plane(60, 7, 34, .3, .9, .6, 1.2, 9);
}
function train(P, x, z, len, col) {   // 客車。鉄の箱に窓が並ぶ
  P.bld({ limit: 20, tint: tint(col), roofTint: tint('grey'), inTint: tint('cream') }); for (let a = 0; a < len; a++) for (let c = 0; c < 6; c++) for (let b = 0; b < 7; b++) { const eX = a === 0 || a === len - 1, eZ = c === 0 || c === 5, e = (a === 0 ? MX : 0) | (a === len - 1 ? PX : 0) | (c === 0 ? MZ : 0) | (c === 5 ? PZ : 0) | (b === 6 ? PY : 0); if (b === 0) { if (a % 9 < 3 && eZ) P.put(x + a, 0, z + c, T.STEEL, e, 0, SKIN.STEEL); continue; } if (b > 1 && b < 6 && !eX && !eZ) continue; if ((b === 3 || b === 4) && eZ && a % 6 && !eX) { P.put(x + a, b, z + c, T.WIN, e); continue; } P.put(x + a, b, z + c, b === 1 ? T.STEEL : T.SHEET, e, 0, b === 1 ? SKIN.STEEL : SKIN.BOX); }
}
// 高架道路。世界の高架と同じ高さ・向きで、南北にのびる
export const HWY = { h: 13, w: 13 };
function highway(P, r, k) {
  const { h, w } = HWY, x = 34, B = P.bld({ limit: 9, tint: tint('grey', 1.05), ivy: ivy(3 + k, 1.1, 14) }); void B;
  for (let c = 4; c < 76; c++) for (let a = 0; a < w; a++) { const X = x + a, e = (a === 0 ? MX : 0) | (a === w - 1 ? PX : 0) | (c === 4 ? MZ : 0) | (c === 75 ? PZ : 0), q = (c - 10) % 19; if (q >= 0 && q < 3) { if (a > 3 && a < w - 4) for (let b = 0; b < h - 2; b++) P.put(X, b, c, T.COL, PX | MX | PZ | MZ, 0, CONC); if (a > 0 && a < w - 1) for (const b of [h - 2, h - 1]) if (b === h - 1 || (a > 1 && a < w - 2)) P.put(X, b, c, T.COL, PX | MX | PZ | MZ | MY, 0, CONC); } P.put(X, h, c, T.SLAB, e | PY | MY, 0, CONC); if (a === 0 || a === w - 1) for (const b of [h + 1, h + 2]) P.put(X, b, c, T.WALL, e | (b === h + 2 ? PY : 0), a ? MX : PX, CONC); }
  if (k === 0) { P.bite(40, 14, 30, 11, 7, 6, 1.4, 4); P.slab(36, 13, 36, 0, -9, 13, 9, T.SLAB, CONC); P.bite(34, 14, 62, 5, 4, 7, 1.3, 6); house(P, r, { x: 55, z: 16, w: 10, d: 13, n: 1, fh: 5, skin: SHEET, roof: SHEET, tint: tint('blue'), pitch: .3, sag: .8, alongX: false }); }
  else if (k === 1) { P.bite(39, 14, 51, 12, 8, 6, 1.5, 7); P.slab(40, 13, 43, 0, 10, 13, 8, T.SLAB, CONC); P.bite(48, 14, 20, 5, 4, 7, 1.3, 3); for (let i = 0; i < 3; i++) container(P, r, 54, 0, 14 + i * 9, 10, false); }
  else { P.bite(40, 13, 10, 12, 9, 7, 1.6, 5); P.bite(34, 14, 44, 6, 5, 6, 1.4, 8); P.slab(36, 13, 21, 1, -12, 13, 9, T.SLAB, CONC); rc(P, r, { x: 14, z: 20, w: 12, d: 12, n: 2, fh: 5, bay: 5, tint: tint('sand'), ivy: ivy(8, 1, 9) }); P.plane(20, 7, 28, .7, .8, .5, 1.3, 9); }
}
// 岸壁の荷役クレーンと、打ち上げられた貨物船の船首
function quay(P, r) {
  P.bld({ limit: 16, tint: [214, 120, 80], tall: true }); const st = (a, b, c) => P.put(a, b, c, T.STEEL, PX | MX | PZ | MZ, 0, SKIN.STEEL);
  for (const X of [18, 32]) for (const Z of [14, 28]) for (let b = 0; b < 27; b++) for (let i = 0; i < 2; i++) for (let k = 0; k < 2; k++) st(X + i, b, Z + k); for (const b of [12, 13, 25, 26]) { for (let a = 18; a < 34; a++) for (const Z of [14, 15, 28, 29]) st(a, b, Z); for (let c = 14; c < 30; c++) for (const X of [18, 19, 32, 33]) st(X, b, c); }
  for (let c = 4; c < 46; c++) for (const X of [22, 28]) { st(X, 27, c); st(X + 1, 27, c); if (c % 3 === 0) for (let a = X; a < 29 && X === 22; a++) st(a, 27, c); } for (let b = 28; b < 36; b++) for (const X of [22, 28]) { st(X, b, 26); st(X + 1, b, 26); } for (let a = 22; a < 30; a++) st(a, 35, 26); P.bite(25, 28, 42, 8, 4, 5, 1, 3); P.bite(33, 20, 14, 3, 4, 3, .8, 5);
  P.bld({ limit: 14, tint: [120, 96, 92], roofTint: tint('brown'), inTint: tint('brown') }); const L0 = 34; for (let c = 0; c < L0; c++) for (let b = 0; b < 15; b++) { const t = c / L0, k = Math.min(1, (1 - t) * 2.1), hw = Math.max(0, (7.2 * Math.sqrt(k)) * (.62 + .38 * b / 14)), H = 12 + (t > .7 ? 3 : 0); if (b >= H) continue; for (let a = -8; a <= 8; a++) { const d = Math.abs(a); if (d > hw) continue; const shell = d > hw - 1.25 || c === 0 || (1 - t) * 2.1 < .35, deck = b === 9; if (b === H - 1 && !shell) continue; if (!shell && !deck && b > 0) continue; P.put(50 + a, b, 6 + c, deck && !shell ? T.SLAB : T.SHEET, (a < 0 ? MX : PX) | (c === L0 - 1 || k < .5 ? PZ : 0) | (c === 0 ? MZ : 0) | (b === H - 1 || deck ? PY : 0), 0, deck && !shell ? SKIN.CONC : SKIN.STEEL); } } P.bite(58, 6, 22, 5, 5, 6, 1.2, 4); P.bite(46, 12, 12, 5, 4, 5, 1, 7);
}
// ---------- 山の上の巨大廃墟。柱と床だけになった、とてつもなく大きな建物の一部ずつ ----------
const frame = (P, r, x, z, w, d, n, fh, bay, o = {}) => rc(P, r, { x, z, w, d, n, fh, bay, skin: CONC, tint: tint('grey', (o.k || .94) * .86), inTint: tint('grey', .6), limit: 14, parapet: o.parapet ?? 1, ivy: ivy(x + z, .8, 9), win: (s, k, len, f, q) => s !== 'mz' && k % bay > 1 && k % bay < bay - (bay > 6 ? 1 : 0) && q < fh - 1 - (o.sill || 0) && !(o.solid && o.solid(s, k, f)), open: open, ...o.rc });
// 横350マス・高さ57マスの、1つの建物。計算は70マスずつの区間（敷地5つ）で行うが、設計図は1枚で、継ぎ目なくつながる
// g は建物全体での横の位置。段々に積み上がる列柱の台座と、裂けた主塔、脇の塔でできている
export const FORT = { w: 70, n: 5 };
function fort(P, r, k) {
  const ox = P.ox = k * FORT.w - 5; P.x0 = 5; P.x1 = 5 + FORT.w; const X = g => g - ox, vis = (g, w) => g + w > ox + 5 && g < ox + 75;
  // 建物を1つ置く。どの区間から組んでも同じ形になるよう、乱数は部品ごとに決める
  const F = (sd, g, z, w, d, y, n, fh, bay, o, cuts) => { if (!vis(g, w)) return; frame(P, rng(sd * 977 + 31), X(g), z, w, d, n, fh, bay, { ...o, rc: { y, ivy: null, skin: SKIN.FORT, ...(o.rc || {}) } }).deep = true; if (cuts) cuts(); };
  const pil = m => ({ solid: (s, q, f) => q % m > m - 4 || f % 4 === 3 }), B = (g, ...a) => P.bite(X(g), ...a), PL = (g, ...a) => P.plane(X(g), ...a), SL = (g, ...a) => { if (vis(g - 12, 24)) P.slab(X(g), ...a); };
  // 主塔。上半分が裂けて、中の床がむき出し
  F(1, 228, 9, 28, 23, 0, 11, 5, 7, { k: 1.03, parapet: 2, ...pil(7) }, () => { B(245, 44, 31, 7.5, 13, 13, 1.7, 4); B(249, 28, 32, 5, 8, 6, 1.5, 7); PL(231, 54, 20, -.6, .9, .4, 1.8, 9); B(256, 53, 13, 5, 6, 7, 1.6, 2); });
  if (vis(206, 72)) {   // 塔の裾の控え壁
    P.bld({ limit: 30, tint: tint('grey', .9), roofTint: tint('grey', .85) }); const fin = (h, dp0, fn) => { for (let b = 0; b < h; b++) { const dp = Math.round((1 - b / h) * dp0); for (let c = 0; c < dp; c++) for (let q = 0; q < 2; q++) fn(b, c, q, c === dp - 1); } };
    for (const [g, h] of [[228, 30], [234, 40], [240, 27], [246, 22], [253, 35]]) fin(h, 10, (b, c, q, e) => P.put(X(g + q), b, 32 + c, T.WALL, PX | MX | (e ? PZ | PY : 0), 0, SKIN.FORT));
    for (const z of [10, 17, 24, 29]) { fin(38, 17, (b, c, q, e) => P.put(X(227 - c), b, z + q, T.WALL, PZ | MZ | (e ? MX | PY : 0), 0, SKIN.FORT)); fin(26, 12, (b, c, q, e) => P.put(X(256 + c), b, z + q, T.WALL, PZ | MZ | (e ? PX | PY : 0), 0, SKIN.FORT)); } B(241, 8, 39, 4, 6, 5, 1.2, 6); B(219, 16, 20, 5, 5, 7, 1.3, 8);
  }
  // 脇の塔
  F(2, 98, 10, 17, 19, 0, 10, 4, 5, { k: 1, parapet: 2, ...pil(5) }, () => { PL(111, 39, 20, .7, .9, .4, 1.8, 5); B(102, 27, 28, 5, 7, 5, 1.4, 3); });
  F(3, 6, 10, 11, 17, 0, 4, 4, 5, { k: .92 }, () => { PL(9, 15, 18, -.8, .8, .4, 1.6, 2); });
  F(4, 291, 10, 12, 17, 0, 7, 4, 5, { k: .97, ...pil(5) }, () => { PL(300, 27, 18, .8, .8, .5, 1.6, 7); });
  F(5, 332, 10, 12, 18, 0, 5, 4, 5, { k: .9 }, () => { PL(340, 18, 20, .9, .7, .3, 1.6, 3); });
  F(6, 172, 10, 11, 16, 0, 8, 4, 5, { k: .95 }, () => { PL(176, 31, 16, -.6, .9, .5, 1.6, 6); });
  F(7, 52, 10, 10, 15, 0, 5, 4, 4, { k: .93 }, () => { PL(59, 19, 16, .7, .8, .5, 1.5, 9); });
  // 台座と、塔へ向かって段々に高くなる列柱
  F(10, 2, 6, 346, 31, 0, 1, 8, 10, { k: .9 }, () => { for (const [g, y, z, a, b, c, d] of [[27, 8, 34, 9, 6, 8, 4], [74, 5, 37, 8, 7, 6, 6], [139, 7, 36, 10, 7, 8, 8], [160, 4, 38, 6, 5, 5, 2], [203, 7, 35, 8, 7, 8, 5], [276, 6, 36, 10, 8, 8, 7], [318, 8, 32, 9, 6, 9, 3], [345, 6, 20, 6, 8, 9, 6]]) B(g, y, z, a, b, c, 1.7, d); });
  F(11, 26, 6, 304, 25, 8, 1, 7, 8, { k: .96 }, () => { for (const [g, y, z, a, b, c, d] of [[31, 14, 20, 8, 6, 10, 2], [80, 13, 28, 8, 6, 7, 7], [131, 14, 26, 9, 6, 8, 4], [192, 13, 28, 7, 6, 6, 9], [283, 13, 27, 8, 6, 7, 5], [323, 13, 18, 9, 7, 10, 8]]) B(g, y, z, a, b, c, 1.7, d); });
  F(12, 78, 6, 206, 20, 15, 1, 6, 8, { k: 1 }, () => { for (const [g, y, z, a, b, c, d] of [[81, 20, 14, 8, 6, 9, 6], [128, 19, 22, 9, 6, 8, 2], [157, 20, 20, 7, 5, 7, 8], [208, 19, 22, 7, 6, 6, 4], [277, 20, 14, 9, 7, 10, 7]]) B(g, y, z, a, b, c, 1.7, d); });
  F(13, 144, 6, 126, 16, 21, 1, 6, 7, { k: .94 }, () => { for (const [g, y, z, a, b, c, d] of [[146, 26, 12, 8, 6, 9, 3], [189, 26, 18, 7, 5, 7, 6], [266, 25, 12, 8, 6, 9, 2]]) B(g, y, z, a, b, c, 1.6, d); });
  F(14, 190, 7, 74, 12, 27, 1, 6, 7, { k: .98 }, () => { B(193, 32, 11, 7, 6, 8, 1.6, 5); B(214, 33, 15, 6, 4, 6, 1.4, 8); });
  // 崩れ落ちて寄りかかった床板
  SL(26, 7, 30, 4, 9, 7, 10, T.SLAB, SKIN.FORT); SL(76, 14, 24, 2, 12, 12, 9, T.SLAB, SKIN.FORT); SL(141, 7, 31, 3, 9, 7, 10, T.SLAB, SKIN.FORT); SL(196, 14, 24, 4, 13, 13, 9, T.SLAB, SKIN.FORT); SL(279, 14, 25, 3, 12, 13, 10, T.SLAB, SKIN.FORT); SL(243, 30, 24, 5, 6, 10, 7, T.SLAB, SKIN.FORT);
  for (const b of P.blds) b.deep = true;   // 黒ずんだ色にする印
}
const MEGA = [0, 1, 2, 3, 4].map(k => (P, r) => fort(P, r, k));

// ---------- 世界。敷地の置き場所（m。x=東, z=南が正, y=地面の高さ）と、入れるようになる順 ----------
// u: 計算の1単位が何mか。w: 重さと値段の計算に使う縮尺（ふつうは u と同じ。巨大廃墟だけ、大きくしても稼ぎが増えすぎないよう据え置き）。need: いくつ更地にすると入れるか
const lot = (k, o) => ({ build: LOTS[k].build, d: LOTS[k].d, name: LOTS[k].name, ...o }), D0 = (id, name) => ({ id, name });
// 奥の巨大廃墟の置き場所。幅3.1km、塔の高さ510m。始まりの丘から2km以上離れていて、それでも画面の上を占める
export const MEGAP = { x: -363, z: -2300, y: 80, u: 15 };
export const SITES = [
  { name: '崖の上の廃屋', area: 'はじまりの丘', d: D0('first'), build: office0, x: -10, z: 0, y: 8, u: .62, need: 0 },
  lot(0, { area: '住宅街', x: -15, z: -34, y: 6.2, u: .64, need: 1 }), lot(1, { area: '住宅街', x: 24, z: -26, y: 6.6, u: .66, need: 2 }), lot(2, { area: '住宅街', x: 24, z: -62, y: 4.6, u: .7, need: 3 }),
  lot(3, { area: '商店街', x: -20, z: -72, y: 4.4, u: .78, need: 3 }), lot(4, { area: '商店街', x: -21, z: -112, y: 3.6, u: .8, need: 4 }),
  { name: '海見台駅', area: '鉄道', d: D0('eki'), build: station, x: 62, z: -40, y: 6, u: .9, need: 4 }, lot(5, { area: '商店街', x: 23, z: -102, y: 3.8, u: .82, need: 5 }),
  { name: '落ちた高架 南', area: '高架道路', d: D0('kouka'), build: (P, r) => highway(P, r, 0), x: -66, z: -60, y: 4, u: 1.1, need: 5 }, { name: '落ちた高架 中', area: '高架道路', d: D0('kouka'), build: (P, r) => highway(P, r, 1), x: -66, z: -108, y: 4, u: 1.1, need: 6 }, { name: '落ちた高架 北', area: '高架道路', d: D0('kouka'), build: (P, r) => highway(P, r, 2), x: -66, z: -156, y: 4, u: 1.1, need: 7 },
  lot(6, { area: '団地', x: -30, z: -226, y: 3, u: 1, need: 7 }), lot(7, { area: '団地', x: 30, z: -205, y: 3, u: 1, need: 8 }), lot(8, { area: '団地', x: 31, z: -258, y: 3, u: 1.05, need: 9 }),
  lot(9, { area: '工場地帯', x: 98, z: -215, y: 3, u: 1.1, need: 9 }), lot(10, { area: '工場地帯', x: 104, z: -270, y: 3, u: 1.15, need: 10 }), lot(15, { area: '港', x: -118, z: -262, y: 2.4, u: 1.3, need: 10 }),
  lot(12, { area: 'オフィス街', x: -44, z: -292, y: 3, u: 1.5, need: 11 }), lot(11, { area: '工場地帯', x: 108, z: -326, y: 3, u: 1.2, need: 11 }), lot(16, { area: '港', x: -120, z: -324, y: 2.4, u: 1.3, need: 12 }),
  lot(13, { area: 'オフィス街', x: 43, z: -318, y: 3, u: 1.5, need: 12 }), lot(14, { area: 'オフィス街', x: -46, z: -364, y: 3.4, u: 1.6, need: 13 }), { name: '岸壁のクレーンと廃船', area: '港', d: D0('kowan2'), build: quay, x: -122, z: -384, y: 2.4, u: 1.4, need: 13 },
  lot(17, { area: '高層ビル街', x: -58, z: -464, y: 4, u: 2.2, need: 15 }), lot(18, { area: '高層ビル街', x: 66, z: -421, y: 4, u: 2.3, need: 16 }), lot(19, { area: '巨大産業施設', x: 70, z: -534, y: 4.5, u: 2.6, need: 17 }), lot(20, { area: '巨大産業施設', x: -66, z: -572, y: 5, u: 2.6, need: 18 }),
  ...[0, 1, 2, 3, 4].map(k => ({ name: '丘の巨大廃墟', area: '最後の廃墟', d: D0('mega'), build: MEGA[k], x: MEGAP.x + (k - 2) * 42 * MEGAP.u, z: MEGAP.z, y: MEGAP.y, u: MEGAP.u, w: 5.5, need: 22, mega: true, part: k })),
];
SITES.forEach((q, i) => { q.id = i; q.half = 21 * q.u; q.w = q.w || q.u; });
export const HW = { x: -66 + (34 + HWY.w / 2 - 40) * .6 * 1.1, y: 4 + HWY.h * .6 * 1.1, w: HWY.w * .6 * 1.1 };   // 高架の中心と路面の高さ（世界の高架とそろえる）
export const seedOf = (id, gen) => id * 131 + gen * 977 + 7;
export function buildSite(P, id, gen = 0) { P.reset(); const r = rng(seedOf(id, gen)); SITES[id].build(P, r); return r; }
