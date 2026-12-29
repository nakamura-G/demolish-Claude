// 自動プレイ（確認用）。await import('./tools/auto.js') で __g.demolish / __g.haul が使える
{
  const g = window.__g, wrap = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; }, S = .6;
  const drive = (x, z) => { const e = g.ex, dx = x - e.x, dz = z - e.z, l = Math.hypot(dx, dz) || 1, c = Math.cos(g.view.yaw), s = Math.sin(g.view.yaw), f = Math.min(1, l), X = dx / l * f, Z = dz / l * f; g.input.test = [c * X - s * Z, s * X + c * Z]; return l; };
  g.stop = () => { g.input.test = null; }; g.goto = (x, z, n = 400, tol = .5) => { let i = 0; for (; i < n; i++) { if (drive(x, z) < tol) break; g.run(1); } g.stop(); return i; };
  // 壊す: ショベルは外側のセルを順に、手前へ引く道すじを置いて削る。人は近い壁を打つ
  g.demolish = (max = 9000) => {
    let f = 0, idle = 0; const C = g.C; const log = [];
    while (f < max && C.standing) {
      const e = g.ex, K = e.K, b0 = C.standing; let b = -1, bd = 1e9; const cx = e.x, cz = e.z;
      for (let i = 0; i < C.n; i++) { if (C.state[i] !== 1 || C.type[i] === 5) continue; const d = Math.hypot(C.x[i] - cx, C.z[i] - cz) + (e.kind === 'man' ? C.gy[i] * S * .5 : 0) - (e.kind === 'exc' ? Math.min(C.y[i], e.reach * .55) * .7 : 0) + (idle > 3 ? Math.random() * 8 : 0); if (d < bd) { bd = d; b = i; } } if (b < 0) break;
      const tx = C.x[b], ty = C.y[b], tz = C.z[b];
      if (e.kind === 'man') { const d = Math.hypot(tx - e.x, tz - e.z); if (d > 1.5 * K) { for (let k = 0; k < 24 && drive(tx, tz) > 1.4 * K; k++) { g.run(1); f++; } g.stop(); } e.yaw = e.track = Math.atan2(-(tz - e.z), tx - e.x); e.syncPose(); e.swing(ty > 1.6 * K ? 'up' : ty < .7 * K ? 'down' : f & 1 ? 'left' : 'right'); g.run(26); f += 26; }
      else if (e.kind === 'exc') {
        const d0 = Math.hypot(tx - e.x, tz - e.z), want = Math.min(e.reach * .72, Math.max(5 * K, e.reach * .7)); for (let k = 0; k < 50; k++) { const dx = e.x - tx, dz = e.z - tz, d = Math.hypot(dx, dz) || 1; if (Math.abs(d - want) < .8 * K) break; drive(tx + dx / d * want, tz + dz / d * want); g.run(1); f++; } g.stop(); void d0;
        const dx = e.x - tx, dz = e.z - tz, d = Math.hypot(dx, dz) || 1; for (let k = 0; k < 4; k++) e.path.push({ x: tx + dx / d * k * .5 * K, y: ty, z: tz + dz / d * k * .5 * K, kind: 'cell', t: 0, m: 'pull' }); for (let k = 0; k < 40 && e.path.length; k++) { g.Play.setAim({ raw: true, p: { x: tx, y: ty, z: tz, kind: 'cell' } }); g.run(1); f++; } g.Play.setAim(null); g.run(2); f += 2;
      }
      idle = C.standing === b0 ? idle + 1 : 0; if (idle > 60) break;
    } g.stop(); return { f, left: C.standing, n: g.D.count, log };
  };
  // 運ぶ: 瓦礫の濃い所を通って回収口へ
  g.haul = (max = 2200) => {
    const D = g.D, e = g.ex, K = e.K, pit = g.Play.pit, n0 = g.G.n; let f = 0; const heat = {}; for (let i = 0; i < D.hi; i++) if (D.alive[i] && D.y[i] < 1.6) { const k = (D.x[i] / 2.4 | 0) + ',' + (D.z[i] / 2.4 | 0); heat[k] = (heat[k] || 0) + 1; } let b = null, bv = 0; for (const k in heat) { const [a, c] = k.split(',').map(Number), v = heat[k] / (8 + Math.hypot(a * 2.4 - e.x, c * 2.4 - e.z)) * (.6 + Math.random() * .6); if (v > bv) { bv = v; b = [a * 2.4, c * 2.4]; } } if (!b) return 0;
    const go = (x, z, tol, lim) => { for (let k = 0; k < lim && f < max; k++) { if (drive(x, z) < tol) break; g.run(1); f++; } }; const load = () => D.load(e.pose, e.B, e.id).n, dx = b[0] - pit.x, dz = b[1] - pit.z, l = Math.hypot(dx, dz) || 1; if (e.kind === 'man' && !e.push) g.Play.action();
    if (e.kind === 'exc') {
      go(b[0] + (e.x - b[0]) / Math.hypot(e.x - b[0], e.z - b[1]) * 6 * K, b[1] + (e.z - b[1]) / Math.hypot(e.x - b[0], e.z - b[1]) * 6 * K, .8, 300); g.stop(); g.Play.setAim({ raw: true, p: { x: b[0], y: 0, z: b[1], kind: 'ground', m: 'side' } }); for (let k = 0; k < 60; k++) { g.run(1); f++; } g.Play.setAim(null); g.Play.action(); for (let k = 0; k < 90; k++) { g.run(1); f++; } const got = g.D.load(e.pose, e.B, 1).n; for (let k = 0; k < 500 && !g.Play.canDump(); k++) { drive(pit.x - 7 * K, pit.z); g.run(1); f++; } g.stop(); if (g.Play.canDump()) { g.Play.action(); for (let k = 0; k < 240; k++) { g.run(1); f++; } } g.last = { got, in: g.G.n - n0 }; return g.G.n - n0;
    }
    if (e.kind === 'doz' && Math.max(Math.abs(b[0]), Math.abs(b[1])) > 13.5) {   // 塀ぎわ: 塀に沿って回収口の方へ押していく
      const R = 17.6, P = [[pit.x - 1, -R], [-R, -R], [-R, R], [pit.x, R]], up = b[1] < 6 && (b[1] < -13.5 || Math.abs(b[0]) > 13.5), right = b[0] > 13.5 && b[1] > -13.5;
      const way = right ? [[R, Math.max(-R + 1, b[1] - 6)], [R, pit.z - pit.hz - 2.6]] : b[1] > 13.5 ? [[Math.max(-R + 1, b[0] - 6), R], [pit.x - 1, R], [pit.x, pit.z]] : b[1] < -13.5 ? [[Math.max(-R + 1, b[0] - 6), -R], [pit.x, -R], [pit.x, pit.z]] : [[-R, Math.max(-R + 1, b[1] - 6)], [-R, pit.z], [pit.x, pit.z]]; void P; void up;
      way.forEach((q, i) => go(q[0], q[1], i === way.length - 1 ? .1 : 1, 460)); g.last = { got: 0, in: g.G.n - n0 }; const a = e.yaw; for (let k = 0; k < 40; k++) { drive(e.x - Math.cos(a) * 3, e.z + Math.sin(a) * 3); g.run(1); f++; } g.stop(); return g.G.n - n0;
    }
    if (e.kind === 'man' && b[1] < -13.5) { go(Math.max(-17, b[0] - 5), -17.9, .6, 460); go(pit.x, -17.9, .8, 700); go(pit.x, pit.z, .1, 700); const a = e.yaw; for (let k = 0; k < 40; k++) { drive(e.x - Math.cos(a) * 3, e.z + Math.sin(a) * 3); g.run(1); f++; } g.stop(); g.last = { got: 0, in: g.G.n - n0 }; return g.last.in; }
    go(b[0] + dx / l * 4.5 * K, b[1] + dz / l * 4.5 * K, 1, 260);
    if (e.kind === 'ldr') { go(b[0] - dx / l * 3, b[1] - dz / l * 3, 1, 200); e.scoop(); g.run(40); f += 40; const got = load(); go(pit.x - pit.hx - 5 * K, pit.z, 1.2, 400); go(pit.x, pit.z, .1, 160); g.stop(); g.Play.action(); g.run(110); f += 110; g.last = { got, in: g.G.n - n0 }; const a = e.yaw; g.input.test = null; for (let k = 0; k < 50; k++) { drive(e.x - Math.cos(a) * 3, e.z + Math.sin(a) * 3); g.run(1); f++; } }
    else { go(pit.x, pit.z, .1, 460); const got = load(); g.last = { got, in: g.G.n - n0 }; const a = e.yaw; for (let k = 0; k < 40; k++) { drive(e.x - Math.cos(a) * 3, e.z + Math.sin(a) * 3); g.run(1); f++; } }
    g.stop(); return g.G.n - n0;
  };
}
