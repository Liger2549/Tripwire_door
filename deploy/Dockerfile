# Tripwire web app: build the React app, serve it with nginx. Build context = repo root.
# The NETPIE keys are not in the image: /config.js is written from the environment when the container starts.
FROM node:22-alpine AS build
WORKDIR /app
COPY web/frontend/package.json web/frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY web/frontend/ ./
RUN rm -f public/config.js && npm run build

FROM nginx:1.29-alpine
COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf
COPY deploy/security-headers.conf /etc/nginx/snippets/security-headers.conf
COPY deploy/40-tripwire-config.sh /docker-entrypoint.d/40-tripwire-config.sh
RUN chmod +x /docker-entrypoint.d/40-tripwire-config.sh
COPY --from=build /app/dist /usr/share/nginx/html
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s CMD wget -qO- http://127.0.0.1/healthz || exit 1
