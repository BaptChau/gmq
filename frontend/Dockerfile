# ---------- Étape build : compile et pré-rend les pages (vite-ssg) ----------
# vite-ssg (jsdom) demande Node >= 20.19 : on prend la LTS 22
FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

# ---------- Étape runtime : nginx sert les fichiers statiques ----------
FROM nginx:1.27-alpine AS runtime

# Configuration nginx (pages pré-rendues + back-office sur backof.* + proxy /api vers le backend)
COPY nginx.conf /etc/nginx/conf.d/default.conf

# Fichiers compilés : une page HTML par route (index.html, gmq.html, mes-broutards.html…),
# admin.html (back-office, servi sur backof.<domaine>) et assets/
COPY --from=build /app/dist /usr/share/nginx/html

EXPOSE 80
# Note : on cible 127.0.0.1 (et non localhost) car busybox wget résout localhost
# en IPv6 [::1], alors que nginx n'écoute qu'en IPv4.
HEALTHCHECK --interval=30s --timeout=5s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1/ || exit 1
