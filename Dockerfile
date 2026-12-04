# Production image for the booking API.
#
# The TypeScript is NOT compiled here: the CI `build` job already compiled it and
# the `docker` job downloads that output (backend/dist) before building this image.
# Build once, reuse the same output -> what was tested is exactly what ships.

FROM node:20-alpine

WORKDIR /app
ENV NODE_ENV=production

# 1. Dependencies first (only production ones, no jest/eslint...).
#    Separate layer: it is reused from cache as long as the lockfile doesn't change.
COPY backend/package.json backend/package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

# 2. The compiled app.
COPY backend/dist ./dist

# Don't run as root inside the container.
USER node

EXPOSE 3000

# Docker/the platform can tell whether the app is really alive.
HEALTHCHECK --interval=30s --timeout=3s --retries=3 \
  CMD wget -qO- http://localhost:3000/health || exit 1

CMD ["node", "dist/server.js"]
