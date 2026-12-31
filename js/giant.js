// 巨大機の飾り。人の大きさ（1/14）の通路・手すり・階段・小窓を付けて、途方もない大きさを伝える
import * as THREE from 'three';
import { kit } from './kit.js';
export function giantDeck(M, H, U) {
  const K = kit(M, H), { V, CY, tube, EX } = K, { paint, dark, steel, lamp, red, hazard, vest, helm, glass } = M, box = (w, h, d, m, x, y, z, p = H) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; p.add(o); return o; };
  const rail = (P, y, p = H) => { for (let i = 0; i + 1 < P.length; i++) { const [a, b] = [P[i], P[i + 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), an = Math.atan2(-(b[1] - a[1]), b[0] - a[0]), n = Math.max(1, Math.round(l / .2)); for (const h of [.075, .14]) box(l, .01, .01, hazard, (a[0] + b[0]) / 2, y + h, (a[1] + b[1]) / 2, p).rotation.y = an; for (let k = 0; k <= n; k++) box(.011, .14, .011, dark, a[0] + (b[0] - a[0]) * k / n, y + .07, a[1] + (b[1] - a[1]) * k / n, p); } };
  const man = (x, y, z, a = 0) => { const o = new THREE.Group(); o.position.set(x, y, z); o.rotation.y = a; o.scale.setScalar(.62); H.add(o); box(.045, .09, .06, vest, 0, .14, 0, o); box(.035, .1, .05, dark, 0, .05, 0, o); const h = CY(.022, .024, .035, helm, 0, .205, 0, o, 'y', 8); h.castShadow = false; };
  // 機械室の上に、さらに一段の機械室
  EX([[-2.45, 2.28], [-.1, 2.28], [-.1, 3.05], [-.35, 3.2], [-2.35, 3.2], [-2.45, 3.1]], 2.2, paint, H, .04); for (const s of [-1, 1]) { for (let i = 0; i < 5; i++) { box(.32, .3, .02, dark, -2.18 + i * .42, 2.68, s * 1.115); for (let k = 0; k < 5; k++) { const o = box(.3, .02, .03, steel, -2.18 + i * .42, 2.57 + k * .055, s * 1.13); o.rotation.x = s * .5; } } for (let i = 0; i < 11; i++) box(.07, .05, .012, i % 3 ? glass : lamp, -2.3 + i * .2, 2.98, s * 1.112); }
  for (const z of [-.6, -.2, .2, .6]) { CY(.09, .11, .5, dark, -1.9, 3.4, z, H, 'y', 14); CY(.1, .1, .05, steel, -1.9, 3.64, z, H, 'y', 14); } box(.9, .16, 1.5, dark, -1.0, 3.26, 0); for (let i = 0; i < 3; i++) CY(.2, .2, .04, steel, -1.28 + i * .3, 3.36, i & 1 ? .35 : -.35, H, 'y', 18);
  // 外周の通路
  for (const s of [-1, 1]) { box(3.5, .03, .3, dark, -.5, 1.42, s * 1.5); rail([[-2.25, s * 1.64], [1.25, s * 1.64]], 1.44); for (let i = 0; i < 6; i++) box(.03, .18, .3, dark, -2.1 + i * .64, 1.32, s * 1.5); } rail([[-2.4, -1.05], [-2.4, 1.05], [-.15, 1.05]], 3.2); rail([[-2.4, -1.05], [-.15, -1.05], [-.15, 1.05]], 3.2);
  // 階段
  for (const [x0, y0, x1, y1, z, p] of [[1.15, 1.44, .1, 2.28, 1.5, H], [-2.1, 2.3, -1.2, 3.2, 1.28, H]]) { const n = 13; for (let i = 0; i < n; i++) box(.07, .012, .15, steel, x0 + (x1 - x0) * (i + .5) / n, y0 + (y1 - y0) * (i + .5) / n, z, p); const l = Math.hypot(x1 - x0, y1 - y0), a = Math.atan2(y1 - y0, x1 - x0); for (const s of [-1, 1]) { box(l, .03, .012, hazard, (x0 + x1) / 2, (y0 + y1) / 2, z + s * .08, p).rotation.z = a; box(l, .01, .01, hazard, (x0 + x1) / 2, (y0 + y1) / 2 + .13, z + s * .08, p).rotation.z = a; } }
  // 投光器と航空障害灯、クレーン
  for (const [x, z] of [[-.2, -.95], [-.2, .95], [-2.3, -.95], [-2.3, .95]]) { CY(.018, .022, .7, dark, x, 3.5, z, H, 'y', 8); box(.05, .09, .22, dark, x + .02, 3.86, z); box(.012, .07, .19, lamp, x + .05, 3.86, z); } for (const z of [-.95, .95]) CY(.03, .03, .06, red, -1.2, 3.25, z, H, 'y', 8); tube([[-.7, 3.2, .8], [-.7, 3.9, .8], [-.2, 4.1, .8]], .025, hazard, H, 8);
  man(.9, 1.44, 1.5, .6); man(-.6, 1.44, -1.5, 2); man(-.35, 3.2, .3, 1); man(-1.6, 1.44, 1.5, -1);
  // 足回りの点検通路
  for (const s of [-1, 1]) { box(2.6, .02, .16, dark, 0, .98, s * 1.36, U); rail([[-1.3, s * 1.43], [1.3, s * 1.43]], .99, U); }
}
