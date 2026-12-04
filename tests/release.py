"""Play the packaged game from its project URL. Accepts a local build or a live site."""
import argparse
from contextlib import contextmanager
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread
from urllib.parse import parse_qs, urljoin, urlparse

from lesson import complete_lesson, returning_player
from playwright.sync_api import expect, sync_playwright


@contextmanager
def serve(dist):
    with TemporaryDirectory() as root:
        (Path(root) / "tsunawataru").symlink_to(dist.resolve(strict=True), target_is_directory=True)
        handler = partial(SimpleHTTPRequestHandler, directory=root)
        with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
            thread = Thread(target=server.serve_forever, daemon=True)
            thread.start()
            try:
                yield f"http://127.0.0.1:{server.server_port}/tsunawataru/"
            finally:
                server.shutdown()
                thread.join()


def play(browser, url, mobile):
    viewport = {"width": 402, "height": 700} if mobile else {"width": 1280, "height": 800}
    with browser.new_context(viewport=viewport, is_mobile=mobile, has_touch=mobile, locale="ja-JP") as context:
        page = context.new_page()
        errors = []
        loaded = set()

        def record(response):
            if response.ok:
                loaded.add(response.url)
            elif response.status >= 400:
                errors.append(f"{response.status} {response.url}")

        def press(selector):
            button = page.locator(selector)
            if mobile:
                button.tap()
            else:
                button.click()

        # The public-site smoke test must not add synthetic plays to the live counter.
        context.route("**/rest/v1/rpc/tsunawataru_*", lambda route: route.fulfill(json=True))
        page.on("response", record)
        page.on("pageerror", lambda exc: errors.append(str(exc)))
        response = page.goto(url, wait_until="networkidle")
        assert response and response.ok and not errors, errors
        expect(page.locator("#home")).to_be_visible()
        assert page.locator("#home .best").count() == 0
        expect(page.locator("#home-post")).to_be_in_viewport(ratio=1)
        press("#settings-open")
        if mobile:
            for view in ("rear", "high", "top"):
                page.locator(f'input[name="view"][value="{view}"]').check()
                image_size = page.locator("#meter-preview").evaluate("""async el => {
                  const url = getComputedStyle(el, '::before').backgroundImage;
                  const img = new Image();
                  img.src = url.slice(5, -2);
                  await img.decode();
                  return [img.naturalWidth, img.naturalHeight, img.src];
                }""")
                assert image_size[:2] == [402, 700] and f"preview-{view}-" in image_size[2], image_size
        page.locator('input[value="high"]').check()
        press("#settings form button")
        press("#start")
        expect(page.locator("#game")).to_be_visible()
        complete_lesson(page, mobile)
        page.evaluate("""() => {
            window.tapMarks = 0;
            new MutationObserver(records => {
                for (const record of records) for (const node of record.addedNodes) {
                    if (node.nodeType === 1 && node.matches('.tap-ring')) window.tapMarks++;
                }
            }).observe(document.body, {childList:true});
        }""")
        # The centre is neutral for physics. Each physical tap must still produce one visible mark.
        tap_x, tap_y = viewport["width"] // 2, viewport["height"] // 2
        for _ in range(3):
            if mobile:
                page.touchscreen.tap(tap_x, tap_y)
            else:
                page.mouse.click(tap_x, tap_y)
        assert page.evaluate("window.tapMarks") == 3
        if mobile:
            # Rotating a running game must pause before the next input.
            page.set_viewport_size({"width": 700, "height": 402})
        else:
            press("#pause")
        expect(page.locator("#paused")).to_be_visible()
        stopped = page.locator("#meters").inner_text()
        music = page.locator("#ride-music")
        assert music.evaluate("a => a.paused")
        paused_position = music.evaluate("a => a.currentTime")
        page.wait_for_timeout(350)
        expect(page.locator("#meters")).to_have_text(stopped)
        assert abs(music.evaluate("a => a.currentTime") - paused_position) < 0.05
        press("#resume")
        expect(page.locator("#paused")).to_be_hidden()
        page.wait_for_function("""position => {
            const a = document.querySelector('#ride-music');
            return a.error || (!a.paused && a.currentTime > position + 0.10);
        }""", arg=paused_position)
        assert not music.evaluate("a => a.error?.code"), "The ride music could not be played"
        expect(page.locator("#result")).to_be_visible(timeout=40_000)
        assert music.evaluate("a => a.paused && !a.error")
        distance = page.locator("#total").inner_text()
        assert float(distance) > 0, distance
        expect(page.locator("#result .best")).to_have_text(distance + " m")
        photo = page.locator("#result-view")
        expect(photo).to_have_attribute("alt", "後ろ斜め上")
        assert photo.evaluate("""async e => {
            await e.decode();
            return e.naturalWidth === 288 && e.naturalHeight === 288;
        }""")
        assert page.locator("#earned").inner_text()
        expect(page.locator("#result-post")).to_be_in_viewport(ratio=1)
        press("#again")
        expect(page.locator("#game")).to_be_visible()
        assert float(page.locator("#meters").inner_text()) < float(distance)
        page.reload(wait_until="networkidle")
        assert int(page.evaluate("localStorage.getItem('tsunawataru.v1.bestCm')")) == round(float(distance) * 100)
        press("#settings-open")
        expect(page.locator('input[value="high"]')).to_be_checked()
        press("#settings form button")
        expected_rider = "rider-low" if mobile else "rider"
        for model in (expected_rider, "unicycle"):
            expected_url = urljoin(url, f"models/{model}.glb")
            assert expected_url in loaded, f"Model not loaded: {expected_url}"
        assert not errors, errors
        print(f"{expected_rider}: paused, resumed, scored {distance} m, replayed, and retained the record")


def check_localized_meter(browser, url):
    with browser.new_context(viewport={"width": 402, "height": 700}, is_mobile=True,
                             has_touch=True, locale="ja-JP") as context:
        context.route("**/rest/v1/rpc/tsunawataru_*", lambda route: route.fulfill(json=True))
        page = context.new_page()
        returning_player(page)
        page.goto(url, wait_until="networkidle")
        widths = []
        for lang, states in [("ja", ["走行中", "停止", "落下"]), ("ru", ["В движении", "Торможение", "Падение"])]:
            page.select_option("#lang", lang)
            page.set_viewport_size({"width": 320, "height": 568})
            expect(page.locator("#instructions")).to_contain_text("6")
            expect(page.locator(".lab-link")).to_be_in_viewport(ratio=1)
            page.set_viewport_size({"width": 480, "height": 400})
            expect(page.locator("#title")).to_be_in_viewport(ratio=1)
            expect(page.locator("#instructions")).to_be_in_viewport(ratio=1)
            page.set_viewport_size({"width": 402, "height": 700})
            page.locator("#settings-open").tap()
            page.locator("#meter-x").fill("100")
            page.locator("#meter-y").fill("100")
            expect(page.locator("#preview-marker .gauge-dot")).to_have_css("border-top-color", "rgb(0, 0, 0)")
            preview = page.locator("#preview-marker").evaluate("e => [e.offsetWidth, e.offsetHeight]")
            page.locator("#settings form button").tap()
            page.evaluate("""() => {
              const game = document.querySelector('#game'), panel = document.querySelector('#instrument');
              const motion = document.querySelector('#motion');
              window.meterSamples = [];
              const observer = new MutationObserver(() => {
                if (game.hidden) { observer.disconnect(); return; }
                const r = panel.getBoundingClientRect(), area = panel.parentElement.getBoundingClientRect();
                const range = new Range();
                range.selectNodeContents(motion);
                const ink = range.getBoundingClientRect();
                window.meterSamples.push({state: motion.textContent, size: [r.width, r.height],
                  rim: getComputedStyle(document.querySelector('#gauge')).borderTopColor,
                  marker: getComputedStyle(document.querySelector('#dot')).borderTopColor,
                  lines: range.getClientRects().length, fits: ink.left >= r.left && ink.right <= r.right,
                  rightGap: area.right - r.right, bottomGap: area.bottom - r.bottom});
              });
              observer.observe(game, {attributes: true, attributeFilter: ['hidden']});
              observer.observe(motion, {childList: true});
            }""")
            page.locator("#start").tap()
            expect(page.locator("#result")).to_be_visible(timeout=40_000)
            samples = page.evaluate("window.meterSamples")
            assert list(dict.fromkeys(s["state"] for s in samples)) == states, samples
            for s in samples:
                assert s["rim"] == ("rgb(197, 34, 40)" if s["state"] == states[2] else "rgb(104, 126, 114)"), s
                assert s["marker"] == "rgb(0, 0, 0)", s
                assert s["lines"] == 1 and s["fits"] and s["size"] == samples[0]["size"], s
                assert abs(s["rightGap"]) <= 0.05 and abs(s["bottomGap"]) <= 0.05, s
                assert all(abs(a - b) <= 0.5 for a, b in zip(s["size"], preview)), (s, preview)
            widths.append(preview[0])
            page.locator("#back").tap()
        assert widths[1] > widths[0], widths


def check_preview_geometry(browser, url):
    with browser.new_context(viewport={"width": 402, "height": 874}, is_mobile=True,
                             has_touch=True, locale="de-DE") as context:
        context.route("**/rest/v1/rpc/tsunawataru_*", lambda r: r.fulfill(json=True))
        page = context.new_page()
        for width, height in [(402, 874), (700, 402)]:
            page.goto(url, wait_until="networkidle")
            page.locator("#settings-open").tap()
            page.set_viewport_size({"width": width, "height": height})
            live = page.locator("#preview-live")
            expect(live).to_be_visible()
            page.wait_for_function("""() => {
              const frame = document.querySelector('#meter-preview').getBoundingClientRect();
              return Math.abs(frame.width / frame.height - innerWidth / innerHeight) < 0.002;
            }""")
            signatures = []
            for view in ("high", "top", "rear"):
                page.locator(f'[name="view"][value="{view}"]').check()
                signatures.append(live.evaluate("""canvas => {
                  const pixels = canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
                  let count = 0, hash = 0;
                  for(let i=0; i<pixels.length; i+=4) {
                    if(Math.abs(pixels[i]-49)+Math.abs(pixels[i+1]-85)+Math.abs(pixels[i+2]-81)<16) {
                      count++;
                      hash = (Math.imul(hash, 31) + i/4) | 0;
                    }
                  }
                  if(count < pixels.length / 400) throw Error('Missing rider silhouette');
                  return hash;
                }"""))
            assert len(set(signatures)) == 3, signatures
            page.locator("#meter-x").fill("50")
            page.locator("#meter-y").fill("5")
            distances = page.locator("#preview-distance").inner_text()
            assert distances == "0,00"
            predicted = page.locator("#meter-preview").evaluate("""frame => {
              const f = frame.getBoundingClientRect(), r = document.querySelector('#preview-marker').getBoundingClientRect();
              return [(r.x-f.x)*innerWidth/f.width, (r.y-f.y)*innerHeight/f.height,
                      r.width*innerWidth/f.width, r.height*innerHeight/f.height];
            }""")
            if width > height:
                # At this placement the meter overlaps the rider's head in the rear view.
                # The old fixed portrait image showed clear sky here.
                coverage = live.evaluate("""canvas => {
                  const frame = canvas.getBoundingClientRect();
                  const marker = document.querySelector('#preview-marker').getBoundingClientRect();
                  const sx = canvas.width / frame.width, sy = canvas.height / frame.height;
                  const pixels = canvas.getContext('2d').getImageData(
                    (marker.x-frame.x)*sx, (marker.y-frame.y)*sy, marker.width*sx, marker.height*sy).data;
                  let rider = 0;
                  for (let i=0; i<pixels.length; i+=4)
                    if (Math.abs(pixels[i]-49)+Math.abs(pixels[i+1]-85)+Math.abs(pixels[i+2]-81)<36) rider++;
                  return rider/(pixels.length/4);
                }""")
                assert 0.35 < coverage < 0.8, coverage
            page.locator("#settings form button").tap()
            page.locator("#start").tap()
            expect(page.locator("#game")).to_be_visible()
            actual = page.locator("#instrument").bounding_box()
            assert all(abs(actual[k]-v)<1 for k,v in zip(("x","y","width","height"),predicted)), (actual, predicted)
    print("Tall portrait and landscape previews match the playing HUD, localized zero and three silhouettes")


def check_interrupted_preview(browser, url):
    with browser.new_context(viewport={"width": 402, "height": 700}, is_mobile=True, has_touch=True) as context:
        page = context.new_page()
        requests = []
        context.route("**/rest/v1/rpc/tsunawataru_*", lambda r: (requests.append(r.request.url), r.fulfill(json=True)))
        pending = []
        page.route("**/models/rider-low.glb", lambda route: pending.append(route), times=1)
        with page.expect_request("**/models/rider-low.glb"):
            page.goto(url, wait_until="domcontentloaded")
        page.locator("#settings-open").tap()
        preview = page.locator("#meter-preview")
        expect(preview).to_have_attribute("data-reference", "")
        expect(page.locator("#preview-live")).to_be_hidden()
        page.set_viewport_size({"width": 402, "height": 874})
        expect(page.locator("#preview-loading")).to_be_visible()
        assert preview.evaluate("e => getComputedStyle(e, '::before').backgroundImage") == "none"
        assert len(pending) == 1
        pending[0].fulfill(status=503, body="Model unavailable")
        page.locator("#preview-retry").tap()
        expect(page.locator("#preview-live")).to_be_visible(timeout=20000)
        expect(page.locator("#preview-notice")).to_be_hidden()
        assert not requests

        x, y = page.locator("#meter-x"), page.locator("#meter-y")
        x.fill("47")
        y.fill("52")
        marker = page.locator("#preview-marker")
        marker.scroll_into_view_if_needed()
        box = marker.bounding_box()
        cx, cy = box["x"] + box["width"]/2, box["y"] + box["height"]/2
        page.mouse.move(cx, cy)
        page.mouse.down()
        page.mouse.move(cx+8, cy+12)
        assert (x.input_value(), y.input_value()) != ("47", "52")
        page.set_viewport_size({"width": 700, "height": 402})
        expect(x).to_have_value("47")
        expect(y).to_have_value("52")
        page.mouse.up()
        page.reload(wait_until="networkidle")
        page.locator("#settings-open").tap()
        expect(x).to_have_value("47")
        expect(y).to_have_value("52")
        preview.tap(position={"x": 2, "y": 2})
        expect(x).to_have_value("0")
        expect(y).to_have_value("0")
    print("Delayed settings model recovered after rotation; interrupted drag preserved the saved position")



def check_share_preview(browser, url):
    public_url = "https://chameleonjp-lab.github.io/tsunawataru/"
    with browser.new_context(java_script_enabled=False, user_agent="Twitterbot/1.0") as context:
        page = context.new_page()
        response = page.goto(url, wait_until="domcontentloaded")
        assert response and response.ok, url

        def content(attribute, key):
            value = page.locator(f'head meta[{attribute}="{key}"]').get_attribute("content")
            assert value and value.strip(), key
            return value

        canonical = page.locator('head link[rel="canonical"]').get_attribute("href")
        assert canonical == content("property", "og:url") == public_url
        assert content("property", "og:type") == "website"
        assert content("name", "twitter:card") == "summary_large_image"
        for key in ("title", "description", "image:alt"):
            assert content("property", "og:" + key) == content("name", "twitter:" + key), key

        image = content("property", "og:image")
        assert image == content("name", "twitter:image"), image
        assert image.startswith(public_url + "social/"), image
        # The packaged and published tests request the same path from their respective origins.
        content_type = content("property", "og:image:type")
        declared = [int(content("property", "og:image:" + dim)) for dim in ("width", "height")]
        image_url = urljoin(url, image.removeprefix(public_url))
        assert image_url.startswith(url + "social/"), image_url
        response = page.goto(image_url)
        assert response and response.ok, image_url
        mime = response.headers["content-type"].split(";")[0]
        assert mime == content_type == "image/jpeg", (image_url, mime)
        size = page.locator("img").evaluate("img => [img.naturalWidth, img.naturalHeight]")
        assert size == declared == [1200, 600], (size, declared)
    print("Share preview: static card and 1200 × 600 JPEG verified")


def check_sharing(browser, url):
    # Test external tabs separately from the time-sensitive ride/pause/replay checks.
    # Opening the OS composer backgrounds the game on mobile.
    for screen, viewport in [("home", {"width": 402, "height": 700}),
                             ("result", {"width": 700, "height": 402})]:
        with browser.new_context(locale="ja-JP", viewport=viewport, is_mobile=True, has_touch=True) as context:
            context.route("https://x.com/intent/tweet?*",
                          lambda route: route.fulfill(content_type="text/html", body="<title>X</title>"))
            context.route("**/rest/v1/rpc/tsunawataru_*", lambda route: route.fulfill(json=True))
            page = context.new_page()
            returning_player(page)
            page.goto(url)
            lines = ["ツナワタル"]
            if screen == "result":
                page.locator("#start").tap()
                expect(page.locator("#result")).to_be_visible(timeout=40_000)
                lines = [page.locator("#earned").inner_text(), page.locator("#total").inner_text() + "m進んだ！"]
            button = page.locator("#" + screen).get_by_role("button", name="Xにシェア", exact=True)
            # Model a browser that hides external social links while leaving game controls available.
            page.add_style_tag(content='a[href^="https://x.com/intent/"] { display: none !important; }')
            expect(page.locator("#" + screen).get_by_role("button", name="ランキング", exact=True)).to_be_visible()
            expect(button).to_be_in_viewport(ratio=1)
            bounds = button.bounding_box()
            for activation in ("touch", "keyboard"):
                with context.expect_page() as opened:
                    if activation == "touch":
                        button.tap(position={"x": 6, "y": bounds["height"] / 2})
                    else:
                        button.press("Enter")
                popup = opened.value
                popup.wait_for_url("https://x.com/intent/tweet?*")
                intent = urlparse(popup.url)
                assert parse_qs(intent.query)["text"][0].splitlines() == [
                    *lines, "#ツナワタル", "https://chameleonjp-lab.github.io/tsunawataru/"]
                assert popup.evaluate("window.opener === null")
                popup.close()
                page.bring_to_front()
                page.wait_for_function("!document.hidden")
                expect(page.locator("#" + screen)).to_be_visible()
                expect(button).to_be_in_viewport(ratio=1)
            # An unattended ride is short. Observe its start even if tab activation delays the test process.
            page.evaluate("""() => {
                window.startedAfterShare = false;
                const observer = new MutationObserver(() => {
                    if (document.body.classList.contains("game")) {
                        window.startedAfterShare = true;
                        observer.disconnect();
                    }
                });
                observer.observe(document.body, {attributes: true, attributeFilter: ["class"]});
            }""")
            page.locator("#start" if screen == "home" else "#again").tap()
            page.wait_for_function("window.startedAfterShare", polling=100)
    print("Both X buttons open the expected new tab, preserve the screen and allow another ride")


def check_ranking_sync(browser, url):
    # Serve this build at its official origin inside the browser. Keep all writes in this fixture.
    project = "https://chameleonjp-lab.github.io/tsunawataru/"
    detail = "https://chameleonjp-lab.github.io/chameleonjp_lab/ranking.html?game=tsunawataru&lang=ja"
    with browser.new_context(locale="ja-JP", viewport={"width": 402, "height": 700},
                             is_mobile=True, has_touch=True) as context:
        starts = {}
        scores = []
        unexpected_requests = []
        def rpc(route):
            name = route.request.url.rsplit("/", 1)[-1]
            data = route.request.post_data_json
            if name == "tsunawataru_start_v1":
                run = data["p_play_id"]
                assert starts.setdefault(run, data) == data
                route.fulfill(json=True)
            elif name == "tsunawataru_finish_v1":
                assert starts[data["p_play_id"]]["p_player_id"] == data["p_player_id"]
                scores.append(data)
                route.fulfill(json=len(scores) > 1)
            else:
                unexpected_requests.append(name)
                route.fulfill(status=404, json={})

        def asset(route):
            local = urljoin(url, route.request.url[len(project):])
            route.fulfill(response=route.fetch(url=local))
        context.route(project + "**", asset)
        context.route("**/rest/v1/rpc/*", rpc)
        context.route("**/chameleonjp_lab/ranking.html?*", lambda route: route.fulfill(content_type="text/html", body="OK"))
        page = context.new_page()
        returning_player(page)
        page.goto(project)
        field = page.get_by_placeholder("名前(任意)", exact=True)
        expect(field).to_be_visible()
        field.fill(" うちゃ ")
        page.locator("#start").tap()
        expect(page.locator("#result")).to_be_visible(timeout=40_000)
        expect(page.locator("#result-post")).to_be_in_viewport(ratio=1)
        expect(page.locator("#send-retry")).to_be_visible()
        assert len(starts) == 1 and list(starts.values())[0]["p_name"] == "うちゃ"
        assert scores[0]["p_distance_cm"] == round(float(page.locator("#total").inner_text()) * 100)
        page.locator("#send-retry").tap()
        expect(page.locator("#send-status")).to_have_text("ランキングに登録しました")
        assert len(scores) == 2 and scores[0] == scores[1]
        expect(page.locator("#result").get_by_text("上位30人", exact=True)).to_have_count(0)
        page.locator("#back").tap()
        page.reload()
        expect(field).to_have_value(" うちゃ ")
        field.fill("  ")
        page.locator("#start").tap()
        expect(page.locator("#result")).to_be_visible(timeout=40_000)
        expect(page.locator("#send-feedback")).to_be_hidden()
        expect(page.locator("#result").get_by_text("上位30人", exact=True)).to_have_count(0)
        assert len(starts) == 2 and len(scores) == 2
        assert any(row["p_player_id"] is None and row["p_name"] is None for row in starts.values())
        with context.expect_page() as new_page:
            page.locator("#result-ranking").tap()
        new_page.value.wait_for_url(detail)
        new_page.value.close()
        page.bring_to_front()
        page.wait_for_function("!document.hidden")
        page.goto(project)
        with context.expect_page() as new_page:
            page.locator("#ranking").tap()
        new_page.value.wait_for_url(detail)
        new_page.value.close()
        page.bring_to_front()
        page.wait_for_function("!document.hidden")
        assert not unexpected_requests, unexpected_requests
        print("Guest and named results omit the leaderboard; submission, retry and detail links verified")


def retry_broken_model(browser, url):
    # A server may return 200 with an error page instead of GLB bytes.
    with browser.new_context(is_mobile=True, has_touch=True, locale="ja-JP",
                             viewport={"width": 402, "height": 700}) as context:
        page = context.new_page()
        returning_player(page)
        errors = []
        page.on("pageerror", lambda exc: errors.append(str(exc)))
        model = urljoin(url, "models/rider-low.glb")
        page.route(model, lambda route: route.fulfill(status=200, content_type="text/html", body="<p>Error</p>"))
        page.goto(url)
        retry = page.get_by_role("button", name="読み込めませんでした。タップして再試行")
        expect(retry).to_be_visible()
        expect(page.locator("#start")).to_be_enabled()
        page.unroute(model)
        retry.tap()
        expect(page.locator("#game")).to_be_visible()
        expect(page.locator("#result")).to_be_visible(timeout=40_000)
        assert not errors, errors
        print("A broken model served with HTTP 200 showed a retry and the subsequent run finished")


def check_start_controls(browser, url):
    for width, height in [(402, 700), (700, 402)]:
        for side in ("left", "right"):
            with browser.new_context(viewport={"width": width, "height": height},
                                     is_mobile=True, has_touch=True, locale="ja-JP") as context:
                page = context.new_page()
                pending = []
                page.route("**/models/rider-low.glb", lambda route: pending.append(route))
                page.goto(url, wait_until="domcontentloaded")
                expect(page.locator("#home-post")).to_be_in_viewport(ratio=1)
                button = page.locator("#start")
                expect(button).to_have_text("スタート→")
                rect = button.bounding_box()
                x = rect["x"] + (1 if side == "left" else rect["width"] - 1)
                page.touchscreen.tap(round(x), round(rect["y"] + rect["height"] / 2))
                expect(button).to_be_disabled()
                for selector in ("#settings-open", "#ranking"):
                    control = page.locator(selector)
                    expect(control).to_be_disabled()
                    centre = control.bounding_box()
                    page.touchscreen.tap(round(centre["x"] + centre["width"] / 2),
                                         round(centre["y"] + centre["height"] / 2))
                assert page.locator("dialog[open]").count() == 0
                expect(page.locator("#game")).to_be_hidden()
                assert page.evaluate("localStorage.getItem('tsunawataru.v1.bestCm')") is None
                assert len(pending) == 1
                pending[0].continue_()
                expect(page.locator("#game")).to_be_visible()
                assert page.locator("dialog[open]").count() == 0
    print("Left/right button edges work in both orientations; pending starts exclude home dialogs")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    source = parser.add_mutually_exclusive_group()
    source.add_argument("--dist", type=Path, default=Path("dist"))
    source.add_argument("--url", help="Public project URL, including the trailing slash")
    parser.add_argument("--browser", choices=("chromium", "webkit"), default="chromium")
    parser.add_argument("--executable")
    args = parser.parse_args()
    with sync_playwright() as playwright:
        options = {"executable_path": args.executable}
        if args.browser == "chromium":
            options["args"] = ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"]
        browser = getattr(playwright, args.browser).launch(**options)
        try:
            if args.url:
                check_share_preview(browser, args.url.rstrip("/") + "/")
                for mobile in (True, False):
                    play(browser, args.url.rstrip("/") + "/", mobile)
            else:
                with serve(args.dist) as url:
                    check_share_preview(browser, url)
                    for mobile in (True, False):
                        play(browser, url, mobile)
                    check_preview_geometry(browser, url)
                    check_localized_meter(browser, url)
                    check_interrupted_preview(browser, url)
                    retry_broken_model(browser, url)
                    check_sharing(browser, url)
                    check_ranking_sync(browser, url)
                    check_start_controls(browser, url)
        finally:
            browser.close()


if __name__ == "__main__":
    main()
