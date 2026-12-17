FROM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
ARG VITE_PESAGUARD_API_BASE_URL=https://api.pesaguard.co.ke
RUN node -e 'const s=process.argv[1]; const u=new URL(s); if(u.protocol!=="https:" || s!==u.origin) throw new Error("VITE_PESAGUARD_API_BASE_URL must be an exact HTTPS origin")' "$VITE_PESAGUARD_API_BASE_URL" && npm run build

FROM nginx:1.27-alpine AS runtime
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 CMD wget -q -O /dev/null http://127.0.0.1:8080/healthz || exit 1
CMD ["nginx", "-g", "daemon off;"]
