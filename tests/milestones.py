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
    page.add_init_script("localStorage.setItem('tsunawataru.v1.bestCm','200001')")
    page.add_init_script("window.open = url => { window.lastShare = url; return null; }")

    def result_share_text():
        page.evaluate("window.lastShare = null")
        page.locator("#result-share").tap()
        return parse_qs(urlparse(page.evaluate("window.lastShare")).query)["text"][0]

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
    for lang in page.locator("#lang option").evaluate_all("options => options.map(o => o.value)"):
        page.locator("#back").tap()
        page.locator("#lang").select_option(lang)
        expected = page.evaluate("""lang => new Intl.NumberFormat(lang, {
            minimumFractionDigits: 2, maximumFractionDigits: 2
        }).format(2000.01)""", lang)
        page.evaluate("window.testScore = 200001")
        page.locator("#start").tap()
        expect(page.locator("#result")).to_be_visible()
        expect(page.locator("#total")).to_have_text(expected)
        expect(page.locator(".best")).to_have_text(expected + " m")
        assert page.locator("#meters").text_content() == expected
        assert expected in result_share_text().splitlines()[1]
        total, best = page.locator("#total, #best-distance").evaluate_all("""nodes => nodes.map(node => {
            const style = getComputedStyle(node);
            return [style.fontSize, style.fontFamily, style.fontWeight, style.fontVariantNumeric];
        })""")
        assert total == best and "tabular-nums" in total[3] and "lining-nums" in total[3], (lang, total, best)
    print("HUD, result, saved best and share agree in every supported language")
    browser.close()
