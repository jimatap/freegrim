# Security Policy

## Supported Versions

Security fixes are applied to the latest release on the `main` branch.

## Reporting a Vulnerability

Please **do not** open a public GitHub issue for security vulnerabilities.

Instead, report vulnerabilities privately using **GitHub Private Vulnerability Reporting** under the repository's **Security** tab (`Security -> Advisories -> Report a vulnerability`).

When reporting an issue, please include:
- A clear description of the vulnerability and its impact.
- Step-by-step reproduction instructions or a minimal proof of concept.
- Affected endpoints, files, or configuration flags, if known.

We aim to acknowledge reports within 72 hours and provide an initial assessment or remediation timeline within 7 days.

## Deployment Security Checklist

If you are self-hosting FreeGrim in production, make sure you:
- Set `GIN_MODE=release` and provide a unique random `JWT_SECRET` of at least 32 characters (e.g., `openssl rand -hex 32`).
- Serve the application behind HTTPS (TLS) so HSTS, secure OAuth redirects, and WebRTC voice/video work properly.
- Set `FRONTEND_URL` and `CORS_ORIGIN` to your exact public HTTPS origin.
- If enabling Patreon webhooks, always set `PATREON_WEBHOOK_SECRET` (the webhook endpoint fails closed without it).
- Never commit `.env` files, private keys, or credentials to version control.
