import path from "node:path"
import { fileURLToPath } from "node:url"
import swc from "unplugin-swc"
import { defineConfig } from "vitest/config"

const dirname = path.dirname(fileURLToPath(import.meta.url))

// o1js is linked from a local checkout, which defeats Vite's node_modules
// heuristics: the tests and the bundled contracts would each get their own copy of the
// module, and `Field instanceof Field` then fails across them. Pin one resolution and
// keep it external so node loads it exactly once.
const o1js = path.resolve(dirname, "node_modules/o1js/dist/node/index.js")

export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    setupFiles: ["tests/setup-backend.ts"],
    hookTimeout: 120_000,
    isolate: process.env.CI ? true : false,
    pool: "forks",
    server: { deps: { external: [/o1js/] } }
  },
  resolve: { alias: { o1js } },
  plugins: [swc.vite()]
})
