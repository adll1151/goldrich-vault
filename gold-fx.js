// 황금 금고 당첨 연출(3D). 당첨된 사람의 화면에서만 불러온다. 금고 문이 열리며 금화가 쏟아진다.
import { THREE, EffectComposer, RenderPass, UnrealBloomPass, ShaderPass, NOISE, SPARK_VS, SPARK_FS, FINAL } from "./dia-fx.js?3";

const V2 = (x, y) => new THREE.Vector2(x, y), TAU = Math.PI * 2;
const ease = (t, a, b) => { const x = Math.min(1, Math.max(0, (t - a) / (b - a))); return x * x * (3 - 2 * x); };
// 여러 도형을 하나로 합친다
function merge(list) {
  const gs = list.map(g => g.index ? g.toNonIndexed() : g), n = gs.reduce((a, g) => a + g.attributes.position.count, 0), P = new Float32Array(n * 3), N = new Float32Array(n * 3); let o = 0;
  for (const g of gs) { P.set(g.attributes.position.array, o); N.set(g.attributes.normal.array, o); o += g.attributes.position.array.length; }
  const out = new THREE.BufferGeometry(); out.setAttribute("position", new THREE.BufferAttribute(P, 3)); out.setAttribute("normal", new THREE.BufferAttribute(N, 3)); return out;
}
// 돌려 깎기: 모서리마다 따로 돌려서 각이 또렷하다. 축은 화면 쪽(z)
const turn = (pts, seg) => { const g = merge(pts.slice(1).map((p, i) => new THREE.LatheGeometry([V2(...pts[i]), V2(...p)], seg))); g.rotateX(Math.PI / 2); return g; };
function star(r, depth, z) {
  const s = new THREE.Shape(); for (let i = 0; i <= 10; i++) { const a = i / 10 * TAU + Math.PI / 2, q = i % 2 ? r * .45 : r; i ? s.lineTo(Math.cos(a) * q, Math.sin(a) * q) : s.moveTo(Math.cos(a) * q, Math.sin(a) * q); }
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false }); g.translate(0, 0, z); return g;
}
// 금속은 비칠 것이 있어야 금속으로 보인다: 어두운 방에 조명판 몇 개
function studio(renderer) {
  const room = new THREE.Scene(), put = (color, power, w, h, x, y, z) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); room.add(m); };
  room.add(new THREE.Mesh(new THREE.SphereGeometry(20, 24, 16), new THREE.MeshBasicMaterial({ color: "#2a1608", side: THREE.BackSide })));
  put("#fff4dc", 9, 9, 3, 0, 9, 5); put("#ffe2a8", 6, 3, 9, -9, 2, 4); put("#ffffff", 5, 1.2, 10, 8, 3, 5); put("#ff9a3c", 3, 8, 3, 3, -8, 4); put("#ff5a3c", 2.5, 4, 5, 10, -3, -3); put("#fff0c8", 3.2, 9, 1.8, -3, 5.5, 11); put("#ffdf9c", .75, 4, 6, 5, .5, 12); put("#ffc870", .42, 8, 7, -4, -2.5, 12.5); put("#ffffff", 4.2, .7, 8, -1.6, 1, 13); put("#ffffff", 2.4, .3, 8, -.6, 1, 13);
  const p = new THREE.PMREMGenerator(renderer), t = p.fromScene(room, .015).texture; p.dispose(); return t;
}
const FULL = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`;
const BG = `uniform float time, asp, party, beat, leak; varying vec2 vUv; ${NOISE}
void main(){ vec2 p = (vUv - vec2(.5, .56)) * vec2(asp, 1.); float r = length(p), a = atan(p.y, p.x);
  vec3 c = mix(vec3(.045,.010,.007), vec3(.004,.001,.001), smoothstep(0., .95, r));
  float fog = fbm(p * 2.4 + vec2(time * .05, -time * .09) + fbm(p * 3.2 - time * .06) * 1.2);
  c += mix(vec3(.50,.05,.03), vec3(.62,.30,.04), fbm(p * 1.5 + 4.)) * fog * fog * (.10 + party * .30);
  float ray = pow(vn(vec2(a * 5.1 + 40., time * .3)), 3.) + .8 * pow(vn(vec2(a * 13. + 90., time * .45 + 7.)), 4.) + .5 * pow(vn(vec2(a * 31. + 150., time * .8)), 5.);
  c += mix(vec3(1.,.72,.26), vec3(1.,.26,.07), smoothstep(.08, .7, r)) * ray * smoothstep(0., .25, 3.14159 - abs(a)) * exp(-r * 1.5) * party * (.30 + beat * .30);
  c += vec3(1.,.66,.24) * exp(-r * r * 8.) * party * (.10 + beat * .12);
  gl_FragColor = vec4(c, 1.); }`;
// 문틈과 열린 문에서 앞으로 뻗어 나오는 빛
const BEAM = `uniform float et; uniform float time, asp, leak; uniform vec2 at; varying vec2 vUv; ${NOISE}
void main(){ vec2 p = (vUv - at) * vec2(asp, 1.); float r = length(p), a = atan(p.y, p.x);
  float ray = .25 + pow(vn(vec2(a * 6. + 40., time * .7)), 2.) + .8 * pow(vn(vec2(a * 17. + 90., time * 1.1 + 7.)), 3.);
  ray = mix(.55, ray, smoothstep(0., .25, 3.14159 - abs(a)));
  gl_FragColor = vec4(vec3(1.,.70,.28) * ray * exp(-r * mix(5.5, 1.5, clamp(leak, 0., 1.))) * leak * .5 * (et > 0. && et < 1.2 ? .35 : 1.), 1.); }`;

// 에픽빔: 메이플에서 귀한 아이템이 나올 때 터지는 빛. 가는 줄기 하나 → 굵은 흰 광선 → 부채꼴로 우르르 → 얇아지며 사라진다.
// 광선마다 [위쪽 기준 각도(오른쪽 +), 시작(초), 굵기(각도)]
const RAYS = [[33, 0, 9], [-21, .20, 8], [-60, .25, 13], [-97, .32, 9], [69, .27, 14], [101, .35, 8], [-3, .23, 3.5], [14, .30, 2.6], [-41, .28, 3.2], [49, .31, 3.4], [-79, .27, 2.6], [85, .36, 3.2], [-122, .38, 5], [124, .40, 5]];
const EPIC_LEN = 1.35, EPIC = `uniform float et, asp, epow; uniform vec2 at; uniform vec3 rays[${RAYS.length}]; varying vec2 vUv; ${NOISE}
void main(){ if(et < 0. || et > ${EPIC_LEN}) discard;
  vec2 p = (vUv - at) * vec2(asp, 1.); float r = length(p), a = atan(p.x, p.y); vec3 c = vec3(0.);
  float side = smoothstep(-.9, 1.1, a);
  vec3 tint = mix(vec3(.42,.16,1.), vec3(1.,.42,.10), side); tint = mix(tint, vec3(1.,.10,.80), exp(-a * a * 1.8) * .9);
  float peak = smoothstep(.22, .5, et) * (1. - smoothstep(.66, 1.2, et));
  for(int i=0;i<${RAYS.length};i++){
    float t = et - rays[i].y; if(t < 0.) continue;
    float grow = smoothstep(0., .16, t), fade = 1. - smoothstep(.62, 1.18, et + rays[i].x * .06), w = rays[i].z * .62 * grow * (fade * .92 + .08) * (1. + .05 * sin(et * 60. + rays[i].x * 9.));
    float d = abs(a - rays[i].x - sign(rays[i].x) * t * .10) ; d = min(d, 6.28318 - d);
    float reach = smoothstep(t * 9. + .05, t * 9. - .25, r), on = reach * smoothstep(0., .25, fade + .02);
    c += on * (vec3(.95) * (1. - smoothstep(w * .72, w, d)) + tint * .55 * exp(-pow(d / (w * 1.5 + .012), 2.)));
  }
  float fan = .55 + .45 * step(.5, vn(vec2(a * 9. + 30., 2.))) ;                                  // 광선 사이를 채우는 반투명한 보라·자주·주황
  c += tint * fan * peak * .62 * exp(-r * .55) * smoothstep(2.5, 1.7, abs(a));
  vec2 g = vec2(a * 26. / 6.28318 * 2., r * 3.2 - et * 9.), id = floor(g), f = fract(g) - .5;      // 바깥으로 튀는 흰 조각
  float k = h21(id + 7.), on = step(.62, k) * peak * smoothstep(.12, .3, r);
  c += vec3(.9) * on * (1. - smoothstep(.03, .07, abs(f.x + (k - .8) * 1.4) * r * .6 + .01)) * (1. - smoothstep(.22, .34, abs(f.y)));
  c += vec3(1.,.93,1.) * (.9 * exp(-r * r * 60.) * smoothstep(0., .3, et) * (1. - smoothstep(.75, ${EPIC_LEN}, et)) + .06 * peak * exp(-r * 1.6));
  gl_FragColor = vec4(c * epow, 1.); }`;

export function createGoldFx(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace; renderer.toneMapping = THREE.NoToneMapping;
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(35, 1, .1, 60); cam.position.z = 10; scene.environment = studio(renderer);
  const U = { time: { value: 0 }, asp: { value: 1 }, party: { value: 0 }, beat: { value: 0 }, leak: { value: 0 }, et: { value: -1 }, epow: { value: 1 }, rays: { value: RAYS.map(([a, t, w]) => new THREE.Vector3(a * Math.PI / 180, t, w * Math.PI / 180)) }, at: { value: new THREE.Vector2(.5, .565) } };
  const quad = (frag, order, opt) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: U, vertexShader: FULL, fragmentShader: frag, depthTest: false, depthWrite: false, ...opt })); m.frustumCulled = false; m.renderOrder = order; scene.add(m); return m; };
  quad(BG, -10); quad(BEAM, 6, { blending: THREE.AdditiveBlending, transparent: true }); const epicQuad = quad(EPIC, 7, { blending: THREE.AdditiveBlending, transparent: true }); epicQuad.visible = false;
  const epic = (k = .6) => { U.et.value = 0; U.epow.value = k; epicQuad.visible = true; };

  const metal = (r, g, b, rough, env = 1) => new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(r, g, b), metalness: 1, roughness: rough, envMapIntensity: env, side: THREE.DoubleSide });
  const gold = metal(1, .60, .14, .24, 1.05), pale = metal(1, .74, .34, .14, 1.2), deep = metal(.62, .30, .06, .38, .9);
  const red = new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(.30, .012, .016), metalness: .2, roughness: .34, envMapIntensity: .55 });

  // 금고 몸통
  const vault = new THREE.Group(); vault.scale.setScalar(.8); vault.position.y = .45; scene.add(vault);
  const mesh = (g, m, parent = vault) => { const x = new THREE.Mesh(g, m); parent.add(x); return x; };
  const plate = (w, r, hole, depth, bevel) => { const s = new THREE.Shape(), h = w / 2; s.moveTo(-h + r, -h); s.lineTo(h - r, -h); s.absarc(h - r, -h + r, r, -Math.PI / 2, 0); s.lineTo(h, h - r); s.absarc(h - r, h - r, r, 0, Math.PI / 2); s.lineTo(-h + r, h); s.absarc(-h + r, h - r, r, Math.PI / 2, Math.PI); s.lineTo(-h, -h + r); s.absarc(-h + r, -h + r, r, Math.PI, Math.PI * 1.5);
    const q = new THREE.Path(); if (hole.r) q.absarc(0, 0, hole.r, 0, TAU, true); else { const k = hole.w / 2, c = hole.c; q.moveTo(-k + c, -k); q.absarc(-k + c, -k + c, c, Math.PI * 1.5, Math.PI, true); q.absarc(-k + c, k - c, c, Math.PI, Math.PI / 2, true); q.absarc(k - c, k - c, c, Math.PI / 2, 0, true); q.absarc(k - c, -k + c, c, 0, -Math.PI / 2, true); }
    s.holes.push(q); return new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 4, curveSegments: 48 }); };
  mesh(plate(4.9, .5, { r: 1.86 }, .5, .05), red).position.z = -.62;
  mesh(plate(5.1, .6, { w: 4.55, c: .42 }, .62, .07), gold).position.z = -.66;
  mesh(turn([[1.78, -.1], [1.78, .1], [1.86, .16], [2.0, .16], [2.06, .06], [2.06, -.1]], 96), pale);
  mesh(turn([[1.8, .02], [1.8, -2.4]], 64), deep);
  const rivets = []; for (let i = 0; i < 4; i++) for (const k of [-1, -.62, 0, .62]) { const g = new THREE.SphereGeometry(k === -1 ? .13 : .085, 16, 10), u = k * 2.02, v = 2.02, c = [[u, v], [v, -u], [-u, -v], [-v, u]][i]; g.scale(1, 1, .6); g.translate(c[0] * (k === -1 ? .985 : 1.0), c[1] * (k === -1 ? .985 : 1.0), .0); rivets.push(g); }
  mesh(merge(rivets), pale);
  const hinge = []; for (const y of [-.75, .75]) { const g = new THREE.CylinderGeometry(.15, .15, .62, 20); g.translate(-1.98, y, .2); hinge.push(g); } mesh(merge(hinge), pale);
  const core = mesh(new THREE.CircleGeometry(1.8, 48), new THREE.MeshBasicMaterial({ color: 0 })); core.position.z = -1.7;
  const rim = mesh(new THREE.RingGeometry(1.7, 1.79, 96), new THREE.MeshBasicMaterial({ color: 0 })); rim.position.z = .02;

  // 문: 왼쪽 경첩을 축으로 앞으로 열린다
  const door = new THREE.Group(), face = new THREE.Group(); door.position.set(-1.84, 0, .02); face.position.x = 1.84; door.add(face); vault.add(door);
  mesh(turn([[0, .1], [.98, .1], [1.02, .2], [1.12, .2], [1.16, .06], [1.42, .06], [1.46, .24], [1.62, .24], [1.7, .14], [1.7, -.34], [1.55, -.42], [0, -.42]], 96), gold, face);
  mesh(turn([[1.17, .066], [1.41, .066]], 96), red, face);
  const ticks = []; for (let i = 0; i < 60; i++) { const big = i % 5 === 0, g = new THREE.BoxGeometry(big ? .035 : .016, big ? .15 : .09, .03); g.translate(0, 1.29, .08); g.rotateZ(i / 60 * TAU); ticks.push(g); } mesh(merge(ticks), pale, face);
  const wheel = new THREE.Group(); wheel.position.z = .42; face.add(wheel);
  const spokes = [new THREE.TorusGeometry(.72, .075, 16, 72)]; for (let i = 0; i < 5; i++) { const a = i / 5 * TAU, g = new THREE.CylinderGeometry(.05, .065, .98, 14), b = new THREE.SphereGeometry(.115, 20, 14); g.translate(0, .49, 0); g.rotateZ(a); b.translate(0, 1.0, 0); b.rotateZ(a); spokes.push(g, b); }
  mesh(merge(spokes), pale, wheel); mesh(turn([[0, .16], [.2, .14], [.29, .04], [.29, -.36], [.36, -.36]], 48), gold, wheel); mesh(star(.17, .05, .13), pale, wheel);
  const bolts = []; for (let i = 0; i < 8; i++) { const a = (i + .5) / 8 * TAU, g = new THREE.CylinderGeometry(.1, .1, .34, 18), b = mesh(g, pale, face); b.rotation.z = a; b.userData.a = a; bolts.push(b); }

  // 금화
  const MAX = 300, coins = new THREE.InstancedMesh(merge([turn([[0, .07], [.78, .07], [.83, .13], [.95, .13], [1, .08], [1, -.08], [.95, -.13], [.83, -.13], [.78, -.07], [0, -.07]], 28), star(.52, .05, .07), star(.52, .05, -.12)]), metal(1, .60, .13, .2, 1.35), MAX);
  coins.frustumCulled = false; scene.add(coins);
  const C = Array.from({ length: MAX }, () => ({ on: false, p: new THREE.Vector3(), v: new THREE.Vector3(), e: new THREE.Euler(), w: new THREE.Vector3(), s: 0 })); let cNext = 0;
  const R = (a, b) => a + Math.random() * (b - a);
  const coin = (x, y, z, vx, vy, vz, s) => { const o = C[cNext++ % MAX]; o.on = true; o.p.set(x, y, z); o.v.set(vx, vy, vz); o.s = s; o.e.set(R(0, 6), R(0, 6), R(0, 6)); o.w.set(R(-7, 7), R(-7, 7), R(-3, 3)); };
  const spray = (n, v, z = 0) => { for (let i = 0; i < n * (.4 + .6 * q); i++) { const a = R(0, TAU), u = R(-.6, 1), r = Math.sqrt(1 - u * u), m = v * R(.35, 1); coin(Math.cos(a) * r * .4, .3 + Math.sin(a) * r * .4, z, Math.cos(a) * r * m, Math.sin(a) * r * m + 2.5, u * m * .7, R(.13, .26)); } };

  // 불티
  const NS = 2600, sp = new THREE.InstancedBufferGeometry(); sp.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  const at = (n, k) => { const x = new THREE.InstancedBufferAttribute(new Float32Array(NS * k), k); x.setUsage(THREE.DynamicDrawUsage); sp.setAttribute(n, x); return x; };
  const iP = at("iP", 3), iV = at("iV", 3), iD = at("iD", 4), iC = at("iC", 3); iD.array.fill(-99); sp.instanceCount = NS;
  const sparks = new THREE.Mesh(sp, new THREE.ShaderMaterial({ uniforms: { time: U.time, asp: U.asp }, vertexShader: SPARK_VS, fragmentShader: SPARK_FS, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, transparent: true })); sparks.frustumCulled = false; sparks.renderOrder = 5; scene.add(sparks);
  const HUES = [[1, .55, .12], [1, .76, .32], [1, .30, .08], [1, .92, .7]]; let pNext = 0;
  const burst = (x, y, z, n, v, life, size, hue) => { n = Math.round(n * q); for (let i = 0; i < n; i++) { const k = pNext++ % NS, a = R(0, TAU), u = R(-1, 1), r = Math.sqrt(1 - u * u), m = v * R(.35, 1); iP.setXYZ(k, x, y, z); iV.setXYZ(k, Math.cos(a) * r * m, Math.sin(a) * r * m, u * m); iD.setXYZW(k, U.time.value, life * R(.5, 1.2), size * R(.5, 1.5), Math.random()); iC.setXYZ(k, ...HUES[hue ?? (Math.random() * 4 | 0)]); } iP.needsUpdate = iV.needsUpdate = iD.needsUpdate = iC.needsUpdate = true; };

  const composer = new EffectComposer(renderer), final = new ShaderPass(FINAL); let q = 1, W, H;
  composer.addPass(new RenderPass(scene, cam)); composer.addPass(new UnrealBloomPass(V2(256, 256), .36, .55, 1.05)); composer.addPass(final);
  const F = final.uniforms; F.tint.value.set(2.2, 1.6, .8);
  const size = () => { W = canvas.clientWidth; H = canvas.clientHeight; const r = Math.min(devicePixelRatio, 1.25) * q; renderer.setPixelRatio(r); renderer.setSize(W, H, false); composer.setPixelRatio(r); composer.setSize(W, H); cam.aspect = W / H; cam.updateProjectionMatrix(); U.asp.value = F.asp.value = W / H; };
  size(); addEventListener("resize", size);
  const waves = [0, 1, 2].map(() => ({ t: 9, s: 0 })); let wave = 0; const shock = (x, y, s) => { const i = wave++ % 3; waves[i].t = 0; waves[i].s = s; F.w.value[i].set(x, y, 0, s); };
  const HH = 20 * Math.tan(35 * Math.PI / 360), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3();

  let open = true, stage = 0, t1 = 0, T = 0, last = performance.now(), boomAt = 0, hover = 0, over = false, frames = 0, sum = 0, rainT = 0, sideT = 0, fireT = 0, fired = false;
  const step = now => {
    if (!open) return; requestAnimationFrame(step);
    const raw = now - last, dt = Math.min(.05, raw / 1000); last = now; T += dt; U.time.value = F.time.value = T;
    if (raw < 250) { sum += raw; if (++frames === 45) { if (sum / 45 > 27 && q > .45) { q = Math.max(.45, q * .8); size(); } frames = 0; sum = 0; } }   // 느린 PC: 해상도와 조각 수를 줄인다
    F.flash.value *= Math.exp(-dt * 7); F.ca.value += (.0014 - F.ca.value) * Math.min(1, dt * 4);
    waves.forEach((w, i) => { w.t += dt; F.w.value[i].z = w.t * 1.35; F.w.value[i].w = w.s * Math.exp(-w.t * 2.3); });
    hover += ((over ? 1 : 0) - hover) * Math.min(1, dt * 8);
    let sway = 1; if (epicQuad.visible && (U.et.value += dt) > EPIC_LEN) epicQuad.visible = false;
    if (stage < 2) {
      const t = stage ? T - t1 : 0, crank = ease(t, 0, .95), pull = ease(t, .7, 1.0), swing = ease(t, 1.0, 1.95), dolly = ease(t, 1.15, 2.05);
      wheel.rotation.z = -crank * TAU * 1.6 + (stage ? 0 : Math.sin(T * 2.6) * .05 * (1 + hover * 2)); bolts.forEach(b => { const r = 1.72 - pull * .3 + hover * .02; b.position.set(-Math.sin(b.userData.a) * r, Math.cos(b.userData.a) * r, -.16); });
      door.rotation.y = -swing * 2.05; const leak = (stage ? .10 : .03 + .03 * Math.sin(T * 3)) + hover * .05 + crank * .18 + swing * .95;
      U.leak.value = leak; rim.material.color.setRGB(1, .68, .26).multiplyScalar(leak * 1.6); core.material.color.setRGB(1, .72, .32).multiplyScalar(.15 + swing * .75);
      const shake = stage ? (crank * (1 - swing)) * .035 : 0; vault.position.set(R(-shake, shake), .45 + R(-shake, shake), 0); sway = 1 - dolly;
      vault.rotation.set(Math.sin(T * .7) * .05 * sway - .02, Math.sin(T * .55) * .20 * sway, 0); vault.scale.setScalar(.8 * (1 + hover * .025));
      cam.position.set(0, .45 * dolly, 10 - dolly * 3.6); cam.lookAt(0, .45 * dolly, -3);
      const v = new THREE.Vector3(0, vault.position.y, 0).project(cam); U.at.value.set(v.x / 2 + .5, v.y / 2 + .5);
      if (stage && t > 1.22 && !fired) { fired = true; epic(); F.ca.value = .02; shock(U.at.value.x, U.at.value.y, .8); }
      const white = ease(t, 1.4, 1.75) * .04; for (const m of [gold, pale, deep, red]) m.emissive.setRGB(white, white * .93, white);   // 게임처럼 상자가 하얗게 달아오른다
      if (stage && t > 1.05 && Math.random() < dt * 60) { const a = R(0, TAU), r = R(0, 1); coin(Math.cos(a) * r, .3 + Math.sin(a) * r, -1, R(-1.6, 1.6), R(-.5, 2.6), R(6, 11), R(.1, .17)); }
      if (Math.random() < dt * (stage ? 40 : 3)) { const a = R(0, TAU); burst(Math.cos(a) * 1.4, .3 + Math.sin(a) * 1.4, .2, stage ? 10 : 2, stage ? 3 : 1, .8, .012); }
    } else {
      U.party.value += (1 - U.party.value) * Math.min(1, dt * 4); U.beat.value = Math.pow(1 - (T - boomAt) % .74 / .74, 3); U.leak.value *= Math.exp(-dt * 5);
      const X = HH * cam.aspect / 2;
      if ((sideT += dt) > .085 / q) { sideT = 0; for (const s of [-1, 1]) coin(s * (X + .1), -HH / 2 - .2, R(-1.2, .8), -s * R(.3, 2.3), R(6.4, 9.6), R(-.4, .4), R(.12, .2)); }
      if ((rainT += dt) > .12 / q) { rainT = 0; coin(R(-1.1, 1.1) * X, HH * .62, R(-4, -1), R(-.3, .3), -1.5, 0, R(.12, .2)); }
      if ((fireT += dt) > .6) { fireT = 0; burst((Math.random() < .5 ? -1 : 1) * X * R(.4, .95), HH * R(-.1, .42), -1, 90, 4.6, 1.5, .02); }
      cam.position.set(Math.sin(T * .5) * .2, Math.cos(T * .4) * .1, 10); cam.lookAt(0, 0, 0);
    }
    C.forEach((o, i) => { if (o.on) { o.v.y -= 6.5 * dt; o.p.addScaledVector(o.v, dt); o.e.x += o.w.x * dt; o.e.y += o.w.y * dt; o.e.z += o.w.z * dt; if (o.p.y < -HH || o.p.z > 9.2) o.on = false; } S.setScalar(o.on ? o.s : 0); coins.setMatrixAt(i, M.compose(o.p, Q.setFromEuler(o.e), S)); });
    coins.instanceMatrix.needsUpdate = true; composer.render(dt);
  };
  composer.render(0);
  if (renderer.getContext().getError() || renderer.info.programs.some(p => p.diagnostics && !p.diagnostics.runnable)) throw new Error("shader");
  requestAnimationFrame(step);
  return {
    hover(on) { over = on; },
    turn() { stage = 1; t1 = T; over = false; F.flash.value = .08; shock(.5, .55, .5); burst(0, .3, .6, 120, 4, 1, .018); },
    boom() { stage = 2; boomAt = T; vault.visible = false; U.at.value.set(.5, .51); if (!epicQuad.visible) epic(); F.flash.value = .35; F.ca.value = .022; U.leak.value = .8; shock(.5, .55, 1.7); setTimeout(() => open && shock(.5, .55, 1), 170); C.forEach(o => { o.on = false; }); spray(130, 10); burst(0, .3, 0, 900, 14, 2.1, .03); burst(0, .3, 0, 400, 7, 2.5, .022, 1); },
    lock() { boomAt = T; },
    drop() { epic(.55); F.flash.value = .12; F.ca.value = .014; shock(.5, .55, 1.2); spray(60, 9); burst(0, .3, 0, 520, 12, 1.9, .028); },
    info: () => { const t = performance.now(), g = renderer.getContext(); composer.render(0); g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, new Uint8Array(4)); return { q, stage, T, ms: performance.now() - t, err: g.getError(), tris: renderer.info.render.triangles }; },
    dispose() { open = false; removeEventListener("resize", size); composer.dispose(); renderer.dispose(); renderer.forceContextLoss(); },
  };
}
