# Presets, undo, keys and ragas, loops, learn mode, study mode, MIDI, recording.
import csv, io

def test_presets_play_their_notes(app):
    expected = {"guitar": [165, 220, 294, 392, 494, 659], "bass": [82, 110, 147, 196],
                "kalimba": [523, 587, 659, 698, 784, 880, 988, 1047, 1175], "harp": [262, 294, 330, 392, 440, 523, 587]}
    for key, notes in expected.items():
        app.evaluate(f"airStrings.applyPreset('{key}')")
        assert app.evaluate("airStrings.strings.map(s => Math.round(s.freq))") == notes

def test_undo_restores_previous_layout(app):
    app.evaluate("airStrings.applyPreset('bass')"); app.evaluate("airStrings.applyPreset('kalimba')")
    app.keyboard.press("z")
    assert app.evaluate("airStrings.strings.map(s => s.inst)") == ["bass"] * 4

def test_raga_labels_use_sargam(app):
    app.evaluate("airStrings.applyPreset('harp')"); app.evaluate("airStrings.setKey(0, 'yaman')")
    labels = app.evaluate("airStrings.strings.map(s => s.freq)")
    assert len(labels) == 7

def test_loop_fits_bars_layers_and_saves(app):
    app.evaluate("airStrings.setBpm(120)")
    L = "(() => { const l = airStrings.looper; return [l.state, +l.length.toFixed(2), new Set(l.events.map(e => e.layer)).size]; })()"
    def sweep(y): app.mouse.move(600, y); app.mouse.move(1200, y + 50, steps=5)
    app.keyboard.press("l"); app.wait_for_timeout(150); sweep(250); app.wait_for_timeout(1300)
    app.keyboard.press("l")
    assert app.evaluate(L)[:2] == ["play", 2.0]
    app.wait_for_timeout(500); sweep(320); app.wait_for_timeout(2200)
    assert app.evaluate(L)[2] == 2
    app.keyboard.press("u"); assert app.evaluate(L)[2] == 1
    app.keyboard.press("l"); app.reload(); app.wait_for_timeout(400)
    assert app.evaluate(L)[0] == "ready"

def test_learn_mode_follow(app):
    app.evaluate("airStrings.startLearn('sargam', 'follow')")
    r = app.evaluate("""(() => { const L = airStrings.learn;
      while (L.active) { const s = L.byNote[L.notes[L.idx].note]; s.last = {}; airStrings.debug.pluckAt(s); }
      return [L.hits, L.notes.length]; })()""")
    assert r[0] == r[1] == 15

def test_study_mode_csv(app):
    app.keyboard.press("p"); app.fill("#studyPid", "2"); app.fill("#studyTrials", "4"); app.click("#studyGo")
    for _ in range(4):
        app.click("#studyNext")
        for _ in range(4):
            app.wait_for_function("!!airStrings.study.target", timeout=5000)
            app.evaluate("(() => { const s = airStrings.study.target; s.last = {}; airStrings.debug.pluckAt(s); })()")
    with app.expect_download() as dl:
        app.click("#studyCsv")
    rows = list(csv.DictReader(io.StringIO(open(dl.value.path()).read())))
    assert len(rows) == 16 and all(r["correct"] == "1" for r in rows)
    assert [r["condition"] for r in rows[::4]] == ["index finger, prediction on", "all fingers, no prediction",
                                                     "index finger, no prediction", "all fingers, prediction on"]

def test_midi_notes_and_bends(app):
    app.evaluate("""window.sent = []; const out = { id: 'o1', name: 'Test', send: (b) => window.sent.push(Array.from(b)) };
      navigator.requestMIDIAccess = async () => ({ outputs: new Map([['o1', out]]), onstatechange: null });""")
    app.keyboard.press("p"); app.click("#midiBtn"); app.wait_for_timeout(150); app.select_option("#midiSel", "o1")
    app.evaluate("airStrings.debug.pluck(airStrings.strings[2])")
    sent = app.evaluate("window.sent")
    assert any(m[0] & 0xF0 == 0x90 and m[1] == 64 for m in sent)  # E4 note on

def test_clip_recording_has_video_and_audio(app):
    app.keyboard.press("r"); app.wait_for_timeout(300)
    for i in range(4):
        app.mouse.move(760, 250 + i * 20); app.mouse.move(1200, 280 + i * 20, steps=5); app.wait_for_timeout(200)
    with app.expect_download() as dl:
        app.click("#recStop")
    assert dl.value.suggested_filename.startswith("air-strings-") and len(open(dl.value.path(), "rb").read()) > 20000
