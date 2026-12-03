# Image multi-stage — API NestJS ECLAT-PLUS (+ build web optionnel via target)
FROM node:22-bookworm-slim AS base
RUN corepack enable && corepack prepare pnpm@10.33.4 --activate
WORKDIR /app

FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml turbo.json .npmrc ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY apps/mobile/package.json apps/mobile/
COPY packages/shared/package.json packages/shared/
COPY prisma/package.json prisma/
RUN pnpm install --frozen-lockfile

FROM deps AS build
COPY . .
RUN pnpm --filter @eclat-plus/shared build \
  && pnpm --filter @eclat-plus/api exec prisma generate --schema=../../prisma/schema.prisma \
  && pnpm --filter @eclat-plus/api build \
  && pnpm --filter @eclat-plus/web build

FROM base AS api
ENV NODE_ENV=production
COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/apps/api/node_modules ./apps/api/node_modules
COPY --from=deps /app/packages/shared/node_modules ./packages/shared/node_modules
COPY --from=build /app/packages/shared ./packages/shared
COPY --from=build /app/apps/api/dist ./apps/api/dist
COPY --from=build /app/apps/api/package.json ./apps/api/package.json
COPY --from=build /app/prisma ./prisma
COPY --from=build /app/package.json ./package.json
COPY --from=build /app/node_modules/.pnpm ./node_modules/.pnpm
WORKDIR /app/apps/api
EXPOSE 3001
CMD ["node", "dist/main.js"]
