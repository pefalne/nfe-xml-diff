// nfe.js: lógica pura para ler e comparar XML de NF-e/NFC-e (modelos 55 e 65, layout 4.00).
// Não usa nada do navegador além de um Document já parseado, então roda igual no Node
// (com @xmldom/xmldom) e no navegador (com DOMParser).

export const NS_NFE = 'http://www.portalfiscal.inf.br/nfe';

export class ErroNFe extends Error {
  constructor(mensagem) {
    super(mensagem);
    this.name = 'ErroNFe';
  }
}

// ---------------------------------------------------------------------------
// Utilitários de DOM (só o básico, compatível com navegador e xmldom)
// ---------------------------------------------------------------------------

function nomeLocal(el) {
  return el.localName || String(el.nodeName).replace(/^.*:/, '');
}

function ehDaNFe(el) {
  // Aceita o namespace oficial ou nenhum namespace (há sistemas que exportam sem ele).
  return el.namespaceURI === NS_NFE || !el.namespaceURI;
}

function filhosElementos(el) {
  const lista = [];
  if (!el) return lista;
  for (let n = el.firstChild; n; n = n.nextSibling) {
    if (n.nodeType === 1) lista.push(n);
  }
  return lista;
}

function filho(el, nome) {
  for (const c of filhosElementos(el)) {
    if (nomeLocal(c) === nome && ehDaNFe(c)) return c;
  }
  return null;
}

function filhos(el, nome) {
  return filhosElementos(el).filter((c) => nomeLocal(c) === nome && ehDaNFe(c));
}

function caminho(el, rota) {
  let atual = el;
  for (const parte of rota.split('/')) {
    atual = filho(atual, parte);
    if (!atual) return null;
  }
  return atual;
}

function texto(el, rota) {
  const alvo = rota ? caminho(el, rota) : el;
  if (!alvo) return null;
  const t = String(alvo.textContent ?? '').trim();
  return t === '' ? null : t;
}

function descendentes(el, nome) {
  let lista = el.getElementsByTagNameNS ? el.getElementsByTagNameNS(NS_NFE, nome) : [];
  if (!lista.length) lista = el.getElementsByTagName(nome);
  return Array.from(lista);
}

// Primeiro descendente com esse nome dentro de um grupo (ex.: vICMS dentro de ICMS/ICMS00).
function valorNoGrupo(el, grupo, campo) {
  const g = filho(el, grupo);
  if (!g) return null;
  const achados = descendentes(g, campo);
  return achados.length ? texto(achados[0]) : null;
}

// ---------------------------------------------------------------------------
// Chave de acesso
// ---------------------------------------------------------------------------

/** Calcula o DV (módulo 11, pesos 2 a 9 da direita para a esquerda; resto 0 ou 1 → 0). */
export function calcularDV(chave43) {
  const s = String(chave43);
  if (!/^\d{43}$/.test(s)) throw new ErroNFe('Para calcular o DV são necessários 43 dígitos.');
  let soma = 0;
  let peso = 2;
  for (let i = s.length - 1; i >= 0; i--) {
    soma += Number(s[i]) * peso;
    peso = peso === 9 ? 2 : peso + 1;
  }
  const resto = soma % 11;
  return resto < 2 ? 0 : 11 - resto;
}

/** Valida a chave de 44 dígitos e devolve os detalhes da conferência do DV. */
export function validarChave(chave) {
  const s = String(chave ?? '').replace(/\D/g, '');
  if (s.length !== 44) {
    return { formatoValido: false, dvInformado: null, dvCalculado: null, confere: false };
  }
  const dvCalculado = calcularDV(s.slice(0, 43));
  const dvInformado = Number(s[43]);
  return { formatoValido: true, dvInformado, dvCalculado, confere: dvInformado === dvCalculado };
}

/** Separa a chave nas partes definidas no Manual de Orientação do Contribuinte. */
export function decomporChave(chave) {
  const s = String(chave ?? '').replace(/\D/g, '');
  if (s.length !== 44) return null;
  return {
    cUF: s.slice(0, 2),
    anoMes: s.slice(2, 6),
    documento: s.slice(6, 20),
    modelo: s.slice(20, 22),
    serie: s.slice(22, 25),
    numero: s.slice(25, 34),
    tipoEmissao: s.slice(34, 35),
    codigoNumerico: s.slice(35, 43),
    dv: s.slice(43, 44),
  };
}

// ---------------------------------------------------------------------------
// Formatação
// ---------------------------------------------------------------------------

export function formatarChave(chave) {
  const s = String(chave ?? '').replace(/\D/g, '');
  return s.replace(/(\d{4})(?=\d)/g, '$1 ');
}

export function formatarCNPJ(cnpj) {
  const s = String(cnpj ?? '').replace(/\D/g, '');
  if (s.length !== 14) return cnpj ?? '';
  return `${s.slice(0, 2)}.${s.slice(2, 5)}.${s.slice(5, 8)}/${s.slice(8, 12)}-${s.slice(12)}`;
}

export function formatarCPF(cpf) {
  const s = String(cpf ?? '').replace(/\D/g, '');
  if (s.length !== 11) return cpf ?? '';
  return `${s.slice(0, 3)}.${s.slice(3, 6)}.${s.slice(6, 9)}-${s.slice(9)}`;
}

export function formatarDocumento(doc) {
  const s = String(doc ?? '').replace(/\D/g, '');
  if (s.length === 14) return formatarCNPJ(s);
  if (s.length === 11) return formatarCPF(s);
  return doc ?? '';
}

/** "2026-11-20T10:15:00-03:00" → "20/11/2026 10:15 (UTC-03:00)". Não converte fuso. */
export function formatarDataHora(iso) {
  if (!iso) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::\d{2})?(?:\.\d+)?([+-]\d{2}:\d{2}|Z)?)?/.exec(iso);
  if (!m) return iso;
  const [, a, mes, d, h, min, fuso] = m;
  let saida = `${d}/${mes}/${a}`;
  if (h) saida += ` ${h}:${min}`;
  if (fuso) saida += fuso === 'Z' ? ' (UTC)' : ` (UTC${fuso})`;
  return saida;
}

const fmtCache = new Map();
function formatador(minimo, maximo) {
  const k = `${minimo}-${maximo}`;
  if (!fmtCache.has(k)) {
    fmtCache.set(k, new Intl.NumberFormat('pt-BR', { minimumFractionDigits: minimo, maximumFractionDigits: maximo }));
  }
  return fmtCache.get(k);
}

/** Formata um decimal do XML ("1234.5") no padrão brasileiro ("1.234,50"). */
export function formatarDecimal(valor, minimo = 2, maximo = 10) {
  if (valor === null || valor === undefined || valor === '') return '';
  const n = Number(valor);
  if (!Number.isFinite(n)) return String(valor);
  return formatador(minimo, Math.max(minimo, maximo)).format(n);
}

export function formatarMoeda(valor) {
  const f = formatarDecimal(valor, 2, 2);
  return f === '' ? '' : `R$ ${f}`;
}

// ---------------------------------------------------------------------------
// IBS/CBS (Reforma Tributária)
// ---------------------------------------------------------------------------

const PADRAO_IBS_CBS = /^(IBS|CBS)/;

/**
 * Procura, de forma genérica, elementos cujo nome comece com "IBS" ou "CBS" e devolve
 * todas as folhas (elementos com texto) dentro deles, com o caminho relativo.
 * Não presume nomes exatos de tags: mostra só o que está no XML.
 */
export function coletarIBSCBS(raiz, ignorar = []) {
  const achados = [];
  if (!raiz) return achados;

  const folhas = (el, prefixo) => {
    const nome = prefixo ? `${prefixo}/${nomeLocal(el)}` : nomeLocal(el);
    const kids = filhosElementos(el);
    if (!kids.length) {
      const v = texto(el);
      if (v !== null) achados.push({ caminho: nome, valor: v });
      return;
    }
    for (const k of kids) folhas(k, nome);
  };

  const andar = (el) => {
    for (const k of filhosElementos(el)) {
      const nome = nomeLocal(k);
      if (ignorar.includes(nome)) continue;
      if (PADRAO_IBS_CBS.test(nome)) folhas(k, '');
      else andar(k);
    }
  };

  andar(raiz);
  return achados;
}

// ---------------------------------------------------------------------------
// Leitura da NF-e
// ---------------------------------------------------------------------------

export const CAMPOS_TOTAIS = [
  ['vBC', 'Base de cálculo do ICMS'],
  ['vICMS', 'ICMS'],
  ['vICMSDeson', 'ICMS desonerado'],
  ['vFCP', 'FCP (Fundo de Combate à Pobreza)'],
  ['vBCST', 'Base de cálculo do ICMS ST'],
  ['vST', 'ICMS ST (substituição tributária)'],
  ['vProd', 'Total dos produtos'],
  ['vFrete', 'Frete'],
  ['vSeg', 'Seguro'],
  ['vDesc', 'Desconto'],
  ['vII', 'Imposto de importação'],
  ['vIPI', 'IPI'],
  ['vIPIDevol', 'IPI devolvido'],
  ['vPIS', 'PIS'],
  ['vCOFINS', 'COFINS'],
  ['vOutro', 'Outras despesas'],
  ['vNF', 'Valor total da nota'],
  ['vTotTrib', 'Tributos aproximados (Lei 12.741/2012)'],
];

function lerParte(el, tipo) {
  if (!el) return null;
  const ender = filho(el, tipo === 'emit' ? 'enderEmit' : 'enderDest');
  const cnpj = texto(el, 'CNPJ');
  const cpf = texto(el, 'CPF');
  const estrangeiro = texto(el, 'idEstrangeiro');
  return {
    tipoDocumento: cnpj ? 'CNPJ' : cpf ? 'CPF' : estrangeiro ? 'Estrangeiro' : null,
    documento: cnpj || cpf || estrangeiro || null,
    nome: texto(el, 'xNome'),
    nomeFantasia: tipo === 'emit' ? texto(el, 'xFant') : null,
    ie: texto(el, 'IE'),
    municipio: texto(ender, 'xMun'),
    uf: texto(ender, 'UF'),
  };
}

function lerItem(det) {
  const prod = filho(det, 'prod');
  const imposto = filho(det, 'imposto');
  return {
    nItem: det.getAttribute('nItem') || null,
    codigo: texto(prod, 'cProd'),
    ean: texto(prod, 'cEAN'),
    descricao: texto(prod, 'xProd'),
    ncm: texto(prod, 'NCM'),
    cfop: texto(prod, 'CFOP'),
    unidade: texto(prod, 'uCom'),
    quantidade: texto(prod, 'qCom'),
    valorUnitario: texto(prod, 'vUnCom'),
    valorTotal: texto(prod, 'vProd'),
    desconto: texto(prod, 'vDesc'),
    vICMS: imposto ? valorNoGrupo(imposto, 'ICMS', 'vICMS') : null,
    vIPI: imposto ? valorNoGrupo(imposto, 'IPI', 'vIPI') : null,
    vPIS: imposto ? valorNoGrupo(imposto, 'PIS', 'vPIS') : null,
    vCOFINS: imposto ? valorNoGrupo(imposto, 'COFINS', 'vCOFINS') : null,
    ibscbs: imposto ? coletarIBSCBS(imposto) : [],
  };
}

const ROTULOS_RAIZ_NAO_NFE = {
  procEventoNFe: 'Este arquivo é um evento da NF-e (cancelamento, carta de correção etc.), não a nota em si.',
  envEvento: 'Este arquivo é um pedido de evento da NF-e, não a nota em si.',
  resNFe: 'Este arquivo é apenas um resumo da NF-e (resNFe), sem os itens. Baixe o XML completo.',
  retConsSitNFe: 'Este arquivo é uma consulta de situação da NF-e, não a nota em si.',
  inutNFe: 'Este arquivo é uma inutilização de numeração, não uma NF-e.',
  procInutNFe: 'Este arquivo é uma inutilização de numeração, não uma NF-e.',
};

/**
 * Lê um Document (já parseado) de NF-e/NFC-e e devolve um resumo em objeto simples.
 * Aceita nfeProc (nota autorizada, com protNFe) e NFe solta.
 * Lança ErroNFe com mensagem em português quando o arquivo não serve.
 */
export function lerNFe(doc) {
  if (!doc || !doc.documentElement) {
    throw new ErroNFe('Não foi possível ler o arquivo como XML.');
  }
  if (doc.getElementsByTagName('parsererror').length) {
    throw new ErroNFe('O arquivo não é um XML válido (erro de sintaxe). Confira se ele não está corrompido ou incompleto.');
  }

  const raiz = doc.documentElement;
  const nomeRaiz = nomeLocal(raiz);
  const avisos = [];

  const infNFes = descendentes(raiz, 'infNFe');
  if (!infNFes.length) {
    if (ROTULOS_RAIZ_NAO_NFE[nomeRaiz]) throw new ErroNFe(ROTULOS_RAIZ_NAO_NFE[nomeRaiz]);
    throw new ErroNFe('Este arquivo não é uma NF-e: falta o elemento infNFe.');
  }
  if (infNFes.length > 1) {
    avisos.push(`O arquivo tem ${infNFes.length} notas (lote). Só a primeira foi lida.`);
  }
  const inf = infNFes[0];

  if (!['nfeProc', 'NFe'].includes(nomeRaiz)) {
    avisos.push(`O elemento raiz é <${nomeRaiz}>; o esperado é <nfeProc> ou <NFe>.`);
  }
  if (inf.namespaceURI !== NS_NFE) {
    avisos.push(`O XML não declara o namespace oficial da NF-e (${NS_NFE}). A leitura seguiu assim mesmo.`);
  }

  const versao = inf.getAttribute('versao') || null;
  if (versao !== '4.00') {
    avisos.push(`Layout ${versao ?? 'não informado'}: esta ferramenta foi feita para o layout 4.00 e pode não ler tudo.`);
  }

  const ide = filho(inf, 'ide');
  if (!ide) throw new ErroNFe('NF-e incompleta: falta o grupo ide (identificação da nota).');
  const emitEl = filho(inf, 'emit');
  if (!emitEl) throw new ErroNFe('NF-e incompleta: falta o grupo emit (emitente).');

  // Protocolo de autorização (só existe no nfeProc)
  const infProt = descendentes(raiz, 'infProt')[0] || null;
  const protocolo = infProt
    ? {
        numero: texto(infProt, 'nProt'),
        status: texto(infProt, 'cStat'),
        motivo: texto(infProt, 'xMotivo'),
        dataRecebimento: texto(infProt, 'dhRecbto'),
        chave: texto(infProt, 'chNFe'),
      }
    : null;

  // Chave de acesso
  const id = inf.getAttribute('Id') || '';
  const mId = /^NFe(\d{44})$/.exec(id);
  let chave = mId ? mId[1] : null;
  if (!chave && protocolo?.chave && /^\d{44}$/.test(protocolo.chave)) {
    chave = protocolo.chave;
    avisos.push('O atributo Id do infNFe não tem a chave; foi usada a chave do protocolo.');
  }
  if (!chave) avisos.push('Não foi encontrada uma chave de acesso de 44 dígitos.');

  const dv = validarChave(chave);

  const modelo = texto(ide, 'mod');
  if (modelo && !['55', '65'].includes(modelo)) {
    avisos.push(`Modelo ${modelo}: esperado 55 (NF-e) ou 65 (NFC-e).`);
  }

  const emitente = lerParte(emitEl, 'emit');
  const destinatario = lerParte(filho(inf, 'dest'), 'dest');

  const nota = {
    chave,
    chaveFormatada: chave ? formatarChave(chave) : null,
    dv,
    versao,
    modelo,
    descricaoModelo: modelo === '55' ? 'NF-e' : modelo === '65' ? 'NFC-e' : null,
    serie: texto(ide, 'serie'),
    numero: texto(ide, 'nNF'),
    dataEmissao: texto(ide, 'dhEmi') || texto(ide, 'dEmi'),
    naturezaOperacao: texto(ide, 'natOp'),
    tipoOperacao: texto(ide, 'tpNF'), // 0 = entrada, 1 = saída
    ambiente: texto(ide, 'tpAmb'), // 1 = produção, 2 = homologação
    emitente,
    destinatario,
    totais: {},
    ibscbs: { totais: [], outros: [] },
    itens: [],
    protocolo,
    avisos,
  };

  // Conferência da chave com os campos da própria nota (aponta contradições)
  const partes = decomporChave(chave);
  if (partes) {
    const cUF = texto(ide, 'cUF');
    const confere = (rotulo, daChave, daNota) => {
      if (daNota === null || daNota === undefined) return;
      if (String(daChave).replace(/^0+/, '') !== String(daNota).replace(/^0+/, '')) {
        avisos.push(`A chave indica ${rotulo} ${daChave}, mas a nota diz ${daNota}.`);
      }
    };
    confere('UF (código)', partes.cUF, cUF);
    confere('modelo', partes.modelo, modelo);
    confere('série', partes.serie, nota.serie);
    confere('número', partes.numero, nota.numero);
    confere('código numérico', partes.codigoNumerico, texto(ide, 'cNF'));
    if (emitente.documento) {
      const docChave = partes.documento;
      const docNota = emitente.documento.padStart(14, '0');
      if (docChave !== docNota) {
        avisos.push(`O CNPJ/CPF dentro da chave (${formatarDocumento(docChave)}) é diferente do emitente (${formatarDocumento(emitente.documento)}).`);
      }
    }
  }
  if (protocolo?.chave && chave && protocolo.chave !== chave) {
    avisos.push('A chave do protocolo de autorização é diferente da chave da nota.');
  }
  if (nota.ambiente === '2') {
    avisos.push('Nota emitida em homologação (ambiente de testes): não tem valor fiscal.');
  }

  // Totais
  const total = filho(inf, 'total');
  const icmsTot = filho(total, 'ICMSTot');
  for (const [campo] of CAMPOS_TOTAIS) {
    nota.totais[campo] = texto(icmsTot, campo);
  }
  if (!icmsTot) avisos.push('A nota não tem o grupo total/ICMSTot.');

  // Itens
  nota.itens = filhos(inf, 'det').map(lerItem);
  if (!nota.itens.length) avisos.push('A nota não tem itens (grupo det).');

  // IBS/CBS
  nota.ibscbs.totais = coletarIBSCBS(total);
  nota.ibscbs.outros = coletarIBSCBS(inf, ['det', 'total']);

  return nota;
}

// ---------------------------------------------------------------------------
// Exportação
// ---------------------------------------------------------------------------

export const COLUNAS_CSV = [
  ['nItem', 'Item', 'texto'],
  ['codigo', 'Código', 'texto'],
  ['descricao', 'Descrição', 'texto'],
  ['ncm', 'NCM', 'texto'],
  ['cfop', 'CFOP', 'texto'],
  ['unidade', 'Unidade', 'texto'],
  ['quantidade', 'Quantidade', 'decimal'],
  ['valorUnitario', 'Valor unitário', 'decimal'],
  ['valorTotal', 'Valor total', 'decimal'],
];

function celulaCSV(valor, tipo) {
  if (valor === null || valor === undefined) return '';
  let s = String(valor);
  if (tipo === 'decimal') {
    s = s.replace('.', ',');
  } else if (/^[=+\-@\t\r]/.test(s)) {
    // Evita que o Excel interprete o texto como fórmula (CSV injection).
    s = `'${s}`;
  }
  if (/[";\r\n]/.test(s)) s = `"${s.replace(/"/g, '""')}"`;
  return s;
}

/** Itens em CSV: separador ";", vírgula decimal, BOM UTF-8 e quebra CRLF (abre direto no Excel). */
export function itensParaCSV(nota) {
  const linhas = [COLUNAS_CSV.map(([, rotulo]) => rotulo).join(';')];
  for (const item of nota.itens) {
    linhas.push(COLUNAS_CSV.map(([campo, , tipo]) => celulaCSV(item[campo], tipo)).join(';'));
  }
  return '﻿' + linhas.join('\r\n') + '\r\n';
}

/** Resumo completo em JSON (valores numéricos ficam como texto, exatamente como no XML). */
export function resumoParaJSON(nota) {
  return JSON.stringify(nota, null, 2);
}

// ---------------------------------------------------------------------------
// Comparação
// ---------------------------------------------------------------------------

export const CAMPOS_CABECALHO = [
  ['chave', 'Chave de acesso', 'texto'],
  ['modelo', 'Modelo', 'texto'],
  ['serie', 'Série', 'texto'],
  ['numero', 'Número', 'texto'],
  ['dataEmissao', 'Data de emissão', 'texto'],
  ['naturezaOperacao', 'Natureza da operação', 'texto'],
  ['emitente.documento', 'CNPJ/CPF do emitente', 'texto'],
  ['emitente.nome', 'Razão social do emitente', 'texto'],
  ['emitente.uf', 'UF do emitente', 'texto'],
  ['destinatario.documento', 'CNPJ/CPF do destinatário', 'texto'],
  ['destinatario.nome', 'Nome do destinatário', 'texto'],
  ['destinatario.uf', 'UF do destinatário', 'texto'],
  ['protocolo.numero', 'Protocolo de autorização', 'texto'],
];

export const CAMPOS_ITEM = [
  ['codigo', 'Código', 'texto'],
  ['descricao', 'Descrição', 'texto'],
  ['ncm', 'NCM', 'texto'],
  ['cfop', 'CFOP', 'texto'],
  ['unidade', 'Unidade', 'texto'],
  ['quantidade', 'Quantidade', 'decimal'],
  ['valorUnitario', 'Valor unitário', 'decimal'],
  ['valorTotal', 'Valor total', 'decimal'],
  ['vICMS', 'ICMS', 'decimal'],
  ['vIPI', 'IPI', 'decimal'],
  ['vPIS', 'PIS', 'decimal'],
  ['vCOFINS', 'COFINS', 'decimal'],
];

function pegar(obj, rota) {
  return rota.split('.').reduce((o, k) => (o === null || o === undefined ? null : o[k]), obj) ?? null;
}

function statusDe(antes, depois, tipo) {
  const vazioA = antes === null || antes === undefined || antes === '';
  const vazioB = depois === null || depois === undefined || depois === '';
  if (vazioA && vazioB) return 'igual';
  if (vazioA) return 'incluido';
  if (vazioB) return 'removido';
  if (tipo === 'decimal') {
    const na = Number(antes);
    const nb = Number(depois);
    if (Number.isFinite(na) && Number.isFinite(nb)) return na === nb ? 'igual' : 'alterado';
  }
  return String(antes).trim() === String(depois).trim() ? 'igual' : 'alterado';
}

function linha(campo, rotulo, tipo, antes, depois) {
  const status = statusDe(antes, depois, tipo);
  const l = { campo, rotulo, tipo, antes: antes ?? null, depois: depois ?? null, status };
  if (tipo === 'decimal' && status === 'alterado') {
    l.diferenca = Number((Number(depois) - Number(antes)).toFixed(10));
  }
  return l;
}

function compararListaCaminhos(a, b) {
  const mapaA = new Map(a.map((x) => [x.caminho, x.valor]));
  const mapaB = new Map(b.map((x) => [x.caminho, x.valor]));
  const chaves = [...new Set([...mapaA.keys(), ...mapaB.keys()])];
  return chaves.map((c) => linha(c, c, 'decimal', mapaA.get(c), mapaB.get(c)));
}

/**
 * Compara duas notas já lidas (saída de lerNFe). Os itens são pareados por nItem.
 * Cada linha tem status: igual | alterado | incluido | removido.
 */
export function compararNFe(a, b) {
  const cabecalho = CAMPOS_CABECALHO.map(([campo, rotulo, tipo]) =>
    linha(campo, rotulo, tipo, pegar(a, campo), pegar(b, campo)),
  );
  const totais = CAMPOS_TOTAIS.map(([campo, rotulo]) =>
    linha(campo, rotulo, 'decimal', a.totais[campo], b.totais[campo]),
  );
  const ibscbs = compararListaCaminhos(
    [...a.ibscbs.totais, ...a.ibscbs.outros],
    [...b.ibscbs.totais, ...b.ibscbs.outros],
  );

  const porItem = (nota) => new Map(nota.itens.map((i) => [String(i.nItem), i]));
  const mapaA = porItem(a);
  const mapaB = porItem(b);
  const numeros = [...new Set([...mapaA.keys(), ...mapaB.keys()])].sort((x, y) => Number(x) - Number(y));

  const itens = numeros.map((n) => {
    const ia = mapaA.get(n) || null;
    const ib = mapaB.get(n) || null;
    const campos = CAMPOS_ITEM.map(([campo, rotulo, tipo]) =>
      linha(campo, rotulo, tipo, ia ? ia[campo] : null, ib ? ib[campo] : null),
    );
    const ibscbsItem = compararListaCaminhos(ia ? ia.ibscbs : [], ib ? ib.ibscbs : []);
    let status = 'igual';
    if (!ia) status = 'incluido';
    else if (!ib) status = 'removido';
    else if ([...campos, ...ibscbsItem].some((c) => c.status !== 'igual')) status = 'alterado';
    return {
      nItem: n,
      descricao: (ib && ib.descricao) || (ia && ia.descricao) || null,
      status,
      campos,
      ibscbs: ibscbsItem,
    };
  });

  const contar = (lista) => lista.filter((l) => l.status !== 'igual').length;
  return {
    cabecalho,
    totais,
    ibscbs,
    itens,
    resumo: {
      camposCabecalhoAlterados: contar(cabecalho),
      totaisAlterados: contar(totais),
      ibscbsAlterados: contar(ibscbs),
      itensAlterados: itens.filter((i) => i.status === 'alterado').length,
      itensIncluidos: itens.filter((i) => i.status === 'incluido').length,
      itensRemovidos: itens.filter((i) => i.status === 'removido').length,
      itensIguais: itens.filter((i) => i.status === 'igual').length,
    },
  };
}
