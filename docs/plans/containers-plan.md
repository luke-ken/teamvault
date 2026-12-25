# Feature plan: images and the compose stack

Two images and one compose file, so that `docker compose up --build` starts the whole
application: Postgres, the backend, and Caddy serving the SPA and proxying `/api`. The same
two images are what the pipeline pushes and the server pulls later. Decision and trade-off
in `../adr/010-one-host-caddy-in-front.md`; this file is the build order. Method as in the
other plans: inventory, forks settled before the first line, bottom-up, a check with each
step.

**Status:** complete 2026-12-23. Steps 1 to 4 committed 2026-12-21 to 2026-12-23, ADR-010
accepted. As built, against the forks below: the readiness group includes the database (own
commit before step 4); the port is published on `127.0.0.1` only (fork 3); the cookie switch
of fork 10 is in, because Safari drops the cookie; a database outage answers 503 after five
seconds (two commits after step 4). The measurements are in the three "Found by" sections.
Still open: `z.config({ jitless: true })` against the console message of the zod probe, and
the list under "Open for the deploy plan".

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
   the repo. The wrapper needs `curl` or `wget` in that image: checked in step 2.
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
    in step 4 and written down. If it fails in the browser used for the check, the compose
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
    the running page in step 3 (Radix sets inline styles), and the as-built notes record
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
3. **Web image.** `frontend/Dockerfile`, `frontend/.dockerignore` as an allow list,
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

## Found by the draft build of the web image (2026-12-21)

The draft of step 3 was built from a copy outside the tree and run alone, without a
backend.

- Routes: `/login` answers the document, `/api/ping` answers 502, `/actuator/health` and
  `/v3/api-docs` answer the document and never reach a backend.
- Cache: a file under `/assets/` carries one year and `immutable`. A missing file under
  `/assets/` is a plain 404 without a cache header: the long header is bound to a `file`
  matcher, so an old file name after a new build is not answered with the document and
  cached for a year. Everything else carries `no-cache`.
- The policy of fork 13 holds as written, without `unsafe-inline`: the login and register
  pages load in headless Chrome with styles and fonts and without a style violation. The
  pages behind the login are checked by hand in step 4.
- **One console message: zod probes `Function("")`** to find out whether it may compile its
  parsers. The policy refuses it, zod catches that and parses without compiling, and the
  form works. The policy is not loosened for it. Open: `z.config({ jitless: true })` at
  startup skips the probe and keeps the console clean.
- The security headers sit in the file handler only, so API answers keep the headers the
  backend sets and get none twice.
- No `HEALTHCHECK` in the web image: with a domain as the site address, a request to
  `localhost` inside the container is redirected to HTTPS and fails on the certificate.
- Size: about 90 MB.

## Found by the draft run of the stack (2026-12-22)

The draft of step 4 was run from a clean clone outside the tree, with the committed
Dockerfiles.

- `docker compose up --build --wait`: all three services up, Postgres and the backend
  healthy, `web` started after them. Without a `.env` the command stops before anything
  starts and names the missing variable.
- Through `localhost:8081`: register 201, login 200, a company, an upload and the download
  of the same file. `/actuator/health` and `/v3/api-docs` answer the document.
- **Fork 10 answered:** the cookie arrives with `Secure; HttpOnly; SameSite=Strict;
  Path=/api/auth`. Chrome 159 stores it on plain `http://localhost` and sends it back, and
  a reload lands on the signed-in page. Firefox and Edge behave the same. Safari drops it: a
  reload or a new tab shows the login page (all three checked by hand in the real stack).
  The fallback of
  fork 10 is therefore in: the compose file passes `TEAMVAULT_JWT_REFRESH_COOKIE_SECURE`
  with the default `true`, and `.env.example` names `false` as the choice for Safari only.
  Measured: with `false` the cookie comes without `Secure`, without the variable it keeps
  it.
- Volumes: after `down` and `up` the user, the company and the file are still there, the
  blob is owned by uid 10001. After `down -v` the registered user is gone and the seed
  accounts are back.
- Postgres stopped: the backend turns unhealthy within about ten seconds and healthy again
  about fifteen seconds after Postgres returns. The page is still served.
- **A login during the outage answers 401 `bad-credentials` after 30 seconds.** The
  authentication provider wraps the database failure in an `AuthenticationException`, and
  the advice maps every `AuthenticationException` to bad credentials. The user reads
  "Invalid email or password" for a problem that is not theirs. The other endpoints
  answered the generic 500 after the same 30 seconds.
- **Fixed in two commits of their own (2026-12-23).** The advice answers 503 without a
  type when a transaction cannot open or a query gets no connection, and a login whose
  user lookup failed for that reason answers the same 503. Hikari waits five seconds for a
  connection, not thirty. Measured on the rebuilt draft with Postgres stopped: login,
  `/api/me` and refresh answer 503 after five seconds, `/api/ping` still answers 200, a
  wrong password while healthy is still 401. One edge stays: a request that picks a pooled
  connection in the half second after Postgres died fails on the query itself and answers
  the generic 500, once per such connection. And the WARN line "Login failed" is still
  written for a login during an outage, next to the ERROR line that names the database.
- Changed against fork 3: the port is published on `127.0.0.1` only. The stack carries the
  seed accounts, and a published port is otherwise open to the whole local network. The
  server needs 80 and 443 on every interface, which is for the deploy plan to set.
- Dependabot: `docker` for the two Dockerfiles and `docker-compose` for the Postgres tag,
  both without major versions. The documentation does not say whether the major rule
  applies to image tags, and whether Temurin's tag format is understood: the first weekly
  run shows it.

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
