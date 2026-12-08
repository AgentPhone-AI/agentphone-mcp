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
# package.json is needed at runtime: dist/index.js derives its version from it.
COPY package.json ./
# The published package declares zero runtime dependencies (the stdio bin is a
# self-contained bundle), and mcp-use/hono sit in devDependencies to keep the
# npx install lean. So there is no production dep set to `npm ci`, and a second
# `npm install` here would either reify the whole tree or — with --omit=dev —
# skip the very packages HTTP needs (they are devDeps). Instead carry the
# builder's already-resolved tree (project overrides applied there) and strip
# only the build-only tooling, leaving mcp-use + hono (+ transitive) for HTTP.
COPY --from=builder /app/node_modules/ node_modules/
RUN rm -rf node_modules/typescript node_modules/tsx node_modules/esbuild \
    node_modules/@esbuild node_modules/@types \
    node_modules/.bin/tsc node_modules/.bin/tsserver \
    node_modules/.bin/tsx node_modules/.bin/esbuild
COPY --from=builder /app/dist/ dist/
EXPOSE 3000
# Force HTTP mode: the image is a self-hosted HTTP server. (Hosted platforms
# like Manufact set PORT, which also selects HTTP.)
CMD ["node", "dist/index.js", "--http"]
