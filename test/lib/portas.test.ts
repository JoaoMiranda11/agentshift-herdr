import { describe, expect, it } from "vitest";
import { abrivel, fmtCpu, fmtMem, lerLsof, lerPs, lerSs, memoriaTotal, nucleos, portasPorEspaco, recursosPorEspaco, terminaisDaqui, urlDa, varrer } from "../../mod/jsmd-herdr/plugins/portas/portas.js";

const SS = [
  'LISTEN 0 511 127.0.0.1:5173 0.0.0.0:* users:(("node",pid=4321,fd=23))',
  'LISTEN 0 511 [::1]:5173 [::]:* users:(("node",pid=4321,fd=24))',
  'LISTEN 0 128 0.0.0.0:8000 0.0.0.0:* users:(("uvicorn",pid=5555,fd=3))',
  'LISTEN 0 4096 192.168.0.10:9000 0.0.0.0:* users:(("api",pid=6000,fd=7))',
  "LISTEN 0 4096 127.0.0.53%lo:53 0.0.0.0:*",
  'LISTEN 0 128 0.0.0.0:22 0.0.0.0:* users:(("sshd",pid=900,fd=3))',
].join("\n");
const PS = [
  "    1     0  0.0  12000 systemd", "  900     1  0.0   8000 sshd", " 1000     1  2.0 300000 herdr-app",
  " 1100  1000  1.0  50000 herdr-core", " 2000  1100  0.0   5000 bash", " 4321  2000 50.0 400000 node",
  " 2100  1100  0.0   5000 zsh", " 5555  2100  4.0 100000 uvicorn", " 6000  2100  0.0  20000 api",
].join("\n");
const ESPACOS = [{ id: "s1", name: "web" }, { id: "s2", name: "api" }];
const TERMINAIS = [
  { address: "t1", state: "live", pid: 2000, labels: { "herdr.space": "s1" } },
  { address: "t2", state: "live", pid: 2100, labels: { "herdr.space": "s2" } },
  { address: "t3", state: "live", pid: 7777, labels: { "jsmd-herdr.projeto": "loja" } },
  { address: "outra/t1", state: "live", pid: 4321, labels: { "herdr.space": "x" } },
];
const ok = (stdout: string) => ({ code: 0, stdout, stderr: "" });

describe("leitura de ss, lsof e ps", () => {
  it("ss: uma porta por pid e número, sem linha sem dono", () => {
    expect(lerSs(SS).map((o: any) => `${o.porta} ${o.nome} ${o.pid}`)).toEqual(["22 sshd 900", "5173 node 4321", "8000 uvicorn 5555", "9000 api 6000"]);
    expect(lerLsof("p12\ncnode\nn*:5173\nn[::1]:5173\n")).toEqual([{ pid: 12, porta: 5173, nome: "node", host: "*" }]);
  });

  it("portas sobem pela árvore até o terminal; sem rótulo jsmd-herdr, o terminal sem espaço é 'Fora de um espaço'", () => {
    const terms = terminaisDaqui(TERMINAIS, ESPACOS);
    expect(terms.map((t: any) => `${t.endereco}→${t.espaco.nome}`)).toEqual(["t1→web", "t2→api", "t3→Fora de um espaço"]);
    const r = portasPorEspaco(lerSs(SS), lerPs(PS), terms, ESPACOS);
    expect(r.fora).toBe(1);
    expect(r.espacos.map((g: any) => [g.id, g.portas.map((p: any) => p.porta)])).toEqual([["s1", [5173]], ["s2", [8000, 9000]]]);
    expect(r.espacos[1].portas[1].abrivel).toBe(false);
  });

  it("recursos por espaço em % da máquina e o herdr à parte", () => {
    const r = recursosPorEspaco(lerPs(PS), terminaisDaqui(TERMINAIS, ESPACOS), ESPACOS, 4);
    expect(r.espacos.map((g: any) => [g.nome, g.cpu, g.rss, g.terminais])).toEqual([["web", 12.5, 405000, 1], ["api", 1, 125000, 1], ["Fora de um espaço", 0, 0, 1]]);
    expect(r.herdr).toMatchObject({ cpu: 0.75, rss: 350000 });
    expect(memoriaTotal("MemTotal: 16384000 kB\n")).toBe(16384000);
    expect(nucleos("cpu 1\ncpu0 1\ncpu1 1\n")).toBe(2);
  });

  it("abrivel, urlDa e formatos", () => {
    expect(abrivel("127.0.0.1") && abrivel("*") && abrivel("[::1]")).toBe(true);
    expect(abrivel("192.168.0.10")).toBe(false);
    expect(urlDa({ abrivel: true, porta: 5173 })).toBe("http://localhost:5173");
    expect(urlDa({ abrivel: false, porta: 1 })).toBeNull();
    expect(fmtMem(2048)).toBe("2 MB");
    expect(fmtCpu(12.4)).toBe("12%");
  });
});

describe("varrer", () => {
  const base = { plataforma: "linux", terminais: TERMINAIS, espacos: ESPACOS, cores: 4 };
  const exec = (mapa: Record<string, any>) => async (cmd: string) => {
    const r = mapa[cmd];
    if (r instanceof Error) throw r;
    return r ?? ok("");
  };

  it("com ss e ps entrega portas e recursos, sem avisos", async () => {
    const r = await varrer({ ...base, exec: exec({ ss: ok(SS), ps: ok(PS) }) });
    expect(r.avisos).toEqual([]);
    expect(r.portas?.espacos).toHaveLength(2);
    expect(r.recursos).not.toBeNull();
  });

  it("sem ss cai para o lsof; sem os dois, aviso e os recursos continuam", async () => {
    const lsof = ok("p4321\ncnode\nn127.0.0.1:5173\n");
    const a = await varrer({ ...base, exec: exec({ ss: new Error("ENOENT"), lsof, ps: ok(PS) }) });
    expect(a.avisos).toEqual([]);
    expect(a.portas?.espacos[0].portas[0].porta).toBe(5173);
    const b = await varrer({ ...base, exec: exec({ ss: new Error("ENOENT"), lsof: new Error("ENOENT"), ps: ok(PS) }) });
    expect(b.portas).toBeNull();
    expect(b.avisos[0]).toMatch(/ss \(nem o lsof\) não foi encontrado/);
    expect(b.recursos).not.toBeNull();
  });

  it("sem ps, aviso e nada medido; no Windows, aviso", async () => {
    const r = await varrer({ ...base, exec: exec({ ss: ok(SS), ps: new Error("ENOENT") }) });
    expect(r.recursos).toBeNull();
    expect(r.portas).toBeNull();
    expect(r.avisos[0]).toMatch(/ps não foi encontrado/);
    expect((await varrer({ ...base, plataforma: "windows", exec: exec({}) })).avisos[0]).toMatch(/Windows/);
  });
});
