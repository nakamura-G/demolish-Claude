// 自動プレイ（確認用）。ページ上で読み込むと __g.demolish(コマ数) と __g.haul() が使える
(() => {
  const g = __g, D = g.D, C = g.C, H = g.hopper, st = g.stat2 = { loads: [], mx: 0, ms: 0, n: 0, awake: 0 };
  const run = n => { for (let i = 0; i < n; i++) { const r = g.run(1); st.ms += r[0]; st.n++; st.mx = Math.max(st.mx, r[1]); st.awake = Math.max(st.awake, D.na); } };
  // 地面の向き(x,z)へ走らせる（ローダーは、真後ろなら少しバックしてから自分で向き直る）
  const stick = (x, z, k = 1) => { const l = Math.hypot(x, z) || 1; g.input.test = x || z ? [x / l * k, z / l * k] : null; };
  // 1m格子で道を探して (x,z) へ走る。止め時は done() が決める
  const go = (x, z, done, max = 600) => {
    const N = 41, e = g.ex, o = g.exc === e ? g.ldr : g.exc, R = 2.7, id = (a, b) => a + b * N, cl = v => Math.max(3, Math.min(37, Math.round(v + 20)));
    const bad = (a, b) => { const X = a - 20, Z = b - 20; return (X > H.x - H.hx - R && X < H.x + H.hx + 3 + R && Math.abs(Z - H.z) < H.hz + R) || Math.hypot(X - o.x, Z - o.z) < 5; };
    const from = new Int32Array(N * N).fill(-1), G = id(cl(x), cl(z)), Q = [G]; from[G] = G;   // 目的地から広げる
    for (let q = 0; q < Q.length; q++) { const a = Q[q] % N, b = Q[q] / N | 0; for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) { const c = a + u, d = b + v; if (c < 3 || d < 3 || c > 37 || d > 37 || from[id(c, d)] >= 0 || (bad(c, d) && !bad(a, b))) continue; from[id(c, d)] = Q[q]; Q.push(id(c, d)); } }
    let k = 0; while (k++ < max && !done()) { let c = id(cl(e.x), cl(e.z)); for (let i = 0; i < 2; i++) if (from[c] >= 0) c = from[c]; const near = Math.hypot(x - e.x, z - e.z) < 2.6; stick(near ? x - e.x : c % N - 20 - e.x, near ? z - e.z : (c / N | 0) - 20 - e.z); run(1); }
    stick(0, 0); return k < max;
  };
  g.demolish = max => {   // いま付いている道具で壊せる物を、届く範囲から順に壊す。手が出なくなったら戻る
    g.ride(g.exc); const e = g.exc, tried = new Map(); let f = 0, idle = 0;
    while (C.standing && f < max && idle < 60) {
      const L = []; for (let i = 0; i < C.n; i++) if (C.state[i] === 1 && (e.tool === 'jaw' || C.type[i] !== 2) && C.y[i] < 8.6 && !tried.has(i)) L.push([Math.hypot(C.x[i] - e.x, C.z[i] - e.z) + Math.abs(C.y[i] - 1.5) * .8, i]);
      L.sort((p, q) => p[0] - q[0]); let b = -1; for (const [, i] of L.slice(0, 400)) { const dx = C.x[i] - e.x, dy = C.y[i] - 3.6, dz = C.z[i] - e.z, l = Math.hypot(dx, dy, dz), t = C.raycast({ x: e.x, y: 3.6, z: e.z }, { x: dx / l, y: dy / l, z: dz / l }, l + 1); if (t < 0 || t > l - .75) { b = i; break; } }   // 外から見えている物だけを狙う
      if (b < 0) break; const d = Math.hypot(C.x[b] - e.x, C.z[b] - e.z), n0 = C.standing, lim = C.y[b] > 6 ? 5.2 : 6.6;
      if (d > lim) { g.setAim(null); go(C.x[b], C.z[b], () => Math.hypot(C.x[b] - e.x, C.z[b] - e.z) < lim - .3 || C.state[b] !== 1, 60); f += 40; }
      if (d < 4.2) { g.setAim(null); for (let k = 0; k < 40 && Math.hypot(C.x[b] - e.x, C.z[b] - e.z) < 4.8; k++) { stick(e.x - C.x[b], e.z - C.z[b]); run(2); f += 2; } stick(0, 0); }
      g.setAim({ raw: true, p: { x: C.x[b], y: C.y[b], z: C.z[b], kind: 'cell' } }); for (let k = 0; k < 14 && C.state[b] === 1; k++) { run(10); f += 10; }
      if (C.state[b] === 1) tried.set(b, 1); if (C.standing === n0) idle++; else idle = 0;
    }
    stick(0, 0); g.setAim(null); run(200); return f;
  };
  g.haul = () => {   // ローダーで濃い所へ突っ込み、すくって回収箱へ
    if (!g.parked) { g.parked = 1; g.exc.x = -16; g.exc.z = 16; g.exc.rest = 0; g.run(5); } g.ride(g.ldr); const e = g.ldr, N = 22, h = new Float32Array(N * N), t0 = st.n; for (let i = 0; i < D.hi; i++) if (D.alive[i] && !D.held[i]) h[((D.x[i] + 22) / 2 | 0) + ((D.z[i] + 22) / 2 | 0) * N]++;
    let b = 0, bs = -1e9; for (let i = 0; i < N * N; i++) if (h[i]) { const x = i % N * 2 - 21, z = (i / N | 0) * 2 - 21, s = Math.min(h[i], 40) - Math.hypot(x - e.x, z - e.z) * .5 - (g.bad && g.bad[i] || 0) * 15; if (s > bs) { bs = s; b = i; } }
    const T = [b % N * 2 - 21, (b / N | 0) * 2 - 21], cl = v => Math.max(-16, Math.min(16, v)), at = (x, z, r) => () => Math.hypot(x - e.x, z - e.z) < r;
    // 濃い所の6.5m手前に立って、正面から突っ込む
    let S = [0, 4], sd = 1e9; for (let a = 0; a < 16; a++) { const x = T[0] + Math.cos(a / 8 * Math.PI) * 6.5, z = T[1] + Math.sin(a / 8 * Math.PI) * 6.5; if (Math.abs(x) > 17 || Math.abs(z) > 17 || (H.dist(x, z) < 3.4 && x < H.x + 6) || Math.hypot(x - g.exc.x, z - g.exc.z) < 5) continue; const d = Math.hypot(x - e.x, z - e.z); if (d < sd) { sd = d; S = [x, z]; } }
    go(...S, at(...S, 1.2)); const ux = T[0] - e.x, uz = T[1] - e.z, l = Math.hypot(ux, uz); let k = 0; while (k++ < 60 && Math.abs(Math.atan2(Math.sin(Math.atan2(-uz, ux) - e.yaw), Math.cos(Math.atan2(-uz, ux) - e.yaw))) > .2) { stick(ux, uz, .3); run(1); }
    k = 0; let still = 0; while (k++ < 130 && g.G.load.n < 230 && still < 12) { stick(ux, uz); run(1); still = e.vel < .4 ? still + 1 : 0; if (k > 25 && Math.hypot(T[0] - e.x, T[1] - e.z) < 2) break; }
    stick(0, 0); const took = g.G.load.n; g.action(); run(45); const L = D.load(e.pose, e.B, 2).n; stick(-ux, -uz, 1, true); run(35);
    const w = H.x - H.hx - 6; go(w, H.z, at(w, H.z, 1)); k = 0; while (k++ < 200 && !g.canDump()) { stick(1, 0); run(1); }
    const ok = g.canDump(); stick(0, 0); const n0 = g.G.n; g.action(); run(95); stick(-1, 0, 1, true); run(35); stick(0, 0); st.T = [...T, h[b]];
    if (L < 6) { g.bad = g.bad || {}; g.bad[b] = (g.bad[b] || 0) + 1; } st.loads.push([took, L, ok ? g.G.n - n0 : -1, st.n - t0]); return st.loads.at(-1);
  };
})();
