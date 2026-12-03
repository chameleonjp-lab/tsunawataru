"""Exercise retired wind marks, bird occlusion, blackout timing and mouth projection."""
from lesson import returning_player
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
        returning_player(page)
        arrow = page.locator("#wind-arrow")
        def check_speech(message):
            label = page.locator("#speech-text")
            expect(label).to_be_visible()
            expect(label).to_have_text(message)
            assert page.evaluate(r"""() => {
              const text = document.querySelector('#speech-text'), b = text.getBoundingClientRect();
              const meter = document.querySelector('#instrument').getBoundingClientRect();
              const area = document.querySelector('#meter-area').getBoundingClientRect();
              const mouth = rideScene.getObjectByName('SpeechOrigin');
              const tip = mouth.getWorldPosition(mouth.position.clone()).project(rideCamera);
              const tail = document.querySelector('#speech-tail').getAttribute('d');
              const [, x, y] = tail.match(/L([-\d.]+) ([-\d.]+)/);
              return Math.abs(Number(x) - (tip.x+1)*innerWidth/2) < 1 &&
                Math.abs(Number(y) - (1-tip.y)*innerHeight/2) < 1 &&
                (b.right <= meter.left || b.left >= meter.right || b.bottom <= meter.top || b.top >= meter.bottom) &&
                b.left >= area.left-1 && b.right <= area.right+1 && b.top >= area.top-1 &&
                b.bottom <= area.bottom+1 && text.scrollWidth <= text.clientWidth;
            }""")
        for mark, view, lang, width, height in [
            (150, "rear", "ja", 402, 700),
            (215, "top", "en", 320, 568),
            (280, "high", "ja", 700, 402),
            (225, "top", "en", 320, 568),
            (500, "high", "ja", 700, 402),
        ]:
            page.set_viewport_size({"width": width, "height": height})
            page.goto(url, wait_until="networkidle")
            page.select_option("#lang", lang)
            page.locator("#settings-open").tap()
            page.locator(f'input[name="view"][value="{view}"]').check()
            page.locator("#meter-x").fill("50")
            page.locator("#meter-y").fill("50")
            page.locator("#settings form button").tap()
            page.evaluate("""async mark => {
              window.startAt = mark - 0.03;
              const checks = await import('./tests/ride-checks.js');
              checks.observeRide();
              checks.observeScene();
            }""", mark)
            page.locator("#start").tap()
            expect(page.locator("#game")).to_be_visible()
            # Steer using the normal touch surface while the real clock advances.
            def steer(count):
                page.evaluate("""async count => {
                  const surface = document.querySelector('#surface');
                  let remaining = count;
                  while (remaining > 0) {
                    const s = window.rideState;
                    const untilNext = 15 - s.elapsedTicks % 15;
                    if (untilNext === 15) {
                      const x = -2*s.roll - s.rollRate, y = -2*s.pitch - s.pitchRate;
                      const n = Math.hypot(x, y);
                      if (n > 0.12) {
                        const event = new PointerEvent('pointerdown', {isPrimary:true, button:0,
                          clientX:innerWidth*(0.5+0.35*x/n), clientY:innerHeight*(0.5-0.35*y/n)});
                        // This test advances game time on demand. Consume this press on its next tick.
                        Object.defineProperty(event, 'timeStamp', {value:0});
                        surface.dispatchEvent(event);
                      }
                    }
                    const batch = Math.min(untilNext, remaining);
                    await ticks(batch);
                    remaining -= batch;
                  }
                }""", count)

            page.evaluate("ticks(1)")
            expect(arrow).to_be_hidden()
            page.evaluate("ticks(1)")
            assert page.evaluate("!rideScene.getObjectByName('GustParticles')")
            if mark % 25:
                steer(180)
                expect(arrow).to_have_count(0)
                assert page.evaluate("!document.querySelector('#gauge').classList.contains('wind-active')")
                continue

            steer(44)
            if page.evaluate("rideState.mode === 'brake'"):
                label = page.locator("#speech-text")
                expect(label).to_be_visible()
                assert page.evaluate("""async text => {
                  const {panicLines} = await import('./src/ride-text.ts');
                  return panicLines(document.documentElement.lang).includes(text)
                }""", label.inner_text())
            else:
                expect(page.locator("#speech")).to_be_hidden()
            steer(1)
            check_speech("見えない！！" if lang == "ja" else "I can’t see!")
            expect(page.locator("#instrument")).to_be_hidden()
            steer(119)
            expect(page.locator("#instrument")).to_be_hidden()
            steer(1)
            expect(page.locator("#instrument")).to_be_visible()
            steer(119)
            assert not page.evaluate("document.body.classList.contains('blackout')")
            steer(1)
            expect(arrow).to_have_count(0)
            if mark == 500:
                check_speech("不安で周りが見えない！")
                assert page.evaluate("rideState.darkTicks === 180 && document.body.classList.contains('blackout')")
                page.locator("#pause").tap()
                page.wait_for_timeout(300)
                assert page.evaluate("rideState.darkTicks === 180")
                page.locator("#resume").tap()
                steer(179)
                assert page.evaluate("rideState.darkTicks === 1")
                steer(1)
                assert not page.evaluate("document.body.classList.contains('blackout')")
            else:
                assert page.evaluate("!rideScene.getObjectByName('GustParticles')")
    print("Retired 150/215/280 m gusts, three mouth projections, birds and 3 s blackout with pause passed")
