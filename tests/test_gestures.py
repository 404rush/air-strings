# Hand gestures, driven by synthetic hand landmarks (tests/fakehands.js).
SETUP = """(() => {
  window.A = airStrings; A.strings.splice(0);
  window.S = [300, 400, 500].map(y => A.debug.add({x: 300, y}, {x: 980, y}));
  window.toN = (x, y) => [1 - x / 1280, y / 720];
  window.T = 10000; window.frame = (hs) => A.processHands(fakeRes(hs), T += 33);
})()"""

def test_open_hand_sweep_strums_each_string_once(app):
    app.evaluate(SETUP)
    n = app.evaluate("""(() => { const c0 = A.stats().plucks;
      for (let y = 200; y <= 620; y += 30) { const [x, yy] = toN(640, y); frame([[fakeHand(x, yy + 0.13), 'Right']]); }
      return A.stats().plucks - c0; })()""")
    assert n == 3

def test_fist_mutes_and_is_not_a_pinch(app):
    app.evaluate(SETUP)
    r = app.evaluate("""(() => { A.debug.pluck(S[1]);
      for (let i = 0; i < 4; i++) { const [x, y] = toN(640, 400); frame([[fakeHand(x, y - 0.01, {fist: true}), 'Right']]); }
      return [!!S[1].dampT, Object.values(A.debug.hands()).some(h => h.pinching)]; })()""")
    assert r == [True, False]

def test_resting_finger_frets_and_slides(app):
    app.evaluate(SETUP)
    r = app.evaluate("""(() => { const open = S[0].freq, x0 = 300 + 0.75 * 680, out = [];
      let [fx, fy] = toN(x0, 300);
      for (let i = 0; i < 8; i++) frame([[fakeHand(fx, fy + 0.12, {tipY: fy}), 'Left']]);
      out.push(A.debug.soundFreq(S[0]) / open);
      for (let x = x0; x >= 300 + 0.55 * 680; x -= 15) { const [sx, sy] = toN(x, 300); frame([[fakeHand(sx, sy + 0.12, {tipY: sy}), 'Left']]); }
      out.push(A.debug.soundFreq(S[0]) / open);
      for (let i = 0; i < 3; i++) { const [sx, sy] = toN(640, 150); frame([[fakeHand(sx, sy + 0.12, {tipY: sy}), 'Left']]); }
      out.push(A.debug.soundFreq(S[0]) / open);
      return out; })()""")
    assert 1.25 < r[0] < 1.45 and r[1] > r[0] and r[2] == 1

def test_two_hand_pinch_makes_a_string(app):
    app.evaluate(SETUP)
    added = app.evaluate("""(() => { const n0 = A.strings.length;
      for (let i = 0; i < 8; i++) frame([[fakeHand(0.45 - i * 0.03, 0.12, {pinch: true}), 'Left'], [fakeHand(0.55 + i * 0.03, 0.12, {pinch: true}), 'Right']]);
      frame([]); const early = A.strings.length - n0;           // one lost frame: still holding
      for (let i = 0; i < 10; i++) frame([]);                    // hands really gone
      return [early, A.strings.length - n0]; })()""")
    assert added == [0, 1]

def test_pinch_calibration(app):
    r = app.evaluate("""(() => { const A = airStrings; A.debug.forceCamera(); A.debug.startCalibration(); let t = 1000;
      for (let i = 0; i < 50; i++) A.processHands(fakeRes([[fakeHand(0.5, 0.5), 'Right']]), t += 33);
      for (let i = 0; i < 50; i++) A.processHands(fakeRes([[fakeHand(0.5, 0.5, {pinch: true}), 'Right']]), t += 33);
      return [document.getElementById('calib').hidden, !!localStorage.getItem('airStrings.pinch.v1')]; })()""")
    assert r == [True, True]


def test_shaky_hover_never_plucks(app):
    # Bug report: hovering right after pulling a string, or where two strings cross,
    # fired repeated noisy plucks ("TV static"). A pluck now needs a clear side change.
    import random
    random.seed(3)
    app.evaluate("airStrings.applyPreset('empty')")
    app.mouse.move(300, 300); app.mouse.down(); app.mouse.move(900, 320, steps=10); app.mouse.up()
    app.mouse.move(400, 150); app.mouse.down(); app.mouse.move(800, 500, steps=10); app.mouse.up()
    count = lambda: app.evaluate("airStrings.stats().plucks")
    c = count()
    for x, y in [(900, 320), (600, 310), (600, 326)]:  # the end, the middle, the crossing
        for _ in range(40):
            app.mouse.move(x + random.uniform(-2.5, 2.5), y + random.uniform(-2.5, 2.5)); app.wait_for_timeout(16)
    assert count() == c
    app.mouse.move(560, 200); app.wait_for_timeout(100)
    c = count(); app.mouse.move(580, 480, steps=8)
    assert count() - c == 2  # a real swipe still plays both

def test_trembling_fingertip_on_a_string_is_silent(app):
    app.evaluate(SETUP)
    n = app.evaluate("""(() => { const c0 = A.stats().plucks;
      for (let i = 0; i < 60; i++) { const [x, y] = toN(640 + Math.sin(i) * 2, 400 + Math.cos(i * 1.7) * 3);
        frame([[fakeHand(x, y + 0.12, {tipY: y}), 'Right']]); }
      return A.stats().plucks - c0; })()""")
    assert n == 0


# ---------- grabbing a peg, the way hands actually do it ----------
GRAB = """(() => {
  window.A = airStrings; A.strings.splice(0);
  window.S = [A.debug.add({x: 400, y: 200}, {x: 400, y: 600}), A.debug.add({x: 800, y: 200}, {x: 800, y: 600})];
  window.T = 10000; window.frame = (hs) => A.processHands(fakeRes(hs), T += 33);
  window.toN = (x, y) => [1 - x / 1280, y / 720];
  const lerp = (a, b, u) => a.map((p, j) => ({ x: p.x + (b[j].x - p.x) * u, y: p.y + (b[j].y - p.y) * u, z: 0 }));
  // a hand whose index fingertip is at screen (x, y) while open; closing: 0 open .. 1 pinched
  window.handAt = (x, y, closing = 0) => { const [nx, ny] = toN(x, y);
    return lerp(fakeHand(nx, ny + 0.12), fakeHand(nx, ny + 0.12, { pinch: true }), closing); };
  window.aimAndPinch = (x, y, label = 'Right') => { for (let i = 0; i < 8; i++) frame([[handAt(x, y), label]]);
    for (const c of [0.3, 0.6, 0.85, 1, 1, 1]) frame([[handAt(x, y, c), label]]); };
  window.drag = (x0, y0, x1, y1, label = 'Right', each = (i) => {}) => { for (let i = 1; i <= 10; i++) { each(i);
    frame([[handAt(x0 + (x1 - x0) * i / 10, y0 + (y1 - y0) * i / 10, 1), label]]); } };
  window.letGo = (x, y) => { for (const c of [0.6, 0.2, 0, 0, 0, 0, 0, 0, 0, 0]) frame([[handAt(x, y, c), 'Right']]); };
  window.grabbing = () => Object.values(A.debug.hands()).some(h => h.grab);
})()"""

def test_aiming_at_a_peg_then_pinching_grabs_it(app):
    # Bug report: grabbing a string made a new one. The pinch lands 30 to 60 px from where
    # the fingertip aimed, which missed the old 34 px reach, and a miss started a new string.
    app.evaluate(GRAB)
    r = app.evaluate("""(() => { aimAndPinch(400, 200); const g = grabbing(); const y0 = S[0].a.y;
      drag(400, 200, 520, 300); letGo(520, 300);
      return [g, A.strings.length, Math.round(S[0].a.y - y0)]; })()""")
    assert r[0] and r[1] == 2 and r[2] > 60  # grabbed, no new string, and the peg moved with the hand

def test_picking_up_a_peg_doesnt_make_it_jump(app):
    app.evaluate(GRAB)
    jump = app.evaluate("""(() => { aimAndPinch(400, 200); const p = { ...S[0].a };
      frame([[handAt(400, 200, 1), 'Right']]); return Math.hypot(S[0].a.x - p.x, S[0].a.y - p.y); })()""")
    assert jump < 15  # it glides under the pinch instead of snapping ~50 px

def test_a_lost_frame_or_a_label_flip_keeps_the_grab(app):
    app.evaluate(GRAB)
    r = app.evaluate("""(() => { aimAndPinch(400, 200);
      drag(400, 200, 480, 260, 'Right', (i) => { if (i === 3) frame([]); });   // tracking drops one frame
      const afterDrop = grabbing();
      drag(480, 260, 560, 320, 'Left');                                         // and the label flips
      const afterFlip = grabbing(); letGo(560, 320);
      return [afterDrop, afterFlip, A.strings.length]; })()""")
    assert r == [True, True, 2]

def test_one_jittery_frame_doesnt_drop_the_peg(app):
    app.evaluate(GRAB)
    r = app.evaluate("""(() => { aimAndPinch(400, 200);
      frame([[handAt(400, 200, 0.55), 'Right']]);   // fingers look apart for one frame
      const kept = grabbing(); frame([[handAt(400, 200, 1), 'Right']]);
      return [kept, grabbing()]; })()""")
    assert r == [True, True]

def test_pinching_in_open_space_still_makes_a_string(app):
    app.evaluate(GRAB)
    n = app.evaluate("""(() => { aimAndPinch(600, 150); drag(600, 150, 640, 450); letGo(640, 450);
      for (let i = 0; i < 10; i++) frame([]); return A.strings.length; })()""")
    assert n == 3

def test_a_split_second_pinch_mid_strum_makes_no_string(app):
    # From real footage: a blurred hand mid-strum read as a pinch for two frames
    app.evaluate(GRAB)
    n = app.evaluate("""(() => { for (let i = 0; i < 4; i++) frame([[handAt(950 + i * 30, 380), 'Right']]);   // well away from any peg
      frame([[handAt(1070, 390, 1), 'Right']]); frame([[handAt(1170, 400, 1), 'Right']]);  // 66 ms of "pinch", moving fast
      for (let i = 0; i < 6; i++) frame([[handAt(1200 - i * 10, 410), 'Right']]);
      for (let i = 0; i < 10; i++) frame([]); return A.strings.length; })()""")
    assert n == 2
