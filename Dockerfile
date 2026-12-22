# Deal Hunter: one container = website + JSON API + /go redirect + crawler + Telegram sender + bot.
# Stage 1: build the website (single self-contained index.html)
FROM node:22-alpine AS web
WORKDIR /web
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web/ ./
RUN npm run build

# Stage 2: engine
FROM node:22-alpine
# Headless Chromium for stores that draw prices with JavaScript (Noon, Carrefour, ...).
# Opened one page at a time and closed when idle (see engine/src/adapters/render.ts).
RUN apk add --no-cache chromium nss freetype harfbuzz ttf-freefont
ENV CHROMIUM_PATH=/usr/bin/chromium-browser
WORKDIR /app/engine
COPY engine/package.json engine/package-lock.json ./
RUN npm ci
COPY engine/ ./
COPY db/ /app/db/
COPY --from=web /web/dist /app/web/dist
ENV NODE_ENV=production
CMD ["npx", "tsx", "src/index.ts", "all"]
