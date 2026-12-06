// Como entregar um aviso: o do sistema (notify-send) quando a janela não está em uso; senão dentro dela.
const URGENCIA = { error: "critical", warning: "normal", info: "low", success: "low" };
const LIMITE = 200;

export function comoAvisar(janela) {
  return janela && janela.active === false ? "sistema" : "janela";
}

const cortar = (s) => Array.from(String(s ?? "")).slice(0, LIMITE).join("");

export function argsDoNotifySend(p) {
  const args = ["--app-name=AgentShift", `--urgency=${URGENCIA[p?.level] ?? "low"}`, cortar(p?.title)];
  const corpo = cortar(p?.body);
  if (corpo) args.push(corpo);
  return args;
}
