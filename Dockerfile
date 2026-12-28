# AuditLens for a server on the internet, with Chromium. See "Put it online" in README.md.
FROM node:24-trixie-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json ./
COPY src ./src
RUN npm run build

FROM node:24-trixie-slim
RUN apt-get update \
  && apt-get install -y --no-install-recommends chromium fonts-liberation fonts-noto-color-emoji tini \
  && rm -rf /var/lib/apt/lists/* \
  && useradd --create-home chrome
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY src ./src
COPY --from=build /app/dist ./dist
COPY docker/chrome.sh /usr/local/bin/chrome.sh
RUN chmod 755 /usr/local/bin/chrome.sh && mkdir -m 700 /data

ENV NODE_ENV=production CHROME_PATH=/usr/local/bin/chrome.sh AUDITLENS_DB_PATH=/data/auditlens.db
# Node needs root for the disk, which Railway gives to root. Chromium gets a user of its own.
# tini cleans up after Chromium, which leaves processes behind.
ENTRYPOINT ["tini", "--"]
CMD ["node", "--import", "tsx", "src/web.ts"]
