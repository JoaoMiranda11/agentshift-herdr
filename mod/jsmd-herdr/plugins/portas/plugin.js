// Plugin `portas` (Q1, D81 revisado): a janela Portas do painel da direita, embutida e com vista. Sem ele, nem a aba,
// nem a tecla, nem o bloco do layout existem (Q5). O bloco e a tecla estão no `plugin.json` (o instalador gera o
// layout e junta a tecla ao keys.json); aqui vão a vista e a aba.
import { Portas } from "./vista.js";

export default {
  id: "portas",
  nome: "Portas",
  vistas: { portas: Portas },
  janelas: [{ id: "portas", nome: "Portas", icone: "globe", vista: "portas", tecla: "ctrl-alt-6", posicao: 55 }],
};
