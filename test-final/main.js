// INTO THE BUILDING —— 小试验（2026-12-01）
//   说出你的名字 → 分析每个音节（音高、声调、音量、明亮度）→ 生成一条只属于你的地下管道（白线，会扭动）
//   → 镜头在管道里往前飞 → 你的声音在这条管道的回声里再响一次
//   没有麦克风：打字输入名字（按字母 / 汉字算音节），用来测试
//   这是独立的试验页面，不影响主页面 ../index.html
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

// ===== 可以调的参数 =====
const CONFIG = {
  maxRecord: 6,        // 最多录几秒
  minHz: 70, maxHz: 500, // 人声音高范围
  maxSyllables: 6,     // 最多几段（太多的话合并最短的）
  // 管道
  segLen: [10, 40],    // 每个音节的管道长度：基础 + 音节秒数 × 这个
  turnYaw: 80,         // 明亮度（高频多少）→ 左右转多少度
  turnPitch: 35,       // 声调（升 / 降）→ 上下转多少度
  radius: [2, 2.5],    // 半径：基础 + 音量 × 这个
  symmetry: [3, 9],    // 截面的对称数（音高低 → 3 瓣，高 → 9 瓣），像克拉尼图形
  amp: [0.1, 0.28],    // 截面起伏的幅度（明亮度越高越大）
  rings: 260,          // 沿着管道有几圈
  around: 72,          // 每一圈几个点
  ribs: 12,            // 顺着管道的长线有几条
  wave: 0.6,           // 管道"呼吸"的速度（驻波，像克拉尼板在振动）
  flySpeed: 7,         // 镜头在管道里飞多快（米 / 秒）
};

// ===== 场景 =====
const stage = document.getElementById("stage");
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
stage.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x000000);
scene.fog = new THREE.Fog(0x000000, 8, 70);   // 远处的线慢慢消失在黑里
const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.05, 2000);
const orbit = new OrbitControls(camera, renderer.domElement);
orbit.enabled = false;
orbit.enableDamping = true;
addEventListener("resize", () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

// ===== DOM =====
const $ = (id) => document.getElementById(id);
const door = $("door"), speak = $("speak"), statusEl = $("status");
const readout = $("readout"), controls = $("controls");
const meter = $("meter"), mctx = meter.getContext("2d");

// ======================================================
// 1. 录音（按住说话，松开结束；最多 maxRecord 秒）
// ======================================================
let audioCtx = null, stream = null, analyser = null, recorder = null, chunks = [], recTimer = 0;
const ctx = () => audioCtx || (audioCtx = new (window.AudioContext || window.webkitAudioContext)());

async function startRecord() {
  try {
    if (!stream) stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: true } });
  } catch (e) {
    statusEl.textContent = "MICROPHONE UNAVAILABLE — TYPE A NAME INSTEAD";
    return;
  }
  const ac = ctx();
  await ac.resume();
  if (!analyser) {
    analyser = ac.createAnalyser();
    analyser.fftSize = 1024;
    ac.createMediaStreamSource(stream).connect(analyser);
  }
  chunks = [];
  recorder = new MediaRecorder(stream);
  recorder.ondataavailable = (e) => chunks.push(e.data);
  recorder.onstop = finishRecord;
  recorder.start();
  $("record").classList.add("on");
  $("record").textContent = "LISTENING…";
  clearTimeout(recTimer);
  recTimer = setTimeout(stopRecord, CONFIG.maxRecord * 1000);
}
function stopRecord() {
  clearTimeout(recTimer);
  if (recorder && recorder.state === "recording") recorder.stop();
  $("record").classList.remove("on");
  $("record").textContent = "HOLD TO SPEAK";
}
async function finishRecord() {
  statusEl.textContent = "LISTENING TO YOUR VOICE…";
  try {
    const buf = await ctx().decodeAudioData(await new Blob(chunks).arrayBuffer());
    const syl = analyse(buf);
    if (!syl.length) { statusEl.textContent = "TOO QUIET — TRY AGAIN, A LITTLE LOUDER"; return; }
    build(syl, buf);
  } catch (e) {
    console.warn(e);
    statusEl.textContent = "COULD NOT READ THE RECORDING — TRY AGAIN";
  }
}

// 录音的时候：画一条声音的波形
function drawMeter() {
  mctx.clearRect(0, 0, meter.width, meter.height);
  if (!analyser || !recorder || recorder.state !== "recording") return;
  const d = new Float32Array(analyser.fftSize);
  analyser.getFloatTimeDomainData(d);
  mctx.strokeStyle = "#eee";
  mctx.beginPath();
  for (let i = 0; i < d.length; i++) {
    const x = (i / d.length) * meter.width, y = meter.height / 2 + d[i] * meter.height * 0.9;
    i ? mctx.lineTo(x, y) : mctx.moveTo(x, y);
  }
  mctx.stroke();
}

// ======================================================
// 2. 分析声音：切成音节，每个音节取 音高 / 声调走势 / 音量 / 明亮度 / 长短
// ======================================================
function analyse(buf) {
  const x = buf.getChannelData(0), sr = buf.sampleRate;
  const N = 1024, hop = 512, frames = [];
  for (let i = 0; i + N < x.length; i += hop) {
    let s = 0;
    for (let j = 0; j < N; j++) s += x[i + j] * x[i + j];
    frames.push({ rms: Math.sqrt(s / N), f0: pitchAt(x, i, N, sr), cen: centroidAt(x, i, N, sr) });
  }
  if (!frames.length) return [];
  // 平滑的音量包络 → 比阈值大的连续一段 = 一个音节
  const env = frames.map((f, i) => {
    let s = 0, n = 0;
    for (let k = -2; k <= 2; k++) if (frames[i + k]) { s += frames[i + k].rms; n++; }
    return s / n;
  });
  const peak = Math.max(...env);
  if (peak < 0.01) return [];
  const th = peak * 0.18;
  let segs = [], start = -1;
  env.forEach((e, i) => {
    if (e > th && start < 0) start = i;
    if ((e <= th || i === env.length - 1) && start >= 0) { segs.push([start, i]); start = -1; }
  });
  // 中间停顿很短的连起来；太短的丢掉
  segs = segs.reduce((out, s) => {
    const last = out[out.length - 1];
    if (last && s[0] - last[1] < 5) last[1] = s[1]; else out.push(s);
    return out;
  }, []).filter((s) => s[1] - s[0] >= 6);
  // 太多段：合并最短的
  while (segs.length > CONFIG.maxSyllables) {
    let k = 0;
    for (let i = 1; i < segs.length; i++) if (segs[i][1] - segs[i][0] < segs[k][1] - segs[k][0]) k = i;
    const j = k === 0 ? 1 : k - 1, a = Math.min(k, j);
    segs.splice(a, 2, [segs[a][0], segs[a + 1][1]]);
  }
  const med = (a) => { if (!a.length) return 0; const s = [...a].sort((p, q) => p - q); return s[s.length >> 1]; };
  return segs.map(([a, b]) => {
    const fs = frames.slice(a, b + 1);
    const voiced = fs.filter((f) => f.f0 > 0).map((f) => f.f0);
    const third = Math.max(1, Math.floor(voiced.length / 3));
    const p0 = med(voiced.slice(0, third)), p1 = med(voiced.slice(-third));
    return {
      dur: ((b - a) * hop) / sr,
      pitch: med(voiced),                                    // Hz（0 = 没有音高，例如气声）
      slope: p0 && p1 ? 12 * Math.log2(p1 / p0) : 0,         // 声调：升 / 降了几个半音
      loud: fs.reduce((s, f) => s + f.rms, 0) / fs.length / peak,
      bright: fs.reduce((s, f) => s + f.cen, 0) / fs.length, // 明亮度（频谱重心，Hz）
    };
  });
}

// 音高：自相关（在人声范围里找最像的周期）
function pitchAt(x, i0, N, sr) {
  const lo = Math.floor(sr / CONFIG.maxHz), hi = Math.floor(sr / CONFIG.minHz);
  let e0 = 0;
  for (let j = 0; j < N; j++) e0 += x[i0 + j] * x[i0 + j];
  if (e0 < 1e-4) return 0;
  let best = 0, bestLag = 0;
  for (let lag = lo; lag <= Math.min(hi, N - 1); lag++) {
    let s = 0, e1 = 0;
    for (let j = 0; j < N - lag; j++) { s += x[i0 + j] * x[i0 + j + lag]; e1 += x[i0 + j + lag] * x[i0 + j + lag]; }
    const r = s / Math.sqrt(e0 * e1 + 1e-12);
    if (r > best) { best = r; bestLag = lag; }
  }
  return best > 0.55 ? sr / bestLag : 0;
}

// 明亮度：频谱重心（用一个小 FFT）
function centroidAt(x, i0, N, sr) {
  const re = new Float32Array(N), im = new Float32Array(N);
  for (let j = 0; j < N; j++) re[j] = x[i0 + j] * (0.5 - 0.5 * Math.cos((2 * Math.PI * j) / N)); // 汉宁窗
  fft(re, im);
  let s = 0, w = 0;
  for (let k = 1; k < N / 2; k++) { const m = Math.hypot(re[k], im[k]); s += m * (k * sr / N); w += m; }
  return w > 0 ? s / w : 0;
}
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    for (let i = 0; i < n; i += len) for (let j = 0; j < len / 2; j++) {
      const wr = Math.cos(ang * j), wi = Math.sin(ang * j);
      const ur = re[i + j], ui = im[i + j];
      const vr = re[i + j + len / 2] * wr - im[i + j + len / 2] * wi;
      const vi = re[i + j + len / 2] * wi + im[i + j + len / 2] * wr;
      re[i + j] = ur + vr; im[i + j] = ui + vi;
      re[i + j + len / 2] = ur - vr; im[i + j + len / 2] = ui - vi;
    }
  }
}

// 没有麦克风：从打的字"假装"出音节（汉字一个字一个音节；英文按元音分）
function fromText(name) {
  const s = name.trim();
  if (!s) return [];
  const parts = /[㐀-鿿]/.test(s)
    ? [...s].filter((c) => /[㐀-鿿]/.test(c))
    : (s.toLowerCase().match(/[^aeiouy\s]*[aeiouy]+[^aeiouy\s]*/g) || [s]);
  const hash = (t) => { let h = 2166136261; for (const c of t) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return (h >>> 0) / 4294967295; };
  return parts.slice(0, CONFIG.maxSyllables).map((p, i) => {
    const a = hash(p + i), b = hash(i + p + "b"), c = hash("c" + p);
    return { dur: 0.2 + a * 0.3, pitch: 120 + b * 180, slope: (c - 0.5) * 10, loud: 0.5 + a * 0.5, bright: 800 + c * 2400, text: p };
  });
}

// ======================================================
// 3. 生成管道：每个音节一段
//    声调 → 上 / 下转；明亮度 → 左 / 右转、截面起伏；音量 → 粗细；音高 → 截面对称数（3–9 瓣）；长短 → 这一段多长
// ======================================================
let tube = null;   // { curve, length, segs, params(u) , mesh, geo }
const lerp = THREE.MathUtils.lerp, clamp = THREE.MathUtils.clamp;

function build(syl, voiceBuf, intro = false) {   // intro = 入口页背后那条（不出声、不换页面）
  if (tube) { scene.remove(tube.mesh); tube.geo.dispose(); }
  const norm = syl.map((s) => ({
    ...s,
    p: s.pitch ? clamp(Math.log2(s.pitch / 90) / Math.log2(400 / 90), 0, 1) : 0.4, // 音高 0–1
    b: clamp((s.bright - 500) / 3000, 0, 1),                                       // 明亮度 0–1
    t: clamp(s.slope / 8, -1, 1),                                                  // 声调 -1–1
  }));

  // 路线：一段入口直道 → 每个音节一段（慢慢转向）→ 一小段出口
  const pts = [];
  const pos = new THREE.Vector3(0, 0, 0), dir = new THREE.Vector3(0, 0, -1);
  const step = (len, yawDeg, pitchDeg, n = 4) => {
    for (let i = 0; i < n; i++) {
      dir.applyAxisAngle(new THREE.Vector3(0, 1, 0), THREE.MathUtils.degToRad(yawDeg / n));
      const side = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0)).normalize();
      dir.applyAxisAngle(side, THREE.MathUtils.degToRad(pitchDeg / n));
      dir.y = clamp(dir.y, -0.6, 0.6); dir.normalize();
      pos.addScaledVector(dir, len / n);
      pts.push(pos.clone());
    }
  };
  pts.push(pos.clone());
  step(8, 0, -8, 2);   // 入口：往下走一点（进入地下）
  const marks = [];    // 每个音节在管道上的位置（0–1，后面算）
  norm.forEach((s, i) => {
    const len = CONFIG.segLen[0] + s.dur * CONFIG.segLen[1];
    marks.push(pts.length);
    step(len, (s.b - 0.5) * CONFIG.turnYaw * (i % 2 ? -1 : 1), s.t * CONFIG.turnPitch);
  });
  step(8, 0, 0, 2);    // 出口
  const curve = new THREE.CatmullRomCurve3(pts, false, "centripetal");
  const length = curve.getLength();
  const segU = marks.map((k) => k / (pts.length - 1));
  segU.push(1);

  // 管道上 u（0–1）处用哪个音节的参数（两个音节之间平滑过渡）
  const params = (u) => {
    let i = 0;
    while (i < norm.length - 1 && u > segU[i + 1]) i++;
    const a = norm[i], b = norm[Math.min(i + 1, norm.length - 1)];
    const k = THREE.MathUtils.smoothstep(u, segU[i] + (segU[i + 1] - segU[i]) * 0.6, segU[i + 1]);
    const mix = (key) => lerp(a[key], b[key], k);
    return { p: mix("p"), b: mix("b"), t: mix("t"), loud: mix("loud") };
  };

  // 线：一圈一圈 + 顺着管道的长线
  const NR = CONFIG.rings, NT = CONFIG.around;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(NR * NT * 3), 3));
  const index = [];
  for (let r = 0; r < NR; r++) for (let t = 0; t < NT; t++) {
    index.push(r * NT + t, r * NT + ((t + 1) % NT));                         // 圈
    if (r < NR - 1 && t % (NT / CONFIG.ribs) === 0) index.push(r * NT + t, (r + 1) * NT + t); // 长线
  }
  geo.setIndex(index);
  const mesh = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0xeeeeee, fog: true }));
  mesh.frustumCulled = false;
  scene.add(mesh);

  const frames = curve.computeFrenetFrames(NR - 1, false);
  const ringP = [...Array(NR)].map((_, r) => params(r / (NR - 1)));
  // 扭转：声调升 → 顺时针拧，降 → 逆时针（沿着管道累积）
  let tw = 0;
  const twist = ringP.map((q) => (tw += q.t * 0.05));
  tube = { curve, length, norm, params, mesh, geo, frames, ringP, twist, voiceBuf, fly: 0, intro };
  if (intro) return;

  showReadout(norm, length);
  playVoice();
  speak.classList.remove("shown");
  door.classList.remove("shown");
  controls.classList.remove("hidden");
  readout.classList.remove("hidden");
  setView("inside");
}

// 每一帧：截面按"克拉尼"的方式起伏 —— 对称的瓣 × 沿着管道的驻波（会动、会扭）
const _c = new THREE.Vector3(), _n = new THREE.Vector3(), _bn = new THREE.Vector3();
function updateTube(time) {
  if (!tube) return;
  const { curve, frames, ringP, twist, geo } = tube;
  const NR = CONFIG.rings, NT = CONFIG.around, P = geo.attributes.position.array;
  for (let r = 0; r < NR; r++) {
    const u = r / (NR - 1), q = ringP[r];
    curve.getPointAt(u, _c);
    _n.copy(frames.normals[r]); _bn.copy(frames.binormals[r]);
    const R = CONFIG.radius[0] + q.loud * CONFIG.radius[1];
    const kf = lerp(CONFIG.symmetry[0], CONFIG.symmetry[1], q.p);    // 对称数（可以是小数：两个之间慢慢变）
    const k0 = Math.floor(kf), kw = kf - k0;
    const amp = lerp(CONFIG.amp[0], CONFIG.amp[1], q.b);
    const stand = Math.cos(time * CONFIG.wave + u * 14);               // 沿着管道的驻波
    for (let t = 0; t < NT; t++) {
      const th = (t / NT) * Math.PI * 2 + twist[r] + time * 0.15 * q.t;
      const petals = lerp(Math.cos(k0 * th), Math.cos((k0 + 1) * th), kw);
      const rr = R * (1 + amp * petals * stand);
      const i = (r * NT + t) * 3;
      P[i] = _c.x + (_n.x * Math.cos(th) + _bn.x * Math.sin(th)) * rr;
      P[i + 1] = _c.y + (_n.y * Math.cos(th) + _bn.y * Math.sin(th)) * rr;
      P[i + 2] = _c.z + (_n.z * Math.cos(th) + _bn.z * Math.sin(th)) * rr;
    }
  }
  geo.attributes.position.needsUpdate = true;
}

// ======================================================
// 4. 看：在管道里往前飞（到头再从入口开始）/ 从外面看（可以拖着转）
// ======================================================
let view = "inside";
function setView(v) {
  view = v;
  $("view").textContent = v === "inside" ? "OUTSIDE" : "INSIDE";
  orbit.enabled = v === "outside";
  scene.fog.far = v === "inside" ? 70 : 2000;
  if (v === "outside" && tube) {
    const box = new THREE.Box3().setFromObject(tube.mesh), c = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3()).length();
    orbit.target.copy(c);
    camera.position.copy(c).add(new THREE.Vector3(size * 0.6, size * 0.4, size * 0.6));
  }
}
const _look = new THREE.Vector3();
function updateCamera(dt) {
  if (view === "outside") { orbit.update(); return; }
  tube.fly = (tube.fly + (dt * CONFIG.flySpeed) / tube.length) % 0.97;
  tube.curve.getPointAt(tube.fly, camera.position);
  tube.curve.getPointAt(Math.min(1, tube.fly + 0.02), _look);
  camera.lookAt(_look);
}

// ======================================================
// 5. 听：你的声音（或打字时的哼声）放进这条管道的回声里
//    管道越长回声越长；管道越细声音越闷
// ======================================================
function impulse(ac, seconds, decay) {
  const len = Math.floor(ac.sampleRate * seconds), b = ac.createBuffer(2, len, ac.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = b.getChannelData(ch);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
  }
  return b;
}
function playVoice() {
  if (!tube) return;
  const ac = ctx();
  ac.resume();
  const avgR = tube.norm.reduce((s, q) => s + CONFIG.radius[0] + q.loud * CONFIG.radius[1], 0) / tube.norm.length;
  const rv = ac.createConvolver();
  rv.buffer = impulse(ac, clamp(tube.length / 30, 1.5, 6), 2.2);
  const lp = ac.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = 1200 + avgR * 900;
  const dry = ac.createGain(), wet = ac.createGain();
  dry.gain.value = 0.35; wet.gain.value = 1.1;
  lp.connect(dry); lp.connect(rv); rv.connect(wet);
  dry.connect(ac.destination); wet.connect(ac.destination);

  if (tube.voiceBuf) {
    const src = ac.createBufferSource();
    src.buffer = tube.voiceBuf;
    src.connect(lp);
    src.start();
    return;
  }
  // 打字的：每个音节哼一声（按音高和声调）
  let t = ac.currentTime + 0.1;
  for (const s of tube.norm) {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = "triangle";
    o.frequency.setValueAtTime(s.pitch, t);
    o.frequency.linearRampToValueAtTime(s.pitch * Math.pow(2, s.slope / 12), t + s.dur);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.25 * s.loud, t + 0.03);
    g.gain.linearRampToValueAtTime(0, t + s.dur);
    o.connect(g); g.connect(lp);
    o.start(t); o.stop(t + s.dur + 0.05);
    t += s.dur + 0.08;
  }
}

// 左上角：每个音节读到了什么
function showReadout(norm, length) {
  const arrow = (t) => (t > 0.25 ? "↗" : t < -0.25 ? "↘" : "→");
  const lines = norm.map((s, i) =>
    `${i + 1}  ${s.pitch ? Math.round(s.pitch) + " HZ" : "  — HZ"}  ${arrow(s.t)}  ${s.dur.toFixed(2)} S  ${Math.round(lerp(CONFIG.symmetry[0], CONFIG.symmetry[1], s.p))} FOLD`);
  readout.textContent = `SYLLABLES  ${norm.length}\n${lines.join("\n")}\nPASSAGE  ${Math.round(length)} M`;
}

// ======================================================
// 6. 按钮
// ======================================================
$("enter").addEventListener("click", () => { door.classList.remove("shown"); speak.classList.add("shown"); ctx(); });
$("record").addEventListener("pointerdown", startRecord);
$("record").addEventListener("pointerup", stopRecord);
$("record").addEventListener("pointerleave", stopRecord);
$("useTyped").addEventListener("click", () => {
  const syl = fromText($("typed").value);
  if (!syl.length) { statusEl.textContent = "TYPE A NAME FIRST"; return; }
  build(syl, null);
});
$("typed").addEventListener("keydown", (e) => { if (e.key === "Enter") $("useTyped").click(); });
$("listen").addEventListener("click", playVoice);
$("view").addEventListener("click", () => setView(view === "inside" ? "outside" : "inside"));
$("again").addEventListener("click", () => {
  controls.classList.add("hidden");
  readout.classList.add("hidden");
  statusEl.textContent = "";
  speak.classList.add("shown");
});

// 入口页背后：一条默认的管道（用 "into the building" 生成）从外面慢慢转着看
build(fromText("into the building"), null, true);

// 调试：?name=YANG → 直接用这个名字生成
const qName = new URLSearchParams(location.search).get("name");
if (qName) build(fromText(qName), null);

// ======================================================
// 7. 每一帧
// ======================================================
const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.1), time = clock.elapsedTime;
  drawMeter();
  updateTube(time);
  if (tube.intro) {   // 入口页：从外面绕着看
    camera.position.set(Math.sin(time / 9) * 70, 30, Math.cos(time / 9) * 70 - 40);
    camera.lookAt(0, -10, -40);
    scene.fog.far = 2000;
  } else {
    updateCamera(dt);
  }
  renderer.render(scene, camera);
});
