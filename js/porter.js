// 自動回収車の運転。通れる所のマス目を作り、瓦礫の濃い所まで道を探して進み、回収口か、そこへ続くコンベアの近い方へあける。
// 建物や設備にぶつかって迷わないよう、行き先はいつも「車で着ける所」から選ぶ。
import { S, NX, NZ } from './physics.js';
import { idx, T } from './building.js';
const TN = 1.2, H = 32, O = -19.2, MAX = H * 180, clamp = (v, a, b) => v < a ? a : v > b ? b : v;   // 1マス1.2m（建物のセル2つ分）
const map = new Uint8Array(MAX), heat = new Uint16Array(MAX), from = new Int32Array(MAX), step = new Uint16Array(MAX), Q = new Int32Array(MAX); let W = H, made = -99, key = null;
const cx = k => O + (k % W + .5) * TN, cz = k => O + ((k / W | 0) + .5) * TN, cell = (x, z) => clamp((x - O) / TN | 0, 0, W - 1) + W * clamp((z - O) / TN | 0, 0, H - 1);

// g: { D, C, pit, env, t, K }。まわり全部の車で使い回し、1.2秒ごとに作り直す。2=ふさがっている 1=車体がかする 0=通れる
function chart(g, m) {
  const { C, D, pit, env } = g; if (key === C && g.t - made < 1.2 && g.t >= made) return; key = C; made = g.t; W = Math.min(180, H + Math.ceil(D.xr / TN)); map.fill(0);
  if (C.standing) { const top = Math.max(1, Math.ceil(2.7 * m.K / S)); for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { let hit = false; for (let b = 0; b < top && !hit; b++) for (let q = 0; q < 4; q++) { const a = 8 + i * 2 + (q & 1), c = 8 + j * 2 + (q >> 1); if (a >= NX || c >= NZ) continue; const k = C.grid[idx(a, b, c)]; if (k >= 0 && C.state[k] === 1 && C.type[k] !== T.WIN && !C.isStub(k)) { hit = true; break; } } if (hit) map[i + j * W] = 2; } }
  const R = 1.75 * m.K, rs = [[pit.x, pit.z, pit.hx, pit.hz], [pit.x + pit.hx + 2.4, pit.z, 2.2, .9], ...(env.line ? env.line.solids : [])];
  for (let k = 0; k < W * H; k++) { const x = cx(k), z = cz(k); for (const q of rs) { const d = Math.hypot(Math.max(0, Math.abs(x - q[0]) - q[2]), Math.max(0, Math.abs(z - q[1]) - q[3])); if (d < R * .5) map[k] = 2; else if (d < R && !map[k]) map[k] = 1; } if (Math.abs(x - D.xr / 2) > 20.6 + D.xr / 2 - R || Math.abs(z) > 20.6 - R) map[k] = Math.max(map[k], 1); }
  if (R > .5) for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const k = i + j * W; if (map[k] !== 2 || !solid(k, rs)) continue; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const p = i + a, q = j + b; if (p >= 0 && q >= 0 && p < W && q < H && !map[p + q * W]) map[p + q * W] = 1; } }
}
const solid = (k, rs) => { const x = cx(k), z = cz(k); for (const q of rs) if (Math.abs(x - q[0]) < q[2] + 1 && Math.abs(z - q[1]) < q[3] + 1) return false; return true; };   // 回収口や設備のまわりは、もう車体の幅を見てある

// 今いる所から、着ける所を近い順に回る。see(マス, 歩数) が true を返したらそこで終わり、そのマスを返す
const NB = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
function spread(m, see) {
  from.fill(-2, 0, W * H); const s = cell(m.x, m.z); let h = 0, t = 0; Q[t++] = s; from[s] = -1; step[s] = 0;
  while (h < t) { const k = Q[h++], i = k % W, j = k / W | 0, free = map[k] === 0; if ((free || k === s) && see(k, step[k])) return k; for (const [a, b] of NB) { const p = i + a, q = j + b; if (p < 0 || q < 0 || p >= W || q >= H) continue; const n = p + q * W; if (from[n] !== -2 || map[n] === 2 || (free && map[n])) continue; if (a && b && (map[i + b * W + j * W] === 2 || map[p + j * W] === 2)) continue; from[n] = k; step[n] = step[k] + 1; Q[t++] = n; } }
  return -1;
}
const route = k => { const P = []; for (let n = k; n >= 0; n = from[n]) P.push([cx(n), cz(n)]); P.reverse(); if (P.length > 1) P.shift(); return P; };
const clear = (x0, z0, x1, z1) => { const l = Math.hypot(x1 - x0, z1 - z0), n = Math.ceil(l / .5); for (let i = 1; i <= n; i++) if (map[cell(x0 + (x1 - x0) * i / n, z0 + (z1 - z0) * i / n)]) return false; return true; };

const ok = (g, m, i) => { const { D, env } = g; return D.alive[i] && !D.held[i] && D.inB[i] !== g.me.id && !g.pit.guide[i] && D.y[i] < 1.5 && D.y[i] > -.05 && !(env.line && env.line.on(D.x[i], D.z[i])); };
// バケットのまわりで、いま すくえる数（heapUp と同じ広さ）
function around(g, m) { const { D } = g, R = m.B.hw + 1.1 * m.K + 1; let n = 0; for (let i = 0; i < D.hi; i++) if (D.alive[i] && (D.inB[i] === m.id || (ok(g, m, i) && Math.hypot(D.x[i] - m.pose.x, D.z[i] - m.pose.z) < R))) n++; return n; }

export function think(m, dt, g) {
  const A = m.ai, I = m.inp.move, { D, pit, env } = g, P = m.pose, reach = Math.hypot(P.x - m.x, P.z - m.z), full = g.fill(m) * .5; A.t += dt; A.bad = A.bad || new Map();
  const go = (x, z, s = 1) => { const dx = x - m.x, dz = z - m.z, d = Math.hypot(dx, dz) || 1, f = Math.min(1, d / 1.2) * s; I.x = dx / d * f; I.z = dz / d * f; return d; }, to = s => { A.s = s; A.t = 0; A.st = 0; I.x = I.z = 0; };
  const follow = () => { const L = A.path; while (L.length > 1 && Math.hypot(L[0][0] - m.x, L[0][1] - m.z) < 1) L.shift(); if (A.look-- <= 0) { A.look = 6; let n = 0; for (let k = Math.min(L.length - 1, 9); k > 0; k--) if (clear(m.x, m.z, L[k][0], L[k][1])) { n = k; break; } if (n) L.splice(0, n); } return L.length > 1 ? (go(L[0][0], L[0][1], 1), I.x && normal(I), 99) : go(L[0][0], L[0][1]); };
  m.inp.turn = A.s !== 4;   // 下がる時のほかは、後ろ向きに走らせない
  if (m.vel < .22 && A.s !== 3 && A.s !== 0) A.st = (A.st || 0) + dt; else A.st = Math.max(0, (A.st || 0) - dt * 2);
  m.inp.lift = m.mode === 'open' && env.line && env.line.on(P.x, P.z) ? 1 : 0;   // コンベアをまたぐ時は、載っている瓦礫をすくわないようにバケットを上げる
  if (A.s === 0) {   // 行き先を選ぶ。着ける所のうち、まわりに瓦礫が多くて近い所
    I.x = I.z = 0; if (A.t < (A.idle || 0)) return; A.idle = 0; chart(g, m); heat.fill(0, 0, W * H); let any = 0; for (let i = 0; i < D.hi; i++) if (ok(g, m, i)) { heat[cell(D.x[i], D.z[i])]++; any++; }
    for (const [k, t] of A.bad) if (g.t > t || t - g.t > 60) A.bad.delete(k); let best = -1, bv = 0; if (any) spread(m, (k, n) => { const i = k % W, j = k / W | 0; let h = 0; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const p = i + a, q = j + b; if (p >= 0 && q >= 0 && p < W && q < H) h += heat[p + q * W]; } if (!h) return false; let v = Math.min(h, full) / (16 + n * TN); if (A.bad.has(i >> 1 | (j >> 1) << 8)) v *= .05; for (const o of g.others(m)) if (o.ai.s === 1 && Math.hypot(o.ai.x - cx(k), o.ai.z - cz(k)) < 4) v *= .3; { const e = g.me, r = 3.5 + 2.5 * e.K; if (Math.hypot(e.x - cx(k), e.z - cz(k)) < r || (e.kind !== 'tank' && Math.hypot(e.pose.x - cx(k), e.pose.z - cz(k)) < r)) v *= .12; } if (v > bv) { bv = v; best = k; } return false; });
    if (best < 0) { to(0); A.idle = 1; return; } A.x = cx(best); A.z = cz(best); A.k = best % W >> 1 | (best / W >> 1) << 8; A.look = 0; A.n = 0;
    { let n = 0, x = 0, z = 0; for (let i = 0; i < D.hi; i++) if (ok(g, m, i) && Math.abs(D.x[i] - A.x) < 1.9 && Math.abs(D.z[i] - A.z) < 1.9) { n++; x += D.x[i]; z += D.z[i]; } if (n) { A.x = x / n; A.z = z / n; } }   // かたまりの中心。ここへ車体ではなくバケットを持っていく
    const L = A.path = route(best); while (L.length > 1 && Math.hypot(L[L.length - 2][0] - A.x, L[L.length - 2][1] - A.z) < reach * 1.1) L.pop(); A.fin = false; to(1);
  } else if (A.s === 1) {   // 着いたら、バケットのまわりの瓦礫をまとめてすくう（heapUp）。途中で十分あれば、そこですくう
    if (!A.fin) { if (follow() < .8) { A.fin = true; A.t = Math.max(0, A.t - 6); } }
    else { const dx = A.x - m.x, dz = A.z - m.z, l = Math.hypot(dx, dz) || 1, face = (dx * P.dx + dz * P.dz) / l; go(A.x, A.z); normal(I, face < .8 ? .17 : clamp(l / reach - .3, .25, 1)); if (face > .85 && l < reach) A.over = 1; if (face < .8) A.st = 0; }   // 先にその場でかたまりの方を向く（背を向けたまますくうと、ほとんど載らない）
    const end = Math.hypot(A.x - P.x, A.z - P.z) < .8 || A.over || A.t > 12 || A.st > .7; if (end || (A.n++ % 12 === 0 && !m.inp.lift && around(g, m) >= full)) { A.over = 0; if (around(g, m)) { A.tries = 0; to(2); A.path = null; m.scoop(); } else { A.tries = (A.tries || 0) + 1; if (A.tries > 1) { A.tries = 0; A.bad.set(A.k, g.t + 15); } to(4); } }
  } else if (A.s === 2) {   // 運ぶ。近い方の出口（回収口か、そこまで続くコンベア）へ道を探す
    if (!A.pit && A.t > .35 && env.line && env.line.goal) { const e = env.line.goal(P.x, P.z); if (e && e.d < .75 + .3 * m.K) { A.to = e; m.dump(); to(3); return; } }   // バケットの下に動いているコンベアがあれば、向きに関係なくその場であける（足元のコンベアへ向き直ろうとして回り続けない）
    if (!A.path) { I.x = I.z = 0; if (A.t < .35) return; made = -99; chart(g, m); A.to = null; A.fin = false; const lat = Math.max(.6, pit.hx - m.B.hw * .6), R = 1.75 * m.K, L = env.line && env.line.goal && !A.pit; let b = null; const k = spread(m, q => { const x = cx(q), z = cz(q), ax = Math.abs(x - pit.x), az = Math.abs(z - pit.z), d = pit.dist(x, z); if (d < R + 1.7 && x < pit.x + pit.hx && (ax < lat || az < lat)) return true; if (L) { const e = env.line.goal(x, z); if (e && e.d < reach + .9 && e.d > reach * .6) { b = e; return true; } } return false; }); A.to = b; A.path = k >= 0 ? route(k) : [[m.x, m.z]]; A.look = 0; A.fin = k < 0; }
    if (!A.fin) { if (follow() < .8 || (A.path.length < 3 && pit.dist(m.x, m.z) < 1.75 * m.K + 1.2 && !A.to)) { A.fin = true; A.t = 0; } }
    else if (A.to) { const G = A.to, d = Math.hypot(G.x - P.x, G.z - P.z), l = Math.hypot(G.x - m.x, G.z - m.z) || 1; if (l < reach * .7) { m.inp.turn = false; I.x = -P.dx * .8; I.z = -P.dz * .8; } else go(G.x, G.z, clamp(d / (1.6 * m.K), .3, 1)); if (A.st > .5 && d < 1.9) { m.dump(); to(3); return; } }
    else { go(clamp(m.x, pit.x - pit.hx + 1, pit.x + pit.hx - 1), clamp(m.z, pit.z - pit.hz + 1, pit.z + pit.hz - 1), .85); normal(I, .85); const d = pit.dist(P.x + P.dx * .6 * m.K, P.z + P.dz * .6 * m.K), face = (pit.x - m.x) * P.dx + (pit.z - m.z) * P.dz > 0; if (face && (d < -.5 * Math.min(1, m.K * 1.6) || (A.t > .5 && A.st > .15 && pit.dist(P.x, P.z) < .9))) { m.dump(); to(3); return; } }
    if (A.st > 1 || A.t > 16) { A.fails = (A.fails || 0) + 1; A.path = null; A.pit = A.fails > 1; A.back = .5; if (A.fails > 5 || (A.fails > 2 && pit.dist(P.x, P.z) < 2.4)) { m.dump(); to(3); return; } to(4); A.next = 2; }   // 動けない時は少し下がって、道を探し直す
  } else if (A.s === 3) { I.x = I.z = 0; A.fails = 0; if (A.t > 1.9) { A.to = null; A.pit = false; A.back = .5; to(4); } }
  else { const a = m.yaw + (A.next === 2 ? .5 * (A.fails & 1 ? 1 : -1) : 0); I.x = -Math.cos(a) * .8; I.z = Math.sin(a) * .8; if (A.t > (A.back || .7)) { const n = A.next || 0; A.next = 0; A.back = 0; to(n); } }
}
const normal = (I, s = 1) => { const l = Math.hypot(I.x, I.z) || 1; I.x *= s / l; I.z *= s / l; };
