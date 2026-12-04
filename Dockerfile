FROM node:22-bookworm-slim

WORKDIR /app

RUN apt-get update \
  && apt-get install -y --no-install-recommends python3 make g++ \
  && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npm run build

ENV NODE_ENV=production
ENV HOSTNAME=0.0.0.0
EXPOSE 3000

# The server has to listen before the health check. Ingest runs beside it and again on the scheduler.
CMD ["sh", "-c", "npm run ingest > /tmp/fiveshare-ingest.log 2>&1 & exec npm start"]
