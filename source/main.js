import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const N = 9000, BPM = 117.45;
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const canvas = document.getElementById('stage');
const steps = [...document.querySelectorAll('[data-step]')];
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
const lerp = (a, b, t) => a + (b - a) * t;

let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' }); }
catch (e) { document.documentElement.classList.add('nogl'); throw e; }
renderer.setClearColor(0, 0);
const scene = new THREE.Scene();
const FOG = new THREE.Color('#dccfdf');
scene.fog = new THREE.Fog(FOG, 12, 40);
const cam = new THREE.PerspectiveCamera(33, 1, .1, 90);

// ---------------------------------------------------------------- the blocks
const U = {
  uP: { value: 0 }, uIn: { value: still ? 1 : 0 }, uT: { value: 0 }, uBeats: { value: 0 }, uRun: { value: 0 },
  uYaw: { value: 0 }, uPitch: { value: 0 }, uSway: { value: 0 }, uHit: { value: new THREE.Vector3(99, 99, 0) }, uFog: { value: FOG }, uPush: { value: 0 },
};
const vert = /* glsl */`
attribute vec3 aA, aB, aCol; attribute float aI, aS; attribute vec4 aM, aR;
uniform float uP, uIn, uT, uBeats, uRun, uYaw, uPitch, uSway, uPush; uniform vec3 uHit;
varying vec3 vC; varying float vFog;
mat3 ry(float a){float c=cos(a),s=sin(a);return mat3(c,0.,-s,0.,1.,0.,s,0.,c);}
mat3 rx(float a){float c=cos(a),s=sin(a);return mat3(1.,0.,0.,0.,c,s,0.,-s,c);}
mat3 rax(vec3 u,float a){float c=cos(a),s=sin(a),t=1.-c;return mat3(t*u.x*u.x+c,t*u.x*u.y+s*u.z,t*u.x*u.z-s*u.y,t*u.x*u.y-s*u.z,t*u.y*u.y+c,t*u.y*u.z+s*u.x,t*u.x*u.z+s*u.y,t*u.y*u.z-s*u.x,t*u.z*u.z+c);}
float ease(float x){x=clamp(x,0.,1.);return x<.5?4.*x*x*x:1.-pow(-2.*x+2.,3.)/2.;}
vec3 srgb(vec3 c){return c;}
void main(){
  float lag = aR.x*.45;
  float tS = ease((uP-lag)/.55), tB = ease((uP-1.-lag)/.55), tF = ease((uP-2.-lag)/.55);
  // the mark: the carrot on its own tilt
  float a=radians(-32.); mat2 tilt=mat2(cos(a),sin(a),-sin(a),cos(a));
  vec3 A=aA*1.5; float spin=uSway; A=ry(spin)*A; A.xy=tilt*A.xy; A=ry(uYaw*.35)*A;
  float wave=sin(aA.y*7.-uT*2.2); A+=normalize(A+vec3(0,0,.001))*wave*.012;
  vec3 dA=A-uHit; float push=exp(-dot(dA.xy,dA.xy)*7.)*uPush; A+=normalize(vec3(dA.xy,.6))*push*(.25+.5*aR.y);
  float szA=.0232*aM.x*(1.-.5*push);
  // the song: time across, pitch into the distance, loudness up
  float ti=floor(aI/90.), fi=mod(aI,90.);
  float u=fract(ti/100.-uBeats/32.+1.); float edge=smoothstep(0.,.07,u)*smoothstep(1.,.93,u);
  float loud=smoothstep(.04,.5,aS); float h=.03+pow(aS,1.25)*2.1*edge*(.86+.14*pow(1.-fract(uBeats),2.));
  vec3 S=vec3((u-.5)*9.6, h*.5-.95, (.5-fi/89.)*5.6);
  vec3 sS=vec3(mix(.03,.074,loud),h,mix(.02,.05,loud))*edge;
  // the creature
  vec3 B=ry(uYaw)*(rx(uPitch)*aB); float szB=.0405*aM.y;
  // the runway
  float col=mod(aI,30.), row=floor(aI/30.); float zz=mod(row*.2-uRun, 60.);
  vec3 F=vec3((col-14.5)*.2, -1.045, 14.-zz);
  float gx=mod(col,5.), gz=mod(row,5.); float seam=(gx<.5||gz<.5)?1.:0.;
  vec3 sF=vec3(.2,.2,.2); F.y-=seam*.022;
  vec3 pos=mix(mix(mix(A,S,tS),B,tB),F,tF);
  vec3 sz=mix(mix(mix(vec3(szA),sS,tS),vec3(szB),tB),sF,tF);
  // in flight: each block takes its own arc and tumbles
  float fly=sin(tS*3.14159)+sin(tB*3.14159)+sin(tF*3.14159);
  vec3 dir=aR.yzw*2.-1.; pos+=dir*fly*vec3(1.1,.9,1.1); sz=mix(sz,vec3(.03+.03*aR.z),clamp(fly,0.,1.)*.7);
  float i=ease((uIn-aR.x*.5)/.5); pos=mix(vec3(dir.x*7.,dir.y*4.+(1.-i)*2.,dir.z*4.),pos,i); sz*=i;
  mat3 R=rax(normalize(dir+.01),(fly+(1.-i)*2.)*5.*aR.w);
  mat3 body=mat3(1.); if(tF<.5&&tB>.5) body=ry(uYaw); if(tS<.5){mat3 T=mat3(tilt[0][0],tilt[0][1],0.,tilt[1][0],tilt[1][1],0.,0.,0.,1.);body=ry(uYaw*.35)*T*ry(spin);}
  R=R*body;
  vec3 n=R*normal; vec3 w=pos+R*(position*sz);
  float lit=.5+.5*clamp(dot(n,normalize(vec3(-.35,.75,.55))),0.,1.)+.12*n.y;
  vec3 cA=vec3(1.,.302,.071)*mix(.62,1.12,lit), soil=vec3(.043,.043,.039), bone=vec3(.953,.945,.918);
  float beat=pow(1.-fract(uBeats),2.5);
  vec3 cS=mix(soil,bone,smoothstep(.3,.8,aS*(position.y+.62))*edge)*mix(.8,1.06,lit);
  vec3 cB=min(aCol*vec3(1.1,.99,1.27),1.)*mix(.76,1.1,lit);
  float cell=fract(sin(dot(vec2(floor(col/5.),floor(row/5.)),vec2(12.99,78.23)))*43758.5);
  vec3 cF=mix(vec3(.89,.79,.66),vec3(.95,.86,.735),cell)*(1.-seam*.16)*mix(.62,1.,n.y>.5?1.:.35);
  if(col<.5||col>28.5) cF=mix(cF,vec3(.09,.83,.80),n.y>.5?1.:.55);
  vC=mix(mix(mix(cA,cS,tS),cB,tB),cF,tF);
  vec4 mv=viewMatrix*vec4(w,1.); vFog=smoothstep(12.,40.,-mv.z)*tF;
  gl_Position=projectionMatrix*mv;
}`;
const frag = `varying vec3 vC;varying float vFog;uniform vec3 uFog;void main(){gl_FragColor=vec4(mix(vC,uFog,vFog),1.);}`;
// the shader works in screen colours, so the fog goes in as screen colours too
U.uFog.value = new THREE.Color().setRGB(...[0xdc, 0xcf, 0xdf].map(v => v / 255), THREE.LinearSRGBColorSpace);

function blocks(buf) {
  const box = new THREE.BoxGeometry(1, 1, 1), g = new THREE.InstancedBufferGeometry();
  g.index = box.index; g.setAttribute('position', box.attributes.position); g.setAttribute('normal', box.attributes.normal); g.instanceCount = N;
  let o = 0;
  const i16 = s => { const v = new Int16Array(buf, o, N * 3); o += N * 6; return Float32Array.from(v, x => x / s); };
  const A = i16(20000), B = i16(20000), I = Float32Array.from(new Uint16Array(buf, o, N)); o += N * 2;
  const u8 = n => { const v = new Uint8Array(buf, o, N * n); o += N * n; return v; };
  const S = Float32Array.from(u8(1), x => x / 255), C = Float32Array.from(u8(3), x => x / 255);
  const cs = u8(1), ks = u8(1), M = new Float32Array(N * 4), R = new Float32Array(N * 4);
  for (let i = 0; i < N; i++) { M[i * 4] = cs[i]; M[i * 4 + 1] = ks[i]; for (let k = 0; k < 4; k++) R[i * 4 + k] = Math.random(); }
  const add = (n, a, k) => g.setAttribute(n, new THREE.InstancedBufferAttribute(a, k));
  add('aA', A, 3); add('aB', B, 3); add('aCol', C, 3); add('aI', I, 1); add('aS', S, 1); add('aM', M, 4); add('aR', R, 4);
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: U, vertexShader: vert, fragmentShader: frag }));
  m.frustumCulled = false; scene.add(m);
}

// ---------------------------------------------------------------- the game world
const world = new THREE.Group(); world.visible = false; scene.add(world);
const sun = new THREE.DirectionalLight('#fff0dc', 2.3); sun.position.set(-5, 9, 6); scene.add(sun, new THREE.HemisphereLight('#f3e6f4', '#8f83c0', 1.75));
const loader = new GLTFLoader();
const glb = n => loader.loadAsync(`a/${n}.glb`).then(g => { let m; g.scene.updateMatrixWorld(true); g.scene.traverse(o => { if (o.isMesh) m = o; }); const geo = m.geometry.clone(); const p = geo.attributes.position; const f = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { f[i * 3] = p.getX(i); f[i * 3 + 1] = p.getY(i); f[i * 3 + 2] = p.getZ(i); } geo.setAttribute('position', new THREE.BufferAttribute(f, 3)); geo.applyMatrix4(m.matrixWorld); return { geo, mat: m.material }; });
let hero, heroMat = { phase: { value: 0 }, run: { value: 0 } };
const movers = [], mesas = [], LOOP = 41.6, PER_BEAT = 2.6;
const blobTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 4, 32, 32, 32); g.addColorStop(0, 'rgba(74,66,120,.55)'); g.addColorStop(.6, 'rgba(74,66,120,.35)'); g.addColorStop(1, 'rgba(74,66,120,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
const blob = (w, d) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.position.y = -.93; m.renderOrder = 1; return m; };
let heroBlob;

async function build() {
  const [cr, slam, sweep, orb, gate, ...rest] = await Promise.all(['creature', 'slammer', 'sweeper_segment', 'orbiter_pillar', 'gate_pillar', 'pillar_a', 'pillar_b', 'pillar_c', 'pillar_d', 'pillar_e', 'pillar_f', 'tree_pine', 'tree_round'].map(glb));
  const cm = new THREE.MeshStandardMaterial({ map: cr.mat.map, color: new THREE.Color(1.24, 1.04, 1.62), roughness: .85, emissive: '#6a4f94', emissiveIntensity: .22 });
  cm.onBeforeCompile = s => {
    s.uniforms.phase = heroMat.phase; s.uniforms.run = heroMat.run;
    s.vertexShader = 'uniform float phase,run;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      float lw=smoothstep(-.55,-.82,position.y)*run, sd=position.x>0.?1.:-1.;
      transformed.z+=sin(phase*3.14159)*sd*.26*lw; transformed.y+=max(0.,cos(phase*3.14159)*sd)*.16*lw;
      float fw=smoothstep(.62,.9,abs(position.x))*run; transformed.y+=sin(phase*3.14159+sd)*.1*fw;`);
  };
  hero = new THREE.Mesh(cr.geo, cm); hero.visible = false; scene.add(hero);
  heroBlob = blob(2, 1.7); world.add(heroBlob);

  const live = new THREE.MeshStandardMaterial({ color: '#d8267f', vertexColors: true, roughness: .8, emissive: '#5a0c33', emissiveIntensity: .35 });
  const put = (m, z, extra = {}) => { world.add(m); movers.push({ m, z, ...extra }); };
  for (let k = 0; k < 2; k++) {
    const z0 = k * LOOP / 2;
    for (let i = 0; i < 7; i++) { const m = new THREE.Mesh(sweep.geo, live); m.scale.setScalar(.46); m.position.set(-2.6 + i * .87, -.62, 0); put(m, z0); }
    const s = blob(6.6, 1); put(s, z0 + .12);
    for (const [src, x, sc] of [[orb, -2.35, .72], [gate, -1.3, .72], [orb, 2.45, .72]]) { const m = new THREE.Mesh(src.geo, live); m.scale.setScalar(sc); m.position.set(x, -.94 + sc * .95, 0); put(m, z0 + 10.4); const b = blob(1.5, 1.2); b.position.x = x; put(b, z0 + 10.4); }
    for (const [x, off, zz] of [[-1.9, 0, 5.2], [1.9, 1, 15.6]]) { const m = new THREE.Mesh(slam.geo, live); m.scale.setScalar(.8); m.position.set(x, 0, 0); const b = blob(2.2, 1.8); b.position.x = x; put(b, z0 + zz); put(m, z0 + zz, { slam: off }); }
  }
  // mesas: the game's own kit, its six pastels and green caps
  const cols = ['#bcaad6', '#a9c2a8', '#e6cba5', '#a3b4d6', '#ddd2c4', '#e9c3a9'], cap = new THREE.Color('#b8cf90'), tree = [new THREE.MeshStandardMaterial({ color: '#5f9159', flatShading: true }), new THREE.MeshStandardMaterial({ color: '#7fab62', flatShading: true })];
  const pil = rest.slice(0, 6).map((p, i) => { let g = p.geo.toNonIndexed(); g.computeVertexNormals(); const n = g.attributes.normal, q = g.attributes.position, c = new Float32Array(q.count * 3), base = new THREE.Color(cols[i]); for (let v = 0; v < q.count; v++) { const top = n.getY(v) > .7 && q.getY(v) > 6.2; const k = top && i % 3 !== 2 ? cap : base, d = top ? 1 : (.86 + .14 * Math.sin(q.getY(v) * 9)); c[v * 3] = k.r * d; c[v * 3 + 1] = k.g * d; c[v * 3 + 2] = k.b * d; } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g; });
  const pm = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 1 });
  let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (let i = 0; i < 46; i++) {
    const side = i % 2 ? 1 : -1, far = i % 3, k = i % 6, g = new THREE.Group(), w = 1.1 + rnd() * 1.1, m = new THREE.Mesh(pil[k], pm);
    m.scale.set(w, 1.3, w); g.add(m);
    const top = -2.6 + far * (.6 + rnd() * 1.7) + rnd() * 1.4 - (side > 0 && far < 1 ? 1.6 : side < 0 ? 1.5 : 0);
    if (k % 3 !== 2) for (let t = 0; t < 3; t++) { const tr = new THREE.Mesh(rest[6 + (t + i) % 2].geo, tree[(t + i) % 2]); const s = .6 + rnd() * .7, a = rnd() * 6.3; tr.scale.setScalar(s); tr.position.set(Math.cos(a) * w * .45, 10.4, Math.sin(a) * w * .45); g.add(tr); }
    g.position.x = side * (5.4 + far * 3.4 + rnd() * 2.2); g.rotation.y = rnd() * 6; world.add(g);
    mesas.push({ g, y: top - 10.4, z: rnd() * 60, d: rnd() });
  }
}

// ---------------------------------------------------------------- scroll, pointer, frame
let vw = 1, vh = 1, tops = [], end = 1e9, px = 0, py = 0, sx = 0, sy = 0, over = 0, touched = 0;
function size() {
  vw = innerWidth; vh = document.getElementById('probe').offsetHeight || innerHeight;
  renderer.setPixelRatio(Math.min(devicePixelRatio, vw < 700 ? 1.75 : 2)); renderer.setSize(vw, vh, false); cam.aspect = vw / vh;
  tops = steps.map(s => s.getBoundingClientRect().top + scrollY); const l = steps[steps.length - 1]; end = tops[tops.length - 1] + l.offsetHeight; need = 1;
}
let need = 1;
addEventListener('resize', size); addEventListener('scroll', () => { need = 1; }, { passive: true });
addEventListener('pointermove', e => { px = e.clientX / vw * 2 - 1; py = 1 - e.clientY / vh * 2; over = 1; touched = performance.now(); need = 1; }, { passive: true });
document.addEventListener('pointerleave', () => { over = 0; px = py = 0; });
const views = [ // eye, target, object shift (share of the screen) wide / tall
  [[0, 0, 6.3], [0, 0, 0], [.2, .0], [.0, -.13]], [[-1.5, 1.9, 7.4], [0, -.2, 0], [.03, .07], [0, .06]],
  [[0, .35, 6.4], [0, 0, 0], [.2, 0], [0, -.13]], [[4.7, 2.7, 9.2], [-.2, .15, -1.2], [.15, -.03], [.04, .09]]];
const E = new THREE.Vector3(), T = new THREE.Vector3(), ray = new THREE.Raycaster(), plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0), hit = new THREE.Vector3();
let prev = 0, time = 0, inT = 0, p = 0, first = true;
function progress() { let v = 0; for (let i = 1; i < tops.length; i++) v += clamp((scrollY - (tops[i] - vh * .92)) / (vh * .92)); return v; }
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(.05, (now - prev) / 1000 || 0); prev = now;
  if (scrollY > end + 40 || document.hidden) return;
  if (still && !need) return; need = 0;
  if (!still) time += dt; if (!still) inT = Math.min(1, inT + dt / 2.1); U.uIn.value = still ? 1 : inT;
  const goal = progress(); p = first || still ? goal : lerp(p, goal, 1 - Math.exp(-dt * 9)); first = false;
  const f = still ? 1 : 1 - Math.exp(-dt * 6); sx = lerp(sx, px, f); sy = lerp(sy, py, f);
  const beats = still ? 2.6 : time * BPM / 60;
  const i = Math.min(2, Math.floor(p)), k = smooth(.12, .95, p - i), a = views[i], b = views[i + 1], tall = vh > vw * 1.05;
  const pull = tall ? [1.42, 1.5, 1.45, 1.3] : [1, 1, 1, 1], q = lerp(pull[i], pull[i + 1], k);
  E.set(...a[0]).lerp(hit.set(...b[0]), k); T.set(...a[1]).lerp(hit.set(...b[1]), k);
  E.sub(T).multiplyScalar(q).add(T); E.x += sx * .35; E.y += sy * .2;
  cam.position.copy(E); cam.lookAt(T);
  const o = tall ? 3 : 2, ox = lerp(a[o][0], b[o][0], k), oy = lerp(a[o][1], b[o][1], k); cam.setViewOffset(vw, vh, -ox * vw, -oy * vh, vw, vh);
  U.uP.value = p; U.uT.value = time; U.uBeats.value = beats; U.uRun.value = beats * PER_BEAT;
  U.uSway.value = still ? .35 : Math.sin(time * .55) * .75;
  // the creature looks at the pointer; with none, it looks around by itself
  const idle = !over || now - touched > 6000, lx = idle ? Math.sin(time * .7) * .5 : (px - ox * 1.6) * .75, ly = idle ? 0 : -(py + oy * 1.6) * .35;
  const run = smooth(2.35, 2.95, p), yawTo = lerp(lx, .12, run);
  U.uYaw.value = lerp(U.uYaw.value, yawTo, f); U.uPitch.value = lerp(U.uPitch.value, ly * (1 - run), f);
  cam.updateMatrixWorld(); ray.setFromCamera({ x: px, y: py }, cam); if (over && ray.ray.intersectPlane(plane, hit)) U.uHit.value.lerp(hit, U.uHit.value.x > 50 ? 1 : f);
  U.uPush.value = lerp(U.uPush.value, over && p < .6 ? 1 : 0, f * .6);
  world.visible = p > 2.2;
  if (hero) {
    hero.visible = p > 2.04; const c = ((beats % 8) + 9) % 8 - 1, jump = Math.abs(c) < 1.05 ? (1 - (c / 1.05) ** 2) * 1.75 : 0;
    heroMat.phase.value = beats * 2; heroMat.run.value = run * (jump > 0 ? .25 : 1);
    const bob = Math.abs(Math.sin(beats * Math.PI * 2)) * .05 * run; hero.position.y = (jump + bob) * run; hero.rotation.set(U.uPitch.value + (jump > 0 ? c * .22 : .05) * run, U.uYaw.value, 0);
    const st = jump > 0 ? 1 + .05 * (1 - Math.abs(c)) : 1; hero.scale.set(.975 / Math.sqrt(st), .975 * st, .975 / Math.sqrt(st));
    heroBlob.scale.setScalar(1 - jump * .22); heroBlob.material.opacity = run * (1 - jump * .3);
  }
  if (world.visible) {
    const inn = smooth(2.45, 3, p);
    for (const m of movers) {
      let z = ((m.z - beats * PER_BEAT) % LOOP + LOOP) % LOOP; if (z > 13) z -= LOOP; m.m.position.z = z;
      if (m.slam !== undefined) { const c = ((beats + m.slam * 2) % 4 + 4) % 4; const up = c < .35 ? c / .35 : c < 3.6 ? 1 : 1 - ((c - 3.6) / .4) ** 3; m.m.position.y = -.2 + up * 1.7; }
      m.m.visible = inn > .02; if (m.m.material.map !== blobTex) { const s0 = m.s0 || (m.s0 = m.m.scale.x); m.m.scale.setScalar(s0 * inn * smooth(-28, -22, z) * (1 - smooth(4.6, 7, z))); } else m.m.material.opacity = inn * (1 - smooth(4.6, 7, z));
    }
    for (const m of mesas) { let z = ((m.z - beats * PER_BEAT * .82) % 60 + 60) % 60 - 46; const s = smooth(2.3 + m.d * .3, 2.7 + m.d * .3, p); m.g.position.set(m.g.position.x, m.y - (1 - s) * 9, z); }
  }
  renderer.render(scene, cam);
}
const boot = async () => {
  const buf = await fetch('a/blocks.bin').then(r => r.arrayBuffer()); blocks(buf); size(); document.documentElement.classList.add('ready');
  requestAnimationFrame(frame); build().then(() => { need = 1; window.__ready = 1; });
};
boot().catch(e => { console.error(e); document.documentElement.classList.add('nogl'); });
document.fonts?.ready.then(size); addEventListener('load', size);
