# Creator World: one Node process (HTTP API, static client and WebSocket rooms). Put it behind a TLS proxy (see docs/DEPLOY.md).
FROM node:20-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production PORT=2567 DATA_DIR=/data
COPY package.json package-lock.json ./
RUN npm ci && npm cache clean --force
COPY . .
RUN npm run build && mkdir -p /data && chown node:node /data
USER node
VOLUME /data
EXPOSE 2567
HEALTHCHECK --interval=30s --timeout=3s CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/healthz').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "server/index.js"]
