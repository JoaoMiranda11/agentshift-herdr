// A cena comum dos testes de vista: dois espaços, um com duas abas. Cada teste muda `fx` como precisar.
import { fx } from "../calco/herdr.js";

export const aba = (id: string, name: string, extra = {}) => ({ id, index: 1, name, named: true, active: false, status: null, panes: 1, zoomed: false, settled: false, ...extra });
export const espaco = (id: string, name: string, extra = {}) => ({ id, index: 1, name, named: true, folder: "/x", machine: null, branch: null, active: false, status: null, tabs: [], ...extra });

export function cena() {
  fx.espacos = [
    espaco("s1", "api", { active: true, status: "working", tabs: [aba("t1", "servidor", { active: true }), aba("t2", "testes", { status: "blocked" })] }),
    espaco("s2", "site", { status: "done" }),
  ];
}
