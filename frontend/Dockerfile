# syntax=docker/dockerfile:1
FROM node:24-slim AS build
WORKDIR /app

ARG NPM_REGISTRY=https://registry.npmmirror.com

COPY package*.json ./
RUN npm ci --registry=$NPM_REGISTRY

COPY . .
RUN npm run build

# ===== 生产：nginx 托管静态产物 + 同源反代 =====
FROM nginx:alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
