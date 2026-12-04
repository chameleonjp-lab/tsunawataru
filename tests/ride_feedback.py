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
        window.heldRun = s;
        window.inputs.push(...taps);
        const previousCm = s.scoreCm;
        s.scoreCm = window.heldCm;
        advanceHazards(s, previousCm);
        s.distance = s.scoreCm / 100;
        if (window.releaseRider) {
          delete window.heldCm;
          s.mode = "fall";
          s.fallTime = 1.6;
        }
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
        expect(help_text).to_contain_text("6秒停止、もしくはバランス崩しすぎたら落下")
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
        for selector in ["#settings-open", "#start", "#home-post", "#ranking"]:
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
            # Release a level rider over the left edge while the 1,500 m rim is off.
            if not rim_hidden():
                page.evaluate("ticks(60)")
            assert rim_hidden()
            page.evaluate("checks.observeScene()")
            page.evaluate("""async () => {
              Object.assign(heldRun, {mode: 'brake', roll: 0, pitch: 0, rollRate: 0,
                pitchRate: 0, lateral: -0.08, lateralRate: 0});
              delete window.heldCm;
              await ticks(1);
            }""")
            expect(page.locator("#motion")).to_have_text("落下")
            expect(gauge).to_have_css("border-top-color", "rgb(197, 34, 40)")
            # The dot continues its own blink. Measure its actual border on a visible tick.
            if hidden():
                page.evaluate("ticks(24)")
            dot = page.locator("#dot")
            expect(dot).to_be_visible()
            expect(dot).to_have_css("border-left-color", "rgb(0, 0, 0)")
            assert abs(dot.bounding_box()["x"] - gauge.bounding_box()["x"] - 1) < 0.1
            page.evaluate("ticks(60)")
            expect(gauge).to_have_css("border-top-color", "rgb(197, 34, 40)")
            # Sample the last visible fall frame, then the first result frame.
            page.evaluate("ticks(95 - Math.round(heldRun.fallTime * 60))")
            expect(page.locator("#result")).to_be_hidden()
            distance = page.locator("#meters").inner_text()
            movement = page.evaluate("""async () => {
              const hips = rideScene.getObjectByName('PelvisContact');
              const pelvis = () => hips.getWorldPosition(rideCamera.position.clone());
              const eye = rideCamera.position.clone(), before = pelvis();
              await ticks(1);
              return [eye.distanceTo(rideCamera.position), before.distanceTo(pelvis())];
            }""")
            expect(page.locator("#result")).to_be_visible()
            expect(page.locator("#total")).to_have_text(distance)
            expect(page.locator("#fall-comment")).to_have_text("バランスを崩しちゃった...")
            assert max(movement) < 0.25, movement  # metres over two rendered simulation ticks
            page.locator("#again").click()
            assert not hidden() and not rim_hidden()
            expect(gauge).to_have_css("border-top-color", "rgb(104, 126, 114)")
            assert not gauge.evaluate("e => e.matches('.no-ring, .half-ring, .wind-active')")
            check_stop_warning(page)
            page.evaluate("checks.checkFlail()")
        assert not errors, errors

def check_stop_warning(page):
    # Begin the replay just before each boundary; let the real physics step across it.
    motion = page.locator("#motion")
    gauge = page.locator("#gauge")
    page.evaluate("""async () => {
      window.heldCm = 7780;
      await ticks(1);
      Object.assign(heldRun, {origin: 64, local: 13.8, distance: 77.8, scoreCm: 7780,
        mode: 'brake', roll: 0, pitch: -0.2, rollRate: 0, pitchRate: 0, elapsedTicks: 3000});
      delete window.heldCm;
    }""")
    for second, hazard in [(3, {"flockStage": 3, "flockAge": 43}),
                           (4, {"flockAge": -1, "darkTicks": 10}),
                           (5, {"darkTicks": 0, "shakeTicks": 10})]:
        page.evaluate("""async ([second, hazard]) => {
          Object.assign(heldRun, hazard, {brakeTicks: second * 60 - 2});
          await ticks(1);
        }""", [second, hazard])
        expect(motion).to_have_css("background-color", "rgba(0, 0, 0, 0)")
        page.evaluate("ticks(1)")
        expect(motion).to_have_text("停止")
        expect(motion).to_be_visible()
        expect(motion).to_have_css("background-color", "rgb(170, 32, 40)")
        if second == 3:
            expect(gauge).to_be_hidden()
            # Ask the browser which layer is actually painted above the birds at the label.
            assert motion.evaluate("""label => {
              const birds = document.querySelector('#bird-shadows'), r = label.getBoundingClientRect();
              label.style.pointerEvents = birds.style.pointerEvents = 'auto';
              const front = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
              label.style.pointerEvents = birds.style.pointerEvents = '';
              return front === label;
            }""")
        elif second == 4:
            assert page.evaluate("document.body.classList.contains('blackout')")
            page.set_viewport_size({"width": 700, "height": 402})
            expect(page.locator("#paused")).to_be_visible()
            page.evaluate("expectClockPaused()")
            page.set_viewport_size({"width": 402, "height": 700})
            expect(page.locator("#paused")).to_be_visible()
            assert page.evaluate("heldRun.brakeTicks") == 240
            page.locator("#resume").tap()
            expect(motion).to_have_css("background-color", "rgb(170, 32, 40)")
        else:
            assert gauge.evaluate("e => e.classList.contains('shaking')")
        page.evaluate("ticks(29)")
        expect(motion).to_have_css("background-color", "rgb(170, 32, 40)")
        page.evaluate("ticks(1)")
        expect(motion).to_have_css("background-color", "rgba(0, 0, 0, 0)")
    page.evaluate("""async () => {
      Object.assign(heldRun, {brakeTicks: 358, roll: 0, pitch: -0.2, rollRate: 0, pitchRate: 0});
      await ticks(1);
    }""")
    dot = page.locator("#dot")
    before = dot.bounding_box()
    expect(motion).to_have_text("停止")
    page.evaluate("ticks(1)")
    expect(motion).to_have_text("落下")
    rim = gauge.bounding_box()
    after = dot.bounding_box()
    assert abs(before["y"] - after["y"]) < 1
    assert after["y"] + after["height"] < rim["y"] + rim["height"] - 2
    page.evaluate("ticks(95)")
    expect(page.locator("#result")).to_be_hidden()
    page.evaluate("ticks(1)")
    expect(page.locator("#total")).to_have_text("77.80")
    comment = page.locator("#fall-comment")
    expect(comment).to_have_text("止まりすぎて耐えられなかった...")
    score = page.locator("#result .score").bounding_box()
    assert comment.bounding_box()["y"] >= score["y"] + score["height"] - 1
    # Replay from a scrolled result on a short landscape phone, then fall by tilting.
    page.set_viewport_size({"width": 700, "height": 300})
    result = page.locator("#result")
    assert result.evaluate("e => { e.scrollTop = e.scrollHeight; return e.scrollTop; }") > 0
    page.evaluate("window.heldCm = 0")
    page.locator("#again").tap()
    expect(motion).to_have_text("走行中")
    expect(motion).to_have_css("background-color", "rgba(0, 0, 0, 0)")
    page.evaluate("""async () => {
      await ticks(1);
      Object.assign(heldRun, {pitch: 0.68, roll: 0});
      delete window.heldCm;
      await ticks(1);
      await ticks(96);
    }""")
    expect(result).to_be_visible()
    assert result.evaluate("e => e.scrollTop") == 0
    expect(page.locator("#total")).to_have_text("0.00")
    expect(comment).to_have_text("バランスを崩しちゃった...")
    expect(page.locator("#total")).to_be_in_viewport(ratio=1)
    expect(comment).to_be_in_viewport(ratio=1)


def check_record_feedback(browser):
    with browser.new_context(viewport={"width": 402, "height": 700}, locale="ja") as ctx:
        ctx.route("**/src/physics.ts*", hold_distance)
        page = ctx.new_page()
        returning_player(page)
        page.add_init_script("""localStorage.setItem('tsunawataru.v1.bestCm', '2000');
          window.inputs=[]; window.heldCm=0; window.fanfareNotes=[];
          const create=AudioContext.prototype.createOscillator;
          AudioContext.prototype.createOscillator=function() {
            const tone=create.call(this), start=tone.start.bind(tone), stop=tone.stop.bind(tone);
            tone.start=t=>{tone.began=t;start(t)};
            tone.stop=t=>{if(tone.type==='triangle' && t!==undefined) fanfareNotes.push([tone.began,t]);stop(t)};
            return tone;
          };""")
        page.goto(options.url, wait_until="networkidle")
        page.evaluate("async ()=>(await import('./tests/ride-checks.js')).observeRide()")
        page.locator("#start").click()
        expect(page.locator("#game")).to_be_visible()
        notice = page.locator("#ride-notice")
        page.evaluate("async()=>{heldCm=1800; await ticks(1)}")
        expect(notice).to_have_text("もうすぐ自己ベスト！")
        page.evaluate("async()=>{heldCm=2000; await ticks(1)}")
        expect(page.locator("#best-clouds")).to_be_hidden()
        page.evaluate("async()=>{heldCm=2001; await ticks(1)}")
        expect(notice).to_have_text("自己ベスト更新！")
        expect(page.locator("#best-clouds")).to_be_visible()
        assert page.evaluate("fanfareNotes.length===3")
        page.evaluate("ticks(120)")
        expect(notice).to_have_text("朝露の一輪乗り")
        page.evaluate("async()=>{window.releaseRider=true; await ticks(1)}")
        expect(page.locator(".resultcard.record")).to_be_visible()
        notes = page.evaluate("fanfareNotes.slice(3)")
        assert len(notes) == 8 and abs(notes[-1][1] - notes[0][0] - 4) < 0.02, notes
        page.evaluate("window.heldCm=2001")
        page.locator("#again").click()
        page.evaluate("ticks(1)")
        expect(page.locator("#result")).to_be_visible()
        assert not page.locator(".resultcard.record").count()
        assert page.evaluate("fanfareNotes.length===11")
    print("Best approach, tie, immediate record, queued title, trophy and 4 s fanfare passed")


with sync_playwright() as p:
    flags = ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] if options.browser == "chromium" else []
    browser = getattr(p, options.browser).launch(executable_path=options.executable, args=flags)
    for w, h, touch in [(402, 700, True), (700, 402, True), (402, 874, True), (820, 1180, True),
                        (1180, 820, True), (1440, 900, False)]:
        exercise(browser, w, h, touch, timing=(h == 700))
        print(f"{w}x{h} {'touch' if touch else 'mouse'} passed", flush=True)
    check_record_feedback(browser)
    check_settings(browser, options.url, hold_distance)
    check_meter_drag(browser, options.url)
    check_wind(browser, options.url)
    browser.close()
