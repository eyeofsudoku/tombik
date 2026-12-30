// T vs M: the game loop.
import * as THREE from 'three';
import { loadCharacter, newPose, clip, lerp } from './char.js';
import { buildClips } from './mocap.js';
import { buildRoom, ROOM, CHAIR } from './room.js';
import { buildFx, PARTY } from './fx.js';
import { make, TOOLS, POWERS } from './tools.js';
import { initAudio, sfx, voice, ouch, hush, place, here, loud, setMuted, isMuted, setHeat, setMusic, tickMusic } from './audio.js';

const $ = (i) => document.getElementById(i), R = (a, b) => a + Math.random() * (b - a), pick = (a) => a[Math.random() * a.length | 0], clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), angTo = (a, b) => Math.atan2(b.x - a.x, b.z - a.z);
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- stage ---------- */
const gl = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' }); gl.toneMapping = THREE.NeutralToneMapping; gl.toneMappingExposure = 1.05; gl.shadowMap.enabled = true; gl.shadowMap.type = THREE.PCFSoftShadowMap; $('stage').append(gl.domElement);
const scene = new THREE.Scene(); scene.background = new THREE.Color('#aeb4bb'); const cam = new THREE.PerspectiveCamera(36, 1, .1, 40);
const room = buildRoom(scene), fx = buildFx(scene, cam, $('layer'));
let dpr = Math.min(devicePixelRatio, 2);
function size() { gl.setPixelRatio(dpr); gl.setSize(innerWidth, innerHeight); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); }
addEventListener('resize', size); size();

/* ---------- state ---------- */
const S = { mode: 'load', round: 1, score: 0, hits: 0, total: 0, combo: 0, best: 0, power: 0, mult: 1, idle: 0, slow: 1, slowT: 0, tool: 0, move: {}, dbl: 0, giant: 0, powN: 0, t: 0 };
try { S.best = +localStorage.getItem('tvm-best') || 0; } catch { /* private mode */ }
let T, M, CL, held = null, heldId = '', queued = false, atk = null, gear = null, gearHits = 0, loco = { T: '', M: '' };
const need = () => 30 + S.round * 5, hurtOf = () => clamp(S.hits / need(), 0, 1);
const t = { p: V(-1.0, 0, .55), ry: 1.2, y: 0, vy: 0 }, m = { p: V(.75, 0, .1), ry: -1.2, y: 0, vy: 0, v: V(), st: 'walk', w: 0, goal: V(1, 0, 0), spin: 0, tilt: 0, tv: 0 };
const shots = [], drops = [];

const TAUNT = ['Wie bereits in meiner Mail erwähnt…', 'Kurzer Call um 17:59?', 'Kannst du Samstag arbeiten?', 'Ich hab allen geantwortet.', 'Hast du meine Mail zu meiner Mail bekommen?', 'Ist nur eine kleine Änderung.', 'Wir brauchen mehr Synergien!', 'Urlaub? Welcher Urlaub?', 'Das klären wir bilateral.', 'Ich hab dir ein Meeting in die Mittagspause gelegt.', 'Wer hat meinen Tacker?', 'Das haben wir schon immer so gemacht.'];
const OUCH = ['Nicht die Haare!', 'Hey!', 'Meine Schokoladenseite!', 'Das melde ich dem Betriebsrat!', 'Frechheit!', 'Das gibt eine Abmahnung!', 'Ich hab Rücken!'];
const WEAK = ['Ich sehe Vögelchen…', 'Ist schon Freitag?', 'Wer von euch beiden war das?', 'Ich sage das Meeting ab!', 'Du kriegst den Samstag frei…', 'Homeoffice für alle!', 'Ich lösche die Mail!'];
const PRAISE = [['Starker Haken!', 'schön aufgewärmt'], ['Doppelte Punkte!', 'jeder Treffer zählt zweimal'], ['Riesenwaffen!', 'alles wird riesig'], ['Kombo-Wut!', 'nicht aufhören'], ['Montag k. o.!', 'wer braucht schon Kaffee'], ['Unaufhaltsam!', 'Bully bereut alles'], ['Posteingang vernichtet!', 'herrlich ruhig'], ['Schwergewicht!', 'Champion im Büro']];

const NAT = {"Drunk Run Forward": 2.05, "Fast Run": 4.47, "Goofy Running": 1.41};   // metres per second at which the running steps do not slide
const RUN = ['Hilfe!', 'Lass mich!', 'Ich hab gleich einen Termin!', 'Nicht schon wieder!', 'Fang mich doch!', 'Ich ruf die IT!', 'Wo ist der Notausgang?'], PUFF = ['Ich kann nicht mehr…', 'Meine Knie…', 'Kurze Pause, bitte…', 'Seitenstechen!', 'Ich brauch Urlaub…'];

/* ---------- speech bubble ---------- */
const bub = $('bubble'); let bubT = 0; const talk = (s, d = 1.9) => { bub.textContent = s; bub.classList.add('on'); bubT = d; };

/* ---------- tools ---------- */
const GRIP = V(0, -.84, .16).add(V(0, 0, 1.5)).normalize();
function mount(char, bone, obj, sx) { const d = V(sx * .52, -.84, .13).normalize(), ax = d.clone().multiplyScalar(.45).add(V(0, .05, 1)).normalize(); obj.position.copy(d).multiplyScalar(.075).addScaledVector(V(0, 0, 1), .012); obj.quaternion.setFromUnitVectors(V(0, 1, 0), ax); char.b[bone].add(obj); return obj; }
function equip() {
  const k = TOOLS[S.tool]; for (const o of held || []) o.removeFromParent(); held = []; heldId = k.id; const big = S.giant > 0 ? 1.9 : 1;
  if (k.held) { const o = mount(T, 'RightHand', make[k.held](), -1); o.scale.setScalar(big); held.push(o); if (k.thrown) { const d = V(-.52, -.84, .13).normalize(); o.position.copy(d).multiplyScalar(k.held === 'pie' ? .17 : .16); if (k.held === 'pie') o.quaternion.setFromUnitVectors(V(0, 1, 0), d); } }
  if (k.both) for (const [b, s] of [['LeftHand', 1], ['RightHand', -1]]) { const o = make[k.both](), d = V(s * .52, -.84, .13).normalize(); o.position.copy(d).multiplyScalar(.075); o.quaternion.setFromUnitVectors(V(0, 1, 0), d); o.scale.setScalar(big); if (s < 0) o.scale.x *= -1; T.b[b].add(o); held.push(o); }
  if (S.giant > 0 && !k.held && !k.both) { const bones = k.id === 'kicks' ? ['LeftFoot', 'RightFoot'] : ['LeftHand', 'RightHand']; for (const b of bones) T.b[b].scale.setScalar(2.1); } else for (const b of ['LeftHand', 'RightHand', 'LeftFoot', 'RightFoot']) T.b[b].scale.setScalar(1);
}
function choose(i, quiet) { S.tool = (i + TOOLS.length) % TOOLS.length; if (atk) atk.swap = true; else equip(); document.querySelectorAll('#dock button').forEach((b, j) => { b.setAttribute('aria-pressed', j === S.tool); if (j === S.tool && !quiet) b.scrollIntoView({ block: 'nearest', inline: 'center', behavior: calm ? 'auto' : 'smooth' }); }); $('tname').textContent = TOOLS[S.tool].name; if (!quiet) sfx.pick(); }

/* ---------- T attacks ---------- */
const headM = () => M.b.Head.localToWorld(V(0, .16, .03)), chestM = () => M.b.Spine2.localToWorld(V(0, .05, .1));
function attack() {
  if (S.mode !== 'play') return; if (atk) { queued = true; return; }
  const k = TOOLS[S.tool], n = S.move[k.id] = (S.move[k.id] ?? -1) + 1, mv = k.moves[n % k.moves.length], c = CL[mv.c]; const fast = 1 + Math.min(.45, S.combo * .012);
  const dir = V().subVectors(m.p, t.p); dir.y = 0; const dist = dir.length() || .01; dir.divideScalar(dist);
  let from = t.p.clone(), to = t.p.clone(), dash = 0; const lead = (mv.hits[0] - mv.from) / (mv.sp * fast);
  const run = !k.thrown && (dist > mv.dist + .6 || m.bolt > 0);
  atk = { k, mv, tm: -dash, lead, from, len: (mv.to - mv.from) / (mv.sp * fast), hit: 0, free: false, go: false, fast, dash, run, rt: 0 };
  if (run) { loco.T = ''; T.mo(CL['Fast Run'], { loop: true, speed: 1.25, fade: .08 }); T.mood({ ang: -.7, brow: -.3, mo: .5, mc: .6 }, 1.6); fx.dust(t.p, 6); } else startMove(); S.idle = 0;
}
function startMove() {
  const a = atk, mv = a.mv; a.go = true; loco.T = ''; const on = {}; mv.hits.forEach((h, i) => { on[h] = () => land(i); if (i < 3) on[h - .16 * mv.sp] = () => sfx.whoosh(); });
  T.mo(CL[mv.c], { from: mv.from, to: mv.to, speed: mv.sp * a.fast, on, fade: .09, out: .18, root: mv.root }); T.mood({ ang: -.7, brow: -.3, mo: mv.re === 'squash' ? .8 : .45, mc: .5 }, a.len * .8);
}
function land(i) {
  const a = atk; if (!a) return; const last = i === a.mv.hits.length - 1; if (last) a.free = true;
  if (a.k.thrown) { launch(a.k, a.mv.re); return; }
  const re = last ? a.mv.re : 'head'; strike(a.k, re, last ? 1 : .7);
}
function launch(k, re) {
  const o = held[0]; if (!o) return; const p = o.getWorldPosition(V()); o.visible = false; const pr = make[k.held](); pr.scale.setScalar(S.giant > 0 ? 2.1 : 1.15); pr.position.copy(p); scene.add(pr); const d = p.distanceTo(headM());
  shots.push({ o: pr, k, re, a: p, tm: 0, d: clamp(d / 8.5, .13, .5), arc: clamp(d * .11, .05, .4), back: k.id === 'slipper' }); sfx.whoosh(); setTimeout(() => { if (held.includes(o)) o.visible = true; }, 420);
}

/* ---------- hits ---------- */
function strike(k, re, w = 1, big = 0, at) {
  if (S.mode !== 'play' && !big) return; if (S.mode !== 'play') return;
  const hp = at || (re === 'body' || re === 'fly' ? chestM() : headM()), dir = V().subVectors(m.p, t.p); dir.y = 0; dir.normalize();
  S.hits++; S.total++; S.combo++; S.idle = 0; if (!big) { S.power = Math.min(15, S.power + 1); if (S.power % 5 === 0 && S.power !== S.lastP) sfx.ready(); S.lastP = S.power; } S.mult = Math.min(5, 1 + (S.combo / 5 | 0));
  const pts = Math.round((k.pts + (big || 0)) * w * S.mult * (S.dbl > 0 ? 2 : 1)); S.score += pts;
  fx.points(hp, '+' + pts, w === 1 && S.mult > 2 || big, S.dbl > 0 ? '#ffe14a' : ''); fx.burst(hp, pick(PARTY), big ? 1.1 : .55 + (S.giant > 0 ? .35 : 0)); fx[k.fx]?.(hp); if (k.fx !== 'stars') fx.stars(hp, 4);
  const said = ouch(hurtOf(), big || S.hits >= need()); here(() => sfx[k.sfx]?.()); sfx.pop(S.combo); navigator.vibrate?.(big ? 40 : 14);
  shake = Math.max(shake, big ? .11 : .035 * w); stop = big ? .09 : .045; M.flash(.16); $('flash').animate([{ opacity: big ? .5 : .16 }, { opacity: 0 }], { duration: 180 });
  if (k.id === 'pie') { M.hurt.cream = 1; } if (k.fx === 'water') { M.hurt.wet = 1; M.hurt.cream *= .3; }
  if (gear) { gear.rotation.z += R(-.12, .12); gearHits++; if (gearHits > 9) dropGear(dir); else if (gearHits % 2) here(sfx.bong); }
  M.damage(hurtOf()); react(re, dir, big ? 1.6 : S.giant > 0 ? 1.35 : 1); if (S.combo % 5 === 0) { bubT = 0; bub.classList.remove('on'); } else if (said) talk(said, 1); else if (S.combo % 3 === 0) talk(pick(hurtOf() > .55 ? WEAK : OUCH), 1.4);
  if (S.combo % 5 === 0) milestone(); hud(); if (S.hits >= need()) setTimeout(giveUp, 650);
}
const REC = {
  head: (s) => clip(.42, [[.05, { hd: [-.75, .6 * s, .25 * s], sp: [-.30, .25 * s, 0], lh: [.32, -.05, .2], rh: [.32, -.05, .2], bp: [0, .02, -.05] }, 'out'], [.17, { hd: [.35, -.3 * s, 0], sp: [.18, 0, 0], lh: [.25, -.25, .22], rh: [.25, -.25, .22], bp: [0, 0, 0] }]]),
  squash: () => clip(.55, [[.04, { hd: [.5, 0, 0], hp: [0, -.20, 0], lh: [.42, -.05, .05], rh: [.42, -.05, .05], lf: [.10, 0, 0], rf: [.10, 0, 0] }, 'out'], [.32, { hd: [-.2, 0, .1], hp: [0, -.02, 0], lh: [.38, .12, .05], rh: [.38, .12, .05] }]]),
  spin: () => clip(.7, [[.05, { lh: [.42, -.05, 0], rh: [.42, -.05, 0], hd: [-.2, .5, .2], hp: [0, .02, 0] }], [.5, { lh: [.40, -.1, 0], rh: [.40, -.1, 0], hd: [.1, -.2, -.15] }]]),
  air: () => clip(.9, [[.06, { hd: [-.8, 0, 0], sp: [-.3, 0, 0], lh: [.3, .28, .1], rh: [.3, .28, .1], lf: [.1, .12, .1], rf: [.1, .2, -.1] }, 'out'], [.35, { lh: [.4, .1, .1], rh: [.4, .15, .1], lf: [.12, .2, .15], rf: [.12, .1, -.15] }], [.7, { lh: [.4, .2, 0], rh: [.4, .1, 0] }]]),
};
function react(re, dir, k) {
  dir = dir.clone(); if (dir.x * m.p.x > 0) dir.x *= Math.max(.08, 1 - Math.abs(m.p.x) / 1.3);
  if (m.st === 'down') { M.sqv -= 5 * k; M.jigv.y += 7; m.v.addScaledVector(dir, .8); return; }
  loco.M = ''; const s = Math.random() < .5 ? -1 : 1; m.st = 'hit'; m.w = .42; m.rest = 0; if (--m.grip <= 0) { m.grip = 2 + Math.round(hurtOf() * 5 + Math.random()); m.bolt = .6; m.goT = 0; m.w = .16; } M.jigv.set(s * 5 * k, -8 * k); M.mood({ open: 1.2, brow: 1, ang: .8, mo: 1, mc: -.6 }, .5); m.face = true;
  const ik = (c) => { M.moStop(); if (M.m) M.m.out = .05; M.play(c, { speed: 1, fade: .03 }); };
  if (re === 'body') { M.mo(CL['Hit To Body'], { from: .20, to: 1.15, speed: 1.75, fade: .05 }); m.w = .5; m.v.addScaledVector(dir, 1.7 * k); }
  else if (re === 'squash') { ik(REC.squash()); M.sq = Math.min(M.sq, .42 / k); M.sqv = -3; m.v.addScaledVector(dir, .5 * k); here(sfx.boing); fx.dust(m.p); }
  else if (re === 'spin') { ik(REC.spin()); m.spin = s * Math.PI * 4 * Math.ceil(k); m.w = .7; m.v.addScaledVector(dir, 1.3 * k); }
  else if (re === 'fly') { ik(REC.air()); m.vy = 2.3 * k; m.v.addScaledVector(dir, 3.3 * k); m.w = .7; m.tv = -4; }
  else if (re === 'launch') { ik(REC.air()); m.vy = 3.4 * k; m.v.addScaledVector(dir, .7); m.w = .85; }
  else { ik(REC.head(s)); m.v.addScaledVector(dir, 1.0 * k); }
  if (S.combo % 5 === 0 || S.hits % 9 === 0) m.fall = true;
}
function knockdown() { m.fall = false; m.st = 'down'; const roll = Math.random() < .5; m.w = 9; loco.M = ''; M.stop(); fx.dust(m.p, 16); sfx.thud();
  const up = () => M.mo(CL['Getting Up'], { from: .1, to: 1.9, speed: 1.7, fade: .22, done: () => { m.st = 'walk'; m.w = 0; loco.M = ''; } });
  if (roll) M.mo(CL['Hit To Head'], { from: .35, to: 1.95, speed: 1.9, fade: .08, done: up }); else M.mo(CL['Knocked Down'], { from: .35, to: 1.7, speed: 1.6, fade: .08, done: up }); }
function milestone() {
  const n = S.combo / 5, [a, b] = PRAISE[(n - 1) % PRAISE.length], c = PARTY[(n - 1) % 6]; if (n % 8 === 2) { S.dbl = 9; } if (n % 8 === 3) { S.giant = 11; if (!atk) equip(); else atk.swap = true; }
  fx.word(a, b, c); sfx.milestone(n); room.party = Math.max(room.party, 1.6); room.bump(1.2); fx.confetti(V(m.p.x, 1.2, m.p.z), 60 + Math.min(60, n * 10)); $('flash').style.background = c; setTimeout(() => $('flash').style.background = '#fff', 260); slow(.35, .28);
}
let pend = 0;
const slow = (k, d) => { if (!calm) { S.slow = k; S.slowT = d; } };

/* ---------- power moves ---------- */
/** tier 1 costs 5 hits, tier 2 costs 10, tier 3 costs 15; without a tier the best one that is ready */
function power(tier = Math.floor(S.power / 5)) {
  if (S.mode !== 'play' || !tier || S.power < tier * 5) return; if (atk) { if (!atk.pow) pend = tier; return; } S.power -= tier * 5; const want = tier === 1 ? 'rocket' : tier === 2 ? 'tornado' : S.powN++ % 2 ? 'duck' : 'storm', P = POWERS.find((p) => p.id === want), fake = { pts: 40, fx: 'stars', sfx: 'thud', id: 'pow' }; fx.word(P.name + '!', ['', 'Power', 'Extra-Power', 'Ultra-Power'][tier], ['', '#6cc4ff', '#ff5a2a', '#ffc21a'][tier]); sfx.charge(.6); room.dim = 1; hud(); for (const o of held) o.visible = false;
  const end = () => { room.dim = 0; atk = null; equip(); }; atk = { pow: P, tm: 0, len: 9, free: false, go: true, k: {}, mv: { dist: .7 } }; loco.T = ''; const alive = () => S.mode === 'play';
  if (P.id === 'storm') T.mo(CL[P.clip], { from: .3, to: 2.4, speed: 1.1, on: { 1.0: () => { for (let i = 0; i < 12; i++) drops.push({ o: scene.add(make.balloon(PARTY[i % 6])) && scene.children.at(-1), k: { pts: 25, fx: 'water', sfx: 'splash', id: 'b' }, tm: -.12 * i, x: R(-.35, .35), z: R(-.3, .3), h: 2.9, s: 1.3, big: i % 4 === 3 ? 10 : 0 }); } }, done: () => { setTimeout(end, 900); } });
  if (P.id === 'duck') T.mo(CL[P.clip], { from: .3, to: 2.4, speed: 1.1, on: { 1.15: () => { const d = make.duck(); scene.add(d); drops.push({ o: d, k: { pts: 120, fx: 'feathers', sfx: 'quack', id: 'd' }, tm: 0, x: 0, z: 0, h: 3.3, s: .62, big: 60, flat: true }); } }, done: () => setTimeout(end, 800) });
  if (P.id === 'tornado') { const on = {}; [.35, .75, 1.15, 1.6].forEach((x, i) => on[x] = () => alive() && strike(fake, 'spin', 1, 15 + i * 10)); sfx.wind(1.4); atk.whirl = true; T.mo(CL[P.clip], { from: 0, to: 1.8, speed: 1.15, on, done: end }); }
  if (P.id === 'rocket') T.mo(CL[P.clip], { from: .05, to: 1.25, speed: .9, on: { .5: () => { if (!alive()) return; strike({ ...fake, sfx: 'boom' }, 'launch', 1, 90); m.vy = 8.2; m.roof = true; m.w = 3; } }, done: () => setTimeout(end, 700) });
}

/* ---------- round flow ---------- */
function dropGear(dir) { if (!gear) return; const w = gear.getWorldPosition(V()); gear.removeFromParent(); scene.add(gear); gear.position.copy(w); drops.push({ o: gear, fly: V(dir.x * 1.6, 3.2, dir.z * 1.2), tm: 0 }); gear = null; talk('Mein Helm!', 1.2); }
function newRound() { Object.assign(m, { grip: 1, bolt: 0, rest: 0, runT: 0, goT: 0 });
  S.hits = 0; S.combo = 0; S.power = 0; S.mult = 1; S.dbl = S.giant = 0; pend = 0; S.mode = 'play'; T.moStop(); M.moStop(); M.heal(); M.hurt.wet = 0; atk = null; queued = false; if (flag) { flag.removeFromParent(); flag = null; }
  Object.assign(t, { ry: 1.4, y: 0, vy: 0 }); t.p.set(-1.0, 0, .5); m.p.set(1.0, 0, .3); m.v.set(0, 0, 0); Object.assign(m, { ry: -1.4, y: 0, vy: 0, st: 'walk', w: 0, spin: 0, spun: 0, tilt: 0, tv: 0, fall: false, roof: false }); m.goal.set(R(-.5, 1.5), 0, R(-.7, .8));
  if (gear) gear.removeFromParent(); gear = null; gearHits = 0; const g = [null, 'pot', 'party', 'helmet', 'bucket'][(S.round - 1) % 5]; if (g) { gear = make[g](); const [y, z, ...k] = { pot: [.27, 0, 1.12, 1.32, 1.12], party: [.42, -.015, 1, 1, 1], helmet: [.285, 0, 1.08, 1.25, 1.12], bucket: [.245, .02, 1.25, 1.1, 1.25] }[g]; gear.position.set(0, y, z); gear.scale.set(...k); if (g === 'party') gear.rotation.z = -.2; M.b.Head.add(gear); }
  equip(); document.body.className = 'play'; $('panel').hidden = true; setMusic(true); hud(); fx.word('Runde ' + S.round, S.round > 1 ? 'Bully hat sich vorbereitet' : 'lass alles raus', '#ffb400'); talk(S.round > 1 ? 'Ha! Jetzt bin ich geschützt!' : pick(TAUNT), 2.4); T.mood({}); M.mood({});
}
let flag = null, over = 0;
function giveUp() {
  if (S.mode !== 'play') return; S.mode = 'end'; over = 0; queued = false; setMusic(false); setHeat(0); room.dim = 0; m.st = 'cry'; m.fall = false; m.spin = 0; loco.M = ''; M.stop(); M.damage(.62); M.hurt.dizzy = 0; M.mood({ open: .55, brow: 1, ang: .9, mo: .8, mc: -1 }); document.body.className = 'end';
  slow(.4, .5); fx.word('Genug! Genug!', 'Ich gebe auf!', '#7fd0ff'); bubT = 0; bub.classList.remove('on'); const rd = S.round, sob = (n) => { if (S.round !== rd || S.mode !== 'end' || !n) return; const d = voice('wein', { duck: true }) || 3; setTimeout(() => sob(n - 1), d * 1000 + 250); }; setTimeout(() => sob(2), (voice('genug', { v: 1.1, duck: true }) || 2.8) * 1000 + 80); setTimeout(() => { M.hurt.tears = 1; M.mo(CL.Crying, { from: .7, to: 5.6, loop: true, fade: .3 }); flag = mount(M, 'LeftHand', make.flag(), 1); }, 700);
  setTimeout(() => { sfx.win(); room.party = 6; for (const x of [-1.6, 0, 1.6]) fx.confetti(V(x, .4, .9), 60, 5.5, 1.4); atk = null; T.moStop(); for (const o of held) o.removeFromParent(); held = []; for (const b of ['LeftHand', 'RightHand', 'LeftFoot', 'RightFoot']) T.b[b].scale.setScalar(1); t.dance = true; T.mo(CL['Silly Dancing'], { from: .2, to: 5.2, loop: true, fade: .25 }); T.mood({ mo: .7, mc: 1, brow: .5, open: 1.1 }); }, 1500);
  setTimeout(() => { t.dance = false; t.walk = true; loco.T = ''; }, 5200);
}
function panel() {
  $('panel').hidden = false; const rec = S.score > S.best; if (rec) { S.best = S.score; try { localStorage.setItem('tvm-best', S.best); } catch { /* private mode */ } }
  $('ptitle').textContent = 'Tombik gewinnt Runde ' + S.round; $('pscore').textContent = S.score.toLocaleString('de'); $('pline').textContent = `${S.total} Treffer insgesamt. ${rec ? 'Neuer Rekord!' : 'Rekord: ' + S.best.toLocaleString('de')}`; $('next').textContent = 'Noch eine Runde'; $('next').focus({ preventScroll: true });
}

/* ---------- HUD ---------- */
function hud() {
  $('score').textContent = S.score.toLocaleString('de'); $('mult').textContent = '×' + S.mult * (S.dbl > 0 ? 2 : 1); $('mult').classList.toggle('hot', S.mult > 1); $('att').style.width = S.power / .15 + '%'; $('attn').textContent = S.power + '/15'; for (const n of [1, 2, 3]) { const b = $('p' + n); b.disabled = S.power < n * 5; b.style.setProperty('--p', clamp((S.power - n * 5 + 5) * 20, 0, 100)); }
  const left = Math.round(100 * (1 - hurtOf())); $('stress').style.width = left + '%'; $('stressn').textContent = left + '/100'; $('combo').textContent = S.combo > 1 ? S.combo + ' Treffer in Folge' : ''; $('boost').textContent = [S.dbl > 0 && 'Doppelte Punkte', S.giant > 0 && 'Riesenwaffen'].filter(Boolean).join(' + ');
}

/* ---------- poses ---------- */
const GUARD = (b) => newPose({ hp: [0, -.05 + b * .012, 0], hr: [0, -.25, 0], sp: [.10, -.10, 0], hd: [-.04, .32, 0], lh: [-.02, -.14 + b * .01, .27], rh: [.0, -.17 - b * .01, .20], le: [.7, -1, 0], re: [.8, -1, 0], lf: [.04, 0, .12], rf: [.05, 0, -.13], rt: [0, .4, 0] });
const HOLD = (b) => newPose({ hp: [0, -.04 + b * .012, 0], hr: [0, -.2, 0], sp: [.06, -.1, 0], hd: [0, .28, 0], lh: [.06, -.24 + b * .01, .20], rh: [.12, -.20 - b * .01, .24], le: [.7, -.8, -.4], re: [.7, -.8, -.4], lf: [.04, 0, .1], rf: [.05, 0, -.11] });
const STAND = (b, d) => newPose({ hp: [0, -.014 + b * .004 - d * .03, 0], sp: [b * .012 + d * .22, 0, Math.sin(S.t * 1.7) * .09 * d], hd: [d * .18, Math.sin(S.t * .8) * .18, Math.sin(S.t * 1.9) * .16 * d], lh: [.115 + d * .05, -.41, .03 + d * .1], rh: [.115 + d * .05, -.41, .03 + d * .1] });
const SMUG = (b) => newPose({ hp: [0, -.012 + b * .004, 0], hr: [0, 0, .04], sp: [-.06, 0, 0], hd: [-.10, Math.sin(S.t * .9) * .2, .06], lh: [.13, -.30, -.02], rh: [.13, -.30, -.02], le: [1, 0, -.4], re: [1, 0, -.4] });
const turn = (o, to, dt, k = 10) => { let d = (to - o.ry) % 6.2832; if (d > Math.PI) d -= 6.2832; if (d < -Math.PI) d += 6.2832; o.ry += d * (1 - Math.exp(-dt * k)); };
const walkTo = (ch, who, c, sp, on) => { if (on) { if (loco[who] !== c) { loco[who] = c; ch.mo(CL[c], { loop: true, speed: sp, fade: .2, to: c === 'Walking' ? 1.03 : 3.0 }); } else if (ch.m) ch.m.sp = sp; } else if (loco[who]) { loco[who] = ''; ch.moStop(); } };
const bound = (p) => { const n = cam.aspect < 1; p.x = clamp(p.x, n ? -1.2 : -1.9, n ? 1.3 : 2.0); p.z = clamp(p.z, -1.45, 1.15); const x = p.x - CHAIR.x, z = p.z - CHAIR.z, d = Math.hypot(x, z); if (d < .92) { p.x = CHAIR.x + x / d * .92; p.z = CHAIR.z + z / d * .92; } }; // and not into the armchair

/* ---------- loop ---------- */
let last = 0, shake = 0, stop = 0; const look = V(0, 1.0, 0), eyeP = V(0, 1.7, 5.4), key = {}; let stepT = 0, spd = [];
function stepT_(dt) {
  const b = Math.sin(S.t * 5.2), a = atk; let base = TOOLS[S.tool].held && !t.dance ? HOLD(b) : GUARD(b);
  if (S.mode === 'title') { base = SMUG(b * .3); }
  if (a) {
    const mv = a.mv;
    if (a.run) { a.rt += dt; S.idle = 0; const g = V().subVectors(m.p, t.p); g.y = 0; const l = g.length(); if (l > mv.dist) t.p.addScaledVector(g, Math.min(l - mv.dist, dt * (4.0 + a.rt * 2.2)) / l); bound(t.p); turn(t, Math.atan2(g.x, g.z), dt, 14); if ((l < mv.dist + .45 && !(m.bolt > 0)) || a.rt > 1.5) a.run = false; }
    else a.tm += dt;
    if (!a.run && !a.go && a.tm >= 0) startMove();
    if (a.run) {} else if (a.whirl) { const an = S.t * 5; t.p.x = lerp(t.p.x, m.p.x + Math.sin(an) * .68, .3); t.p.z = lerp(t.p.z, m.p.z + Math.cos(an) * .68, .3); }
    else if (!a.k.thrown && !a.free && mv.dist) { const dir = V().subVectors(t.p, m.p); dir.y = 0; if (dir.length() < .05) dir.set(-1, 0, 0); dir.z *= .45; if (Math.abs(dir.x) < .15) dir.x = dir.x < 0 ? -.3 : .3; dir.normalize(); const goal = m.p.clone().addScaledVector(dir, mv.dist * (S.giant > 0 ? 1.15 : 1)); if (a.pow && a.pow.id !== 'rocket') goal.addScaledVector(dir, .7); bound(goal); const rem = Math.max(.02, a.pow ? .2 : a.lead - Math.max(0, a.tm) + Math.max(0, -a.tm)), k = Math.min(1, dt / rem * 1.6); t.p.x += (goal.x - t.p.x) * k; t.p.z += (goal.z - t.p.z) * k; }
    if (!a.run && (!a.free || a.k.thrown)) turn(t, angTo(t.p, m.p), dt, 18);
    if (!a.pow && a.go && (a.tm > a.len || (a.free && (queued || pend) && a.tm > a.lead + .13))) { const sw = a.swap; atk = null; if (sw) equip(); if (pend) { const n = pend; pend = 0; queued = false; power(n); } else if (queued) { queued = false; attack(); } }
  } else if (S.mode === 'play') {
    const mx = (key.d || key.arrowright ? 1 : 0) - (key.a || key.arrowleft ? 1 : 0), mz = (key.s || key.arrowdown ? 1 : 0) - (key.w || key.arrowup ? 1 : 0), go = mx || mz;
    if (go) { const l = Math.hypot(mx, mz); t.p.x += mx / l * dt * 2.9; t.p.z += mz / l * dt * 2.9; bound(t.p); turn(t, Math.atan2(mx, mz), dt); } else turn(t, angTo(t.p, m.p), dt, 8); walkTo(T, 'T', 'Fast Run', 1.1, go); const d = V().subVectors(t.p, m.p); d.y = 0; if (d.length() < .5 && m.y < .3) { t.p.addScaledVector(d.normalize(), dt * 1.5); bound(t.p); }
    if (S.tool !== undefined && S.giantOff) { S.giantOff = false; equip(); }
  } else if (S.mode === 'end') {
    if (t.dance) turn(t, 0, dt, 6);
    else if (t.walk) { const c = V(CHAIR.x + Math.sin(CHAIR.ry) * .62, 0, CHAIR.z + Math.cos(CHAIR.ry) * .62), d = V().subVectors(c, t.p), l = d.length(); walkTo(T, 'T', 'Walking', 1.7, true); if (l < .08) { t.walk = false; t.sit = true; loco.T = ''; T.moStop(); T.mo(CL['Sitting Laughing'], { from: 1.2, to: 8, loop: true, fade: .35 }); setTimeout(panel, 900); } else { t.p.addScaledVector(d, Math.min(1, dt * 1.6 / l)); turn(t, Math.atan2(d.x, d.z), dt); } }
    else if (t.sit) { turn(t, CHAIR.ry, dt, 9); const g = V(CHAIR.x + Math.sin(CHAIR.ry) * CHAIR.sit, 0, CHAIR.z + Math.cos(CHAIR.ry) * CHAIR.sit); t.p.lerp(g, 1 - Math.exp(-dt * 6)); }
  }
  if (S.mode !== 'end') t.sit = t.walk = t.dance = false; if (!t.sit) t.y = lerp(t.y, 0, 1 - Math.exp(-dt * 12));
  T.seat = lerp(T.seat, t.sit ? 1 : 0, 1 - Math.exp(-dt * (t.sit ? 7 : 14)));
  T.root.position.set(t.p.x, t.y, t.p.z); T.root.rotation.y = t.ry; T.update(dt, base);
}
/** after the first hit Bully runs for it; the more he has taken, the slower and wobblier he gets */
const TIRED = (d) => (d < .38 ? 'Goofy Running' : d < .68 ? 'Drunk Run Forward' : 'Drunk Walk');
function flee(dt, d) {
  if (atk?.pow) { m.bolt = 0; walkTo(M, 'M', '', 1, false); turn(m, angTo(m.p, t.p), dt, 6); M.mood({ open: 1.25, brow: 1, ang: .9, mo: .5, mc: -.8 }, .15); return; }
  if (m.rest > 0) { m.rest -= dt; walkTo(M, 'M', '', 1, false); turn(m, angTo(m.p, t.p), dt, 7); if (m.rest <= 0) m.goT = 0; return; }
  const far = m.p.distanceTo(t.p), g = V().subVectors(m.goal, m.p); g.y = 0; m.goT -= dt; m.runT = (m.runT || 0) + dt;
  if (g.length() < .25 || m.goT <= 0) {
    let best = -9; const a = V(), b = V(); for (let i = 0; i < 14; i++) { a.set(R(-1.9, 2), 0, R(-1.4, 1.1)); bound(a); const L = a.distanceTo(m.p); if (L < .8) continue; let near = 9; for (const u of [.25, .5, .75]) near = Math.min(near, b.lerpVectors(m.p, a, u).distanceTo(t.p)); const v = a.distanceTo(t.p) + Math.min(near, 1.2) * 1.6 + R(0, .8); if (v > best) { best = v; m.goal.copy(a); } }
    m.goT = R(.7, 1.3); g.subVectors(m.goal, m.p); g.y = 0;
    // out of breath: short looks back at first, long puffing breaks when he is worn out
    if (m.bolt <= 0 && m.runT > lerp(4.2, 1.1, d) && far > .9) { m.runT = 0; m.rest = lerp(.35, 1.5, d); if (bubT <= 0) talk(pick(d > .5 ? PUFF : RUN), 1.6); return; }
  }
  const c = TIRED(d), wob = d > .38 ? Math.sin(S.t * 3) * .7 * d : Math.sin(S.t * 9) * .12; let sp = lerp(2.5, .5, Math.pow(d, .85)); if (m.bolt > 0) { m.bolt -= dt; sp *= lerp(1.45, 1.15, d); } if (atk && atk.go && !atk.free && !atk.k?.thrown) sp *= .5;
  turn(m, Math.atan2(g.x, g.z) + wob, dt, 10); m.p.x += Math.sin(m.ry) * sp * dt; m.p.z += Math.cos(m.ry) * sp * dt; bound(m.p);
  walkTo(M, 'M', c, c === 'Drunk Walk' ? 1.2 : clamp(sp / NAT[c], .7, 1.7), true); M.mood({ open: lerp(1.3, .7, d), brow: 1, ang: .8, mo: .55, mc: -.7 }, .15);
  m.foot = (m.foot || 0) - dt * sp; if (m.foot <= 0) { m.foot = .75; here(sfx.step); if (sp > 1.4) fx.dust(m.p, 3); }
}
function stepM(dt) {
  const d = hurtOf(), b = Math.sin(S.t * 2.1); let base = d < .3 ? SMUG(b) : STAND(b, d);
  m.p.addScaledVector(m.v, dt); m.v.multiplyScalar(Math.exp(-dt * (m.y > 0 ? 1.2 : 5.5))); const ox = m.p.x, oz = m.p.z; bound(m.p); if (Math.abs(ox - m.p.x) + Math.abs(oz - m.p.z) > .002 && m.v.length() > 1.3 && S.t - (m.bt || 0) > .5) { m.bt = S.t; if (ox !== m.p.x) m.v.x *= -.55; if (oz !== m.p.z) m.v.z *= -.55; M.sq = .7; here(sfx.boing); shake = Math.max(shake, .05); if (S.mode === 'play') { S.score += 25; fx.points(headM(), 'Abpraller +25', false, '#8dffb0'); hud(); } }
  if (m.y > 0 || m.vy > 0) { m.vy -= 10.5 * dt; m.y += m.vy * dt; const cap = ROOM.h - 1.86; if (m.y > cap && m.vy > 0) { m.y = cap; if (m.roof) { m.roof = false; m.vy = -.4; M.sq = .45; sfx.bong(); room.bump(5); shake = .13; fx.stars(headM(), 24); fx.confetti(headM(), 40, 1); } else m.vy = 0; } if (m.y <= 0) { m.y = 0; const v = -m.vy; m.vy = 0; M.sq = clamp(1 - v * .1, .35, .9); m.tilt = m.tv = 0; if (v > 1.5) { sfx.thud(); fx.dust(m.p, 14); shake = Math.max(shake, v * .012); if (v > 3 && S.mode === 'play') m.fall = true; } } }
  if (m.spin) { const k = Math.min(1, dt * 5.5), q = m.spin * k; m.ry += q; m.spin -= q; if (Math.abs(m.spin) < .15) m.spin = 0; }
  if (m.st === 'hit') { m.w -= dt; if (!m.spin && S.mode === 'play') turn(m, angTo(m.p, t.p), dt, 9); if (m.w <= 0 && m.y <= 0 && !m.spin) { if (m.fall) knockdown(); else { m.st = 'idle'; m.w = R(.35, .9); } } }
  else if (S.mode === 'play' && S.hits > 0 && (m.st === 'idle' || m.st === 'walk')) flee(dt, d);
  else if (m.st === 'idle') { m.w -= dt; turn(m, angTo(m.p, t.p), dt, 5); walkTo(M, 'M', '', 1, false); if (m.w <= 0) { m.st = 'walk'; let g; do g = V(R(-1.6, 2.1), 0, R(-1.1, .9)); while (g.distanceTo(t.p) < .9 || g.distanceTo(m.p) < .7); m.goal.copy(g); } }
  else if (m.st === 'walk' && S.mode !== 'title') { const g = V().subVectors(m.goal, m.p), l = g.length(), dr = d > .3, sp = dr ? lerp(.62, .40, d) : .62; if (l < .1 || (atk && !atk.free && atk.go)) { m.st = 'idle'; m.w = R(.5, 1.6); if (Math.random() < .55 && bubT <= 0 && !atk) talk(pick(d > .55 ? WEAK : TAUNT), 2.2); } else { const w = dr ? Math.sin(S.t * 2.4) * .55 * d : 0; turn(m, Math.atan2(g.x, g.z) + w, dt, 5); m.p.x += Math.sin(m.ry) * sp * dt; m.p.z += Math.cos(m.ry) * sp * dt; bound(m.p); walkTo(M, 'M', dr ? 'Drunk Walk' : 'Walking', dr ? 1.15 - d * .3 : .95, true); } }
  else if (m.st === 'cry') { if (S.mode === 'end') { const k = Math.min(1, dt * .9); m.p.x += (.95 - m.p.x) * k; m.p.z += (-.55 - m.p.z) * k; } turn(m, .25 - m.p.x * .15, dt, 5); base = STAND(b, .8); if (M.hurt.tears && Math.random() < dt * 14) { const h = M.b.Head.localToWorld(V(0, .13, .2)); fx.tear(h, Math.random() < .5 ? 1 : -1); } if (flag) { const c = flag.getObjectByName('cloth').geometry.attributes.position; for (let i = 0; i < c.count; i++) c.setZ(i, Math.sin(S.t * 7 + c.getX(i) * 16) * .03 * (c.getX(i) + .16) * 3); c.needsUpdate = true; } }
  M.hurt.cream = Math.max(0, M.hurt.cream - dt * .12);
  const v = loud(); if (v > .03) { M.over = { ...(M.over || M.baseEx || {}), mo: .08 + v * 1.15 }; M.overT = Math.max(M.overT || 0, .07); }   // the mouth follows the recorded voice
  M.lump.visible = !gear;
  M.root.position.set(m.p.x, m.y, m.p.z); M.root.rotation.y = m.ry; M.update(dt, base);
}
function stepThings(dt) {
  for (let i = shots.length - 1; i >= 0; i--) { const s = shots[i]; s.tm += dt; const u = Math.min(1, s.tm / s.d);
    if (s.ret) { const h = T.b.RightHand.getWorldPosition(V()); s.o.position.lerpVectors(s.a, h, u); s.o.position.y += Math.sin(u * 3.14) * .5; s.o.rotation.y += dt * 22; if (u >= 1) { scene.remove(s.o); shots.splice(i, 1); } continue; }
    const h = s.re === 'body' ? chestM() : headM(); s.o.position.lerpVectors(s.a, h, u); s.o.position.y += Math.sin(u * 3.14) * s.arc; if (s.k.id === 'pie') { s.o.rotation.set(1.4, 0, 0); s.o.lookAt(h); s.o.rotateX(Math.PI / 2); } else { s.o.rotation.x += dt * 13; s.o.rotation.y += dt * 9; }
    if (u >= 1) { strike(s.k, s.re, 1); if (s.back) { Object.assign(s, { ret: true, tm: 0, d: .38, a: s.o.position.clone() }); } else { scene.remove(s.o); shots.splice(i, 1); } } }
  for (let i = drops.length - 1; i >= 0; i--) { const s = drops[i]; s.tm += dt;
    if (s.fly) { s.fly.y -= 9 * dt; s.o.position.addScaledVector(s.fly, dt); s.o.rotation.x += dt * 6; s.o.rotation.z += dt * 4; if (s.o.position.y < .1) { s.o.position.y = .1; if (s.fly.y < -1) sfx.bong(); s.fly.y *= -.4; s.fly.x *= .5; s.fly.z *= .5; } if (s.tm > 3) { scene.remove(s.o); drops.splice(i, 1); } continue; }
    s.o.visible = s.tm >= 0; if (s.tm < 0) continue; const x = m.p.x + s.x, z = m.p.z + s.z; if (!s.done) { const y = s.h - s.tm * s.tm * 6.5; s.o.position.set(x, y, z); s.o.scale.setScalar(s.s * Math.min(1, s.tm * 9)); if (s.flat) s.o.rotation.y = m.ry; else s.o.rotation.z += dt * 5; const top = m.y + (s.flat ? 1.45 : 1.62) - Math.abs(s.z) * .2; if (y < top) { s.done = true; s.at = 0; strike(s.k, 'squash', 1, s.big || 5, V(x, top, z)); if (s.flat) { M.sq = .24; M.sqv = 0; sfx.boom(); shake = .16; fx.confetti(V(x, 1, z), 70); m.fall = true; m.w = 1; } else { scene.remove(s.o); drops.splice(i, 1); } } }
    else { s.at += dt; M.sq = Math.min(M.sq, s.at < .55 ? .3 : 9); const y = 1.0 - Math.min(s.at, .3) * 2.2 + (s.at > .55 ? (s.at - .55) * 3.4 : 0); s.o.position.set(x + (s.at > .55 ? (s.at - .55) * 1.6 : 0), Math.max(.28, y), z + (s.at > .55 ? (s.at - .55) * .8 : 0)); s.o.rotation.z = -(s.at > .55 ? (s.at - .55) * 3 : 0); s.o.scale.setScalar(s.s * clamp((1.6 - s.at) * 2, 0.001, 1)); if (s.at > 1.6) { scene.remove(s.o); drops.splice(i, 1); } } }
}
function camera(dt) {
  const wide = clamp(1.55 / cam.aspect, 1, 2.0), mid = V((t.p.x + m.p.x) / 2, 0, (t.p.z + m.p.z) / 2), sep = Math.abs(t.p.x - m.p.x); let e = V(mid.x * .85, 1.72, 4.25 + Math.max(0, sep - 1.4) * .5 + mid.z * .4), l = V(mid.x * .9, .72 + m.y * .3, mid.z * .5);
  if (S.mode === 'title') { e = V(.0, 1.35, 3.6); l = V(0, 1.12, 0); } if (atk?.pow) e.z -= .45; if (S.mode === 'end') { if (t.sit) { e = V(-.9, 1.45, 3.3); l = V(innerWidth < innerHeight ? -2.1 : -1.3, .62, -1); } else { e = V(mid.x * .6, 1.5, 4.1); l.y = .85; } }
  e.z = Math.min(4.9, l.z + (e.z - l.z) * (wide > 1 ? wide : 1)); const fov = (S.mode === 'play' ? 40 : 36) * (wide > 1.25 ? Math.min(1.75, 1 + (wide - 1.25) * .75) : 1); if (Math.abs(cam.fov - fov) > .1) { cam.fov = lerp(cam.fov, fov, .2); cam.updateProjectionMatrix(); }
  const k = 1 - Math.exp(-dt * 4); eyeP.lerp(e, k); look.lerp(l, k); shake *= Math.exp(-dt * 9); const q = calm ? 0 : shake; cam.position.set(eyeP.x + R(-q, q), eyeP.y + R(-q, q), eyeP.z); cam.lookAt(look.x + R(-q, q) * .5, look.y, look.z);
}
function frame(now) {
  requestAnimationFrame(frame); let dt = Math.min(.05, (now - last) / 1000 || .016); last = now; if (document.hidden) return;
  if (spd && S.mode === 'play') { spd.push(dt); if (spd.length > 90) { const av = spd.reduce((x, y) => x + y) / spd.length; if (av > .026 && dpr > .8) { dpr = Math.max(.75, dpr * .8); size(); spd = []; } else spd = av < .02 ? null : []; } }
  tick(dt); gl.render(scene, cam);
}
function tick(dt) {
  if (S.slowT > 0) { S.slowT -= dt; dt *= S.slow; } if (stop > 0) { stop -= dt; dt *= .08; } S.t += dt;
  if (S.mode === 'play') { S.idle += dt; if (S.idle > 3.2 && S.combo) { S.combo = 0; S.mult = 1; hud(); } for (const k of ['dbl', 'giant']) if (S[k] > 0) { S[k] -= dt; if (S[k] <= 0) { S[k] = 0; if (k === 'giant') S.giantOff = true; hud(); } } setHeat(clamp(S.combo / 20, 0, 1)); }
  if (S.mode !== 'load') { stepT_(dt); stepM(dt); stepThings(dt); } room.update(dt, S.t); fx.update(dt); camera(dt); if (M) { cam.updateMatrixWorld(); const e = cam.worldToLocal(headM()); place(e.x, e.y, e.z); } tickMusic();
  if (bubT > 0) { bubT -= dt; const [x, y] = fx.screen(headM().add(V(0, .30, 0))); bub.style.transform = `translate(${clamp(x, 110, innerWidth - 110)}px,${Math.max(cam.aspect < 1 ? 250 : 150, y)}px) translate(-50%,-100%)`; if (bubT <= 0) bub.classList.remove('on'); }
}

/* ---------- tool dock with real 3D thumbnails ---------- */
function dock() {
  const s = new THREE.Scene(), c = new THREE.PerspectiveCamera(24, 1, .1, 20), r = new THREE.WebGLRenderer({ antialias: true, alpha: true }); r.setSize(120, 120); r.toneMapping = THREE.NeutralToneMapping; s.add(new THREE.HemisphereLight('#fff', '#8893a5', 2.6)); const l = new THREE.DirectionalLight('#fff', 2.4); l.position.set(1, 2, 3); s.add(l); const box = new THREE.Box3(), z = V(), ctr = V();
  TOOLS.forEach((k, i) => {
    const b = document.createElement('button'), im = document.createElement('canvas'); im.width = im.height = 120; b.type = 'button'; b.title = k.name; b.setAttribute('aria-label', k.name); b.append(im); const n = document.createElement('span'); n.textContent = k.name; b.append(n); b.addEventListener('click', (e) => { e.stopPropagation(); initAudio(); choose(i); }); $('dock').append(b);
    const g = k.icon === 'fist' ? fist() : k.icon === 'boot' ? boot() : make[k.icon || k.held](); g.rotation.set(.25, k.id === 'pan' || k.id === 'keyboard' || k.id === 'pillow' ? .3 : -.7, k.held && !k.thrown ? -.7 : -.15); if (k.id === 'pie') g.rotation.x = .5; s.add(g); box.setFromObject(g); box.getSize(z); box.getCenter(ctr); const q = Math.max(z.x, z.y) * .62; c.position.set(ctr.x, ctr.y, ctr.z + q / Math.tan(.2094)); c.lookAt(ctr); r.render(s, c); im.getContext('2d').drawImage(r.domElement, 0, 0, 120, 120); s.remove(g);
  }); r.dispose(); r.forceContextLoss();
}
const st = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: .6 });
function fist() { const g = new THREE.Group(), sk = st('#f0a57c'), add = (x, y, z, a, b2, c) => { const q = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 16), sk); q.position.set(x, y, z); q.scale.set(a, b2, c); g.add(q); }; add(0, 0, 0, .09, .085, .07); for (let i = 0; i < 4; i++) add(-.066 + i * .044, .03, .055, .026, .042, .034); add(.02, -.03, .085, .055, .024, .024); const c = new THREE.Mesh(new THREE.CylinderGeometry(.062, .07, .09, 24), st('#22406a')); c.position.y = -.115; g.add(c); return g; }
function boot() { const g = new THREE.Group(), k = st('#23262d'), s = st('#a7a9ad'), a = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), k), c = new THREE.Mesh(new THREE.CylinderGeometry(.065, .07, .13, 24), st('#33588f')), b2 = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), s), h = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), k); a.scale.set(.075, .06, .12); a.position.set(0, 0, .06); h.scale.set(.07, .07, .075); h.position.set(0, .015, -.03); b2.scale.set(.085, .022, .155); b2.position.set(0, -.05, .035); c.position.set(0, .1, -.03); g.add(a, h, b2, c); return g; }

/* ---------- input ---------- */
const go = () => { initAudio(); if (S.mode === 'title') { S.mode = 'play'; newRound(); } else if (S.mode === 'end' && !$('panel').hidden) { S.round++; hush(); newRound(); } };
$('next').addEventListener('click', go); $('stage').addEventListener('pointerdown', (e) => { e.preventDefault(); initAudio(); attack(); }); for (const n of [1, 2, 3]) $('p' + n).addEventListener('click', () => { initAudio(); power(n); }); $('hit').addEventListener('click', () => { initAudio(); attack(); });
const mute = () => { setMuted(!isMuted()); $('mute').setAttribute('aria-pressed', isMuted()); $('mute').textContent = isMuted() ? 'Ton aus' : 'Ton an'; }; $('mute').addEventListener('click', mute);
addEventListener('keydown', (e) => { const k = e.key.toLowerCase(); key[k] = true; if (e.repeat && k !== ' ') return; if (k === ' ' || k === 'enter') { if (e.target.tagName === 'BUTTON' && k === 'enter') return; e.preventDefault(); if (S.mode === 'title' || S.mode === 'end') { if (!e.repeat) go(); } else attack(); } else if (k === 'f') power(); else if (k === 'e') choose(S.tool + 1); else if (k === 'q') choose(S.tool - 1); else if (k === 'm') mute(); else { const i = '1234567890-='.indexOf(k); if (i >= 0 && k) choose(i); } if (k.startsWith('arrow')) e.preventDefault(); });
addEventListener('keyup', (e) => { key[e.key.toLowerCase()] = false; }); addEventListener('blur', () => { for (const k in key) key[k] = false; });

/* ---------- boot ---------- */
const load = (s) => { $('pline').textContent = s; };
(async () => {
  try {
    const bin = async (n) => { const b = atob((await import(`../data/${n}.js`)).default), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u.buffer; };
    load('Tombik wird geweckt…'); T = await loadCharacter(await bin('T'), 'T'); load('Bully wird genervt…'); M = await loadCharacter(await bin('M'), 'M'); load('Tritte werden geübt…'); CL = buildClips((await import('../data/clips.js')).default, T);
    scene.add(T.root, M.root); t.p.set(-.52, 0, .2); t.ry = .35; m.p.set(.52, 0, .15); m.ry = -.3; dock(); choose(0, true); S.mode = 'title'; M.mood({ mc: 1, mo: .1 }); T.mood({ mc: -.35, ang: -.35 });
    const h = window.claude?.hot, st0 = (d) => { if (d?.round) { S.round = d.round; S.score = d.score || 0; S.total = d.total || 0; } }; h?.snapshot?.(() => ({ round: S.round, score: S.score, total: S.total })); if (h?.ready) h.ready(st0); else st0(h?.data);
    load('Klick, tippe oder drück die Leertaste zum Zuschlagen. Unten wählst du die Waffe.'); $('next').disabled = false; $('next').textContent = 'Stress rauslassen'; $('next').focus({ preventScroll: true }); hud();
  } catch (e) { console.error(e); load('Das Spiel konnte nicht geladen werden. Bitte lade die Seite neu.'); }
})();
requestAnimationFrame(frame);
window.game = { S, t, m, tick, attack, power, choose, strike, newRound, giveUp, get T() { return T; }, get M() { return M; }, get atk() { return atk; }, render: () => gl.render(scene, cam) };
