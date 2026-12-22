// One string, plucked with a Karplus-Strong loop (the same idea as the full app, in miniature)
// ﹏𓊝﹏ The 404 page: one string to pluck, made the way Air Strings makes them, in miniature.
const c = document.getElementById("c") as HTMLCanvasElement, g = c.getContext("2d")!;
let W = 0, H = 0, actx: AudioContext | null = null, last: { x: number; y: number } | null = null, wob = 0, wobT = 0;
const NOTE = 220 * Math.pow(2, 4 / 12); // a C sharp: the note a 404 makes
function size() { const d = devicePixelRatio || 1; W = innerWidth; H = innerHeight; c.width = W * d; c.height = H * d; g.setTransform(d, 0, 0, d, 0, 0); }
addEventListener("resize", size); size();
const line = () => ({ x1: W * 0.12, x2: W * 0.88, y: H * 0.68 });
function pluck(vel: number) {
  actx ||= new AudioContext();
  const sr = actx.sampleRate, n = Math.round(sr / NOTE), len = Math.round(sr * 2.4), buf = actx.createBuffer(1, len, sr), d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * 0.5 * vel;
  for (let i = n; i < len; i++) d[i] = 0.497 * (d[i - n] + d[i - n + 1]);
  const s = actx.createBufferSource(), gain = actx.createGain(); gain.gain.value = 0.7;
  s.buffer = buf; s.connect(gain).connect(actx.destination); s.start();
  wob = 14 * vel; wobT = performance.now();
}
function move(e: PointerEvent) {
  const L = line(), p = { x: e.clientX, y: e.clientY };
  if (last && p.x > L.x1 && p.x < L.x2 && (last.y - L.y) * (p.y - L.y) < 0) pluck(Math.min(1, 0.4 + Math.abs(p.y - last.y) / 60));
  last = p;
}
addEventListener("pointermove", move);
addEventListener("pointerdown", (e) => { last = { x: e.clientX, y: e.clientY }; });
addEventListener("keydown", (e) => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); pluck(0.8); } });
(function draw(t) {
  requestAnimationFrame(draw);
  const L = line(), age = (t - wobT) / 1000, amp = wob * Math.exp(-age * 3);
  g.clearRect(0, 0, W, H);
  g.beginPath();
  for (let i = 0; i <= 80; i++) {
    const u = i / 80, x = L.x1 + (L.x2 - L.x1) * u;
    const y = L.y + Math.sin(Math.PI * u) * amp * Math.sin(t / 22);
    i ? g.lineTo(x, y) : g.moveTo(x, y);
  }
  g.strokeStyle = `rgba(234,228,216,${0.55 + Math.min(0.45, amp / 20)})`; g.lineWidth = 2.2; g.stroke();
  for (const x of [L.x1, L.x2]) { g.beginPath(); g.arc(x, L.y, 6, 0, Math.PI * 2); g.fillStyle = "#D4A857"; g.fill(); }
})(0);
