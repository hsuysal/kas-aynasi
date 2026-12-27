// Egzersizlerin duruş çözümü (sabit el/ayak/omuz, iki kemikli ters kinematik) ve basit 3B ekipman çizimi.
import * as THREE from './lib/three.module.min.js';
import { bodyPoints } from './rig.js?v=b077a611';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), F = -850, ONE = Array(33).fill(1), D = Math.PI / 180;
const BN = { shoulder: 3, elbow: 4, wrist: 6, mid: 7, idx: 7, pin: 7, hip: 0, knee: 8, ankle: 9, heel: 10, toe: 10 };
const LM = { R: { hip: 24, knee: 26, ankle: 28, heel: 30, toe: 32, elbow: 14, wrist: 16, shoulder: 12 }, L: { hip: 23, knee: 25, ankle: 27, heel: 29, toe: 31, elbow: 13, wrist: 15, shoulder: 11 } };
export const joint = (rig, s, n) => rig.J[s][n].clone().applyMatrix4(rig.mats[BN[n] ? BN[n] + (s === 'L' ? 8 : 0) : 0]);
const avg = (f, n, s) => s ? f(s, n) : f('R', n).add(f('L', n)).multiplyScalar(.5);
const FIX = { hand: ['wrist'], toe: ['toe', 0, 22], toeR: ['toe', 'R', 22], heel: ['heel', 0, 30], knee: ['knee', 0, 58], kneeR: ['knee', 'R', 58], footR: ['ankle', 'R'], sh: ['shoulder', 0, 105], pelvis: ['hip', 0, 105], elR: ['elbow', 'R', 38] };
const BASE = { el: 12, elb: 6, pron: 5, hipA: 4 };

export class Pose { // bir egzersizin hazırlanmış hâli
  constructor(rig, x) {
    this.rig = rig; this.x = x; this.fix = FIX[x.fix]; this.K = null;
    if (x.yer) { const [v, n, h, s] = x.yer, [an, as, ah] = this.fix, N = 8, K = []; let g;
      for (let i = 0; i <= N; i++) { const p = this.par(i / N); g = (g ?? 0) + (p[v] ?? 90); // bir önceki düzeltme başlangıç tahmini olur
        const err = a => { const P = bodyPoints(rig, { ...p, [v]: a }), at = (s, n) => P[LM[s][n]].clone(); return avg(at, n, s).y - avg(at, an, as).y - (h - (x.yuk ?? ah)); };
        let a = g, b = g + 2, fa = err(a), fb = err(b); for (let j = 0; j < 14 && Math.abs(fb) > .3 && fb !== fa; j++) { const c = b - Math.max(-12, Math.min(12, fb * (b - a) / (fb - fa))); a = b; fa = fb; b = c; fb = err(b); }
        K.push(b); g = b - (p[v] ?? 90); }
      this.K = K; }
    // sabit noktanın yeri
    this.W = null; const A = x.fix && this.fix; if (A) { const [n, s, h] = A; let lo = 1e9, w; for (let i = 0; i <= 6; i++) { this.raw(i / 6); const a = avg((q, m) => joint(rig, q, m), n, s); for (const q of ['R', 'L']) for (const m of ['heel', 'toe']) lo = Math.min(lo, joint(rig, q, m).y - 20 - a.y); w = a; } const H = x.yuk ?? h; w.x = w.z = 0; w.y = F + (H ?? -lo + (x.kalk || 0)); this.W = w; }
    if (x.ik) { const k = x.ik === 'foot' ? 1 : 0; this.T = null; this.at(k); const T = {}; for (const s of ['R', 'L']) { T[s] = joint(rig, s, x.ik === 'foot' ? 'ankle' : 'wrist'); if (x.ik === 'foot') T[s].y = F + 62; } this.T = T; }
    // kadraj
    const b = this.box = new THREE.Box3(); for (const k of [0, .5, 1]) { this.at(k); for (const s of ['R', 'L']) for (const n of ['shoulder', 'elbow', 'wrist', 'mid', 'hip', 'knee', 'ankle', 'toe', 'heel']) b.expandByPoint(joint(rig, s, n)); for (const y of [120, 270]) b.expandByPoint(rig.J.R.neck.clone().add(V(0, y, 20)).applyMatrix4(rig.mats[2])); }
  }
  par(k) { const p = { ...BASE, ...this.x.pose(k) }; if (this.K) { const f = k * 8, i = Math.min(7, Math.floor(f)); p[this.x.yer[0]] = this.K[i] + (this.K[i + 1] - this.K[i]) * (f - i); } if (this.x.donus) p.th = [Math.cos(Math.PI * k), 0, -Math.sin(Math.PI * k)]; return p; }
  solve(P) { const r = this.rig; r.wl = 1.5; let o; for (let i = 0; i < (this.sicak ? 1 : 8); i++) o = r.solve(P, ONE, false); r.wl = 1.1; return o; }
  raw(k) { const p = this.p = this.par(k); this.P = bodyPoints(this.rig, p); return this.solve(this.P); }
  root() { const M = this.rig.mats, p = this.p, X = this.rig; if (this.W) { const [n, s] = this.fix, d = this.W.clone().sub(avg((q, m) => joint(X, q, m), n, s)); this.move(M, d); } }
  move(M, d) { const T = new THREE.Matrix4().makeTranslation(d.x, d.y, d.z); for (const m of M) m.premultiply(T); }
  at(k) {
    const r = this.rig, x = this.x; let o = this.raw(k); this.root();
    if (this.T) { const ft = x.ik === 'foot'; for (const s of x.ikS || ['R', 'L']) { const [a, b, c] = ft ? ['hip', 'knee', 'ankle'] : ['shoulder', 'elbow', 'wrist'], [l1, l2] = ft ? [424, 343] : [278, 252], A = joint(r, s, a), v = this.T[s].clone().sub(A), n = Math.min(v.length(), l1 + l2 - 2); v.normalize();
        const pole = joint(r, s, b).sub(A); pole.addScaledVector(v, -pole.dot(v)).normalize(); const ca = Math.max(-1, Math.min(1, (l1 * l1 + n * n - l2 * l2) / (2 * l1 * n))), L = LM[s], P = this.P, old = P[L[c]].clone();
        P[L[b]].copy(P[L[a]]).addScaledVector(v, l1 * ca).addScaledVector(pole, l1 * Math.sqrt(1 - ca * ca)); P[L[c]].copy(P[L[a]]).addScaledVector(v, n); const d = P[L[c]].clone().sub(old), e = ft ? [L.heel, L.toe] : s === 'R' ? [20, 18] : [19, 17]; for (const i of e) P[i].add(d); }
      o = this.solve(this.P); this.root(); }
    const M = r.mats; if (this.p.silk) { const u = V(0, this.p.silk).transformDirection(M[1]).multiplyScalar(this.p.silk); for (const i of [3, 4, 5, 6, 7, 11, 12, 13, 14, 15]) this.move([M[i]], u); }
    if (this.p.ayak) { const c = joint(r, 'R', 'ankle'), ax = joint(r, 'R', 'toe').sub(joint(r, 'R', 'heel')).normalize(); M[10].premultiply(new THREE.Matrix4().makeTranslation(-c.x, -c.y, -c.z)).premultiply(new THREE.Matrix4().makeRotationAxis(ax, this.p.ayak * D)).premultiply(new THREE.Matrix4().makeTranslation(c.x, c.y, c.z)); }
    this.sicak = true; return o;
  }
}

/* ---------- ekipman ---------- */
const mat = (c, r = .5, m = 0, o = 1) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m, transparent: o < 1, opacity: o });
const ST = mat('#c9d3d6', .35, .55), PLT = mat('#27363a', .6), PAD = mat('#3d6f7d', .85), WOOD = mat('#8b9c98', .9), BALL = mat('#4f9aa8', .6, 0, .45), ROPE = mat('#e8e2cf', .8), WALL = mat('#8fb5ae', 1, 0, .22);
const CY = new THREE.CylinderGeometry(1, 1, 1, 22), BX = new THREE.BoxGeometry(1, 1, 1), SP = new THREE.SphereGeometry(1, 28, 18), Y = V(0, 1), XX = V(1), ZZ = V(0, 0, 1);
export class Kit {
  constructor(rig) { this.rig = rig; this.group = new THREE.Group(); this.n = 0; }
  put(geo, m) { let o = this.group.children[this.n]; if (!o) { o = new THREE.Mesh(geo, m); this.group.add(o); } o.geometry = geo; o.material = m; o.visible = true; o.quaternion.identity(); this.n++; return o; }
  rod(a, b, r, m = ST) { const o = this.put(CY, m), d = b.clone().sub(a), l = d.length(); o.position.copy(a).add(b).multiplyScalar(.5); o.scale.set(r, l, r); o.quaternion.setFromUnitVectors(Y, d.multiplyScalar(1 / l)); return o; }
  box(c, x, y, z, m = PAD, q) { const o = this.put(BX, m); o.position.copy(c); o.scale.set(x, y, z); if (q) o.quaternion.copy(q); return o; }
  ball(c, r, m = BALL) { const o = this.put(SP, m); o.position.copy(c); o.scale.setScalar(r); return o; }
  legs(c, w = 0) { const y = c.y - F; if (y > 40) this.rod(V(c.x, F, c.z), V(c.x, c.y, c.z), 22, PLT); }
  bar(c, w, plate) { this.rod(V(c.x - w, c.y, c.z), V(c.x + w, c.y, c.z), 14); if (plate) for (const s of [-1, 1]) this.rod(V(c.x + s * (w - 110), c.y, c.z), V(c.x + s * (w - 60), c.y, c.z), plate, PLT); }
  bell(c, ax, big = 1) { const h = 70 * big; this.rod(c.clone().addScaledVector(ax, -h), c.clone().addScaledVector(ax, h), 14 * big); for (const s of [-1, 1]) this.rod(c.clone().addScaledVector(ax, s * h), c.clone().addScaledVector(ax, s * (h + 62 * big)), 52 * big, PLT); }
  draw(x, ps) {
    this.n = 0; const r = this.rig, M = r.mats, J = (s, n) => joint(r, s, n), md = n => avg(J, n), S2 = ['R', 'L'], q0 = m => new THREE.Quaternion().setFromRotationMatrix(m), at = (i, a, b, c) => V(a, b, c).applyMatrix4(M[i]), dirB = (i, v) => v.clone().transformDirection(M[i]);
    const grip = s => J(s, 'mid').addScaledVector(dirB(s === 'R' ? 7 : 15, ZZ), 26), thumb = s => J(s, 'idx').sub(J(s, 'pin')).normalize(), gm = () => grip('R').add(grip('L')).multiplyScalar(.5), G = gm(), xy = t => t.split(',').map(Number), rope = (a, b) => this.rod(a, b, 6, ROPE);
    const front = (s, n) => { const a = J(s, 'hip'), b = J(s, 'knee'), c = J(s, 'ankle'), u = (n === 'th' ? b.clone().sub(a) : c.clone().sub(b)).normalize(), f = dirB((n === 'th' ? 8 : 9) + (s === 'L' ? 8 : 0), ZZ); return [n === 'th' ? a : b, n === 'th' ? b : c, u, f.addScaledVector(u, -f.dot(u)).normalize()]; };
    const roller = (n, k, off) => { const [a, b, , f] = front('R', n), [a2, b2] = front('L', n), p = a.lerp(b, k).add(a2.lerp(b2, k)).multiplyScalar(.5).addScaledVector(f, off); this.rod(V(p.x - 260, p.y, p.z), V(p.x + 260, p.y, p.z), 42, PAD); return p; };
    const wide = Math.abs(grip('R').x - grip('L').x);
    for (const t of x.e) { const [n, a] = t.split(':'), c = a && xy(a);
      switch (n) {
        case 'bar': this.bar(V(0, G.y, G.z), Math.max(620, wide / 2 + 260), (x.g0 || x.g) === 'Önkol ve kavrama' ? 85 : /curl|skull|front|upright|pullover/.test(x.id) ? 115 : 190); break;
        case 'rod': this.bar(V(0, G.y, G.z), wide / 2 + (x.fix === 'hand' || x.fix === 'heel' ? 260 : 110)); if (x.fix === 'hand' || x.fix === 'heel') for (const s of [-1, 1]) this.rod(V(s * (wide / 2 + 250), F, G.z), V(s * (wide / 2 + 250), G.y, G.z), 20, PLT); break;
        case 'bb': this.bar(at(1, 0, 1372, -42), 830, 190); break;
        case 'fb': this.bar(at(1, 0, 1345, 190), 830, 190); break;
        case 'hb': this.bar(at(0, 0, 850, 215), 830, 190); break;
        case 'ray': { const p = at(1, 0, 1372, -42); for (const s of [-1, 1]) this.rod(V(s * 760, F, p.z), V(s * 760, 950, p.z), 16, PLT); break; }
        case 'hex': { const g = [grip('R'), grip('L')]; for (const p of g) this.rod(p.clone().setZ(p.z - 420), p.clone().setZ(p.z + 420), 14); for (const z of [-420, 420]) this.rod(g[0].clone().setZ(g[0].z + z), g[1].clone().setZ(g[1].z + z), 14); for (const [p, s] of [[g[0], -1], [g[1], 1]]) { this.rod(p, V(p.x + s * 330, p.y, p.z), 14); this.rod(V(p.x + s * 200, p.y, p.z), V(p.x + s * 250, p.y, p.z), 180, PLT); } break; }
        case 'db': for (const s of S2) this.bell(grip(s), thumb(s)); break;
        case 'db1': this.bell(grip('R'), thumb('R')); break;
        case 'gob': this.bell(G, x.id === 'x_twist' ? XX : dirB(1, Y), 1.15); break;
        case 'kb': { const f = J('R', 'mid').sub(J('R', 'wrist')).normalize(); this.rod(V(G.x - 60, G.y, G.z), V(G.x + 60, G.y, G.z), 13); this.ball(G.clone().addScaledVector(f, 105), 88, PLT); break; }
        case 'cekic': case 'cekicters': { const g = grip('R'), k = n === 'cekic' ? 1 : -1; for (const s of S2) { const g = grip(s), u = thumb(s).multiplyScalar(k); this.rod(g.clone().addScaledVector(u, -60), g.clone().addScaledVector(u, 190), 13); this.rod(g.clone().addScaledVector(u, 175), g.clone().addScaledVector(u, 245), 48, PLT); } break; }
        case 'pbar': for (const s of S2) { const g = ps.W.clone(), p = grip(s); this.rod(V(p.x, p.y, p.z - 380), V(p.x, p.y, p.z + 380), 20); this.rod(V(p.x, F, p.z - 340), V(p.x, p.y, p.z - 340), 20, PLT); } break;
        case 'strap': for (const s of S2) { const p = grip(s); this.rod(p.clone().add(V(0, 0, -62)), p.clone().add(V(0, 0, 62)), 15); rope(p, V(Math.sign(p.x) * 260, x.fix === 'hand' ? 1500 : 1100, x.fix === 'hand' ? p.z : p.z + 300)); } break;
        case 'cab': rope(G, V(...c)); this.ball(V(...c), 34, PLT); break;
        case 'hcab': rope(grip('R'), V(...c)); this.ball(V(...c), 34, PLT); this.rod(grip('R').addScaledVector(thumb('R'), -60), grip('R').addScaledVector(thumb('R'), 60), 14); break;
        case 'cab2': for (const s of S2) { const q = V(s === 'R' ? c[0] : -c[0], c[1], c[2]); rope(grip(s), q); this.ball(q, 34, PLT); this.rod(grip(s).addScaledVector(thumb(s), -60), grip(s).addScaledVector(thumb(s), 60), 14); } break;
        case 'cabd': rope(V(0, G.y, G.z), V(0, G.y - 420, G.z)); this.rod(V(0, G.y - 470, G.z), V(0, G.y - 420, G.z), 80, PLT); break;
        case 'fcab': { const p = J('R', 'ankle'), q = V(...c); rope(p, q); this.ball(q, 34, PLT); const [, , u] = front('R', 'sh'); this.rod(p.clone().addScaledVector(u, -30), p.clone().addScaledVector(u, 5), 52, PAD); break; }
        case 'tcab': { const p = J('R', 'toe').lerp(J('R', 'heel'), .25), q = J('R', 'ankle').add(V(...c)); rope(p, q); this.ball(q, 30, PLT); break; }
        case 'seat': { const h = md('hip'), y = h.y - 105; this.box(V(0, y - 35, h.z + 40), 420, 70, 420); this.legs(V(0, y - 70, h.z)); break; }
        case 'back': case 'mback': { const lie = x.base?.lean <= -60 || x.id === 'x_decline', a = lie ? 740 : 880, b = lie ? 1600 : 1400, p = at(1, 0, (a + b) / 2, -70); this.box(p, 330, b - a, 60, PAD, q0(M[1])); if (lie) for (const y of [900, 1450]) this.legs(at(1, 0, y, -100)); break; }
        case 'front': { const up = x.id === 'x_revpec', a = up ? 1050 : 880, b = up ? 1330 : 1420, p = at(1, 0, (a + b) / 2, 245); this.box(p, 300, b - a, 60, PAD, q0(M[1])); if (!up) this.legs(p); break; }
        case 'armpad': { const a = J('R', 'shoulder').lerp(J('R', 'elbow'), .72), b = J('L', 'shoulder').lerp(J('L', 'elbow'), .72), u = J('R', 'elbow').sub(J('R', 'shoulder')); u.x = 0; u.normalize(); const nrm = V(0, u.z, -u.y); const p = a.add(b).multiplyScalar(.5).addScaledVector(nrm, nrm.y > 0 ? -75 : 75); this.box(p, 560, 280, 50, PAD, new THREE.Quaternion().setFromUnitVectors(Y, u)); this.legs(p); break; }
        case 'mat': case 'mat1': case 'fmat': { const c = ps.box.getCenter(V()), z = ps.box.getSize(V()); this.box(V(c.x, F - 8, c.z), Math.max(700, x.base.roll ? z.x + 160 : 0), 16, x.base.roll ? 700 : z.z + 160); break; }
        case 'legpad': case 'legpad2': case 'thigh': { const [p, k, u, f] = front('R', 'th'), [p2, k2] = front('L', 'th'), m = n === 'thigh' ? .12 : .5, l = n === 'thigh' ? 220 : 400, c = p.lerp(k, m).add(p2.lerp(k2, m)).multiplyScalar(.5).addScaledVector(f, n === 'thigh' ? 125 : 110); this.box(c, 380, l, 50, PAD, q0(M[8]).slerp(q0(M[16]), .5)); this.legs(c); break; }
        case 'shinf': roller('sh', .88, 80); break; case 'shinb': roller('sh', .9, -80); break; case 'anklepad': this.legs(roller('sh', .92, -75)); break;
        case 'kneepad': { const p = md('knee'); this.box(V(0, p.y - 95, p.z), 460, 60, 260); this.legs(V(0, p.y - 120, p.z)); break; }
        case 'kneetop': { const p = md('knee'); this.box(V(0, p.y + 95, p.z - 40), 420, 60, 150); break; }
        case 'kneeout': case 'kneein': for (const s of S2) { const p = J(s, 'knee'), g = Math.sign(p.x) * (n === 'kneeout' ? 78 : -78); this.box(V(p.x + g, p.y, p.z - 30), 36, 130, 190); } break;
        case 'shpad': { const s = md('shoulder'), y = s.y - 105; this.box(V(0, y - 35, s.z + 60), 1100, 70, 300); this.legs(V(-400, y - 60, s.z + 60)); this.legs(V(400, y - 60, s.z + 60)); break; }
        case 'rear': { const p = J('L', 'toe'); this.box(V(p.x + 80, p.y - 60, p.z), 620, 70, 280); this.legs(V(p.x + 80, p.y - 80, p.z)); break; }
        case 'topfoot': { const p = J('L', 'ankle'); this.box(V(p.x, p.y - 85, p.z), 300, 70, 420); this.legs(V(p.x, p.y - 100, p.z)); break; }
        case 'lhand': { const p = J('L', 'wrist'); this.box(V(p.x, p.y - 60, p.z + 60), 280, 70, 420); this.legs(V(p.x, p.y - 80, p.z + 60)); break; }
        case 'handpad': { const p = md('wrist'); this.box(V(0, p.y - 60, p.z + 70), 760, 70, 260); this.legs(V(0, p.y - 80, p.z + 70)); break; }
        case 'hbench': { const p = md('wrist'); this.box(V(0, p.y - 62, p.z - 80), 980, 70, 330); this.legs(V(-380, p.y - 80, p.z - 80)); this.legs(V(380, p.y - 80, p.z - 80)); break; }
        case 'plat': { const a = J('R', 'heel').add(J('L', 'heel')).multiplyScalar(.5), b = md('toe'), u = b.clone().sub(a).normalize(), nr = V(0, u.z, -u.y); if (nr.dot(a.clone().sub(md('ankle'))) < 0) nr.negate(); const c = a.lerp(b, .5).addScaledVector(nr, 45); this.box(c, 560, 460, 30, PLT, new THREE.Quaternion().setFromUnitVectors(Y, u)); break; }
        case 'ball': { const p = md('ankle'), up = x.id === 'x_pike' ? 40 : 58; this.ball(V(0, p.y - up - x.top, p.z), x.top); break; }
        case 'kball': { const p = md('knee'); this.ball(p.add(V(0, 0, 0)), Math.max(40, Math.abs(J('R', 'knee').x) - 42)); break; }
        case 'band': { const a = J('R', 'hip').lerp(J('R', 'knee'), .86), b = J('L', 'hip').lerp(J('L', 'knee'), .86); for (const z of [75, -75]) this.rod(a.clone().add(V(-50, 0, z)), b.clone().add(V(50, 0, z)), 13, ROPE); for (const p of [a.clone().add(V(-55)), b.clone().add(V(55))]) this.rod(p.clone().add(V(0, 0, -75)), p.clone().add(V(0, 0, 75)), 13, ROPE); break; }
        case 'wheel': this.rod(V(-30, G.y, G.z), V(30, G.y, G.z), 92, PLT); this.bar(V(0, G.y, G.z), wide / 2 + 60); break;
        case 'step': { const h = J('R', 'heel'), o = J('R', 'toe'), y = Math.min(h.y, o.y) - 20; this.box(V((h.x + o.x) / 2 - 40, (y + F) / 2, (h.z + o.z) / 2 + 30), 380, Math.max(10, y - F), 400, WOOD); break; }
        case 'tstep': { const o = x.tek ? J('R', 'toe') : md('toe'), y = o.y - 18; this.box(V(o.x, (y + F) / 2, o.z + 50), x.tek ? 320 : 620, Math.max(10, y - F), 200, WOOD); break; }
        case 'wall': { const z = Math.min(at(1, 0, 1250, -40).z, at(0, 0, 880, -40).z); this.box(V(0, F + 1000, z - 14), 1500, 2000, 20, WALL); break; }
        case 'roll': { const p = at(1, 0, 1290, -75); this.rod(V(-230, p.y, p.z), V(230, p.y, p.z), 45, PAD); break; }
      } }
    for (let i = this.n; i < this.group.children.length; i++) this.group.children[i].visible = false;
    this.group.visible = true;
  }
}
