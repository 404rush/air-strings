# Layouts keep their shape and notes on any screen, and survive reloads.
NOTES = "airStrings.strings.filter(s => !s.intro).map(s => Math.round(s.freq))"

def test_notes_survive_resize(app):
    before = app.evaluate(NOTES)
    app.set_viewport_size({"width": 900, "height": 700})
    app.wait_for_timeout(150)
    assert app.evaluate(NOTES) == before

def test_saved_layout_reloads_on_another_screen(app, browser, base_url):
    app.evaluate("airStrings.applyPreset('guitar')")
    saved = app.evaluate("localStorage.getItem('airStrings.layout.v2')")
    settings = app.evaluate("localStorage.getItem('airStrings.settings.v1')")  # the guitar preset sets E minor pentatonic
    ctx = browser.new_context(viewport={"width": 800, "height": 1000})
    p = ctx.new_page(); p.goto(base_url)
    p.evaluate(f"localStorage.setItem('airStrings.layout.v2', {saved!r}); localStorage.setItem('airStrings.settings.v1', {settings!r})")
    p.reload(); p.wait_for_timeout(300)
    assert p.evaluate(NOTES) == [165, 220, 294, 392, 494, 659]  # EADGBE
    ctx.close()

def test_old_pixel_layouts_are_converted(app):
    app.evaluate("""localStorage.clear(); localStorage.setItem('airStrings.layout.v1',
        JSON.stringify([{a:{x:100,y:100},b:{x:500,y:100},hue:40,inst:'guitar'}]))""")
    app.reload(); app.wait_for_timeout(300)
    assert app.evaluate("[!!localStorage.getItem('airStrings.layout.v2'), localStorage.getItem('airStrings.layout.v1')]") == [True, None]

def test_share_link_round_trip(app, browser, base_url):
    app.evaluate("airStrings.applyPreset('sitar')")
    code = app.evaluate("airStrings.encodeLayout()")
    ctx = browser.new_context(viewport={"width": 1000, "height": 700})
    p = ctx.new_page(); p.goto(base_url + "#l=" + code); p.wait_for_timeout(600)
    assert p.evaluate(NOTES) == [131, 196, 262, 523, 523]
    assert p.evaluate("location.hash") == ""
    ctx.close()
