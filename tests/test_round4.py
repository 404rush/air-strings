# ﹏𓊝﹏ Round four: allowing for how late you hear the sound (Bluetooth), and songs whose
# tempo moves (live drums, tempo changes): warned about, and followed as they play.
import wave
import numpy as np

def kick_song(path, beat_times, secs, tone=True):
    """Kicks at the given times (and a held tone), written as a mono WAV."""
    sr = 44100; y = np.zeros(int(secs * sr))
    for b in beat_times:
        i = int(b * sr); n = min(int(0.25 * sr), len(y) - i); tt = np.arange(n) / sr
        if n > 0: y[i:i + n] += 0.8 * np.sin(2 * np.pi * np.cumsum(50 + 100 * np.exp(-tt / 0.03)) / sr) * np.exp(-tt / 0.12)
    if tone: y += 0.15 * np.sin(2 * np.pi * 660 * np.arange(len(y)) / sr)
    y = (y / np.abs(y).max() * 0.8 * 32767).astype(np.int16)
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr); w.writeframes(y.tobytes())

def beats(secs, bpm_at):
    t, out = 0.3, []
    while t < secs - 0.5: out.append(t); t += 60 / bpm_at(t)
    return out

def load(app, path):
    app.click("#backBtn")
    app.set_input_files("#songFile", str(path))
    app.wait_for_function("document.getElementById('songInfo').textContent.includes('bpm')", timeout=90000)
    return app.evaluate("document.getElementById('songInfo').textContent")

# ---------- sound delay ----------

def test_a_loop_takes_the_sound_delay_off_what_you_play(app):
    app.evaluate("airStrings.latency.setMeasuredDelay(0.2)")
    app.evaluate("airStrings.applyPreset('harp')")
    app.keyboard.press("l")
    app.wait_for_timeout(500)
    t = app.evaluate("(() => { const s = airStrings.strings.filter(x => !x.intro)[0]; airStrings.debug.pluck(s); return performance.now() / 1000 - airStrings.looper.start; })()")
    ev = app.evaluate("airStrings.looper.events[0].t")
    assert abs((t - ev) - 0.2) < 0.02  # recorded 200 ms earlier than played: where you meant it
    app.evaluate("airStrings.latency.setMeasuredDelay(null)")

def test_a_lesson_expects_your_notes_when_you_hear_the_beat(app):
    app.evaluate("airStrings.latency.setMeasuredDelay(0)")
    app.evaluate("airStrings.startLearn('twinkle', 'timed')")
    d0 = app.evaluate("airStrings.learn.due[0] - airStrings.learn.start")
    app.keyboard.press("Escape")  # stops the lesson
    app.evaluate("airStrings.latency.setMeasuredDelay(0.18)")
    app.evaluate("airStrings.startLearn('twinkle', 'timed')")
    d1 = app.evaluate("airStrings.learn.due[0] - airStrings.learn.start")
    assert abs((d1 - d0) - 0.18) < 1e-6
    app.keyboard.press("Escape"); app.evaluate("airStrings.latency.setMeasuredDelay(null)")

def test_the_browser_delay_is_used_until_you_measure(app):
    reported = app.evaluate("airStrings.latency.heardDelay()")
    assert 0 <= reported < 0.5
    app.click("#backBtn")
    assert "reported by your browser" in app.evaluate("document.getElementById('delayInfo').textContent")

def test_tapping_along_measures_the_delay(app):
    app.click("#backBtn")
    # Tap 150 ms after each click from the fifth (clicks start 400 ms after pressing, every 600 ms)
    app.evaluate("""(() => { document.getElementById('delayMeasure').click();
      for (let k = 4; k < 12; k++) setTimeout(() => dispatchEvent(new KeyboardEvent('keydown', { key: ' ' })), 400 + k * 600 + 150); })()""")
    app.wait_for_timeout(8500)
    got = app.evaluate("airStrings.latency.heardDelay()")
    assert abs(got - 0.15) < 0.04
    assert "measured" in app.evaluate("document.getElementById('delayInfo').textContent")
    app.reload(); app.click("#mouseOnly"); app.wait_for_timeout(300)
    assert abs(app.evaluate("airStrings.latency.heardDelay()") - got) < 1e-6  # kept on this device
    app.click("#backBtn"); app.click("#delayReset")
    assert "reported by your browser" in app.evaluate("document.getElementById('delayInfo').textContent")

# ---------- loops keep time with a groove ----------

def test_a_loop_starts_on_the_beat_of_a_groove(app):
    app.evaluate("airStrings.grooves.startGroove('four')")
    app.wait_for_timeout(700)
    app.keyboard.press("l")
    r = app.evaluate("(() => { const b = 60 / airStrings.tempo.bpm, k = (airStrings.looper.start - airStrings.tempo.anchor) / b; return Math.abs(k - Math.round(k)) * b; })()")
    assert r < 0.002  # it used to start wherever you pressed, unless the metronome was on

# ---------- songs whose tempo moves ----------

def test_a_steady_song_gets_no_warning(app, tmp_path):
    kick_song(tmp_path / "s.wav", beats(40, lambda t: 128), 40)
    info = load(app, tmp_path / "s.wav")
    assert "moves" not in info and "best guess" not in info
    assert app.evaluate("airStrings.song().a.steady")

def test_a_tempo_change_is_warned_about_and_followed(app, tmp_path):
    kick_song(tmp_path / "s.wav", beats(60, lambda t: 120 if t < 30 else 132), 60)
    info = load(app, tmp_path / "s.wav")
    assert "tempo moves" in info
    # Jump to 45 s and play: the beat clock follows the faster second half
    app.evaluate("const e = document.getElementById('songPos'); e.value = '750'; e.dispatchEvent(new Event('input'))")
    app.click("#songPlay"); app.wait_for_timeout(400)
    assert abs(app.evaluate("airStrings.tempo.bpm") - 132) < 1.5
    # and its beats sit on the kicks there
    off = app.evaluate("""(() => { const s = airStrings.song(), t = s.position, b = 60 / airStrings.tempo.bpm;
      const beatNow = performance.now() / 1000 - airStrings.tempo.anchor; const k = s.a.kicks.find(x => x > t);
      const d = ((k - t) - (b - ((beatNow % b) + b) % b)); return Math.abs(((d % b) + b * 1.5) % b - b / 2); })()""")
    assert off < 0.04

def test_a_drifting_drummer_is_warned_about(app, tmp_path):
    rng = np.random.default_rng(7); w = [0.0]
    def wander(t):
        w[0] = float(np.clip(w[0] + rng.uniform(-0.01, 0.01), -0.03, 0.03)); return 124 * (1 + w[0])
    kick_song(tmp_path / "s.wav", beats(60, wander), 60)
    assert "tempo moves" in load(app, tmp_path / "s.wav")

def test_a_song_without_a_kick_says_the_beat_is_a_guess(app, tmp_path):
    kick_song(tmp_path / "s.wav", [], 30)
    assert "best guess" in load(app, tmp_path / "s.wav")
