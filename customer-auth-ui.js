/* Customer sign-in UI — staging authentication only. */
(() => {
  "use strict";
  const AUTH_ORIGIN = "https://auth-staging.regtechnexusai.com";
  const root = document.getElementById("customer-auth-control");
  if (!root) return;

  const renderSignedOut = () => {
    root.innerHTML = '<a class="customer-auth-button" data-auth-login href="' + AUTH_ORIGIN + '/auth/login">Customer sign in</a>';
  };

  const renderSignedIn = email => {
    root.innerHTML = '<span class="customer-auth-status" title="' + String(email).replace(/[&<>"']/g, "") + '">Signed in: ' + String(email).replace(/[&<>"']/g, "") + '</span><button class="customer-auth-button" type="button" data-auth-logout>Sign out</button>';
    const button = root.querySelector("[data-auth-logout]");
    button.addEventListener("click", async () => {
      button.disabled = true;
      button.textContent = "Signing out…";
      try {
        const csrfResponse = await fetch(AUTH_ORIGIN + "/api/csrf", { method: "GET", credentials: "include", headers: { "Accept": "application/json" } });
        if (!csrfResponse.ok) throw new Error("Could not obtain logout security token.");
        const csrf = await csrfResponse.json();
        const response = await fetch(AUTH_ORIGIN + "/auth/logout", {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf.csrf_token }
        });
        if (!response.ok) throw new Error("Sign out failed.");
        renderSignedOut();
      } catch (error) {
        button.disabled = false;
        button.textContent = "Sign out";
        button.title = error.message || "Sign out failed";
      }
    });
  };

  fetch(AUTH_ORIGIN + "/api/me", { method: "GET", credentials: "include", headers: { "Accept": "application/json" } })
    .then(response => response.ok ? response.json() : null)
    .then(data => {
      if (data && data.authenticated && data.customer && data.customer.email) renderSignedIn(data.customer.email);
      else renderSignedOut();
    })
    .catch(renderSignedOut);
})();
