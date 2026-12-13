FROM node:20-alpine
WORKDIR /app
COPY package.json ./
COPY src ./src
# TZ: los huecos y la antelación se calculan con la hora del negocio, no en UTC.
ENV NODE_ENV=production PORT=3000 TZ=Europe/Madrid
EXPOSE 3000
USER node
CMD ["node", "src/server.js"]
