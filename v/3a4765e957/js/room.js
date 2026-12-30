// One office: blue carpet, grey walls, pendant lamp, water cooler, closed door, window, red armchair.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
export const ROOM = { x: 3.6, z0: -2.5, z1: 2.6, h: 3.0 };
export const CHAIR = { x: -2.55, z: -1.35, ry: .62, h: .72, sit: .25 }; // h: height scale, low enough for Tombik's short legs; sit: how far forward he sits
export const COOLER = { x: 2.95, z: -2.12 };
const tex = (w, h, f, rx, ry) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; if (rx) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); } return t; };
const std = (color, roughness = .8, o = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...o });
const rbox = (w, h, d, r, m) => { const k = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 5, r), m); k.castShadow = k.receiveShadow = true; return k; };
const at = (o, x, y, z) => { o.position.set(x, y, z); return o; };

const FIGHT = (h) => (h < .75 ? h * .16 : .58);   // red to gold, with a flash of electric blue
export function buildRoom(scene) {
  const R = {}, g = new THREE.Group(); scene.add(g); const W = ROOM.x * 2, D = ROOM.z1 - ROOM.z0 + 2, zc = (ROOM.z0 + ROOM.z1 + 2) / 2;
  const carpet = tex(512, 512, (c, w, h) => {
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { c.fillStyle = (i + j) % 2 ? '#2f5f9e' : '#2b5893'; c.fillRect(i * w / 2, j * h / 2, w / 2, h / 2); }
    for (let i = 0; i < 26000; i++) { c.fillStyle = `rgba(${Math.random() < .5 ? '12,30,70' : '130,175,225'},${Math.random() * .30})`; c.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
    c.strokeStyle = 'rgba(10,26,60,.35)'; c.lineWidth = 2; c.strokeRect(0, 0, w / 2, h / 2); c.strokeRect(w / 2, h / 2, w / 2, h / 2);
  }, W / 1.6, D / 1.6);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), std('#ffffff', .97, { map: carpet })); floor.rotation.x = -Math.PI / 2; floor.position.z = zc; floor.receiveShadow = true; g.add(floor);
  const wall = std('#c6c8cb', .95); R.wall = wall;
  // back wall with a real opening for the window
  const win = { x: -.75, y: 1.62, w: 1.7, h: 1.25 }, sh = new THREE.Shape(); sh.moveTo(-ROOM.x, 0); sh.lineTo(ROOM.x, 0); sh.lineTo(ROOM.x, ROOM.h); sh.lineTo(-ROOM.x, ROOM.h); const ho = new THREE.Path(); const [a, b, c2, d] = [win.x - win.w / 2, win.x + win.w / 2, win.y - win.h / 2, win.y + win.h / 2]; ho.moveTo(a, c2); ho.lineTo(a, d); ho.lineTo(b, d); ho.lineTo(b, c2); sh.holes.push(ho);
  const back = new THREE.Mesh(new THREE.ShapeGeometry(sh), wall); back.position.z = ROOM.z0; back.receiveShadow = true; g.add(back);
  for (const s of [-1, 1]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(D, ROOM.h), wall); m.position.set(ROOM.x * s, ROOM.h / 2, zc); m.rotation.y = -s * Math.PI / 2; m.receiveShadow = true; g.add(m); }
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(W, D), std('#e4e4e2', 1)); ceil.rotation.x = Math.PI / 2; ceil.position.set(0, ROOM.h, zc); g.add(ceil);
  const white = std('#eceae5', .5); g.add(at(rbox(W, .12, .03, .008, white), 0, .06, ROOM.z0 + .015)); for (const s of [-1, 1]) g.add(at(rbox(.03, .12, D, .008, white), s * (ROOM.x - .015), .06, zc));
  // outside
  const view = tex(1024, 768, (c, w, h) => { const q = c.createLinearGradient(0, 0, 0, h); q.addColorStop(0, '#5fb2ec'); q.addColorStop(.7, '#d3ecf8'); q.addColorStop(1, '#f4ead2'); c.fillStyle = q; c.fillRect(0, 0, w, h);
    const row = (y, col, lit, n, hm) => { let x = -20, k = 7; while (x < w) { const bw = 60 + (k = k * 73 % 101) * .8, bh = hm * (.45 + (k % 37) / 50); c.fillStyle = col; c.fillRect(x, y - bh, bw, h); c.fillStyle = lit; for (let i = 10; i < bw - 12; i += 17) for (let j = 14; j < bh; j += 22) c.fillRect(x + i, y - bh + j, 9, 12); x += bw + 6 + k % 14; } };
    row(620, '#9fc0d6', 'rgba(255,255,255,.35)', 0, 300); row(700, '#6f93ad', 'rgba(230,245,255,.45)', 0, 260);
    c.fillStyle = '#4f9a57'; for (let i = 0; i < 20; i++) { c.beginPath(); c.arc(i * 56 + (i * 37 % 20), 750, 46 + i * 13 % 22, 0, 7); c.fill(); } });
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 2.5), new THREE.MeshBasicMaterial({ map: view, toneMapped: false, color: '#dfe6ea' })); sky.position.set(win.x, win.y, ROOM.z0 - .55); g.add(sky);
  R.clouds = []; for (let i = 0; i < 3; i++) { const m = new THREE.Group(); for (const [x, y, r] of [[0, 0, .1], [.11, .02, .12], [.23, 0, .09], [-.09, -.01, .07]]) { const s = new THREE.Mesh(new THREE.CircleGeometry(r, 20), new THREE.MeshBasicMaterial({ color: '#fff', toneMapped: false })); s.position.set(x, y, 0); m.add(s); } m.position.set(win.x - 1.2 + i * .9, win.y + .33 + (i % 2) * .14, ROOM.z0 - .5); g.add(m); R.clouds.push(m); } R.win = win;
  for (const [w, h, x, y] of [[win.w + .14, .07, 0, win.h / 2 + .035], [.07, win.h, -win.w / 2 - .035, 0], [.07, win.h, win.w / 2 + .035, 0], [.045, win.h, 0, 0]]) g.add(at(rbox(w, h, .11, .012, white), win.x + x, win.y + y, ROOM.z0));
  g.add(at(rbox(win.w + .3, .05, .24, .015, white), win.x, win.y - win.h / 2 - .03, ROOM.z0 + .06));
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(win.w, win.h), new THREE.MeshStandardMaterial({ color: '#dff3ff', transparent: true, opacity: .10, roughness: .05, metalness: .3 })); glass.position.set(win.x, win.y, ROOM.z0 - .02); g.add(glass);
  // closed door
  const dx = 1.55, wood = tex(256, 512, (c, w, h) => { c.fillStyle = '#b98b5d'; c.fillRect(0, 0, w, h); for (let i = 0; i < 90; i++) { c.strokeStyle = `rgba(${Math.random() < .5 ? '90,55,28' : '225,180,130'},.16)`; c.lineWidth = 1 + Math.random() * 3; const x = Math.random() * w; c.beginPath(); c.moveTo(x, 0); c.bezierCurveTo(x + 14, h * .3, x - 14, h * .6, x + 6, h); c.stroke(); } });
  const door = new THREE.Group(); door.position.set(dx, 0, ROOM.z0); g.add(door); R.door = door; const dm = std('#ffffff', .55, { map: wood });
  door.add(at(rbox(.92, 2.08, .05, .008, dm), 0, 1.05, .03)); for (const y of [.58, 1.5]) for (const [w, h, z, m] of [[.62, y > 1 ? .80 : .66, .056, std('#a97c50', .6)], [.56, y > 1 ? .74 : .60, .062, dm]]) door.add(at(rbox(w, h, .012, .005, m), 0, y, z));
  for (const x of [-.51, .51]) door.add(at(rbox(.09, 2.2, .09, .012, white), x, 1.1, .03)); door.add(at(rbox(1.11, .09, .09, .012, white), 0, 2.16, .03));
  const steel = std('#c9ccd0', .25, { metalness: .85 }); const kn = new THREE.Mesh(new THREE.CylinderGeometry(.012, .012, .13, 12), steel); kn.rotation.z = Math.PI / 2; door.add(at(kn, -.33, 1.02, .115)); const kp = new THREE.Mesh(new THREE.CylinderGeometry(.03, .03, .02, 20), steel); kp.rotation.x = Math.PI / 2; door.add(at(kp, -.38, 1.02, .065)); const ks = new THREE.Mesh(new THREE.CylinderGeometry(.01, .01, .06, 10), steel); ks.rotation.x = Math.PI / 2; door.add(at(ks, -.38, 1.02, .09));
  // water cooler
  const wc = new THREE.Group(); wc.position.set(COOLER.x, 0, COOLER.z); wc.rotation.y = -.35; g.add(wc); R.cooler = wc; const body = std('#f1f3f4', .4), grey = std('#7d8790', .45);
  wc.add(at(rbox(.36, 1.0, .36, .04, body), 0, .5, 0), at(rbox(.27, .24, .05, .02, grey), 0, .73, .17), at(rbox(.25, .025, .13, .01, grey), 0, .60, .22)); for (const [x, c] of [[-.06, '#2f7fe0'], [.06, '#e0473a']]) { wc.add(at(rbox(.035, .05, .06, .01, std(c, .4)), x, .80, .215)); const t = new THREE.Mesh(new THREE.CylinderGeometry(.01, .012, .04, 10), steel); wc.add(at(t, x, .765, .225)); }
  const pr = [[0, 0], [.055, 0], [.055, .06], [.145, .12], [.150, .16], [.144, .20], [.150, .24], [.144, .28], [.150, .32], [.145, .40], [.12, .45], [0, .47]].map((p) => new THREE.Vector2(p[0], p[1]));
  const bottle = new THREE.Mesh(new THREE.LatheGeometry(pr, 36), new THREE.MeshPhysicalMaterial({ color: '#7cc4f2', roughness: .08, transparent: true, opacity: .45, side: THREE.DoubleSide, depthWrite: false })); wc.add(at(bottle, 0, .99, 0)); const wa = new THREE.Mesh(new THREE.CylinderGeometry(.137, .137, .24, 30), new THREE.MeshStandardMaterial({ color: '#3f9fe6', roughness: .1, transparent: true, opacity: .55 })); wc.add(at(wa, 0, 1.235, 0));
  R.bub = []; for (let i = 0; i < 9; i++) { const m = new THREE.Mesh(new THREE.SphereGeometry(.007 + (i % 3) * .004, 8, 8), new THREE.MeshBasicMaterial({ color: '#e9f7ff', transparent: true, opacity: .8 })); m.userData.p = i / 9; m.position.x = Math.sin(i * 2.3) * .08; m.position.z = Math.cos(i * 1.7) * .08; wc.add(m); R.bub.push(m); }
  // red armchair
  const ch = new THREE.Group(); ch.position.set(CHAIR.x, 0, CHAIR.z); ch.rotation.y = CHAIR.ry; ch.scale.y = CHAIR.h; g.add(ch); R.chair = ch; const red = std('#b81f24', .62), red2 = std('#c92a2d', .6);
  ch.add(at(rbox(.98, .30, .86, .08, red), 0, .27, 0), at(rbox(.66, .17, .70, .075, red2), 0, .43, .06)); const bk = rbox(.94, .82, .24, .11, red); bk.rotation.x = -.16; ch.add(at(bk, 0, .74, -.36)); const bc = rbox(.64, .52, .16, .075, red2); bc.rotation.x = -.16; ch.add(at(bc, 0, .74, -.24));
  for (const s of [-1, 1]) { ch.add(at(rbox(.20, .42, .84, .09, red), s * .43, .46, .02)); const rl = new THREE.Mesh(new THREE.CapsuleGeometry(.105, .66, 8, 20), red); rl.rotation.x = Math.PI / 2; rl.castShadow = rl.receiveShadow = true; ch.add(at(rl, s * .44, .64, .03)); for (const z of [-.34, .34]) { const l = new THREE.Mesh(new THREE.CylinderGeometry(.03, .02, .13, 14), std('#3a2416', .5)); l.castShadow = true; ch.add(at(l, s * .38, .065, z)); } }
  const btn = new THREE.SphereGeometry(.014, 10, 8); for (const [x, y] of [[-.16, .86], [.16, .86], [0, .74], [-.16, .62], [.16, .62]]) { const m = new THREE.Mesh(btn, std('#7d1015', .4)); ch.add(at(m, x, y, -.155 + (y - .74) * -.16)); }
  // pendant lamp
  const lamp = new THREE.Group(); lamp.position.set(0, ROOM.h, .1); g.add(lamp); R.lamp = lamp; const cord = new THREE.Mesh(new THREE.CylinderGeometry(.007, .007, .5, 8), std('#222')); lamp.add(at(cord, 0, -.25, 0)); const shade = new THREE.Mesh(new THREE.LatheGeometry([[.035, 0], [.05, -.03], [.16, -.10], [.27, -.20], [.285, -.23]].map((p) => new THREE.Vector2(p[0], p[1])), 40), std('#2c3036', .4, { side: THREE.DoubleSide, metalness: .3 })); lamp.add(at(shade, 0, -.48, 0)); R.bulb = new THREE.Mesh(new THREE.SphereGeometry(.075, 20, 16), new THREE.MeshBasicMaterial({ color: '#fff3d0', toneMapped: false })); lamp.add(at(R.bulb, 0, -.63, 0));
  const spot = R.spot = new THREE.SpotLight('#fff0d6', 13, 9, 1.15, .8, .9); spot.position.set(0, -.55, 0); lamp.add(spot); const tg = new THREE.Object3D(); tg.position.set(0, -3, 0); lamp.add(tg); spot.target = tg; spot.castShadow = true; spot.shadow.mapSize.set(1536, 1536); spot.shadow.camera.near = .3; spot.shadow.camera.far = 6; spot.shadow.bias = -.0006; spot.shadow.normalBias = .02; spot.shadow.radius = 5;
  R.hemi = new THREE.HemisphereLight('#eef4ff', '#8390a8', 1.75); scene.add(R.hemi);
  const key = R.key = new THREE.DirectionalLight('#ffffff', 1.25); key.position.set(1.5, 3, 5); scene.add(key); const day = new THREE.DirectionalLight('#cfe6ff', .5); day.position.set(-1, 2.2, -4); scene.add(day);
  R.disco = [0, 1].map((i) => { const p = new THREE.PointLight('#ff3d81', 0, 7, 1.5); p.position.set(i ? 2.4 : -2.4, 1.9, 1.1); scene.add(p); return p; });
  R.sw = new THREE.Vector2(); R.swv = new THREE.Vector2(.02, 0); R.party = 0; R.dim = 0; R.hue = 0;
  R.bump = (k) => { R.swv.x += (Math.random() - .5) * k; R.swv.y += (Math.random() - .5) * k; };
  const cBase = new THREE.Color('#fff0d6'), tmp = new THREE.Color();
  R.update = (dt, t) => {
    R.swv.addScaledVector(R.sw, -dt * 14).multiplyScalar(1 - dt * .7); R.sw.addScaledVector(R.swv, dt); lamp.rotation.set(R.sw.x, 0, R.sw.y);
    for (const m of R.clouds) { m.position.x += dt * .035; if (m.position.x > win.x + 1.3) m.position.x = win.x - 1.4; } for (const m of R.bub) { m.userData.p = (m.userData.p + dt * .22) % 1; m.position.y = 1.12 + m.userData.p * .23; }
    R.party = Math.max(0, R.party - dt * .75); R.hue = (R.hue + dt * .9) % 1; const p = Math.min(1, R.party);
    tmp.setHSL(FIGHT(R.hue), 1, .6); spot.color.copy(cBase).lerp(tmp, p * .6); R.bulb.material.color.set('#fff3d0').lerp(tmp, p * .7); spot.intensity = 13 * (1 - R.dim * .75) * (1 + p * .5);
    R.hemi.intensity = 1.75 * (1 - R.dim * .7) * (1 - p * .35); key.intensity = 1.25 * (1 - R.dim * .75) * (1 - p * .3); R.disco.forEach((d, i) => { d.color.setHSL(FIGHT((R.hue + .33 + i * .4) % 1), 1, .52); d.intensity = p * 15 + R.dim * 6; });
  };
  return R;
}
