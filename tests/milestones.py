"""Drive the real screens with a near-finish run in a test-only Vite response."""
import argparse
from urllib.parse import parse_qs, urlparse
from playwright.sync_api import expect, sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument("--url", required=True)
parser.add_argument("--executable")
args = parser.parse_args()

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=args.executable, args=["--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
    page = browser.new_page(viewport={"width":402,"height":700}, is_mobile=True, has_touch=True, locale="ja-JP")

    def start_at_finish(route):
        # Only the test browser receives this replacement; the published game has no score override.
        response = route.fetch()
        source = response.text()
        needle = "export function step(s, taps = []) {"
        assert needle in source
        source = source.replace(needle, needle + """
          if (window.testScore !== undefined) {
            const cm = window.testScore;
            delete window.testScore;
            Object.assign(s, {mode:'fall', fallTime:1.6, scoreCm:cm, distance:cm/100});
            return;
          }""", 1)
        route.fulfill(response=response, body=source)

    page.route("**/src/physics.ts*", start_at_finish)
    page.add_init_script("""
        localStorage.setItem('tsunawataru.v1.bestCm','200001');
        // The locale matrix exercises the text/PNG fallback, not the OS share sheet.
        Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => false });
    """)

    def result_share_text():
        # Capture the actual button action without leaving this run during the locale matrix.
        button = page.locator("#result-post")
        expect(button).to_be_enabled()
        href = button.evaluate("""button => {
            let target;
            const open = window.open;
            try {
                window.open = url => { target = url; return null; };
                button.click();
            } finally {
                window.open = open;
            }
            return target;
        }""")
        assert href, "Expected X fallback to open once the result image is ready"
        return parse_qs(urlparse(href).query)["text"][0]

    def check_score_layout():
        assert page.locator(".score").evaluate("""score => {
            const digits = score.querySelector("#total");
            const number = digits.getBoundingClientRect();
            const unit = score.querySelector("em").getBoundingClientRect();
            const photo = document.querySelector("#result-view").getBoundingClientRect();
            const comment = document.querySelector("#fall-comment");
            const reason = comment.getBoundingClientRect();
            const card = document.querySelector(".resultcard").getBoundingClientRect();
            const screen = document.querySelector("#result");
            return digits.getClientRects().length === 1 && unit.top < number.bottom && unit.left >= number.right - 1
                && (unit.right <= photo.left || number.top >= photo.bottom)
                && comment.textContent.trim() && reason.top >= score.getBoundingClientRect().bottom - 1
                && reason.bottom <= document.querySelector(".personal").getBoundingClientRect().top + 1
                && comment.scrollWidth <= comment.clientWidth
                && number.left >= card.left && unit.right <= card.right
                && card.left >= 0 && card.right <= innerWidth && screen.scrollWidth <= screen.clientWidth;
        }"""), (page.viewport_size, page.locator("#total").inner_text())

    page.goto(args.url, wait_until="networkidle")
    for cm, tier, storm in [(49999,0,False),(50000,1,False),(100000,2,False),(150000,3,False),
                            (199999,3,False),(200000,4,False),(200001,4,True),(0,0,False)]:
        page.evaluate("(score) => window.testScore = score", cm)
        page.locator("#start" if cm == 49999 else "#again").tap()
        expect(page.locator("#result")).to_have_attribute("data-tier", str(tier))
        expect(page.locator("#result")).to_be_visible()
        expect(page.locator("#total")).to_have_text(f"{cm/100:,.2f}")
        assert page.locator("#storm-sky").is_visible() == storm
        title = page.locator("#earned").inner_text()
        assert result_share_text().splitlines() == [
            title, f"{cm/100:,.2f}m進んだ！", "#ツナワタル", "https://chameleonjp-lab.github.io/tsunawataru/"]
        score, card = (page.locator(sel).bounding_box() for sel in ("#total",".resultcard"))
        assert card["x"] <= score["x"] and score["x"]+score["width"] <= card["x"]+card["width"]
    print("8 real result screens, strict storm boundary, share text and reset on retry")
    views = ("rear", "high", "top")
    languages = page.locator("#lang option").evaluate_all("options => options.map(o => o.value)")
    for i, lang in enumerate(languages):
        page.locator("#back").tap()
        page.locator("#lang").select_option(lang)
        if i < len(views):
            width, height = [(320, 568), (700, 402), (402, 700)][i]
            page.set_viewport_size({"width": width, "height": height})
            page.locator("#settings-open").tap()
            camera = page.locator(f'input[name="view"][value="{views[i]}"]')
            camera.check()
            view_label = camera.locator("..").inner_text()
            page.locator("#settings form button").tap()
        expected = page.evaluate("""lang => new Intl.NumberFormat(lang, {
            minimumFractionDigits: 2, maximumFractionDigits: 2
        }).format(2000.01)""", lang)
        page.evaluate("window.testScore = 200001")
        page.locator("#start").tap()
        expect(page.locator("#result")).to_be_visible()
        expect(page.locator("#total")).to_have_text(expected)
        image = page.locator("#result-view")
        if i < len(views):
            expect(image).to_have_attribute("alt", view_label)
            src = image.evaluate("async e => { await e.decode(); return e.currentSrc; }")
            assert f"result-{views[i]}.webp" in src, src
        check_score_layout()
        expect(page.locator(".best")).to_have_text(expected + " m")
        assert page.locator("#meters").text_content() == expected
        assert expected in result_share_text().splitlines()[1]
        total, best = page.locator("#total, #best-distance").evaluate_all("""nodes => nodes.map(node => {
            const style = getComputedStyle(node);
            return [parseFloat(style.fontSize), style.fontFamily, style.fontWeight, style.fontVariantNumeric, style.color];
        })""")
        assert total[0] > best[0] and total[4] != best[4], (lang, total, best)
        assert int(total[2]) > int(best[2]) and total[0] > 32, (lang, total, best)
        assert total[1] == best[1] and total[3] == best[3]
        assert "tabular-nums" in total[3] and "lining-nums" in total[3]
    print("HUD, result, saved best and share agree in every supported language")
    page.locator("#back").tap()
    page.locator("#lang").select_option("ja")
    for i, (width, height, cm) in enumerate([(402, 700, 734), (320, 568, 9999999), (700, 402, 100000000)]):
        page.set_viewport_size({"width": width, "height": height})
        page.evaluate("cm => window.testScore = cm", cm)
        page.locator("#again" if i else "#start").tap()
        expect(page.locator("#result")).to_be_visible()
        expect(page.locator("#total")).to_have_text(f"{cm / 100:,.2f}")
        check_score_layout()
        if cm == 734:
            assert page.locator("#total").evaluate("e => parseFloat(getComputedStyle(e).fontSize)") >= 50
    print("Short scores stay prominent and long decorated scores fit the viewport")
    browser.close()
