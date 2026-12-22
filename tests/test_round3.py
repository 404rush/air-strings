# ﹏𓊝﹏ Round three: sand that forms in one note, keys you can change (and keys that play
# strings), new instruments with held wind notes, backing grooves, and playing along with
# a song you load (tempo, key, tuning, melody out, a MIDI melody lesson in time).
import math, struct, wave
import numpy as np
import pytest

TOAST = "document.getElementById('toast').textContent"
SR = 48000
LOG_ENGINE = """(() => { window.__m = []; const port = airStrings.debug.engine().port, post = port.postMessage.bind(port);
  port.postMessage = (m) => { if (m.type === 'hold' || m.type === 'pluck') __m.push([m.type, m.id, m.on ?? null]); post(m); }; })()"""

# ---------- sand ----------

@pytest.fixture
def calm_app(browser, base_url):
    ctx = browser.new_context(viewport={"width": 1280, "height": 720}, reduced_motion="reduce")
    page = ctx.new_page(); errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(base_url); page.evaluate("localStorage.clear()"); page.reload(); page.click("#mouseOnly"); page.wait_for_timeout(300)
    yield page
    assert errors == []
    ctx.close()

def settle_then_pluck(page):
    page.evaluate("""(() => { const A = airStrings; window.__s = A.debug.add({x: 640, y: 150}, {x: 660, y: 600});
      const C = A.cym; for (let i = 0; i < C.grains.length; i++) C.grains[i] = Math.random();
      C.n = 2; C.m = 5; C.sgn = -1; })()""")
    page.evaluate("airStrings.debug.pluck(__s)")

def test_one_note_draws_its_figure_with_reduced_motion(calm_app):
    settle_then_pluck(calm_app)
    calm_app.wait_for_timeout(1500)
    assert calm_app.evaluate("airStrings.sandOrder()") < 0.12  # it used to take five notes and stay near 0.25

def test_one_note_draws_its_figure(app):
    settle_then_pluck(app)
    app.wait_for_timeout(1500)
    assert app.evaluate("airStrings.sandOrder()") < 0.15

def test_a_held_wind_note_keeps_the_plate_humming(app):
    app.evaluate("airStrings.debug.setInst('bansuri')")
    app.evaluate("window.__s = airStrings.debug.add({x: 640, y: 200}, {x: 640, y: 560})")
    app.mouse.move(600, 380)
    for x in range(600, 660, 6): app.mouse.move(x, 380); app.wait_for_timeout(16)
    app.wait_for_timeout(2500)
    assert app.evaluate("airStrings.cym.held") == 1
    app.mouse.move(760, 380, steps=4); app.wait_for_timeout(100)
    assert app.evaluate("airStrings.cym.held") == 0

# ---------- keys ----------

def test_number_keys_can_play_strings_left_to_right(app):
    app.evaluate("airStrings.applyPreset('harp')")
    app.keyboard.press("Shift+K")
    assert not app.evaluate("document.getElementById('keysCard').hidden")
    app.click("#keysNumbers")
    app.keyboard.press("Escape")
    app.evaluate("airStrings.strings.forEach(s => s.t0 = 0)")
    app.keyboard.press("3")
    rang = app.evaluate("airStrings.strings.filter(s => !s.intro).sort((a, b) => (a.a.x + a.b.x) - (b.a.x + b.b.x)).map(s => s.t0 > 0)")
    assert rang == [False, False, True, False, False, False, False]
    assert app.evaluate("document.getElementById('instName').textContent") == "Harp"  # 3 no longer picks Bass
    assert "play strings 1 to 10" in app.evaluate("document.getElementById('helpKeys').textContent")

def test_rebinding_a_key_swaps_and_is_remembered(app):
    app.keyboard.press("Shift+K")
    app.click("#keyInsts .keyBtn[data-id='inst:koto']")
    app.keyboard.press("1")  # Harp had 1
    assert "Harp moved to 7" in app.evaluate(TOAST)
    app.keyboard.press("Escape")
    app.keyboard.press("1"); assert app.evaluate("document.getElementById('instName').textContent") == "Koto"
    app.keyboard.press("7"); assert app.evaluate("document.getElementById('instName').textContent") == "Harp"
    app.reload(); app.click("#mouseOnly"); app.wait_for_timeout(300)
    app.keyboard.press("1"); assert app.evaluate("document.getElementById('instName').textContent") == "Koto"

def test_a_shortcut_can_move_and_its_tooltip_follows(app):
    app.keyboard.press("Shift+K")
    app.click("#keyShorts .keyBtn[data-id='loop']")
    app.keyboard.press("q")
    app.keyboard.press("Escape")
    assert app.evaluate("document.getElementById('loop').dataset.tip") == "Loop (Q)"
    app.keyboard.press("q")
    assert app.evaluate("airStrings.looper.state") == "rec"
    app.keyboard.press("Shift+K"); app.click("#keysReset"); app.keyboard.press("Escape")
    assert app.evaluate("document.getElementById('loop').dataset.tip") == "Loop (L)"

def test_delete_leaves_an_action_without_a_key(app):
    app.keyboard.press("Shift+K")
    app.click("#keyShorts .keyBtn[data-id='clear']")
    app.keyboard.press("Delete")
    app.keyboard.press("Escape")
    n = app.evaluate("airStrings.strings.length")
    app.keyboard.press("c")
    assert app.evaluate("airStrings.strings.length") == n

def test_a_held_string_key_holds_a_wind_note(app):
    app.evaluate("airStrings.applyPreset('bansuri')")
    app.evaluate(LOG_ENGINE)
    app.keyboard.press("Shift+K"); app.click("#keysNumbers"); app.keyboard.press("Escape")
    app.keyboard.down("6"); app.wait_for_timeout(500); app.keyboard.up("6"); app.wait_for_timeout(50)
    log = app.evaluate("__m")
    assert [e[0] for e in log] == ["pluck", "hold", "hold"] and log[1][2] is True and log[2][2] is False
    sixth = app.evaluate("airStrings.strings.filter(s => !s.intro).sort((a, b) => (a.a.x + a.b.x) - (b.a.x + b.b.x))[5].id")
    assert log[0][1] == sixth

# ---------- instruments ----------

NEW = ["mandolin", "oud", "ukulele", "marimba", "handpan", "bansuri", "shakuhachi", "panflute"]

def render(app, inst, held=False, secs=1.5):
    msgs = f'[{{type:"string",id:1,freq:440,pan:0,p:airStrings.instruments.{inst}.engine}},{{type:"pluck",id:1,pos:0.3,vel:0.8}}' + (',{type:"hold",id:1,on:true}' if held else "") + "]"
    return np.array(app.evaluate(f"async () => Array.from((await airStrings.debug.renderOffline({msgs}, {secs}, 48000, true))[0])"))

def pitch(x, f0, start):
    seg = x[int(SR * start):int(SR * start) + 8192]
    lo, hi = int(SR / (f0 * 1.15)), int(SR / (f0 * 0.87))
    r = np.array([np.dot(seg[:-hi - 2], seg[l:l + len(seg) - hi - 2]) for l in range(lo - 1, hi + 2)])
    k = int(np.argmax(r[1:-1])) + 1; a, b, c = r[k - 1], r[k], r[k + 1]
    return SR / (lo - 1 + k + 0.5 * (a - c) / (a - 2 * b + c))

def test_new_instruments_are_in_tune_and_audible(app):
    for inst in NEW:
        x = render(app, inst, held=inst in ("bansuri", "shakuhachi", "panflute"))
        assert 0.1 < np.abs(x).max() < 1.0, inst
        assert abs(1200 * math.log2(pitch(x, 440, 0.2) / 440)) < 4, inst

def test_wind_sounds_while_held_and_stops_after_a_touch(app):
    held, touch = render(app, "bansuri", True), render(app, "bansuri", False)
    rms = lambda x, a, b: float(np.sqrt(np.mean(x[int(a * SR):int(b * SR)] ** 2)))
    assert rms(held, 1.2, 1.4) > 0.5 * rms(held, 0.3, 0.5)   # steady while held
    assert rms(touch, 1.2, 1.4) < 0.01 * rms(touch, 0.05, 0.2)  # a quick touch is a short note

def test_every_instrument_has_a_bus_and_a_blurb(app):
    keys = app.evaluate("Object.keys(airStrings.instruments)")
    assert len(keys) == 19 and all(k in keys for k in NEW)
    app.keyboard.press("i")
    assert app.evaluate("document.querySelectorAll('#instRow .inst').length") == 19
    assert app.evaluate("[...document.querySelectorAll('#instRow .inst small')].every(s => s.textContent.length > 3)")

def test_bansuri_preset_is_sa_to_sa(app):
    app.evaluate("airStrings.applyPreset('bansuri')")
    names = app.evaluate("airStrings.strings.filter(s => !s.intro).sort((a, b) => a.a.x - b.a.x).map(s => s.inst)")
    assert names == ["bansuri"] * 8

# ---------- grooves ----------

def test_every_groove_plays_and_follows_the_tempo(app):
    app.click("#backBtn")
    for key in app.evaluate("Object.keys(airStrings.grooves.GROOVES)"):
        app.click(f".groove[data-key='{key}']")
        app.wait_for_timeout(400)
        assert app.evaluate("airStrings.grooves.groove.on") and app.evaluate("airStrings.grooves.groove.key") == key
        assert app.evaluate(f"document.querySelector('.groove[data-key={key}]').getAttribute('aria-checked')") == "true"
    assert app.evaluate("airStrings.drone.on")  # tabla grooves bring the tanpura
    app.keyboard.press("n")
    assert not app.evaluate("airStrings.grooves.groove.on")

def test_a_groove_shakes_the_sand_on_the_kick(app):
    app.evaluate("airStrings.grooves.startGroove('four')")
    peak = 0
    for _ in range(20):
        app.wait_for_timeout(50); peak = max(peak, app.evaluate("airStrings.cym.kick"))
    assert peak > 0.3

# ---------- songs ----------

def make_song(path, bpm=120.5, cents=20, secs=20, root_midi=62, scale=(0, 2, 4, 5, 7, 9, 11, 12, 11, 9, 7, 4, 2, 0, 7, 4)):
    """Kicks on every beat plus a melody of D major notes, tuned `cents` sharp."""
    t = np.arange(int(secs * 44100)) / 44100
    y = np.zeros_like(t); per = 60 / bpm
    for k in np.arange(0.25, secs - 0.5, per):
        i = int(k * 44100); n = int(0.3 * 44100); tt = np.arange(n) / 44100
        y[i:i + n] += 0.8 * np.sin(2 * np.pi * np.cumsum(50 + 100 * np.exp(-tt / 0.03)) / 44100) * np.exp(-tt / 0.12)
    for j, k in enumerate(np.arange(0.25, secs - 1, per * 2)):
        f = 440 * 2 ** ((root_midi + 12 + scale[j % len(scale)] - 69 + cents / 100) / 12)
        i, n = int(k * 44100), int(per * 2 * 44100 * 0.95); tt = np.arange(n) / 44100
        y[i:i + n] += 0.25 * (np.sin(2 * np.pi * f * tt) + 0.3 * np.sin(4 * np.pi * f * tt)) * np.minimum(1, tt / 0.02)
    # a bass note on the key note under each bar, like an 808
    for k in np.arange(0.25, secs - 2, per * 4):
        i, n = int(k * 44100), int(per * 4 * 44100 * 0.9); tt = np.arange(n) / 44100
        y[i:i + n] += 0.35 * np.sin(2 * np.pi * 440 * 2 ** ((root_midi - 24 - 69 + cents / 100) / 12) * tt) * np.exp(-tt / 1.5)
    y = (y / np.abs(y).max() * 0.8 * 32767).astype(np.int16)
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(44100); w.writeframes(y.tobytes())

def test_song_analysis_finds_tempo_key_tuning_and_takes_the_melody_out(app, tmp_path):
    make_song(tmp_path / "s.wav")
    app.click("#backBtn")
    app.set_input_files("#songFile", str(tmp_path / "s.wav"))
    app.wait_for_function("document.getElementById('songInfo').textContent.includes('bpm')", timeout=60000)
    a = app.evaluate("(() => { const a = airStrings.song().a; return { bpm: a.bpm, root: a.root, scale: a.scale, cents: a.cents } })()")
    assert abs(a["bpm"] - 120.5) < 0.6
    assert a["root"] == 2 and a["scale"] == "major"
    assert abs(a["cents"] - 20) <= 6
    assert app.evaluate("airStrings.song().bg")
    # matched: the strings now sit in D major, 20 cents sharp
    assert app.evaluate("document.getElementById('scaleSel').value") == "major"
    s = app.evaluate("airStrings.debug.soundFreq(airStrings.debug.add({x: 300, y: 400}, {x: 800, y: 400}))")
    dev = 1200 * math.log2(s / 440); assert abs(dev - round(dev / 100) * 100 - a["cents"]) < 1
    # closing the song puts the key and pitch back
    app.click("#songClose")
    assert app.evaluate("document.getElementById('scaleSel').value") == "pentatonic"

def test_song_analysis_hears_harmonic_minor(app, tmp_path):
    # Trap and phonk lean on harmonic minor (a raised seventh). A song in F# harmonic minor,
    # 15 cents flat, with an 808 on F#: the strings should get E#, not E.
    make_song(tmp_path / "hm.wav", bpm=150, cents=-15, root_midi=66, scale=[0, 2, 3, 5, 7, 8, 11, 12, 11, 8, 7, 3, 2, 0, 11, 7])
    app.click("#backBtn")
    app.set_input_files("#songFile", str(tmp_path / "hm.wav"))
    app.wait_for_function("document.getElementById('songInfo').textContent.includes('bpm')", timeout=60000)
    a = app.evaluate("(() => { const a = airStrings.song().a; return { bpm: a.bpm, root: a.root, scale: a.scale, cents: a.cents } })()")
    assert a["root"] == 6 and a["scale"] == "harmonic-minor"
    assert abs(a["cents"] + 15) <= 6 and abs(a["bpm"] - 150) < 0.6

def test_the_beat_light_follows_a_song(app, tmp_path):
    make_song(tmp_path / "s.wav", secs=10)
    app.click("#backBtn")
    app.set_input_files("#songFile", str(tmp_path / "s.wav"))
    app.wait_for_function("document.getElementById('songInfo').textContent.includes('bpm')", timeout=60000)
    app.click("#songPlay")
    lit = 0
    for _ in range(40): app.wait_for_timeout(25); lit += app.evaluate("document.getElementById('loop').classList.contains('beat')")
    assert lit > 0  # it only ever lit for the metronome

def test_song_analysis_removes_the_melody_but_keeps_the_kick(app):
    # Built on the page: a kick every half second and a held 880 Hz tone over it
    r = app.evaluate("""(() => {
      const sr = 44100, n = sr * 10, x = new Float32Array(n);
      for (let b = 0.25; b < 9.5; b += 0.5) { let ph = 0; const i0 = Math.round(b * sr);
        for (let i = 0; i < sr * 0.3; i++) { const t = i / sr; ph += (50 + 100 * Math.exp(-t / 0.03)) / sr; x[i0 + i] += 0.8 * Math.sin(2 * Math.PI * ph) * Math.exp(-t / 0.12); } }
      for (let i = 0; i < n; i++) x[i] += 0.3 * Math.sin(2 * Math.PI * 880 * i / sr);
      const a = airStrings.analyse([x], sr, true);
      const tone = (y, f) => { let re = 0, im = 0; for (let i = sr; i < sr * 9; i++) { const w = 2 * Math.PI * f * i / sr; re += y[i] * Math.cos(w); im += y[i] * Math.sin(w); } return Math.hypot(re, im); };
      const low = (y) => { let s = 0; for (let i = sr; i < sr * 9; i++) s += y[i] * y[i]; return s; };
      return [tone(x, 880), tone(a.bg[0], 880), low(x), low(a.bg[0])]; })()""")
    assert r[1] < r[0] * 0.2   # the held tone is mostly gone (more than 14 dB down)
    assert r[3] > r[2] * 0.2   # the kicks are still there

def test_midi_import_keeps_long_songs_in_time(app, tmp_path):
    # 60 notes with lengths that don't fall on sixteenths: onsets are rounded, so the total can't drift
    div, ticks, t = 480, [], 0
    for i in range(60): ticks.append(t); t += 130 + (i % 3) * 3  # just over a quarter of a beat each
    ev = b"\x00\xff\x51\x03" + (500000).to_bytes(3, "big"); last = 0
    def vlq(v):
        out = [v & 0x7f]; v >>= 7
        while v: out.insert(0, 0x80 | (v & 0x7f)); v >>= 7
        return bytes(out)
    for k in ticks: ev += vlq(k - last) + bytes([0x90, 60 + k % 5, 90]); last = k
    ev += b"\x00\xff\x2f\x00"
    (tmp_path / "m.mid").write_bytes(b"MThd" + struct.pack(">IHHH", 6, 0, 1, div) + b"MTrk" + struct.pack(">I", len(ev)) + ev)
    app.click("#backBtn")
    make_song(tmp_path / "s.wav", secs=8)
    app.set_input_files("#songFile", str(tmp_path / "s.wav"))
    app.wait_for_function("document.getElementById('songInfo').textContent.includes('bpm')", timeout=60000)
    app.set_input_files("#songMidi", str(tmp_path / "m.mid"))
    app.wait_for_function("!!airStrings.SONGS.songMelody")  # the file is read asynchronously
    song = app.evaluate("airStrings.SONGS.songMelody")
    beats = [float(n.split(":")[1]) if ":" in n else 1 for n in song["notes"].split(" ")]
    assert abs(sum(beats[:-1]) - round(ticks[-1] / div * 4) / 4) < 1e-9
    assert song["lead"] == 0
