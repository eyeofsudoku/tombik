// Particles, comic bursts, puddles, floating points and big words.
import * as THREE from 'three';
const R = (a, b) => a + Math.random() * (b - a), D = new THREE.Object3D(), C = new THREE.Color(), V = new THREE.Vector3();
class Pool {
  constructor(scene, geo, mat, n) { this.m = new THREE.InstancedMesh(geo, mat, n); this.m.frustumCulled = false; this.m.castShadow = false; this.p = []; this.n = n; this.i = 0; D.scale.setScalar(0); D.updateMatrix(); for (let i = 0; i < n; i++) { this.p.push({ l: 0 }); this.m.setMatrixAt(i, D.matrix); this.m.setColorAt(i, C.set('#fff')); } scene.add(this.m); }
  add(o) { const k = this.i = (this.i + 1) % this.n; this.p[k] = Object.assign({ g: 9, dr: .6, rx: R(0, 6), ry: R(0, 6), wx: R(-9, 9), wy: R(-9, 9), sx: 1, sy: 1, sz: 1, b: .3 }, o, { L: o.l }); this.m.setColorAt(k, C.set(o.c)); this.m.instanceColor.needsUpdate = true; }
  step(dt) {
    let any = false; for (let i = 0; i < this.n; i++) { const p = this.p[i]; if (p.l <= 0 && !p.on) continue; any = true; p.on = p.l > 0; p.l -= dt; p.vy -= p.g * dt; const k = 1 - p.dr * dt; p.vx *= k; p.vz *= k; if (p.fl) { p.vy = Math.max(p.vy, -p.fl); p.vx += Math.sin(p.l * 7 + i) * dt * 1.5; } p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.y < .02) { p.y = .02; if (p.stick) { p.vx = p.vz = 0; p.wx = p.wy = 0; } else { p.vy *= -p.b; p.vx *= .6; p.vz *= .6; p.wx *= .5; } } p.rx += p.wx * dt; p.ry += p.wy * dt;
      D.position.set(p.x, p.y, p.z); D.rotation.set(p.rx, p.ry, 0); const s = p.l <= 0 ? 0 : p.s * Math.min(1, p.l / p.L * 3); D.scale.set(s * p.sx, s * p.sy, s * p.sz); D.updateMatrix(); this.m.setMatrixAt(i, D.matrix); }
    if (any) this.m.instanceMatrix.needsUpdate = true;
  }
}
const burstTex = () => { const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'); const star = (r, q, f) => { g.beginPath(); for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2, k = i % 2 ? r * q : r * (.86 + (i * 7 % 5) * .035); g.lineTo(128 + Math.cos(a) * k, 128 + Math.sin(a) * k); } g.closePath(); g.fillStyle = f; g.fill(); }; star(126, .62, '#20242c'); star(114, .62, '#fff'); star(82, .6, '#fff'); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; };
export const PARTY = ['#f0283a', '#ffc21a', '#ff6a1a', '#ffffff', '#38a8ff', '#c8101f'];
export function buildFx(scene, cam, layer) {
  const F = {}, std = (o) => new THREE.MeshStandardMaterial({ roughness: .5, ...o });
  const ball = new Pool(scene, new THREE.SphereGeometry(1, 10, 8), std({ roughness: .15 }), 420), chip = new Pool(scene, new THREE.BoxGeometry(1, 1, 1), std({ side: THREE.DoubleSide }), 420);
  const bt = burstTex(), bursts = [...Array(6)].map(() => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: bt, transparent: true, depthTest: false })); s.visible = false; s.renderOrder = 9; s.userData.l = 0; scene.add(s); return s; }); let bi = 0;
  const pud = [...Array(14)].map(() => { const m = new THREE.Mesh(new THREE.CircleGeometry(1, 28), new THREE.MeshStandardMaterial({ transparent: true, opacity: 0, roughness: .05, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 })); m.rotation.x = -Math.PI / 2; m.position.y = .006; m.userData.l = 0; scene.add(m); return m; }); let pi = 0;
  F.burst = (p, col, s = .5) => { const b = bursts[bi = (bi + 1) % 6]; b.position.copy(p); b.material.color.set(col); b.material.rotation = R(0, 6); b.userData.l = b.userData.L = .22; b.userData.s = s; b.visible = true; };
  F.water = (p, n = 46, col = '#5fc4ff') => { for (let i = 0; i < n; i++) { const a = R(0, 6.28), v = R(.6, 3.2); ball.add({ x: p.x, y: p.y, z: p.z, vx: Math.cos(a) * v, vy: R(-.4, 3.4), vz: Math.sin(a) * v, s: R(.012, .042), c: Math.random() < .3 ? '#d8f3ff' : col, l: R(.5, 1.1), b: .1 }); } F.puddle(p.x, p.z, R(.25, .42), col); };
  F.puddle = (x, z, r, c) => { const m = pud[pi = (pi + 1) % 14]; m.position.x = x + R(-.1, .1); m.position.z = z + R(-.1, .1); m.material.color.set(c); m.userData.l = 7; m.userData.r = r; m.scale.set(.05, .05, 1); };
  F.cream = (p, n = 34) => { for (let i = 0; i < n; i++) { const a = R(0, 6.28), v = R(.4, 2.4); ball.add({ x: p.x, y: p.y, z: p.z, vx: Math.cos(a) * v, vy: R(0, 2.8), vz: Math.sin(a) * v, s: R(.012, .04), c: Math.random() < .12 ? '#e8364a' : '#fff6e4', l: R(.7, 1.4), stick: true }); } };
  F.stars = (p, n = 9, cols = ['#ffd23d', '#fff2a8']) => { for (let i = 0; i < n; i++) { const a = R(0, 6.28), v = R(1, 3); chip.add({ x: p.x, y: p.y, z: p.z, vx: Math.cos(a) * v, vy: R(.6, 3), vz: Math.sin(a) * v * .7, s: R(.02, .042), sz: .4, c: cols[i % cols.length], l: R(.35, .7), g: 6 }); } };
  F.feathers = (p, n = 26) => { for (let i = 0; i < n; i++) { const a = R(0, 6.28), v = R(.5, 2); chip.add({ x: p.x, y: p.y, z: p.z, vx: Math.cos(a) * v, vy: R(.6, 2.4), vz: Math.sin(a) * v, s: R(.03, .06), sx: 1.6, sy: .08, sz: .6, c: '#ffffff', l: R(1.4, 2.8), g: 4, fl: .45, dr: 1.6, wx: R(-3, 3), wy: R(-3, 3) }); } };
  F.keys = (p, n = 22) => { for (let i = 0; i < n; i++) { const a = R(0, 6.28), v = R(.6, 2.6); chip.add({ x: p.x, y: p.y, z: p.z, vx: Math.cos(a) * v, vy: R(1, 3.6), vz: Math.sin(a) * v, s: .026, sy: .5, c: ['#f4f4f0', '#dcdcd6', '#ff6a5a', '#57b6ff'][i % 7 < 5 ? i % 2 : 2 + i % 2], l: R(1.2, 2.2) }); } };
  F.confetti = (p, n = 90, up = 4.2, w = 2.6) => { for (let i = 0; i < n; i++) { const a = R(0, 6.28), v = R(.2, w); chip.add({ x: p.x, y: p.y, z: p.z, vx: Math.cos(a) * v, vy: R(up * .4, up), vz: Math.sin(a) * v, s: R(.024, .044), sy: .1, sz: .6, c: PARTY[i % 6], l: R(1.6, 3.2), g: 5, fl: .9, dr: 1.1 }); } };
  F.tear = (p, sx) => ball.add({ x: p.x, y: p.y, z: p.z, vx: sx * R(.5, 1.1), vy: R(1.2, 1.9), vz: R(.1, .7), s: R(.012, .022), c: '#7fd0ff', l: .8, b: .1 });
  F.dust = (p, n = 12) => { for (let i = 0; i < n; i++) { const a = R(0, 6.28), v = R(.5, 1.4); ball.add({ x: p.x, y: .05, z: p.z, vx: Math.cos(a) * v, vy: R(.1, .7), vz: Math.sin(a) * v, s: R(.02, .05), c: '#a9c3e6', l: R(.3, .6), g: 1 }); } };
  F.screen = (p) => { V.copy(p).project(cam); return [(V.x * .5 + .5) * innerWidth, (-V.y * .5 + .5) * innerHeight]; };
  F.points = (p, txt, big, col) => { const e = document.createElement('div'), [x, y] = F.screen(p); e.className = 'pts' + (big ? ' big' : ''); e.textContent = txt; e.style.left = Math.max(50, Math.min(innerWidth - 50, x + R(-26, 26))) + 'px'; e.style.top = Math.max(90, y - 20) + 'px'; if (col) e.style.color = col; layer.append(e); setTimeout(() => e.remove(), 900); };
  F.word = (txt, sub, col) => { layer.querySelectorAll('.word').forEach((e) => e.remove()); const e = document.createElement('div'); e.className = 'word'; const a = document.createElement('b'), b = document.createElement('span'); a.textContent = txt; b.textContent = sub || ''; e.style.setProperty('--c', col); e.append(a, b); layer.append(e); setTimeout(() => e.remove(), 1500); };
  F.update = (dt) => { ball.step(dt); chip.step(dt); for (const b of bursts) if (b.visible) { b.userData.l -= dt; const u = 1 - b.userData.l / b.userData.L; b.scale.setScalar(b.userData.s * (.5 + .7 * u)); b.material.opacity = Math.min(1, (1 - u) * 2.5); if (u >= 1) b.visible = false; }
    for (const m of pud) if (m.userData.l > 0) { m.userData.l -= dt; const s = m.userData.r * Math.min(1, (7 - m.userData.l) * 6); m.scale.set(s, s * .8, 1); m.material.opacity = Math.min(.42, m.userData.l * .15); } };
  return F;
}
