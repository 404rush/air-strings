# ﹏𓊝﹏ Second bug hunt: pulling strings sideways, the chord hand side, the camera and
# tracker staying healthy, the 404 page, and a few things that aren't in the help.
import pathlib
FAKE_HANDS = (pathlib.Path(__file__).resolve().parent / "fakehands.js").read_text()
TOAST = "document.getElementById('toast').textContent"

def one_string(app):
    app.keyboard.press("c")
    return app.evaluate("(() => { const s = airStrings.debug.add({ x: 340, y: 400 }, { x: 940, y: 400 }); return airStrings.debug.soundFreq(s); })()")

def test_pulling_a_string_sideways_bends_it_and_lets_go_with_a_pluck(app):
    f0 = one_string(app)
    plucks = app.evaluate("airStrings.stats().plucks")
    app.mouse.move(640, 401); app.mouse.down()
    app.mouse.move(640, 430, steps=4)
    small = app.evaluate("airStrings.debug.soundFreq(airStrings.strings[0])")
    app.mouse.move(640, 520, steps=6)
    full = app.evaluate("airStrings.debug.soundFreq(airStrings.strings[0])")
    assert f0 < small < full
    assert abs(1200 * __import__("math").log2(full / f0) - 200) < 3  # pulled all the way: one tone
    assert app.evaluate("airStrings.strings.length") == 1  # pulling never makes a new string
    app.mouse.up()
    assert app.evaluate("airStrings.stats().plucks") == plucks + 1
    assert app.evaluate("airStrings.debug.soundFreq(airStrings.strings[0])") == f0
    assert app.evaluate("airStrings.strings[0].pull") is None

def test_a_pull_can_be_dropped_without_playing(app):
    f0 = one_string(app)
    plucks = app.evaluate("airStrings.stats().plucks")
    app.mouse.move(640, 399); app.mouse.down(); app.mouse.move(640, 470, steps=5)
    app.keyboard.press("Escape")
    app.mouse.up()
    assert app.evaluate("[airStrings.stats().plucks, airStrings.debug.soundFreq(airStrings.strings[0]), airStrings.strings[0].pull]") == [plucks, f0, None]
    # the string being pulled disappears (clear all): nothing gets stuck
    app.mouse.move(640, 399); app.mouse.down(); app.mouse.move(640, 450, steps=3)
    app.keyboard.press("c"); app.mouse.move(640, 480, steps=3); app.mouse.up()
    app.mouse.move(300, 200); app.mouse.down(); app.mouse.move(700, 220, steps=5); app.mouse.up()
    assert app.evaluate("airStrings.strings.length") == 1  # dragging makes strings again

def test_pressing_a_peg_still_moves_it(app):
    one_string(app)
    app.mouse.move(940, 400); app.mouse.down(); app.mouse.move(1000, 300, steps=4); app.mouse.up()
    b = app.evaluate("airStrings.strings[0].b")
    assert abs(b["x"] - 1000) < 20 and abs(b["y"] - 300) < 20

def test_chord_hand_can_be_the_right_one(app):
    app.keyboard.press("p"); app.select_option("#chordSideSel", "right"); app.keyboard.press("Escape")
    assert app.evaluate("airStrings.chord.side") == "right"
    assert '"chordSide":"right"' in app.evaluate("localStorage.getItem('airStrings.settings.v1')")
    r = app.evaluate("""(() => { const A = airStrings; A.setChordMode(true, false); let T = 5000;
      const show = (x, n) => { const h = fakeHand(x, 0.5), w = h[0]; [8, 12, 16, 20].slice(n).forEach(j => { h[j] = { x: w.x + (h[j].x - w.x) * 0.2, y: w.y - 0.04 }; });
        if (n < 5) h[4] = { x: h[5].x + 0.005, y: h[5].y + 0.01 }; return h; };
      // mirrored camera: x 0.2 is on the right of the screen
      for (let i = 0; i < 10; i++) A.processHands(fakeRes([[fakeHand(0.8, 0.5), 'Left'], [show(0.2, 3), 'Right']]), T += 33);
      return A.chord.idx; })()""")
    assert r == 2
    app.reload(); app.add_script_tag(content=FAKE_HANDS); app.click("#mouseOnly")
    assert app.evaluate("[airStrings.chord.side, document.getElementById('chordSideSel').value]") == ["right", "right"]

def play(app, midis):
    app.evaluate("""(ms) => { for (const m of ms) airStrings.debug.eggNote({ freq: 440 * 2 ** ((m - 69) / 12), a: { x: 100, y: 100 }, b: { x: 300, y: 100 }, last: {} }, 'mouse'); }""", midis)

def test_sargam_going_up(app):
    play(app, [62, 64, 66, 67, 69, 71, 73, 74])  # D major, Sa to Sa
    assert "शाबाश" in app.evaluate(TOAST)

def test_sargam_needs_the_right_steps(app):
    play(app, [60, 62, 63, 65, 67, 68, 70, 72])  # natural minor is not Bilawal
    assert not app.evaluate("airStrings.debug.egg.sargam")

def test_twelve_tone_row(app):
    play(app, [64, 63, 67, 61, 66, 70, 62, 69, 60, 68, 65, 71])
    assert "Schoenberg" in app.evaluate(TOAST)

def test_test_plucks_and_lessons_dont_count(app):
    app.evaluate("airStrings.debug.eggNote({ freq: 440, a: { x: 0, y: 0 }, b: { x: 1, y: 1 }, last: {} }, 'loop')")
    assert app.evaluate("airStrings.debug.egg.notes.length") == 0

def test_crab_scuttles_and_comes_back(browser, base_url):
    ctx = browser.new_context(viewport={"width": 1280, "height": 720})
    ctx.route("**/fonts.googleapis.com/**", lambda r: r.fulfill(body="", content_type="text/css"))
    page = ctx.new_page(); errors = []; page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(base_url); page.wait_for_timeout(300)
    where = "airStrings.strings.filter(s => s.seed).map(s => [Math.round(s.a.x), Math.round(s.a.y)])"
    before = page.evaluate(where)
    page.keyboard.type("crab")
    assert "Crab Labs" in page.evaluate(TOAST)
    page.wait_for_timeout(900)
    assert page.evaluate(where) != before
    page.wait_for_timeout(2200)
    assert page.evaluate(where) == before
    # starting mid-scuttle puts the harp back where it was
    page.keyboard.type("crab"); page.wait_for_timeout(600)
    page.click("#mouseOnly"); page.wait_for_timeout(200)
    assert [[round(x), round(y)] for x, y in page.evaluate(where.replace("filter(s => s.seed)", "filter(s => !s.intro)"))] == before
    assert errors == []
    ctx.close()

def test_late_night_word(app):
    app.evaluate("(() => { const D = Date; window.Date = class extends D { getHours() { return 2; } }; airStrings.debug.egg.late = false; airStrings.debug.noticeLateNight(); window.Date = D; })()")
    app.wait_for_timeout(9300)
    assert "M mutes" in app.evaluate(TOAST)

def test_console_credits(app):
    assert "Arush Giri" in app.evaluate("airStrings.credits()")

def test_404_page(browser, base_url):
    ctx = browser.new_context(); page = ctx.new_page(); errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(base_url.replace("index.html", "404.html"))
    assert "404" in page.title() and "﹏𓊝﹏" in page.content()
    assert page.get_attribute("a[href='/']", "href") == "/"
    page.mouse.move(100, 300); page.mouse.move(1000, 300, steps=10); page.keyboard.press("Space")
    assert errors == []
    ctx.close()

CAM_READY = "!document.getElementById('camPill').hidden && airStrings.debug.camOn() && document.getElementById('camToggle').textContent === 'Turn off'"

def camera_page(browser, base_url, init="", main_thread=False):
    ctx = browser.new_context(viewport={"width": 1280, "height": 720}, permissions=["camera"])
    ctx.route("**/fonts.googleapis.com/**", lambda r: r.fulfill(body="", content_type="text/css"))
    if init: ctx.add_init_script(init)
    page = ctx.new_page(); page.goto(base_url)
    page.evaluate("localStorage.setItem('airStrings.pinch.v1', JSON.stringify({ skipped: true }))")
    if main_thread: page.evaluate("localStorage.setItem('airStrings.trackMain', '1')"); page.reload()
    page.click("#go")
    page.wait_for_function(CAM_READY, timeout=20000)
    return ctx, page

# Counts how many frame-loop callbacks run for each camera frame. The browser numbers every
# frame it shows (presentedFrames). One loop means one callback per frame; a loop left
# running from an earlier camera session would add a second callback for the same frame.
COUNT_FRAMES = """window.__perFrame = new Map();
  const r = HTMLVideoElement.prototype.requestVideoFrameCallback;
  if (r) HTMLVideoElement.prototype.requestVideoFrameCallback = function (cb) {
    return r.call(this, (now, meta) => { __perFrame.set(meta.presentedFrames, (__perFrame.get(meta.presentedFrames) || 0) + 1); return cb(now, meta); });
  };"""

def test_turning_the_camera_off_and_on_keeps_one_frame_loop(browser, base_url):
    ctx, page = camera_page(browser, base_url, COUNT_FRAMES)
    for _ in range(3):
        page.click("#camToggle"); page.click("#camToggle")
        page.wait_for_function(CAM_READY, timeout=20000)
    page.wait_for_function("airStrings.tracker() && airStrings.tracker().mode", timeout=30000)
    # Let the last callback of each old session run out, then watch the frames for 2 s.
    # Counting callbacks per frame doesn't depend on how fast the machine is: comparing frame
    # rates did, and failed on slow CI runners while the tracker was still warming up.
    page.wait_for_timeout(500)
    page.evaluate("__perFrame.clear()")
    page.wait_for_timeout(2000)
    frames, most = page.evaluate("[__perFrame.size, Math.max(0, ...__perFrame.values())]")
    assert frames >= 3, "the camera should have shown a few frames"
    assert most == 1, f"{most} frame loops are running (one per camera session that wasn't stopped)"
    ctx.close()

import pytest
@pytest.mark.parametrize("main_thread", [False, True])
def test_a_stuck_tracker_is_restarted(browser, base_url, main_thread):
    ctx, page = camera_page(browser, base_url, main_thread=main_thread)
    page.wait_for_function("airStrings.tracker() && airStrings.tracker().mode", timeout=30000)
    print("tracker mode:", page.evaluate("airStrings.tracker().mode"))
    page.wait_for_timeout(500)
    old = page.evaluate("(() => { const t = airStrings.tracker(); window.__old = t; if (t.mode === 'worker') t.worker.postMessage = () => {}; else t.landmarker.detectForVideo = () => { throw new Error('stuck'); }; return t.mode; })()")
    page.wait_for_function("airStrings.tracker() !== window.__old", timeout=30000)
    page.wait_for_function("document.getElementById('toast').textContent.includes('back')", timeout=30000)
    assert page.evaluate("airStrings.tracker().mode") in ("worker", "main")
    ctx.close()

def test_camera_that_stops_says_so(browser, base_url):
    ctx, page = camera_page(browser, base_url)
    page.evaluate("document.getElementById('v').srcObject.getVideoTracks()[0].dispatchEvent(new Event('ended'))")
    page.wait_for_function("document.getElementById('toast').textContent.includes('camera stopped')", timeout=5000)
    assert page.evaluate("document.getElementById('camToggle').textContent") == "Turn on"
    page.click("#camToggle")
    page.wait_for_function(CAM_READY, timeout=20000)
    ctx.close()

def test_sand_toggles_from_the_dock_and_the_stage_is_flat(app):
    app.keyboard.press("c")  # an empty stage, so only the background shows
    assert app.evaluate("document.getElementById('sandBtn').getAttribute('aria-pressed')") == "true"
    app.click("#sandBtn")
    assert app.evaluate("[document.getElementById('sandBtn').getAttribute('aria-pressed'), document.getElementById('backSel').value]") == ["false", "plain"]
    app.wait_for_timeout(200)
    # no gradients: with the sand off, every pixel of the empty stage is the same colour
    colours = app.evaluate("""(() => { const c = document.getElementById('c'), g = c.getContext('2d'), out = new Set();
      for (const [fx, fy] of [[0.02, 0.02], [0.5, 0.3], [0.98, 0.5], [0.3, 0.6], [0.7, 0.75], [0.5, 0.02]]) {
        const d = g.getImageData(Math.floor(c.width * fx), Math.floor(c.height * fy), 1, 1).data; out.add(d.slice(0, 3).join()); }
      return [...out]; })()""")
    assert len(colours) == 1
    app.reload(); app.click("#mouseOnly")
    assert app.evaluate("document.getElementById('sandBtn').getAttribute('aria-pressed')") == "false"  # remembered
    app.keyboard.press("b")
    assert app.evaluate("document.getElementById('backSel').value") == "sand"
    assert "Sand on" in app.evaluate("document.getElementById('toast').textContent")

def test_sand_switch_on_the_welcome_screen(browser, base_url):
    ctx = browser.new_context(viewport={"width": 1280, "height": 720})
    ctx.route("**/fonts.googleapis.com/**", lambda r: r.fulfill(body="", content_type="text/css"))
    page = ctx.new_page(); errors = []; page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(base_url); page.wait_for_timeout(200)
    state = "[document.getElementById('sandIntro').textContent, document.getElementById('sandIntro').getAttribute('aria-pressed'), document.getElementById('sandBtn').getAttribute('aria-pressed')]"
    assert page.evaluate(state) == ["Sand: on", "true", "true"]
    page.click("#sandIntro")
    assert page.evaluate(state) == ["Sand: off", "false", "false"]
    assert page.evaluate("document.body.classList.contains('intro')")  # still on the welcome screen
    page.click("#mouseOnly")
    assert page.evaluate("document.getElementById('backSel').value") == "plain"  # carried into the app
    page.reload(); page.wait_for_timeout(200)
    assert page.evaluate(state) == ["Sand: off", "false", "false"]  # and remembered
    assert errors == []
    ctx.close()

def test_konami_code_leaves_the_sand_alone(app):
    # B is the sand key, and the code ends in B A: typing the code must not flip the sand
    for k in ["ArrowUp", "ArrowUp", "ArrowDown", "ArrowDown", "ArrowLeft", "ArrowRight", "ArrowLeft", "ArrowRight", "b", "a"]:
        app.keyboard.press(k)
    assert "↑↑↓↓←→←→BA" in app.evaluate("document.getElementById('toast').textContent")
    assert app.evaluate("document.getElementById('backSel').value") == "sand"
    app.keyboard.press("b")  # on its own, B still works
    assert app.evaluate("document.getElementById('backSel').value") == "plain"

def test_the_served_site_never_asks_google_fonts(browser, base_url):
    # the fonts are deployed next to the page, so Google Fonts is only a fallback
    ctx = browser.new_context(); page = ctx.new_page(); asked = []
    page.on("request", lambda r: asked.append(r.url) if "fonts.g" in r.url else None)
    page.goto(base_url); page.wait_for_timeout(800)
    assert asked == []
    assert page.evaluate("document.fonts.check('16px Gloock')")
    ctx.close()
