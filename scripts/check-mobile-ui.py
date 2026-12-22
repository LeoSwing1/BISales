"""Read-only navigation checks against an isolated local BI Sales instance.

Install Python Playwright and its Chromium browser before running.
Set BI_UI_USERNAME and BI_UI_PASSWORD to a local test account.
BI_UI_URL defaults to http://127.0.0.1:3000.
"""
import os
import sys
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright

base = os.environ.get("BI_UI_URL", "http://127.0.0.1:3000").rstrip("/")
if urlparse(base).hostname not in ("localhost", "127.0.0.1", "::1"):
    sys.exit("Use an isolated localhost test instance.")
username = os.environ.get("BI_UI_USERNAME")
password = os.environ.get("BI_UI_PASSWORD")
if not username or not password:
    sys.exit("Set BI_UI_USERNAME and BI_UI_PASSWORD for a local test account.")

failures = []
with sync_playwright() as playwright:
    launch = {}
    if os.environ.get("BI_UI_CHROMIUM"):
        launch["executable_path"] = os.environ["BI_UI_CHROMIUM"]
    browser = playwright.chromium.launch(**launch)
    for width in (320, 390, 768, 1440):
        context = browser.new_context(
            viewport={"width": width, "height": 850},
            is_mobile=width < 800,
            has_touch=width < 800,
        )
        response = context.request.post(base + "/api/login", data={
            "username": username, "password": password,
        })
        if not response.ok:
            failures.append(f"{width}: test login returned {response.status}")
            context.close()
            continue
        page = context.new_page()
        page.on("pageerror", lambda error: failures.append(f"Browser error: {error}"))
        page.goto(base + "/", wait_until="networkidle")
        page.locator(".desktop-sidebar").wait_for(state="attached")
        actions = page.locator("#mobile-menu .mobile-menu-links button").evaluate_all(
            "(buttons) => buttons.map(button => button.dataset.action)"
        )
        if width < 800:
            page.get_by_role("button", name="Open workspace menu").click()
            menu = page.locator("#mobile-menu .mobile-menu-links")
            geometry = menu.evaluate("""element => ({
                display: getComputedStyle(element).display,
                overflow: element.scrollWidth - element.clientWidth,
                buttons: Array.from(element.querySelectorAll("button")).map(button => {
                    const label = button.querySelector("span:nth-child(2)");
                    const rect = button.getBoundingClientRect();
                    return {width: rect.width, height: rect.height,
                            labelWidth: label.getBoundingClientRect().width,
                            labelHeight: label.getBoundingClientRect().height,
                            lineHeight: parseFloat(getComputedStyle(label).lineHeight)};
                })
            })""")
            if geometry["display"] != "grid" or geometry["overflow"] > 1:
                failures.append(f"{width}: workspace menu layout or horizontal overflow")
            for item in geometry["buttons"]:
                if item["width"] < 100 or item["labelWidth"] < 20 or item["labelHeight"] > 3 * item["lineHeight"] + 2 or item["height"] > 100:
                    failures.append(f"{width}: collapsed menu item {item}")
            page.locator("#mobile-menu .mobile-menu-links button").last.scroll_into_view_if_needed()
            page.locator("#mobile-menu [data-action=closemenu]").click()
        for action in actions:
            try:
                if width < 800:
                    page.get_by_role("button", name="Open workspace menu").click()
                    page.locator(f'#mobile-menu button[data-action="{action}"]').click()
                else:
                    page.locator(f'.desktop-sidebar button[data-action="{action}"]').click()
                page.wait_for_function(
                    """action => Array.from(document.querySelectorAll('.desktop-sidebar button'))
                    .some(button => button.dataset.action === action && button.classList.contains('active'))""",
                    arg=action, timeout=10000,
                )
                result = page.evaluate("""() => ({
                    width: innerWidth,
                    scroll: document.documentElement.scrollWidth,
                    sidebar: getComputedStyle(document.querySelector('.desktop-sidebar')).display,
                    nav: getComputedStyle(document.querySelector('.mobile-nav')).display,
                    header: document.querySelector('.top').getBoundingClientRect().bottom,
                    heading: document.querySelector('main h1')?.getBoundingClientRect().top
                })""")
                if result["scroll"] > width:
                    failures.append(f"{width} {action}: horizontal page overflow")
                if width < 800 and (result["sidebar"] != "none" or result["nav"] != "grid"):
                    failures.append(f"{width} {action}: mobile navigation not visible")
                if result.get("heading") is not None and result["heading"] < result["header"]:
                    failures.append(f"{width} {action}: header overlaps heading")
            except Exception as error:
                failures.append(f"{width} {action}: {error}")
                break
        print(f"{width}px: checked {len(actions)} navigation destinations")
        context.close()
    browser.close()

for failure in failures:
    print(failure, file=sys.stderr)
sys.exit(bool(failures))

