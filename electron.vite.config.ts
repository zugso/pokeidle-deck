import react from "@vitejs/plugin-react"
import { defineConfig } from "electron-vite"
import { resolve } from "node:path"

export default defineConfig({
  // O treino dos preços roda num processo à parte, em baixa prioridade.
  main: {
    build: {
      rollupOptions: {
        input: {
          index: resolve(import.meta.dirname, "src/main/index.ts"),
          trainer: resolve(import.meta.dirname, "src/main/prices/trainer.ts"),
        },
      },
    },
  },
  // Com sandbox ligado, o preload precisa ser CommonJS.
  preload: { build: { rollupOptions: { output: { format: "cjs", entryFileNames: "index.cjs" } } } },
  renderer: { plugins: [react()] },
})
