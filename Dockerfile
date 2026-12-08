FROM node:20-slim AS builder
WORKDIR /app
COPY package*.json .npmrc ./
RUN npm ci
COPY tsconfig.json ./
COPY src/ src/
COPY scripts/ scripts/
RUN npm run build

FROM node:20-slim
WORKDIR /app
COPY package*.json .npmrc ./
# The published package declares zero runtime dependencies (the stdio bin is a
# self-contained bundle), so `npm ci --omit=dev` would install nothing and HTTP
# mode could not import mcp-use/hono. The HTTP server needs them, so carry the
# builder's node_modules (where `npm ci` already resolved the full tree) instead
# of reinstalling. Keeps the hosted/self-host HTTP image working unchanged.
COPY --from=builder /app/node_modules/ node_modules/
COPY --from=builder /app/dist/ dist/
EXPOSE 3000
# Force HTTP mode: the image is a self-hosted HTTP server. (Hosted platforms
# like Manufact set PORT, which also selects HTTP.)
CMD ["node", "dist/index.js", "--http"]
