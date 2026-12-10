# Camera tracking runs in a worker from the local copies, and the app works offline.
# Needs the hand model in dist/models/ (the build downloads it).
import pathlib, pytest
ROOT = pathlib.Path(__file__).resolve().parent.parent / "dist"
needs_assets = pytest.mark.skipif(not (ROOT.parent / "public" / "models" / "hand_landmarker.task").exists(), reason="the build couldn't download the hand model")

@needs_assets
def test_tracking_worker_and_offline(browser, base_url):
    ctx = browser.new_context(permissions=["camera"])
    ctx.route("**/fonts.googleapis.com/**", lambda r: r.fulfill(body="", content_type="text/css"))
    p = ctx.new_page(); p.goto(base_url); p.wait_for_timeout(1500)
    p.click("#go"); p.wait_for_function("airStrings.tracker()", timeout=60000)
    assert p.evaluate("airStrings.tracker().mode") == "worker"
    ctx.set_offline(True)
    p.reload(); p.wait_for_timeout(1000)
    p.click("#go"); p.wait_for_function("airStrings.tracker()", timeout=60000)
    assert p.evaluate("airStrings.tracker().mode") == "worker"
    ctx.close()
