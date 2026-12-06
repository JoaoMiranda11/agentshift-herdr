// O alocador de vigias do mod, ligado ao watchFolder de verdade. Único arquivo que pode chamar watchFolder:
// o teto de 64 é do app inteiro, então todas as vistas passam por este mesmo alocador.
import { watchFolder } from "herdr";
import { criarAlocador } from "./vigias.js";

export const vigias = criarAlocador({ vigiar: (pasta) => watchFolder(pasta) });
