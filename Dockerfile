FROM node:20-slim AS builder
WORKDIR /app
COPY package*.json .npmrc ./
RUN npm ci
COPY tsconfig.json ./
COPY scripts/bundle.mjs scripts/
COPY src/ src/
RUN npm run build

FROM node:20-slim
WORKDIR /app
COPY package*.json .npmrc ./
# Everything is a devDependency: the npm package ships a self-contained stdio
# bundle (dist/cli.js) with no dependencies, so that `npx agentphone-mcp` stays
# fast (AGE-254). The HTTP server runs the unbundled build and needs them all.
RUN npm ci
COPY --from=builder /app/dist/ dist/
EXPOSE 3000
# Force HTTP mode: the image is a self-hosted HTTP server. (Hosted platforms
# like Manufact set PORT, which also selects HTTP.)
CMD ["node", "dist/index.js", "--http"]
