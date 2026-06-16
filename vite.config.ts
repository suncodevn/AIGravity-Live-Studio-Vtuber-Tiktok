import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    host: "127.0.0.1",
    watch: {
      ignored: ["**/electron/**"],
    },
    proxy: {
      "/google-tts": {
        target: "https://translate.google.com",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/google-tts/, "/translate_tts"),
        configure: (proxy) => {
          proxy.on("proxyReq", (proxyReq) => {
            proxyReq.setHeader("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36");
            proxyReq.setHeader("Referer", "https://translate.google.com/");
            proxyReq.removeHeader("origin");
            proxyReq.removeHeader("sec-fetch-site");
            proxyReq.removeHeader("sec-fetch-mode");
            proxyReq.removeHeader("sec-fetch-dest");
            proxyReq.removeHeader("sec-fetch-user");
          });
        },
      },
    },
  },
});
