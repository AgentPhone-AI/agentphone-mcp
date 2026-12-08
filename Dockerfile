FROM node:20-slim AS builder
WORKDIR /app
COPY package*.json .npmrc ./
RUN npm ci
COPY tsconfig.json ./
COPY src/ src/
COPY scripts/ scripts/
RUN npm run build
# Strip build-only tooling from node_modules IN the builder, before the runtime
# stage copies it. Pruning here (rather than via a `rm` after COPY in the
# runtime stage) is what actually shrinks the image: each Dockerfile instruction
# is an immutable layer, so a post-COPY `rm` only whites the files out while they
# stay stored in the COPY layer. The runtime COPY then brings the lean tree.
RUN rm -rf node_modules/typescript node_modules/tsx node_modules/esbuild \
    node_modules/@esbuild node_modules/@types \
    node_modules/.bin/tsc node_modules/.bin/tsserver \
    node_modules/.bin/tsx node_modules/.bin/esbuild

FROM node:20-slim
WORKDIR /app
# package.json is needed at runtime: dist/index.js derives its version from it.
COPY package.json ./
# The published package declares zero runtime dependencies (the stdio bin is a
# self-contained bundle), and mcp-use/hono sit in devDependencies to keep the
# npx install lean. So there is no production dep set to `npm ci`, and a second
# `npm install` here would either reify the whole tree or — with --omit=dev —
# skip the very packages HTTP needs (they are devDeps). Instead carry the
# builder's resolved tree (project overrides applied, build tooling already
# pruned there), leaving mcp-use + hono (+ transitive) for HTTP.
COPY --from=builder /app/node_modules/ node_modules/
COPY --from=builder /app/dist/ dist/
EXPOSE 3000
# Force HTTP mode: the image is a self-hosted HTTP server. (Hosted platforms
# like Manufact set PORT, which also selects HTTP.)
CMD ["node", "dist/index.js", "--http"]
