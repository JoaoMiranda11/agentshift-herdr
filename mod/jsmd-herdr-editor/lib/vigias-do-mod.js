// O alocador de vigias do editor, ligado ao watchFolder de verdade. Único arquivo deste mod que pode chamar
// watchFolder. Teto 4: o editor vigia só a pasta do arquivo à mostra (plano 4.1).
import { watchFolder } from "herdr";
import { criarAlocador } from "./vigias.js";

export const vigias = criarAlocador({ vigiar: (pasta) => watchFolder(pasta), teto: 4 });
