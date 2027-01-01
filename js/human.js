// 主人公。作者が作ったモデル（assets/worker.glb。骨17本と槌入り）を、骨ごと動かす。
// モデルは +z が前・+x が左。ゲームは +x が前・+z が右なので、(x,y,z) → (-z,y,x) と読み替える。
import * as THREE from 'three';
import { mergeGeometries } from '../lib/BufferGeometryUtils.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion(), Y = V(0, 1, 0), clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const NAMES = ['hips', 'spine', 'chest', 'neck', 'head', 'upper_armL', 'forearmL', 'handL', 'upper_armR', 'forearmR', 'handR', 'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR'];
// 近い頂点どうしを1つに寄せて、三角形を減らす。作者のモデルは変えず、小さく映る時と影にだけ使う
function coarse(g, c) {
  const P = g.attributes.position, N = g.attributes.normal, K = g.attributes.color, J = g.attributes.skinIndex, W = g.attributes.skinWeight, M = new Map(), to = new Int32Array(P.count), rep = [], q = v => Math.round(v / c);
  for (let i = 0; i < P.count; i++) { let b = 0; for (let k = 1; k < 4; k++) if (W.getComponent(i, k) > W.getComponent(i, b)) b = k; const nx = N.getX(i), ny = N.getY(i), nz = N.getZ(i), key = [q(P.getX(i)), q(P.getY(i)), q(P.getZ(i)), nx > .3 ? 1 : nx < -.3 ? 2 : 0, ny > .3 ? 1 : ny < -.3 ? 2 : 0, nz > .3 ? 1 : nz < -.3 ? 2 : 0, K.getX(i) * 99 | 0, K.getY(i) * 99 | 0, K.getZ(i) * 99 | 0, J.getComponent(i, b)].join(); let r = M.get(key); if (r === undefined) { M.set(key, r = i); } to[i] = r; }
  const S = g.index ? g.index.array : null, n = S ? S.length : P.count, I = [], seen = new Set(), cell = i => q(P.getX(i)) + ',' + q(P.getY(i)) + ',' + q(P.getZ(i)); for (let i = 0; i < n; i += 3) { const a = to[S ? S[i] : i], b = to[S ? S[i + 1] : i + 1], d = to[S ? S[i + 2] : i + 2]; const A = cell(a), B = cell(b), D = cell(d); if (A === B || B === D || A === D) continue; I.push(a, b, d); } void rep; void seen;
  const o = new THREE.BufferGeometry(); for (const k in g.attributes) o.setAttribute(k, g.attributes[k]); o.setIndex(I); return o;
}
export const toRig = (v, o = v) => { const x = v.x, z = v.z; return o.set(-z, v.y, x); };

// 部品を1つの形にまとめる（色は頂点に持たせる）。元は材質が26種類で、そのままだと描く回数が多すぎる
export function prepare(gltf, lit) {
  const S = gltf.scene, body = [], tool = [], paint = (m, L) => { const g = m.geometry.clone(), c = m.material.color, n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); L.push(g); }; let skin = null; S.updateMatrixWorld(true); S.traverse(o => { if (o.isSkinnedMesh) { skin = o; paint(o, body); } else if (o.isMesh) paint(o, tool); });
  const B = {}; S.traverse(o => { if (o.isBone) B[o.name] = o; }); const H = S.getObjectByName('Hammer'), mat = lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .8, side: THREE.DoubleSide })), rest = {}; for (const n of NAMES) { const b = B[n], p = V(), q = Q(), s = V(); b.matrixWorld.decompose(p, q, s); rest[n] = { p, q, y: Y.clone().applyQuaternion(q), l: b.position.clone(), lq: b.quaternion.clone(), up: NAMES.includes(b.parent.name) ? b.parent.name : null }; }
  // 槌: 柄の向き（手元→頭）と、頭の中心。どちらも槌の座標
  const head = V(-.0123, -.2277, .308), tail = V(.0041, .0986, -.1666), dir = head.clone().sub(tail).normalize();
  const full = mergeGeometries(body); return { lite: coarse(full, .011), shade: coarse(full, .035), body: full, tool: mergeGeometries(tool), mat, rest, order: skin.skeleton.bones.map(b => b.name), inv: skin.skeleton.boneInverses, head, dir, gripQ: H.quaternion.clone(), gripP: H.position.clone() };
}

const a = V(), b = V(), c = V(), d = V(), m1 = new THREE.Matrix4(), m2 = new THREE.Matrix4(), q1 = Q(), q2 = Q(), q3 = Q();
const frame = (m, y, n) => { a.copy(n).addScaledVector(y, -n.dot(y)); if (a.lengthSq() < 1e-6) a.set(1, 0, 0).addScaledVector(y, -y.x); a.normalize(); b.crossVectors(a, y); return m.makeBasis(a, y, b); };   // y=骨の向き、n=曲がる軸
const turn = (o, y0, n0, y1, n1) => { q1.setFromRotationMatrix(frame(m1, y0, n0)); q2.setFromRotationMatrix(frame(m2, y1, n1)); return o.copy(q2).multiply(q1.invert()); };

const SHADOW = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
export class Human {
  constructor(H) {
    this.H = H; const root = this.root = new THREE.Group(); root.rotation.y = Math.PI / 2; const B = this.B = {}; for (const n of NAMES) { const o = B[n] = new THREE.Bone(), r = H.rest[n]; o.name = n; o.position.copy(r.l); o.quaternion.copy(r.lq); (r.up ? B[r.up] : root).add(o); }
    const m = this.mesh = new THREE.SkinnedMesh(H.body, H.mat); m.receiveShadow = true; m.frustumCulled = false; root.add(m); root.updateMatrixWorld(true); const sk = new THREE.Skeleton(H.order.map(n => B[n]), H.inv); m.bind(sk, new THREE.Matrix4());
    // 影は粗い形で落とす（ふだんの描画では何も描かない）。大きく映る時だけ、元のモデルの細かさで描く
    const g = H.shade.clone(), s = new THREE.SkinnedMesh(g, SHADOW), n = g.index.count; g.setDrawRange(0, 0); s.castShadow = true; s.frustumCulled = false; s.onBeforeShadow = () => g.setDrawRange(0, n); s.onAfterShadow = () => g.setDrawRange(0, 0); root.add(s); s.bind(sk, new THREE.Matrix4());
    const v = V(), w = V(), size = new THREE.Vector2(); m.onBeforeRender = (r, sc, cam) => { if (!cam.isPerspectiveCamera) return; r.getDrawingBufferSize(size); const px = 1.8 * v.setFromMatrixColumn(root.matrixWorld, 1).length() / w.setFromMatrixPosition(root.matrixWorld).distanceTo(cam.position) / Math.tan(cam.fov * Math.PI / 360) / 2 * size.y, k = px > (m.geometry === H.body ? 230 : 260) ? H.body : H.lite; this.want = k; };
    this.tool = new THREE.Mesh(H.tool, H.mat); this.tool.castShadow = this.tool.receiveShadow = true; root.add(this.tool); this.w = {}; for (const n of NAMES) this.w[n] = { p: V(), q: Q() };
    const R = H.rest, seg = (x, y, z) => { const u = R[y].p.clone().sub(R[x].p), v = R[z].p.clone().sub(R[y].p); return { l1: u.length(), l2: v.length(), n: u.clone().cross(v).normalize(), d1: u.normalize(), d2: v.normalize() }; }; this.arm = [seg('upper_armL', 'forearmL', 'handL'), seg('upper_armR', 'forearmR', 'handR')]; this.leg = [seg('thighL', 'shinL', 'footL'), seg('thighR', 'shinR', 'footR')];
    // 握った時の、柄の向きと通る場所（右手の座標。左手は左右を反転）
    this.gd = [0, 1].map(i => { const v = H.dir.clone().applyQuaternion(H.gripQ); if (!i) v.x *= -1; return v; }); this.gp = [0, 1].map(i => { const v = H.gripP.clone(); if (!i) v.x *= -1; return v; });
  }
  // 骨の世界向きを決める。親から順に呼ぶ
  put(n, q) { const r = this.H.rest[n], w = this.w[n], u = r.up && this.w[r.up]; w.q.copy(q); if (u) { w.p.copy(r.l).applyQuaternion(u.q).add(u.p); this.B[n].quaternion.copy(u.q).invert().multiply(q); } return w; }
  spin(n, yaw, pitch, roll = 0) { q3.setFromEuler(new THREE.Euler(pitch, yaw, roll, 'YXZ')); return this.put(n, q3.multiply(this.H.rest[n].q)); }
  // 腰の位置と、前かがみ(lean)・ひねり(tw)
  trunk(x, y, lean, tw, nod = 0) { const h = this.B.hips; h.position.set(0, y, x); this.w.hips.p.copy(h.position); const q = q3.setFromEuler(new THREE.Euler(lean * .35, tw * .3, 0, 'YXZ')).multiply(this.H.rest.hips.q); this.w.hips.q.copy(q); h.quaternion.copy(q); this.spin('spine', tw * .65, lean * .8); this.spin('chest', tw, lean * 1.15); this.spin('neck', tw * .6, lean * .7); this.spin('head', tw * .25, lean * .3 + nod); for (const n of ['upper_armL', 'upper_armR', 'thighL', 'thighR']) { const r = this.H.rest[n], u = this.w[r.up]; this.w[n].p.copy(r.l).applyQuaternion(u.q).add(u.p); } }
  // 2本の骨で to まで届かせる。pole=ひじ・ひざの出る向き
  reach(S, up, lo, end, to, pole) {
    const o = this.w[up].p, mx = S.l1 + S.l2 - .003; c.copy(to).sub(o); const D = clamp(c.length(), .08, mx); c.normalize(); d.copy(pole).addScaledVector(c, -pole.dot(c)).normalize(); const k = clamp((S.l1 ** 2 + D * D - S.l2 ** 2) / (2 * S.l1 * D), -1, 1), h = Math.sqrt(1 - k * k), n = new THREE.Vector3().crossVectors(d, c), y1 = new THREE.Vector3().copy(c).multiplyScalar(k).addScaledVector(d, h), e = V().copy(o).addScaledVector(c, D), y2 = V().copy(e).sub(V().copy(o).addScaledVector(y1, S.l1)).normalize(), q = Q();
    this.put(up, turn(q, S.d1, S.n, y1, n).multiply(this.H.rest[up].q)); this.put(lo, turn(q, S.d2, S.n, y2, n).multiply(this.H.rest[lo].q)); this.w[end].p.copy(this.H.rest[end].l).applyQuaternion(this.w[lo].q).add(this.w[lo].p);
  }
  leg_(i, to, pitch) { const L = i ? 'R' : 'L'; this.reach(this.leg[i], 'thigh' + L, 'shin' + L, 'foot' + L, to, V(i ? -.12 : .12, .1, 1)); this.put('foot' + L, q3.setFromEuler(new THREE.Euler(pitch, 0, 0)).multiply(this.H.rest['foot' + L].q)); }
  // 手首を p へ。力を抜いた手
  free(i, p, pole) { const L = i ? 'R' : 'L'; this.reach(this.arm[i], 'upper_arm' + L, 'forearm' + L, 'hand' + L, p, pole); this.put('hand' + L, Q().copy(this.w['forearm' + L].q).multiply(this.H.rest['hand' + L].lq)); }
  // 点 p を通る棒（向き dir=親指の側）を握る
  hold(i, p, dir, pole) {
    const L = i ? 'R' : 'L', g = this.gd[i], r = V().copy(p).sub(this.w['upper_arm' + L].p).normalize(), q = Q(), y = Y; const f = (m, u, v) => { const x = V().copy(u), z = V().copy(v).addScaledVector(u, -v.dot(u)); if (z.lengthSq() < .01) z.set(0, -1, .3).addScaledVector(u, u.y - .3 * u.z); z.normalize(); return m.makeBasis(x, z, V().crossVectors(x, z)); };
    q1.setFromRotationMatrix(f(m1, g, y)); q2.setFromRotationMatrix(f(m2, dir, r)); q.copy(q2).multiply(q1.invert()); const wrist = V().copy(p).sub(V().copy(this.gp[i]).applyQuaternion(q)); this.reach(this.arm[i], 'upper_arm' + L, 'forearm' + L, 'hand' + L, wrist, pole); this.put('hand' + L, q);
  }
  // 槌を、右手に下げた時の位置と向き
  carried(p, q) { const w = this.w.handR; q.copy(w.q).multiply(this.H.gripQ); return p.copy(this.H.gripP).applyQuaternion(w.q).add(w.p); }
  // 槌の頭の中心 h と、柄の向き dir から、槌の位置と向き。face=打つ面の向き
  aim(h, dir, face, p, q) { const f = (m, u, v) => { const z = V().copy(v).addScaledVector(u, -v.dot(u)).normalize(); return m.makeBasis(u, z, V().crossVectors(u, z)); }; q1.setFromRotationMatrix(f(m1, this.H.dir, V(.51, .69, .52))); q2.setFromRotationMatrix(f(m2, dir, face)); q.copy(q2).multiply(q1.invert()); return p.copy(h).sub(V().copy(this.H.head).applyQuaternion(q)); }
}
