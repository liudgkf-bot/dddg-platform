# syntax=docker/dockerfile:1
# ===== build 阶段：完整依赖（prisma CLI 供 migrate/seed 使用，generate 产出客户端）=====
FROM node:24-slim AS build
WORKDIR /app

ARG NPM_REGISTRY=https://registry.npmmirror.com

# Prisma 引擎依赖 libssl3：node:24-slim（bookworm-slim）默认不含 openssl，必须显式安装
RUN apt-get update \
    && apt-get install -y --no-install-recommends openssl \
    && rm -rf /var/lib/apt/lists/*

# 先拷 schema 再 npm ci：@prisma/client 的 postinstall 需要 schema 在场才能自动 generate
COPY package*.json ./
COPY prisma ./prisma
RUN npm ci --registry=$NPM_REGISTRY

RUN npx prisma generate

COPY tsconfig.json tsconfig.build.json nest-cli.json ./
COPY src ./src
RUN npm run build

# ===== runtime 阶段：仅生产依赖 + 构建产物（默认构建目标）=====
FROM node:24-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production

ARG NPM_REGISTRY=https://registry.npmmirror.com

RUN apt-get update \
    && apt-get install -y --no-install-recommends openssl \
    && rm -rf /var/lib/apt/lists/*

COPY package*.json ./
# 跳过 @prisma/client postinstall（本阶段无 prisma CLI），生成物从 build 阶段拷贝
RUN printf 'prisma_skip_postinstall_generate=true\n' > .npmrc \
    && npm ci --omit=dev --registry=$NPM_REGISTRY

COPY --from=build /app/node_modules/.prisma ./node_modules/.prisma
COPY --from=build /app/dist ./dist

EXPOSE 3000
CMD ["node", "dist/main"]
