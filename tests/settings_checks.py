"""Browser checks for persisted sound, meter placement, and flocks every 25 m."""
from lesson import returning_player
from playwright.sync_api import expect


def meter_geometry(page):
    return page.evaluate("""() => {
      const rect = id => document.getElementById(id).getBoundingClientRect();
      const r = rect('instrument'), area = rect('meter-area');
      return {x: (r.x - area.x) / (area.width - r.width),
              y: (r.y - area.y) / (area.height - r.height),
              safe: r.top >= document.querySelector('#game .hud').getBoundingClientRect().bottom &&
                    r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight,
              passthrough: document.elementFromPoint(r.x+r.width/2, r.y+r.height/2)?.id === 'surface'};
    }""")


def check_settings(browser, url, hold_distance):
    with browser.new_context(viewport={"width": 402, "height": 700}, is_mobile=True,
                             has_touch=True, locale="ja-JP") as context:
        context.route("**/src/physics.ts*", hold_distance)
        page = context.new_page()
        returning_player(page)
        page.add_init_script("""window.inputs = []; window.heldCm = 0;
          window.effectCount = 0; window.musicStarts = 0;
          const create = AudioContext.prototype.createOscillator;
          AudioContext.prototype.createOscillator = function(...a) {
            window.effectCount++; return create.apply(this, a);
          };
          const play = HTMLMediaElement.prototype.play;
          HTMLMediaElement.prototype.play = function(...a) {
            if (this.id === 'ride-music') window.musicStarts++;
            return play.apply(this, a);
          };""")
        page.goto(url, wait_until="networkidle")
        page.evaluate("localStorage.setItem('tsunawataru.v1.meter-position', '{bad')")
        page.reload(wait_until="networkidle")
        settings = page.locator("#settings-open")
        done = page.locator("#settings form button")
        se, bgm = page.locator("#sound-effects"), page.locator("#background-music")
        x, y = page.locator("#meter-x"), page.locator("#meter-y")
        settings.tap()
        expect(se).to_be_checked()
        expect(bgm).to_be_checked()
        assert [x.input_value(), y.input_value()] == ["50", "100"]
        se.uncheck()
        preview = page.locator("#meter-preview")
        box = preview.bounding_box()
        assert box["height"] > 1.65 * box["width"]
        expect(done).to_be_in_viewport(ratio=1)
        preview.tap(position={"x": round(box["width"] / 2), "y": round(box["height"] / 2)})
        middle = [x.input_value(), y.input_value()]
        assert 40 < int(middle[0]) < 60 and 30 < int(middle[1]) < 55
        for view in ("high", "top", "rear"):
            page.locator(f'input[name="view"][value="{view}"]').check()
            assert f"preview-{view}" in preview.evaluate("e => getComputedStyle(e, '::before').backgroundImage")
            assert [x.input_value(), y.input_value()] == middle
        preview.tap(position={"x": 1, "y": 1})
        marker = page.locator("#preview-marker").bounding_box()
        predicted = [(marker["x"] - box["x"]) / box["width"], (marker["y"] - box["y"]) / box["height"]]
        assert [x.input_value(), y.input_value()] == ["0", "0"]
        done.tap()
        page.reload(wait_until="networkidle")
        settings.tap()
        expect(se).not_to_be_checked()
        assert [x.input_value(), y.input_value()] == ["0", "0"]
        done.tap()

        def start():
            page.evaluate("async () => (await import('./tests/ride-checks.js')).observeRide()")
            page.locator("#start").tap()
            expect(page.locator("#game")).to_be_visible()

        start()
        assert page.evaluate("musicStarts === 1 && !document.querySelector('#ride-music').muted")
        assert meter_geometry(page) == {"x": 0, "y": 0, "safe": True, "passthrough": True}
        actual = page.locator("#instrument").bounding_box()
        assert abs(actual["x"] - predicted[0] * 402) < 1 and abs(actual["y"] - predicted[1] * 700) < 1
        page.touchscreen.tap(50, 200)
        assert page.evaluate("effectCount === 0")
        page.evaluate("ticks(15)")
        assert page.evaluate("inputs.length === 1")

        canvas, meter = page.locator("#bird-shadows"), page.locator("#instrument")
        for cm in (499, 1500, 2499):
            page.evaluate("cm => window.heldCm=cm", cm)
            page.evaluate("ticks(1)")
            expect(canvas).to_be_hidden()
        for cm in (2500, 5000, 7500, 10000):
            page.evaluate("cm => window.heldCm=cm", cm)
            page.evaluate("ticks(1)")
            expect(canvas).to_be_visible()
            expect(meter).to_be_visible()
            page.evaluate("ticks(44)")
            expect(meter).to_be_visible()
            page.evaluate("ticks(1)")
            expect(meter).to_be_hidden()
            # The flock itself must cover the relocated meter, not just hide the HTML.
            coverage = page.evaluate("""() => {
              const c=document.querySelector('#bird-shadows'), ctx=c.getContext('2d');
              const b=c.getBoundingClientRect(), r=document.querySelector('#instrument').getBoundingClientRect();
              const sx=c.width/b.width, sy=c.height/b.height;
              const data=ctx.getImageData((r.x-b.x)*sx,(r.y-b.y)*sy,r.width*sx,r.height*sy).data;
              let solid=0;
              for (let i=3;i<data.length;i+=4) if (data[i]>100) solid++;
              return solid/(data.length/4);
            }""")
            assert coverage > 0.5, coverage
            if cm == 10000:
                page.set_viewport_size({"width": 700, "height": 402})
                expect(page.locator("#paused")).to_be_visible()
                page.wait_for_timeout(2100)
                expect(meter).to_be_hidden()
                page.locator("#resume").tap()
            page.evaluate("ticks(119)")
            expect(meter).to_be_hidden()
            page.evaluate("ticks(1)")
            expect(meter).to_be_visible()
            page.evaluate("ticks(40)")
            expect(canvas).to_be_hidden()
            assert meter_geometry(page) == {"x": 0, "y": 0, "safe": True, "passthrough": True}
            page.evaluate("cm => window.heldCm=cm+2499", cm)
            page.evaluate("ticks(1)")
            expect(canvas).to_be_hidden()
            page.evaluate("ticks(280)")  # Finish the post-reveal interval before the next mark.

        page.reload(wait_until="networkidle")
        settings.tap()
        se.check()
        bgm.uncheck()
        page.locator("#meter-reset").tap()
        assert [x.input_value(), y.input_value()] == ["100", "100"]
        done.tap()
        page.reload(wait_until="networkidle")
        start()
        page.touchscreen.tap(50, 200)
        page.locator("#pause").tap()
        page.locator("#resume").tap()
        assert page.evaluate("""effectCount > 0 && musicStarts === 0 &&
          document.querySelector('#ride-music').paused""")
        page.evaluate("heldCm=10000")
        page.evaluate("ticks(46)")
        expect(meter).to_be_hidden()
        page.evaluate("delete window.heldCm")
        page.evaluate("""async () => {
          for (let i=0; i<120 && document.querySelector('#result').hidden; i++) await ticks(15);
        }""")
        expect(page.locator("#result")).to_be_visible()
        page.locator("#again").tap()
        expect(canvas).to_be_hidden()
        expect(meter).to_be_visible()
        assert page.evaluate("musicStarts === 0")
        assert meter_geometry(page)["x"] == 1
    print("Independent sound switches, saved and reset placement, four flocks from 25 m, exact 2 s cover, rotation and replay passed")


def check_meter_drag(browser, url):
    with browser.new_context(viewport={"width": 1280, "height": 800}, locale="en") as context:
        page = context.new_page()
        page.goto(url, wait_until="networkidle")
        page.locator("#settings-open").click()
        preview = page.locator("#meter-preview")
        box = preview.bounding_box()
        page.mouse.move(box["x"] + 5, box["y"] + 5)
        page.mouse.down()
        page.mouse.move(box["x"] + box["width"] + 5, box["y"] + box["height"] + 5, steps=4)
        page.mouse.up()
        x, y = page.locator("#meter-x"), page.locator("#meter-y")
        assert [x.input_value(), y.input_value()] == ["100", "100"]
        y.press("Home")
        x.press("ArrowLeft")
        page.locator("#settings form button").click()
        page.locator("#start").click()
        expect(page.locator("#game")).to_be_visible()
        pos = meter_geometry(page)
        assert abs(pos["x"] - 0.99) < 0.001 and pos["y"] == 0 and pos["safe"], pos
    print("Mouse drag outside the preview and keyboard placement passed")
