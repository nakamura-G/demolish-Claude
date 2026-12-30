// スキッドステアローダー: その場で回れる小さなローダー。動きはホイールローダーと同じで、見た目と小回りだけ違う
import * as THREE from 'three';
import { Loader } from './loader.js';
import { LOADER, scaleBucket } from './physics.js';
import { mergeStatic } from './looks.js';
import { kit } from './kit.js';
const AX = -1.55, AY = 2.15, AL = 4.7;   // 腕の付け根は車体の後ろ上
export class Skid extends Loader {
  setScale(K) { super.setScale(K); this.B = scaleBucket(LOADER, K, .74); this.hx = 2.0 * K; this.hz = 1.35 * K; this.body = [[.35 * K, 1.36 * K], [-.75 * K, 1.36 * K]]; }
  buildModel(M) {
    const { add, V, CY, EX, tube } = kit(M, this.root), { paint, dark, steel, glass, rubber, lamp, red, hazard, worn, tire, seat, vest, helm } = M, F = this.front = new THREE.Group(), R = this.rear = new THREE.Group(); this.root.add(F, R);
    const wheel = (x, z) => { const g = new THREE.Group(); g.position.set(x, .72, z); F.add(g); CY(.72, .72, .5, tire, 0, 0, 0, g, 'z', 26); CY(.42, .42, .53, paint, 0, 0, 0, g, 'z', 20); CY(.16, .16, .6, dark, 0, 0, 0, g, 'z', 12); for (let i = 0; i < 16; i++) for (const e of [-1, 1]) { const a = (i + (e > 0 ? .5 : 0)) * .3927, o = V(.08, .1, .26, tire, Math.cos(a) * .72, Math.sin(a) * .72, e * .13, g, .02); o.rotation.set(0, e * .4, a, 'ZYX'); } mergeStatic(g); return g; };
    this.wheels = [wheel(1.05, -1.08), wheel(1.05, 1.08), wheel(-.75, -1.08), wheel(-.75, 1.08)];
    V(3.3, .75, 1.5, paint, -.1, .85, 0, F, .06); EX([[-1.85, 1.1], [-.55, 1.1], [-.55, 2.2], [-1.4, 2.25], [-1.85, 1.9]], 1.5, paint, F, .06); V(.06, .7, 1.1, dark, -1.9, 1.45, 0, F, .01); for (let i = 0; i < 9; i++) V(.05, .03, 1.1, steel, -1.93, 1.16 + i * .07, 0, F, .005); V(.05, .14, 1.4, hazard, -1.92, .92, 0, F, .006);
    // 運転席（格子の付いた箱）
    V(1.55, .08, 1.36, paint, .25, 2.85, 0, F, .03); for (const s of [-1, 1]) { for (const x of [-.48, 1.0]) V(.09, 1.7, .09, paint, x, 2.0, s * .62, F, .015); for (let i = 0; i < 7; i++) V(1.4, .022, .022, dark, .26, 1.45 + i * .2, s * .63, F, .004); for (let i = 0; i < 6; i++) V(.022, 1.4, .022, dark, -.3 + i * .23, 2.05, s * .63, F, .004); V(.1, .16, .2, lamp, 1.03, 2.72, s * .45, F, .02); V(.04, .1, .1, red, -1.9, 1.95, s * .55, F, .01); }
    V(.02, 1.3, 1.1, glass, 1.0, 2.05, 0, F, .004).castShadow = false; V(.5, .1, .5, seat, -.05, 1.45, 0, F, .04); V(.12, .6, .48, seat, -.3, 1.75, 0, F, .05); V(.24, .42, .36, vest, -.12, 1.76, 0, F, .08); CY(.085, .09, .16, M.skin, -.1, 2.05, 0, F, 'y', 12); add(new THREE.SphereGeometry(.13, 18, 10, 0, 6.3, 0, 1.7), helm, -.1, 2.1, 0, F); for (const s of [-1, 1]) { V(.4, .09, .09, vest, .08, 1.78, s * .22, F, .03); CY(.02, .02, .4, dark, .32, 1.6, s * .24, F, 'y', 8); }
    this.beacon = CY(.06, .07, .14, red, -.3, 2.97, 0, F, 'y', 14); CY(.05, .05, .5, dark, -1.5, 2.45, .4, F, 'y', 10);
    // 腕: 後ろの付け根から前へ、車体をまたぐ
    const A = this.arm = new THREE.Group(); F.add(A); A.position.set(AX, AY, 0); for (const s of [-1, 1]) { const z = s * .86; EX([[-.15, -.16], [2.6, -.02], [3.4, -.35], [4.55, -.18], [4.75, 0], [4.55, .16], [3.45, .02], [2.7, .32], [-.15, .18]], .13, paint, A, .015, z); CY(.12, .12, .24, steel, 0, 0, z, A, 'z', 14); CY(.1, .1, .22, steel, AL, 0, z, A, 'z', 14); tube([[.6, .24, z], [2.2, .36, z], [3.5, .1, z]], .025, rubber, A, 12); } CY(.09, .09, 1.7, dark, 3.6, -.12, 0, A, 'z', 12);
    this.rods = [-1, 1].map(s => { const g = new THREE.Group(); F.add(g); CY(.07, .07, 1, dark, .5, 0, 0, g, 'x', 12); mergeStatic(g); g.position.set(-1.1, 1.05, s * .86); return g; });
    const K = this.bucket = new THREE.Group(); K.scale.z = .74; F.add(K); const P = LOADER.pts, B = LOADER, W = B.hw * 2; { const s = new THREE.Shape([...P, ...P.slice().reverse().map((p, i) => { const k = P.length - 1 - i, a = Math.max(0, k - 1), b = Math.min(P.length - 2, k), m = [B.nx[a] + B.nx[b], B.ny[a] + B.ny[b]], l = Math.hypot(...m); return [p[0] - m[0] / l * .07, p[1] - m[1] / l * .07]; })].map(q => new THREE.Vector2(...q))), g = new THREE.ExtrudeGeometry(s, { depth: W, bevelEnabled: false }); g.translate(0, 0, -W / 2); add(g, worn, 0, 0, 0, K); } for (const s of [-1, 1]) EX([...P.slice(0, 6), [1.24, .72]], .07, worn, K, .01, s * (B.hw + .025)); V(.4, .07, W + .1, steel, 1.95, -.44, 0, K, .02); V(.16, .12, W + .1, steel, .7, 1.4, 0, K, .02); for (const s of [-1, 1]) V(.3, .9, .2, dark, -.15, .35, s * .86, K, .03);
    mergeStatic(A); mergeStatic(K); mergeStatic(F, [A, K, ...this.rods, this.beacon, ...this.wheels]);
  }
  updateModel(time) {
    const sl = this.sl || [0, 0]; this.root.position.set(this.x, this.bob + (this.gy || 0), this.z); this.root.rotation.set(this.tilt[0] + sl[0], 0, this.tilt[1] + sl[1]); this.front.rotation.y = this.yaw; this.wheels.forEach((w, i) => { w.rotation.z = -this.spin[i & 1] * 1.28; });
    const r = this.r, y = this.y, a = Math.atan2(y - AY, r - AX), l = Math.hypot(y - AY, r - AX); this.arm.rotation.z = a; this.arm.scale.x = l / AL; this.bucket.position.set(r, y, 0); this.bucket.rotation.z = -this.c;
    const hx = AX + Math.cos(a) * 1.9, hy = AY + Math.sin(a) * 1.9; for (const g of this.rods) { g.rotation.z = Math.atan2(hy - 1.05, hx + 1.1); g.scale.x = Math.hypot(hy - 1.05, hx + 1.1); } this.beacon.visible = !this.on || (time * 2.2 % 1) < .5;
  }
}
