"""Read-only responsive and accessibility checks against an isolated local BI Sales instance.

Install Python Playwright and its Chromium browser before running:
    pip install playwright && python -m playwright install chromium

Set BI_UI_USERNAME and BI_UI_PASSWORD to a local test account.
BI_UI_URL defaults to http://127.0.0.1:3000.

Widths follow the BI Sales responsive requirement: 320, 375, 390, 768, 1024 and a
large desktop width. Selectors follow the current workspace navigation markup
(#workspace-menu / .workspace-menu-links / data-action="opennav").
"""
import os
import sys
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright

WIDTHS = (320, 375, 390, 768, 1024, 1440)
MOBILE_BELOW = 800
MIN_TOUCH_TARGET = 44

base = os.environ.get("BI_UI_URL", "http://127.0.0.1:3000").rstrip("/")
if urlparse(base).hostname not in ("localhost", "127.0.0.1", "::1"):
    sys.exit("Use an isolated localhost test instance.")
username = os.environ.get("BI_UI_USERNAME")
password = os.environ.get("BI_UI_PASSWORD")
if not username or not password:
    sys.exit("Set BI_UI_USERNAME and BI_UI_PASSWORD for a local test account.")

failures = []


def open_menu(page):
    """Open the mobile workspace dialog and expand every collapsible section."""
    page.locator('.mobile-nav button[data-action="opennav"]').click()
    page.locator("#workspace-menu").wait_for(state="visible")
    page.evaluate(
        """() => document.querySelectorAll('#workspace-menu details.nav-section')
             .forEach(section => { section.open = true; })"""
    )


with sync_playwright() as playwright:
    launch = {}
    if os.environ.get("BI_UI_CHROMIUM"):
        launch["executable_path"] = os.environ["BI_UI_CHROMIUM"]
    browser = playwright.chromium.launch(**launch)
    for width in WIDTHS:
        mobile = width < MOBILE_BELOW
        context = browser.new_context(
            viewport={"width": width, "height": 850},
            is_mobile=mobile,
            has_touch=mobile,
        )
        response = context.request.post(base + "/api/login", data={
            "username": username, "password": password,
        })
        if not response.ok:
            failures.append(f"{width}: test login returned {response.status}")
            context.close()
            continue
        page = context.new_page()
        page.on("pageerror", lambda error: failures.append(f"{width}: browser error: {error}"))
        page.goto(base + "/", wait_until="networkidle")
        page.locator(".desktop-sidebar").wait_for(state="attached")

        # The desktop sidebar is the source of truth for the section tree; the mobile
        # dialog must offer exactly the same destinations in the same order.
        desktop_actions = page.locator('.desktop-sidebar button[data-action^="nav:"]').evaluate_all(
            "(buttons) => buttons.map(button => button.dataset.action)"
        )
        if not desktop_actions:
            failures.append(f"{width}: no navigation destinations found")
            context.close()
            continue

        # Bypass blocks: the skip link must be the first focusable element and must
        # become visible once focused.
        skip = page.evaluate(
            """() => {
                const link = document.querySelector('a.skip-link');
                if (!link) return null;
                link.focus();
                const rect = link.getBoundingClientRect();
                return {href: link.getAttribute('href'), top: rect.top,
                        focused: document.activeElement === link,
                        target: Boolean(document.querySelector('#main-content'))};
            }"""
        )
        if not skip:
            failures.append(f"{width}: skip-to-content link missing")
        elif not skip["focused"] or skip["top"] < 0 or not skip["target"]:
            failures.append(f"{width}: skip link not reachable or has no target ({skip})")

        if mobile:
            open_menu(page)
            geometry = page.evaluate(
                """() => {
                    const menu = document.querySelector('#workspace-menu .workspace-menu-links');
                    const buttons = Array.from(menu.querySelectorAll('button[data-action^="nav:"]'));
                    return {
                        overflow: menu.scrollWidth - menu.clientWidth,
                        actions: buttons.map(button => button.dataset.action),
                        sizes: buttons.map(button => {
                            const rect = button.getBoundingClientRect();
                            const label = button.querySelector('span:nth-child(2)');
                            const labelRect = label ? label.getBoundingClientRect() : null;
                            return {w: rect.width, h: rect.height,
                                    labelW: labelRect ? labelRect.width : 0};
                        })
                    };
                }"""
            )
            if geometry["overflow"] > 1:
                failures.append(f"{width}: workspace menu overflows horizontally")
            if geometry["actions"] != desktop_actions:
                failures.append(
                    f"{width}: mobile menu differs from desktop "
                    f"({len(geometry['actions'])} vs {len(desktop_actions)} destinations)"
                )
            for action, size in zip(geometry["actions"], geometry["sizes"]):
                if size["h"] < MIN_TOUCH_TARGET - 1:
                    failures.append(f"{width} {action}: touch target {size['h']:.0f}px < {MIN_TOUCH_TARGET}px")
                if size["w"] < 100 or size["labelW"] < 20:
                    failures.append(f"{width} {action}: collapsed menu item {size}")
            page.locator('#workspace-menu [data-action="closenav"]').click()

        for action in desktop_actions:
            try:
                if mobile:
                    open_menu(page)
                    page.locator(f'#workspace-menu button[data-action="{action}"]').click()
                else:
                    page.evaluate(
                        """action => {
                            const button = document.querySelector(
                                `.desktop-sidebar button[data-action="${action}"]`);
                            const section = button.closest('details.nav-section');
                            if (section) section.open = true;
                        }""",
                        action,
                    )
                    page.locator(f'.desktop-sidebar button[data-action="{action}"]').click()
                page.wait_for_function(
                    """action => Array.from(document.querySelectorAll('.desktop-sidebar button'))
                    .some(button => button.dataset.action === action
                                 && button.getAttribute('aria-current') === 'page')""",
                    arg=action, timeout=10000,
                )
                result = page.evaluate(
                    """() => ({
                        scroll: document.documentElement.scrollWidth,
                        sidebar: getComputedStyle(document.querySelector('.desktop-sidebar')).display,
                        nav: getComputedStyle(document.querySelector('.mobile-nav')).display,
                        header: document.querySelector('.top').getBoundingClientRect().bottom,
                        heading: document.querySelector('main h1')?.getBoundingClientRect().top,
                        section: document.querySelector(
                            '.desktop-sidebar details.nav-section.is-current > summary span')?.textContent
                    })"""
                )
                if result["scroll"] > width:
                    failures.append(f"{width} {action}: horizontal page overflow")
                if mobile and (result["sidebar"] != "none" or result["nav"] != "grid"):
                    failures.append(f"{width} {action}: mobile navigation not visible")
                if result.get("heading") is not None and result["heading"] < result["header"]:
                    failures.append(f"{width} {action}: header overlaps heading")
                if not result.get("section"):
                    failures.append(f"{width} {action}: parent section not highlighted")
            except Exception as error:
                failures.append(f"{width} {action}: {error}")
                break
        print(f"{width}px: checked {len(desktop_actions)} navigation destinations")
        context.close()
    browser.close()

for failure in failures:
    print(failure, file=sys.stderr)
sys.exit(bool(failures))
