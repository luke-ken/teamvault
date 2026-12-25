# ADR-010: One host, Caddy in front of the SPA and the API

- **Date:** 2026-12-19
- **Status:** accepted (2026-12-23)

## Context
This decision is about the front door: which process answers the browser. It is not about
where the containers run (one instance, a container service, Kubernetes); that is ADR-011.
The question is the same on any of them.

The browser sends three kinds of requests: a page address such as `/login`, a file such as
`/assets/index-abc123.js`, and an API call such as `POST /api/auth/login`. Until now the
Vite dev server answered all three: it served the page and the files, and proxied `/api` to
the backend. That gave the browser one origin, so there is no CORS configuration anywhere
and the refresh cookie is `SameSite=Strict` (ADR-007). After `npm run build` there is no
dev server, only a folder of files. Something has to serve that folder, pass API calls to
the backend, and terminate TLS on the server later. The target is one small instance
running Docker Compose, and the address has to be a real domain with a certificate that
renews itself.

## Options considered
1. **Two origins: static files on a file host, the API on its own host, CORS between them.**
   Pros: the usual shape for a CDN in front of the page; the two parts are released and
   scaled apart. Cons: a CORS configuration with credentials to write, test and keep
   correct; the refresh cookie crosses sites, so `SameSite=Strict` has to be given up or the
   two hosts have to share a parent domain; two certificates and two deployments for one
   small application.
2. **Spring Boot serves the SPA from its own jar.** Pros: one process, one image, nothing in
   front. Cons: TLS, compression and cache headers land in the application; the frontend
   build becomes part of the backend build; every change to a button ships a new jar.
3. **nginx in front.** Pros: the most common reverse proxy, known everywhere. Cons: the
   certificate needs a second tool with its own renewal job and volume; more configuration
   for the same result.
4. **Caddy in front, in one image with the built SPA.** Pros: gets and renews the
   certificate itself once it is given a domain; the same image serves plain HTTP locally
   and HTTPS on the server through one variable; a short configuration file for the file
   server, the fallback and the proxy. Cons: less widely known than nginx; the page and its
   proxy are released together.

## Decision
Option 4. One image, `web`, holds Caddy, the Caddyfile and the built SPA. It answers every
request from the browser:

- `/api/*` goes to the backend over the compose network.
- Everything else is a file. A path that is not a file answers with `index.html`, so
  client-side routes survive a reload.
- Nothing else is proxied. `/actuator` and `/v3/api-docs` are not reachable from outside:
  the health probes are for Docker, and the API document is committed as
  `docs/openapi.yaml`.

The backend publishes no port. The site address comes from the environment, so the image
does not know whether it runs on a laptop or behind a domain. Cache and security headers
for the document are set in Caddy, because the backend only sets them on API answers.

## Trade-off (why this, what we give up)
We give up independent release and scaling of page and API: a new frontend build means a
new `web` container, and there is one of each. For a single instance that is no loss; with
a CDN or a second instance it would be, and then option 1 returns together with the CORS
and cookie work it needs. We accept a proxy that fewer people know than nginx, in exchange
for a certificate that needs no second tool. We accept that the Caddyfile is now part of
the security surface: a wrong matcher could expose the actuator, so the plan checks from
outside that it does not. And we accept that `/v3/api-docs` is no longer served to the
public, which narrows ADR-006: the document stays public through the repository, not
through the running server. Revisit when the page is served from a CDN, or when a second
backend instance needs a load balancer in front.
