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
# self-contained bundle). HTTP mode needs only mcp-use + hono (plus their
# transitive deps) at runtime, so install just those two — pinned to match
# devDependencies — rather than carrying the builder's full node_modules, which
# would drag build-only devDeps (typescript, esbuild, tsx) into the image. The
# overrides in package.json still apply.
RUN npm install --no-save mcp-use@1.34.8 hono@4.12.34
COPY --from=builder /app/dist/ dist/
EXPOSE 3000
# Force HTTP mode: the image is a self-hosted HTTP server. (Hosted platforms
# like Manufact set PORT, which also selects HTTP.)
CMD ["node", "dist/index.js", "--http"]
