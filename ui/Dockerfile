FROM node:22-alpine

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npm run build

# The memory API (this project's `api` service) is reached through the preview proxy.
ENV API_PROXY_TARGET=http://api:8000
EXPOSE 18037

CMD ["npx", "vite", "preview", "--host", "0.0.0.0", "--port", "18037"]
