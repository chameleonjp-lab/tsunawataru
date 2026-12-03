"""Play a production build at the GitHub Pages project path using Chromium."""
import argparse
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright


def play(browser, origin, mobile):
    context = browser.new_context(
        viewport={"width": 402, "height": 700} if mobile else {"width": 1280, "height": 800},
        is_mobile=mobile, has_touch=mobile, locale="ja-JP",
    )
    try:
        page = context.new_page()
        errors = []
        loaded = set()

        def record(response):
            if response.url.startswith(origin + "/"):
                path = urlsplit(response.url).path
                if response.ok:
                    loaded.add(path)
                else:
                    errors.append(f"{response.status} {path}")

        page.on("response", record)
        page.on("pageerror", lambda exc: errors.append(str(exc)))
        response = page.goto(origin + "/tsunawataru/", wait_until="networkidle")
        assert response and response.ok and not errors, errors
        page.locator("#start").click()
        page.locator("#game:visible, #home:visible #start:enabled").first.wait_for()
        assert page.locator("#game").is_visible(), errors or page.locator("#load").inner_text()
        page.locator("#result").wait_for(timeout=40_000)
        distance = float(page.locator("#total").inner_text())
        assert distance > 0, distance
        page.locator("#again").click()
        page.locator("#game").wait_for()
        assert float(page.locator("#meters").inner_text()) < distance
        expected_rider = "rider-low" if mobile else "rider"
        expected = {f"/tsunawataru/models/{model}.glb" for model in ("unicycle", expected_rider)}
        assert expected <= loaded, expected - loaded
        for suffix in (".js", ".css"):
            assert any(path.startswith("/tsunawataru/") and path.endswith(suffix) for path in loaded), loaded
        assert not errors, errors
        print(f"{expected_rider}: played, scored {distance:.2f} m, and restarted")
    finally:
        context.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dist", type=Path, default=Path("dist"))
    parser.add_argument("--executable")
    args = parser.parse_args()
    with TemporaryDirectory() as root:
        (Path(root) / "tsunawataru").symlink_to(args.dist.resolve(strict=True), target_is_directory=True)
        handler = partial(SimpleHTTPRequestHandler, directory=root)
        with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
            Thread(target=server.serve_forever, daemon=True).start()
            try:
                with sync_playwright() as playwright:
                    browser = playwright.chromium.launch(
                        executable_path=args.executable,
                        args=["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
                    )
                    for mobile in (True, False):
                        play(browser, f"http://127.0.0.1:{server.server_port}", mobile)
                    browser.close()
            finally:
                server.shutdown()


if __name__ == "__main__":
    main()
