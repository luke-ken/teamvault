# Feature plan: images and the compose stack

Two images and one compose file, so that `docker compose up --build` starts the whole
application: Postgres, the backend, and Caddy serving the SPA and proxying `/api`. The same
two images are what the pipeline pushes and the server pulls later. Decision and trade-off
in `../adr/010-one-host-caddy-in-front.md`; this file is the build order. Method as in the
other plans: inventory, forks settled before the first line, bottom-up, a check with each
step.

**Status:** accepted 2026-12-19. No code yet.

## Inventory

- Backend today: Spring Boot 4.1.2, Java 21 in the `pom.xml`, Maven wrapper 3.3.4 in
  `only-script` mode (Maven 3.10.0). `spring-javaformat:validate` runs in the `validate`
  phase, so every build checks the format. Tests need a Docker daemon (Testcontainers).
- Backend configuration, all of it readable from the environment:
  - No datasource URL in `application.yaml`. Locally `spring-boot-docker-compose` starts
    `backend/compose.yaml` and injects the connection. A container gets
    `SPRING_DATASOURCE_URL`, `SPRING_DATASOURCE_USERNAME`, `SPRING_DATASOURCE_PASSWORD`.
  - `TEAMVAULT_JWT_SECRET`: empty default, the app refuses to boot without 32 characters.
  - `teamvault.storage.dir`: `./data/blobs`, relative to the working directory.
  - `teamvault.jwt.refresh-cookie-secure`: `true` everywhere but the `dev` profile.
  - Swagger UI is on under `dev` only. `/v3/api-docs` is public in every profile.
  - Actuator exposes `health` only, with the probe pair `/actuator/health/liveness` and
    `/actuator/health/readiness`, details hidden.
- The backend reads neither the client address nor the request scheme today (no
  `getRemoteAddr`, no forwarded headers), so nothing depends on proxy headers yet.
- Flyway runs `V1` to `V3` on every start. `V2__seed.sql` is the dev seed: two companies and
  two users with a password that is printed in the README.
- Frontend today: `npm run build` is `tsc -b && vite build` and writes `dist/` with hashed
  files under `assets/`, plus `index.html` and `favicon.svg`. The API client calls
  `window.location.origin`, so the build needs no URL and no build argument. The generated
  `schema.d.ts` is committed, so the build does not need `docs/openapi.yaml`.
- Routes are client-side (react-router): `/login` must answer with `index.html`.
- Cookie: `refresh_token`, `HttpOnly; Secure; SameSite=Strict; Path=/api/auth`.
- Repo today: no `Dockerfile`, no `.dockerignore`, `backend/compose.yaml` with Postgres 18
  only, the root `.gitignore` already ignores `.env`, `.github/dependabot.yml` exists.
- Local toolchain: Docker 29, Node 24, JDK 26 on the host. The image pins Java 21, which
  is what the `pom.xml` targets.
- Checked against the images on 2026-12-19:
  - `eclipse-temurin:21-jdk` and `21-jre`: Java 21.0.13 on Ubuntu 26.04, both carry `curl`,
    both run as root unless told otherwise.
  - `node:24-alpine`: Node 24.24. `caddy:2-alpine`: Caddy 2.11.9, runs as root, has `wget`.
  - `postgres:18`: 18.6, the volume is `/var/lib/postgresql` and the data directory
    `/var/lib/postgresql/18/docker`. The older mount point `/var/lib/postgresql/data` would
    leave the data outside the volume.
  - The packaged jar holds neither devtools nor `spring-boot-docker-compose`, and lists
    four layers: `dependencies`, `spring-boot-loader`, `snapshot-dependencies`,
    `application`.
  - Extract command: `java -Djarmode=tools -jar app.jar extract --layers --destination dir`.
- Not in this plan: the pipeline (Session 13), the server, the domain and TLS (Session 14),
  Playwright against the stack (Session 9), image scanning.

## Design forks, settled

1. **One origin, Caddy in front (ADR-010).** One image `web` holds Caddy, the built SPA and
   the Caddyfile. It serves the files and proxies `/api/*` to the backend. The browser
   knows one host, so there is still no CORS configuration, and the refresh cookie keeps
   `SameSite=Strict`. Given up: frontend and backend cannot be scaled or released apart
   through different hosts. Against nginx: Caddy gets and renews the certificate itself,
   which the deploy needs.
2. **Only `/api/*` is proxied.** `/actuator` and `/v3/api-docs` are not reachable from
   outside. The health probes are for Docker, inside the network. The document is in the
   repo as `docs/openapi.yaml`.
3. **The backend publishes no port.** Only `web` does, on `8081`. Ports 8080, 5173 and 5432
   stay free, so the stack and the dev setup can run side by side. One thing to know: both
   live on the host `localhost`, cookies ignore the port, so a login in one replaces the
   cookie of the other.
4. **No tests inside the image build.** The package step runs with `-DskipTests`. The tests
   need a Docker daemon, and the pipeline runs them before it builds the image. The format
   check stays, it costs a second.
5. **The dependency layer is an image layer, not a cache mount.** `pom.xml` and the wrapper
   are copied first, the dependencies resolved, then the source. A layer travels with the
   registry cache into the pipeline, a BuildKit cache mount does not. `dependency:go-offline`
   misses some plugin dependencies, so the package step is not run offline: it downloads
   the rest, and the layer still saves most of the time.
6. **Build with the wrapper** in a JDK 21 image, so the Maven version is the one pinned in
   the repo. The wrapper needs `curl` or `wget` in that image: checked in step 1.
7. **Runtime image:** JRE 21, the layered jar extracted into four layers (dependencies,
   loader, snapshot dependencies, application), so a code change replaces the last and
   smallest layer only. A user with a fixed id, no root. The blob store moves to
   `/data/blobs` through `TEAMVAULT_STORAGE_DIR`, created in the image and owned by that
   user, so a named volume mounted there starts with the right owner.
8. **`HEALTHCHECK` in the backend image** on `/actuator/health/readiness`, with a start
   period for the boot. It uses the `curl` that the JRE image already carries; no package
   is installed for it.
9. **Configuration through the environment, no profile.** The stack runs the default
   profile: Swagger UI off, cookie `Secure` on. That is the configuration the server gets,
   so the local stack tests it. Secrets come from a gitignored `.env` at the repo root,
   and the compose file uses `${NAME:?message}`, so a missing secret stops `up` with a
   clear line.
10. **The `Secure` cookie on plain `http://localhost`.** Expectation: Chrome and Firefox
    treat `localhost` as trustworthy and keep the cookie, Safari does not. Checked by hand
    in step 3 and written down. If it fails in the browser used for the check, the compose
    file gets `TEAMVAULT_JWT_REFRESH_COOKIE_SECURE` with the default `true` and the local
    `.env` sets it to `false`. The image stays the same either way.
11. **The Caddyfile takes its address from the environment:** `{$SITE_ADDRESS::80}`. Locally
    that is plain port 80 inside the container. On the server it is the domain, and Caddy
    switches to HTTPS with its own certificate. One image for both.
12. **Cache headers by path, not by file.** Everything under `/assets/` is hashed and gets
    one year and `immutable`. Every other answer of the file handler gets `no-cache`. The
    rule cannot name `index.html`, because the header is decided before the fallback
    rewrites `/login` to `/index.html`.
13. **Security headers on the document come from Caddy**, since the backend only sets them
    on API answers: `X-Content-Type-Options`, `Referrer-Policy`, a `Content-Security-Policy`
    with `default-src 'self'` and `frame-ancestors 'none'`. The policy is tightened against
    the running page in step 2 (Radix sets inline styles), and the as-built notes record
    what had to be allowed. HSTS belongs to the deploy, where there is TLS.
14. **Postgres 18, the same major as the dev file and the tests.** A named volume, a
    `pg_isready` healthcheck, the password from `.env`. The backend waits for a healthy
    database, `web` waits for a healthy backend.
15. **Image tags pinned**, and Dependabot gets the `docker` ecosystem for both Dockerfiles.
    Node, Caddy and Postgres have minor tags (`24.24`, `2.11`, `18.6`). Temurin has none,
    only full versions such as `21.0.13.1_2-jre`.

## Steps

One story per commit. Each step ends green before the next begins.

1. **ADR-010, proposed.** `docs/adr/010-one-host-caddy-in-front.md`: context, the decision
   of forks 1 and 2, the trade-off against two origins with CORS and against nginx.
2. **Backend image.** `backend/Dockerfile`, `backend/.dockerignore` as an allow list
   (`mvnw`, `.mvn`, `pom.xml`, `src`), so `.env`, `target` and `data` can never reach a
   layer.
   - Check: the image builds. A second build after a change in one Java file reuses the
     dependency layer.
   - Check: `docker run` with a datasource but without a secret stops with the validation
     error of `teamvault.jwt.secret`. Without a datasource the missing driver is reported
     first.
   - Check: the packaged jar holds neither devtools nor `spring-boot-docker-compose`.
   - Check: `id` inside the container is not 0.
3. **Web image.** `frontend/Dockerfile`, `frontend/.dockerignore` (`node_modules`, `dist`),
   `frontend/Caddyfile`.
   - Check, with the container alone: `/login` answers 200 with the document, a file under
     `/assets/` carries the long cache header, the document carries `no-cache` and the
     security headers, `/api/ping` answers 502 because there is no backend, `/actuator/health`
     answers the document and not a health body.
4. **The stack.** `compose.yaml` and `.env.example` at the repo root, the `docker` entries
   in `.github/dependabot.yml`.
   - Check: `docker compose up --build` from a clean clone, all three services healthy.
   - Check by hand in the browser on `localhost:8081`: register, login, reload (silent
     refresh), logout. The cookie question of fork 10 is answered here.
   - Check: `docker compose down` and `up` again keeps the user and an uploaded file.
     `down -v` starts empty.
   - Check: with Postgres stopped, the backend turns unhealthy and the page shows the
     problem that the client builds from the error answer.
5. **Docs.** A README section for the stack next to the dev instructions, the ladder in
   `docs/production-readiness.md`, ADR-010 accepted, this file's status with the as-built
   notes, `PROGRESS.md`.

## Found by the draft build (2026-12-21)

The draft of step 2 was built and run from a copy outside the tree, against a throwaway
Postgres.

- Build: the dependency step is reused after a source change, the package step then takes
  about four seconds. The process runs as uid 10001, the default profile is active,
  Swagger UI answers 404, `/data/blobs` is writable, the container is healthy about eight
  seconds after the start.
- **Readiness did not see the database.** With Postgres stopped,
  `/actuator/health/readiness` still answered UP, while `/actuator/health` answered DOWN:
  Boot's readiness group holds `readinessState` only. Decided 2026-12-21: the group
  includes `db` (`management.endpoint.health.group.readiness.include`), in its own commit
  before step 4, with a test that reads the membership from `HealthEndpointGroups`.
  Measured on the draft with the property: the container turns unhealthy about 40 seconds
  after Postgres stops and healthy again after it returns; liveness stays UP the whole
  time, so nothing restarts the app for a database problem. The probe does not answer 503
  at once: it waits for a connection until the pool gives up, and the health check's
  three second timeout counts that as a failure.
- Size: about 600 MB, of which the Ubuntu based JRE image is 480 MB. An Alpine based JRE
  would be smaller and has no `curl`. Not changed here.

## Open for the deploy plan

Found while reading for this plan. None of it blocks the local stack; all of it must be
answered before the stack is reachable from the internet.

- **The dev seed is a migration**, so it runs on the server too: two accounts whose
  password is in the README.
- **Registration is open and uploads take 25 MB each.** On a public host that is free
  storage for anybody, on a small disk.
- **Memory.** One small instance carries the JVM, Postgres and Caddy. The image should not
  fix heap flags; the server sets them through `JAVA_TOOL_OPTIONS` and container limits.
- **Caddy runs as root in its image.** Named on the ladder, not changed here.
