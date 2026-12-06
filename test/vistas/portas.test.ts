import { beforeEach, describe, expect, it } from "vitest";
import AgentShift from "../../mod/agentshift/main.js";
import { clicar, texto } from "../calco/gpui-kit.js";
import { contagem, definirChecando, definirJanela, fx, zerar } from "../calco/herdr.js";
import { montar } from "../calco/montar.ts";
import { espaco } from "./cena.ts";

const SS = [
  'LISTEN 0 511 127.0.0.1:5173 0.0.0.0:* users:(("node",pid=4321,fd=23))',
  'LISTEN 0 4096 192.168.0.10:9000 0.0.0.0:* users:(("api",pid=6000,fd=7))',
  'LISTEN 0 128 0.0.0.0:22 0.0.0.0:* users:(("sshd",pid=900,fd=3))',
].join("\n");
const PS = [
  "    1     0  0.0  12000 systemd", "  900     1  0.0   8000 sshd", " 2000     1  0.0   5000 bash",
  " 4321  2000 50.0 400000 node", " 2100     1  0.0   5000 zsh", " 6000  2100  0.0  20000 api",
].join("\n");
const ok = (stdout: string) => ({ code: 0, stdout, stderr: "" });
const DEZ_MIN = 10 * 60_000;
const ligar = () => montar(AgentShift, { props: { view: "portas" } });
const todos = (el: any): any[] => [el, ...(el.filhos ?? []).flatMap((f: any) => (f && typeof f === "object" ? todos(f) : []))];

beforeEach(() => {
  zerar();
  fx.espacos = [espaco("s1", "web", { active: true }), espaco("s2", "api", { index: 2 })];
  fx.terminais = [
    { address: "t1", state: "live", pid: 2000, labels: { "herdr.space": "s1" }, program: { name: "bash" } },
    { address: "t2", state: "live", pid: 2100, labels: { "herdr.space": "s2" }, program: { name: "zsh" } },
  ];
  fx.arquivos = { "/proc/meminfo": "MemTotal: 16384000 kB\n", "/proc/stat": "cpu 1\ncpu0 1\ncpu1 1\n" };
  fx.responder = (cmd: string) => ok(cmd === "ss" ? SS : cmd === "ps" ? PS : "");
});

describe("portas", () => {
  it("desenha portas e recursos por espaço, só roda ss e ps, e conta as de fora", async () => {
    const m = ligar();
    m.render();
    await m.assentar();
    const t = texto(m.ultimo());
    for (const s of ["web", "api", "5173", "9000", "1 porta de fora do herdr", "400 MB".replace("400", "391")]) expect(t).toContain(s);
    expect([...new Set(fx.chamadas.exec.map((c: any) => c.comando))].sort()).toEqual(["ps", "ss"]);
  });

  it("clicar na porta abre no navegador; a que só escuta na rede não abre; o espaço leva a ele; nada mata processo", async () => {
    const m = ligar();
    m.render();
    await m.assentar();
    const a = m.ultimo();
    clicar(a, "porta-4321-5173", m.cx);
    expect(m.cx.urls).toEqual(["http://localhost:5173"]);
    expect(() => clicar(a, "porta-6000-9000", m.cx)).toThrow();
    clicar(a, "recurso-s2", m.cx);
    expect(fx.chamadas.run).toEqual([{ nome: "space.select", args: { id: "s2" } }]);
    expect(fx.chamadas.exec.every((c: any) => ["ps", "ss"].includes(c.comando))).toBe(true);
  });

  it("ss e lsof ausentes: aviso claro e os recursos seguem; ps ausente: aviso", async () => {
    fx.responder = (cmd: string) => {
      if (cmd === "ss" || cmd === "lsof") throw new Error("ENOENT");
      return ok(cmd === "ps" ? PS : "");
    };
    const m = ligar();
    m.render();
    await m.assentar();
    let t = texto(m.ultimo());
    expect(t).toContain("não foi encontrado: as portas que escutam não aparecem");
    expect(t).toContain("web");
    expect(m.cx.erros).toEqual([]);
    fx.responder = (cmd: string) => {
      if (cmd === "ps") throw new Error("ENOENT");
      return ok("");
    };
    const n = ligar();
    n.render();
    await n.assentar();
    t = texto(n.ultimo());
    expect(t).toContain("O comando ps não foi encontrado");
  });

  it("10 minutos escondida: zero exec; ao voltar: uma leitura; à mostra lê a cada 4 s, uma por vez", async () => {
    const m = ligar();
    m.render();
    await m.assentar();
    const base = contagem("exec");
    expect(base).toBe(2);
    await m.avancar(4000);
    expect(contagem("exec")).toBe(4);
    m.esconder();
    await m.avancar(DEZ_MIN);
    expect(contagem("exec")).toBe(4);
    m.mostrar();
    await m.assentar();
    expect(contagem("exec")).toBe(6);
    await m.assentar();
    expect(contagem("exec")).toBe(6);
  });

  it("janela inativa: lê uma vez ao aparecer e depois para; herdr-app check não lê", async () => {
    const m = ligar();
    definirJanela({ active: false });
    m.render();
    await m.assentar();
    const aoAparecer = contagem("exec");
    expect(aoAparecer).toBeGreaterThan(0); // aparecer é evento: não fica em "Medindo…" até alguém focar
    await m.avancar(60_000);
    expect(contagem("exec")).toBe(aoAparecer);
    definirChecando(true);
    const n = ligar();
    definirJanela({ active: true });
    n.render();
    await n.assentar();
    expect(contagem("exec")).toBe(aoAparecer);
  });

  it("todo clicável tem dica", async () => {
    const m = ligar();
    m.render();
    await m.assentar();
    const sem = todos(m.ultimo()).filter((e) => e.tratadores?.on_click && !e.estilos.some(([n]: any) => n === "tooltip"));
    expect(sem.map((e) => e.elId)).toEqual([]);
  });
});
