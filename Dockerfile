FROM node:22-bookworm-slim AS builder

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*

COPY package*.json ./
COPY tsconfig*.json ./
COPY nest-cli.json ./
COPY prisma ./prisma
COPY prisma.config.ts ./

RUN npm ci

COPY . .

ARG NEXT_PUBLIC_API_URL=http://localhost:4000/api
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL

RUN npm run build && npm run backend:build

FROM node:22-bookworm-slim

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=4000
ENV FRONTEND_PORT=3000
ENV PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium

RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    chromium \
    curl \
    dumb-init \
    netcat-openbsd \
    && rm -rf /var/lib/apt/lists/*

COPY --from=builder /app /app
COPY docker/start-all-in-one.sh /usr/local/bin/start-all-in-one.sh

RUN chmod +x /usr/local/bin/start-all-in-one.sh

EXPOSE 3000 4000

ENTRYPOINT ["dumb-init", "--"]
CMD ["/usr/local/bin/start-all-in-one.sh"]