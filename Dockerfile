FROM node:22-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund
COPY server.js ./
COPY api ./api
COPY lib ./lib
COPY public ./public
COPY deploy/copy-old-data.js ./deploy/
ENV NODE_ENV=production HOST=0.0.0.0 PORT=80
EXPOSE 80
USER node
HEALTHCHECK --interval=5s --timeout=5s --start-period=10s CMD wget -q -O /dev/null "http://127.0.0.1:$PORT/" || exit 1
CMD ["node", "server.js"]
