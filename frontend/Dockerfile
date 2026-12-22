# Build stage: install from the lock file, then build the SPA.
FROM node:24.24-alpine AS build
WORKDIR /build

# Dependency layer: the two files that decide what is installed come first, so a
# change in src/ reuses it.
COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npm run build

# Runtime stage: Caddy, its configuration and the built files. No Node.
FROM caddy:2.11-alpine
COPY Caddyfile /etc/caddy/Caddyfile
COPY --from=build /build/dist /srv
EXPOSE 80
