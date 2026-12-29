// ダンプカー。現場の回収口と、工場の受入・出荷を行き来する。寸法は実寸(m)
import * as THREE from 'three';
import { mergeStatic, gearMaterial, L } from './looks.js';
import { kit } from './kit.js';
let pileMat = null; export const pileMaterial = () => pileMat || (pileMat = gearMaterial({ name: 'gravel', layer: L.DUSTY, rep: .8, tint: [1.15, 1.13, 1.1], grime: .1 }));
export function pileGeometry(w, d, h, n = 12) { const g = new THREE.PlaneGeometry(w, d, n, n).rotateX(-Math.PI / 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const e = Math.max(Math.abs(p.getX(i)) / w, Math.abs(p.getZ(i)) / d) * 2; p.setY(i, Math.max(0, 1 - e * e) * h + Math.sin(i * 12.9) * h * .06 * (e < .98 ? 1 : 0)); } g.computeVertexNormals(); return g; }

export class Truck {
  constructor(M, scene, color) {
    const root = this.root = new THREE.Group(), body = color ? { ...M, paint: color } : M, { V, CY, EX, tube, tag } = kit(body, root), { paint, dark, steel, glass, tire, lamp, red, green, worn, hazard, seat } = body, F = new THREE.Group(); root.add(F); scene.add(root);
    V(7.0, .24, .9, dark, -.1, .92, 0, F, .04); V(.3, .5, 2.4, dark, 3.55, .72, 0, F, .05); V(.1, .16, 2.1, hazard, -3.72, .8, 0, F, .01).castShadow = false;
    // 運転台
    EX([[1.7, .78], [3.62, .78], [3.7, 1.0], [3.7, 1.75], [3.45, 2.75], [3.2, 2.9], [1.75, 2.9], [1.7, 2.8]], 2.36, paint, F, .09); EX([[3.52, 1.78], [3.75, 1.78], [3.5, 2.66], [3.3, 2.66]], 2.1, glass, F, .01).castShadow = false; V(.05, .5, 1.5, dark, 3.72, 1.32, 0, F, .02); for (let i = 0; i < 4; i++) V(.03, .04, 1.4, steel, 3.75, 1.16 + i * .11, 0, F, .005);
    for (const s of [-1, 1]) { EX([[2.35, 1.78], [3.42, 1.78], [3.22, 2.6], [2.35, 2.6]], .03, glass, F, .004, s * 1.185).castShadow = false; V(.02, 1.7, .03, dark, 2.2, 1.7, s * 1.19, F, .004); V(.14, .04, .04, dark, 2.4, 1.6, s * 1.21, F, .008); V(.05, .18, .34, lamp, 3.72, .98, s * .92, F, .02); V(.05, .1, .1, red, -3.7, 1.0, s * .95, F, .01); tube([[3.45, 2.4, s * 1.2], [3.72, 2.45, s * 1.42], [3.72, 2.15, s * 1.44]], .02, dark, F, 8); V(.05, .42, .2, dark, 3.72, 2.0, s * 1.46, F, .02); V(1.3, .36, .4, dark, .6, .72, s * .95, F, .05); CY(.28, .28, .9, steel, 1.35, .75, s * .85, F, 'x', 18); }
    // 荷台
    const B = this.bed = new THREE.Group(); root.add(B); B.position.set(-3.4, 1.12, 0); const len = 4.9, h = 1.05; V(len, .1, 2.36, worn, len / 2, .05, 0, B, .02); for (const s of [-1, 1]) { V(len, h, .07, green, len / 2, h / 2 + .08, s * 1.17, B, .015); V(len + .06, .1, .13, green, len / 2, h + .1, s * 1.17, B, .02); for (let i = 0; i < 7; i++) V(.09, h, .1, green, .3 + i * .72, h / 2 + .06, s * 1.22, B, .015); } V(.08, h + .5, 2.36, green, len, h / 2 + .3, 0, B, .02); V(.07, h, 2.3, green, .0, h / 2 + .06, 0, B, .02); V(.7, .06, 2.3, green, len + .3, h + .52, 0, B, .015); tag(1.6, .42, body.decal2, len / 2, .62, 1.285, 0, B);
    this.fill = new THREE.Mesh(pileGeometry(len - .15, 2.2, .75), pileMaterial()); this.fill.position.set(len / 2, .2, 0); this.fill.castShadow = this.fill.receiveShadow = true; B.add(this.fill);
    this.wheels = []; for (const [x, dual] of [[2.75, 0], [-1.35, 1], [-2.65, 1]]) for (const s of [-1, 1]) { const g = new THREE.Group(); g.position.set(x, .5, s * (dual ? .93 : 1.02)); root.add(g); CY(.5, .5, dual ? .52 : .3, tire, 0, 0, 0, g, 'z', 22); CY(.3, .3, dual ? .54 : .32, steel, 0, 0, 0, g, 'z', 16); CY(.13, .13, dual ? .6 : .38, dark, 0, 0, 0, g, 'z', 12); mergeStatic(g); this.wheels.push(g); }
    for (const s of [-1, 1]) { V(1.1, .06, .42, dark, 2.75, 1.08, s * 1.0, F, .02); V(2.5, .05, .6, dark, -2.0, 1.06, s * .92, F, .02); } void seat;
    root.updateMatrixWorld(true); mergeStatic(B, [this.fill]); mergeStatic(F); this.setFill(0); this.spin = 0; this.tip = 0;
  }
  setFill(f) { this.f = f; this.fill.visible = f > .02; this.fill.position.y = .12 + f * .85; this.fill.scale.y = .3 + f * .8; }
  place(x, y, z, yaw, k, moved = 0) { this.root.position.set(x, y, z); this.root.rotation.y = yaw; this.root.scale.setScalar(k); this.spin += moved / k / .5; for (const w of this.wheels) w.rotation.z = -this.spin; this.bed.rotation.z = this.tip; }
}
