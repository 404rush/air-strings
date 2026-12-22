# ﹏𓊝﹏ Features from what players of air instruments asked for: chord mode, desk mode,
# small moves, the camera light, camera trouble, loops on the beat, coaching, privacy,
# MIDI CC, and learning that sticks.
import pathlib
FAKE_HANDS = (pathlib.Path(__file__).resolve().parent / "fakehands.js").read_text()

PC = "(f) => ((Math.round(69 + 12 * Math.log2(f / 440)) % 12) + 12) % 12"

def test_chord_mode_tunes_every_string_to_the_chord(app):
    r = app.evaluate(f"""(() => {{ const A = airStrings, pc = {PC};
      A.setChordMode(true); const c0 = A.strings.map(s => pc(s.freq));
      A.setChord(1); const c1 = A.strings.map(s => pc(s.freq));        // IV in C: F A C
      return [c0, c1, A.chordSet().map(c => c.root)]; }})()""")
    c0, c1, roots = r
    assert set(c0) <= {0, 4, 7} and len(set(c0)) == 3     # C major: C E G, all three used
    assert set(c1) <= {5, 9, 0}
    assert roots == [0, 5, 7, 9, 2]                         # C F G Am Dm

def test_chord_keys_and_bar(app):
    app.keyboard.press("o")
    assert app.evaluate("!document.getElementById('chordBar').hidden")
    app.keyboard.press("3")
    assert app.evaluate("airStrings.chord.idx") == 2
    assert app.evaluate("document.getElementById('instName').textContent") == "Harp"  # 3 didn't pick the bass
    app.click("#chordBtns .chord:nth-child(4)")
    assert app.evaluate("airStrings.chord.idx") == 3
    app.click("#chordOff")
    assert app.evaluate("document.getElementById('chordBar').hidden && !airStrings.chord.on")

def test_minor_key_gets_minor_chords(app):
    app.evaluate("airStrings.setKey(9, 'minor', false); airStrings.setChordMode(true, false)")
    assert app.evaluate("airStrings.chordSet().map(c => c.root + (c.minor ? 'm' : ''))") == ["9m", "2m", "4m", "5", "7"]

def test_fingers_on_the_left_hand_pick_the_chord(app):
    r = app.evaluate("""(() => { const A = airStrings; A.setChordMode(true, false); let T = 5000;
      // left hand (on the left of the screen) shows N fingers: fold the others into the palm
      const show = (n) => { const h = fakeHand(0.8, 0.5), wrist = h[0];
        const fold = (j) => { h[j] = { x: wrist.x + (h[j].x - wrist.x) * 0.2, y: wrist.y - 0.04 }; };
        const order = [8, 12, 16, 20]; order.slice(Math.min(4, n)).forEach(fold);
        if (n < 5) h[4] = { x: h[5].x + 0.005, y: h[5].y + 0.01 };  // thumb tucked unless all five
        return h; };
      const frame = (n) => A.processHands(fakeRes([[show(n), 'Left'], [fakeHand(0.25, 0.5), 'Right']]), T += 33);
      const out = [];
      for (const n of [2, 4, 1]) { for (let i = 0; i < 8; i++) frame(n); out.push(A.chord.idx); }
      return out; })()""")
    assert r == [1, 3, 0]

def test_lessons_turn_chord_mode_off(app):
    app.evaluate("airStrings.setChordMode(true, false); airStrings.startLearn('ode', 'follow')")
    assert not app.evaluate("airStrings.chord.on")
    assert app.evaluate("document.getElementById('chordBar').hidden")

def test_desk_mode_flips_the_view_and_uses_small_moves(app):
    app.keyboard.press("p"); app.click("#deskBtn")
    assert app.evaluate("[document.getElementById('camViewSel').value, document.getElementById('reachSel').value]") == ["above", "small"]
    # a fingertip on the right of a top-down camera's picture is on the right of the stage
    x = app.evaluate("airStrings.debug.toScreen({x: 0.8, y: 0.5}).x")
    assert x > 1280 * 0.8
    app.evaluate("document.getElementById('camViewSel').value = 'mirror'; document.getElementById('camViewSel').dispatchEvent(new Event('change'))")
    assert app.evaluate("airStrings.debug.toScreen({x: 0.8, y: 0.5}).x") < 1280 * 0.25

def test_camera_light_turns_off_and_on(browser, base_url):
    ctx = browser.new_context(viewport={"width": 1280, "height": 720}, permissions=["camera"])
    ctx.route("**/fonts.googleapis.com/**", lambda r: r.fulfill(body="", content_type="text/css"))
    page = ctx.new_page(); page.goto(base_url)
    page.evaluate("localStorage.setItem('airStrings.pinch.v1', JSON.stringify({ skipped: true }))")
    page.click("#go")
    page.wait_for_function("!document.getElementById('camPill').hidden && document.getElementById('camToggle').textContent === 'Turn off'", timeout=20000)
    page.click("#camToggle")
    assert page.evaluate("[document.getElementById('v').srcObject, document.getElementById('camState').textContent]") == [None, "Camera off"]
    page.click("#camToggle")
    page.wait_for_function("document.getElementById('camToggle').textContent === 'Turn off'", timeout=20000)
    ctx.close()

def test_blocked_camera_shows_steps_and_retries(browser, base_url):
    ctx = browser.new_context(viewport={"width": 1280, "height": 720})
    ctx.route("**/fonts.googleapis.com/**", lambda r: r.fulfill(body="", content_type="text/css"))
    ctx.add_init_script("""window.__allow = false; const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      navigator.mediaDevices.getUserMedia = (c) => window.__allow ? real(c) : Promise.reject(new DOMException('no', 'NotAllowedError'));""")
    page = ctx.new_page(); page.goto(base_url)
    page.click("#go")
    page.wait_for_function("!document.getElementById('camHelp').hidden")
    assert page.evaluate("document.querySelectorAll('#camHelpSteps li').length") == 3
    assert page.evaluate("document.getElementById('camToggle').textContent") == "Turn on"  # one tap away
    page.evaluate("window.__allow = true"); page.click("#camHelpRetry")
    page.wait_for_function("document.getElementById('camToggle').textContent === 'Turn off'", timeout=20000)
    ctx.close()

def test_in_app_browser_warning(browser, base_url):
    ua = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 300.0"
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, user_agent=ua)
    page = ctx.new_page(); page.goto(base_url)
    assert page.evaluate("!document.getElementById('inApp').hidden")
    assert "Instagram" in page.evaluate("document.getElementById('inAppTitle').textContent")
    ctx.close()
    ctx = browser.new_context(viewport={"width": 1280, "height": 720})
    page = ctx.new_page(); page.goto(base_url)
    assert page.evaluate("document.getElementById('inApp').hidden")
    ctx.close()

def test_side_on_hand_gets_a_tip(app):
    app.evaluate("airStrings.debug.forceCamera()")
    msg = app.evaluate("""(() => { const A = airStrings; let T = 9000;
      const edge = () => { const h = fakeHand(0.5, 0.5); for (const j of [5, 13, 17]) h[j] = { x: 0.5 + (j - 9) * 0.0008, y: 0.5 }; return h; };
      for (let i = 0; i < 70; i++) A.processHands(fakeRes([[edge(), 'Right']]), T += 33);
      return document.getElementById('toast').textContent; })()""")
    assert "palms" in msg

def test_loop_notes_snap_to_the_beat(app):
    app.evaluate("airStrings.setBpm(120)")  # a sixteenth is 0.125 s
    app.keyboard.press("p"); app.check("#loopSnapChk"); app.keyboard.press("Escape")
    ts = app.evaluate("""(() => { const A = airStrings, L = A.looper; A.toggleLoop();
      const offs = [0.07, 0.31, 0.58, 0.9];
      for (const o of offs) L.events.push({ t: o, s: A.strings[0], pos: 0.5, vel: 0.5, layer: 0 });
      L.start = performance.now() / 1000 - 1.95; A.toggleLoop(); return L.events.map(e => e.t); })()""")
    assert all(abs(t / 0.125 - round(t / 0.125)) < 1e-6 for t in ts)

def test_buzz_on_pluck_only_for_players(app):
    n = app.evaluate("""(() => { const A = airStrings; let calls = 0; navigator.vibrate = () => { calls++; return true; };
      A.buzz.on = true; const s = A.strings[0];
      s.last = {}; A.debug.pluck(s);                       // 'test' (like a loop or a song): no buzz
      A.processHands(fakeRes([]), 1);
      return calls; })()""")
    assert n == 0
    app.mouse.move(560, 300); app.mouse.move(1000, 320, steps=12)
    assert app.evaluate("airStrings.buzz.last > 0")

def test_simple_dock_and_more(app):
    assert app.evaluate("getComputedStyle(document.getElementById('clear')).display") == "none"
    app.click("#moreBtn")
    assert app.evaluate("getComputedStyle(document.getElementById('clear')).display") != "none"
    app.reload(); app.add_script_tag(content=FAKE_HANDS); app.click("#mouseOnly")
    assert app.evaluate("document.getElementById('dock').classList.contains('full')")  # remembered

def test_first_run_tips_follow_what_you_do(app):
    app.wait_for_function("!document.getElementById('coach').hidden", timeout=4000)
    assert "Play" in app.inner_text("#coach")
    app.mouse.move(560, 300); app.mouse.move(1000, 320, steps=12)          # pluck
    app.wait_for_function("document.getElementById('coachText').textContent.includes('Make a string')", timeout=4000)
    app.mouse.move(300, 640); app.mouse.down(); app.mouse.move(700, 660, steps=6); app.mouse.up()   # make a string
    app.wait_for_function("document.getElementById('coachText').textContent.includes('Change the sound')", timeout=4000)
    app.keyboard.press("3")
    assert app.evaluate("document.getElementById('coach').hidden && localStorage.getItem('airStrings.coach.v1') === 'done'")

def test_privacy_card_and_forget_everything(app):
    app.keyboard.press("?"); app.click("#privacyOpen")
    assert app.evaluate("!document.getElementById('privacyCard').hidden")
    net = app.inner_text("#privacyNet")  # online or saved offline, the fonts come from this site
    assert net and "Google Fonts" not in net
    app.evaluate("localStorage.setItem('airStrings.test', '1'); localStorage.setItem('other.site', '1')")
    app.click("#forgetBtn"); assert "again" in app.inner_text("#forgetBtn")
    with app.expect_navigation(): app.click("#forgetBtn")
    assert app.evaluate("[localStorage.getItem('airStrings.test'), localStorage.getItem('other.site')]") == [None, "1"]

def test_hands_send_midi_controls(app):
    sent = app.evaluate("""(() => { const A = airStrings, out = []; A.setMidiOut({ send: (m) => out.push(m) });
      document.getElementById('midiCcChk').click();
      A.processHands(fakeRes([[fakeHand(0.3, 0.3), 'Right']]), 1000);
      A.processHands(fakeRes([[fakeHand(0.3, 0.3), 'Right']]), 1033);    // unchanged: nothing new
      return out; })()""")
    ccs = {m[1]: m[2] for m in sent}
    assert all(m[0] == 0xBF for m in sent) and set(ccs) == {1, 74, 11} and len(sent) == 3
    assert ccs[1] > 80 and ccs[74] > 80  # high on screen, and on the right (mirrored camera)

def test_progress_and_best_scores(app):
    r = app.evaluate("""(() => { const A = airStrings; const play = () => { A.startLearn('ode', 'follow'); const L = A.learn;
        while (L.active) { const s = L.byNote[L.notes[L.idx].note]; s.last = {}; A.debug.pluckAt(s); } };
      play(); const first = document.getElementById('toast').textContent; play();
      return [first, JSON.parse(localStorage.getItem('airStrings.progress.v1')).songs.ode.plays,
        document.getElementById('songSel').selectedOptions[0] && [...document.getElementById('songSel').options].find(o => o.value === 'ode').textContent,
        document.getElementById('progressNote').textContent]; })()""")
    assert "100% accurate" in r[0] and r[1] == 2 and "best 100%" in r[2] and "1 song" in r[3]

def test_timed_mode_notes_travel_down_the_strings(app):
    app.evaluate("airStrings.setBpm(100); airStrings.startLearn('twinkle', 'timed')")
    # record the small dots drawn each frame, then check some lie part-way along an upcoming note's string
    app.evaluate("""(() => { const C = CanvasRenderingContext2D.prototype, arc = C.arc; window.__dots = [];
      C.arc = function (x, y, r, ...rest) { if (r >= 5 && r <= 9) window.__dots.push([x, y]); return arc.call(this, x, y, r, ...rest); }; })()""")
    ok = app.wait_for_function("""(() => { const L = airStrings.learn; if (!L.active) return false;
      const on = (p, s) => { const dx = s.b.x - s.a.x, dy = s.b.y - s.a.y, L2 = dx * dx + dy * dy, t = ((p[0] - s.a.x) * dx + (p[1] - s.a.y) * dy) / L2;
        const d = Math.abs((p[0] - s.a.x) * dy - (p[1] - s.a.y) * dx) / Math.sqrt(L2), len = Math.sqrt(L2);
        return d < 1.5 && t * len > 15 && (1 - t) * len > 15; };                      // on the string, away from both pegs
      const up = L.notes.slice(L.idx, L.idx + 6).map(n => L.byNote[n.note]);
      const hit = window.__dots.some(p => up.some(s => on(p, s))); window.__dots = []; return hit; })()""", timeout=6000, polling=100)
    assert ok

def _smf(notes, tpq=480, tempo=500000):
    # a format-0 MIDI file: tempo, then each note held for its length
    def vlq(n):
        out = [n & 0x7F]; n >>= 7
        while n: out.insert(0, (n & 0x7F) | 0x80); n >>= 7
        return bytes(out)
    ev = b"\x00\xff\x51\x03" + tempo.to_bytes(3, "big")
    for note, beats in notes:
        ev += b"\x00" + bytes([0x90, note, 90]) + vlq(int(beats * tpq)) + bytes([0x80, note, 0])
    ev += b"\x00\xff\x2f\x00"
    return b"MThd" + (6).to_bytes(4, "big") + (0).to_bytes(2, "big") + (1).to_bytes(2, "big") + tpq.to_bytes(2, "big") + b"MTrk" + len(ev).to_bytes(4, "big") + ev

def test_import_a_midi_file_as_a_song(app):
    data = _smf([(60, 1), (62, 1), (64, 1), (65, 0.5), (67, 1.5), (72, 2)], tempo=600000)  # 100 bpm
    app.keyboard.press("p")
    app.set_input_files("#midiFile", files=[{"name": "my_tune.mid", "mimeType": "audio/midi", "buffer": data}])
    app.wait_for_function("airStrings.learn.active", timeout=4000)
    song = app.evaluate("airStrings.learn.song")
    assert song["name"] == "my tune" and song["bpm"] == 100
    assert song["notes"] == "C4 D4 E4 F4:0.5 G4:1.5 C5:2"
    assert app.evaluate("JSON.parse(localStorage.getItem('airStrings.songs.v1')).length") == 1
    app.click("#lpStop"); app.keyboard.press("p")
    app.click("#songRemove")
    assert app.evaluate("JSON.parse(localStorage.getItem('airStrings.songs.v1')).length") == 0

def test_a_bad_midi_file_says_so(app):
    app.keyboard.press("p")
    app.set_input_files("#midiFile", files=[{"name": "nope.mid", "mimeType": "audio/midi", "buffer": b"not a midi file at all"}])
    app.wait_for_function("document.getElementById('toast').classList.contains('error')", timeout=4000)
    assert "MIDI" in app.inner_text("#toast")

def test_chord_change_damps_instead_of_sliding(app):
    # Bug report: chord mode sounded like tearing. A chord change slid every ringing string
    # to its new note; now strings that change are damped and retuned silently.
    app.mouse.click(640, 690)  # wakes the audio engine
    app.wait_for_function("airStrings.debug.engine()", timeout=8000)
    sent = app.evaluate("""(() => { const A = airStrings, port = A.debug.engine().port, out = [], post = port.postMessage.bind(port);
      port.postMessage = (m) => { out.push(m.type); return post(m); };
      A.setChordMode(true, false); out.length = 0; A.setChord(1); port.postMessage = post; return out; })()""")
    assert "retune" in sent and "freq" not in sent and "mute" not in sent

def test_damped_retune_is_silent_and_lands_on_the_new_note(app):
    r = app.evaluate("""async () => {
      const sr = 48000, ctx = new OfflineAudioContext(1, sr * 0.8, sr);
      await ctx.audioWorklet.addModule(airStrings.debug.engineUrl());
      const node = new AudioWorkletNode(ctx, "strings-engine", { numberOfInputs: 0, numberOfOutputs: 10, outputChannelCount: Array(10).fill(2) });
      node.connect(ctx.destination, 0, 0);
      const p = airStrings.instruments.harp.engine, q = 128 / sr;
      const at = (t, m) => ctx.suspend(Math.round(t / q) * q).then(() => { node.port.postMessage(m); ctx.resume(); });
      at(0, { type: "string", id: 1, freq: 261.63, pan: 0, p }); at(0.01, { type: "pluck", id: 1, pos: 0.5, vel: 0.7 });
      at(0.3, { type: "retune", id: 1, freq: 329.63 }); at(0.5, { type: "pluck", id: 1, pos: 0.5, vel: 0.7 });
      const x = (await ctx.startRendering()).getChannelData(0);
      const rms = (a, b) => { let s = 0; for (let i = a * sr; i < b * sr; i++) s += x[i] * x[i]; return Math.sqrt(s / ((b - a) * sr)); };
      // pitch of the new pluck by counting upward zero crossings
      let z = 0; for (let i = 0.6 * sr; i < 0.78 * sr; i++) if (x[i - 1] < 0 && x[i] >= 0) z++;
      return [rms(0.25, 0.3), rms(0.32, 0.5), z / 0.18]; }""")
    before, after, f = r
    assert after < before * 0.001       # silent within ~20 ms, no swooping tail
    assert abs(f - 329.63) < 12         # and the next pluck is on the new note

def test_chord_hand_keeps_its_job_while_the_other_hand_strums(app):
    r = app.evaluate("""(() => { const A = airStrings; A.setChordMode(true, false); let T = 5000;
      const show = (x, n) => { const h = fakeHand(x, 0.5), w = h[0]; [8, 12, 16, 20].slice(n).forEach(j => { h[j] = { x: w.x + (h[j].x - w.x) * 0.2, y: w.y - 0.04 }; });
        if (n < 5) h[4] = { x: h[5].x + 0.005, y: h[5].y + 0.01 }; return h; };
      for (let i = 0; i < 10; i++) A.processHands(fakeRes([[show(0.7, 2), 'Left'], [fakeHand(0.3, 0.5), 'Right']]), T += 33);
      const picked = A.chord.idx;
      // the strumming hand (5 fingers open) sweeps to the far left of the screen, past the chord hand
      for (let i = 0; i <= 12; i++) A.processHands(fakeRes([[show(0.7, 2), 'Left'], [fakeHand(0.3 + i * 0.05, 0.5), 'Right']]), T += 33);
      for (let i = 0; i < 10; i++) A.processHands(fakeRes([[show(0.7, 2), 'Left'], [fakeHand(0.92, 0.5), 'Right']]), T += 33); // and stays there a moment
      return [picked, A.chord.idx]; })()""")
    assert r == [1, 1]
