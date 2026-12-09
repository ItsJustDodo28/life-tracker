FROM node:24-bookworm-slim AS build 
WORKDIR /app
COPY package.json ./
RUN npm install
COPY . .
RUN npm run build

FROM nginx/nginx-unprivileged:1.30.8-alpine AS runtime
USER root
RUN apk upgrade --no-cache busybox busybox-binsh ssl_client libcrypto3 libssl3
USER 101

COPY --from=build /app/dist/ /usr/share/nginx/html/
