# Contact setup

## Public contact identity

The owner has selected `info@regtechnexusai.com` as the single primary public contact for RegTech Nexus AI.

Public website pages, mailto links, the security contact and user-facing delivery-error messages should use this address. Do not present `regtechnexusai@gmail.com` as an alternative public contact.

## Operational delivery routing

The central contact form is delivered through the existing email Worker. Its current source retains this internal fallback:

```js
env.SITE_EMAIL_TO || "regtechnexusai@gmail.com"
```

This is an internal delivery fallback, not the public contact identity. Do not remove or change it until the domain mailbox has been verified and the Worker environment has been configured and tested. The repository cannot confirm the current Cloudflare Worker environment value or whether the domain mailbox is receiving mail.

## Required verification before changing delivery routing

1. Confirm that `info@regtechnexusai.com` can both receive and send messages and is monitored by the responsible team.
2. Confirm the domain's email authentication and delivery configuration, including SPF, DKIM and DMARC.
3. Configure the Worker environment variable `SITE_EMAIL_TO` as `info@regtechnexusai.com` through the authorised Cloudflare control plane.
4. Submit a controlled test enquiry containing no confidential, personal, customer or transaction data.
5. Verify delivery, reply-to behaviour and operational monitoring before changing or removing the internal fallback.
6. Update the Worker tests to assert the verified delivery recipient only after the routing change is approved and tested.

Do not expose the internal fallback address in public pages or user-facing contact instructions.

The package includes the business office and phone details supplied for the public contact page. Validate the legal entity, registration information, governing law and retention wording before treating the legal pages as final policy documents.
