# ﹏𓊝﹏ Nothing gets stuck: every panel closes, every mode can be left, and modes that
# share the stage never trip over each other. Plus the things the help doesn't mention.

def visible(app, id):
    return app.evaluate(f"!document.getElementById('{id}').hidden")

def test_typing_in_a_box_is_not_a_shortcut(app):
    app.keyboard.press("p")
    n = app.evaluate("airStrings.strings.length")
    app.click("#studyPid"); app.keyboard.type("ct3")  # c = clear, t = theme, 3 = bass
    assert app.evaluate("airStrings.strings.length") == n
    assert not app.evaluate("document.body.classList.contains('workbench')")

def test_every_panel_has_a_way_out(app):
    for key, panel, close in [("p", "setupCard", "setupClose"), ("?", "helpCard", "helpClose"), ("i", "instCard", "instClose"),
                              ("`", "perf", "perfClose"), ("f", "physicsCard", "physClose")]:
        app.keyboard.press(key); assert visible(app, panel), panel
        app.click(f"#{close}"); assert not visible(app, panel), panel
        app.keyboard.press(key); app.keyboard.press("Escape"); app.keyboard.press("Escape")
        assert not visible(app, panel), panel + " with Escape"

def test_tapping_the_stage_closes_menus(app):
    app.keyboard.press("p"); app.mouse.click(200, 150)
    assert not visible(app, "setupCard")

def test_lesson_stops_when_its_strings_change(app):
    for change in ["document.getElementById('clear').click()", "airStrings.applyPreset('guitar')"]:
        app.evaluate("airStrings.startLearn('ode', 'follow')")
        app.evaluate(change); app.wait_for_timeout(100)
        assert not app.evaluate("airStrings.learn.active") and not visible(app, "learnPill"), change

def test_stopping_listen_mode_doesnt_restart_it(app):
    app.evaluate("airStrings.SONGS.sargam.bpm = 400; airStrings.startLearn('sargam', 'listen')")
    app.wait_for_function("!airStrings.learn.active", timeout=8000)  # finished listening; follow is 0.9 s away
    app.keyboard.press("z")  # the user goes back to their layout in that gap
    app.wait_for_timeout(1300)
    assert not app.evaluate("airStrings.learn.active")

def test_study_can_be_left_at_any_point(app):
    app.evaluate("document.getElementById('studyTrials').value = 4; airStrings.startStudy()")
    assert visible(app, "studyStop")  # between blocks
    app.click("#studyStop")
    assert not app.evaluate("airStrings.study.active") and not visible(app, "studyCard")
    app.evaluate("airStrings.startStudy()"); app.click("#studyNext")
    app.evaluate("document.getElementById('clear').click()"); app.wait_for_timeout(2000)  # its strings vanish mid-trial
    assert not app.evaluate("airStrings.study.active") and not visible(app, "studyPill")

def test_lesson_and_study_never_overlap(app):
    app.evaluate("airStrings.startStudy()")
    app.evaluate("airStrings.startLearn('twinkle', 'follow')")
    assert not app.evaluate("airStrings.study.active") and app.evaluate("airStrings.learn.active")
    app.evaluate("airStrings.startStudy()")
    assert app.evaluate("airStrings.study.active") and not app.evaluate("airStrings.learn.active")
    app.click("#studyStop")

def test_long_jam_doesnt_grow_the_loop_forever(app):
    app.evaluate("const A = airStrings; A.toggleLoop(); A.debug.pluck(A.strings[0]); A.looper.start -= 2; A.toggleLoop()")
    for _ in range(30):  # 30 trips round the loop, 40 new notes on each
        app.evaluate("""(() => { const A = airStrings, L = A.looper;
          for (let i = 0; i < 40; i++) L.events.push({ t: Math.random() * L.length, s: A.strings[i % 7], pos: 0.5, vel: 0.5, layer: L.layer });
          L.phase = L.length; L.start = performance.now() / 1000; })()""")  # the next frame wraps round
        app.wait_for_timeout(50)
    assert app.evaluate("airStrings.looper.events.length") <= 640
    assert app.evaluate("new Set(airStrings.looper.events.map(e => e.layer)).size") <= 13
    assert app.evaluate("document.querySelectorAll('#loop .ticks line').length") <= 90

def test_phone_harp_pegs_clear_the_dock(browser, base_url):
    ctx = browser.new_context(viewport={"width": 390, "height": 844})
    page = ctx.new_page(); page.goto(base_url); page.evaluate("localStorage.clear()"); page.reload()
    page.click("#mouseOnly"); page.wait_for_timeout(300)
    covered = page.evaluate("""airStrings.strings.flatMap(s => [s.a, s.b]).filter(p => document.elementFromPoint(p.x, p.y)?.id !== 'c').length""")
    ctx.close()
    assert covered == 0

def test_cheat_code_plays_and_skips_apply_to_all(app):
    app.keyboard.press("2")  # guitar for new strings; the final A must not switch the harp
    p0 = app.evaluate("airStrings.stats().plucks")
    for k in ["ArrowUp", "ArrowUp", "ArrowDown", "ArrowDown", "ArrowLeft", "ArrowRight", "ArrowLeft", "ArrowRight", "b", "a"]:
        app.keyboard.press(k)
    app.wait_for_timeout(1400)
    assert app.evaluate("airStrings.stats().plucks") - p0 >= 13
    assert app.evaluate("airStrings.strings.every(s => s.inst === 'harp')")

def test_signature_writes_in_the_sand(app):
    app.click("#mark .sig")
    assert app.evaluate("airStrings.cym.writeUntil > performance.now()")
    assert "Arush Giri" in app.evaluate("document.getElementById('toast').textContent")

def test_binning_the_last_string_is_a_404(app):
    for _ in range(10):
        end = app.evaluate("(() => { const s = airStrings.strings[0]; return s ? [s.a.x, s.a.y] : null; })()")
        if not end: break
        app.mouse.move(*end); app.mouse.down(); app.mouse.move(1280 - 74, 78, steps=4); app.mouse.up()
    assert app.evaluate("document.getElementById('toast').textContent").startswith("404")

def test_a440_by_hand(app):
    app.keyboard.press("c"); app.keyboard.press("s")  # snapping off
    L = app.evaluate("142560 / 440 * Math.min(innerWidth / 1440, innerHeight / 900)")
    app.mouse.move(100, 360); app.mouse.down(); app.mouse.move(100 + L, 360, steps=5); app.mouse.up()
    assert "A440" in app.evaluate("document.getElementById('toast').textContent")

def test_sand_never_piles_up_on_the_diagonal(app):
    # The diagonal used to be still for every note, so sand that reached it stayed for good
    app.wait_for_timeout(1000)  # let the opening strum finish, or its notes pick the figure
    app.evaluate("""(() => { const C = airStrings.cym; for (let i = 0; i < C.grains.length; i += 2) { const u = Math.random(); C.grains[i] = u; C.grains[i + 1] = u; }
      C.n = 3; C.m = 8; C.sgn = 1; C.shakeUntil = performance.now() + 4000; })()""")  # a figure with no diagonal line, played for 4 s
    app.wait_for_timeout(4500)
    share = app.evaluate("""(() => { const G = airStrings.cym.grains; let d = 0; for (let i = 0; i < G.length; i += 2) if (Math.abs(G[i] - G[i + 1]) < 0.01) d++; return d / (G.length / 2); })()""")
    assert share < 0.12  # it was 1.0; what's left sits where the figure's own lines cross the diagonal

def test_signature_sand_breaks_up_afterwards(app):
    app.click("#mark .sig")
    app.wait_for_function("airStrings.cym.writeUntil > performance.now()")
    app.wait_for_timeout(1500)
    app.evaluate("const C = airStrings.cym; C.writeUntil = performance.now(); C.shakeUntil = performance.now() + 3500")  # skip to the end
    app.wait_for_timeout(4000)
    moved = app.evaluate("""(() => { const G = airStrings.cym.grains, T = airStrings.cym.writeTo; let d = 0;
      for (let i = 0; i < G.length; i += 2) d += Math.hypot(G[i] - T[i], G[i + 1] - T[i + 1]); return d / (G.length / 2); })()""")
    assert moved > 0.06  # the picture has broken up...
    assert app.evaluate("airStrings.sandOrder()") < 0.35  # ...into a figure on the plate's still lines
