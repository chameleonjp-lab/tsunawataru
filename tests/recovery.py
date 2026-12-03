"""Regression checks for riding, interrupting a run, and retrying a stalled model."""
import argparse
from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument("--url", default="http://localhost:5173/tsunawataru/")
parser.add_argument("--browser", choices=["chromium", "webkit"], default="chromium")
parser.add_argument("--executable")
args = parser.parse_args()

with sync_playwright() as p:
    engine = getattr(p, args.browser)
    options = {"executable_path": args.executable}
    if args.browser == "chromium":
        options["args"] = ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"]
    browser = engine.launch(**options)
    page = browser.new_page(viewport={"width": 402, "height": 700},
                            is_mobile=True, has_touch=True, locale="ja-JP")
    page.goto(args.url, wait_until="networkidle")
    deviations = page.evaluate("""async () => {
      const {loadRig} = await import('./src/scene.ts');
      const {newRun} = await import('./src/physics.ts');
      const errors = [];
      for (const low of [true, false]) {
        const rig = await loadRig(low);
        const tyre = rig.root.getObjectByName('Wheel').children[0];
        const points = tyre.geometry.attributes.position;
        const v = tyre.position.clone();
        for (const pitch of [-35,-30,-20,-10,0,10,20,30,35]) {
          for (const roll of [-12,0,12]) {
            rig.pose({...newRun(), mode:'brake', roll:roll*Math.PI/180, pitch:pitch*Math.PI/180});
            rig.root.updateMatrixWorld(true);
            let minY = Infinity;
            for (let i=0; i<points.count; i++) {
              minY = Math.min(minY, tyre.localToWorld(v.fromBufferAttribute(points,i)).y);
            }
            errors.push(minY*1000);
          }
        }
      }
      return [Math.min(...errors),Math.max(...errors)];
    }""")
    assert max(abs(n) for n in deviations) < 1, deviations
    # Reload inside the first fall update, before the results screen can save anything.
    page.evaluate("""() => {
      const motion = document.querySelector('#motion');
      const observer = new MutationObserver(() => {
        if (motion.textContent !== '落下' || !document.querySelector('#result').hidden) return;
        observer.disconnect();
        sessionStorage.setItem('test:fall-score', document.querySelector('#meters').textContent);
        location.reload();
      });
      observer.observe(motion, {childList: true});
    }""")
    with page.expect_navigation(wait_until="networkidle"):
        page.click("#start")
    distance = page.evaluate("sessionStorage.getItem('test:fall-score')")
    assert distance and float(distance) > 0, distance
    assert int(page.evaluate("localStorage.getItem('tsunawataru.v1.bestCm')")) == round(float(distance) * 100)
    assert page.locator("#home .best").count() == 0

    page.click("#start")
    page.wait_for_selector("#game:visible")
    if args.browser == "chromium":
        page.evaluate("""() => {
          const gl = document.querySelector('#world').getContext('webgl2');
          window.loss = gl.getExtension('WEBGL_lose_context');
          loss.loseContext();
        }""")
        page.wait_for_selector("#paused:visible")
        stopped = page.locator("#meters").inner_text()
        assert page.locator("#resume").is_disabled()
        page.wait_for_timeout(900)
        assert page.locator("#meters").inner_text() == stopped
        page.evaluate("loss.restoreContext()")
        page.wait_for_selector("#resume:enabled")
        assert page.locator("#meters").inner_text() == stopped
        page.click("#resume")
    page.wait_for_selector("#result:visible")
    page.click("#back")
    page.set_viewport_size({"width":700,"height":402})
    pending = []
    page.route("**/rider-low.glb", lambda route: pending.append(route))
    page.reload(wait_until="domcontentloaded")
    page.click("#start")
    page.wait_for_selector("#start:disabled")
    page.wait_for_selector("#start:enabled", timeout=22_000)
    assert pending and "再試行" in page.locator("#load").inner_text()
    for route in pending:
        route.abort()
    page.unroute("**/rider-low.glb")
    page.click("#start")
    page.wait_for_selector("#game:visible")
    page.wait_for_selector("#result:visible")
    page.click("#again")
    page.wait_for_selector("#game:visible")
    print(args.browser, "tyre deviations (mm)", deviations, "saved score (m)", distance)
    browser.close()
