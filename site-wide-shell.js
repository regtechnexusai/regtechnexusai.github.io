/* RegTech Nexus AI shared site shell.
   Additive presentation/navigation repair only: preserve page content and tools. */
(function () {
  "use strict";
  /* Load the current shared action-button skin on every page using this shell. */
  if (!document.querySelector('link[data-rt-glossy-actions]')) {
    var glossyActions = document.createElement("link");
    glossyActions.rel = "stylesheet";
    glossyActions.href = "/site-wide-shell.css?v=20261228-marble-glass3";
    glossyActions.setAttribute("data-rt-glossy-actions", "true");
    document.head.appendChild(glossyActions);
  }

  /* Assign a page-wide unique gemstone palette to every actionable control.
     This is presentation metadata only; no handlers, destinations or values change. */
  (function assignMarblePalettes() {
    var palettes = [
      ["#F6B7D2","#B6C8F4","#E6B7F0","#F4D59A"],["#A9E8F4","#77BCEB","#D6C5F5","#F4BFD5"],
      ["#F7D99A","#F2B6C9","#B6D9F2","#B9E7CF"],["#B6E6D3","#79C9C1","#C5B8F0","#F3D1A4"],
      ["#E9B8F2","#B8D4F5","#F4C5B2","#BDE9E2"],["#F4C5A0","#E9AFC8","#B5D7F4","#C9B8EF"],
      ["#B6D8F3","#A8E3D4","#F4D29B","#EAB8DB"],["#D8C1F5","#F3C2D2","#B8E3F1","#BFE6C2"],
      ["#F4D7A0","#B9DDF4","#E7B9E7","#A9E3D7"],["#B8E5E8","#B8C8F4","#F2B9C9","#F5D39B"],
      ["#F3B7A9","#F4D58F","#B8DFF1","#C6B8EF"],["#B7E5C5","#B7D9F4","#F2C2E1","#F4D29A"],
      ["#D9B7F1","#B5E5E0","#F5C4A8","#B8D4F4"],["#F5D39C","#C7B8EF","#A9DFF0","#EFB9CE"],
      ["#B7D9F4","#F0B7D5","#C4E9C7","#F5D59B"],["#EAB9D0","#B6E1F2","#D3C0F2","#B7E5C7"],
      ["#F5C79A","#B9E4D5","#B8CFF2","#E7B9E8"],["#B5E6E8","#EFC1A6","#D3BDF1","#C2E7B9"],
      ["#DCC0F4","#B7D9F3","#F5D09A","#F0BBD0"],["#B9E6CF","#F3C4D9","#B9D6F3","#F3D69B"]
    ];
    var selector = 'button, input[type="submit"], input[type="button"], input[type="reset"], a.btn, a.button, a.button-link, a.nav-cta, a.cta-button, a[role="button"], a[class*="btn"], a[class*="cta"], a[class*="button"], [role="button"], .article-links > a, a.source-link, .btn, .button, .primary-button, .secondary-button, .action-button, .rt-shell-nav > a, .hub-nav nav > a, .nav nav > a, .nav-links > a, .hero-actions > a, .hero-actions > button, .actions > a, .actions > button, .button-row > a, .button-row > button';
    function apply() {
      var items = document.querySelectorAll(selector);
      Array.prototype.forEach.call(items, function (el, index) {
        var p = palettes[index % palettes.length];
        el.style.setProperty("--rt-marble-a", p[0]);
        el.style.setProperty("--rt-marble-b", p[1]);
        el.style.setProperty("--rt-marble-c", p[2]);
        el.style.setProperty("--rt-marble-d", p[3]);
        el.setAttribute("data-rt-marble-index", String(index % palettes.length));
      });
    }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", apply, { once: true });
    else apply();
    if (window.MutationObserver && document.documentElement) {
      var observer = new MutationObserver(function () { apply(); });
      observer.observe(document.documentElement, { childList: true, subtree: true });
    }
  })();

  var path = window.location.pathname.replace(/\/+$/, "") || "/";
  // Load shared GA4 event instrumentation on every page, including the homepage.
  if (!document.querySelector("script[data-rt-ga4-events]")) {
    var ga4Events = document.createElement("script");
    ga4Events.src = "/ga4-events.js?v=20261027-v1";
    ga4Events.defer = true;
    ga4Events.setAttribute("data-rt-ga4-events", "true");
    document.head.appendChild(ga4Events);
  }
  if (path === "/" || path === "/index.html") return;

  function make(tag, attrs, html) {
    var el = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (key) { el.setAttribute(key, attrs[key]); });
    if (html !== undefined) el.innerHTML = html;
    return el;
  }

  function addStandardHeader() {
    var header = document.querySelector("body > header");
    if (!header) {
      header = make("header", { "class": "nav rt-shell-header", "aria-label": "RegTech Nexus AI site navigation" });
      header.appendChild(make("a", { "class": "brand", "href": "/", "aria-label": "RegTech Nexus AI home" },
        '<picture><source srcset="/regtech-nexus-ai-logo-2026.webp" type="image/webp"><img class="brand-logo" src="/regtech-nexus-ai-logo-2026.png" alt="RegTech Nexus AI" width="190" height="62"></picture>'));
      var menu = make("button", { "class": "menu rt-shell-menu", "type": "button", "aria-label": "Open menu", "aria-expanded": "false", "aria-controls": "rt-main-nav" }, "☰");
      header.appendChild(menu);
      header.appendChild(make("nav", { "id": "rt-main-nav", "class": "rt-shell-nav", "aria-label": "Main navigation" }, standardNav()));
      document.body.insertBefore(header, document.body.firstChild);
    } else {
      header.classList.add("rt-shell-header");
      var nav = header.querySelector("nav");
      if (!nav) {
        nav = make("nav", { "id": "rt-main-nav", "class": "rt-shell-nav", "aria-label": "Main navigation" }, standardNav());
        var cta = header.querySelector(".nav-cta");
        if (cta && cta.parentElement === header) header.insertBefore(nav, cta);
        else header.appendChild(nav);
      }
      nav.classList.add("rt-shell-nav");
      if (!nav.id) nav.id = "rt-main-nav";
      var menuButton = header.querySelector("button.menu, button[aria-controls]");
      if (!menuButton) {
        menuButton = make("button", { "class": "menu rt-shell-menu", "type": "button", "aria-label": "Open menu", "aria-expanded": "false", "aria-controls": nav.id }, "☰");
        nav.parentElement.insertBefore(menuButton, nav);
      }
      menuButton.classList.add("rt-shell-menu");
      menuButton.setAttribute("aria-controls", nav.id);
      if (!menuButton.getAttribute("aria-expanded")) menuButton.setAttribute("aria-expanded", "false");
      if (!menuButton.getAttribute("aria-label")) menuButton.setAttribute("aria-label", "Open menu");
      if (!header.querySelector("img")) {
        header.insertBefore(make("a", { "class": "brand rt-shell-brand", "href": "/", "aria-label": "RegTech Nexus AI home" },
          '<picture><source srcset="/regtech-nexus-ai-logo-2026.webp" type="image/webp"><img class="brand-logo" src="/regtech-nexus-ai-logo-2026.png" alt="RegTech Nexus AI" width="190" height="62"></picture>'), header.firstChild);
      }
    }
  }

  function standardNav() {
    return '<span class="nav-menu-heading">Explore</span>' +
      '<a href="/">Home</a><a href="/#work">What we do</a><a href="/#solutions">Solutions</a>' +
      '<a href="/fintech-intelligence-hub/">FinTech Intelligence Hub</a>' +
      '<a href="/creations/">Digital Creations</a>' +
      '<a href="/global-financial-systems.html">Regulatory Signal Labs &amp; Readiness</a>' +
      '<a href="/international-regulatory-calculators.html">Regulatory Calculators</a>' +
      '<a href="/regulatory-gap-analyzer/">Policy Gap Analyzer</a><a href="/insights.html">Insights</a>' +
      '<a href="/explainable-ai.html">Explainable AI</a>' +
      '<span class="nav-menu-heading">Student learning</span><a href="/student/">Student Knowledge Hub</a>' +
      '<span class="nav-menu-heading">Tools &amp; utilities</span><a href="/sanctions-screening/">Official sanctions resources</a><a href="/alfiq-check/">AI &amp; Vendor Risk Readiness Check</a>' +
      '<span class="nav-menu-heading">Institutional governance</span>' +
      '<a href="/engagement-policy/">Engagement Policy</a><a href="/trust/">Trust &amp; Verification</a><a href="/vendor-due-diligence/">Vendor Due Diligence</a>' +
      '<a href="/contact.html">Contact</a>' +
      '<a href="https://chatgpt.com/g/g-6a09920b01348191b9b1628b69367d9b-regtech-nexus-ai" target="_blank" rel="noopener noreferrer">AI Assistant ↗</a>';
  }

  function addStandardFooter() {
    var footer = document.querySelector("footer");
    if (!footer) {
      footer = make("footer", { "class": "rt-shell-footer", "aria-label": "RegTech Nexus AI site footer" },
        '<div class="rt-shell-footer-brand"><a href="/" aria-label="RegTech Nexus AI home"><picture><source srcset="/regtech-nexus-ai-logo-2026.webp" type="image/webp"><img src="/regtech-nexus-ai-logo-2026.png" alt="RegTech Nexus AI" loading="lazy" decoding="async" width="230" height="70"></picture></a>' +
        '<p>Audit · Regulatory Intelligence · Compliance · Risk · Technology</p></div>' +
        '<div><b>Solutions</b><a href="/tradeguard/">TradeGuard</a><a href="/icms-2026/">ICMS Toolkit</a>' +
        '<a href="/payscale-2026/">PayScale 2026 Calculator</a><a href="/regulatory-gap-analyzer/">Policy Gap Analyzer</a>' +
        '<a href="/derivatives/">Derivatives Risk &amp; Compliance</a><a href="/global-financial-systems.html">International Readiness Tools</a></div>' +
        '<div><b>Expertise</b><a href="/#capabilities">Audit &amp; Regulatory Intelligence</a><a href="/#capabilities">Compliance &amp; Financial Crime</a>' +
        '<a href="/#capabilities">Risk &amp; Governance</a><a href="/explainable-ai.html">Responsible AI</a></div>' +
        '<div><b>Knowledge</b><a href="/insights.html">Research &amp; Insights</a><a href="/blog.html">Blog</a>' +
        '<a href="/regulatory-explainers.html">Regulatory Explainers</a><a href="/frameworks-toolkit.html">Frameworks &amp; Toolkits</a>' +
        '<a href="/publications.html">Publications</a><a href="/bank-use-review.html">Bank-use review</a><a href="/student/">Student Knowledge Hub</a><a href="/creations/">Digital Creations</a></div>' +
        '<div><b>Connect</b><a href="https://www.linkedin.com/company/regtech-nexus-ai/" target="_blank" rel="noopener noreferrer">LinkedIn ↗</a>' +
        '<a href="https://www.facebook.com/regtechnexusai" target="_blank" rel="noopener noreferrer">Facebook ↗</a>' +
        '<a href="https://youtube.com/@regtechnexusai" target="_blank" rel="noopener noreferrer">YouTube ↗</a>' +
        '<a href="/contact.html">Contact</a><a href="/visitor-feedback.html">Visitor Feedback</a></div>' +
        '<p class="footer-note rt-shell-footer-note">Research and digital tools support professional analysis. They do not provide legal advice, regulatory approval or an automatic compliance determination. Review findings against evidence and applicable requirements.</p>' +
        '<div class="legal rt-shell-legal"><span>© 2027 RegTech Nexus AI</span><a href="/privacy.html">Privacy</a><a href="/terms.html">Terms</a><a href="/contact.html">Contact</a><a href="/#about">Responsible use</a></div>');
      document.body.appendChild(footer);
    } else {
      footer.classList.add("rt-shell-existing-footer");
    }
  }

  function normalizeFooterCopyright() {
    document.querySelectorAll("footer").forEach(function (footer) {
      var walker = document.createTreeWalker(footer, NodeFilter.SHOW_TEXT);
      var node;
      while ((node = walker.nextNode())) {
        node.nodeValue = node.nodeValue.replace(/©\s*2026\s+RegTech Nexus AI/g, "© 2027 RegTech Nexus AI");
      }
    });
  }

  function ensureTrustLinks() {
    var footer = document.querySelector("footer");
    if (!footer || footer.querySelector(".rt-trust-links")) return;
    // Custom page footers may already contain all three governance links.
    // Do not append a second, detached governance block beneath those footers.
    var hasCompleteGovernanceLinks = [
      "/engagement-policy/", "/trust/", "/vendor-due-diligence/"
    ].every(function (href) {
      return !!footer.querySelector('a[href="' + href + '"]');
    });
    if (hasCompleteGovernanceLinks) return;
    var group = make("div", { "class": "rt-trust-links", "aria-label": "Institutional governance links" },
      '<b>Institutional governance</b>' +
      '<a href="/engagement-policy/">Engagement Policy</a>' +
      '<a href="/trust/">Trust &amp; Verification</a>' +
      '<a href="/vendor-due-diligence/">Vendor Due Diligence</a>');
    var legal = footer.querySelector(".legal, .rt-shell-legal");
    var note = footer.querySelector(".footer-note, .rt-shell-footer-note");
    if (legal) footer.insertBefore(group, legal);
    else if (note) footer.insertBefore(group, note.nextSibling);
    else footer.appendChild(group);
  }

  function ensureTrustNavLinks() {
    var nav = document.querySelector("body > header nav");
    if (!nav) return;
    [
      ["/engagement-policy/", "Engagement Policy"],
      ["/trust/", "Trust & Verification"],
      ["/vendor-due-diligence/", "Vendor Due Diligence"]
    ].forEach(function (item) {
      if (!nav.querySelector('a[href="' + item[0] + '"]')) {
        nav.appendChild(make("a", { "href": item[0] }, item[1]));
      }
    });
  }

  function normalizeShellLinks() {
    var rootRoutes = [
      "index.html", "contact.html", "visitor-feedback.html", "privacy.html", "terms.html",
      "global-financial-systems.html", "international-regulatory-calculators.html", "insights.html",
      "blog.html", "regulatory-explainers.html", "frameworks-toolkit.html", "publications.html",
      "bank-use-review.html", "explainable-ai.html", "agentic-ai-governance.html", "ai-ready-banking.html",
      "ai-banking-playbook.html", "tbml-over-invoicing.html", "fintech-intelligence-hub/",
      "case-studies/", "tradeguard/", "icms-2026/", "payscale-2026/", "regulatory-gap-analyzer/",
      "derivatives/", "student/", "sanctions-screening/", "alfiq-check/"
    ];
    document.querySelectorAll("header a[href], footer a[href]").forEach(function (link) {
      var href = link.getAttribute("href") || "";
      if (!href || href.charAt(0) === "/" || href.charAt(0) === "#" || /^[a-z][a-z0-9+.-]*:/i.test(href)) return;
      var pathOnly = href.split(/[?#]/)[0];
      if (rootRoutes.indexOf(pathOnly) !== -1) link.setAttribute("href", "/" + href);
    });
  }

  function ensurePublicEmailFooter() {
    var footer = document.querySelector("footer");
    if (!footer || footer.querySelector('a[href="mailto:info@regtechnexusai.com"]')) return;
    var connect = Array.prototype.slice.call(footer.children).find(function (child) {
      var heading = child.querySelector && child.querySelector("b, strong");
      return heading && heading.textContent.trim().toLowerCase() === "connect";
    });
    if (connect) {
      connect.appendChild(make("a", { href: "mailto:info@regtechnexusai.com", "aria-label": "Email RegTech Nexus AI" }, "Email: info@regtechnexusai.com"));
      return;
    }
    var group = make("div", { "class": "rt-public-email", "aria-label": "Email contact" },
      '<b>Email</b><a href="mailto:info@regtechnexusai.com">info@regtechnexusai.com</a>');
    var legal = footer.querySelector(".legal, .rt-shell-legal");
    if (legal) footer.insertBefore(group, legal);
    else footer.appendChild(group);
  }

  function ensureCentralContactLinks() {
    var nav = document.querySelector("body > header nav");
    if (nav && !nav.querySelector('a[href="/contact.html"], a[href="contact.html"], a[href$="/contact.html"]')) {
      nav.appendChild(make("a", { href: "/contact.html", "data-rt-central-contact": "true" }, "Contact"));
    }
    var footer = document.querySelector("body > footer");
    if (footer && !footer.querySelector('a[href="/contact.html"], a[href="contact.html"], a[href$="/contact.html"]')) {
      var connect = Array.prototype.slice.call(footer.children).find(function (child) {
        var heading = child.querySelector && child.querySelector("b, strong");
        return heading && heading.textContent.trim().toLowerCase() === "connect";
      });
      var target = connect || footer;
      target.appendChild(make("a", { href: "/contact.html", "data-rt-central-contact": "true" }, "Contact RegTech Nexus AI"));
    }
  }

  function bindMenu() {
    var header = document.querySelector("body > header.rt-shell-header");
    if (!header) return;
    var button = header.querySelector("button.rt-shell-menu");
    var nav = header.querySelector("nav.rt-shell-nav");
    if (!button || !nav || button.getAttribute("data-rt-bound") === "true") return;
    button.setAttribute("data-rt-bound", "true");
    function clearDesktopPanel() {
      ["position","top","right","left","bottom","width","max-width","max-height","overflow-x","overflow-y","box-sizing","margin","padding","border","border-radius","background","box-shadow","z-index","display","flex-direction","align-items","gap"].forEach(function (name) {
        nav.style.removeProperty(name);
      });
    }
    function close() {
      nav.classList.remove("is-open");
      clearDesktopPanel();
      button.setAttribute("aria-expanded", "false");
      button.setAttribute("aria-label", "Open menu");
    }
    button.addEventListener("click", function (event) {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      var open = !nav.classList.contains("is-open");
      nav.classList.toggle("is-open", open);
      if (open && window.matchMedia("(min-width: 651px)").matches) {
        nav.style.setProperty("position", "fixed", "important");
        nav.style.setProperty("top", "88px", "important");
        nav.style.setProperty("right", "24px", "important");
        nav.style.setProperty("left", "auto", "important");
        nav.style.setProperty("bottom", "auto", "important");
        nav.style.setProperty("width", "min(440px, calc(100vw - 48px))", "important");
        nav.style.setProperty("max-width", "440px", "important");
        nav.style.setProperty("max-height", "calc(100vh - 112px)", "important");
        nav.style.setProperty("overflow-x", "hidden", "important");
        nav.style.setProperty("overflow-y", "auto", "important");
        nav.style.setProperty("box-sizing", "border-box", "important");
        nav.style.setProperty("margin", "0", "important");
        nav.style.setProperty("padding", "18px", "important");
        nav.style.setProperty("border", "1px solid #dce7ed", "important");
        nav.style.setProperty("border-radius", "16px", "important");
        nav.style.setProperty("background", "#ffffff", "important");
        nav.style.setProperty("box-shadow", "0 18px 48px rgba(16,43,73,.18)", "important");
        nav.style.setProperty("z-index", "2000", "important");
        nav.style.setProperty("display", "flex", "important");
        nav.style.setProperty("flex-direction", "column", "important");
        nav.style.setProperty("align-items", "stretch", "important");
        nav.style.setProperty("gap", "6px", "important");
      } else if (!open) {
        clearDesktopPanel();
      }
      button.setAttribute("aria-expanded", open ? "true" : "false");
      button.setAttribute("aria-label", open ? "Close menu" : "Open menu");
    }, true);
    nav.addEventListener("click", function (event) {
      if (event.target && event.target.closest && event.target.closest("a")) close();
    });
    document.addEventListener("click", function (event) {
      if (!header.contains(event.target)) close();
    });
    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape") close();
    });
  }

  function ensureCustomerAuthControl() {
    var header = document.querySelector("body > header.rt-shell-header");
    if (!header) return;
    var control = document.querySelector("#customer-auth-control");
    if (!control) {
      control = make("div", { id: "customer-auth-control", class: "customer-auth-control", "aria-live": "polite", "aria-label": "Customer account" });
    }
    var menuButton = header.querySelector("button.rt-shell-menu, button.menu, button[aria-controls]");
    if (menuButton) {
      header.insertBefore(control, menuButton);
      menuButton.style.setProperty("margin-left", "0", "important");
    }
    else header.appendChild(control);
    control.classList.add("rt-header-account-control");
    ["display","width","max-width","min-width","margin","padding","justify-content","align-items","flex","box-sizing","border-bottom"].forEach(function (name) {
      control.style.removeProperty(name);
    });
    control.style.setProperty("display", "flex", "important");
    control.style.setProperty("width", "auto", "important");
    control.style.setProperty("max-width", "none", "important");
    control.style.setProperty("min-width", "0", "important");
    control.style.setProperty("margin", "0 12px 0 auto", "important");
    control.style.setProperty("padding", "0", "important");
    control.style.setProperty("justify-content", "flex-end", "important");
    control.style.setProperty("align-items", "center", "important");
    control.style.setProperty("flex", "0 0 auto", "important");
    control.style.setProperty("box-sizing", "border-box", "important");
    var accountButton = control.querySelector(".customer-auth-button");
    if (accountButton) accountButton.style.setProperty("margin-left", "0", "important");
    var accountPanel = control.querySelector(".customer-auth-account-panel");
    if (accountPanel) {
      accountPanel.style.setProperty("left", "auto", "important");
      accountPanel.style.setProperty("right", "0", "important");
    }
    var nav = header.querySelector("nav.rt-shell-nav, nav");
    if (nav) {
      var oldAccount = nav.querySelector("#customer-auth-control");
      if (oldAccount && oldAccount !== control) oldAccount.remove();
    }
    var emptyAccountBars = document.querySelectorAll(".account-bar");
    Array.prototype.forEach.call(emptyAccountBars, function (bar) {
      if (!bar.querySelector("#customer-auth-control") && !bar.textContent.trim()) bar.remove();
    });
    if (!document.querySelector('script[data-rt-customer-auth-ui]')) {
      var authScript = document.createElement("script");
      authScript.src = "/customer-auth-ui.js?v=20261231-regulatory-return-v3";
      authScript.defer = true;
      authScript.setAttribute("data-rt-customer-auth-ui", "true");
      document.body.appendChild(authScript);
    }
  }

  function addBackHome() {
    if (document.querySelector(".rt-back-home")) return;
    var a = make("a", { "class": "rt-back-home", "href": "/", "aria-label": "Back to RegTech Nexus AI homepage" },
      '<span aria-hidden="true">←</span><span>Back to Home</span>');
    document.body.appendChild(a);
  }

  function ensureShellStyles() {
    var latest = document.querySelector('link[data-rt-shell-latest="true"]');
    if (latest) {
      latest.setAttribute("href", "/site-wide-shell.css?v=20261228-marble-glass3");
      return;
    }
    var links = document.querySelectorAll('link[rel="stylesheet"]');
    for (var i = 0; i < links.length; i++) {
      if (/\/site-wide-shell\.css(?:\?|$)/.test(links[i].getAttribute("href") || "")) {
        links[i].setAttribute("href", "/site-wide-shell.css?v=20261228-marble-glass3");
        links[i].setAttribute("data-rt-shell-latest", "true");
        return;
      }
    }
    document.head.appendChild(make("link", { "rel": "stylesheet", "href": "/site-wide-shell.css?v=20261228-marble-glass3", "data-rt-shell-latest": "true" }));
  }

  function init() {
    if (!document.body) return;
    ensureShellStyles();
    addStandardHeader();
    ensureCustomerAuthControl();
    addStandardFooter();
    normalizeFooterCopyright();
    ensureTrustNavLinks();
    ensureCentralContactLinks();
    ensurePublicEmailFooter();
    ensureTrustLinks();
    normalizeShellLinks();
    bindMenu();
    addBackHome();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();