"""Play the packaged game from its project URL. Accepts a local build or a live site."""
import argparse
from contextlib import contextmanager
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread
from urllib.parse import urljoin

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

        page.on("response", record)
        page.on("pageerror", lambda exc: errors.append(str(exc)))
        response = page.goto(url, wait_until="networkidle")
        assert response and response.ok and not errors, errors
        expect(page.locator("#home")).to_be_visible()
        press("#start")
        expect(page.locator("#game")).to_be_visible()
        if mobile:
            # Rotating a running game must pause before the next input.
            page.set_viewport_size({"width": 700, "height": 402})
        else:
            press("#pause")
        expect(page.locator("#paused")).to_be_visible()
        stopped = page.locator("#meters").inner_text()
        page.wait_for_timeout(350)
        expect(page.locator("#meters")).to_have_text(stopped)
        press("#resume")
        expect(page.locator("#paused")).to_be_hidden()
        expect(page.locator("#result")).to_be_visible(timeout=40_000)
        distance = page.locator("#total").inner_text()
        assert float(distance) > 0, distance
        expect(page.locator("#result .best")).to_have_text(distance + " m")
        press("#again")
        expect(page.locator("#game")).to_be_visible()
        assert float(page.locator("#meters").inner_text()) < float(distance)
        page.reload(wait_until="networkidle")
        expect(page.locator("#home .best")).to_have_text(distance + " m")
        expected_rider = "rider-low" if mobile else "rider"
        for model in (expected_rider, "unicycle"):
            expected_url = urljoin(url, f"models/{model}.glb")
            assert expected_url in loaded, f"Model not loaded: {expected_url}"
        assert not errors, errors
        print(f"{expected_rider}: paused, resumed, scored {distance} m, replayed, and retained the record")


def retry_broken_model(browser, url):
    # A server may return 200 with an error page instead of GLB bytes.
    with browser.new_context(is_mobile=True, has_touch=True, locale="ja-JP",
                             viewport={"width": 402, "height": 700}) as context:
        page = context.new_page()
        errors = []
        page.on("pageerror", lambda exc: errors.append(str(exc)))
        model = urljoin(url, "models/rider-low.glb")
        page.route(model, lambda route: route.fulfill(status=200, content_type="text/html", body="<p>Error</p>"))
        page.goto(url)
        expect(page.locator("#load")).to_contain_text("再試行")
        expect(page.locator("#start")).to_be_enabled()
        page.unroute(model)
        page.locator("#start").tap()
        expect(page.locator("#game")).to_be_visible()
        expect(page.locator("#result")).to_be_visible(timeout=40_000)
        assert not errors, errors
        print("A broken model served with HTTP 200 showed a retry and the subsequent run finished")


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
                for mobile in (True, False):
                    play(browser, args.url.rstrip("/") + "/", mobile)
            else:
                with serve(args.dist) as url:
                    for mobile in (True, False):
                        play(browser, url, mobile)
                    retry_broken_model(browser, url)
        finally:
            browser.close()


if __name__ == "__main__":
    main()
