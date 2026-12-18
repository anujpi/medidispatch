# The web app: built once into static files, then served by nginx, which also forwards /api to the service.
# The browser sees ONE address for both, like the Vite proxy in development, so there is still no CORS.

# --- build: Node only for the build, thrown away afterwards ---
FROM node:22-alpine AS build
WORKDIR /web
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

# --- serve: nginx with the built files ---
FROM nginx:1.27-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY security-headers.conf /etc/nginx/security-headers.conf
COPY --from=build /web/dist /usr/share/nginx/html
