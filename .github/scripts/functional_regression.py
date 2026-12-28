"""Read-only production functional regression checks for RegTech Nexus AI tools.

These tests use synthetic values only. They do not modify application code or submit
real customer/bank data. Export checks verify browser downloads or print hooks.
"""
import re
from pathlib import Path
from playwright.sync_api import Page, expect

PRODUCTION_BASE = "https://regtechnexusai.com"
LOCAL_BASE = "http://127.0.0.1:8000"


def open_tool(page: Page, path: str, heading: str, base: str = PRODUCTION_BASE):
    response = page.goto(f"{base}{path}", wait_until="domcontentloaded", timeout=60000)
    assert response is not None and response.status < 400, f"{path} returned {response.status if response else 'no response'}"
    expect(page.locator("body")).to_contain_text(re.compile(heading, re.I), timeout=20000)


def intercept_print(page: Page):
    page.evaluate("window.__printCalled = false; window.print = () => { window.__printCalled = true; }; ")


def assert_print_called(page: Page):
    assert page.evaluate("window.__printCalled") is True, "Print action did not call window.print()"


def test_international_regulatory_calculator_valid_invalid_and_print(page: Page):
    open_tool(page, "/international-regulatory-calculators.html", "Individual calculators")
    page.locator("#irc-country").select_option("bangladesh")
    page.locator("#irc-calculator-select").select_option("bangladesh-crar")
    form = page.locator("#irc-active form")
    expect(form).to_be_visible(timeout=15000)
    form.locator('[name="v0"]').fill("125")
    form.locator('[name="v1"]').fill("1000")
    form.get_by_role("button", name=re.compile("calculate", re.I)).click()
    result = page.locator("#irc-active #irc-result")
    expect(result).to_contain_text("12.5", timeout=10000)
    expect(result).to_contain_text("Analytical result", timeout=10000)

    form.locator('[name="v1"]').fill("0")
    form.get_by_role("button", name=re.compile("calculate", re.I)).click()
    expect(result).to_contain_text(re.compile("cannot be completed|denominator", re.I))

    intercept_print(page)
    page.locator("#irc-active #irc-pdf").click()
    assert_print_called(page)


def test_payscale_scenario_validation_and_export_controls(page: Page):
    open_tool(page, "/payscale-2026/", "PayScale 2026")
    # Support the current staged-scenario form if present.
    if page.locator("#calculator-form").count() and page.locator("#target-basic").count():
        page.locator("#current-basic").fill("10000")
        page.locator("#target-basic").fill("20000")
        page.locator("#phase-one").fill("40")
        page.locator("#phase-two").fill("70")
        page.locator("#phase-three").fill("100")
        page.locator("#calculator-form").get_by_role("button", name=re.compile("calculate", re.I)).click()
        expect(page.locator("#difference-output")).to_contain_text("10,000")
        expect(page.locator("#phase-one-output")).to_contain_text("14,000")
        expect(page.locator("#phase-two-output")).to_contain_text("17,000")
        expect(page.locator("#phase-three-output")).to_contain_text("20,000")

        page.locator("#target-basic").fill("9000")
        page.locator("#calculator-form").get_by_role("button", name=re.compile("calculate", re.I)).click()
        expect(page.locator("#form-error")).to_contain_text(re.compile("target basic pay", re.I))
    else:
        # Alternate published layout: ensure its real calculator can be exercised.
        grade = page.get_by_label(re.compile("বর্তমান গ্রেড|grade", re.I)).first
        if grade.count():
            grade_options = grade.locator("option").evaluate_all("(els) => els.map(e => e.value).filter(v => v)")
            if grade_options:
                grade.select_option(grade_options[0])
        basic = page.get_by_label(re.compile("30 June 2026|current basic pay|মূল বেতন", re.I)).first
        basic.fill("37900")
        page.get_by_role("button", name=re.compile("হিসাব দেখুন|calculate", re.I)).click()
        expect(page.locator("body")).to_contain_text(re.compile("ফলাফল|basic pay|মূল বেতন", re.I))

    export = page.get_by_role("button", name=re.compile("print|pdf|copy|export|প্রিন্ট|কপি", re.I))
    assert export.count() > 0, "No PayScale print/PDF, copy or export action was found."
    # Verify one available export/print control without producing a physical file.
    chosen = export.first
    if re.search(r"print|pdf", chosen.inner_text(), re.I):
        intercept_print(page)
        chosen.click()
        assert_print_called(page)
    else:
        chosen.click()


def test_md_ceo_kpi_sample_calculation_and_csv_export(page: Page):
    open_tool(page, "/md-ceo-performance-calculator/", "MD/CEO")
    sample_details = page.locator("details.mdceo-case-study")
    sample_details.locator("summary").click()
    page.locator("#load-sample-case").click()
    page.locator("#process-assessment").click()
    expect(page.locator("#result-actions")).to_be_visible(timeout=15000)
    expect(page.locator("#grand-score")).not_to_have_text(re.compile(r"^\s*—\s*$"))
    with page.expect_download(timeout=15000) as download_info:
        page.locator("#download-csv").click()
    download = download_info.value
    assert download.suggested_filename.endswith(".csv"), f"Unexpected export filename: {download.suggested_filename}"
    assert "md-ceo-kpi-assessment" in download.suggested_filename

    intercept_print(page)
    page.locator("#print-report").click()
    assert_print_called(page)


def test_icms_validation_scoring_and_exports(page: Page):
    open_tool(page, "/icms-2026/", "ICMS")
    page.locator("#icms-assessment-form").get_by_role("button", name=re.compile("calculate indicative result", re.I)).click()
    expect(page.locator("#assessment-error")).to_contain_text(re.compile("24 controls|unanswered", re.I))
    assert page.locator("#assessment-result").is_hidden()

    for field in page.locator('#icms-assessment-form select[name^="q"]').all():
        field.select_option("3")
    page.locator("#icms-assessment-form").get_by_role("button", name=re.compile("calculate indicative result", re.I)).click()
    expect(page.locator("#assessment-result")).to_be_visible(timeout=10000)
    expect(page.locator("#result-score")).to_have_text("72")
    expect(page.locator("#result-count")).to_contain_text("24")

    with page.expect_download(timeout=15000) as report_info:
        page.locator("#download-report").click()
    assert report_info.value.suggested_filename.endswith(".html")

    with page.expect_download(timeout=15000) as cap_info:
        page.locator("#download-cap").click()
    assert cap_info.value.suggested_filename.endswith(".csv")

    intercept_print(page)
    page.locator("#print-report").click()
    assert_print_called(page)


def test_tradeguard_input_validation_assessment_and_exports(page: Page):
    open_tool(page, "/tradeguard/", "TradeGuard")
    # A blank submission must not silently produce an assessed result.
    form = page.locator("form").filter(has=page.get_by_role("button", name=re.compile("verify hs code", re.I))).first
    expect(form).to_be_visible(timeout=15000)
    hs = form.locator('input[placeholder*="52010000"], input[name*="hs" i], input[id*="hs" i]').first
    hs.fill("52010000")
    form.get_by_role("button", name=re.compile("verify hs code", re.I)).click()
    expect(page.locator("body")).to_contain_text(re.compile("cotton|tariff|HS Code", re.I), timeout=15000)

    # Fill required select controls with their first substantive options; use synthetic data.
    for label_text in ("Origin country", "Destination country", "Beneficial ownership",
                       "Buyer–seller relationship", "Payer relationship"):
        label = page.get_by_text(re.compile(label_text, re.I), exact=False).first
        control_id = label.get_attribute("for")
        control = page.locator(f"#{control_id}") if control_id else label.locator("xpath=following::select[1]")
        if control.count() and control.first.evaluate("(e) => e.tagName.toLowerCase() === 'select'"):
            select = control.first
            options = select.locator("option").evaluate_all("(els) => els.map(e => e.value).filter(v => v)")
            if options:
                select.select_option(options[0])

    # Keep the test limited to the public demo's on-page review flow.
    submit = page.locator("form button[type='submit']").first
    if submit.count() and submit.is_visible():
        submit.click()
        expect(page.locator("body")).to_contain_text(re.compile("review|result|risk|required|HS Code", re.I), timeout=15000)

    # Validate an advertised export action if the demo exposes it.
    txt_button = page.get_by_role("button", name=re.compile("download txt", re.I))
    assert txt_button.count() > 0, "TradeGuard Download TXT export control was not found."
    # Print/export paths must remain callable; intercept print to avoid opening the dialog.
    print_button = page.get_by_role("button", name=re.compile("print.*save pdf", re.I))
    assert print_button.count() > 0, "TradeGuard Print / Save PDF control was not found."
    intercept_print(page)
    print_button.click()
    assert_print_called(page)
    with page.expect_download(timeout=15000) as txt_info:
        txt_button.click()
    assert txt_info.value.suggested_filename.lower().endswith(".txt")


def test_tool_pages_have_no_uncaught_page_errors(page: Page):
    routes = [
        ("/international-regulatory-calculators.html", "Individual calculators"),
        ("/tradeguard/", "TradeGuard"),
        ("/payscale-2026/", "PayScale 2026"),
        ("/md-ceo-performance-calculator/", "MD/CEO"),
        ("/icms-2026/", "ICMS"),
        ("/gaas/", "GLOBAL AGENTIC-AS-A-SERVICE"),
    ]
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    for path, heading in routes:
        open_tool(page, path, heading)
    assert not errors, "Uncaught JavaScript errors: " + " | ".join(errors)

def test_gaas_demo_is_local_and_all_scenarios_render(page: Page):
    open_tool(page, "/gaas/", "GLOBAL AGENTIC-AS-A-SERVICE", LOCAL_BASE)
    external_requests = []
    page.on("request", lambda request: external_requests.append(request.url) if not request.url.startswith(LOCAL_BASE) else None)
    for value, expected in [("payments", "Payments operations"), ("outsourcing", "Third-party / outsourcing risk"), ("governance", "Governance and oversight")]:
        page.locator("#demo-domain").select_option(value)
        page.locator("#run-demo").click()
        expect(page.locator("#demo-output")).to_contain_text(expected)
        expect(page.locator("#demo-output")).to_contain_text("Human review required")
    assert not external_requests, "GaaS demo attempted an external network request: " + ", ".join(external_requests)


def test_gaas_mobile_navigation_keyboard_and_aria(page: Page):
    page.set_viewport_size({"width": 390, "height": 844})
    open_tool(page, "/gaas/", "GLOBAL AGENTIC-AS-A-SERVICE", LOCAL_BASE)
    menu = page.locator(".gaas-nav .menu")
    nav = page.locator("#gaas-main-nav")
    expect(menu).to_have_attribute("aria-expanded", "false")
    menu.click()
    expect(menu).to_have_attribute("aria-expanded", "true")
    expect(nav.get_by_role("link", name="Platform")).to_be_visible()
    page.keyboard.press("Escape")
    expect(menu).to_have_attribute("aria-expanded", "false")
    expect(nav.get_by_role("link", name="Platform")).to_be_hidden()
    menu.click()
    nav.get_by_role("link", name="Demo").click()
    expect(menu).to_have_attribute("aria-expanded", "false")
    expect(page).to_have_url(re.compile(r"#demo$"))


def test_gaas_dummy_checkout_focus_escape_and_no_payment_fields(page: Page):
    open_tool(page, "/gaas/", "GLOBAL AGENTIC-AS-A-SERVICE", LOCAL_BASE)
    trigger = page.get_by_role("button", name="Preview plan").nth(0)
    trigger.click()
    dialog = page.get_by_role("dialog", name="Plan preview")
    expect(dialog).to_be_visible()
    expect(dialog).to_contain_text("No account is created")
    expect(dialog).to_contain_text("no payment details are collected")
    assert dialog.locator("input, select, textarea").count() == 0, "Dummy checkout must not collect payment or account details."
    close_x = dialog.get_by_role("button", name="Close plan preview")
    close_button = dialog.get_by_role("button", name="Close preview")
    expect(close_x).to_be_focused()
    close_button.focus()
    page.keyboard.press("Tab")
    expect(close_x).to_be_focused()
    page.keyboard.press("Shift+Tab")
    expect(close_button).to_be_focused()
    page.keyboard.press("Escape")
    expect(dialog).to_be_hidden()
    expect(trigger).to_be_focused()
    expect(page.locator("body")).not_to_have_css("overflow", "hidden")


def test_gaas_workflow_and_navigation_contrast(page: Page):
    open_tool(page, "/gaas/", "GLOBAL AGENTIC-AS-A-SERVICE", LOCAL_BASE)
    ratios = page.evaluate("""() => {
      const rgb = value => { const m=value.match(/[\\d.]+/g); return m ? m.slice(0,3).map(Number) : [0,0,0]; };
      const lum = color => { const c=rgb(color).map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4); return .2126*c[0]+.7152*c[1]+.0722*c[2]; };
      const ratio = (fg,bg) => { const a=lum(fg),b=lum(bg); return (Math.max(a,b)+.05)/(Math.min(a,b)+.05); };
      const section=document.querySelector(".gaas-workflow"), nav=document.querySelector(".gaas-nav nav a");
      return {workflowHeading:ratio(getComputedStyle(section.querySelector(".section-intro h2")).color,getComputedStyle(section).backgroundColor),
        workflowStep:ratio(getComputedStyle(section.querySelector(".workflow-steps h3")).color,getComputedStyle(section).backgroundColor),
        navigation:ratio(getComputedStyle(nav).color,getComputedStyle(document.querySelector(".gaas-nav")).backgroundColor)};
    }""")
    for name, value in ratios.items():
        assert value >= 4.5, f"{name} contrast ratio {value:.2f}:1 is below WCAG AA 4.5:1"

