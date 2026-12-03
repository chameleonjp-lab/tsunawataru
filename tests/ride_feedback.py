"""Exercise the real HUD, camera, audio and input with a controlled ride distance."""
import argparse
from lesson import returning_player
from playwright.sync_api import expect, sync_playwright
from settings_checks import check_settings, check_meter_drag
from wind_checks import check_wind

args = argparse.ArgumentParser()
args.add_argument("--url", required=True)
args.add_argument("--executable")
args.add_argument("--browser", choices=["chromium", "webkit"], default="chromium")
options = args.parse_args()

def hold_distance(route):
    response = route.fetch()
    source = response.text()
    start = "export function step(s, taps = []) {"
    assert start in source
    source = source.replace(start, start + """
      if (window.heldCm !== undefined) {
        window.inputs.push(...taps);
        const previousCm = s.scoreCm;
        s.scoreCm = window.heldCm;
        advanceHazards(s, previousCm);
        s.distance = s.scoreCm / 100;
        return;
      }""", 1)
    route.fulfill(response=response, body=source)

def exercise(browser, width, height, touch, timing=False):
    with browser.new_context(viewport={"width": width, "height": height},
                             is_mobile=touch, has_touch=touch, locale="ja-JP") as ctx:
        ctx.route("**/src/physics.ts*", hold_distance)
        page = ctx.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        returning_player(page)
        page.add_init_script("""window.tones = []; window.inputs = []; window.heldCm = 0;
          const tonesByParam = new WeakMap();
          const create = AudioContext.prototype.createOscillator;
          AudioContext.prototype.createOscillator = function(...args) {
            const oscillator = create.apply(this, args);
            const sweep = [];
            tonesByParam.set(oscillator.frequency, sweep);
            window.tones.push(sweep);
            return oscillator;
          };
          for (const method of ["setValueAtTime", "exponentialRampToValueAtTime"]) {
            const schedule = AudioParam.prototype[method];
            AudioParam.prototype[method] = function(value, time) {
              tonesByParam.get(this)?.push(value);
              return schedule.call(this, value, time);
            };
          }""")
        page.goto(options.url, wait_until="networkidle")
        help_text = page.locator(".homecopy p")
        assert ("タップ。" if touch else "左クリック。") in help_text.text_content()
        assert help_text.evaluate("""e => {
          const bounds = node => {
            const range = new Range();
            range.selectNodeContents(node);
            return range.getBoundingClientRect();
          };
          return e.querySelector('br') && bounds(e.lastChild).top >= bounds(e.firstChild).bottom - 1;
        }""")
        assert "POPOPO" not in page.locator("#home").inner_text().upper()
        for selector in ["#settings-open", "#start", "#home-share", "#ranking"]:
            box = page.locator(selector)
            expect(box).to_be_in_viewport(ratio=1)
            assert box.evaluate("""e => { const r = e.getBoundingClientRect();
              return e.contains(document.elementFromPoint(r.x + r.width/2, r.y + r.height/2));
            }"""), (width, height, selector)

        page.locator("#settings-open").click()
        page.get_by_label("真上", exact=True).check()
        page.locator("#settings form button").click()
        page.reload(wait_until="networkidle")
        page.locator("#settings-open").click()
        expect(page.get_by_label("真上", exact=True)).to_be_checked()
        page.locator("#settings form button").click()
        page.evaluate("""async () => {
          window.checks = await import('./tests/ride-checks.js');
          checks.observeRide();
        }""")
        page.locator("#start").click()
        expect(page.locator("#game")).to_be_visible()
        assert page.evaluate("checks.overheadAxes()")
        assert page.evaluate("checks.handsInFrame()"), (width, height)
        middle = page.locator(".middle").bounding_box()
        assert abs(middle["x"] + middle["width"]/2 - width/2) < 1
        assert abs(middle["y"] + middle["height"]/2 - height/2) < 1

        page.evaluate("window.tones = []")
        press = page.touchscreen.tap if touch else page.mouse.click
        for x, y in [(0.75, 0.25), (0.75, 0.75), (0.25, 0.75), (0.25, 0.25), (0.5, 0.5)]:
            press(width*x, height*y)
        if not touch:
            page.mouse.click(width/4, height/4, button="right")
            page.mouse.move(width/4, height/4)
        page.evaluate("ticks(15)")
        tones = page.evaluate("tones")
        assert tones == [[880, 1320], [440, 330], [294, 196], [587, 880], [740, 470]], tones
        signs = page.evaluate("inputs.map(t => [Math.sign(t.x),Math.sign(t.forward)])")
        assert signs == [[1, 1], [1, -1], [-1, -1], [-1, 1]], signs

        if timing:
            ring = page.locator("#gauge .ring")
            gauge = page.locator("#gauge")
            for cm, count in [(49999, 12), (50000, 6), (99999, 6), (100000, 0)]:
                page.evaluate("cm => window.heldCm=cm", cm)
                page.evaluate("ticks(1)")
                actual = ring.evaluate("""e => {
                  if (e.parentElement.classList.contains('no-ring') && getComputedStyle(e).visibility === 'hidden') return 0;
                  const c = e.querySelector('circle'), pattern = getComputedStyle(c).strokeDasharray;
                  return c.pathLength.baseVal / pattern.split(',').reduce((n,v) => n + parseFloat(v), 0);
                }""")
                assert actual == count, (cm, actual)
            rim_hidden = lambda: gauge.evaluate(
                "e => getComputedStyle(e).borderTopColor === 'rgba(0, 0, 0, 0)' && getComputedStyle(e).boxShadow === 'none'")
            for cm in (149999, 150000):
                page.evaluate("cm => window.heldCm=cm", cm)
                page.evaluate("ticks(1)")
                assert not rim_hidden()
            page.evaluate("ticks(59)")
            assert not rim_hidden()
            page.evaluate("ticks(1)")
            assert rim_hidden()
            page.locator("#pause").click()
            page.wait_for_timeout(1100)
            assert rim_hidden()
            page.locator("#resume").click()
            page.evaluate("ticks(59)")
            assert rim_hidden()
            page.evaluate("ticks(1)")
            assert not rim_hidden()
            hidden = lambda: page.locator("#dot").evaluate("e => e.hidden")
            page.evaluate("heldCm = 99999")
            page.evaluate("ticks(35)")
            assert not hidden()
            for cm, period in [(100000, 12), (150000, 18), (200000, 24)]:
                page.evaluate("cm => window.heldCm = cm", cm)
                page.evaluate("ticks(1)")
                assert not hidden()
                page.evaluate("ticks", period - 1)
                assert not hidden()
                page.evaluate("ticks(1)")
                assert hidden()
                page.locator("#pause").click()
                page.wait_for_timeout(450)
                assert hidden()
                page.locator("#resume").click()
                page.evaluate("ticks", period)
                assert not hidden()
                # The same cadence still applies one centimetre before the next threshold.
                page.evaluate("cm => window.heldCm = cm", cm + 49999)
                page.evaluate("ticks", period)
                assert hidden()
            page.evaluate("delete window.heldCm")
            page.evaluate("""async () => {
              for (let i = 0; i < 120 && document.querySelector('#result').hidden; i++) await ticks(15);
            }""")
            expect(page.locator("#result")).to_be_visible()
            page.locator("#again").click()
            assert not hidden() and not rim_hidden()
            assert not gauge.evaluate("e => e.matches('.no-ring, .half-ring, .wind-active')")
            page.evaluate("checks.checkFlail()")
        assert not errors, errors

with sync_playwright() as p:
    flags = ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] if options.browser == "chromium" else []
    browser = getattr(p, options.browser).launch(executable_path=options.executable, args=flags)
    for w, h, touch in [(402, 700, True), (700, 402, True), (402, 874, True), (820, 1180, True),
                        (1180, 820, True), (1440, 900, False)]:
        exercise(browser, w, h, touch, timing=(h == 700))
        print(f"{w}x{h} {'touch' if touch else 'mouse'} passed", flush=True)
    check_settings(browser, options.url, hold_distance)
    check_meter_drag(browser, options.url)
    check_wind(browser, options.url)
    browser.close()
