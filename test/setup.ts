// Antes de cada arquivo de teste: todos os plugins embutidos "instalados" (o índice do repositório vem vazio) e o
// editor como plugin de pasta própria instalado; e o instalador confere o plugin novo com um herdr-app falso (a bancada passa o de
// verdade explicitamente).
import { fileURLToPath } from "node:url";
import { usarPlugins } from "../mod/jsmd-herdr/lib/registro.js";
import { TODOS } from "./plugins.ts";

usarPlugins(TODOS);
process.env.JSMD_HERDR_HERDR_APP ??= fileURLToPath(new URL("./fixtures/herdr-app-falso.sh", import.meta.url));
