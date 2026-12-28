/* Customer sign-in UI — staging authentication only. */
(() => {
  "use strict";
  const AUTH_ORIGIN = "https://auth-staging.regtechnexusai.com";
  const root = document.getElementById("customer-auth-control");
  if (!root) return;

  const styleId = "customer-auth-account-menu-style";
  if (!document.getElementById(styleId)) {
    const style = document.createElement("style");
    style.id = styleId;
    style.textContent = `
      #customer-auth-control { display:flex!important; align-items:center!important; justify-content:flex-end!important; gap:8px!important; flex:0 0 auto!important; min-width:0!important; margin-left:auto!important; position:relative!important; z-index:1001!important; }
      #customer-auth-control .customer-auth-button { display:inline-flex!important; align-items:center!important; justify-content:center!important; min-height:40px!important; padding:9px 13px!important; border:1px solid #b9d5e8!important; border-radius:10px!important; background:#f4faff!important; color:#075b9b!important; font:700 12px/1.2 Arial,sans-serif!important; text-decoration:none!important; white-space:nowrap!important; box-shadow:0 2px 0 rgba(9,86,168,.12)!important; }
      #customer-auth-control .customer-auth-account { position:relative!important; display:block!important; flex:0 0 auto!important; min-width:0!important; }
      #customer-auth-control .customer-auth-account > summary { list-style:none; cursor:pointer; }
      /* Keep the expanded account panel out of the header's flex layout on narrow screens. */
      #customer-auth-control .customer-auth-account-panel {
        position:absolute!important; top:calc(100% + 8px)!important; right:0!important; left:auto!important;
        z-index:2100!important; width:max-content!important;
        min-width:min(220px,calc(100vw - 32px))!important;
        max-width:calc(100vw - 32px)!important; box-sizing:border-box!important;
      }
      #customer-auth-control .customer-auth-account > summary::-webkit-details-marker { display:none; }
      #customer-auth-control .customer-auth-account[open] > summary { outline:2px solid rgba(9,86,168,.18); }
      #customer-auth-control .customer-auth-account-panel {
        position:absolute; z-index:1000; top:calc(100% + 8px); right:0;
        min-width:190px; max-width:min(280px, calc(100vw - 24px));
        padding:12px; border:1px solid #d5e2eb; border-radius:12px;
        background:#fff; color:#17334c; box-shadow:0 10px 28px rgba(16,32,59,.16);
      }
      #customer-auth-control .customer-auth-account-email {
        display:block; margin:0 0 10px; overflow-wrap:anywhere;
        color:#526779; font-size:12px; line-height:1.4;
      }
      /* A closed <details> menu must not leak its contents into the header row. */
      #customer-auth-control .customer-auth-account-panel {
        display:none!important; flex-direction:column!important; align-items:stretch!important; gap:8px!important;
      }
      #customer-auth-control .customer-auth-account[open] > .customer-auth-account-panel {
        display:flex!important;
      }
      #customer-auth-control .customer-auth-account-panel button.customer-auth-button[data-auth-logout] {
        display:flex!important; visibility:visible!important; opacity:1!important;
        align-items:center!important; justify-content:center!important;
        width:100%!important; height:44px!important; min-height:44px!important; max-height:44px!important; flex:0 0 44px!important; box-sizing:border-box!important;
        margin:0!important; padding:10px 14px!important;
        border:1px solid #b9d5e8!important; border-radius:9px!important;
        background:#f4faff!important; color:#075b9b!important;
        font:700 13px/1.2 Arial,sans-serif!important; text-align:center!important;
        white-space:nowrap!important; cursor:pointer!important;
      }
      #customer-auth-control .customer-auth-account-panel button.customer-auth-button[data-auth-logout]:hover {
        background:#e3f1fc!important; color:#064b80!important;
      }
      #customer-auth-control .customer-auth-account-panel button.customer-auth-button[data-auth-logout]:focus-visible {
        outline:3px solid rgba(9,86,168,.35)!important; outline-offset:2px!important;
      }
      #customer-auth-control .customer-auth-account-panel button.customer-auth-button[data-auth-logout]:disabled {
        opacity:.7!important; cursor:wait!important;
      }
      @media(max-width:650px) {
        /* Keep the mobile header in one readable row; the account panel drops below it. */
        body > header.rt-shell-header {
          display:flex!important; flex-wrap:nowrap!important; align-items:center!important;
          justify-content:space-between!important; gap:8px!important;
          min-height:68px!important; height:auto!important; overflow:visible!important;
        }
        body > header.rt-shell-header > .brand,
        body > header.rt-shell-header > a.brand {
          display:flex!important; flex:1 1 auto!important; min-width:0!important;
          max-width:none!important; margin:0!important;
        }
        body > header.rt-shell-header > .brand img,
        body > header.rt-shell-header > a.brand img {
          width:auto!important; max-width:min(154px,38vw)!important;
          max-height:48px!important; height:auto!important;
        }
        #customer-auth-control {
          flex:0 0 auto!important; width:auto!important; max-width:none!important;
          min-width:0!important; margin:0 2px 0 auto!important; position:relative!important;
        }
        #customer-auth-control .customer-auth-button {
          min-height:40px!important; padding:9px 10px!important; font-size:12px!important;
        }
        #customer-auth-control .customer-auth-account > summary {
          min-height:40px!important; padding:9px 10px!important; font-size:12px!important;
        }
        body > header.rt-shell-header > button.rt-shell-menu,
        body > header.rt-shell-header > button.menu {
          display:inline-flex!important; flex:0 0 42px!important;
          width:42px!important; min-width:42px!important; min-height:42px!important;
          margin:0!important; align-items:center!important; justify-content:center!important;
        }
        #customer-auth-control .customer-auth-account-panel {
          position:absolute!important; top:calc(100% + 10px)!important;
          right:0!important; left:auto!important; width:min(280px,calc(100vw - 24px))!important;
          min-width:0!important; max-width:calc(100vw - 24px)!important;
          z-index:2147483000!important; white-space:normal!important;
        }
        #customer-auth-control .customer-auth-account:not([open]) > .customer-auth-account-panel {
          display:none!important; visibility:hidden!important;
        }
        #customer-auth-control .customer-auth-account[open] > .customer-auth-account-panel {
          display:flex!important; visibility:visible!important;
        }
      }
    `;
    document.head.appendChild(style);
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
    const allowedReturnPaths = ["/", "/icms-2026/", "/icms-2026/pro/", "/md-ceo-performance-calculator/", "/md-ceo-performance-calculator/pro/", "/finance-operations/", "/fintech-intelligence-hub/", "/alfiq/", "/derivatives/calculators/commodity/"];
    const returnTo = allowedReturnPaths.includes(window.location.pathname) ? window.location.pathname : "/";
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
