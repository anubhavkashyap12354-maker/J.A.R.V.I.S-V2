import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
export default defineConfig({
  optimizeDeps: { include: ["three", "@react-three/fiber"] },
  plugins: [react(), tailwind()],
  test: { environment: "jsdom" },
});
