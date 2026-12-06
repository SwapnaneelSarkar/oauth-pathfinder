import { defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

/** Serve the Vercel functions in /api from the Vite dev server, so `npm run dev` is the whole app. */
function devApi(): Plugin {
  return {
    name: "dev-api",
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const path = req.url?.split("?")[0] ?? "";
        if (!path.startsWith("/api/")) return next();
        try {
          const mod = await server.ssrLoadModule(`/api/${path.slice(5)}.ts`);
          await mod.default(req, res);
        } catch (err) {
          console.error(err);
          if (!res.headersSent) res.statusCode = 500;
          res.end("API error");
        }
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  Object.assign(process.env, loadEnv(mode, process.cwd(), ""));
  return { plugins: [react(), tailwindcss(), devApi()] };
});
