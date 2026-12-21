/**
 * Customer-auth staging bootstrap.
 *
 * This deliberately fails closed until the separately reviewed OIDC/session
 * implementation and staging-only OAuth secrets are configured. It does not
 * authenticate users or grant product entitlements.
 */
export default {
  async fetch(request) {
    const url = new URL(request.url);

    if (request.method === "GET" && url.pathname === "/health") {
      return Response.json(
        { ok: true, service: "regtech-customer-auth-staging", auth_ready: false },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    return Response.json(
      {
        error: "customer_auth_not_configured",
        message: "Customer authentication is not enabled in this staging bootstrap."
      },
      {
        status: 503,
        headers: {
          "Cache-Control": "no-store",
          "X-Content-Type-Options": "nosniff"
        }
      }
    );
  }
};
