FROM node:22-alpine AS build
WORKDIR /app
ARG VITE_ADMIN_API_BASE_URL=https://api.pesaguard.co.ke
ARG VITE_ADMIN_SIGN_IN_URL=https://app.pesaguard.co.ke/login
ENV VITE_ADMIN_API_BASE_URL=$VITE_ADMIN_API_BASE_URL
ENV VITE_ADMIN_SIGN_IN_URL=$VITE_ADMIN_SIGN_IN_URL
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM nginx:1.27-alpine AS runtime
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 CMD wget -q -O /dev/null http://127.0.0.1:8080/healthz || exit 1
CMD ["nginx", "-g", "daemon off;"]
