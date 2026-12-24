FROM node:22-bookworm-slim AS build
WORKDIR /app/api

COPY api/package.json api/package-lock.json ./
RUN npm ci

COPY api/tsconfig.json ./
COPY api/src ./src
RUN npm run build

FROM node:22-bookworm-slim AS runtime
WORKDIR /app/api
ENV NODE_ENV=production

COPY api/package.json api/package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY --from=build /app/api/dist ./dist
COPY db/migrations /app/db/migrations

USER node
EXPOSE 3000
CMD ["node", "dist/server.js"]
