import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, loadEnv } from "vite";

const root = path.dirname(fileURLToPath(import.meta.url));
const sharedModules = process.env.PESAGUARD_ADMIN_MODULES;
const aliases = sharedModules
  ? ["react", "react-dom", "lucide-react"].map((name) => ({
      find: name,
      replacement: path.join(sharedModules, name),
    }))
  : [];
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, root, "");
  const backendPipelineUrl = process.env.PESAGUARD_BACKEND_PIPELINE_URL
    || env.PESAGUARD_BACKEND_PIPELINE_URL
    || "http://127.0.0.1:5001";

  return {
    root,
    resolve: { alias: aliases },
    esbuild: { jsx: "automatic" },
    build: { outDir: "dist", emptyOutDir: true },
    server: {
      host: "127.0.0.1",
      port: 5180,
      strictPort: true,
      fs: { allow: [root] },
      proxy: {
        "/api": { target: backendPipelineUrl, changeOrigin: true },
        "/health": { target: backendPipelineUrl, changeOrigin: true },
      },
    },
  };
});
