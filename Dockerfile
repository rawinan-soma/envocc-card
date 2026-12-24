FROM oven/bun:1.3.0

RUN apt-get update -y && \
  apt-get install -y openssl ca-certificates curl python3 make g++ && \
  rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY package.json bun.lock ./

RUN bun install --frozen-lockfile

COPY . .

EXPOSE 3000
