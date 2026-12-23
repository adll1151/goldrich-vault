// 다이아 금고 당첨 연출(3D). 당첨된 사람의 화면에서만 불러온다.
// 다이아: 브릴리언트 컷 73개 면에 대해 빛의 굴절·내부 전반사·색 분산을 픽셀마다 계산한다.
// 굴절 재질의 발상은 pmndrs/drei MeshRefractionMaterial, N8python/diamonds (둘 다 MIT) 를 참고했고 코드는 새로 썼다.
const V = "https://cdn.jsdelivr.net/npm/three@0.170.0";
const [THREE, { EffectComposer }, { RenderPass }, { UnrealBloomPass }, { ShaderPass }] = await Promise.all([
  import(V + "/+esm"), ...["EffectComposer", "RenderPass", "UnrealBloomPass", "ShaderPass"].map(n => import(`${V}/examples/jsm/postprocessing/${n}.js/+esm`))]);

// 브릴리언트 컷: 각 면을 (바깥 방향, 거리) 평면으로. 거들 반지름 = 1
function brilliant() {
  const out = [], rad = Math.PI / 180, add = (tilt, az, r, y, up) => {
    const s = Math.sin(tilt * rad), c = Math.cos(tilt * rad) * up; out.push(new THREE.Vector4(s * Math.cos(az), c, s * Math.sin(az), s * r + c * y));
  };
  out.push(new THREE.Vector4(0, 1, 0, .33));
  for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; add(34.5, a, 1, .02, 1); add(22, a + Math.PI / 8, .507, .33, 1); add(40.75, a, 1, -.02, -1); }
  for (let i = 0; i < 16; i++) { const a = (i + .5) * Math.PI / 8; add(40, a, .992, .02, 1); add(42.3, a, .99, -.02, -1); out.push(new THREE.Vector4(Math.cos(a), 0, Math.sin(a), .985)); }
  return out;
}
const PLANES = brilliant();

// 보석 촬영장처럼 어두운 방에 밝은 조명 몇 개. 명암 차가 커야 반짝인다.
const ENV = `
float box(vec3 d, vec3 c, float w, float s){ return smoothstep(w - s, w + s, dot(d, normalize(c))); }
vec3 env(vec3 d){
  vec3 c = mix(vec3(.015,.03,.10), vec3(.10,.20,.42), smoothstep(-1., 1., d.y));
  float g = step(.55, fract(d.x * 3.2 + d.z * 1.3)) * step(.5, fract(d.z * 3.6 - d.x * .9));
  c += vec3(.55,.78,1.) * g * smoothstep(.05, .7, d.y) * 1.5;
  c += vec3(1.,.98,.94) * box(d, vec3(.3,1.,.5), .955, .012) * 9.;
  c += vec3(.75,.9,1.) * box(d, vec3(-.9,.45,.6), .95, .012) * 7.;
  c += vec3(1.,.45,.8) * box(d, vec3(.95,.1,.35), .955, .015) * 4.5;
  c += vec3(.35,.6,1.) * box(d, vec3(-.3,-.5,.9), .95, .02) * 3.2;
  c += vec3(1.,.8,.4) * box(d, vec3(.5,-.75,-.5), .96, .015) * 4.;
  c += vec3(.4,1.,.9) * box(d, vec3(-.6,.3,-.8), .96, .015) * 3.5;
  c += vec3(1.) * box(d, vec3(.05,.35,1.), .985, .006) * 8.;
  return c * c * .075 + c * .10;
}`;
const NOISE = `
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ float a = .5, s = 0.; for(int i=0;i<4;i++){ s += a * vn(p); p = p * 2.03 + 17.; a *= .5; } return s; }`;

const GEM_VS = `varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`;
const GEM_FS = `
#define N ${PLANES.length}
uniform vec4 pl[N]; uniform vec3 eye; uniform mat3 rot; uniform float crack, glow, time; varying vec3 vP;
${ENV}${NOISE}
float fres(float c){ float r = .1724; return r + (1. - r) * pow(1. - clamp(c, 0., 1.), 5.); }
void main(){
  vec3 rd = normalize(vP - eye), n = vec3(0.), m = vec3(0.); float t0 = -1e9, t1 = 1e9;
  for(int i=0;i<N;i++){ float d = dot(rd, pl[i].xyz), h = pl[i].w - dot(eye, pl[i].xyz);
    if(d < -1e-5){ float t = h / d; if(t > t0){ t0 = t; n = pl[i].xyz; } } else if(d > 1e-5) t1 = min(t1, h / d); else if(h < 0.) discard; }
  if(t0 > t1 || t0 < 0.) discard;
  vec3 p = eye + rd * t0, front = p; float f = fres(-dot(rd, n)), T = 1. - f;
  vec3 col = env(rot * reflect(rd, n)) * f, dir = refract(rd, n, 1. / 2.42);
  for(int b=0;b<6;b++){
    float t = 1e9;
    for(int i=0;i<N;i++){ float d = dot(dir, pl[i].xyz); if(d > 1e-4){ float q = (pl[i].w - dot(p, pl[i].xyz)) / d; if(q > 1e-4 && q < t){ t = q; m = pl[i].xyz; } } }
    if(t > 1e8) break;
    p += dir * t;
    vec3 g = refract(dir, -m, 2.42);
    if(dot(g, g) > .01){   // 밖으로 나가는 빛: 색마다 꺾이는 각도가 달라 무지갯빛이 생긴다
      float F = fres(dot(g, m)); vec3 r = refract(dir, -m, 2.36), v = refract(dir, -m, 2.50); if(dot(r,r) < .01) r = g; if(dot(v,v) < .01) v = g;
      col += T * (1. - F) * vec3(env(rot * r).r, env(rot * g).g, env(rot * v).b); T *= F;
    }
    dir = reflect(dir, m); if(T < .04) break;
  }
  col += env(rot * dir) * T * .5;
  col *= vec3(.93, .98, 1.06);
  vec2 k = vec2(atan(front.z, front.x) * 1.6, front.y * 2.6) + front.xz * 1.3;                 // 금이 가며 안에서 새어 나오는 빛
  float e = abs(fbm(k * 1.7) - .47); float line = crack > .01 ? (1. - smoothstep(0., .028 * crack, e)) * (1. - smoothstep(.2, .45 + crack * .8, 1. - fbm(k * .8 + 9.))) : 0.;
  col += vec3(.75,.92,1.) * line * 5. * crack;
  col += vec3(.6,.82,1.) * glow * (.10 + 1.1 * pow(max(0., 1. - abs(dot(rd, n))), 2.));
  gl_FragColor = vec4(clamp(col, 0., 40.), 1.);
}`;
const SHARD_VS = `attribute vec3 tint; varying vec3 vW, vT; void main(){ vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.); vW = w.xyz; vT = tint; gl_Position = projectionMatrix * viewMatrix * w; }`;
const SHARD_FS = `varying vec3 vW, vT; ${ENV}
void main(){ vec3 v = normalize(vW - cameraPosition), n = normalize(cross(dFdx(vW), dFdy(vW))); if(dot(v, n) > 0.) n = -n;
  float f = .17 + .83 * pow(clamp(1. + dot(v, n), 0., 1.), 5.); vec3 a = refract(v, n, 1./2.42), b = reflect(a, normalize(n * vec3(-.6,1.,-.8) + vec3(.3,-.5,.2)));
  vec3 c = env(reflect(v, n)) * f + vec3(env(b).r, env(normalize(b + .05)).g, env(normalize(b + .1)).b) * (1. - f) * vT * 1.25; gl_FragColor = vec4(min(c * 1.5, vec3(5.)), 1.); }`;
// 불티: 위치를 그래픽카드가 식으로 바로 계산하고, 움직이는 방향으로 길게 늘인다
const SPARK_VS = `attribute vec3 iP, iV; attribute vec4 iD; attribute vec3 iC; uniform float time, asp; varying vec2 vU; varying vec4 vC;
vec3 at(float t){ float k = 1.7; return iP + iV * (1. - exp(-k * t)) / k + vec3(0., -1.1, 0.) * t * t; }
void main(){ float t = time - iD.x, l = t / iD.y; vU = position.xy;
  if(t < 0. || l > 1.){ gl_Position = vec4(2., 2., 2., 1.); return; }
  vec4 a = projectionMatrix * viewMatrix * vec4(at(t), 1.), b = projectionMatrix * viewMatrix * vec4(at(max(0., t - .045)), 1.);
  vec2 s = vec2(asp, 1.), pa = a.xy / a.w * s, pb = b.xy / b.w * s, d = pa - pb; float L = length(d); d = L > 1e-4 ? d / L : vec2(1., 0.);
  float w = iD.z * 1.7 / a.w * (1. - l * .6); vec2 q = mix(pb, pa, position.x * .5 + .5) + d * position.x * w + vec2(-d.y, d.x) * position.y * w;
  float tw = .65 + .35 * sin(time * 40. + iD.w * 60.);
  vC = vec4(iC * pow(max(0., 1. - l), 1.4) * tw, 1.); gl_Position = a.w < .1 ? vec4(2.,2.,2.,1.) : vec4(q / s, 0., 1.); }`;
const SPARK_FS = `varying vec2 vU; varying vec4 vC; void main(){ float d = 1. - smoothstep(0., 1., length(vec2(vU.x * .9, vU.y))); gl_FragColor = vec4(vC.rgb * d * d * 9., 1.); }`;
const BG_FS = `uniform float time, asp, power, party, beat; varying vec2 vUv; ${NOISE}
void main(){ vec2 p = (vUv - vec2(.5, .57)) * vec2(asp, 1.); float r = length(p), a = atan(p.y, p.x);
  vec3 c = mix(vec3(.010,.016,.055), vec3(.002,.003,.014), smoothstep(0., 1., r));
  float fog = fbm(p * 2.6 + vec2(time * .05, -time * .08) + fbm(p * 3.5 - time * .06) * 1.2);
  c += mix(vec3(.05,.12,.42), vec3(.34,.07,.40), fbm(p * 1.6 + 4.)) * fog * fog * (.35 + power * .5 + party * .75);
  float ray = pow(vn(vec2(a * 5.1 + 40., time * .35)), 3.) + .8 * pow(vn(vec2(a * 13. + 90., time * .5 + 7.)), 4.) + .5 * pow(vn(vec2(a * 31. + 150., time * .8)), 5.);
  float seam = smoothstep(0., .25, 3.14159 - abs(a));
  vec3 rc = mix(vec3(.45,.78,1.), mix(vec3(.85,.5,1.), vec3(1.,.82,.45), vn(vec2(a * 2. + 9., time * .2))), smoothstep(.1, .8, r) * party);
  c += rc * ray * seam * exp(-r * 1.7) * (power * .9 + party * (1.35 + beat * 1.1));
  c += vec3(.5,.75,1.) * exp(-r * r * 9.) * (.05 + power * .5 + party * (.35 + beat * .35));
  c = mix(vec3(dot(c, vec3(.3,.5,.2))), c, 1.25) * mix(.20, .15 + beat * .05, party); c = max(c, 0.); gl_FragColor = vec4(c, 1.); }`;
const FINAL = { uniforms: { tDiffuse: { value: null }, w: { value: [0, 1, 2].map(() => new THREE.Vector4(0, 0, 9, 0)) }, asp: { value: 1 }, ca: { value: 0 }, flash: { value: 0 }, time: { value: 0 }, tint: { value: new THREE.Vector3(1.6, 1.9, 2.2) } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`,
  fragmentShader: `uniform sampler2D tDiffuse; uniform vec4 w[3]; uniform float asp, ca, flash, time; uniform vec3 tint; varying vec2 vUv;
  vec3 aces(vec3 x){ return clamp((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0., 1.); }
  void main(){ vec2 uv = vUv, off = vec2(0.); float rim = 0.;
    for(int i=0;i<3;i++){ vec2 d = (uv - w[i].xy) * vec2(asp, 1.); float r = length(d), x = (r - w[i].z) / (.05 + w[i].z * .09), b = exp(-x * x) * w[i].w; off -= d / max(r, 1e-3) * b * x * .055 / vec2(asp, 1.); off -= d / max(r, 1e-3) * b * .03 / vec2(asp, 1.); rim += b; }
    vec2 k = (uv - .5) * (ca + rim * .02); uv += off;
    vec3 c = vec3(texture2D(tDiffuse, uv + k).r, texture2D(tDiffuse, uv).g, texture2D(tDiffuse, uv - k).b);
    c += tint * rim * .045; c = c * 1.12 + flash * tint;
    c *= 1. - .42 * smoothstep(.35, .95, length((vUv - .5) * vec2(1.15, 1.)));
    c = pow(aces(c), vec3(1. / 2.2)); c += (fract(sin(dot(vUv + fract(time), vec2(12.9898, 78.233))) * 43758.5453) - .5) * .022;
    gl_FragColor = vec4(c, 1.); }` };

export function createFx(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace; renderer.toneMapping = THREE.NoToneMapping;
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(35, 1, .1, 60); cam.position.z = 10;
  const U = { time: { value: 0 }, asp: { value: 1 }, power: { value: .1 }, party: { value: 0 }, beat: { value: 0 } };
  const bg = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: U, depthTest: false, depthWrite: false, vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`, fragmentShader: BG_FS }));
  bg.frustumCulled = false; bg.renderOrder = -10; scene.add(bg);

  const G = { pl: { value: PLANES }, eye: { value: new THREE.Vector3() }, rot: { value: new THREE.Matrix3() }, crack: { value: 0 }, glow: { value: 0 }, time: U.time };
  const gemGeo = new THREE.BoxGeometry(2.04, 1.3, 2.04); gemGeo.translate(0, -.27, 0);
  const gem = new THREE.Mesh(gemGeo, new THREE.ShaderMaterial({ uniforms: G, vertexShader: GEM_VS, fragmentShader: GEM_FS }));
  const tilt = new THREE.Group(); tilt.add(gem); scene.add(tilt);

  // 조각: 윗면이 잘린 작은 보석
  const MAX = 240, a = new THREE.CylinderGeometry(.55, 1, .38, 8), b = new THREE.ConeGeometry(1, .95, 8); a.translate(0, .19, 0); b.rotateX(Math.PI); b.translate(0, -.475, 0);
  const merged = new THREE.BufferGeometry(), pa = a.toNonIndexed().attributes.position.array, pb = b.toNonIndexed().attributes.position.array, pos = new Float32Array(pa.length + pb.length); pos.set(pa); pos.set(pb, pa.length);
  merged.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  const tint = new Float32Array(MAX * 3), TINTS = [[1, 1, 1], [1, 1, 1], [.75, .92, 1.1], [1.1, .72, 1], [1.15, .95, .62], [.85, .78, 1.15]];
  for (let i = 0; i < MAX; i++) tint.set(TINTS[i % TINTS.length], i * 3);
  merged.setAttribute("tint", new THREE.InstancedBufferAttribute(tint, 3));
  const shards = new THREE.InstancedMesh(merged, new THREE.ShaderMaterial({ vertexShader: SHARD_VS, fragmentShader: SHARD_FS, side: THREE.DoubleSide }), MAX);
  shards.frustumCulled = false; scene.add(shards);
  const S = Array.from({ length: MAX }, () => ({ on: false, p: new THREE.Vector3(), v: new THREE.Vector3(), e: new THREE.Euler(), w: new THREE.Vector3(), s: 0, rain: false }));
  let sNext = 0;
  const shard = (x, y, z, vx, vy, vz, s, rain) => { const o = S[sNext++ % MAX]; o.on = true; o.rain = rain; o.p.set(x, y, z); o.v.set(vx, vy, vz); o.s = s; o.e.set(Math.random() * 6, Math.random() * 6, Math.random() * 6); o.w.set(Math.random() * 6 - 3, Math.random() * 6 - 3, Math.random() * 6 - 3).multiplyScalar(rain ? .7 : 1.6); };

  const NS = 3000, sp = new THREE.InstancedBufferGeometry(); sp.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  const at = (n, k) => { const x = new THREE.InstancedBufferAttribute(new Float32Array(NS * k), k); x.setUsage(THREE.DynamicDrawUsage); sp.setAttribute(n, x); return x; };
  const iP = at("iP", 3), iV = at("iV", 3), iD = at("iD", 4), iC = at("iC", 3); iD.array.fill(-99); sp.instanceCount = NS;
  const sparks = new THREE.Mesh(sp, new THREE.ShaderMaterial({ uniforms: { time: U.time, asp: U.asp }, vertexShader: SPARK_VS, fragmentShader: SPARK_FS, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, transparent: true }));
  sparks.frustumCulled = false; sparks.renderOrder = 5; scene.add(sparks);
  let pNext = 0;
  const HUES = [[1, .62, .16], [.25, .62, 1], [1, .22, .6], [.55, .3, 1], [.8, .9, 1]];
  const burst = (x, y, z, n, v, life, size, hue) => {
    n = Math.round(n * q);
    for (let i = 0; i < n; i++) { const k = pNext++ % NS, th = Math.random() * 6.2832, u = Math.random() * 2 - 1, r = Math.sqrt(1 - u * u), m = v * (.35 + .65 * Math.random()), c = HUES[hue ?? (Math.random() * 5 | 0)];
      iP.setXYZ(k, x, y, z); iV.setXYZ(k, Math.cos(th) * r * m, Math.sin(th) * r * m, u * m); iD.setXYZW(k, U.time.value, life * (.5 + Math.random() * .7), size * (.5 + Math.random()), Math.random()); iC.setXYZ(k, ...c); }
    iP.needsUpdate = iV.needsUpdate = iD.needsUpdate = iC.needsUpdate = true;
  };

  const composer = new EffectComposer(renderer), bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), .42, .6, 1.), final = new ShaderPass(FINAL);
  composer.addPass(new RenderPass(scene, cam)); composer.addPass(bloom); composer.addPass(final);
  let q = 1, W = 0, H = 0, wave = 0;
  const F = final.uniforms, size = () => { W = canvas.clientWidth; H = canvas.clientHeight; renderer.setPixelRatio(Math.min(devicePixelRatio, 1) * q); renderer.setSize(W, H, false); composer.setPixelRatio(Math.min(devicePixelRatio, 1) * q); composer.setSize(W, H); cam.aspect = W / H; cam.updateProjectionMatrix(); U.asp.value = F.asp.value = W / H; };
  size(); addEventListener("resize", size);
  const waves = [0, 1, 2].map(() => ({ t: 9, s: 0 }));
  const shock = (x, y, s) => { const i = wave++ % 3; waves[i].t = 0; waves[i].s = s; F.w.value[i].set(x, y, 0, s); };
  const HH = 2 * 10 * Math.tan(35 * Math.PI / 360);                     // z=0 에서 화면 높이
  const GEM_Y = .055 * HH;

  let open = true, stage = 0, last = performance.now(), T = 0, boomAt = 0, kick = 0, slow = 0, frames = 0, ftSum = 0, scaleNow = 0, scaleTo = 1.05, spin = 0, rainT = 0, fireT = 0;
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), SC = new THREE.Vector3(), inv = new THREE.Matrix4();
  const explode = (n, v) => {
    for (let i = 0; i < n * (.4 + .6 * q); i++) { const th = Math.random() * 6.2832, u = Math.random() * 2 - 1, r = Math.sqrt(1 - u * u), m = v * (.4 + .6 * Math.random()); shard(Math.cos(th) * r * .5, GEM_Y + Math.sin(th) * r * .5, u * .5, Math.cos(th) * r * m, Math.sin(th) * r * m + 1.2, u * m * .9, .07 + Math.random() * Math.random() * .3, false); }
  };
  const step = now => {
    if (!open) return;
    requestAnimationFrame(step);
    const raw = now - last; last = now; const dt = Math.min(.05, raw / 1000); T += dt; U.time.value = T; F.time.value = T;
    // 느린 PC: 해상도와 조각 수를 줄인다 (창이 가려져 멈춘 시간은 빼고 잰다)
    if (raw < 250) { ftSum += raw; if (++frames === 45) { const avg = ftSum / 45; if (avg > 27 && q > .45) { q = Math.max(.45, q * .8); size(); } frames = 0; ftSum = 0; } }
    kick = Math.max(0, kick - dt * 1.6); F.flash.value *= Math.exp(-dt * 8); F.ca.value += ((stage === 4 ? .0022 : .0012) - F.ca.value) * Math.min(1, dt * 4);
    waves.forEach((w, i) => { w.t += dt; F.w.value[i].z = w.t * 1.35; F.w.value[i].w = w.s * Math.exp(-w.t * 2.3); });
    U.beat.value = stage === 4 ? Math.pow(1 - (T - boomAt) % .74 / .74, 3) : 0;
    // 다이아
    spin += dt * (stage < 3 ? .5 + stage * .9 : stage === 3 ? 7 : .55 + kick * 5);
    scaleNow += (scaleTo - scaleNow) * Math.min(1, dt * (stage === 3 ? 2.2 : 7));
    const tremble = stage === 3 ? .09 : stage < 3 ? .012 * stage : 0;
    tilt.position.set((Math.random() - .5) * tremble, (stage < 4 ? .1 : GEM_Y + Math.sin(T * 1.7) * .06) + (Math.random() - .5) * tremble, 0);
    tilt.rotation.set(.42 + Math.sin(T * .8) * .12, 0, Math.sin(T * 1.1) * .08); gem.rotation.y = spin;
    tilt.scale.setScalar(Math.max(.001, scaleNow * (1 + kick * .12 + U.beat.value * .035)));
    if (stage === 3) { G.glow.value += dt * 2.2; U.power.value += dt * 1.2; F.ca.value += dt * .02; }
    else if (stage === 4) { G.glow.value *= Math.exp(-dt * 3); U.party.value += (1 - U.party.value) * Math.min(1, dt * 3); }
    gem.updateWorldMatrix(true, false); inv.copy(gem.matrixWorld).invert(); G.eye.value.copy(cam.position).applyMatrix4(inv); G.rot.value.setFromMatrix4(M.extractRotation(gem.matrixWorld));
    // 조각과 불티
    if (stage === 4) {
      const X = HH * cam.aspect / 2;
      if ((rainT += dt) > .09 / q) { rainT = 0; const z = Math.random() * 7 - 4; shard((Math.random() * 2 - 1) * X * 1.2, HH * .75, z, Math.random() * .5 - .25, -.8 - Math.random(), 0, .05 + Math.random() * .12, true); }
      if ((fireT += dt) > .42) { fireT = 0; const x = (Math.random() < .5 ? -1 : 1) * X * (.35 + Math.random() * .6), y = HH * (Math.random() * .7 - .15); burst(x, y, -1, 90, 4.6, 1.5, .022, Math.random() * 5 | 0); }
    } else if (Math.random() < dt * (6 + stage * 16)) burst(0, .1, 0, 5 + stage * 5, 2 + stage * 1.5, .8, .014, 1);
    S.forEach((o, i) => {
      if (o.on) { if (!o.rain) { o.v.y -= 3.6 * dt; o.v.multiplyScalar(1 - .5 * dt); } o.p.addScaledVector(o.v, dt); o.e.x += o.w.x * dt; o.e.y += o.w.y * dt; o.e.z += o.w.z * dt; if (o.p.y < -HH || o.p.z > 9.4) o.on = false; }
      SC.setScalar(o.on ? o.s : 0); shards.setMatrixAt(i, M.compose(o.p, Q.setFromEuler(o.e), SC));
    });
    shards.instanceMatrix.needsUpdate = true;
    cam.position.x = Math.sin(T * .5) * .25; cam.position.y = Math.cos(T * .4) * .12; cam.lookAt(0, 0, 0);
    composer.render(dt);
  };
  composer.render(0);                                                   // 셰이더가 준비되는지 먼저 확인
  const gl = renderer.getContext(); if (gl.getError() || renderer.info.programs.some(p => p.diagnostics && !p.diagnostics.runnable)) throw new Error("shader");
  requestAnimationFrame(step);
  return {
    hit(k) { stage = k; kick = 1; G.crack.value = [0, .38, .7, 1][k]; G.glow.value = [0, .12, .3, .5][k]; U.power.value = .1 + k * .28; scaleTo = [0, 1.15, 1.28, 1.7][k]; F.flash.value = .12 * k; F.ca.value = .012 * k; shock(.5, .52, .5 + k * .25); burst(0, .1, .8, 120 * k, 5 + k * 1.5, 1.1, .02, 1); explode(5 * k, 4); },
    boom() { stage = 4; tilt.visible = false; boomAt = T; G.crack.value = 0; G.glow.value = 1.6; scaleNow = .001; scaleTo = .92; F.flash.value = 1.5; F.ca.value = .05; shock(.5, .55, 1.8); setTimeout(() => open && shock(.5, .55, 1.1), 170); explode(150, 11); burst(0, GEM_Y, 0, 1100, 15, 2.1, .032); burst(0, GEM_Y, 0, 500, 7, 2.6, .024, 0); },
    lock() { boomAt = T; },
    drop() { kick = 1; F.flash.value = .55; F.ca.value = .035; shock(.5, .55, 1.4); explode(75, 9); burst(0, GEM_Y, 0, 650, 12, 1.9, .03); },
    info: () => ({ q, stage, T, px: (() => { const g = renderer.getContext(), a = new Uint8Array(4), out = []; composer.render(0); for (const [x, y] of [[.5, .55], [.45, .5], [.2, .2], [.8, .7]]) { g.readPixels(Math.floor(x * canvas.width), Math.floor(y * canvas.height), 1, 1, g.RGBA, g.UNSIGNED_BYTE, a); out.push([...a].join()); } return out; })(), err: renderer.getContext().getError(), calls: renderer.info.render.calls }),
    dispose() { open = false; removeEventListener("resize", size); composer.dispose(); renderer.dispose(); renderer.forceContextLoss(); },
  };
}

// 황금 금고 연출(gold-fx.js)이 같이 쓰는 것들
export { THREE, EffectComposer, RenderPass, UnrealBloomPass, ShaderPass, NOISE, SPARK_VS, SPARK_FS, FINAL };
