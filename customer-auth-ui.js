/* Customer sign-in UI — shared browser client. Auth origin remains environment-configured in this release. */
(() => {
  "use strict";
  const AUTH_ORIGIN = "https://auth-staging.regtechnexusai.com";
  const root = document.getElementById("customer-auth-control");
  if (!root) return;

  const styleId = "customer-auth-account-menu-style";
  if (!document.getElementById(styleId)) {
    const stylesheet = document.createElement("link");
    stylesheet.id = styleId;
    stylesheet.rel = "stylesheet";
    stylesheet.href = "/customer-auth-ui.css?v=20261228-csp2";
    document.head.appendChild(stylesheet);
  }

  const makeButton = (label, type = "button") => {
    const button = document.createElement("button");
    button.className = "customer-auth-button";
    button.type = type;
    button.textContent = label;
    return button;
  };

  const renderSignedOut = () => {
    root.replaceChildren();
    const login = document.createElement("a");
    login.className = "customer-auth-button";
    const allowedReturnPaths = ["/", "/icms-2026/", "/icms-2026/pro/", "/md-ceo-performance-calculator/", "/md-ceo-performance-calculator/pro/", "/finance-operations/", "/fintech-intelligence-hub/", "/alfiq/", "/gaas/", "/regulatory-gap-analyzer/", "/derivatives/calculators/commodity/", "/adgm/", "/regulatory-landscape/"];
    const requestedPath = window.location.pathname;
    const normalizedPath = requestedPath.endsWith("/") ? requestedPath : requestedPath + "/";
    const returnTo = allowedReturnPaths.includes(normalizedPath) ? normalizedPath : "/";
    login.href = AUTH_ORIGIN + "/auth/login?return_to=" + encodeURIComponent(returnTo);
    login.dataset.authLogin = "";
    login.textContent = "Log in";
    root.appendChild(login);
  };

  const renderSignedIn = email => {
    root.replaceChildren();
    const account = document.createElement("details");
    account.className = "customer-auth-account";

    const summary = document.createElement("summary");
    summary.className = "customer-auth-button";
    summary.setAttribute("aria-label", "Open account menu");
    summary.textContent = "My Account";

    const panel = document.createElement("div");
    panel.className = "customer-auth-account-panel";

    const identity = document.createElement("span");
    identity.className = "customer-auth-account-email";
    identity.textContent = email ? "Signed in as " + email : "You are signed in.";

    const logout = makeButton("Sign out");
    logout.dataset.authLogout = "";

    panel.append(identity, logout);
    account.append(summary, panel);
    root.appendChild(account);

    logout.addEventListener("click", async () => {
      logout.disabled = true;
      logout.textContent = "Signing out…";
      try {
        const csrfResponse = await fetch(AUTH_ORIGIN + "/api/csrf", {
          method: "GET", credentials: "include", headers: { "Accept": "application/json" }
        });
        if (!csrfResponse.ok) throw new Error("Could not obtain logout security token.");
        const csrf = await csrfResponse.json();
        if (!csrf || !csrf.csrf_token) throw new Error("Logout security token was not returned.");
        const response = await fetch(AUTH_ORIGIN + "/auth/logout", {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf.csrf_token }
        });
        if (!response.ok) throw new Error("Sign out failed.");
        renderSignedOut();
      } catch (error) {
        logout.disabled = false;
        logout.textContent = "Sign out";
        logout.title = error && error.message ? error.message : "Sign out failed";
      }
    });
  };

  fetch(AUTH_ORIGIN + "/api/me", {
    method: "GET", credentials: "include", headers: { "Accept": "application/json" }
  })
    .then(response => response.ok ? response.json() : null)
    .then(data => {
      if (data && data.authenticated === true) {
        const email = data.customer && typeof data.customer.email === "string" ? data.customer.email : "";
        renderSignedIn(email);
      } else {
        renderSignedOut();
      }
    })
    .catch(renderSignedOut);
})();
