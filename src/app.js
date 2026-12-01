// app.js: interface. Toda a lógica fiscal está em nfe.js; aqui só lemos arquivos e montamos a tela.
// Os dados do XML entram na página sempre como texto (textContent), nunca como HTML.

import {
  ErroNFe,
  lerNFe,
  compararNFe,
  itensParaCSV,
  resumoParaJSON,
  formatarDocumento,
  formatarChave,
  formatarDataHora,
  formatarDecimal,
  formatarMoeda,
  CAMPOS_TOTAIS,
} from './nfe.js';

document.getElementById('aviso-carregamento')?.remove();

// ---------------------------------------------------------------------------
// Utilitários
// ---------------------------------------------------------------------------

function h(tag, props = {}, ...filhos) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const f of filhos.flat()) {
    if (f === null || f === undefined || f === false) continue;
    el.append(f instanceof Node ? f : String(f));
  }
  return el;
}

const ROTULO_STATUS = {
  igual: 'Igual',
  alterado: 'Mudou',
  incluido: 'Entrou',
  removido: 'Saiu',
};
const SIMBOLO_STATUS = { igual: '=', alterado: '~', incluido: '+', removido: '−' };

function etiqueta(status, texto) {
  return h('span', { class: `etiqueta etiqueta--${status}` }, h('span', { 'aria-hidden': 'true' }, SIMBOLO_STATUS[status]), texto ?? ROTULO_STATUS[status]);
}

const traco = () => h('span', { class: 'vazio', 'aria-label': 'vazio' }, '—');

/** Lê o arquivo respeitando o encoding declarado no XML (UTF-8 é o padrão da NF-e). */
async function lerArquivo(arquivo) {
  const buffer = await arquivo.arrayBuffer();
  const inicio = new TextDecoder('latin1').decode(buffer.slice(0, 256));
  const m = /encoding\s*=\s*["']([A-Za-z0-9._-]+)["']/.exec(inicio);
  try {
    return new TextDecoder(m ? m[1] : 'utf-8').decode(buffer);
  } catch {
    return new TextDecoder('utf-8').decode(buffer);
  }
}

function interpretar(texto) {
  const doc = new DOMParser().parseFromString(texto, 'application/xml');
  return lerNFe(doc);
}

function mensagemDeErro(e) {
  if (e instanceof ErroNFe) return e.message;
  console.error(e);
  return 'Não foi possível ler este arquivo. Confira se é um XML de NF-e.';
}

function baixar(conteudo, nome, tipo) {
  const url = URL.createObjectURL(new Blob([conteudo], { type: tipo }));
  const a = h('a', { href: url, download: nome });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function buscarExemplo(nome) {
  const resp = await fetch(`exemplos/${nome}`);
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  return resp.text();
}

const nomeArquivoBase = (nota) => `nfe-${nota.numero ?? 'sem-numero'}-serie-${nota.serie ?? '0'}`;

// ---------------------------------------------------------------------------
// Abas
// ---------------------------------------------------------------------------

const abas = [...document.querySelectorAll('[role="tab"]')];
function ativarAba(aba) {
  for (const a of abas) {
    const ativa = a === aba;
    a.setAttribute('aria-selected', String(ativa));
    a.tabIndex = ativa ? 0 : -1;
    document.getElementById(a.getAttribute('aria-controls')).hidden = !ativa;
  }
}
abas.forEach((aba, i) => {
  aba.addEventListener('click', () => ativarAba(aba));
  aba.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const proxima = abas[(i + (e.key === 'ArrowRight' ? 1 : abas.length - 1)) % abas.length];
    ativarAba(proxima);
    proxima.focus();
  });
});

// ---------------------------------------------------------------------------
// Área de soltar arquivo
// ---------------------------------------------------------------------------

// Impede que o navegador abra o arquivo se ele cair fora da área.
for (const ev of ['dragover', 'drop']) window.addEventListener(ev, (e) => e.preventDefault());

function prepararSoltar(label, aoReceber) {
  const input = label.querySelector('input');
  const nomeEl = label.querySelector('.soltar__arquivo');
  const receber = (arquivo) => {
    if (!arquivo) return;
    nomeEl.textContent = arquivo.name;
    label.classList.add('carregado');
    aoReceber(arquivo);
  };
  input.addEventListener('change', () => receber(input.files[0]));
  label.addEventListener('dragover', (e) => {
    e.preventDefault();
    label.classList.add('arrastando');
  });
  label.addEventListener('dragleave', () => label.classList.remove('arrastando'));
  label.addEventListener('drop', (e) => {
    e.preventDefault();
    label.classList.remove('arrastando');
    receber(e.dataTransfer.files[0]);
  });
  return {
    marcar(nome) {
      nomeEl.textContent = nome;
      label.classList.add('carregado');
    },
  };
}

// ---------------------------------------------------------------------------
// Modo 1: abrir uma nota
// ---------------------------------------------------------------------------

const erroAbrir = document.getElementById('erro-abrir');
const saidaAbrir = document.getElementById('resultado-abrir');

function blocoParte(titulo, parte) {
  if (!parte) {
    return h('section', { class: 'cartao' }, h('h2', { text: titulo }), h('p', { class: 'secao-vazia', text: 'Não informado (comum em NFC-e de consumidor não identificado).' }));
  }
  const itens = [
    [parte.tipoDocumento ?? 'Documento', parte.documento ? formatarDocumento(parte.documento) : null, true],
    ['Razão social / nome', parte.nome],
    ['Nome fantasia', parte.nomeFantasia],
    ['Inscrição estadual', parte.ie],
    ['Município / UF', [parte.municipio, parte.uf].filter(Boolean).join(' / ') || null],
  ].filter(([, v]) => v);
  return h(
    'section',
    { class: 'cartao' },
    h('h2', { text: titulo }),
    h('dl', { class: 'dados dados--lista' }, itens.map(([dt, dd, mono]) => h('div', {}, h('dt', { text: dt }), h('dd', { class: mono ? 'mono' : null, text: dd })))),
  );
}

function blocoIBSCBS(nota) {
  const lista = [...nota.ibscbs.totais, ...nota.ibscbs.outros];
  const porItem = nota.itens.filter((i) => i.ibscbs.length);
  if (!lista.length && !porItem.length) return null;
  const tabela = (linhas, legenda) =>
    h(
      'div',
      { class: 'rolagem', tabindex: '0', role: 'region', 'aria-label': legenda },
      h(
        'table',
        { class: 'tabela-diff' },
        h('caption', { text: legenda }),
        h('thead', {}, h('tr', {}, h('th', { scope: 'col', text: 'Elemento no XML' }), h('th', { scope: 'col', class: 'num', text: 'Valor' }))),
        h('tbody', {}, linhas.map((l) => h('tr', {}, h('td', { class: 'mono', text: l.caminho }), h('td', { class: 'num', text: /^-?\d+(\.\d+)?$/.test(l.valor) ? formatarDecimal(l.valor, 2) : l.valor })))),
      ),
    );
  return h(
    'section',
    { class: 'cartao' },
    h('h2', { text: 'IBS e CBS (Reforma Tributária)' }),
    h('p', { class: 'secao-vazia', text: 'Elementos do XML cujo nome começa com "IBS" ou "CBS", mostrados como estão no arquivo.' }),
    lista.length ? tabela(lista, 'Totais e outros grupos') : null,
    porItem.map((i) => tabela(i.ibscbs, `Item ${i.nItem}: ${i.descricao ?? ''}`)),
  );
}

function mostrarNota(nota) {
  const ide = [
    ['Modelo', nota.modelo ? `${nota.modelo}${nota.descricaoModelo ? ` (${nota.descricaoModelo})` : ''}` : null],
    ['Série', nota.serie],
    ['Número', nota.numero],
    ['Emissão', formatarDataHora(nota.dataEmissao)],
    ['Natureza da operação', nota.naturezaOperacao],
    ['Tipo', nota.tipoOperacao === '0' ? 'Entrada' : nota.tipoOperacao === '1' ? 'Saída' : null],
    ['Ambiente', nota.ambiente === '1' ? 'Produção' : nota.ambiente === '2' ? 'Homologação (testes)' : null],
    ['Protocolo', nota.protocolo ? `${nota.protocolo.numero ?? '—'} · ${nota.protocolo.status ?? ''} ${nota.protocolo.motivo ?? ''}`.trim() : 'Sem protocolo (XML sem nfeProc)'],
  ].filter(([, v]) => v);

  const dv = nota.dv;
  const selo = !dv.formatoValido
    ? h('span', { class: 'dv dv--erro', text: 'Chave ausente ou com tamanho errado' })
    : dv.confere
      ? h('span', { class: 'dv dv--ok' }, h('span', { 'aria-hidden': 'true' }, '✓'), `Dígito verificador confere (${dv.dvCalculado})`)
      : h('span', { class: 'dv dv--erro' }, h('span', { 'aria-hidden': 'true' }, '✕'), `DV não confere: a chave traz ${dv.dvInformado}, o cálculo dá ${dv.dvCalculado}`);

  const totaisVisiveis = CAMPOS_TOTAIS.filter(([c]) => c !== 'vNF' && nota.totais[c] !== null && (Number(nota.totais[c]) !== 0 || ['vICMS', 'vIPI', 'vPIS', 'vCOFINS', 'vProd'].includes(c)));

  const somaItens = nota.itens.reduce((s, i) => s + (Number(i.valorTotal) || 0), 0);

  const tabelaItens = h(
    'div',
    { class: 'rolagem', tabindex: '0', role: 'region', 'aria-label': 'Itens da nota (role para os lados no celular)' },
    h(
      'table',
      { class: 'tabela-itens' },
      h(
        'thead',
        {},
        h(
          'tr',
          {},
          h('th', { scope: 'col', class: 'num', text: 'Item' }),
          h('th', { scope: 'col', text: 'Código' }),
          h('th', { scope: 'col', text: 'Descrição' }),
          h('th', { scope: 'col', text: 'NCM' }),
          h('th', { scope: 'col', text: 'CFOP' }),
          h('th', { scope: 'col', class: 'num', text: 'Quantidade' }),
          h('th', { scope: 'col', class: 'num', text: 'Valor unitário' }),
          h('th', { scope: 'col', class: 'num', text: 'Valor total' }),
        ),
      ),
      h(
        'tbody',
        {},
        nota.itens.map((i) =>
          h(
            'tr',
            {},
            h('td', { class: 'num', text: i.nItem ?? '' }),
            h('td', { class: 'mono', text: i.codigo ?? '' }),
            h('td', { text: i.descricao ?? '' }),
            h('td', { class: 'mono', text: i.ncm ?? '' }),
            h('td', { class: 'mono', text: i.cfop ?? '' }),
            h('td', { class: 'num', text: `${formatarDecimal(i.quantidade, 0, 4)} ${i.unidade ?? ''}`.trim() }),
            h('td', { class: 'num', text: formatarDecimal(i.valorUnitario, 2, 4) }),
            h('td', { class: 'num', text: formatarDecimal(i.valorTotal, 2, 2) }),
          ),
        ),
      ),
      h('tfoot', {}, h('tr', {}, h('td', { colspan: '7', text: `${nota.itens.length} ${nota.itens.length === 1 ? 'item' : 'itens'} · soma dos produtos` }), h('td', { class: 'num', text: formatarDecimal(somaItens, 2, 2) }))),
    ),
  );

  saidaAbrir.replaceChildren(
    h(
      'div',
      { class: 'resultado' },
      nota.avisos.length
        ? h('div', { class: 'aviso aviso--atencao', role: 'status' }, h('strong', { text: 'Pontos de atenção' }), h('ul', { class: 'avisos' }, nota.avisos.map((a) => h('li', { text: a }))))
        : null,
      h(
        'section',
        { class: 'cartao cartao--chave' },
        h('h2', { text: 'Chave de acesso' }),
        h('p', { class: 'chave', text: nota.chaveFormatada ?? '—' }),
        selo,
        h('dl', { class: 'dados' }, ide.map(([dt, dd]) => h('div', {}, h('dt', { text: dt }), h('dd', { text: dd })))),
      ),
      h('div', { class: 'grade-2' }, blocoParte('Emitente', nota.emitente), blocoParte('Destinatário', nota.destinatario)),
      h(
        'section',
        { class: 'cartao' },
        h('h2', { text: 'Totais' }),
        h('div', { class: 'total-nota' }, h('span', { text: 'Valor total da nota (vNF)' }), h('strong', { text: formatarMoeda(nota.totais.vNF) || '—' })),
        h('dl', { class: 'dados' }, totaisVisiveis.map(([c, rotulo]) => h('div', {}, h('dt', { text: rotulo }), h('dd', { class: 'num', text: formatarMoeda(nota.totais[c]) })))),
      ),
      blocoIBSCBS(nota),
      h(
        'section',
        { class: 'cartao' },
        h(
          'div',
          { class: 'barra-acoes' },
          h('h2', { text: 'Itens' }),
          h(
            'div',
            { class: 'acoes', style: 'margin-top:0' },
            h('button', { class: 'botao', type: 'button', onclick: () => baixar(itensParaCSV(nota), `${nomeArquivoBase(nota)}-itens.csv`, 'text/csv;charset=utf-8') }, 'Baixar itens (CSV)'),
            h('button', { class: 'botao botao--secundario', type: 'button', onclick: () => baixar(resumoParaJSON(nota), `${nomeArquivoBase(nota)}-resumo.json`, 'application/json') }, 'Baixar resumo (JSON)'),
          ),
        ),
        nota.itens.length ? tabelaItens : h('p', { class: 'secao-vazia', text: 'Nenhum item encontrado.' }),
      ),
    ),
  );
}

function abrirTexto(texto) {
  erroAbrir.textContent = '';
  try {
    mostrarNota(interpretar(texto));
  } catch (e) {
    saidaAbrir.replaceChildren();
    erroAbrir.textContent = mensagemDeErro(e);
  }
}

const soltarUnica = prepararSoltar(document.querySelector('[data-alvo="unica"]'), async (arquivo) => abrirTexto(await lerArquivo(arquivo)));

document.getElementById('exemplo-abrir').addEventListener('click', async () => {
  try {
    abrirTexto(await buscarExemplo('nfe-exemplo-v1.xml'));
    soltarUnica.marcar('exemplos/nfe-exemplo-v1.xml');
  } catch {
    erroAbrir.textContent = 'Não foi possível carregar o exemplo. Abra a página por um servidor local (veja o README).';
  }
});

// ---------------------------------------------------------------------------
// Modo 2: comparar duas notas
// ---------------------------------------------------------------------------

const erroComparar = document.getElementById('erro-comparar');
const saidaComparar = document.getElementById('resultado-comparar');
const notas = { a: null, b: null };
let soDiferencas = true;

function valorExibido(valor, tipo, campo = '') {
  if (valor === null || valor === undefined || valor === '') return traco();
  if (campo === 'chave') return h('span', { class: 'mono', text: formatarChave(valor) });
  if (campo === 'dataEmissao') return formatarDataHora(valor);
  if (campo.endsWith('.documento')) return h('span', { class: 'mono', text: formatarDocumento(valor) });
  if (tipo === 'decimal') return h('span', { class: 'num', text: formatarDecimal(valor, 2, 10) });
  return String(valor);
}

function celulaDepois(l) {
  const cel = h('td', { class: l.tipo === 'decimal' ? 'num' : null }, valorExibido(l.depois, l.tipo, l.campo));
  if (l.diferenca !== undefined) {
    cel.append(h('span', { class: 'delta', text: `${l.diferenca > 0 ? '+' : ''}${formatarDecimal(l.diferenca, 2, 10)}` }));
  }
  return cel;
}

function tabelaComparacao(linhas, legenda) {
  const visiveis = soDiferencas ? linhas.filter((l) => l.status !== 'igual') : linhas;
  if (!visiveis.length) return h('p', { class: 'secao-vazia', text: 'Nenhuma diferença.' });
  return h(
    'div',
    { class: 'rolagem', tabindex: '0', role: 'region', 'aria-label': legenda },
    h(
      'table',
      { class: 'tabela-diff' },
      h('thead', {}, h('tr', {}, h('th', { scope: 'col', text: 'Campo' }), h('th', { scope: 'col', text: 'Nota A' }), h('th', { scope: 'col', text: 'Nota B' }), h('th', { scope: 'col', text: 'Situação' }))),
      h(
        'tbody',
        {},
        visiveis.map((l) =>
          h(
            'tr',
            { class: `linha--${l.status}` },
            h('th', { scope: 'row', text: l.rotulo }),
            h('td', { class: `${l.tipo === 'decimal' ? 'num' : ''} ${l.status === 'alterado' ? 'antes-riscado' : ''}`.trim() || null }, valorExibido(l.antes, l.tipo, l.campo)),
            celulaDepois(l),
            h('td', {}, etiqueta(l.status)),
          ),
        ),
      ),
    ),
  );
}

function mostrarComparacao() {
  const { a, b } = notas;
  const d = compararNFe(a, b);
  const r = d.resumo;

  const itensVisiveis = soDiferencas ? d.itens.filter((i) => i.status !== 'igual') : d.itens;
  const nada = Object.entries(r).every(([k, v]) => k === 'itensIguais' || v === 0);

  const titulo = (nota) => `nº ${nota.numero ?? '—'} · série ${nota.serie ?? '—'} · ${formatarMoeda(nota.totais.vNF) || 'sem vNF'}`;

  saidaComparar.replaceChildren(
    h(
      'div',
      { class: 'resultado' },
      h(
        'section',
        { class: 'cartao cartao--chave' },
        h('h2', { text: 'Resumo da comparação' }),
        h('dl', { class: 'dados' }, h('div', {}, h('dt', { text: 'Nota A (antes)' }), h('dd', { text: titulo(a) })), h('div', {}, h('dt', { text: 'Nota B (depois)' }), h('dd', { text: titulo(b) }))),
        h(
          'div',
          { class: 'placar', style: 'margin-top:16px' },
          nada ? etiqueta('igual', 'As notas são iguais nos campos comparados') : null,
          r.camposCabecalhoAlterados ? etiqueta('alterado', `${r.camposCabecalhoAlterados} no cabeçalho`) : null,
          r.totaisAlterados ? etiqueta('alterado', `${r.totaisAlterados} nos totais`) : null,
          r.ibscbsAlterados ? etiqueta('alterado', `${r.ibscbsAlterados} em IBS/CBS`) : null,
          r.itensAlterados ? etiqueta('alterado', `${r.itensAlterados} ${r.itensAlterados === 1 ? 'item mudou' : 'itens mudaram'}`) : null,
          r.itensIncluidos ? etiqueta('incluido', `${r.itensIncluidos} ${r.itensIncluidos === 1 ? 'item entrou' : 'itens entraram'}`) : null,
          r.itensRemovidos ? etiqueta('removido', `${r.itensRemovidos} ${r.itensRemovidos === 1 ? 'item saiu' : 'itens saíram'}`) : null,
          r.itensIguais ? etiqueta('igual', `${r.itensIguais} ${r.itensIguais === 1 ? 'item igual' : 'itens iguais'}`) : null,
        ),
        h(
          'label',
          { class: 'alternar', style: 'margin-top:12px' },
          h('input', {
            type: 'checkbox',
            checked: soDiferencas,
            onchange: (e) => {
              soDiferencas = e.target.checked;
              mostrarComparacao();
              saidaComparar.querySelector('.alternar input')?.focus();
            },
          }),
          'Mostrar só o que mudou',
        ),
      ),
      [...a.avisos.map((x) => `Nota A: ${x}`), ...b.avisos.map((x) => `Nota B: ${x}`)].length
        ? h('div', { class: 'aviso aviso--atencao', role: 'status' }, h('strong', { text: 'Pontos de atenção' }), h('ul', { class: 'avisos' }, [...a.avisos.map((x) => `Nota A: ${x}`), ...b.avisos.map((x) => `Nota B: ${x}`)].map((x) => h('li', { text: x }))))
        : null,
      h('section', { class: 'cartao' }, h('h2', { text: 'Cabeçalho' }), tabelaComparacao(d.cabecalho, 'Diferenças no cabeçalho')),
      h('section', { class: 'cartao' }, h('h2', { text: 'Totais' }), tabelaComparacao(d.totais, 'Diferenças nos totais')),
      d.ibscbs.length ? h('section', { class: 'cartao' }, h('h2', { text: 'IBS e CBS' }), tabelaComparacao(d.ibscbs, 'Diferenças em IBS/CBS')) : null,
      h(
        'section',
        { class: 'cartao' },
        h('h2', { text: 'Itens (pareados pelo número do item)' }),
        itensVisiveis.length
          ? itensVisiveis.map((i) =>
              h(
                'div',
                { class: 'item-diff' },
                h('div', { class: 'item-diff__topo' }, h('span', { class: 'item-diff__numero', text: `Item ${i.nItem}` }), h('span', { text: i.descricao ?? '' }), etiqueta(i.status)),
                tabelaComparacao(i.status === 'igual' || i.status === 'alterado' ? [...i.campos, ...i.ibscbs] : [...i.campos, ...i.ibscbs].filter((c) => c.antes !== null || c.depois !== null), `Item ${i.nItem}`),
              ),
            )
          : h('p', { class: 'secao-vazia', text: 'Nenhum item com diferença.' }),
      ),
    ),
  );
}

function atualizarComparacao() {
  erroComparar.textContent = '';
  if (notas.a && notas.b) mostrarComparacao();
  else saidaComparar.replaceChildren(h('p', { class: 'secao-vazia', style: 'margin-top:20px', text: notas.a || notas.b ? 'Falta escolher a outra nota.' : '' }));
}

function receberParaComparar(lado) {
  return async (arquivo) => {
    try {
      notas[lado] = interpretar(await lerArquivo(arquivo));
      atualizarComparacao();
    } catch (e) {
      notas[lado] = null;
      saidaComparar.replaceChildren();
      erroComparar.textContent = `Nota ${lado.toUpperCase()}: ${mensagemDeErro(e)}`;
    }
  };
}

const soltarA = prepararSoltar(document.querySelector('[data-alvo="a"]'), receberParaComparar('a'));
const soltarB = prepararSoltar(document.querySelector('[data-alvo="b"]'), receberParaComparar('b'));

document.getElementById('exemplo-comparar').addEventListener('click', async () => {
  try {
    const [ta, tb] = await Promise.all([buscarExemplo('nfe-exemplo-v1.xml'), buscarExemplo('nfe-exemplo-v2.xml')]);
    notas.a = interpretar(ta);
    notas.b = interpretar(tb);
    soltarA.marcar('exemplos/nfe-exemplo-v1.xml');
    soltarB.marcar('exemplos/nfe-exemplo-v2.xml');
    atualizarComparacao();
  } catch (e) {
    erroComparar.textContent = e instanceof ErroNFe ? e.message : 'Não foi possível carregar os exemplos. Abra a página por um servidor local (veja o README).';
  }
});

// Atalho para demonstração: ?exemplo=abrir ou ?exemplo=comparar abre a página já com os exemplos.
const pedidoExemplo = new URLSearchParams(location.search).get('exemplo');
if (pedidoExemplo === 'comparar') {
  ativarAba(document.getElementById('aba-comparar'));
  document.getElementById('exemplo-comparar').click();
} else if (pedidoExemplo === 'abrir') {
  document.getElementById('exemplo-abrir').click();
}
