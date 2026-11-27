import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Le projet est dans OneDrive, qui verrouille les fichiers pendant la synchro :
// on place le cache de Vite hors du dossier synchronisé (sinon crash EPERM au rechargement).
const local = process.env.LOCALAPPDATA;

export default defineConfig({
  plugins: [react()],
  cacheDir: local ? `${local}/vite-cache/confluence` : "node_modules/.vite",
  server: {
    port: 5173,
    proxy: { "/api": "http://127.0.0.1:8000" },
  },
});
