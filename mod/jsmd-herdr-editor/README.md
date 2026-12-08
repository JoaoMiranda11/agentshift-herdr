# jsmd-herdr-editor

O editor de arquivos do jsmd-herdr: um plugin de pasta própria do `jsmd-herdr` porque o `focusable` do `mod.json` vale para o mod
inteiro (D46). Abre como aba central do herdr-app, com os arquivos numa faixa de abas. Adaptado do `file-editor` do
Herdr Power Tools (D55, D72); o que veio e o que mudou está no `THIRD_PARTY.md` da raiz.

## Como abrir

### Aba nova

```js
run("tab.new", {
  mod: "jsmd-herdr-editor",
  name: "app.ts",                 // opcional: o nome da aba (o editor troca pelo do arquivo à mostra)
  space: "<id do espaço>",        // opcional
  props: {
    id: "ed-<algo único>",        // obrigatório: nosso id (o tab.new não devolve o da aba)
    caminho: "/abs/app.ts",       // absoluto
    linha: 42,                    // opcional, de 1
    coluna: 7,                    // opcional, de 1
    maquina: null,                // opcional: a máquina (o `machine` do espaço); null é esta
  },
});
```

O `id` dá nome ao arquivo do estado, `<casa>/data/jsmd-herdr-editor/<id>.json`: as abas abertas e o texto não salvo
de cada uma. Use um id novo por editor (`lib/links.js` tem `novoId()`; copie a forma `ed-<base36>-<6 letras>`). O
arquivo dos props só abre na primeira vez: depois de um reinício vale o que o estado guardou. Sem `id`, o editor
mostra só um aviso.

### Editor já aberto

O comando do mod só chega a uma cópia à mostra, então o caminho de quem está fora do editor é o pedido em `shared`,
seguido da seleção da aba:

```js
publicar("jsmd-herdr-editor.pedido", { tab: "<id da aba do editor>", caminho: "/abs/app.ts", linha: 42, coluna: null, maquina: null, em: Date.now() });
run("tab.select", { id: "<id da aba do editor>" });
```

No lugar de `tab`, `id: "<id nosso>"` também serve. O editor atende o pedido no próximo desenho, se ele tiver menos de
10 s e for para a aba em foco (ou para o id dele), e apaga a chave. A aba de um editor se acha em `panes()`
(`mod === "jsmd-herdr-editor"`); `lib/links.js` tem `escolherEditor()`, que prefere o editor do espaço.

Com o editor à mostra, o comando `jsmd-herdr-editor.abrir:<caminho>[:linha]` também abre.

### Link no terminal

`link.js` trata o ctrl-clique num caminho de arquivo (`src/app.ts:42`, `:42:7`, `(42,7)`, `#L42`, `:5-12`): manda o
pedido ao editor do espaço do terminal ou abre um editor novo ali. Pasta, arquivo que não existe, binário e terminal
fora de aba passam ao próximo tratador. O herdr põe o mod nos `link_handlers` do layout pessoal na primeira vez.

## Teclas

O mod instala as dele (`lib/teclas.js`, `cx.bind_keys`), sem mexer no `keys.json`: ctrl-s salvar, ctrl-f buscar,
ctrl-h trocar, f3 e shift-f3 busca seguinte e anterior, esc fecha a busca, ctrl-shift-v prévia, ctrl-w fecha a aba de
arquivo, ctrl-/ comenta, alt-cima e alt-baixo movem a linha, ctrl-shift-d duplica, ctrl-d próxima igual, alt-f3 e
alt-shift-f3 mudança seguinte e anterior desde o commit, ctrl-pageup e ctrl-pagedown trocam de aba; em Markdown,
ctrl-b, ctrl-i, ctrl-e, ctrl-k, ctrl-shift-x e ctrl-shift-7/8/9. Vários cursores são os do `Editor` nativo
(alt-clique, ctrl-alt-cima e ctrl-alt-baixo). Comandos da paleta: salvar, prévia, quebra de linha, abrir link, reler.

## Orçamento

- Nada lê com a aba escondida: a restauração e as leituras começam no primeiro desenho (`lib/presenca.js`); escondida,
  a cópia solta a vigia.
- O arquivo à mostra é relido quando a pasta dele muda (`watchFolder` pelo alocador do mod, teto 4), quando o texto
  ganha o teclado e quando a aba é mostrada. Vigia recusada vira modo manual, com o botão Reler.
- Arquivo acima de 1 MiB vira aviso. Arquivo de outra máquina abre só para leitura.
- Prévia de Markdown e CSV é desenhada no mod. Imagem que o app lê (png, jpg, gif, webp, svg, bmp, ico) é copiada
  para `<casa>/data/jsmd-herdr-editor/previa/`; as outras pedem o ImageMagick (`magick`), e o PDF pede o Poppler
  (`pdfinfo` e `pdftoppm`). Sem a ferramenta, a vista diz o que falta. Nenhum servidor nem processo fica de pé.
