FROM oven/bun:1.3.5

WORKDIR /app

COPY package.json bun.lock ./
RUN bun install --no-save

COPY . .
RUN bun run build

ENV NODE_ENV=production
ENV PORT=10000

EXPOSE 10000

CMD ["bun", "run", "server.ts"]
