// Testes do mod. Os módulos nativos do herdr-app (`herdr`, `gpui-kit`, `gpui-base`) viram os calços de test/calco.
// Em sequência: os testes de bancada sobem um herdr-core isolado e um herdr-app num display virtual.
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const calco = (nome: string) => fileURLToPath(new URL(`./test/calco/${nome}.js`, import.meta.url));

export default defineConfig({
  resolve: {
    alias: [
      { find: /^herdr$/, replacement: calco("herdr") },
      { find: /^gpui-kit$/, replacement: calco("gpui-kit") },
      { find: /^gpui-base$/, replacement: calco("gpui-base") },
    ],
  },
  // `test/setup.ts`: todos os plugins embutidos ligados (o índice do repositório vem vazio).
  test: { fileParallelism: false, testTimeout: 30_000, hookTimeout: 60_000, setupFiles: ["./test/setup.ts"] },
});
