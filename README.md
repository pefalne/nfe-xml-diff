# nfe-xml-diff

[![CI](https://img.shields.io/github/actions/workflow/status/pefalne/nfe-xml-diff/ci.yml?branch=main&label=CI)](https://github.com/pefalne/nfe-xml-diff/actions/workflows/ci.yml) [![CodeQL](https://img.shields.io/github/actions/workflow/status/pefalne/nfe-xml-diff/codeql.yml?branch=main&label=CodeQL)](https://github.com/pefalne/nfe-xml-diff/actions/workflows/codeql.yml)

Página estática que abre e compara XML de **NF-e e NFC-e** (modelos 55 e 65, layout 4.00) direto no navegador.
Você arrasta o arquivo e vê a nota em português claro. Se quiser, solta duas versões e vê o que mudou entre elas.

**Usar agora:** https://pefalne.github.io/nfe-xml-diff/ (ou já com exemplo: [abrir](https://pefalne.github.io/nfe-xml-diff/?exemplo=abrir) · [comparar](https://pefalne.github.io/nfe-xml-diff/?exemplo=comparar))

![Comparação de duas NF-e: resumo do que mudou, entrou e saiu](docs/comparar.png)

Não tem build, framework nem backend: só HTML, CSS e JavaScript (ES modules).

## Privacidade: o XML não sai do seu computador

O arquivo é lido pelo próprio navegador com a File API e o `DOMParser`. Nenhum dado da nota é enviado para servidor
algum, e nada fica salvo: fechou a aba, acabou. Dá para conferir no código (`src/app.js` não faz nenhuma requisição
com o conteúdo do XML) ou na aba Rede do navegador.

As únicas requisições externas são as fontes do Google Fonts (Schibsted Grotesk e IBM Plex Mono) e, no botão
"Ver com exemplo", os arquivos de `exemplos/` do próprio site.

## O que faz

**Abrir uma nota**

- Chave de acesso em grupos de 4 e **conferência do dígito verificador** (módulo 11, pesos 2 a 9 da direita para a esquerda; resto 0 ou 1 dá DV 0).
- Modelo, série, número, data de emissão, natureza da operação, ambiente e protocolo de autorização (quando o XML é `nfeProc`).
- Emitente e destinatário: CNPJ/CPF formatado, razão social, IE, município e UF.
- Valor total (vNF) e totais de ICMS, IPI, PIS, COFINS e os demais que vierem preenchidos.
- Tabela de itens: código, descrição, NCM, CFOP, quantidade, valor unitário e valor total.
- **IBS e CBS (Reforma Tributária):** a ferramenta procura qualquer elemento cujo nome comece com `IBS` ou `CBS` (no total, nos itens e em outros grupos) e mostra os valores exatamente como estão no XML. Ela não presume os nomes das tags da NT 2025.002; se a nota não tiver esses grupos, a seção não aparece.
- **Pontos de atenção:** avisa quando algo não bate, por exemplo a chave indicar um número ou CNPJ diferente do que está na nota, a chave do protocolo ser outra, o layout não ser 4.00, faltar o namespace ou a nota ser de homologação.

**Comparar duas notas**

- Diferenças campo a campo no cabeçalho, nos totais, em IBS/CBS e nos itens (pareados por `nItem`).
- Cada campo aparece como **Igual**, **Mudou**, **Entrou** ou **Saiu**, com a diferença numérica quando é valor.
- Opção para mostrar só o que mudou.

**Exportar**

- Itens em **CSV** pronto para o Excel: separador `;`, vírgula decimal, BOM UTF-8 e quebra de linha CRLF. Textos que começam com `=`, `+`, `-` ou `@` recebem um apóstrofo na frente para o Excel não executá-los como fórmula.
- Resumo completo em **JSON** (os valores ficam como texto, iguais ao XML, para não perder casas decimais).

**Mensagens de erro claras**, por exemplo: "Este arquivo não é uma NF-e: falta o elemento infNFe." Também reconhece
quando o arquivo é um evento (cancelamento, carta de correção), um resumo (`resNFe`) ou um XML quebrado.

Aceita `nfeProc` (nota autorizada, com `protNFe`) e `NFe` solta, com ou sem o namespace
`http://www.portalfiscal.inf.br/nfe`. Respeita o `encoding` declarado no XML (UTF-8 é o padrão).

## Como usar

Os navegadores bloqueiam ES modules abertos direto do disco (`file://`), então rode um servidor local na pasta do projeto:

```bash
python3 -m http.server 8000
# ou
npx serve .
```

Abra `http://localhost:8000`, arraste um XML ou clique em **Ver com exemplo**.

Atalhos para demonstração: `?exemplo=abrir` e `?exemplo=comparar` abrem a página já com os exemplos.

Também funciona em qualquer hospedagem estática (GitHub Pages, Netlify, Vercel), sem configuração.

## Exemplos

`exemplos/nfe-exemplo-v1.xml` e `exemplos/nfe-exemplo-v2.xml` são notas **fictícias**, de homologação, sem valor fiscal:
CNPJs de teste (11.222.333/0001-81 e 11.444.777/0001-61), nomes inventados e assinatura ausente. A v2 é a v1 com o
café mais caro e um item a mais (leite), para mostrar a comparação. A v1 está como `nfeProc` e a v2 como `NFe` solta.

Os dois arquivos são gerados por `npm run exemplos` (`scripts/gerar-exemplos.mjs`), que calcula impostos, totais e o
DV da chave com a mesma função usada na página.

## Testes

```bash
npm install
npm test
```

`npm test` roda `node --test` (Node 20 ou mais novo). Os testes ficam em `test/nfe.test.js` e cobrem o DV da chave
(comparado com uma segunda implementação em 500 chaves aleatórias), formatação, leitura dos exemplos, mensagens de
erro, a busca genérica de IBS/CBS, o CSV, o JSON e a comparação.

**Por que `@xmldom/xmldom`?** Toda a lógica fiscal está em `src/nfe.js` e só depende de um `Document` já parseado.
No navegador quem faz isso é o `DOMParser`; no Node não existe parser de XML nativo. Escrever um parser mínimo seria
mais código para manter e testaria um parser caseiro, não o comportamento real com namespaces e entidades. O
`@xmldom/xmldom` implementa a mesma API DOM do navegador, é a escolha padrão no ecossistema e entra só como
`devDependency`: a página publicada continua sem nenhuma dependência.

## Estrutura

```
index.html                página
src/nfe.js                lógica pura: leitura, DV, formatação, IBS/CBS, CSV, JSON, comparação
src/app.js                interface (arquivos, abas, montagem da tela)
src/estilo.css            visual, com modo escuro automático
exemplos/                 dois XMLs fictícios
scripts/gerar-exemplos.mjs gerador dos exemplos
test/nfe.test.js          testes (node --test)
```

## Limitações

- **Não valida a assinatura digital** nem o certificado do emitente.
- **Não valida o schema XSD** da SEFAZ: um XML pode abrir aqui e mesmo assim ser rejeitado.
- **Não consulta a SEFAZ**: não diz se a nota foi cancelada ou se está autorizada hoje. Para isso, use o portal oficial.
- Os itens são comparados pelo número do item (`nItem`). Se um item for inserido no meio, os seguintes aparecem como alterados.
- Em arquivos com várias notas (lote), só a primeira é lida.
- O suporte a IBS/CBS é genérico (por nome de elemento) e não confere regras de cálculo.
- Pensado para o layout 4.00; versões antigas abrem com aviso e podem ficar incompletas.

## Licença

[MIT](LICENSE) © 2026 Pedro Francisco Alves Neto
