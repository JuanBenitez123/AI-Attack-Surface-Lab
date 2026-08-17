FROM node:22

WORKDIR /app

COPY package.json ./
RUN npm install

COPY tsconfig.json ./
COPY src ./src
COPY releases ./releases-seed

ENV RELEASES_DIR=/data/releases
ENV RELEASES_SEED_DIR=/app/releases-seed

VOLUME /data/releases

EXPOSE 3001

CMD ["npm", "start"]
