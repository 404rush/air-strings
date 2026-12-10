window.fakeHand = function (cx, cy, opts = {}) {
  const pts = Array.from({ length: 21 }, () => ({ x: cx, y: cy, z: 0 }));
  pts[0] = { x: cx, y: cy + 0.15 }; pts[9] = { x: cx, y: cy };
  for (const j of [5, 13, 17]) pts[j] = { x: cx + (j - 9) * 0.006, y: cy };
  const fist = opts.fist;
  // finger tips: extended up unless fist
  const tipsUp = { 12: [0, -0.13], 16: [0.03, -0.12], 20: [0.06, -0.1] };
  for (const [j, [dx, dy]] of Object.entries(tipsUp)) pts[j] = fist ? { x: cx + dx * 0.2, y: cy + 0.03 } : { x: cx + dx, y: cy + dy };
  if (opts.pinch) { pts[4] = { x: cx + 0.02, y: cy - 0.05 }; pts[8] = { x: cx + 0.025, y: cy - 0.055 }; }
  else if (fist) { pts[4] = { x: cx - 0.02, y: cy + 0.02 }; pts[8] = { x: cx - 0.01, y: cy + 0.03 }; }
  else { pts[4] = { x: cx - 0.09, y: cy }; pts[8] = { x: cx + (opts.tipDx || 0), y: opts.tipY ?? cy - 0.12 }; }
  return pts;
};
window.fakeRes = (hs) => ({ landmarks: hs.map((h) => h[0]), handedness: hs.map((h) => [{ categoryName: h[1] }]) });
