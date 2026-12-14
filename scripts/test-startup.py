"""Run after npm run build with Python Playwright and Chromium installed."""
import os
from pathlib import Path
from shutil import which
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright

SDK = "window.Telegram={WebApp:{ready(){},expand(){},initData:'signed-fixture',initDataUnsafe:{user:{id:42}}}}"
BASE = "https://game.test/"
DIST = Path(__file__).resolve().parents[1] / "dist"


def check(browser, case):
    page = browser.new_page(viewport={"width": 360, "height": 740})
    page.set_default_timeout(16000)
    errors, held, posts = [], [], []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: print(m.text[:120]) if m.type == 'error' and 'Failed to load' not in m.text else None)
    if case == "outside":
        page.add_init_script("""localStorage.token='old';localStorage.user='{"telegramId":"99"}'""")

    def route(r):
        url = r.request.url
        path = urlparse(url).path
        if url.startswith(BASE):
            return r.fulfill(path=DIST / (path[1:] or "index.html"))
        if url == "https://telegram.org/js/telegram-web-app.js":
            if case == "late":
                return held.append(r)
            if case == "retry" and not held:
                held.append(r)
                return r.abort()
            return r.fulfill(content_type="application/javascript",
                             body=SDK.replace("signed-fixture", "") if case == "outside" else SDK)
        if path.endswith("/auth/telegram"):
            posts.append(r.request.post_data_json)
            if case == "stall" and len(posts) == 1:
                return held.append(r)
            if case == "reject":
                return r.fulfill(status=401, json={"success": False})
            return r.fulfill(json={"success": True, "token": "verified",
                                   "user": {"telegramId": "42", "currentLevel": 1}})
        if "/api/" in path:
            return r.fulfill(json={})
        r.abort()

    page.route("**/*", route)
    page.goto(BASE, wait_until="domcontentloaded")
    try:
        if case in ("late", "retry"):
            page.get_by_text("Couldn’t connect", exact=False).wait_for()
            assert not posts
            if case == "late":
                held[0].fulfill(content_type="application/javascript", body=SDK)
            else:
                page.get_by_text("Try again", exact=True).click()
        if case == "outside":
            page.get_by_text("Open One Move from", exact=False).wait_for()
            assert not posts
        elif case == "reject":
            page.get_by_text("sign-in was rejected", exact=False).wait_for()
            assert len(posts) == 1 and not page.evaluate("localStorage.token")
        else:
            if case == "stall":
                page.get_by_text("Could not reach", exact=False).wait_for()
                assert not page.evaluate("localStorage.token")
                page.get_by_text("Try again", exact=True).click()
            page.wait_for_function("localStorage.token === 'verified'")
            page.wait_for_timeout(250)
            assert posts == [{"initData": "signed-fixture"}] * (2 if case == "stall" else 1)
        assert not errors, errors
        print("PASS", case)
    except Exception:
        print(errors, page.locator("body").inner_text()[:300], posts)
        raise
    finally:
        page.close()


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.getenv("CHROMIUM") or which("chromium"))
    for case in ("normal", "outside", "reject", "retry", "late", "stall"):
        check(browser, case)
    browser.close()
