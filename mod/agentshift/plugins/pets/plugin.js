// O gerenciador liga as duas vistas e os dois pontos de extensão da barra juntos.
import { iconeDoAgente, botaoDoCabecalho } from "./vista.js";
import { Carta } from "./carta.js";
import { Colecao } from "./colecao-vista.js";

export default {
  id: "pets", nome: "Pets",
  barra: { iconeDoAgente, botaoDoCabecalho },
  vistas: { "pets-carta": Carta, "pets-colecao": Colecao },
};
