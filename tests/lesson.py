"""Exercise the first lesson through its normal pointer input."""
from playwright.sync_api import expect


def complete_lesson(page, mobile):
    target = page.locator("#lesson-target")
    expect(target).to_be_visible(timeout=25000)
    score = page.locator("#meters").inner_text()
    box = target.bounding_box()
    x, y = box["x"] + box["width"]/2, box["y"] + box["height"]/2
    press = page.touchscreen.tap if mobile else page.mouse.click
    size = page.viewport_size
    press(size["width"] - x, size["height"] - y)
    page.wait_for_timeout(200)
    expect(target).to_be_visible()
    expect(page.locator("#meters")).to_have_text(score)
    press(x, y)
    expect(target).to_be_hidden()
    assert page.evaluate("localStorage.getItem('tsunawataru.v1.leanLesson') === '1'")


def returning_player(page):
    page.add_init_script("localStorage.setItem('tsunawataru.v1.leanLesson', '1')")
