# Song library, Listen mode, tanpura drone, instrument picker and the sand background.

def test_every_song_is_strung_and_playable(app):
    for key in app.evaluate("Object.keys(airStrings.SONGS)"):
        r = app.evaluate("""(k) => { airStrings.startLearn(k, 'follow'); const L = airStrings.learn, A = airStrings;
            const inst = A.SONGS[k].inst, inside = (p) => p.x > 0 && p.x < innerWidth && p.y > 40 && p.y < innerHeight - 60;
            const onScreen = A.strings.every(s => inside(s.a) && inside(s.b)); let n = 0;
            while (L.active && n < 400) { const s = L.byNote[L.notes[L.idx].note]; s.last = {}; A.debug.pluckAt(s); n++; }
            return [A.strings.every(s => s.inst === inst), L.hits === L.notes.length, onScreen]; }""", key)
        assert r == [True, True, True], key
        app.keyboard.press("z")

def test_songs_sound_the_written_notes(app):
    # Each string plays its written note in the written octave. The music box can't go below
    # about C5, so its songs may move up one octave, and nothing else may move at all.
    for key in app.evaluate("Object.keys(airStrings.SONGS)"):
        cents = app.evaluate("""(k) => { const A = airStrings; A.startLearn(k, 'follow'); const L = A.learn;
            const names = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
            const midi = (n) => names.indexOf(n.slice(0, -1)) + (+n.slice(-1) + 1) * 12;
            const written = A.SONGS[k].notes.split(' ').map(t => t.split(':')[0]);
            return L.notes.map((n, i) => 1200 * Math.log2(A.debug.soundFreq(L.byNote[n.note]) / (440 * 2 ** ((midi(written[i]) - 69) / 12)))); }""", key)
        allowed = {0, 1200} if app.evaluate(f"airStrings.SONGS.{key}.inst") == "musicbox" else {0}
        shift = round(cents[0] / 1200) * 1200
        assert shift in allowed, key
        assert max(abs(c - shift) for c in cents) < 3, key
        app.keyboard.press("z")

def test_song_rhythms_fill_whole_bars(app):
    # Rhythm typos show up as bars that don't add up. Pickup and final note are left out.
    bars = {"twinkle": 4, "ode": 4, "frere": 4, "grace": 3, "greensleeves": 6}
    for key, bar in bars.items():
        beats = app.evaluate(f"airStrings.SONGS.{key}.notes.split(' ').map(t => +(t.split(':')[1] || 1))")
        pickup = {"grace": 1, "greensleeves": 1}.get(key, 0)
        start = sum(beats[:-1]) - pickup  # where the last note begins
        assert start % bar == 0 or (start + beats[-1]) % bar == 0, key  # on a downbeat, or it ends the bar

def test_listen_plays_then_hands_over(app):
    app.evaluate("airStrings.SONGS.sargam.bpm = 400")
    app.evaluate("airStrings.startLearn('sargam', 'listen')")
    c0 = app.evaluate("airStrings.stats().plucks")
    app.wait_for_function("airStrings.learn.mode === 'follow'", timeout=12000)
    assert app.evaluate("airStrings.stats().plucks") - c0 >= 15
    assert app.evaluate("airStrings.drone.on")  # raga songs bring the drone

def test_drone_follows_the_raga(app):
    app.evaluate("airStrings.setKey(2, 'malkauns')")  # no Pa in Malkauns, so the first string is Ma
    app.keyboard.press("d")
    assert "Ma, Sa, Sa, low Sa, in D" in app.evaluate("document.getElementById('toast').textContent")

def test_instrument_picker_and_keys(app):
    app.keyboard.press("0"); assert app.evaluate("document.getElementById('instName').textContent") == "Tanpura"
    app.keyboard.press("]"); assert app.evaluate("document.getElementById('instName').textContent") == "Music box"
    app.keyboard.press("i"); assert not app.evaluate("document.getElementById('instCard').hidden")
    app.click("#instRow .inst:nth-child(7)")
    assert app.evaluate("document.getElementById('instName').textContent") == "Koto"

def test_sand_settles_on_the_nodal_lines(app):
    start = app.evaluate("airStrings.sandOrder()")
    app.wait_for_timeout(6000)
    assert app.evaluate("airStrings.sandOrder()") < start * 0.4
