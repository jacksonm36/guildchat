# External proxy configuration

You already run a reverse proxy. Route traffic to host ports:

| Public | Upstream | Notes |
|--------|----------|-------|
| `https://yourdomain.com/*` | `127.0.0.1:3000` | Forward `X-Forwarded-For`, `X-Forwarded-Proto`, `Host` |
| `wss://yourdomain.com/gateway` | `127.0.0.1:4000` | WebSocket upgrade; long idle timeout |
| LiveKit WSS | `127.0.0.1:7880` | Often on a separate TLS port (e.g. `:7443`) |
| LiveKit media | host UDP 50000–50100 | Cannot proxy through HTTP |

## VM deploy (Traefik)

Native deploy uses **Traefik** with self-signed TLS. Config lives in:

- `infrastructure/traefik/traefik.yml` — entry points (`:443`, `:7443`)
- `infrastructure/traefik/dynamic/guildchat.yml` — routes to web, gateway, LiveKit

Applied automatically by `scripts/setup-https.sh` during `bash scripts/deploy.sh guildchat`.

## TLS

- TLS 1.3 preferred
- HSTS: `max-age=31536000; includeSubDomains`

## Environment

```
NEXTAUTH_URL=https://yourdomain.com
GATEWAY_PUBLIC_URL=wss://yourdomain.com/gateway
```

## Traefik example (file provider snippet)

```yaml
http:
  routers:
    gateway:
      rule: "PathPrefix(`/gateway`)"
      entryPoints: [websecure]
      service: gateway
      priority: 100
      tls: {}
    web:
      rule: "PathPrefix(`/`)"
      entryPoints: [websecure]
      service: web
      priority: 1
      tls: {}
  services:
    gateway:
      loadBalancer:
        servers:
          - url: "http://127.0.0.1:4000"
    web:
      loadBalancer:
        servers:
          - url: "http://127.0.0.1:3000"
```

## Nginx example (WebSocket)

```nginx
location /gateway {
    proxy_pass http://127.0.0.1:4000;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header Host $host;
    proxy_read_timeout 86400;
}
```
