FROM node:22-alpine@sha256:1314fb30ec37592d5845e5a160d522c0e680972aa534549940b8d73bde88481a
RUN apk add --no-cache ffmpeg
WORKDIR /app
COPY probe.mjs process.mjs server.mjs ./
USER node
CMD ["node", "server.mjs"]
