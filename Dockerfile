FROM node:24-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN if [ -f package-lock.json ]; then npm ci; else npm install; fi
COPY . .
ARG VITE_DEMO=false
ARG VITE_SUPABASE_URL
ARG VITE_SUPABASE_PUBLISHABLE_KEY
ARG RAILWAY_SERVICE_NAME=Gruppe_6_BLJ_AI
RUN set -eu; \
    case "$RAILWAY_SERVICE_NAME" in \
      Gruppe_6_BLJ_AI) \
        test "$VITE_DEMO" = false; \
        test -n "$VITE_SUPABASE_URL"; \
        test -n "$VITE_SUPABASE_PUBLISHABLE_KEY"; \
        npm run build:production; \
        sed "s|https://supabase.invalid|$VITE_SUPABASE_URL|g" Caddyfile > /Caddyfile; \
        mv dist /site ;; \
      material-demo|material-landing) \
        unset VITE_SUPABASE_URL VITE_SUPABASE_PUBLISHABLE_KEY; \
        npm run "build:${RAILWAY_SERVICE_NAME#material-}"; \
        cp scripts/presentation.Caddyfile /Caddyfile; \
        mv ".cache/$RAILWAY_SERVICE_NAME/site" /site ;; \
      *) echo "Unbekannter Railway-Service: $RAILWAY_SERVICE_NAME" >&2; exit 1 ;; \
    esac

FROM caddy:2-alpine
COPY --from=build /Caddyfile /etc/caddy/Caddyfile
COPY --from=build /site /srv
