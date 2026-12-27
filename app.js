import * as THREE from './lib/three.module.min.js';
import { HandRig, BodyRig, handPoints, bodyPoints, Smooth, Tidy, sstep } from './rig.js?v=b077a611';
import { HAND, BODY, RANGE, ANGLE, HDEMO, BDEMO } from './data.js?v=b077a611';
import { HANDB, BODYB } from './bones.js?v=b077a611';
import { PL, MOVES, detect } from './moves.js?v=b077a611';
import { EX, REF, ROL, link, role } from './exercises.js?v=b077a611';
import { Pose, Kit, joint } from './ekipman.js?v=b077a611';
let EN = null; const L = (tr, en) => EN ? en : tr, lc = s => s.toLocaleLowerCase(EN ? 'en' : 'tr'); // EN: en.js yüklüyse İngilizce
const $ = i => document.getElementById(i), stage = $('stage'), video = $('video'), calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const el = (t, p = {}, ...c) => { const e = Object.assign(document.createElement(t), p); e.append(...c); return e; };
const V3 = (...a) => new THREE.Vector3(...a);

/* ---------- sahne ---------- */
const ren = new THREE.WebGLRenderer({ canvas: $('gl'), antialias: true, alpha: true }); ren.setPixelRatio(Math.min(devicePixelRatio, 2)); ren.toneMapping = THREE.ACESFilmicToneMapping; ren.toneMappingExposure = 1.15;
const scene = new THREE.Scene(), pcam = new THREE.PerspectiveCamera(30, 1, 10, 20000), ocam = new THREE.OrthographicCamera(-1, 1, 1, -1, -20000, 20000), rig3 = new THREE.Group();
rig3.add(pcam); scene.add(rig3); let camera = pcam;
scene.add(new THREE.HemisphereLight(0xfff4e2, 0x1d4f4c, 1.5)); const lights = new THREE.Group();
for (const [x, y, z, i, c] of [[-.6, 1, 1, 2.6, 0xfff1dd], [1, .2, .6, .9, 0xcfe8ff], [0, .6, -1, 1.6, 0xffd9c0]]) { const l = new THREE.DirectionalLight(c, i); l.position.set(x, y, z); lights.add(l); } scene.add(lights);

const S = { mode: 'hand', layer: 'kas', sel: { hand: new Set(), body: new Set(), handB: new Set(), bodyB: new Set(), handD: new Set(), bodyD: new Set(), handE: new Set(), bodyE: new Set() }, grp: '', rolOff: new Set(), act: null, src: 'demo', ar: false, mirror: false, names: true, solo: false, yaw: 0, pitch: 0, zoom: 1, facing: 'user', seen: false, left: false, side: 'auto', quiz: null };
const W = {}; // kip -> yüklenmiş dünya

async function bytes(url, on) {
  const r = await fetch(url); if (!r.ok) throw new Error(url + ' ' + r.status); if (!r.body) return new Uint8Array(await r.arrayBuffer());
  const rd = r.body.getReader(), out = []; let n = 0; for (;;) { const { done, value } = await rd.read(); if (done) break; out.push(value); n += value.length; on?.(n); }
  const b = new Uint8Array(n); let o = 0; for (const c of out) { b.set(c, o); o += c.length; } return b;
}
const XR = new THREE.MeshBasicMaterial({ color: '#ff5a46', transparent: true, opacity: .5, depthFunc: THREE.GreaterDepth, depthWrite: false });
const XRB = XR.clone(); XRB.color.set('#ffa62b'); XRB.opacity = .4;
const TEND = new THREE.Color('#e6cfc0');
function material(muscle) {
  const m = new THREE.MeshStandardMaterial({ color: muscle ? '#a32b2b' : '#efe4cd', roughness: muscle ? .5 : .68 }); if (!muscle) return m;
  m.userData.u = { uB: { value: 0 }, uT: { value: TEND.clone() } };
  m.onBeforeCompile = s => { Object.assign(s.uniforms, m.userData.u);
    s.vertexShader = 'attribute float aB; varying float vB; uniform float uB;\n' + s.vertexShader.replace('#include <begin_vertex>', 'vB=aB; vec3 transformed=position+normal*uB*aB;');
    s.fragmentShader = 'varying float vB; uniform vec3 uT;\n' + s.fragmentShader.replace('#include <color_fragment>', 'diffuseColor.rgb=mix(uT,diffuseColor.rgb,smoothstep(.05,.6,vB));'); };
  return m;
}
const WL = {}; // aynı model iki kez yüklenip sahneye iki iskelet eklenmesin
const loadWorld = mode => WL[mode] ||= buildWorld(mode).catch(e => { delete WL[mode]; throw e; });
// diz kapağı ve quadriceps kirişi ayrı bir kemiğe bağlanır; tibiaya bağlı kalırsa derin bükülmede öne fırlar
function kneecap(id, pos, I, W, k) {
  const pat = id === 'patella'; if (!pat && !['recfem', 'vlat', 'vmed', 'vint'].includes(id)) return;
  for (let i = 0; i < I.length; i += 4) {
    if (pat) { I.set([k, 0, 0, 0], i); W.set([255, 0, 0, 0], i); continue; }
    const y = pos[i / 4 * 3 + 1], z = pos[i / 4 * 3 + 2], p = sstep(345, 385, y) * (1 - sstep(430, 490, y)) * sstep(70, 90, z); if (p <= 0) continue;
    let m = 0, t = 0; for (let j = 1; j < 4; j++) if (W[i + j] < W[i + m]) m = j; for (let j = 0; j < 4; j++) if (j !== m) t += W[i + j];
    let r = 255; for (let j = 0; j < 4; j++) if (j !== m) r -= W[i + j] = Math.round(W[i + j] / t * (1 - p) * 255); I[i + m] = k; W[i + m] = Math.max(0, r);
  }
}
async function buildWorld(mode) {
  const meta = await (await fetch(new URL(`./data/${mode}.json?v=b077a611`, import.meta.url))).json(), raw = await bytes(new URL(`./data/${mode}.bin?v=b077a611`, import.meta.url), n => status(L('Model yükleniyor: ', 'Loading model: ') + (n / 1e6).toFixed(1) + ' MB')), buf = raw.buffer, { nv, nf, lo, hi } = meta;
  let o = 0; const q = new Uint16Array(buf, 0, nv * 3); o = nv * 6; if (o % 4) o += 2; const nb = new Int8Array(buf, o, nv * 4); o += nv * 4; const si = new Uint8Array(buf, o, nv * 4); o += nv * 4; const sw = new Uint8Array(buf, o, nv * 4); o += nv * 4; const fi = new Uint16Array(buf, o, nf * 3);
  const w = { mode, meta, group: new THREE.Group(), bones: [], L: { kas: { items: new Map() }, kemik: { items: new Map() } } }, rig = w.rig = mode === 'hand' ? new HandRig(meta.joints) : new BodyRig(meta.joints, meta.midx);
  const bones = rig.mats.map(m => { const b = new THREE.Bone(); b.matrixWorld = m; return b; }), skel = w.skel = new THREE.Skeleton(bones, bones.map(() => new THREE.Matrix4()));
  for (const p of meta.parts) for (const side of mode === 'body' && (p.kind === 'muscle' || !p.mid) ? ['R', 'L'] : ['R']) {
    const [a, n] = p.v, [b, m] = p.f, L = side === 'L', pos = new Float32Array(n * 3), N = nb.slice(a * 4, (a + n) * 4), I = si.slice(a * 4, (a + n) * 4), F = fi.slice(b * 3, (b + m) * 3);
    for (let i = 0; i < n * 3; i++) pos[i] = lo[i % 3] + q[a * 3 + i] / 65535 * (hi[i % 3] - lo[i % 3]);
    if (L) { for (let i = 0; i < n; i++) { pos[i * 3] = 2 * meta.midx - pos[i * 3]; N[i * 4] = -N[i * 4]; } for (let i = 0; i < F.length; i += 3) [F[i], F[i + 1]] = [F[i + 1], F[i]]; for (let i = 0; i < I.length; i++) if (I[i] > 2) I[i] += 8; }
    const W = sw.slice(a * 4, (a + n) * 4); if (mode === 'body') kneecap(p.id, pos, I, W, L ? 20 : 19);
    const g = new THREE.BufferGeometry(), ib = new THREE.InterleavedBuffer(N, 4); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.InterleavedBufferAttribute(ib, 3, 0, true)); g.setAttribute('aB', new THREE.InterleavedBufferAttribute(ib, 1, 3, true));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(I, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(W, 4, true)); g.setIndex(new THREE.BufferAttribute(F, 1));
    const mesh = new THREE.SkinnedMesh(g, material(p.kind === 'muscle')); mesh.bindMode = 'detached'; mesh.bind(skel, new THREE.Matrix4()); mesh.frustumCulled = false; w.group.add(mesh);
    { const muscle = p.kind === 'muscle', items = w.L[muscle ? 'kas' : 'kemik'].items; if (!muscle) w.bones.push(mesh);
      // etiket noktası: karnın ağırlık merkezine en yakın yüzey noktası
      const c = V3(), t = V3(); let ws = 0; for (let i = 0; i < n; i++) { const k = Math.max(0, N[i * 4 + 3]) ** 2 + .01; c.addScaledVector(t.fromArray(pos, i * 3), k); ws += k; } c.multiplyScalar(1 / ws); let bi = 0, bd = 1e9; for (let i = 0; i < n; i++) { const d = t.fromArray(pos, i * 3).distanceTo(c) + (muscle && N[i * 4 + 3] < 40 ? 30 : 0); if (d < bd) { bd = d; bi = i; } }
      if (!items.has(p.id)) items.set(p.id, []); g.computeBoundingBox(); mesh.userData = { id: p.id, side, anchor: bi, big: g.boundingBox.getSize(V3()).length() }; const xr = new THREE.SkinnedMesh(g, muscle ? XR : XRB); xr.bindMode = 'detached'; xr.bind(skel, new THREE.Matrix4()); xr.frustumCulled = false; xr.renderOrder = 3; xr.visible = false; w.group.add(xr); mesh.userData.xr = xr; items.get(p.id).push(mesh); }
  }
  for (const [k, d] of [['kas', mode === 'hand' ? HAND : BODY], ['kemik', mode === 'hand' ? HANDB : BODYB]]) { w.L[k].data = d; w.L[k].by = new Map(d.map(x => [x.id, x])); }
  w.L.duzlem = { items: new Map(), data: MOVES, by: new Map(MOVES.map(x => [x.id, x])) };
  w.L.egzersiz = { items: new Map(), data: EX, by: new Map(EX.map(x => [x.id, x])) };
  for (const k of ['items', 'data', 'by']) Object.defineProperty(w, k, { get: () => w.L[S.layer][k] }); // seçili katman: kas ya da kemik
  w.val = {}; w.sm = new Smooth(mode === 'hand' ? 1.6 : 1.3, mode === 'hand' ? 5 : 4); w.group.visible = false; scene.add(w.group); return W[mode] = w;
}
const world = () => W[S.mode], bone = () => S.layer === 'kemik', pln = () => S.layer === 'duzlem', egz = () => S.layer === 'egzersiz', suf = () => ({ kemik: 'B', duzlem: 'D', egzersiz: 'E' }[S.layer] || ''), sel = () => S.sel[S.mode + suf()];

/* ---------- kas boyu ---------- */
const NEED = { elev: 'arm', flex: 'arm', abd: 'arm', hadd: 'arm', rot: 'rot', elb: 'fore', pron: 'hand', wr: 'hand', hipF: 'thigh', hipA: 'thigh', knee: 'shank', ank: 'foot', tw: 'trunk', sd: 'trunk', hrot: 'sh', hside: 'sh' };
function shortness(d, A) { let s = 0, w = 0; for (const k in d.t) { const [a, b] = RANGE[k], n = Math.min(1, Math.max(-1, (2 * A[k] - a - b) / (b - a))); s += d.t[k] * n; w += Math.abs(d.t[k]); } return .5 + s / w / 2; }
function visible(d, ok, side) { for (const k in d.t) { const n = NEED[k]; if (!((n === 'trunk' || n === 'sh' ? ok[n] : ok[n + side]) > .4)) return false; } return true; }
function measure(res, t) {
  const w = world(); w.res = res;
  for (const d of w.L.kas.data) { if (!d.t) continue; for (const side of S.mode === 'hand' ? ['R'] : ['R', 'L']) {
    const key = d.id + side, A = S.mode === 'hand' ? res : res[side], ok = S.mode === 'hand' || S.src === 'demo' || visible(d, res.ok, side), x = shortness(d, A), v = w.val[key] ||= { x, v: 0, t, h: [] };
    const dt = Math.min(.2, Math.max(.001, t - v.t)), nx = v.x + (x - v.x) * (1 - Math.exp(-dt * 14)); v.v += ((nx - v.x) / dt - v.v) * (1 - Math.exp(-dt * 7)); v.x = nx; v.t = t; v.ok = ok; v.h.push([t, ok ? nx : null]); while (v.h.length && t - v.h[0][0] > 8) v.h.shift();
  } }
}

/* ---------- görünüm ---------- */
const cL = new THREE.Color('#7a1420'), cS = new THREE.Color('#ff4a38'), cN = new THREE.Color('#a32b2b'), cE = new THREE.Color('#5a0c06');
function paint() {
  const w = world(), s = sel(), any = s.size > 0, q = S.quiz;
  const bn = bone(); for (const [id, ms] of w.L.kemik.items) for (const m of ms) {
    const on = bn && (q ? q.show?.has(id) : s.has(id)), dim = bn && !on && (q ? !!q.show : any); m.visible = !(dim && S.solo); m.userData.xr.visible = on; m.material.color.set(on ? '#ffa62b' : dim ? '#b9b3a4' : '#efe4cd'); m.material.emissive.set(on ? '#5a2c00' : '#000000');
  }
  if (egz()) { const d = curEx(), hide = q && !q.done && !q.rev; for (const [id, ms] of w.L.kas.items) for (const m of ms) {
    const r = d && !hide ? role(d, id, m.userData.side) : null, on = r && !S.rolOff.has(r), mt = m.material, x = w.val[id + m.userData.side]?.x ?? .5; m.visible = !!on; m.userData.xr.visible = !!on && r === 'ag'; if (!on) continue;
    if (mt.transparent) { mt.transparent = false; mt.depthWrite = true; mt.needsUpdate = true; } mt.opacity = 1; m.renderOrder = 1; mt.color.copy(RC[r]); mt.userData.u.uT.value.copy(TEND).lerp(RC[r], .35); mt.emissive.copy(RC[r]).multiplyScalar(r === 'ag' ? .12 + .22 * x : .1); mt.userData.u.uB.value = (x - .35) * 6; } return; }
  const mus = pln() ? new Set([...(curMove()?.mA || []), ...(curMove()?.mB || [])]) : null;
  for (const [id, ms] of w.L.kas.items) for (const m of ms) {
    if (mus) { const v = w.val[id + m.userData.side]; m.visible = mus.has(id); m.userData.xr.visible = false; const mt = m.material; if (mt.transparent) { mt.transparent = false; mt.depthWrite = true; mt.needsUpdate = true; } mt.opacity = 1; m.renderOrder = 1; mt.userData.u.uT.value.copy(TEND); mt.color.copy(cN); mt.emissive.setScalar(0); mt.userData.u.uB.value = ((v?.x ?? .5) - .35) * 6; continue; }
    if (bn) { m.visible = m.userData.xr.visible = false; continue; }
    const on = q ? q.show?.has(id) : s.has(id), ghost = q ? q.show && !on : any && !on, mt = m.material, v = w.val[id + m.userData.side], x = v?.x ?? .5;
    m.visible = !(ghost && (S.solo || S.ar)); m.userData.xr.visible = !!on; if (mt.transparent !== ghost) { mt.transparent = ghost; mt.depthWrite = !ghost; mt.needsUpdate = true; } mt.opacity = ghost ? .12 : 1; m.renderOrder = ghost ? 2 : 1;
    if (on) { mt.userData.u.uT.value.set('#ffc39a'); mt.color.lerpColors(cL, cS, x); mt.emissive.copy(cE).multiplyScalar(.25 + x); } else { mt.userData.u.uT.value.copy(TEND); mt.color.copy(cN); mt.emissive.setScalar(0); }
    mt.userData.u.uB.value = (x - .35) * (S.mode === 'hand' ? 1.3 : 6);
  }
}
/* ---------- egzersiz ---------- */
const RC = Object.fromEntries(Object.entries(ROL).map(([k, [, c]]) => [k, new THREE.Color(c)])), curEx = () => egz() ? world().by.get(S.quiz ? [...S.quiz.show || []][0] : S.act) : null, PZ = new Map(); let kit;
function poseOf(d) { const w = world(); if (!PZ.has(d.id)) PZ.set(d.id, new Pose(w.rig, d)); return PZ.get(d.id); }
function exDemo(d, k) { const w = world(), p = poseOf(d); if (S.lastEx !== d.id) { p.sicak = false; S.lastEx = d.id; } const o = p.at(k); if (!kit) { kit = new Kit(w.rig); scene.add(kit.group); } kit.draw(d, p); return o; }
/* ---------- düzlem ve eksen ---------- */
const curMove = () => { const w = world(); return pln() ? w.by.get(S.quiz ? [...S.quiz.show || []][0] : S.act || (S.src !== 'demo' && S.det?.id)) : null; };
const PG = new THREE.Group(), PO = {}; PG.visible = false; scene.add(PG);
for (const k in PL) {
  const c = PL[k].renk, g = new THREE.Group(), q = new THREE.Group(), ax = new THREE.Group(), mb = o => new THREE.MeshBasicMaterial({ color: c, toneMapped: false, ...o });
  q.add(new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mb({ transparent: true, opacity: .2, side: THREE.DoubleSide, depthWrite: false })));
  const L = [], E = [-.5, -.5, 0, .5, -.5, 0, .5, -.5, 0, .5, .5, 0, .5, .5, 0, -.5, .5, 0, -.5, .5, 0, -.5, -.5, 0]; for (let i = 1; i < 6; i++) { const t = i / 6 - .5; L.push(t, -.5, 0, t, .5, 0, -.5, t, 0, .5, t, 0); }
  for (const [a, op] of [[L, .28], [E, .95]]) { const b = new THREE.BufferGeometry(); b.setAttribute('position', new THREE.Float32BufferAttribute(a, 3)); q.add(new THREE.LineSegments(b, new THREE.LineBasicMaterial({ color: c, transparent: true, opacity: op, depthWrite: false, toneMapped: false }))); }
  q.children.forEach(o => { o.renderOrder = 5; }); if (k === 'sag') q.rotation.y = Math.PI / 2; if (k === 'tra') q.rotation.x = -Math.PI / 2;
  for (const [op, dt, ro] of [[.45, false, 7], [1, true, 6]]) { const mt = mb({ transparent: op < 1, opacity: op, depthTest: dt, depthWrite: dt }), rod = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 14), mt), u = new THREE.Mesh(new THREE.ConeGeometry(3, 9, 18), mt), v = new THREE.Mesh(u.geometry, mt); v.rotation.z = Math.PI; for (const o of [rod, u, v]) { o.renderOrder = ro; ax.add(o); } }
  if (k === 'sag') ax.rotation.z = -Math.PI / 2; if (k === 'fro') ax.rotation.x = Math.PI / 2;
  g.add(q, ax); PG.add(g); PO[k] = { g, q, ax, tip: V3(), cor: V3() };
}
function setPlane(k, w, h, len, th) { const o = PO[k]; o.g.visible = true; o.q.scale.set(w, h, 1); o.ax.children.forEach((c, i) => { const j = i % 3; if (!j) c.scale.set(th, len, th); else { c.scale.setScalar(th); c.position.y = (j === 1 ? 1 : -1) * (len / 2 + th * 4); } }); const e = len / 2 + th * 9; o.tip.set(k === 'sag' ? -e : 0, k === 'tra' ? e : 0, k === 'fro' ? e : 0); const a = w / 2, b = h / 2; o.cor.set(k === 'sag' ? 0 : -a, k === 'tra' ? 0 : b, k === 'sag' ? a : k === 'tra' ? b : 0); }
const jp = V3(), jq = new THREE.Quaternion(), js = V3(), jt = V3();
function jointAt(m, out) { const J = world().rig.J, M = world().rig.mats, side = S.src !== 'demo' && !S.quiz && (S.act === m.id ? S.ds === 'L' && !m.tek : S.det?.side === 'L') ? 'L' : 'R', o = side === 'L' ? 8 : 0, B = { shoulder: 4 + o, elbow: 5 + o, wrist: 7 + o, hip: 8 + o, knee: 9 + o, ankle: 10 + o, L3: 0, neck: 1 }; const f = (a, v) => v.copy(J[side][a]).applyMatrix4(M[B[a]]); f(m.at, out); if (m.at2) out.lerp(f(m.at2, jt), .5); return out; }
function planes() {
  const w = world(), on = pln() && S.mode === 'body' && w.group.visible, q = S.quiz, m = on ? curMove() : null; PG.visible = on && !(q && !q.done && !q.rev); if (!PG.visible) return; for (const k in PO) PO[k].g.visible = false;
  // örnekte dünya eksenleri, kamerada eklemin üstündeki kemiğin duruşu esas alınır
  const o8 = S.det?.side === 'L' || (m && S.act === m.id && S.ds === 'L') ? 8 : 0, seg = { dirsek: 4 + o8, omuzrot: 4 + o8, bilek: 6 + o8, bilekdev: 6 + o8, onkol: 5 + o8, diz: 8 + o8, ayakbilek: 9 + o8, inversiyon: 9 + o8, kalcarot: 8 + o8, kalcafleks: 0, kalcaabd: 0 }; w.rig.mats[seg[m?.id] ?? 1].decompose(jp, jq, js); if (S.src === 'demo') jq.identity(); PG.quaternion.copy(jq); PG.scale.setScalar(js.y);
  if (m?.m) { jointAt(m, PG.position); setPlane(m.pl, m.s, m.s, m.s * .95, Math.max(3, m.s / 110)); return; }
  PG.position.copy(w.rig.hip0).applyMatrix4(w.rig.mats[0]); if (S.src === 'demo') PG.position.set(PG.position.x, 0, PG.position.z);
  for (const k of m ? [m.pl] : ['sag', 'fro', 'tra']) setPlane(k, k === 'sag' ? 1050 : 1250, k === 'tra' ? 1050 : 1800, k === 'tra' ? 2050 : 1350, 8);
}
const mirrored = () => S.mirror && S.src === 'cam';
let size = [1, 1], rect = [0, 0, 1, 1];
function layout() {
  const w = stage.clientWidth, h = stage.clientHeight; if (w !== size[0] || h !== size[1]) { size = [w, h]; ren.setSize(w, h, false); }
  const on = S.src !== 'demo'; video.className = (on ? 'on ' : '') + (S.ar ? 'full' : 'pip') + (mirrored() ? ' mir' : ''); $('gl').className = mirrored() ? 'mir' : ''; stage.classList.toggle('over', S.ar);
  const vw = video.videoWidth || 4, vh = video.videoHeight || 3, k = Math.min(w / vw, h / vh); rect = [(w - vw * k) / 2, (h - vh * k) / 2, vw * k, vh * k];
  video.style.cssText = S.ar ? `left:${rect[0]}px;top:${rect[1]}px;width:${rect[2]}px;height:${rect[3]}px` : '';
  camera = S.ar ? ocam : pcam;
  if (S.ar) { ocam.left = -rect[0] / k; ocam.right = (w - rect[0]) / k; ocam.top = rect[1] / k; ocam.bottom = -(h - rect[1]) / k; ocam.updateProjectionMatrix(); } else { pcam.aspect = w / h; pcam.updateProjectionMatrix(); }
}
const tgt = V3(), want = V3(), tmp = V3(); let dist = 700, first = true;
function anchor(m, out) { out.fromBufferAttribute(m.geometry.attributes.position, m.userData.anchor); m.applyBoneTransform(m.userData.anchor, out); return out.applyMatrix4(m.matrixWorld); }
function frame3D(dt) {
  if (S.ar) return; const w = world(), ids = S.quiz ? [...S.quiz.show || []] : [...sel()], narrow = Math.max(1, .95 / pcam.aspect); let d;
  const xd = curEx(); if (xd && S.src === 'demo') { const b = poseOf(xd).box, s = b.getSize(tmp), pay = S.names && !S.quiz && size[0] < 600 ? 1 - 120 / size[0] : 1, yw = Math.abs(Math.sin(S.yaw)), W = s.x * Math.abs(Math.cos(S.yaw)) + s.z * yw, H = s.y + W * .25 * Math.abs(Math.sin(S.pitch)); b.getCenter(want); d = Math.max(H + 330, (W + 330) / pcam.aspect / pay, 1300) / .536 * 1.16 + (s.x * yw + s.z * (1 - yw)) * .4;
    if (xd.yak || xd.yakb) { const o = xd.yakb ? 'ankle' : 'wrist', f = s => joint(w.rig, s, o), one = xd.tek; want.copy(one ? f(one) : f('R').add(f('L')).multiplyScalar(.5)); if (!xd.yakb) want.y += 60; else want.y += 120; d = (one ? 1250 : 1750) * narrow; } }
  else if (egz()) { want.set(0, 20, 0); d = 3900 * Math.max(1, .62 / pcam.aspect); }
  else if (pln()) { const m = curMove(); if (m?.m && (S.src === 'demo' || S.act)) { jointAt(m, want); want.y += m.dy || 0; d = (S.src === 'demo' ? m.z : Math.max(2300, m.z)) * narrow; } else { want.set(0, 30, 0); d = (S.src !== 'demo' ? 3900 : m ? 4300 : 5000) * Math.max(1, .7 / pcam.aspect); } }
  else if (bone() && ids.length) { const one = S.src === 'demo'; want.set(0, 0, 0); let n = 0, big = 0; for (const i of ids) for (const m of w.items.get(i)) { if (one && m.userData.side === 'L') continue; want.add(anchor(m, tmp)); n++; big = Math.max(big, m.userData.big); } want.multiplyScalar(1 / n); if (one && n > 1) for (const i of ids) for (const m of w.items.get(i)) if (m.userData.side === 'R') big = Math.max(big, 2.2 * want.distanceTo(anchor(m, tmp))); d = (S.mode === 'hand' ? Math.min(900, Math.max(430, big * 3.4)) : one ? Math.min(3600, Math.max(560, big * 3.6, ...ids.map(i => w.by.get(i).z || 0))) : 2300) * narrow; if (S.mode === 'hand' && big < 120) { want.lerp(tmp.copy(w.rig.J[9]).applyMatrix4(w.rig.mats[1]).multiply(V3(w.group.scale.x, 1, 1)), .5); d = 500 * narrow; } }
  else if (S.mode === 'hand') { const far = ids.some(i => w.by.get(i).uzak), J = w.rig.J; want.copy(J[9]).lerp(J[0], far ? 1.5 : .12).applyMatrix4(w.rig.mats[1]); if (w.group.scale.x < 0) want.x *= -1; d = (far ? 940 : 560) * narrow; }
  else if (ids.length) { want.set(0, 0, 0); let n = 0; const one = S.src === 'demo' && ids.every(i => /onkol|kol/.test(w.by.get(i).bak || '')), fore = ids.every(i => w.by.get(i).bak === 'onkol'); for (const i of ids) for (const m of w.items.get(i)) { if (one && m.userData.side === 'L') continue; want.add(anchor(m, tmp)); n++; } want.multiplyScalar(1 / n); d = (one ? fore ? 900 : 1150 : 1900) * narrow; }
  else { want.set(0, 20, 0); d = 3900 * Math.max(1, .62 / pcam.aspect); }
  if (S.mode === 'body') want.y -= d * .025; else want.y -= d * .02;
  const k = first ? 1 : 1 - Math.exp(-dt * 4); first = false; tgt.lerp(want, k); dist += (d / S.zoom - dist) * k;
  rig3.position.copy(tgt); cur.y += (S.yaw - cur.y) * (1 - Math.exp(-dt * 8)); cur.p += (S.pitch - cur.p) * (1 - Math.exp(-dt * 8)); rig3.rotation.set(cur.p, cur.y, 0, 'YXZ'); pcam.position.set(0, 0, dist); lights.rotation.y = cur.y;
}
const cur = { y: 0, p: 0 };
const HBL = ['skafoid', 'lunat', 'trikuetrum', 'trapezium', 'kapitat', 'hamat', 'mk1', 'mk3', 'pf2', 'of4'], BBL = ['frontal', 'mandibula', 'klavikula', 'humerus', 'sternum', 'kab6', 'radius', 'ulna', 'kalca', 'femur', 'patella', 'tibia', 'fibula'];
const HL = ['apb', 'adp', 'fpb', 'adm', 'lum', 'di'], BL = ['trap', 'lat', 'delt_m', 'pecmaj', 'bic', 'tri', 'rectab', 'extob', 'gmax', 'recfem', 'vlat', 'gastro', 'tibant'];
const kisa = (n, w) => w >= 600 ? n : n.replace(/^deltoideus, pars /, 'delt. ').replace(/^(obliquus \w+) abdominis/, '$1').replace(/^extensor carpi radialis.*/, 'ext. carpi radialis'); // dar ekranda etiket tek satıra sığsın
function labels() {
  const box = $('labels'), svg = $('lines'), w = world(), [sw, sh] = size, ids = S.quiz || !S.names || pln() || egz() ? [] : sel().size ? [...sel()] : bone() ? (S.mode === 'hand' ? HBL : BBL) : S.mode === 'hand' ? HL.filter(i => { tmp.set(0, 0, 1).transformDirection(w.rig.mats[1]).transformDirection(w.group.matrixWorld); const back = tmp.applyAxisAngle(V3(0, 1), -cur.y).z < 0; return back ? /^(di|adm|adp)$/.test(i) : i !== 'di'; }) : BL.filter(i => { const b = Math.cos(S.yaw) < 0; return !!w.by.get(i).arka === b; }); box.classList.toggle('dar', sw < 600);
  const pts = []; if (S.src === 'demo' || S.seen) for (const id of ids) { const ms = w.items.get(id); let m = ms[0]; const a = anchor(m, V3()).project(camera); if (ms[1] && !(S.src === 'demo' && (bone() || /kol/.test(w.by.get(id).bak || '')))) { const b = anchor(ms[1], V3()).project(camera), i = ids.indexOf(id) % 2; if ((b.x > a.x) === !!i) { a.copy(b); } } const x = (mirrored() ? -a.x : a.x) * .5 + .5; pts.push({ id, x: x * sw, y: (.5 - a.y / 2) * sh }); }
  if (pln() && S.names && PG.visible) for (const k in PO) if (PO[k].g.visible) for (const [v, n] of [[PO[k].tip, PL[k].ek], [PO[k].cor, PL[k].ad]]) { const a = tmp.copy(v).applyMatrix4(PG.matrixWorld).project(camera); pts.push({ n, c: PL[k].renk, x: Math.min(.97, Math.max(.03, (mirrored() ? -a.x : a.x) * .5 + .5)) * sw, y: Math.min(sh - 18, Math.max(20, (.5 - a.y / 2) * sh)) }); }
  const xd = curEx(); if (xd && S.names && !S.quiz && (S.src === 'demo' || S.seen)) { const cap = sw < 600 ? 6 : 11; for (const r of ['ag', 'an', 'sn']) if (!S.rolOff.has(r)) for (const i of xd[r]) { if (pts.length >= cap) break; const [id, sd] = i.split('.'), ms = w.L.kas.items.get(id), one = sd || (xd.tek && !/^(erec|rectab|extob|intob)$/.test(id) ? xd.tek : pts.length % 2 ? 'L' : 'R'), m = ms.find(m => m.userData.side === one) || ms[0]; const a = anchor(m, V3()).project(camera); if (Math.abs(a.x) > 1 || Math.abs(a.y) > 1) continue; pts.push({ n: w.L.kas.by.get(id).la.replace(/^Mm?\. /, ''), c: ROL[r][1], x: ((mirrored() ? -a.x : a.x) * .5 + .5) * sw, y: (.5 - a.y / 2) * sh }); } }
  pts.sort((a, b) => a.x - b.x); const half = Math.ceil(pts.length / 2), cols = pts.length === 1 ? (pts[0].x > sw / 2 ? [[], pts] : [pts, []]) : [pts.slice(0, half), pts.slice(half)]; let path = '', n = 0;
  const top = S.src !== 'demo' && !S.ar ? Math.min(sw * .26, 240) * .75 + 30 : 60, bot = sh - 24, lw = sw < 600 ? 104 : 170;
  // sığmayan etiket çizilmez
  cols.forEach((c, r) => { const gap = sw < 600 ? 31 : 40, tp = r ? Math.max(48, Math.min(60, sh * .2)) : S.src !== 'demo' && !S.ar ? top : Math.min(60, sh * .2), sig = Math.max(1, Math.floor((bot - tp) / gap) + 1); while (c.length > sig) c.splice(Math.floor(c.length / 2), 1); c.sort((a, b) => a.y - b.y); let y = -1e9; for (const p of c) { p.ly = Math.max(y + gap, Math.max(tp, p.y)); y = p.ly; } let over = y - bot; if (over > 0) { let m = bot; for (const p of [...c].reverse()) { p.ly = Math.min(p.ly, m); m = p.ly - gap; } }
    for (const p of c) { const s = box.children[n] || box.appendChild(el('span')), d = w.by.get(p.id), name = kisa(p.n ? p.n : bone() ? d.la.replace(/ \(.*/, '') : d.la.replace(/^Mm?\. /, ''), sw); if (s.textContent !== name) s.textContent = name; s.style.cssText = `width:${lw}px;top:${p.ly - 9}px;` + (r ? `right:14px;text-align:right` : `left:14px`) + (p.c ? `;color:${p.c};font-style:normal;font-weight:700` : ''); s.hidden = false; n++; const x0 = r ? sw - 14 - Math.min(lw, name.length * (sw < 600 ? 6.4 : 7.4)) - 6 : 14 + Math.min(lw, name.length * (sw < 600 ? 6.4 : 7.4)) + 6; path += `<path d="M${x0} ${p.ly}L${p.x.toFixed(1)} ${p.y.toFixed(1)}"/><circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="3"/>`; } });
  for (let i = n; i < box.children.length; i++) box.children[i].hidden = true; svg.innerHTML = path;
}

/* ---------- bilgi paneli ---------- */
let ui = {}; const dar = matchMedia('(max-width:860px)'), stacked = () => dar.matches;
function info() {
  const box = $('info'), w = world(), s = [...sel()]; if (!sel().has(S.act)) S.act = s.at(-1) || null; box.replaceChildren(); box.scrollTop = 0; if (S.quiz || pln() || egz()) $('yan').scrollTop = 0; document.body.classList.toggle('sinav', !!S.quiz); ui = {};
  if (S.quiz) { if (!stacked()) box.append(el('h2', { textContent: S.quiz.card ? L('Ezber kartları', 'Flashcards') : L('Tanıma testi', 'Quiz') }), el('p', { textContent: S.quiz.card ? '' + (egz() ? L('Egzersizin adını, agonistini ve antagonistini içinizden söyleyin, sonra kartı çevirin.', 'Say the name of the exercise, its agonist and its antagonist to yourself, then turn the card.') : pln() ? L('Hareketin adını, düzlemini ve eksenini içinizden söyleyin, sonra kartı çevirin.', 'Say the name of the movement, its plane and its axis to yourself, then turn the card.') : L('Parlayan yapının adını içinizden söyleyin, sonra kartı çevirin.', 'Say the name of the glowing structure to yourself, then turn the card.')) + L(' “Biliyorum” dedikleriniz desteden çıkar, diğerleri yeniden sorulur.', ' Cards you mark “I know it” leave the deck; the others come back.') : L('Soruyu aşağıda yanıtlayın. Modeli sürükleyerek döndürebilirsiniz.', 'Answer the question below. Drag the model to turn it.') })); return; }
  if (egz()) return infoE(box, w.by.get(S.act));
  if (pln()) return infoP(box, w.by.get(S.act));
  if (!S.act && bone()) { box.append(el('h2', { textContent: S.mode === 'hand' ? L('Bir el kemiği seçin', 'Choose a hand bone') : L('İskeletten bir kemik seçin', 'Choose a bone from the skeleton') }), el('p', { textContent: L('Kemiğe dokunun ya da listeden seçin. Adlarını çalışmak için “Ezberle”, kendinizi denemek için “Tanıma testi” düğmesini kullanın.', 'Tap a bone or choose one from the list. Use “Flashcards” to study the names and “Quiz” to test yourself.') + (S.mode === 'body' ? L(' El kemiklerini tek tek öğrenmek için El bölümüne geçin.', ' Switch to Hand to learn the hand bones one by one.') : '') })); return; }
  if (!S.act) { box.append(el('h2', { textContent: S.mode === 'hand' ? L('Bir el kası seçin', 'Choose a hand muscle') : L('Bir vücut kası seçin', 'Choose a body muscle') }), el('p', { textContent: S.mode === 'hand' ? L('Modelde bir kasa dokunun ya da listeden seçin. Kamera açıkken elinizi oynatın, kas sizinle birlikte hareket eder.', 'Tap a muscle on the model or choose one from the list. With the camera on, move your hand and the muscle moves with you.') : L('Modelde bir kasa dokunun ya da listeden seçin. Kamera açıkken 2–3 metre geri çekilin, vücudunuz kadraja sığsın.', 'Tap a muscle on the model or choose one from the list. With the camera on, step back 2–3 metres so your whole body is in view.') })); return; }
  if (s.length > 1) box.append(el('div', { className: 'chips' }, ...s.map(i => { const b = el('button', { textContent: w.by.get(i).tr, onclick: () => { S.act = i; info(); } }); b.setAttribute('aria-pressed', i === S.act); return b; })));
  const d = w.by.get(S.act); box.append(el('h2', { textContent: d.tr }), el('p', { className: 'la', textContent: d.ara ? d.g : d.la }), el('p', { textContent: d.f, style: 'margin:0' }), el('p', { className: 'try', textContent: (bone() ? L('Bulun: ', 'Find it: ') : L('Deneyin: ', 'Try it: ')) + d.d }));
  if (bone()) { const dl = el('dl'); for (const [k, v] of [[L('Tür', 'Type'), d.tip], [L('Komşuları', 'Joins'), d.e], [L('İşaretler', 'Landmarks'), d.i], [L('İpucu', 'Memory tip'), d.ip]]) if (v) dl.append(el('dt', { textContent: k }), el('dd', { textContent: v })); box.append(dl); return; }
  if (d.t) {
    ui.rows = (S.mode === 'hand' ? [['R', L('El', 'Hand')]] : [['R', L('Sağ', 'Right')], ['L', L('Sol', 'Left')]]).map(([k, n]) => { const i = el('i'), st = el('span', { className: 'st' }); box.append(el('div', { className: 'm' }, el('b', { textContent: n }), el('div', { className: 'track' }, i), st)); return { k, i, st }; });
    box.append(el('div', { className: 'ends' }, el('span', { textContent: L('uzun', 'long') }), el('span', { textContent: L('kısa', 'short') }))); ui.hist = el('canvas', { id: 'hist' }); ui.ang = el('p', { className: 'ang' }); box.append(ui.hist, ui.ang);
    if (d.q) box.append(el('p', { className: 'ang', textContent: L('Bu kas için ölçüm kabadır: tek kamera ilgili hareketi tam göremez.', 'The measurement for this muscle is rough: a single camera cannot fully see the movement.') }));
  } else box.append(el('p', { className: 'ang', textContent: L('Bu kasın boyu tek kamerayla güvenilir tahmin edilemez, bu yüzden ölçüm gösterilmez.', 'The length of this muscle cannot be estimated reliably with a single camera, so no measurement is shown.') }));
  const dl = el('dl'); for (const [k, v] of [[L('Başlangıç', 'Origin'), d.o], [L('Sonlanma', 'Insertion'), d.i], [L('Sinir', 'Nerve'), d.n]]) dl.append(el('dt', { textContent: k }), el('dd', { textContent: v })); box.append(dl);
}
const names = a => a.map(i => W.body.L.kas.by.get(i).tr).join(', ');
function infoP(box, d) {
  const dot = k => { const i = el('i', { className: 'dot' }); i.style.background = PL[k].renk; return i; }, row = (dl, k, v) => v && dl.append(el('dt', { textContent: k }), el('dd', { textContent: v }));
  if (!d) { box.append(el('h2', { textContent: L('3 düzlem, 3 eksen', '3 planes, 3 axes') }), el('p', { textContent: L('Her hareket bir düzlem içinde ve o düzleme dik bir eksen çevresinde olur. Aşağıdan bir hareket seçin.', 'Every movement happens in a plane and around an axis perpendicular to that plane. Choose a movement below.') })); for (const k in PL) box.append(el('p', { className: 'pl' }, dot(k), el('span', {}, el('b', { textContent: PL[k].ad }), `${L(' ve ', ' and ')}${PL[k].ek.toLowerCase()}: ${PL[k].hr}.`))); box.append(el('p', { className: 'try', textContent: L('Kamerayı açıp hareket edin: uygulama hangi düzlemde hareket ettiğinizi söyler.', 'Turn on the camera and move: the app tells you which plane you are moving in.') })); return; }
  box.append(el('h2', { textContent: d.tr }), el('p', { className: 'la pl' }, dot(d.pl), el('span', { textContent: d.la })), el('p', { textContent: d.f, style: 'margin:0' }));
  if (!d.m) { const dl = el('dl'); row(dl, L('Hareketler', 'Movements'), MOVES.filter(m => m.m && m.pl === d.pl).map(m => m.eklem + ': ' + lc(m.A + ', ' + m.B)).join('; ')); row(dl, L('Örnekler', 'Examples'), d.ex); row(dl, L('Bakış', 'View'), d.gor); box.append(dl); return; }
  ui.dir = ['A', 'B'].map(k => { const b = el('div', { className: 'yon' }, el('b', { textContent: d[k] }), el('span', { textContent: d['ex' + k] })); box.append(b); return b; }); ui.deg = el('p', { className: 'ang' }); box.append(ui.deg);
  const dl = el('dl'); row(dl, L('Eklem', 'Joint'), `${d.eklem}: ${lc(d.dof[0]) + d.dof.slice(1)}`); row(dl, L('Genişlik', 'Range'), d.rom); row(dl, d.A, d.mAd ? `${d.mAd} (${names(d.mA)})` : names(d.mA)); row(dl, d.B, d.mBd ? `${d.mBd} (${names(d.mB)})` : names(d.mB)); box.append(dl, el('p', { className: 'ang', textContent: L('Kaslar hareketi başlatan başlıca kaslardır. Yer çekimiyle dönüşte aynı kaslar uzayarak frenler.', 'These are the main muscles that start the movement. When gravity brings the limb back, the same muscles brake by lengthening.') }));
}
const YN = s => s === 'R' ? L(' (sağ)', ' (right)') : s === 'L' ? L(' (sol)', ' (left)') : '', muscles = a => a.map(i => { const [id, s] = i.split('.'); return W.body.L.kas.by.get(id).tr + YN(s); }).join(', ');
const cite = k => { const [t, u] = REF[k]; return [(EN ? EN.ref(t) : t) + ' ', el('a', { href: link(u), target: '_blank', rel: 'noopener', textContent: /^10/.test(u) ? 'DOI' : /^pm/.test(u) ? 'PubMed' : L('Kitabı aç', 'Open the book') })]; };
const DEFS = () => EN ? { ag: 'The main muscle that produces the movement. It shortens on the lift and brakes the weight by lengthening on the way down.', sn: 'A muscle that helps the agonist in the same movement.', an: 'A muscle that works in the opposite direction to the agonist. It is not switched off: it can co-contract at a low level to protect the joint.', st: 'A muscle that holds still a joint that should not move; textbooks count it as a type of synergist (fixator).' }
  : { ag: 'Hareketi yaptıran ana kas. Kaldırırken kısalır, indirirken uzayarak ağırlığı frenler.', sn: 'Agoniste aynı harekette yardım eden kas.', an: 'Agonistin tersi yönde çalışan kas. Gevşek kalmaz: eklemi korumak için düşük düzeyde birlikte kasılabilir.', st: 'Hareket etmemesi gereken eklemi yerinde tutan kas; kitaplarda sinerjistin bir türü (fiksatör) sayılır.' };
function infoE(box, d) {
  const dot = r => { const i = el('i', { className: 'dot' }); i.style.background = ROL[r][1]; return i; };
  if (!d) { box.append(el('h2', { textContent: L('Bir egzersiz seçin', 'Choose an exercise') }), el('p', { textContent: L(`${new Set(EX.map(x => x.g)).size} kas grubunda ${EX.length} egzersiz var. Model hareketi yaparken kaslar görevine göre renklenir.`, `There are ${EX.length} exercises in ${new Set(EX.map(x => x.g)).size} muscle groups. As the model moves, the muscles are coloured by their role.`) })); for (const r of ['ag', 'sn', 'an', 'st']) box.append(el('p', { className: 'pl' }, dot(r), el('span', {}, el('b', { textContent: ROL[r][0] + ': ' }), DEFS()[r])));
    box.append(el('p', { className: 'ang' }, L('Tanımlar: ', 'Definitions: '), ...cite('openstax'), L('; birlikte kasılma: ', '; co-contraction: '), ...cite('remaud')), el('details', {}, el('summary', { textContent: `${L('Kaynaklar', 'References')} (${Object.keys(REF).length})` }), el('ol', {}, ...Object.keys(REF).map(k => el('li', {}, ...cite(k)))))); return; }
  box.append(el('h2', { textContent: d.tr }), el('p', { className: 'la', textContent: d.la ? `${d.la}. ${d.eq}` : d.eq }), el('p', { textContent: d.f, style: 'margin:0' })); ui.faz = el('p', { className: 'try' }); box.append(ui.faz);
  for (const r of ['ag', 'sn', 'an', 'st']) if (d[r].length) { const b = el('button', { className: 'rol', onclick: () => { S.rolOff.has(r) ? S.rolOff.delete(r) : S.rolOff.add(r); b.setAttribute('aria-pressed', !S.rolOff.has(r)); } }, dot(r), el('span', {}, el('b', { textContent: ROL[r][0] }), muscles(d[r]))); b.setAttribute('aria-pressed', !S.rolOff.has(r)); b.title = L('Göster ya da gizle', 'Show or hide'); box.append(b); }
  if (d.not) box.append(el('p', { textContent: d.not }));
  const k = el('div', { className: 'kanit' }); if (d.k) { k.append(el('b', { textContent: L('Araştırma ne buldu?', 'What did the research find?') })); for (const [r, t] of d.k) k.append(el('p', {}, t + ' ', el('small', {}, ...cite(r)))); }
  k.append(el('p', { className: 'ang' }, d.k ? L('Çalışmanın ölçmediği kasların rolü, kasın eklemdeki işlevinden çıkarıldı. ', 'Roles of muscles the study did not measure are inferred from their action at the joint. ') : L('Bu egzersiz için özel bir çalışma eklenmedi. Roller, kasların eklemdeki işlevinden çıkarıldı. ', 'No specific study has been added for this exercise. Roles are inferred from each muscle’s action at the joint. '), el('small', {}, ...cite('openstax')))); box.append(k);
}
function metersE() { const d = world().by.get(S.act); if (!ui.faz || !d) return; ui.faz.hidden = S.src !== 'demo'; const t = d.iso ? L('Sabit duruş: ', 'Static hold: ') + d.iso : S.dd < 0 ? L('Dönüş evresi (eksantrik): agonist uzarken frenler.', 'Return phase (eccentric): the agonist brakes while lengthening.') : L('Asıl hareket (konsantrik): agonist kısalır.', 'Main movement (concentric): the agonist shortens.'); if (ui.faz.textContent !== t) ui.faz.textContent = t; }
function metersP() { // yön ve açı
  const d = world().by.get(S.act); if (!ui.dir || !d?.m) return; let v, dir = 0; const live = S.src !== 'demo';
  if (!live) { v = S.dv; dir = S.dd; } else if (d.live && S.seen && world().res) { const A = world().res, h = S.lh || [], g = s => A[s][d.live]; const mvd = s => Math.abs((h[0]?.[s][d.live] ?? g(s)) - g(s)), r = mvd('R'), l = mvd('L'), one = d.tek || (Math.max(r, l) > 10 && Math.abs(r - l) > 4 ? r > l ? 'R' : 'L' : S.ds || 'R'); /* hareketsizken taraf değişmesin */ v = g(one); const e = v - (h[0]?.[one][d.live] ?? v); dir = Math.abs(e) > 6 ? Math.sign(e) : 0; if (!d.tek) S.ds = one; }
  ui.dir[0].classList.toggle('on', dir > 0); ui.dir[1].classList.toggle('on', dir < 0);
  const z = v === undefined ? 0 : Math.round(v - (d.notr || 0)), t = live && !d.live ? L('Bu hareketi tek kamera güvenilir ölçemez. Kamerayı durdurup örneği izleyin.', 'A single camera cannot measure this movement reliably. Stop the camera and watch the example.') : v === undefined ? L('Kameranın karşısına geçin.', 'Stand in front of the camera.') : `${L('Şu an', 'Now')}: ${Math.abs(z)}°${Math.abs(z) < 3 ? L(' (başlangıç duruşu)', ' (starting position)') : ' ' + lc(d[z > 0 ? 'A' : 'B'])}${live && !d.tek ? S.ds === 'L' ? L(', sol taraf', ', left side') : L(', sağ taraf', ', right side') : ''}`; if (ui.deg.textContent !== t) ui.deg.textContent = t;
}
function feel(res, t) { // kamerada son yarım saniyenin baskın hareketi
  if (!pln() || S.src === 'demo') { S.det = null; S.lh = []; return; } if (!S.seen || t - (S.ft ?? t) > .5) S.t0 = t; S.ft = t; S.t0 ??= t; if (t - S.t0 < 2) { S.lh = []; S.det = null; return; } /* süzgeçler otursun */ const c = o => ({ ...o }), h = S.lh ||= []; h.push({ t, R: c(res.R), L: c(res.L) }); while (h.length && t - h[0].t > .55) h.shift(); if (S.act || S.quiz) { S.det = null; return; }
  const d = detect(h, res.ok); if (d && (!S.det || d.id === S.det.id || t - S.det.t > .8 || d.x > S.det.x * 1.5)) S.det = { ...d, t }; else if (S.det && t - S.det.t > 2.5) S.det = null;
}
function meters(t) {
  if (egz()) return metersE(); if (pln()) return metersP();
  if (!ui.rows) return; const w = world(), d = w.by.get(S.act); const vs = [];
  for (const r of ui.rows) { const v = w.val[S.act + r.k]; if (!v) continue; const ok = v.ok && (S.src === 'demo' || S.seen); vs.push([v, r.k]); r.i.style.width = ok ? Math.round(v.x * 100) + '%' : '0'; const s = !ok ? L('Görünmüyor', 'Not visible') : v.v > .07 ? L('Kısalıyor', 'Shortening') : v.v < -.07 ? L('Uzuyor', 'Lengthening') : L('Sabit', 'Steady'); if (r.st.textContent !== s) r.st.textContent = s; }
  if (w.res) { const ks = Object.keys(d.t), f = (A, k) => k === 'opp' ? L('%', '') + Math.round(A[k]) + L('', '%') : Math.round(A[k]) + '°'; ui.ang.textContent = ks.map(k => (EN ? EN.angle : ANGLE)[k] + ': ' + (S.mode === 'hand' ? f(w.res, k) : L('sağ ', 'right ') + f(w.res.R, k) + L(', sol ', ', left ') + f(w.res.L, k))).join('; '); }
  const c = ui.hist, dp = Math.min(devicePixelRatio, 2), W_ = c.clientWidth, H = c.clientHeight; if (!W_) return; if (c.width !== Math.round(W_ * dp)) { c.width = W_ * dp; c.height = H * dp; } const g = c.getContext('2d'); g.setTransform(dp, 0, 0, dp, 0, 0); g.clearRect(0, 0, W_, H); g.fillStyle = '#b5cfc9'; g.font = '13px "Alegreya Sans",sans-serif'; g.fillText(S.mode === 'hand' ? L('Son 8 saniye', 'Last 8 seconds') : L('Son 8 saniye (kırmızı sağ, bej sol)', 'Last 8 seconds (red right, beige left)'), 0, H - 2); g.strokeStyle = '#2b625e'; g.strokeRect(.5, .5, W_ - 1, H - 20);
  for (const [v, k] of vs.reverse()) { g.strokeStyle = k === 'L' ? '#ffd9a0' : '#f0453a'; g.lineWidth = 2.5; g.beginPath(); let up = true; for (const [a, x] of v.h) { if (x === null) { up = true; continue; } const X = W_ * (1 - (t - a) / 8), Y = 4 + (H - 27) * (1 - x); up ? g.moveTo(X, Y) : g.lineTo(X, Y); up = false; } g.stroke(); }
}
function list() {
  const box = $('list'), w = world(), norm = s => s.toLocaleLowerCase('tr').replace(/[ıi̇]/g, 'i').normalize('NFD').replace(/[\u0300-\u036f]/g, ''), q = norm($('q').value.trim()), g = new Map(); box.replaceChildren();
  if (egz()) { const gs = [...new Set(EX.map(d => d.g))]; if (!gs.includes(S.grp)) S.grp = w.by.get(S.act)?.g || gs[0]; const g = el('select', { id: 'grup', ariaLabel: L('Kas grubu', 'Muscle group'), onchange: e => { S.grp = e.target.value; $('q').value = ''; list(); save(); } }, ...gs.map(n => el('option', { value: n, textContent: `${n}: ${EX.filter(d => d.g === n).length} ${L('egzersiz', 'exercises')}` }))); g.value = S.grp; if (!q) box.append(g); }
  for (const d of w.data) if (egz() && !q && d.g !== S.grp) continue; else if (!q || norm(d.la + ' ' + d.tr + ' ' + d.g + ' ' + (d.ara || '') + ' ' + (d.ara2 || '')).includes(q)) { if (!g.has(d.g)) g.set(d.g, []); g.get(d.g).push(d); }
  for (const [n, ds] of g) { const pk = pln() && ds[0].pl, hepsi = bone() && !S.quiz && ds.length > 1 && ds.every(d => sel().has(d.id)); if (!egz() || q) box.append(el('h3', pk ? { style: 'color:' + PL[pk].renk } : {}, pk ? `${n}, ${PL[pk].ek.toLowerCase()}` : n, ...(bone() && ds.length > 1 ? [el('button', { className: 'grp', textContent: hepsi ? L('Kaldır', 'Clear') : L('Tümünü seç', 'Select all'), ariaLabel: n + (hepsi ? L(': seçimi kaldır', ': clear selection') : L(': tümünü seç', ': select all')), onclick: () => { if (S.quiz) return; for (const d of ds) hepsi ? sel().delete(d.id) : sel().add(d.id); S.act = hepsi ? null : ds[0].id; phase = 0; view(!hepsi && !!ds[0].arka, hepsi ? undefined : ds[0]); list(); info(); save(); } })] : []))); for (const d of ds) { const c = el('input', { type: 'checkbox', checked: sel().has(d.id), id: 'c-' + d.id, onchange: () => pick(d.id, c.checked) }); box.append(el('label', {}, c, el('span', {}, pk && !d.m ? L('Düzlemin kendisi', 'The plane itself') : d.tr, el('small', { textContent: pk ? d.m ? `${d.eklem}: ${lc(d.dof[0]) + d.dof.slice(1)}` : L('Düzlem, eksen ve birleşik örnek', 'Plane, axis and combined example') : d.ara ? '' : d.la })), ...(known.has(key(d.id)) ? [el('b', { className: 'kn', textContent: L('Öğrenildi', 'Learned') })] : []))); } }
  if (!g.size) box.append(el('p', { textContent: egz() ? L('Bu adla egzersiz bulunamadı.', 'No exercise found with this name.') : pln() ? L('Bu adla hareket bulunamadı.', 'No movement found with this name.') : bone() ? L('Bu adla kemik bulunamadı.', 'No bone found with this name.') : L('Bu adla kas bulunamadı.', 'No muscle found with this name.') }));
}
const known = new Set(), key = id => S.mode + suf() + ':' + id;
function save() { try { localStorage.setItem('kasaynasi', JSON.stringify({ hand: [...S.sel.hand], body: [...S.sel.body], handB: [...S.sel.handB], bodyB: [...S.sel.bodyB], bodyD: [...S.sel.bodyD], bodyE: [...S.sel.bodyE], grp: EX.find(d => d.g === S.grp)?.g0, layer: S.layer, known: [...known] })); } catch {} }
function pick(id, on) {
  if (S.quiz) return; if ((pln() || egz()) && on) { sel().clear(); for (const c of $('list').querySelectorAll('input')) c.checked = false; } on ? sel().add(id) : sel().delete(id); if (on) { S.act = id; phase = 0; const d = world().by.get(id); if (bone() || pln() || egz() || S.mode === 'body') view(!!d.arka, d); else if (S.src === 'demo') view(!!d.arka); }
  const c = $('c-' + id); if (c) c.checked = on; info(); save();
}
const OFF = { curl: -.75, hammer: -.75, front: -.6, ext: .7, squat: -.75, kick: -1, knee: -.9, legcurl: .8, calf: .6, dorsi: -.6, rot: 0, fly: -.3 };
function view(back, d) { S.yaw = (back ? Math.PI : 0) + (S.mode === 'body' && S.src === 'demo' && d ? OFF[d.demo] || 0 : 0); S.pitch = 0; if (!d && pln() && S.src === 'demo') { S.yaw += -.6; S.pitch = -.25; } if ((bone() || pln() || egz()) && d && S.src === 'demo') { if (d.y !== undefined) S.yaw = d.y; S.pitch = d.p ?? d.pt ?? (egz() ? -.1 : 0); } $('turn').textContent = Math.cos(S.yaw) < 0 ? L('Önünü çevir', 'Show front') : L('Arkasını çevir', 'Show back'); }

/* ---------- gösterim, takip ---------- */
let phase = 0, tr = {}, vision, stream, lastV = -1, busy = false;
function demo(t, dt) {
  const w = world(), d = w.by.get(S.quiz ? [...S.quiz.show || []][0] : S.act), n = d?.demo || (S.mode === 'hand' ? 'fist' : 'squat'); phase += calm ? 0 : dt; const k = calm ? .5 : .5 - .5 * Math.cos(phase * 1.7);
  if (egz() && S.mode === 'body') { S.dd = calm ? 0 : Math.sign(Math.sin(phase * 1.7)); if (d) return exDemo(d, window.__k ?? k); S.lastEx = null; return w.rig.solve(bodyPoints(w.rig, { el: 14, pron: 20, elb: 8, hipA: 4 }), Array(33).fill(1), false); }
  if (pln() && S.mode === 'body') { const base = { el: 12, elb: 6, pron: 5, hipA: 4 }, ok = Array(33).fill(1); if (!d) { S.dv = undefined; S.dd = 0; return w.rig.solve(bodyPoints(w.rig, base), ok, false); }
    const v = d.r[0] + (d.r[1] - d.r[0]) * k; S.dv = v; S.dd = calm ? 0 : Math.sign(Math.sin(phase * 1.7)); const o = w.rig.solve(bodyPoints(w.rig, { ...base, ...d.pose(v) }), ok, false);
    if (d.post) { const [bs, ax, sg] = d.post, c = jointAt(d, V3()), T = new THREE.Matrix4().makeTranslation(c.x, c.y, c.z).multiply(new THREE.Matrix4().makeRotationAxis(V3(ax === 'x' ? 1 : 0, ax === 'y' ? 1 : 0, ax === 'z' ? 1 : 0), sg * v * Math.PI / 180)).multiply(new THREE.Matrix4().makeTranslation(-c.x, -c.y, -c.z)); for (const b of bs) w.rig.mats[b].premultiply(T); } return o; }
  if (bone()) { w.group.scale.x = 1; return S.mode === 'hand' ? w.rig.solve(handPoints(w.rig, { yaw: -8, sp: 9, m: 5, pi: 8, d: 5, tr: 46 }), false) : w.rig.solve(bodyPoints(w.rig, { el: 14, pron: 20, elb: 8, hipA: 4 }), Array(33).fill(1), false); }
  if (S.mode === 'hand') { const p = HDEMO[n](k); w.group.scale.x = 1; return w.rig.solve(handPoints(w.rig, { yaw: -14, pitch: -6, ...p }), false); }
  return w.rig.solve(bodyPoints(w.rig, { el: 14, pron: 60, hipA: 4, ...BDEMO[n](k) }), Array(33).fill(1), false);
}
async function tracker(mode) {
  if (tr[mode]) return tr[mode]; vision ||= await import('./lib/vision_bundle.mjs'); const f = mode === 'hand' ? 'hand_landmarker' : 'pose_landmarker_full', buf = await bytes(new URL(`./model/${f}.task`, import.meta.url), n => status(L('Takip modeli yükleniyor: ', 'Loading tracking model: ') + `${(n / 1e6).toFixed(1)} / ${mode === 'hand' ? '7.8' : '9.4'} MB`)); status(L('Takip hazırlanıyor', 'Preparing tracking'));
  const files = { wasmLoaderPath: new URL('./lib/vision_wasm_internal.js', import.meta.url).href, wasmBinaryPath: new URL('./lib/vision_wasm_internal.wasm', import.meta.url).href }, C = mode === 'hand' ? vision.HandLandmarker : vision.PoseLandmarker;
  const opt = g => ({ baseOptions: { modelAssetBuffer: buf.slice(), delegate: g }, runningMode: 'VIDEO', ...(mode === 'hand' ? { numHands: 1, minHandDetectionConfidence: .4, minTrackingConfidence: .4 } : { numPoses: 1 }) }); const forced = new URLSearchParams(location.search).get('cpu');
  try { if (forced) throw 0; tr[mode] = await C.createFromOptions(files, opt('GPU')); } catch { tr[mode] = await C.createFromOptions(files, opt('CPU')); } return tr[mode];
}
function track(t) {
  const m = tr[S.mode], w = world(); if (!m || video.readyState < 2 || video.currentTime === lastV) return null; lastV = video.currentTime; const r = m.detectForVideo(video, performance.now()), L = r.landmarks?.[0]; if (!L) { S.miss = (S.miss || 0) + 1; if (S.miss > 8) S.seen = false; return null; } S.miss = 0;
  const vw = video.videoWidth, vh = video.videoHeight, src = S.ar ? L.map(p => V3(p.x * vw, -p.y * vh, -p.z * vw)) : r.worldLandmarks[0].map(p => V3(p.x * 1000, -p.y * 1000, -p.z * 1000)), tag = S.ar ? 'ar' : 'w', fresh = !S.seen;
  if (w.tag !== tag || !S.seen) { w.sm.x = null; w.tag = tag; } S.seen = true;
  if (S.mode === 'hand') { // Aynalanmamış görüntüde etiket gerçek eli verir. Tek karelik yanlış etiketler eli çevirmesin diye oylama yapılır.
    const h = (r.handedness || r.handednesses)[0][0]; const vote = (h.categoryName === 'Left' ? 1 : -1) * (h.score - .4); if (fresh) w.hv = vote * 20; w.hv = Math.max(-12, Math.min(12, w.hv + vote)); let left = S.left; if (S.side !== 'auto') left = S.side === 'L'; else if (fresh || Math.abs(w.hv) > 4) left = w.hv > 0; if (left !== S.left) { S.left = left; w.sm.x = null; } if ((h.categoryName === 'Left') !== left) for (const p of src) p.z *= -1; /* yanlış el varsayımında derinlik ters okunur */ const P = w.sm.run(src, t, S.ar ? vw * .15 : 90); if (left) for (const p of P) p.x *= -1; w.group.scale.x = left ? -1 : 1; return w.rig.solve(P, S.ar); }
  w.td ||= new Tidy(); if (w.sm.x === null) w.td.reset(); const a = w.td.run(src, L, vw, vh, t), res = w.rig.solve(w.sm.run(a.P, t, S.ar ? vh * .3 : 500), a.vis, S.ar); if (!S.ar) return res;
  w.rigA ||= new BodyRig(w.meta.joints, w.meta.midx); w.smA ||= new Smooth(1.3, 4); w.tdA ||= new Tidy(); if (fresh) { w.smA.x = null; w.tdA.reset(); } const b = w.tdA.run(r.worldLandmarks[0].map(p => V3(p.x * 1000, -p.y * 1000, -p.z * 1000)), L, vw, vh, t); // çizim görüntüye oturur, açılar 3B noktalardan gelir
  return w.rigA.solve(w.smA.run(b.P, t, 500), b.vis, false);
}
const status = s => { if ($('status').textContent !== s) $('status').textContent = s; };
function statusNow() {
  if (busy) return; if (S.src === 'demo') { const d = world().by.get(S.act); return status(S.quiz ? (S.quiz.card ? L('Ezber kartları', 'Flashcards') : L('Tanıma testi', 'Quiz')) : egz() ? d ? d.tr : L('Listeden bir egzersiz seçin', 'Choose an exercise from the list') : pln() ? d?.m ? `${d.eklem}: ${lc(S.dd < 0 ? d.B : d.A)}` : d ? d.tr : L('3 düzlem ve 3 eksen', '3 planes and 3 axes') : bone() ? d ? d.tr : L('İskelet', 'Skeleton') : d?.demo ? L('Örnek hareket: ', 'Example movement: ') + d.tr : L('Örnek hareket', 'Example movement')); }
  if (pln() && S.seen && !S.act) { const m = S.det && world().by.get(S.det.id); return status(m ? `${PL[m.pl].ad}: ${{ R: L('sağ ', 'right '), L: L('sol ', 'left ') }[S.det.side] || ''}${lc(m.eklem)}, ${lc(m[S.det.dir])}` : L('Hareket edin, düzlemi söyleyeyim', 'Move and I will name the plane')); }
  status(S.seen ? (S.mode === 'hand' ? (S.left ? L('Sol el izleniyor', 'Tracking left hand') : L('Sağ el izleniyor', 'Tracking right hand')) : world().res?.ok?.trunk > .5 ? L('Vücut izleniyor', 'Tracking body') : L('Vücut kısmen görünüyor, biraz geri çekilin', 'Body partly in view, step back a little')) : S.mode === 'hand' ? L('Elinizi kameraya gösterin', 'Show your hand to the camera') : L('Kameranın karşısına geçin', 'Stand in front of the camera'));
}
const flag = v => { try { v ? sessionStorage.setItem('kasaynasi-izin', v + ' ' + Date.now()) : sessionStorage.removeItem('kasaynasi-izin'); } catch {} };
async function start(kind, file) {
  stop(); busy = true; $('cam').textContent = L('Durdur', 'Stop');
  try {
    if (kind === 'cam') { if (!navigator.mediaDevices?.getUserMedia) throw { name: 'NotFoundError' }; status(L('Kamera izni bekleniyor', 'Waiting for camera permission')); flag(S.mode); stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: S.facing, width: { ideal: 1280 }, height: { ideal: 720 } } }); flag(null); video.srcObject = stream; const fm = stream.getVideoTracks()[0].getSettings().facingMode; S.mirror = fm ? fm === 'user' : S.facing === 'user'; }
    else { video.srcObject = null; video.src = URL.createObjectURL(file); video.loop = true; }
    await video.play(); S.src = kind; S.seen = false; lastV = -1; view(false); await tracker(S.mode); busy = false; $('ar').hidden = false; $('side').hidden = S.mode !== 'hand'; $('flipcam').hidden = kind !== 'cam';
  } catch (e) { console.warn(e); stop(); busy = true; status(e.name === 'NotAllowedError' ? L('Kamera izni verilmedi. Tarayıcı ayarından izin verin ya da video yükleyin.', 'Camera access was denied. Allow it in your browser settings or upload a video.') : e.name === 'NotFoundError' ? L('Kamera bulunamadı. Bir video yükleyebilirsiniz.', 'No camera found. You can upload a video.') : e.name === 'NotReadableError' ? L('Kamera başka bir uygulamada açık. Onu kapatıp yeniden deneyin.', 'The camera is in use by another app. Close it and try again.') : kind === 'file' ? L('Bu video açılamadı. MP4 biçiminde deneyin.', 'This video could not be opened. Try an MP4 file.') : L('Takip başlatılamadı. Sayfayı yenileyip yeniden deneyin.', 'Tracking could not start. Reload the page and try again.')); setTimeout(() => { busy = false; }, 7000); }
}
function stop() { stream?.getTracks().forEach(t => t.stop()); stream = null; video.pause(); if (video.src) URL.revokeObjectURL(video.src); video.removeAttribute('src'); video.srcObject = null; S.src = 'demo'; S.ar = false; S.seen = false; $('turn').hidden = false; $('ar').setAttribute('aria-pressed', false); $('ar').hidden = $('flipcam').hidden = $('side').hidden = true; $('cam').textContent = L('Kamerayı aç', 'Open camera'); busy = false; }
let modeN = 0;
async function mode(m) { // art arda basılırsa yalnızca son istek geçerlidir
  const my = ++modeN; busy = true; try { const w = await loadWorld(m); if (my !== modeN) return; if (S.src !== 'demo') await tracker(m); if (my !== modeN) return; if (S.quiz) endQuiz(); for (const k in W) W[k].group.visible = k === m; S.mode = m; S.act = null; S.seen = false; S.zoom = 1; first = true; phase = 0; view(false); w.sm.x = null; for (const k of ['hand', 'body']) $('m-' + k).setAttribute('aria-pressed', k === m); $('q').value = ''; $('side').hidden = S.src === 'demo' || m !== 'hand'; list(); info(); if (pln() || egz()) { const d = w.by.get(S.act); if (d) view(false, d); } busy = false; } catch (e) { console.error(e); status(L('Model yüklenemedi. Sayfayı yenileyin.', 'The model could not be loaded. Reload the page.')); }
}

/* ---------- tanıma testi ---------- */
const TAP = { hand: ['apb', 'adp', 'adm', 'di'], body: ['pecmaj', 'delt_a', 'delt_m', 'bic', 'tri', 'rectab', 'extob', 'recfem', 'vlat', 'vmed', 'gmax', 'gastro', 'tibant', 'trap', 'lat'] };
const qb = $('quizbox'), rnd = a => a[Math.floor(Math.random() * a.length)];
function ask() {
  if (pln()) return askP(); if (egz()) return askE();
  const w = world(), q = S.quiz, tap = q.n % 3 === 2, pool = tap ? w.data.filter(d => bone() ? !/^(sfenoid|etmoid|lakrimal|palatin|konka|vomer|disk|aksis|c[3-6]|t([2-9]|1[01])|l[2-4])$/.test(d.id) : TAP[S.mode].includes(d.id)) : w.data; let d; do d = rnd(pool); while (d.id === q.last); q.last = d.id; q.n++; q.d = d; q.tap = tap; q.done = false; q.show = tap ? null : new Set([d.id]); phase = 0; view(tap ? false : !!d.arka, tap ? null : d);
  const same = w.data.filter(x => x !== d && x.g === d.g), rest = w.data.filter(x => x !== d && x.g !== d.g), opts = [d]; while (opts.length < 4) { const src = same.length && opts.length < 3 ? same : rest; opts.push(...src.splice(Math.floor(Math.random() * src.length), 1)); } opts.sort(() => Math.random() - .5);
  const box = qb; box.replaceChildren(el('p', { textContent: tap ? L('Modelde bulun ve dokunun: ', 'Find and tap on the model: ') + d.tr : bone() ? L('Parlayan kemik hangisi?', 'Which bone is glowing?') : L('Parlayan kas hangisi?', 'Which muscle is glowing?') }), el('div', {}, ...(tap ? [] : opts.map(o => el('button', { textContent: o.tr, onclick: e => answer(o, e.target) })))), el('div', { style: 'margin-top:8px' }, el('button', { className: 'aux', textContent: L('Geç', 'Skip'), onclick: ask }), el('button', { className: 'aux', textContent: L('Testi bitir', 'End quiz'), onclick: endQuiz }), el('span', { style: 'align-self:center;margin-left:auto', textContent: `${L('Doğru', 'Correct')}: ${q.ok} / ${q.tot}` })));
}
const AXQ = () => Object.keys(PL).map(k => ({ pl: k, tr: PL[k].ek, f: (PL[k].ek2 + '. ' + L(PL[k].ad + 'e diktir.', 'It is perpendicular to the ' + PL[k].ad.toLowerCase() + '.')).replace(/^./, c => EN ? c.toUpperCase() : c.toLocaleUpperCase('tr')) }));
function askP() { // sırayla ad, düzlem, eksen sorulur
  const w = world(), q = S.quiz, all = w.data.filter(d => d.m); let m; do m = rnd(all); while (m.id === q.last); q.last = m.id; const t = q.n++ % 3; q.tap = false; q.keep = true; q.done = false; q.show = new Set([m.id]); phase = 0; view(false, m);
  const three = t === 1 ? w.data.filter(d => !d.m) : AXQ(), near = mix(all.filter(x => x !== m && x.eklem === m.eklem)).slice(0, 2), opts = t ? three : mix([m, ...near, ...mix(all.filter(x => x !== m && !near.includes(x))).slice(0, 3 - near.length)]); q.d = t ? three.find(x => x.pl === m.pl) : m;
  qb.replaceChildren(el('p', { textContent: t === 0 ? L('Bu hareketin adı ne?', 'What is this movement called?') : EN ? `${m.tr}: ${t === 1 ? 'in which plane?' : 'around which axis?'}` : `${m.tr} ${t === 1 ? 'hangi düzlemde olur?' : 'hangi eksen çevresinde olur?'}` }), el('div', {}, ...opts.map(o => el('button', { textContent: o.tr, onclick: e => answer(o, e.target) }))), el('div', { style: 'margin-top:8px' }, el('button', { className: 'aux', textContent: L('Geç', 'Skip'), onclick: ask }), el('button', { className: 'aux', textContent: L('Testi bitir', 'End quiz'), onclick: endQuiz }), el('span', { style: 'align-self:center;margin-left:auto', textContent: `${L('Doğru', 'Correct')}: ${q.ok} / ${q.tot}` })));
}
function askE() { // sırayla agonist, antagonist, ad sorulur; kaslar yanıttan sonra renklenir
  const w = world(), q = S.quiz, K = W.body.L.kas; let d; do d = rnd(EX); while (d.id === q.last); q.last = d.id; const t = q.n++ % 3; q.tap = false; q.keep = true; q.done = false; q.show = new Set([d.id]); phase = 0; view(false, d);
  const id = i => i.split('.')[0], used = new Set([...d.ag, ...d.sn, ...d.st, ...d.an].map(id)), pick1 = rnd(t ? d.an : d.ag), other = mix((t ? d.ag : d.an).map(id).filter(i => i !== id(pick1) && !(t ? d.an : d.ag).map(id).includes(i))).slice(0, 1).map(i => K.by.get(i)), rest = mix(K.data.filter(m => !used.has(m.id) && !other.includes(m)));
  const opts = t === 2 ? mix([d, ...mix(EX.filter(x => x !== d && x.g === d.g)).slice(0, 2), rnd(EX.filter(x => x.g !== d.g))]) : mix([K.by.get(id(pick1)), ...other, ...rest].slice(0, 4)); q.d = t === 2 ? d : K.by.get(id(pick1));
  qb.replaceChildren(el('p', { textContent: t === 2 ? L('Bu egzersizin adı ne?', 'What is this exercise called?') : EN ? `${d.tr}: which muscle is ${t ? 'an antagonist' : 'an agonist'}?` : `${d.tr}: hangisi ${t ? 'antagonist' : 'agonist'}?` }), el('div', {}, ...opts.map(o => el('button', { textContent: o.tr, onclick: e => answer(o, e.target) }))), el('div', { style: 'margin-top:8px' }, el('button', { className: 'aux', textContent: L('Geç', 'Skip'), onclick: ask }), el('button', { className: 'aux', textContent: L('Testi bitir', 'End quiz'), onclick: endQuiz }), el('span', { style: 'align-self:center;margin-left:auto', textContent: `${L('Doğru', 'Correct')}: ${q.ok} / ${q.tot}` })));
}
function answer(o, b) { const q = S.quiz; if (q.done) return; q.done = true; q.tot++; const ok = o === q.d; if (ok) q.ok++; const bs = [...qb.querySelectorAll('div:nth-of-type(1) button')]; if (b) { b.className = ok ? 'ok' : 'no'; bs.find(x => x.textContent === q.d.tr).className = 'ok'; } if (!q.keep) q.show = new Set([q.d.id]); if (q.tap) view(!!q.d.arka, q.d); qb.firstChild.textContent = (ok ? L('Doğru. ', 'Correct. ') : q.tap ? L(`Bu ${o.tr}. Aranan parlıyor: `, `That is ${o.tr}. The one to find is glowing: `) : L('Yanlış. ', 'Wrong. ')) + `${q.d.tr}: ${q.d.f}`; qb.lastChild.firstChild.textContent = L('Sonraki', 'Next'); qb.lastChild.lastChild.textContent = `${L('Doğru', 'Correct')}: ${q.ok} / ${q.tot}`; }
function endQuiz() { S.quiz = null; qb.hidden = true; qb.remove(); for (const i of ['quiz', 'cards']) $(i).setAttribute('aria-pressed', false); list(); info(); }

/* ---------- ezber kartları ---------- */
const mix = a => a.map(x => [Math.random(), x]).sort((p, q) => p[0] - q[0]).map(x => x[1]);
function deal(g) { const q = S.quiz, all = world().data.filter(d => (!g || d.g === g) && (!pln() || d.m)); q.group = g; q.all = all; q.deck = mix(all.filter(d => !known.has(key(d.id)))); card(); }
function card() {
  const w = world(), q = S.quiz, d = q.d = q.deck[0], pickG = el('select', { id: 'group', ariaLabel: L('Çalışılacak grup', 'Group to study'), onchange: e => deal(e.target.value) }, el('option', { value: '', textContent: L('Hepsi', 'All') }), ...[...new Set(w.data.map(d => d.g))].map(g => el('option', { value: g, textContent: g }))); pickG.value = q.group || '';
  const foot = () => el('div', { style: 'margin-top:8px' }, pickG, el('button', { className: 'aux', textContent: L('Bitir', 'Finish'), onclick: endQuiz }), el('span', { style: 'align-self:center;margin-left:auto', textContent: `${L('Öğrenilen', 'Learned')}: ${q.all.filter(d => known.has(key(d.id))).length} / ${q.all.length}` }));
  if (!d) { q.show = null; view(false); qb.replaceChildren(el('p', { textContent: L('Bu destedeki her şeyi öğrendiniz.', 'You have learned everything in this deck.') }), el('div', {}, el('button', { textContent: L('Baştan çalış', 'Study again'), onclick: () => { for (const x of q.all) known.delete(key(x.id)); save(); deal(q.group); } })), foot()); return; }
  q.show = new Set([d.id]); q.rev = false; phase = 0; view(!!d.arka, d);
  const next = ok => { q.deck.shift(); if (ok) known.add(key(d.id)); else q.deck.splice(Math.min(3, q.deck.length), 0, d); save(); card(); };
  qb.replaceChildren(el('p', { textContent: egz() ? L('Bu hangi egzersiz? Agonisti ve antagonisti ne?', 'Which exercise is this? What are its agonist and antagonist?') : pln() ? L('Bu hangi hareket? Düzlemi ve ekseni ne?', 'Which movement is this? What are its plane and axis?') : bone() ? L('Bu hangi kemik?', 'Which bone is this?') : L('Bu hangi kas?', 'Which muscle is this?') }), el('div', {}, el('button', { textContent: L('Adını göster', 'Show the name'), onclick: () => (q.rev = true) && qb.replaceChildren(el('p', {}, d.tr, el('small', { textContent: d.ara ? d.g : d.la })), el('div', { className: 'txt', textContent: egz() ? `Agonist: ${muscles(d.ag)}. Antagonist: ${muscles(d.an)}.` : d.ip || d.f }), el('div', {}, el('button', { textContent: L('Tekrar sor', 'Ask again'), onclick: () => next(false) }), el('button', { className: 'ok', textContent: L('Biliyorum', 'I know it'), onclick: () => next(true) })), foot()) })), foot());
}
$('cards').onclick = () => { const on = S.quiz?.card; if (S.quiz) endQuiz(); if (on) return; S.quiz = { card: true }; qb.hidden = false; $('cards').setAttribute('aria-pressed', true); info(); $('info').append(qb); deal(''); };
const LT = () => EN ? { kas: ['Type a name: biceps, deltoid…', 'Choose a muscle', 'Hide other muscles'], kemik: ['Type a name: femur, rib…', 'Choose a bone', 'Hide other bones'], duzlem: ['Type a name: shoulder, flexion…', 'Choose a movement', ''], egzersiz: ['Type a name: squat, curl…', 'Choose an exercise', ''] }
  : { kas: ['Ad yazın: biceps, deltoid…', 'Kas seçin', 'Diğer kasları gizle'], kemik: ['Ad yazın: femur, kaval…', 'Kemik seçin', 'Diğer kemikleri gizle'], duzlem: ['Ad yazın: omuz, fleksiyon…', 'Hareket seçin', ''], egzersiz: ['Ad yazın: squat, curl…', 'Egzersiz seçin', ''] };
function layer(l) { if (S.quiz) endQuiz(); S.layer = l; S.act = null; S.det = null; $('q').value = ''; for (const k in LT()) $('l-' + k).setAttribute('aria-pressed', k === l); [$('q').placeholder, $('find').textContent, $('solo').textContent] = LT()[l]; $('solo').hidden = $('bolge').hidden = l === 'duzlem' || l === 'egzersiz'; if (kit) kit.group.visible = false; phase = 0; if ((l === 'duzlem' || l === 'egzersiz') && world() && S.mode !== 'body') { save(); return mode('body'); } view(false); if (world()) { list(); info(); const d = world().by.get(S.act); if (d) view(!!d.arka, d); } save(); }
$('l-kas').onclick = () => layer('kas'); $('l-kemik').onclick = () => layer('kemik'); $('l-duzlem').onclick = () => layer('duzlem'); $('l-egzersiz').onclick = () => layer('egzersiz');

/* ---------- olaylar ---------- */
$('m-hand').onclick = () => mode('hand'); $('m-body').onclick = () => mode('body'); $('cam').onclick = () => S.src === 'demo' && !stream ? start('cam') : stop(); $('file').onchange = e => { const f = e.target.files[0]; if (f) start('file', f); e.target.value = ''; };
$('flipcam').onclick = () => { S.facing = S.facing === 'user' ? 'environment' : 'user'; start('cam'); };
$('ar').onclick = () => { S.ar = !S.ar; $('ar').setAttribute('aria-pressed', S.ar); $('turn').hidden = S.ar; if (!S.ar) first = true; else view(false); };
$('turn').onclick = () => view(Math.cos(S.yaw) > 0); $('names').onclick = () => { S.names = !S.names; $('names').setAttribute('aria-pressed', S.names); }; $('solo').onclick = () => { S.solo = !S.solo; $('solo').setAttribute('aria-pressed', S.solo); };
const sideText = () => { $('side').textContent = (EN ? { auto: 'Hand: auto', R: 'Hand: right', L: 'Hand: left' } : { auto: 'El: otomatik', R: 'El: sağ', L: 'El: sol' })[S.side]; }; $('side').onclick = () => { S.side = { auto: 'R', R: 'L', L: 'auto' }[S.side]; sideText(); };
$('q').oninput = list; $('clear').onclick = () => { sel().clear(); S.act = null; if ((pln() || egz()) && S.src === 'demo') view(false); list(); info(); save(); }; $('quiz').onclick = () => { const on = S.quiz && !S.quiz.card; if (S.quiz) endQuiz(); if (on) return; S.quiz = { n: 0, ok: 0, tot: 0 }; qb.hidden = false; $('quiz').setAttribute('aria-pressed', true); info(); $('info').append(qb); ask(); };
const ptr = new Map(); let moved = 0, pinch = 0; const gl = $('gl');
gl.onpointerdown = e => { gl.setPointerCapture(e.pointerId); ptr.set(e.pointerId, [e.clientX, e.clientY]); moved = 0; pinch = 0; };
gl.onpointermove = e => { const p = ptr.get(e.pointerId); if (!p) return; const dx = e.clientX - p[0], dy = e.clientY - p[1]; moved += Math.abs(dx) + Math.abs(dy); ptr.set(e.pointerId, [e.clientX, e.clientY]);
  if (ptr.size === 2) { const [a, b] = [...ptr.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) S.zoom = Math.min(4, Math.max(.5, S.zoom * d / pinch)); pinch = d; } else if (!S.ar) { S.yaw -= dx * .008 * (mirrored() ? -1 : 1); S.pitch = Math.min(1.2, Math.max(-1.2, S.pitch - dy * .006)); } };
gl.onpointercancel = e => ptr.delete(e.pointerId); gl.onpointerup = e => { ptr.delete(e.pointerId); if (moved < 8) tap(e); };
gl.addEventListener('wheel', e => { e.preventDefault(); S.zoom = Math.min(4, Math.max(.5, S.zoom * Math.exp(-e.deltaY * .001))); }, { passive: false });
function tap(e) {
  if (pln()) return;
  const r = gl.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * 2 - 1, rc = new THREE.Raycaster(), w = world(); scene.updateMatrixWorld(); rc.setFromCamera(new THREE.Vector2(mirrored() ? -x : x, 1 - (e.clientY - r.top) / r.height * 2), camera); if (S.ar) rc.ray.origin.addScaledVector(rc.ray.direction, -20000);
  if (egz()) { const d = curEx(), ms = [...w.L.kas.items.values()].flat().filter(m => m.visible); if (!d || S.quiz) return; for (const m of ms) { m.boundingSphere = null; m.boundingBox = null; } const h = rc.intersectObjects(ms, false)[0]?.object.userData; if (h) { status(`${w.L.kas.by.get(h.id).tr}: ${lc(ROL[role(d, h.id, h.side)][0])}`); busy = true; clearTimeout(S.tm); S.tm = setTimeout(() => { busy = false; }, 2500); } return; }
  const ms = [...new Set([...w.items.values()].flat().filter(m => m.visible).concat(w.bones.filter(m => m.visible)))]; for (const m of ms) { m.boundingSphere = null; m.boundingBox = null; } const hit = rc.intersectObjects(ms, false)[0], id = hit?.object.userData.id; if (!id || w.items.get(id)?.includes(hit.object) !== true) return;
  if (S.quiz) { if (S.quiz.tap && !S.quiz.card) answer(w.by.get(id)); return; } pick(id, !sel().has(id)); if (sel().has(id)) stacked() ? $('yan').scrollTop = 0 : $('c-' + id)?.scrollIntoView({ block: 'nearest' });
}
/* ---------- dil ---------- */
const DATA = [['hand', HAND], ['body', BODY], ['handB', HANDB], ['bodyB', BODYB], ['moves', MOVES], ['ex', EX]]; for (const d of EX) d.g0 = d.g;
const TRL = { roles: Object.fromEntries(Object.entries(ROL).map(([k, v]) => [k, v[0]])), planes: Object.fromEntries(Object.keys(PL).map(k => [k, { ...PL[k] }])) }; let enMod;
async function setLang(l, ilk) { // sayfa yenilenmez: kamera ve seçimler korunur
  if (l === 'en') try { enMod ||= await import('./en.js?v=b077a611'); } catch (e) { console.warn(e); return; }
  if (S.quiz) endQuiz(); EN = l === 'en' ? enMod : null;
  for (const [n, D] of DATA) for (const d of D) { if (EN && !d.$en) { d.$en = EN.conv[n](d); d.$tr = Object.fromEntries(Object.keys(d.$en).map(k => [k, d[k]])); } if (d.$tr) Object.assign(d, EN ? d.$en : d.$tr); }
  for (const k in ROL) ROL[k][0] = (EN || TRL).roles[k]; for (const k in PL) Object.assign(PL[k], (EN || TRL).planes[k]);
  window.__dil(EN ? 'en' : 'tr'); for (const k of ['tr', 'en']) $('d-' + k).setAttribute('aria-pressed', (k === 'en') === !!EN); if (ilk) return;
  try { localStorage.setItem('kasaynasi-dil', l); } catch {} S.grp = ''; $('q').value = ''; [$('q').placeholder, $('find').textContent, $('solo').textContent] = LT()[S.layer]; sideText(); $('turn').textContent = Math.cos(S.yaw) < 0 ? L('Önünü çevir', 'Show front') : L('Arkasını çevir', 'Show back'); $('cam').textContent = S.src === 'demo' && !stream ? L('Kamerayı aç', 'Open camera') : L('Durdur', 'Stop'); list(); info(); save();
}
$('d-tr').onclick = () => setLang('tr'); $('d-en').onclick = () => setLang('en');
addEventListener('visibilitychange', () => { last = 0; });

/* ---------- döngü ---------- */
let last = 0; function loop(ms) {
  requestAnimationFrame(loop); const t = ms / 1000, dt = last ? Math.min(.1, t - last) : .016; last = t; const w = world(); if (!w) return; layout();
  const live = S.src !== 'demo'; let r = null; try { r = live ? (busy ? null : track(t)) : demo(t, dt); } catch (e) { console.error(e); } if (r) { measure(r, t); feel(r, t); }
  for (const k in W) W[k].group.visible = W[k] === w && (!live || S.seen); if (kit) kit.group.visible = egz() && !live && !!curEx(); w.skel.update(); scene.updateMatrixWorld(); planes(); frame3D(dt); scene.updateMatrixWorld(); paint(); ren.render(scene, camera); labels(); meters(t); statusNow();
}
if (document.documentElement.lang === 'en') await setLang('en', true); sideText();
try { const s = JSON.parse(localStorage.getItem('kasaynasi')); if (s) { for (const [k, D] of [['hand', HAND], ['body', BODY], ['handB', HANDB], ['bodyB', BODYB], ['bodyD', MOVES], ['bodyE', EX]]) S.sel[k] = new Set((s[k] || []).filter(i => D.some(d => d.id === i))); for (const i of s.known || []) known.add(i); if (/^(kemik|duzlem|egzersiz)$/.test(s.layer)) S.layer = s.layer; S.grp = EX.find(d => d.g0 === s.grp)?.g || ''; } } catch {}
let back = null; try { const [m, t] = (sessionStorage.getItem('kasaynasi-izin') || '').split(' '); if (m && Date.now() - t < 60000) back = m; } catch {} flag(null);
window.__S = S; window.__pick = id => pick(id, true); window.__groups = () => scene.children.filter(g => g !== PG && g.visible && g.children.some(m => m.isSkinnedMesh)).length; layer(S.layer); await mode(S.layer === 'duzlem' || S.layer === 'egzersiz' ? 'body' : back || 'hand'); if (back) { busy = true; status(L('İzin verildiyse “Kamerayı aç” düğmesine bir kez daha basın.', 'If you allowed access, press “Open camera” once more.')); setTimeout(() => { if (S.src === 'demo') busy = false; }, 12000); } requestAnimationFrame(loop);
