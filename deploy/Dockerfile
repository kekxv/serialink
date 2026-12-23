FROM node:22-alpine
WORKDIR /app
COPY dist ./dist
COPY node_modules/ws ./node_modules/ws
COPY server.mjs ./
USER node
CMD ["node", "server.mjs"]
