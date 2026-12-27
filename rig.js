// Hareket motoru: MediaPipe noktaları -> kemik dönüşümleri + eklem açıları.
// Koordinatlar: x sağa, y yukarı, z izleyiciye doğru. Birim: mm (dinlenme modeli).
import * as THREE from './lib/three.module.min.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion();
const sub = (a, b) => a.clone().sub(b), mid = (a, b) => a.clone().add(b).multiplyScalar(.5), cross = (a, b) => a.clone().cross(b);
const D = 180 / Math.PI, clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const orth = (v, n) => v.clone().addScaledVector(n, -v.dot(n)).normalize();
const ang = (a, b) => a.angleTo(b) * D;
const signed = (a, b, axis) => { const p = orth(a, axis), q = orth(b, axis); return Math.atan2(cross(p, q).dot(axis), p.dot(q)); };
const fromTo = (a, b) => Q().setFromUnitVectors(a.clone().normalize(), b.clone().normalize());
const axisQ = (a, r) => Q().setFromAxisAngle(a, r);
const basisQ = (x, y, z) => Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
const limit = (q, max) => { const a = 2 * Math.acos(clamp(Math.abs(q.w), 0, 1)); return a > max ? Q().slerp(q, max / a) : q; };

// p konumuna taşı * R * ölçek(s, eksen a boyunca ek k) * -rest
function bone(out, p, R, rest, s = 1, a = null, k = 1) {
  const S = new THREE.Matrix4();
  if (a) { const e = k - 1, m = (i, j) => s * ((i === j ? 1 : 0) + e * a.getComponent(i) * a.getComponent(j));
    S.set(m(0,0),m(0,1),m(0,2),0, m(1,0),m(1,1),m(1,2),0, m(2,0),m(2,1),m(2,2),0, 0,0,0,1); } else S.makeScale(s, s, s);
  out.makeRotationFromQuaternion(R).multiply(S).setPosition(0, 0, 0);
  const o = rest.clone().applyMatrix4(out); out.setPosition(p.x - o.x, p.y - o.y, p.z - o.z); return out;
}

/* ------------------------------- EL ------------------------------- */
export class HandRig {
  constructor(joints) {
    const J = this.J = []; for (const k in joints) J[k] = V(...joints[k]);
    this.mats = Array.from({ length: 17 }, () => new THREE.Matrix4());
    const b = this.basis(J); this.B0 = b.q; this.X0 = b.X; this.inv0 = b.q.clone().invert();
    this.len0 = b.len; this.wid0 = b.wid;
  }
  basis(P) {
    const y = sub(P[9], P[0]), len = y.length(), Y = y.normalize(), t = sub(P[5], P[17]), wid = t.length(), X = orth(t, Y), Z = cross(X, Y);
    return { X, Y, Z, len, wid, q: basisQ(X, Y, Z) };
  }
  // P: 21 nokta (sağ ele çevrilmiş). ar=true ise kemikler noktaların tam üstüne oturtulur.
  solve(P, ar) {
    const J = this.J, M = this.mats, b = this.basis(P), R = b.q.clone().multiply(this.inv0), s = ar ? b.len / this.len0 : 1;
    const kx = ar ? clamp(b.wid / (this.wid0 * s), .6, 1.5) : 1, p0 = ar ? P[0] : V();
    bone(M[1], p0, R, J[0], s, this.X0, kx); M[0].copy(M[1]);
    const at = (i, m) => ar ? P[i] : J[i].clone().applyMatrix4(m), k = (i, j) => ar ? clamp(P[i].distanceTo(P[j]) / (J[i].distanceTo(J[j]) * s), .3, 1.8) : 1;
    const ax = (i, j) => sub(J[j], J[i]).normalize();
    // başparmak: her parça gözlenen yöne en kısa yoldan döner
    let Rp = R, Mp = M[1];
    for (let n = 0; n < 3; n++) { const i = 1 + n, a = ax(i, i + 1), q = fromTo(a.clone().applyQuaternion(Rp), sub(P[i + 1], P[i])).multiply(Rp); bone(M[2 + n], at(i, Mp), q, J[i], s, a, k(i, i + 1)); Rp = q; Mp = M[2 + n]; }
    const A = this.angles(P, b);
    for (let f = 0; f < 4; f++) {
      const i = 5 + 4 * f, B = 5 + 3 * f, a = ax(i, i + 1); let q = fromTo(a.clone().applyQuaternion(R), sub(P[i + 1], P[i])).multiply(R);
      bone(M[B], at(i, M[1]), q, J[i], s, a, k(i, i + 1));
      for (let n = 1; n < 3; n++) { // PIP ve DIP menteşe eklem: yalnızca bükülür
        const a0 = ax(i + n - 1, i + n), a1 = ax(i + n, i + n + 1), h = orth(this.X0, a0), rest = signed(a0, a1, h) * D;
        const fl = A[(n === 1 ? 'p' : 'd') + (f + 2)];
        if (ar) q = fromTo(a1.clone().applyQuaternion(q), sub(P[i + n + 1], P[i + n])).multiply(q); else q = q.clone().multiply(axisQ(h, (fl - rest) / D));
        bone(M[B + n], at(i + n, M[B + n - 1]), q, J[i + n], s, a1, k(i + n, i + n + 1));
      }
    }
    return A;
  }
  angles(P, b = this.basis(P)) {
    const A = {}, dir = (i, j) => sub(P[j], P[i]).normalize(), avg = k => (A[k + 2] + A[k + 3] + A[k + 4] + A[k + 5]) / 4;
    const lat = [];
    for (let f = 0; f < 4; f++) {
      const i = 5 + 4 * f, n = f + 2, v = dir(i, i + 1), w = dir(i + 1, i + 2), t = dir(i + 2, i + 3);
      A['m' + n] = Math.atan2(v.dot(b.Z), v.dot(b.Y)) * D; if (A['m' + n] < -90) A['m' + n] += 360;
      const h = orth(b.X, v), h2 = orth(b.X, w); A['p' + n] = clamp(signed(v, w, h) * D, -12, 120); A['d' + n] = clamp(signed(w, t, h2) * D, -12, 85);
      lat[f] = Math.atan2(v.dot(b.X), Math.hypot(v.dot(b.Y), v.dot(b.Z))) * D;
    }
    A.mcp = avg('m'); A.pip = avg('p'); A.dip = avg('d'); A.mcp345 = A.mcp;
    A.spread = lat[0] - lat[3]; A.ab5 = lat[2] - lat[3];
    const mc = dir(1, 2), pp = dir(2, 3), dp = dir(3, 4);
    A.tpal = Math.asin(clamp(mc.dot(b.Z), -1, 1)) * D; A.trad = Math.atan2(mc.dot(b.X), mc.dot(b.Y)) * D;
    A.tm = ang(mc, pp); A.ti = ang(pp, dp); A.opp = clamp(100 * (1.5 - P[4].distanceTo(P[17]) / b.len), 0, 100);
    return A;
  }
}

/* ------------------------------ VÜCUT ------------------------------ */
// kemik sırası: 0 pelvis 1 göğüs 2 baş | sağ: 3 skapula 4 humerus 5 ulna 6 radius 7 el 8 femur 9 tibia 10 ayak | sol: +8
const LM = { R: [12, 14, 16, 20, 18, 24, 26, 28, 30, 32], L: [11, 13, 15, 19, 17, 23, 25, 27, 29, 31] };
export class BodyRig {
  constructor(joints, midx) {
    this.J = { R: {}, L: {} }; this.mats = Array.from({ length: 21 }, () => new THREE.Matrix4());
    for (const k in joints) { const v = joints[k]; this.J.R[k] = V(...v); this.J.L[k] = V(2 * midx - v[0], v[1], v[2]); }
    const { R, L } = this.J; this.hip0 = mid(R.hip, L.hip); this.sh0 = mid(R.shoulder, L.shoulder); this.B0 = this.tb(R.hip, L.hip, this.hip0, this.sh0); this.T0 = this.tb(R.shoulder, L.shoulder, this.hip0, this.sh0);
    this.st = { R: { tw: 0, pr: 60, lt: 0 }, L: { tw: 0, pr: 60, lt: 0 } }; this.floor = null;
  }
  tb(r, l, lo, hi) { const X = sub(l, r).normalize(), Y = orth(sub(hi, lo), X); return { X, Y, Z: cross(X, Y), q: basisQ(X, Y, cross(X, Y)) }; }
  // P: 33 nokta, vis: görünürlük (0-1)
  solve(P, vis, ar) {
    const M = this.mats, JR = this.J.R, JL = this.J.L, out = { R: {}, L: {}, ok: {} };
    const hm = mid(P[24], P[23]), sm = mid(P[12], P[11]), pb = this.tb(P[24], P[23], hm, sm), tb = this.tb(P[12], P[11], hm, sm);
    const Rp = pb.q.clone().multiply(this.B0.q.clone().invert()), Rt = tb.q.clone().multiply(this.T0.q.clone().invert());
    const s = ar ? sm.distanceTo(hm) / this.sh0.distanceTo(this.hip0) : 1, X = V(1);
    const kw = (a, b, j) => ar ? clamp(P[a].distanceTo(P[b]) / (JR[j].distanceTo(JL[j]) * s), .35, 1.35) : 1;
    bone(M[0], ar ? hm : V(), Rp, this.hip0, s, X, kw(24, 23, 'hip')); bone(M[1], ar ? sm : JR.L3.clone().applyMatrix4(M[0]), Rt, ar ? this.sh0 : JR.L3, s, X, kw(12, 11, 'shoulder'));
    // baş
    const em = mid(P[8], P[7]), hx = sub(P[7], P[8]).normalize(), hz = orth(sub(P[0], em), hx), pitch = axisQ(X, -.22);
    let Rh = basisQ(hx, cross(hz, hx), hz).multiply(pitch); const rel = limit(Rt.clone().invert().multiply(Rh), 1.1); Rh = Rt.clone().multiply(rel);
    bone(M[2], JR.neck.clone().applyMatrix4(M[1]), Rh, JR.neck, s);
    const tw = Math.atan2(cross(orth(pb.X, tb.Y), tb.X).dot(tb.Y), orth(pb.X, tb.Y).dot(tb.X)) * D;
    const mv = (a, b) => sub(P[b], P[a]).normalize(), side = Math.asin(clamp(mv(12, 11).dot(pb.Y), -1, 1)) * D; // + : sol omuz yukarıda -> sağa eğilme
    const hr = Math.atan2(V(0, 0, 1).applyQuaternion(rel).x, V(0, 0, 1).applyQuaternion(rel).z) * D, hs = Math.asin(clamp(X.clone().applyQuaternion(rel).y, -1, 1)) * D;
    out.ok.trunk = Math.min(vis[11], vis[12], vis[23], vis[24]); out.ok.sh = Math.min(vis[11], vis[12]);
    for (const S of ['R', 'L']) {
      const J = this.J[S], o = S === 'R' ? 3 : 11, sg = S === 'R' ? -1 : 1, st = this.st[S], A = out[S], [sh, el, wr, ix, pk, hp, kn, an, he, to] = LM[S];
      A.tw = sg * tw; A.sd = -sg * side; A.hrot = sg * hr; A.hside = -sg * hs; // tw,hrot + : aynı tarafa dönme
      const TI = Rt.clone().invert(), d0 = sub(J.elbow, J.shoulder).normalize(), f0 = sub(J.wrist, J.elbow).normalize();
      const armOK = vis[el] > .3, foreOK = armOK && vis[wr] > .3;
      const u = armOK ? mv(sh, el) : d0.clone().applyQuaternion(Rt), f = foreOK ? mv(el, wr) : f0.clone().applyQuaternion(Rt).lerp(u, armOK ? 1 : 0).normalize();
      const lu = u.clone().applyQuaternion(TI), elev = ang(lu, V(0, -1, 0)), az = Math.atan2(lu.z, lu.x * sg) * D, el3 = Math.sin(elev / D);
      A.elev = elev; A.flex = elev * Math.sin(az / D); A.abd = elev * Math.cos(az / D); const azw = az < -120 ? az + 360 : az; A.hadd = 45 + (clamp(azw, -60, 150) - 45) * sstep(25, 60, elev) * sstep(0, .5, el3);
      // skapula: kol yükseldikçe küçük bir pay alır
      const sw = fromTo(d0, lu), sc = Q().slerp(sw, elev > 25 ? .22 * (elev - 25) / elev : 0), Rs = Rt.clone().multiply(sc);
      bone(M[o], J.sc.clone().applyMatrix4(M[1]), Rs, J.sc, s);
      const shP = J.shoulder.clone().applyMatrix4(M[o]); if (ar) { const dx = sub(P[sh], shP); M[o].premultiply(new THREE.Matrix4().makeTranslation(dx.x, dx.y, dx.z)); shP.copy(P[sh]); }
      let Rhu = Rt.clone().multiply(sw); const a0 = orth(V(-1), d0), fl = ang(u, f); A.elb = fl;
      const w = foreOK ? sstep(20, 45, fl) : 0;
      if (w > 0) { const t = clamp(signed(a0.clone().applyQuaternion(Rhu), cross(u, f).normalize(), u), -1.9, 1.9); st.tw += (t - st.tw) * w * .5; } else st.tw *= .97;
      A.rot = -sg * st.tw * D; out.ok['rot' + S] = w > .3 ? 1 : 0;
      Rhu = axisQ(u, st.tw).multiply(Rhu);
      const len = (a, b, i, j) => ar ? clamp(P[a].distanceTo(P[b]) / (J[i].distanceTo(J[j]) * s), .15, 1.6) : 1;
      bone(M[o + 1], shP, Rhu, J.shoulder, s, d0, armOK ? len(sh, el, 'shoulder', 'elbow') : 1);
      const eP = ar && armOK ? P[el] : J.elbow.clone().applyMatrix4(M[o + 1]);
      const Ru = fromTo(f0.clone().applyQuaternion(Rhu), f).multiply(Rhu), kf = foreOK ? len(el, wr, 'elbow', 'wrist') : 1; bone(M[o + 2], eP, Ru, J.elbow, s, f0, kf);
      // pronasyon: radius, radius başı - ulna başı ekseninde döner
      const hOK = foreOK && Math.min(vis[ix], vis[pk]) > .3; let pt = 60;
      if (hOK) { const a = signed(sub(J.idx, J.pin).applyQuaternion(Ru), sub(P[ix], P[pk]), f) * D * sg; pt = a < -100 ? a + 360 : a; }
      st.pr += (clamp(pt, -10, 165) - st.pr) * (hOK ? .3 : .08); A.pron = st.pr;
      const pax = sub(J.ulnhead, J.radhead).normalize(), Rr = Ru.clone().multiply(axisQ(pax, sg * st.pr / D)); bone(M[o + 3], J.radhead.clone().applyMatrix4(M[o + 2]), Rr, J.radhead, s, f0, kf);
      const h0 = sub(mid(J.idx, J.pin), J.wrist).normalize(), hr0 = h0.clone().applyQuaternion(Rr), ho = hOK ? sub(mid(P[ix], P[pk]), P[wr]).normalize() : hr0;
      const dq = limit(fromTo(hr0, ho), this.wl || 1.1), Rha = dq.multiply(Rr), pal = V(0, 0, 1).applyQuaternion(Rr); A.wr = Math.asin(clamp(h0.clone().applyQuaternion(Rha).dot(pal), -1, 1)) * D;
      const wRest = J.wrist.clone().applyMatrix4(M[o + 3]); bone(M[o + 4], wRest, Rha, J.wrist, s);
      out.ok['arm' + S] = armOK && vis[sh] > .3 ? 1 : 0; out.ok['fore' + S] = foreOK ? 1 : 0; out.ok['hand' + S] = hOK ? 1 : 0;
      // bacak
      const PI_ = Rp.clone().invert(), t0 = sub(J.knee, J.hip).normalize(), s0 = sub(J.ankle, J.knee).normalize(), thOK = vis[kn] > .3, shOK = thOK && vis[an] > .3;
      const th = thOK ? mv(hp, kn) : t0.clone().applyQuaternion(Rp), sk = shOK ? mv(kn, an) : s0.clone().applyQuaternion(Rp).lerp(th, thOK ? 1 : 0).normalize();
      const lt = th.clone().applyQuaternion(PI_); A.hipF = Math.atan2(lt.z, -lt.y) * D; if (A.hipF < -90) A.hipF += 360; A.hipA = Math.asin(clamp(lt.x * sg, -1, 1)) * D; A.knee = ang(th, sk);
      let Rf = Rp.clone().multiply(fromTo(t0, lt)); const kw2 = shOK ? sstep(20, 45, A.knee) : 0;
      if (kw2 > 0) { const t = clamp(signed(orth(X, t0).applyQuaternion(Rf), cross(th, sk).normalize(), th), -.9, .9); st.lt += (t - st.lt) * kw2 * .5; } else st.lt *= .97;
      Rf = axisQ(th, st.lt).multiply(Rf); const hP = ar ? P[hp] : J.hip.clone().applyMatrix4(M[0]);
      bone(M[o + 5], hP, Rf, J.hip, s, t0, thOK ? len(hp, kn, 'hip', 'knee') : 1); const kP = ar && thOK ? P[kn] : J.knee.clone().applyMatrix4(M[o + 5]);
      const Rtb = fromTo(s0.clone().applyQuaternion(Rf), sk).multiply(Rf); bone(M[o + 6], kP, Rtb, J.knee, s, s0, shOK ? len(kn, an, 'knee', 'ankle') : 1);
      bone(M[S === 'R' ? 19 : 20], kP, Rf.clone().slerp(Rtb, .6), J.knee, s); // diz kapağı: bükülmenin bir bölümünü alır, femurun önünde kayar
      const ftOK = shOK && Math.min(vis[he], vis[to]) > .3, ft0 = sub(J.toe, J.heel).normalize(), fr = ft0.clone().applyQuaternion(Rtb), fo = ftOK ? mv(he, to) : fr;
      const Rfo = limit(fromTo(fr, fo), 1.1).multiply(Rtb); bone(M[o + 7], J.ankle.clone().applyMatrix4(M[o + 6]), Rfo, J.ankle, s); A.ank = ang(ft0.clone().applyQuaternion(Rfo), sk) - ang(ft0, s0);
      out.ok['thigh' + S] = thOK && vis[hp] > .3 ? 1 : 0; out.ok['shank' + S] = shOK ? 1 : 0; out.ok['foot' + S] = ftOK ? 1 : 0;
    }
    if (!ar) { // en alttaki ayak yere değsin
      let y = Infinity; for (const S of ['R', 'L']) for (const k of ['heel', 'toe']) y = Math.min(y, this.J[S][k].clone().applyMatrix4(M[S === 'R' ? 10 : 18]).y);
      const T = new THREE.Matrix4().makeTranslation(0, -y - 850, 0); for (const m of M) m.premultiply(T);
    }
    return out;
  }
}

/* --------------------- Gösterim (kamera yokken) --------------------- */
export function handPoints(rig, p) { // p: derece; m,pi,d: parmak bükülmesi, sp: açılma, to: 0-1 oppozisyon, tf: başparmak bükülmesi, yaw/pitch
  const J = rig.J, q = rig.inv0, P = J.map(v => sub(v, J[0]).applyQuaternion(q)), X = V(1), Z = V(0, 0, 1), s = [1, .15, -.55, -1.25];
  for (let f = 0; f < 4; f++) {
    const i = 5 + 4 * f, g = (k, f) => Array.isArray(p[k]) ? p[k][f] : p[k] || 0; let a = g('m', f); const lat = -s[f] * (p.sp || 0) / D * Math.cos(a / D);
    for (let n = 0; n < 3; n++) { if (n) a += g(n === 1 ? 'pi' : 'd', f); P[i + n + 1] = V(0, J[i + n].distanceTo(J[i + n + 1])).applyQuaternion(axisQ(X, a / D)).applyQuaternion(axisQ(Z, lat)).add(P[i + n]); }
  }
  const t = p.to || 0, tr = (p.tr ?? 38) / D, tp = (18 + 38 * t) / D, dirs = [];
  const base = V(Math.sin(tr) * Math.cos(tp), Math.cos(tr) * Math.cos(tp), Math.sin(tp)).lerp(V(.12, .72, .68), t).normalize();
  const h = cross(base, V(-.8, .1, .35 + .5 * t)).normalize(); dirs[0] = base; dirs[1] = base.clone().applyQuaternion(axisQ(h, (8 + (p.tf || 0) * .6 + 22 * t) / D)); dirs[2] = dirs[1].clone().applyQuaternion(axisQ(h, ((p.tf || 0) + 22 * t) / D));
  for (let n = 0; n < 3; n++) P[n + 2] = P[n + 1].clone().addScaledVector(dirs[n], J[n + 1].distanceTo(J[n + 2]));
  const r = axisQ(V(0, 1), (p.yaw || 0) / D).multiply(axisQ(X, (p.pitch || 0) / D)); return P.map(v => v.applyQuaternion(r));
}
export function bodyPoints(rig, p) { // açılar iki taraf için aynı; tek taraf: p.R / p.L ile ezilir
  const P = Array.from({ length: 33 }, () => V()), JR = rig.J.R, JL = rig.J.L, X = V(1), Y = V(0, 1), Z = V(0, 0, 1);
  const pq = axisQ(X, (p.lean || 0) / D), tq = pq.clone().multiply(axisQ(Z, -(p.side || 0) / D)).multiply(axisQ(Y, (p.twist || 0) / D)).multiply(axisQ(X, (p.bend || 0) / D)), hipW = rig.hip0, hq = tq.clone().multiply(axisQ(Y, (p.head || 0) / D)).multiply(axisQ(Z, -(p.tilt || 0) / D)).multiply(axisQ(X, (p.nod || 0) / D));
  const tp = v => sub(v, hipW).applyQuaternion(tq);
  const nk = tp(JR.neck); P[7] = V(75, 110, 10).applyQuaternion(hq).add(nk); P[8] = V(-75, 110, 10).applyQuaternion(hq).add(nk); P[0] = V(0, 88, 112).applyQuaternion(hq).add(nk);
  for (const S of ['R', 'L']) {
    const a = { ...p, ...(p[S] || {}) }, J = rig.J[S], sg = S === 'R' ? -1 : 1, [sh, el, wr, ix, pk, hp, kn, an, he, to] = LM[S];
    P[sh] = tp(J.shoulder); P[hp] = sub(J.hip, hipW).applyQuaternion(pq);
    const e = (a.el ?? 10) / D, az = (a.az ?? 0) / D, lu = V(sg * Math.sin(e) * Math.cos(az), -Math.cos(e), Math.sin(e) * Math.sin(az)), sw = fromTo(V(0, -1), lu);
    const fw = Z.clone().applyQuaternion(axisQ(V(0, -1), -sg * (a.rot || 0) / D)).applyQuaternion(sw), fl = (a.elb ?? 8) / D, f = lu.clone().multiplyScalar(Math.cos(fl)).addScaledVector(fw, Math.sin(fl)).normalize();
    if (a.h) { // egzersizler: el hedefi gövdeye göre verilir, dirsek p yönüne bükülür
      const v = V(sg * a.h[0], a.h[1], a.h[2]), n = Math.min(v.length(), 526), u = v.normalize(), pl = a.p || [1, -1, 0], q = orth(V(sg * pl[0], pl[1], pl[2]), u), c = clamp((278 * 278 + n * n - 250 * 250) / (556 * n), -1, 1), e = u.clone().multiplyScalar(278 * c).addScaledVector(q, 278 * Math.sqrt(1 - c * c));
      f.copy(u.multiplyScalar(n).sub(e).normalize()); lu.copy(e.normalize()); fw.copy(orth(f, lu.clone().addScaledVector(V(.001, .002, .003), 1).normalize()));
    }
    P[el] = P[sh].clone().addScaledVector(lu.applyQuaternion(tq), 278); f.applyQuaternion(tq); P[wr] = P[el].clone().addScaledVector(f, 250);
    // el: avuç yönü pronasyona göre
    let th = cross(lu, fw.applyQuaternion(tq)).multiplyScalar(-sg); // supinasyonda başparmak dış yanda
    th = orth(th, f).applyQuaternion(axisQ(f, sg * (a.pron ?? 70) / D)); const lv = v => V(sg * v[0], v[1], v[2]).applyQuaternion(tq); if (a.th) th = orth(lv(a.th), a.elf ? lv(a.elf).normalize() : f); const pal = cross(f, th).multiplyScalar(sg), hd = f.clone().applyQuaternion(axisQ(cross(f, pal).normalize(), (a.wr || 0) / D)).addScaledVector(th, Math.tan((a.dev || 0) / D)).normalize(); if (a.elf) hd.copy(lv(a.elf)).normalize();
    P[ix] = P[wr].clone().addScaledVector(hd, 90).addScaledVector(th, 32); P[pk] = P[wr].clone().addScaledVector(hd, 85).addScaledVector(th, -32);
    const hf = (a.hipF || 0) / D, ha = (a.hipA ?? 3) / D, k = (a.knee ?? 3) / D, t = V(sg * Math.sin(ha), -Math.cos(ha) * Math.cos(hf), Math.cos(ha) * Math.sin(hf)).applyQuaternion(pq), b = orth(V(0, 0, -1).applyQuaternion(pq).applyQuaternion(fromTo(V(0, -1).applyQuaternion(pq), t)), t);
    const s = t.clone().multiplyScalar(Math.cos(k)).addScaledVector(b, Math.sin(k)); P[kn] = P[hp].clone().addScaledVector(t, 424); P[an] = P[kn].clone().addScaledVector(s, 343);
    const fo = orth(b.clone().multiplyScalar(-1).applyQuaternion(fromTo(t, s)), s), r = (a.ank || 0) / D, d = fo.clone().multiplyScalar(Math.cos(r)).addScaledVector(s, -Math.sin(r)).normalize(); if (a.flat || a.tabn !== undefined) { const q = (a.tabn || 0) / D, h = Math.hypot(fo.x, fo.z) > .2 ? V(fo.x, 0, fo.z).normalize() : V(0, 0, 1); d.copy(h.multiplyScalar(Math.cos(q))); d.y = Math.sin(q) - .095; d.normalize(); } P[he] = P[an].clone().addScaledVector(d, -50).addScaledVector(s, 32); P[to] = P[he].clone().addScaledVector(d, 170).addScaledVector(V(sg), 14);
  }
  const r = axisQ(Y, (p.yaw || 0) / D).multiply(axisQ(Z, (p.roll || 0) / D)); return P.map(v => v.applyQuaternion(r));
}

/* ------------------------- Titreşim süzgeci ------------------------- */
export class Smooth { // One Euro
  constructor(minCut = 1.6, beta = 6) { this.mc = minCut; this.b = beta; this.x = null; }
  run(P, t, scale) { // scale: tipik boy (hız normalizasyonu)
    if (!this.x || this.x.length !== P.length || t - this.t > .6) { this.x = P.map(v => v.clone()); this.d = P.map(() => V()); this.t = t; return this.x.map(v => v.clone()); }
    const dt = Math.max(1e-3, t - this.t); this.t = t; const al = c => 1 / (1 + 1 / (2 * Math.PI * c * dt));
    return P.map((v, i) => { const dv = sub(v, this.x[i]).multiplyScalar(1 / dt); this.d[i].lerp(dv, al(1)); const c = this.mc + this.b * this.d[i].length() / scale; this.x[i].lerp(v, al(c)); return this.x[i].clone(); });
  }
}

/* ------------------- Kamera noktalarını toparlama ------------------- */
// Takip modeli, gövdenin arkasında kalan (yandan çekimde uzak) kol ve bacağı düşük görünürlükle ama çoğunlukla doğru yerde verir.
// Bu noktalar atılmaz: tahmin, görünen eşinin gövdeye göre ayna görüntüsüyle ağırlıklı birleştirilir ve hızı sınırlanır.
// Yalnızca kadrajın dışında kalan uzuv dinlenme duruşuna, yavaşça döner.
const CHAIN = [[24, 26, 28, 30, 32], [23, 25, 27, 29, 31], [12, 14, 16, 20, 18], [11, 13, 15, 19, 17]], PAIR = [1, 0, 3, 2];
export class Tidy {
  constructor() { this.reset(); }
  reset() { this.d = {}; this.c = {}; this.len = {}; this.t = null; this.vx = null; }
  // W: 3B noktalar (mm), L: görüntü noktaları (0-1, visibility), vw/vh: görüntü boyutu. P ve düzeltilmiş görünürlük döner.
  run(W, L, vw, vh, t) {
    const dt = this.t === null ? 0 : clamp(t - this.t, .001, .25); this.t = t; const P = W.map(p => p.clone()), vis = L.map(p => p.visibility ?? 1);
    const inn = L.map(p => sstep(-.06, .01, Math.min(p.x, p.y, 1 - p.x, 1 - p.y))), im = L.map(p => V(p.x * vw, -p.y * vh));
    // mm/piksel: gövde noktalarından
    const T = [11, 12, 23, 24], cw = V(), ci = V(); for (const i of T) { cw.add(W[i]); ci.add(im[i]); } cw.multiplyScalar(.25); ci.multiplyScalar(.25); let a = 0, b = 0; for (const i of T) { const w = sub(W[i], cw), m = sub(im[i], ci); a += w.x * m.x + w.y * m.y; b += m.lengthSq(); }
    const k = a / Math.max(1, b); this.k = this.k && dt ? this.k + (k - this.k) * (1 - Math.exp(-dt * 3)) : k;
    // gövde eksenleri: yan ayna düzlemi
    let X = sub(W[23], W[24]).add(sub(W[11], W[12]).multiplyScalar(.5)).normalize(); if (this.vx && dt) X = this.vx.lerp(X, 1 - Math.exp(-dt * 10)).normalize(); this.vx = X.clone(); const fz = cross(X, orth(sub(mid(W[11], W[12]), mid(W[23], W[24])), X)).z; // + : yüzü kameraya dönük
    const dirs = CHAIN.map((c, n) => { const o = []; for (let i = 0; i < 4; i++) { if (i === 3) { o[i] = sub(W[c[4]], W[c[3]]);
        if (n < 2) { // ayak yandan görünüyorsa eğimi görüntüden alınır; 3B tahmin tabanı yere basarken bile parmak ucunu aşağı gösteriyor
          const l = o[i].length(), m = sub(im[c[4]], im[c[3]]).multiplyScalar(this.k), r = m.length() / Math.max(1, l), w = sstep(.45, .8, r) * (1 - sstep(.55, .85, Math.abs(fz))) * Math.min(inn[c[3]], inn[c[4]]);
          if (w > 0) o[i].lerp(V(m.x, m.y, Math.sign(o[i].z) * Math.sqrt(Math.max(0, l * l - m.lengthSq()))), w).setLength(l); }
        continue; } o[i] = sub(W[c[i + 1]], W[c[i]]);
      if (n < 2 && i < 2) { // uyluk ve bacak boyu sabittir: görüntüde kısalan kemik derinliğe uzanıyordur
        const l = o[i].length(), id = n + '' + i, v = Math.min(vis[c[i]], vis[c[i + 1]]); this.len[id] = this.len[id] ? Math.max(l * .97, this.len[id] - (this.len[id] - l) * .02 * dt) : l; const lf = Math.max(this.len[id], this.len[(1 - n) + '' + i] || 0) * .98;
        const m = sub(im[c[i + 1]], im[c[i]]).multiplyScalar(this.k), fl = m.length(), z = Math.sqrt(Math.max(0, lf * lf - fl * fl)), w = sstep(.4, .75, z / lf) * sstep(.5, .8, v) * Math.min(inn[c[i]], inn[c[i + 1]]) * sstep(.55, .85, Math.abs(fz)), yn = Math.sign(fz) * (i ? -1 : 1); // uyluk öne, bacak arkaya
        if (w > 0) o[i].lerp(V(m.x, m.y, yn * z), w); }
    } return o; });
    CHAIN.forEach((c, n) => { const q = PAIR[n], cq = CHAIN[q]; let ok = 1;
      for (let i = 0; i < 4; i++) {
        const j = i === 3 ? c[4] : c[i + 1], jq = i === 3 ? cq[4] : cq[i + 1], id = n + '' + i, l = dirs[n][i].length(), seen = i === 3 ? Math.min(vis[c[3]], vis[c[4]]) : vis[j], qs = i === 3 ? Math.min(vis[cq[3]], vis[cq[4]]) : vis[jq], own = sstep(.05, .55, seen);
        ok = Math.min(ok, inn[j]); // kadraj dışındaysa ondan sonrası da güvenilmez
        const mir = dirs[q][i].clone(); mir.addScaledVector(X, -2 * mir.dot(X)); const d = dirs[n][i].clone().normalize(), sym = clamp((d.dot(mir.clone().normalize()) + .2) / 1, 0, 1); // iki yan çok farklıysa (hamle, tek kol) aynalama yapılmaz
        const wm = (1 - own) * sstep(.4, .8, qs) * inn[jq] * .6 * sym; d.lerp(mir.normalize(), wm).normalize();
        const p = this.d[id]; if (p && dt) { const g = p.angleTo(d), st = Math.min(g * (1 - Math.exp(-dt * (6 + 34 * own))), (5 + 11 * own) * dt); if (g > 1e-4) d.copy(p.clone().applyQuaternion(Q().slerp(fromTo(p, d), st / g))).normalize(); }
        this.d[id] = d.clone(); P[j] = P[i === 3 ? c[3] : c[i]].clone().addScaledVector(d, l);
        const cn = this.c[id] = this.c[id] === undefined ? ok : this.c[id] + (ok - this.c[id]) * (1 - Math.exp(-dt * 5)); vis[j] = cn > .5 ? Math.max(vis[j], .5) : Math.min(vis[j], .1); if (i === 3) vis[c[3]] = vis[j]; this.c['w' + j] = cn;
      } });
    return { P, vis };
  }
}
