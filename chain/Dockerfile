FROM node:22-slim
ENV NODE_ENV=production HOST=0.0.0.0 DATA_DIR=/data TRUST_PROXY=1 RUN_AS=1000
WORKDIR /app
COPY package.json server.mjs engine.wasm ./
COPY lib ./lib
COPY tools/build.mjs ./tools/build.mjs
COPY builds/out ./builds/out
RUN mkdir -p /data && chown 1000:1000 /data
# A volume can belong to root when it is attached. The server becomes user 1000 before it opens a port.
CMD ["node", "server.mjs"]
