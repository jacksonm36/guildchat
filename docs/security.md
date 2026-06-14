# Security model

## Layers

1. **TLS 1.3** — terminate at your external proxy; WSS for gateway
2. **At-rest** — encrypt VPS disks (LUKS); never store plaintext passwords
3. **E2E** — DMs encrypted client-side (Phase 2); server stores ciphertext only

## Passwords

- Argon2id via `@repo/server`
- Minimum 12 characters at registration
- Never log or expose `password_hash`

## Sessions

- JWT sessions via Auth.js
- Cookies: HttpOnly, Secure (production), SameSite=Strict
- Rotate `AUTH_SECRET` on compromise — invalidates all sessions

## Threat mitigations

| Threat | Mitigation |
|--------|------------|
| DB dump | Argon2id hashes; E2E ciphertext for DMs |
| XSS | CSP headers; DOMPurify before markdown render (Phase 2) |
| Brute force | Rate limiting (Phase 1) |
| MITM | TLS everywhere |

## E2E tradeoffs

E2E channels: no server-side search, bots cannot read content, moderation is metadata-only.

## Key recovery

Users should configure encrypted key backup (Phase 6). Lost keys = lost E2E messages.
