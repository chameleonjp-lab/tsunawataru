"""Cross two real wind thresholds and observe the gauge and the rendered particles."""
from playwright.sync_api import expect


def check_wind(browser, url):
    def approach(route):
        response = route.fetch()
        source = response.text()
        step = "export function step(s, taps = []) {"
        assert step in source
        # Start a fresh, level ride just short of the mark. Both score snapshots
        # see this starting line, so the fixture cannot trigger an earlier flock.
        for field in ("origin", "distance"):
            source = source.replace(f"{field}: 0,", f"{field}: window.startAt ?? 0,", 1)
        source = source.replace("scoreCm: 0,", "scoreCm: Math.floor((window.startAt ?? 0) * 100),", 1)
        source = source.replace("speed: 0,", "speed: window.startAt ? 1.45 : 0,", 1)
        source = source.replace(step, step + "window.rideState = s;", 1)
        route.fulfill(response=response, body=source)

    with browser.new_context(viewport={"width": 402, "height": 700}, has_touch=True,
                             is_mobile=True, locale="ja") as context:
        context.route("**/src/physics.ts*", approach)
        page = context.new_page()
        arrow, gauge = page.locator("#wind-arrow"), page.locator("#gauge")
        for mark, direction in [(150, (0, 1)), (215, (1, 0))]:
            page.goto(url, wait_until="networkidle")
            page.evaluate("""async mark => {
              window.startAt = mark - 0.03;
              const checks = await import('./tests/ride-checks.js');
              checks.observeRide();
              checks.observeWind();
            }""", mark)
            page.locator("#start").tap()
            expect(page.locator("#game")).to_be_visible()
            # Steer using the normal touch surface while the real clock advances.
            def steer(count):
                page.evaluate("""async count => {
                  const surface = document.querySelector('#surface');
                  for (let i = 0; i < count; i += 6) {
                    const s = window.rideState;
                    const x = -2*s.roll - s.rollRate, y = -2*s.pitch - s.pitchRate;
                    const n = Math.hypot(x, y);
                    if (n > 0.07) {
                      surface.dispatchEvent(new PointerEvent('pointerdown', {isPrimary:true, button:0,
                        clientX:innerWidth*(0.5+0.35*x/n), clientY:innerHeight*(0.5-0.35*y/n)}));
                    }
                    await ticks(Math.min(6, count - i));
                  }
                }""", count)

            page.evaluate("ticks(1)")
            expect(arrow).to_be_hidden()
            page.evaluate("ticks(1)")
            if mark == 150:
                expect(arrow).to_be_hidden()
                steer(44)
                expect(page.locator("#speech")).to_be_hidden()
                steer(1)
                expect(page.locator("#speech-text")).to_have_text("見えない！！")
                expect(page.locator("#instrument")).to_be_hidden()
                steer(119)
                expect(arrow).to_be_hidden()
                steer(1)
                expect(page.locator("#instrument")).to_be_visible()
                expect(page.locator("#speech")).to_be_hidden()
                steer(119)
                expect(arrow).to_be_hidden()
                steer(1)
            expect(arrow).to_be_visible()
            expect(page.locator("#motion")).to_have_text("強風だ！")
            expect(page.locator("#speech-text")).to_have_text("強風が来てる！")
            assert gauge.evaluate("e => e.classList.contains('wind-lit')")
            assert page.evaluate("rideState.windTicks === 180 && gustMesh.visible")
            # Apply the rendered SVG transform to its upward-pointing tip.
            tip = arrow.evaluate("""e => {
              const m = new DOMMatrix(getComputedStyle(e).transform);
              const p = e.querySelector('path').getBBox(), r = 24;
              return [-m.c, -m.d, Math.max(...[p.x, p.x+p.width].flatMap(x =>
                [p.y, p.y+p.height].map(y => Math.hypot(x-r,y-r))))];
            }""")
            assert abs(tip[0] - direction[0]) < 0.001 and abs(tip[1] - direction[1]) < 0.001
            assert tip[2] < 24
            particles = page.evaluate("Array.from(gustMesh.instanceMatrix.array.slice(12, 15))")
            steer(24)
            assert not gauge.evaluate("e => e.classList.contains('wind-lit')")
            moved = page.evaluate("Array.from(gustMesh.instanceMatrix.array.slice(12, 15))")
            # The first streak has no wrap here. Three.js world +Z is toward the rider.
            assert abs(moved[0] - particles[0] - 1.96 * direction[0]) < 0.01
            assert abs(moved[2] - particles[2] - 1.96 * direction[1]) < 0.01
            page.locator("#pause").tap()
            page.wait_for_timeout(450)
            assert page.evaluate("rideState.windTicks === 156")
            assert not gauge.evaluate("e => e.classList.contains('wind-lit')")
            page.locator("#resume").tap()

            steer(22)
            expect(page.locator("#instrument")).to_be_visible()
            expect(arrow).to_be_visible()
            steer(133)
            expect(arrow).to_be_visible()
            assert page.evaluate("rideState.windTicks === 1")
            page.evaluate("ticks(1)")
            expect(arrow).to_be_hidden()
            assert page.evaluate("!gustMesh.visible && !document.querySelector('#gauge').classList.contains('wind-active')")
    print("150 m headwind, 215 m crosswind, gauge direction, rim, travelling particles, pause and 3 s expiry passed")
