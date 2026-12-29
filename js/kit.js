// 重機や設備の見た目を組み立てる道具
import * as THREE from 'three';
import { mergeStatic } from './looks.js';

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

export function kit(M, root) {
  const add = (g, m, x, y, z, p) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; p.add(o); return o; };
  // 角を落とした箱（鉄板の溶接構造らしい縁になる）
  const V = (w, h, d, m, x = 0, y = 0, z = 0, p = root, r) => add(chamfer(w, h, d, r ?? Math.min(.035, w * .2, h * .2, d * .2)), m, x, y, z, p);
  const CY = (r1, r2, h, m, x, y, z, p, axis = 'y', seg = 18) => { const g = new THREE.CylinderGeometry(r1, r2, h, seg); if (axis === 'z') g.rotateX(Math.PI / 2); if (axis === 'x') g.rotateZ(Math.PI / 2); return add(g, m, x, y, z, p); };
  const EX = (pts, depth, m, p, bevel = .03, z = 0) => { const s = new THREE.Shape(pts.map(q => new THREE.Vector2(q[0], q[1]))); const g = new THREE.ExtrudeGeometry(s, { depth: depth - bevel * 2, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 2, curveSegments: 6 }); g.translate(0, 0, -(depth - bevel * 2) / 2); return add(g, m, 0, 0, z, p); };
  const tube = (pts, r, m, p, n = 20, tension = .5) => { const o = add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(q => new THREE.Vector3(...q)), false, 'catmullrom', tension), n, r, 6), m, 0, 0, 0, p); return o; };
  const bolt = (x, y, z, p, axis = 'z', r = .03) => CY(r, r, .03, steel, x, y, z, p, axis, 6);
  const tag = (w, h, m, x, y, z, ry, p, rz = 0) => { const o = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); o.position.set(x, y, z); o.rotation.set(0, ry, rz); o.receiveShadow = true; p.add(o); return o; };
  const { dark, chrome, steel } = M;
  const cyl = (r, p = root) => {
    const g = new THREE.Group(); p.add(g); const c = (a, h) => { const q = new THREE.CylinderGeometry(a, a, h, 18); q.rotateZ(Math.PI / 2); q.translate(.5 * h, 0, 0); return q; };
    const barrel = add(c(r, 1), dark, 0, 0, 0, g), rod = add(c(r * .56, 1), chrome, 0, 0, 0, g), cap = CY(r * 1.2, r * 1.2, .11, dark, 0, 0, 0, g, 'x', 18), pipe = CY(.016, .016, 1, steel, .5, r * 1.35, 0, g, 'x', 6); const e1 = CY(r * 1.05, r * 1.05, r * 2.1, steel, 0, 0, 0, g, 'z', 14), e2 = CY(r, r, r * 2, steel, 0, 0, 0, g, 'z', 14);
    for (const q of [cap, e1, e2, pipe]) q.castShadow = false;
    return { g, barrel, rod, cap, e1, e2, pipe };
  };
  return { add, V, CY, EX, tube, bolt, tag, cyl };
}
export function setCyl(c, x1, y1, x2, y2, z, blen) {
  if (!c.done) { c.done = true; c.barrel.scale.x = blen; c.pipe.scale.x = blen * .8; c.pipe.position.x = blen * .5; c.cap.position.x = blen; const at = c.g.position.clone(), ry = c.g.rotation.z; mergeStatic(c.g, [c.rod, c.e2]); c.g.position.copy(at); c.g.rotation.z = ry; }   // 筒の側は長さが変わらないので1つにまとめる
  const l = Math.hypot(x2 - x1, y2 - y1);
  c.g.position.set(x1, y1, z); c.g.rotation.z = Math.atan2(y2 - y1, x2 - x1);
  c.rod.position.x = blen - .1; c.rod.scale.x = Math.max(.05, l - blen + .1); c.e2.position.x = l;
}
export function circ(x1, y1, r1, x2, y2, r2) {
  const dx = x2 - x1, dy = y2 - y1; let d = Math.hypot(dx, dy) || .001; const dd = Math.min(d, r1 + r2 - .001);
  const a = (r1 * r1 - r2 * r2 + dd * dd) / (2 * dd), h = Math.sqrt(Math.max(0, r1 * r1 - a * a));
  const ux = dx / d, uy = dy / d;
  return [x1 + ux * a - uy * h, y1 + uy * a + ux * h];   // 外側へ張り出す側
}
