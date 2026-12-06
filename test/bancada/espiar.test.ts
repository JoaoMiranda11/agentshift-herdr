// O espiar na janela isolada: com a barra escondida (`layout.hide sidebar`), o ponteiro na borda esquerda abre o overlay
// `agentshift-espiar`; ao sair dele, fecha. O ponteiro anda por XTEST sem clicar. AS_CAPTURAS=<pasta> guarda a captura.
import { execFile } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { instalar } from "../../instalar.ts";
import { abrirJanela, temBancadaDeJanela, type Janela } from "./app.ts";
import { nucleoIsolado, type NucleoIsolado } from "./nucleo.ts";

const dorme = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const ate = async (f: () => Promise<boolean>, ms = 10_000, oQue = "a condição") => {
  const limite = Date.now() + ms;
  while (!(await f())) {
    if (Date.now() > limite) throw new Error(`${oQue} não chegou a tempo`);
    await dorme(100);
  }
};

function displayDa(casa: string): Record<string, string> {
  for (const d of readdirSync("/proc")) {
    if (!/^\d+$/.test(d)) continue;
    try {
      const env = readFileSync(`/proc/${d}/environ`, "utf8").split("\0");
      if (!env.includes(`HERDR_APP_HOME=${casa}`)) continue;
      const v = env.find((x) => x.startsWith("DISPLAY="));
      const a = env.find((x) => x.startsWith("XAUTHORITY="));
      if (v) return { DISPLAY: v.slice(8), ...(a ? { XAUTHORITY: a.slice(11) } : {}) };
    } catch {
      // outro usuário ou já saiu
    }
  }
  throw new Error("não achei o DISPLAY da bancada");
}

// Move o ponteiro para (x, y) da tela virtual, sem clicar (a janela fica em (0, 0): sem gerenciador de janelas).
const PONTEIRO = `
import ctypes, sys, time
x = ctypes.CDLL("libX11.so.6"); t = ctypes.CDLL("libXtst.so.6")
x.XOpenDisplay.restype = ctypes.c_void_p
t.XTestFakeMotionEvent.argtypes = None
d = x.XOpenDisplay(None)
if not d: sys.exit("sem display")
class Atributos(ctypes.Structure):
    _fields_ = [("x", ctypes.c_int), ("y", ctypes.c_int), ("width", ctypes.c_int), ("height", ctypes.c_int),
                ("border_width", ctypes.c_int), ("depth", ctypes.c_int), ("visual", ctypes.c_void_p), ("root", ctypes.c_ulong),
                ("class_", ctypes.c_int), ("bit_gravity", ctypes.c_int), ("win_gravity", ctypes.c_int), ("backing_store", ctypes.c_int),
                ("backing_planes", ctypes.c_ulong), ("backing_pixel", ctypes.c_ulong), ("save_under", ctypes.c_int),
                ("colormap", ctypes.c_ulong), ("map_installed", ctypes.c_int), ("map_state", ctypes.c_int),
                ("all_event_masks", ctypes.c_long), ("your_event_mask", ctypes.c_long), ("do_not_propagate_mask", ctypes.c_long),
                ("override_redirect", ctypes.c_int), ("screen", ctypes.c_void_p)]
x.XDefaultRootWindow.restype = ctypes.c_ulong
raiz = x.XDefaultRootWindow(ctypes.c_void_p(d))
r, p, filhos, n = ctypes.c_ulong(), ctypes.c_ulong(), ctypes.POINTER(ctypes.c_ulong)(), ctypes.c_uint()
x.XQueryTree(ctypes.c_void_p(d), ctypes.c_ulong(raiz), ctypes.byref(r), ctypes.byref(p), ctypes.byref(filhos), ctypes.byref(n))
melhor = (0, 0, 0)
for i in range(n.value):
    a = Atributos()
    x.XGetWindowAttributes(ctypes.c_void_p(d), ctypes.c_ulong(filhos[i]), ctypes.byref(a))
    if a.map_state == 2 and a.width * a.height > melhor[2]: melhor = (a.x, a.y, a.width * a.height)
ox, oy = melhor[0], melhor[1]
for p in sys.argv[1:]:
    a, b = p.split(",")
    t.XTestFakeMotionEvent(ctypes.c_void_p(d), -1, ox + int(a), oy + int(b), 0)
    x.XFlush(ctypes.c_void_p(d)); time.sleep(0.15)
x.XCloseDisplay(ctypes.c_void_p(d))
`;
const moverPonteiro = (casa: string, ...pontos: [number, number][]) =>
  new Promise<void>((ok, falha) =>
    execFile("python3", ["-I", "-c", PONTEIRO, ...pontos.map(([a, b]) => `${a},${b}`)], { env: { ...displayDa(casa), PATH: process.env.PATH ?? "" }, timeout: 10_000 }, (e, _o, err) =>
      e ? falha(new Error(err || e.message)) : ok()),
  );

describe.skipIf(!temBancadaDeJanela())("espiar na janela isolada", () => {
  let nucleo: NucleoIsolado;
  let j: Janela;
  const raiz = mkdtempSync(join(process.env.XDG_RUNTIME_DIR || tmpdir(), "as-espiar-"));
  const capturas = process.env.AS_CAPTURAS || join(raiz, "capturas");
  mkdirSync(capturas, { recursive: true });
  const overlays = async () => ((await j.status()).overlays ?? []) as unknown[];

  beforeAll(async () => {
    nucleo = await nucleoIsolado();
    j = await abrirJanela({ nucleo, preparar: (casa) => void instalar({ casa }) });
    await j.fazer("layout.switch", { name: "agentshift-mod" });
    await ate(async () => (await j.status()).layout === "agentshift-mod", 10_000, "o layout agentshift-mod");
    await j.fazer("space.new", { name: "a", folder: raiz });
  });
  afterAll(async () => {
    await j?.fechar();
    await nucleo?.parar();
    rmSync(raiz, { recursive: true, force: true });
  });

  it("com a barra à mostra, o ponteiro na borda não abre nada", async () => {
    expect((await j.status()).errors).toEqual([]);
    await moverPonteiro(j.casa, [600, 400], [2, 400]);
    await dorme(500);
    expect(await overlays()).toHaveLength(0);
  });

  it("com a barra escondida, o ponteiro na borda abre o overlay; ao sair dele, fecha", async () => {
    await j.fazer("layout.hide", { id: "sidebar" });
    await moverPonteiro(j.casa, [900, 400]);
    await dorme(300);
    await moverPonteiro(j.casa, [2, 400]);
    await ate(async () => (await overlays()).length === 1, 5000, "o overlay do espiar");
    await moverPonteiro(j.casa, [100, 400]); // dentro da barra: continua aberto
    await dorme(600); // a mola chega
    expect(await overlays()).toHaveLength(1);
    await j.captura(join(capturas, "m1-espiar.png"));
    await moverPonteiro(j.casa, [900, 400]);
    await ate(async () => (await overlays()).length === 0, 5000, "o overlay fechar");
    expect((await j.status()).errors).toEqual([]);
  });
});
