# ﹏𓊝﹏ Checks that keep the TypeScript side honest.
import pathlib, re
REPO = pathlib.Path(__file__).resolve().parent.parent

def test_every_element_id_in_the_page_is_typed():
    # src/core/dom.ts lists every id in index.html with its element type, so $("id") is checked
    html = (REPO / "src" / "index.html").read_text()
    dom = (REPO / "src" / "core" / "dom.ts").read_text()
    ids = set(re.findall(r'\bid="([^"]+)"', html))
    typed = set(re.findall(r"^\s+'?([\w-]+)'?: HTML\w+;", dom, re.M))
    assert ids - typed == set(), "add these ids to PageElements in src/core/dom.ts"
    assert typed - ids == set(), "these ids are no longer in index.html"

def test_built_page_is_one_file():
    # the build inlines the script and styles, so index.html works on its own
    html = (REPO / "dist" / "index.html").read_text()
    assert '<script type="module">' in html and 'src="./main.ts"' not in html and 'href="./styles.css"' not in html
    assert "registerProcessor" in html and "importScripts" in html  # worklet and tracker are inside
