import { defineConfig } from "vite";

export default defineConfig({
  base: "/bookstore/",
  build: {
    outDir: "dist",
    assetsDir: "assets",
    sourcemap: false,
  },
  server: {
    host: "127.0.0.1",
    port: 5173,
  },
});
