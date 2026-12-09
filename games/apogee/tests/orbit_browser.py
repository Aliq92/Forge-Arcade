"""Run against a static server with Python Playwright and Chromium installed."""
from pathlib import Path
from re import search
from tempfile import gettempdir
import os

from playwright.sync_api import expect, sync_playwright

URL = os.getenv("APOGEE_URL", "http://127.0.0.1:3000/games/apogee/")
EVIDENCE = Path(os.getenv("APOGEE_EVIDENCE", str(Path(gettempdir()) / "apogee-fix31")))
SIZES = [(320, 568), (360, 640), (393, 852), (412, 915), (667, 375), (768, 1024), (1920, 1080)]
SOLUTIONS = [
    ("stable-orbit", 8.77, 0, [], 340),
    ("perfect-apogee", 9.70, 0, [], 588),
    ("perfect-perigee", 6.96, 0, [], 563),
    ("circularization", None, None, [(0, -0.14)], 100),
    ("escape-velocity", 13, 0, [], 489),
    ("target-orbit", 8.30, 10, [], 175),
    ("orbital-transfer", None, None, [(0, .72), (577, .66)], 657),
    ("return-journey", None, None, [(0, -.67), (645, -.73)], 725),
    ("gravity-assist", 9.80, -8, [], 609),
    ("cosmic-checkpoints", 8.54, 0, [], 536),
    ("asteroid-passage", 9.40, 7, [], 633),
    ("fuel-efficiency", None, None, [(0, .37)], 155),
    ("satellite-deployment", None, None, [(0, .36)], 245),
    ("binary-gravity", 9.90, 0, [], 1290),
    ("apogee-master", None, None, [(0, .91)], 722),
]

# Advance the game's real RAF callbacks on a controlled clock. All pilot input uses UI controls.
CLOCK = """() => {
  let next = 0, queue = new Map(), clock = performance.now();
  window.requestAnimationFrame = fn => { queue.set(++next, fn); return next; };
  window.cancelAnimationFrame = id => queue.delete(id);
  window.advance = duration => {
    while (duration > 0) {
      const delta = Math.min(duration, 16);
      clock += delta;
      duration -= delta;
      const callbacks = queue;
      queue = new Map();
      for (const fn of callbacks.values()) fn(clock);
    }
  };
}"""


def set_number(page, key, value):
    field = page.locator("#orbit-number-" + key)
    field.fill(str(value))
    field.press("Tab")
    assert abs(float(page.locator("#orbit-" + key).input_value()) - value) < .00001


def advance(page, seconds, rate=60):
    page.evaluate("duration => window.advance(duration)", (seconds + 0.25) / rate * 1000)


def has(page, selector, text):
    assert text in page.locator(selector).inner_text(), (selector, text, page.locator(selector).inner_text())


def missions(browser, errors):
    page = browser.new_page(viewport={"width": 1280, "height": 800})
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.add_init_script(f"({CLOCK})()")
    page.goto(URL)
    career, trials = page.evaluate("""() => {
      save.credits = 735;
      save.engine = 3;
      persist();
      trialProgress.records['teal-ignition'] = {best: 12, mission: true};
      trialProgress.equipped = 'teal-ignition';
      persistTrials();
      return [localStorage.getItem(SAVE_KEY), localStorage.getItem(TRIAL_SAVE_KEY)];
    }""")
    page.click("#orbitBtn")
    assert page.locator(".orbit-card").count() == 15
    assert page.locator(".orbit-card:disabled").count() == 10
    for index, (slug, speed, angle, burns, expected) in enumerate(SOLUTIONS):
        assert page.locator(f'[data-mission="{slug}"]').is_enabled(), slug
        page.click(f'[data-mission="{slug}"]')
        assert page.locator("#orbitName").inner_text()
        assert page.locator("#orbitObjective").inner_text()
        page.locator("#orbitBrief summary").click()
        has(page, "#orbitStart", "km above Forge")
        assert page.locator("#orbit-rate").is_enabled()
        assert page.locator("#orbit-speed").count() == (speed is not None)
        assert page.locator("#orbit-delta").count() == bool(burns)
        page.locator("#orbitBrief summary").click()

        # Deliberately fail, then retry through the report.
        if speed is not None:
            set_number(page, "speed", 0)
        page.click("#orbitLaunch")
        if burns:
            page.click("#orbitPause")
        advance(page, 1810)
        has(page, "#orbitOutcome", "TRY AGAIN")
        assert page.locator("#orbitConfetti").is_hidden()
        page.click("#orbitReportRetry")
        has(page, "#orbitTelemetry", "T+0 s")
        if slug == "stable-orbit":
            assert page.locator("#orbit-number-speed").input_value() == "8.30"

        if speed is not None:
            set_number(page, "speed", speed)
            set_number(page, "angle", angle)
        if slug == "target-orbit":
            page.evaluate("window.advance(20)")
            has(page, "#orbitProgress", "AP 882 km")
            page.screenshot(path=str(EVIDENCE / "target-orbit.png"))
        page.click("#orbitLaunch")
        if burns:
            for t, delta in burns:
                if t:
                    page.click("#orbitPause")
                    advance(page, t)
                    page.click("#orbitPause")
                    assert abs(int(search(r"T\+(\d+)", page.locator("#orbitTelemetry").inner_text())[1]) - t) <= 2
                set_number(page, "delta", delta)
                page.click("#orbitBurn")
            page.click("#orbitPause")
        if slug == "satellite-deployment":
            advance(page, 48)
            has(page, "#orbitProgress", "Deploy the satellite")
            page.click("#orbitDeploy")
            has(page, "#orbitTelemetry", "Satellite")

        advance(page, expected + 7 - (burns[-1][0] if burns else 0))
        has(page, "#orbitOutcome", "MISSION COMPLETE")
        result = page.locator("#orbitResult").inner_text()
        assert abs(int(search(r"(\d+) sim s", result)[1]) - expected) <= 6, result
        assert page.locator("#orbitReportRetry").is_enabled()
        assert page.locator("#orbitConfetti").is_visible()
        assert page.locator("#orbitConfetti").evaluate("(element) => getComputedStyle(element).pointerEvents") == "none"
        assert page.evaluate("Object.keys(JSON.parse(localStorage.apogee_orbital_navigation).records).length") == index + 1
        if slug == "stable-orbit":
            page.screenshot(path=str(EVIDENCE / "mission-complete.png"))
            advance(page, 170)
            assert page.locator("#orbitConfetti").is_hidden()
            assert page.locator("#orbitConfetti").evaluate("(el) => el.width") == 1
            page.click("#orbitReportRetry")
            set_number(page, "speed", speed)
            page.click("#orbitLaunch")
            advance(page, 350)
            assert page.evaluate("Object.keys(JSON.parse(localStorage.apogee_orbital_navigation).records).length") == 1
            assert page.locator("#orbitReward").inner_text() == "Stable Orbit"
            page.click("#orbitNext")
            has(page, "#orbitName", "Perfect Apogee")
            has(page, "#orbitTelemetry", "T+0 s")
            page.click("#orbitBack")
        else:
            page.click("#orbitReportBack")
        print(f"Mission {index + 1}: failure, retry, {result}", flush=True)
    assert page.locator(".orbit-card[data-complete=true]").count() == 15
    page.reload()
    page.click("#orbitBtn")
    has(page, "#orbitCount", "15 / 15")
    assert page.evaluate("[localStorage.getItem(SAVE_KEY), localStorage.getItem(TRIAL_SAVE_KEY)]") == [career, trials]
    page.emulate_media(reduced_motion="reduce")
    page.click('[data-mission="stable-orbit"]')
    set_number(page, "speed", 8.77)
    page.click("#orbitLaunch")
    advance(page, 350)
    has(page, "#orbitOutcome", "MISSION COMPLETE")
    assert page.locator("#orbitConfetti").is_hidden()
    page.close()


def touch_drag(cdp, x, y, end_x, end_y, cancel=False):
    cdp.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"x": x, "y": y}]})
    for step in range(1, 7):
        p = step / 6
        cdp.send("Input.dispatchTouchEvent", {"type": "touchMove", "touchPoints": [
            {"x": x + (end_x - x) * p, "y": y + (end_y - y) * p}]})
    cdp.send("Input.dispatchTouchEvent", {"type": "touchCancel" if cancel else "touchEnd", "touchPoints": []})


def viewport_checks(browser, errors):
    for w, h in SIZES:
        touch = w < 1024
        context = browser.new_context(viewport={"width": w, "height": h}, is_mobile=touch, has_touch=touch)
        page = context.new_page()
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(URL)
        page.click("#orbitBtn")
        page.click("#orbitSandbox")
        body = page.evaluate("""() => {
          const box = id => document.getElementById(id).getBoundingClientRect();
          return { map: box('orbitCanvas').height, bottom: box('orbitRetry').bottom,
            width: document.documentElement.scrollWidth, panel: document.querySelector('.orbit-console-scroll').clientHeight };
        }""")
        assert body["map"] >= 118 and body["bottom"] <= h and body["width"] <= w and body["panel"] >= 65, (w, h, body)
        assert page.locator(".orbit-range").count() == 6
        slider = page.locator("#orbit-speed")
        slider.scroll_into_view_if_needed()
        slider.focus()
        slider.press("Home")
        assert float(slider.input_value()) == 0
        assert page.locator("#orbit-number-speed").input_value() == "0.00"
        expect(page.locator("#orbitWarning")).to_contain_text("Impact with Forge")
        slider.press("End")
        assert page.locator("#orbit-number-speed").input_value() == "18.00"
        slider.press("ArrowLeft")
        assert page.locator("#orbit-number-speed").input_value() == "17.99"
        box = slider.bounding_box()
        x, y = box["x"] + box["width"] - 13, box["y"] + box["height"] / 2
        left = box["x"] + box["width"] * .43
        if touch:
            cdp = context.new_cdp_session(page)
            touch_drag(cdp, x, y, left, y, cancel=True)
            assert 5 < float(slider.input_value()) < 12, (w, h, slider.input_value())
            touch_drag(cdp, left, y, x, y)
        else:
            page.mouse.move(x, y)
            page.mouse.down()
            page.mouse.move(left, y, steps=18)
            assert 5 < float(slider.input_value()) < 12, slider.input_value()
            page.mouse.move(x, y, steps=16)
            page.mouse.up()
        assert float(slider.input_value()) > 16
        assert page.locator("#orbitLaunch").is_visible()
        assert page.evaluate("state === STATE.MENU && flight.activeStage === 0")
        for key, lo, hi in [("angle", -90, 90), ("altitude", 120, 1800), ("gravity", .5, 2),
                            ("rate", 15, 180)]:
            control = page.locator("#orbit-" + key)
            control.press("Home")
            assert float(page.locator("#orbit-number-" + key).input_value()) == lo
            control.press("End")
            assert float(page.locator("#orbit-number-" + key).input_value()) == hi
        page.locator("#orbit-number-speed").fill("19")
        page.locator("#orbit-number-speed").press("Tab")
        assert page.locator("#orbit-number-speed").input_value() == "18.00"
        page.locator("#orbit-number-speed").fill("8.604")
        page.locator("#orbit-number-speed").press("Tab")
        assert page.locator("#orbit-number-speed").input_value() == "8.60"
        set_number(page, "angle", 0)
        set_number(page, "altitude", 350)
        set_number(page, "gravity", 1)
        assert page.locator("#orbit-delta").is_disabled()
        set_number(page, "rate", 15)
        if touch and h < 1000:
            scroller = page.locator(".orbit-console-scroll")
            scroller.evaluate("(el) => el.scrollTop = 0")
            panel = scroller.bounding_box()
            px, py = panel["x"] + 12, panel["y"] + panel["height"] - 10
            # Swipe the panel padding, outside the range touch targets.
            touch_drag(cdp, px - 7, py, px - 7, py - min(130, panel["height"] - 20))
            page.wait_for_timeout(180)
            assert scroller.evaluate("(el) => el.scrollTop") > 0, (w, h)
        page.click("#orbitBack")
        page.click("#orbitSandbox")
        assert page.locator("#orbit-number-speed").input_value() == "8.60"
        page.click("#orbitLaunch")
        assert page.locator("#orbit-speed").is_disabled()
        page.wait_for_timeout(300)
        page.click("#orbitPause")
        has(page, "#orbitTelemetry", "8.60 km/s")
        page.locator("#orbit-delta").press("Home")
        assert page.locator("#orbit-number-delta").input_value() == "-2.00"
        page.locator("#orbit-delta").press("End")
        assert page.locator("#orbit-number-delta").input_value() == "2.00"
        set_number(page, "delta", .25)
        page.click("#orbitBurn")
        has(page, "#orbitTelemetry", "8.85 km/s")
        page.click("#orbitRetry")
        has(page, "#orbitTelemetry", "350 km")
        if (w, h) in [(320, 568), (667, 375), (1920, 1080)]:
            page.screenshot(path=str(EVIDENCE / f"controls-{w}x{h}.png"))
        page.set_viewport_size({"width": h, "height": w})
        page.locator("#orbitRetry").scroll_into_view_if_needed()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        print(f"Viewport {w} × {h}: input, fit, reset and resize", flush=True)
        context.close()


def performance(browser, errors):
    for w, h in [(393, 852), (1920, 1080)]:
        page = browser.new_page(viewport={"width": w, "height": h}, device_scale_factor=2 if w < 500 else 1)
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(URL)
        page.click("#orbitBtn")
        page.click("#orbitSandbox")
        page.check("#orbitMoon")
        page.check("#orbitDebris")
        page.click("#orbitLaunch")
        samples = page.evaluate("""() => new Promise(resolve => {
          const durations = [];
          let previous;
          function watch(now) {
            if (previous) durations.push(now - previous);
            previous = now;
            if (durations.length < 180) requestAnimationFrame(watch);
            else resolve(durations);
          }
          requestAnimationFrame(watch);
        })""")
        median = sorted(samples)[len(samples)//2]
        p95 = sorted(samples)[int(len(samples)*.95)]
        assert page.locator("#orbitPause").is_visible()
        print(f"Live {w} × {h}: {1000 * len(samples) / sum(samples):.1f} FPS, median {median:.1f} ms, p95 {p95:.1f} ms", flush=True)
        page.close()


if __name__ == "__main__":
    EVIDENCE.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=os.getenv("CHROMIUM", "/usr/bin/chromium"),
                                            args=["--no-sandbox", "--disable-dev-shm-usage"])
        errors = []
        missions(browser, errors)
        viewport_checks(browser, errors)
        performance(browser, errors)
        assert not errors, errors
        print("PASS: orbital browser playthroughs and responsive controls")
