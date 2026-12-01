import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { DOMParser } from '@xmldom/xmldom';
import {
  NS_NFE,
  ErroNFe,
  calcularDV,
  validarChave,
  decomporChave,
  formatarChave,
  formatarCNPJ,
  formatarCPF,
  formatarDataHora,
  formatarDecimal,
  formatarMoeda,
  coletarIBSCBS,
  lerNFe,
  itensParaCSV,
  resumoParaJSON,
  compararNFe,
} from '../src/nfe.js';

const exemplo = (nome) => readFileSync(fileURLToPath(new URL(`../exemplos/${nome}`, import.meta.url)), 'utf8');
const parse = (xml) => new DOMParser().parseFromString(xml, 'text/xml');
const ler = (xml) => lerNFe(parse(xml));

// Implementação independente do DV, escrita de outro jeito, para conferir calcularDV.
function somaPonderada(c43) {
  const pesos = [];
  for (let i = 0; i < 43; i++) pesos.unshift((i % 8) + 2); // 2..9 da direita para a esquerda
  return [...c43].reduce((s, d, i) => s + Number(d) * pesos[i], 0);
}
function dvReferencia(c43) {
  const dv = 11 - (somaPonderada(c43) % 11);
  return dv >= 10 ? 0 : dv;
}

const CHAVE_V1 = '26261111222333000181550010000012341123456781';
const CHAVE_V2 = '26261111222333000181550010000012351876543212';

function nfeMinima({ id = `NFe${CHAVE_V1}`, ns = true, extraTotal = '', extraImposto = '', raiz = 'NFe' } = {}) {
  const xmlns = ns ? ` xmlns="${NS_NFE}"` : '';
  return `<?xml version="1.0" encoding="UTF-8"?>
<${raiz}${xmlns}><infNFe versao="4.00" Id="${id}">
  <ide><cUF>26</cUF><cNF>12345678</cNF><natOp>VENDA</natOp><mod>55</mod><serie>1</serie><nNF>1234</nNF><dhEmi>2026-11-20T10:15:00-03:00</dhEmi><tpAmb>1</tpAmb></ide>
  <emit><CNPJ>11222333000181</CNPJ><xNome>EMITENTE TESTE</xNome><enderEmit><UF>PE</UF></enderEmit></emit>
  <det nItem="1"><prod><cProd>A</cProd><xProd>ITEM A</xProd><NCM>00000000</NCM><CFOP>5102</CFOP><uCom>UN</uCom><qCom>1.0000</qCom><vUnCom>10.00</vUnCom><vProd>10.00</vProd></prod>
    <imposto><ICMS><ICMS00><vICMS>1.80</vICMS></ICMS00></ICMS>${extraImposto}</imposto></det>
  <total><ICMSTot><vProd>10.00</vProd><vNF>10.00</vNF></ICMSTot>${extraTotal}</total>
</infNFe></${raiz}>`;
}

describe('chave de acesso', () => {
  test('calcularDV confere com implementação de referência em 500 chaves aleatórias', () => {
    for (let n = 0; n < 500; n++) {
      let c = '';
      for (let i = 0; i < 43; i++) c += Math.floor(Math.random() * 10);
      assert.equal(calcularDV(c), dvReferencia(c), c);
    }
  });

  test('resto 0 ou 1 resulta em DV 0', () => {
    // Todos zeros: soma 0, resto 0 → DV 0
    assert.equal(calcularDV('0'.repeat(43)), 0);
    // Procura chaves cuja soma ponderada deixa resto 1 (11 - 1 = 10, que vira 0)
    let achou = 0;
    for (let i = 0; i < 5000; i++) {
      const c = String(i).padStart(43, '0');
      if (somaPonderada(c) % 11 === 1) {
        assert.equal(calcularDV(c), 0, c);
        achou++;
      }
    }
    assert.ok(achou > 0);
  });

  test('chaves dos exemplos têm DV correto', () => {
    assert.equal(validarChave(CHAVE_V1).confere, true);
    assert.equal(validarChave(CHAVE_V2).confere, true);
  });

  test('chave com DV trocado não confere', () => {
    const errada = CHAVE_V1.slice(0, 43) + ((Number(CHAVE_V1[43]) + 1) % 10);
    const r = validarChave(errada);
    assert.equal(r.formatoValido, true);
    assert.equal(r.confere, false);
    assert.equal(r.dvCalculado, Number(CHAVE_V1[43]));
  });

  test('chave com tamanho errado', () => {
    assert.equal(validarChave('123').formatoValido, false);
    assert.throws(() => calcularDV('12'), ErroNFe);
  });

  test('decomporChave separa as partes', () => {
    const p = decomporChave(CHAVE_V1);
    assert.equal(p.cUF, '26');
    assert.equal(p.anoMes, '2611');
    assert.equal(p.documento, '11222333000181');
    assert.equal(p.modelo, '55');
    assert.equal(p.serie, '001');
    assert.equal(p.numero, '000001234');
    assert.equal(p.codigoNumerico, '12345678');
  });
});

describe('formatação', () => {
  test('chave em grupos de 4', () => {
    assert.equal(formatarChave(CHAVE_V1), '2626 1111 2223 3300 0181 5500 1000 0012 3411 2345 6781');
  });
  test('CNPJ, CPF e data', () => {
    assert.equal(formatarCNPJ('11222333000181'), '11.222.333/0001-81');
    assert.equal(formatarCPF('12345678909'), '123.456.789-09');
    assert.equal(formatarDataHora('2026-11-20T10:15:00-03:00'), '20/11/2026 10:15 (UTC-03:00)');
  });
  test('números no padrão brasileiro', () => {
    assert.equal(formatarDecimal('1234.5'), '1.234,50');
    assert.equal(formatarMoeda('389.48'), 'R$ 389,48');
    assert.equal(formatarDecimal('10.0000', 0, 4), '10');
  });
});

describe('lerNFe com os exemplos', () => {
  const v1 = ler(exemplo('nfe-exemplo-v1.xml'));
  const v2 = ler(exemplo('nfe-exemplo-v2.xml'));

  test('nfeProc: cabeçalho, emitente, destinatário e protocolo', () => {
    assert.equal(v1.chave, CHAVE_V1);
    assert.equal(v1.dv.confere, true);
    assert.equal(v1.modelo, '55');
    assert.equal(v1.descricaoModelo, 'NF-e');
    assert.equal(v1.serie, '1');
    assert.equal(v1.numero, '1234');
    assert.equal(v1.emitente.documento, '11222333000181');
    assert.equal(v1.emitente.uf, 'PE');
    assert.equal(v1.destinatario.documento, '11444777000161');
    assert.equal(v1.protocolo.status, '100');
    assert.equal(v1.protocolo.chave, CHAVE_V1);
  });

  test('totais e itens batem com a soma dos itens', () => {
    assert.equal(v1.totais.vNF, '316.00');
    assert.equal(v1.totais.vICMS, '56.88');
    assert.equal(v1.totais.vPIS, '5.22');
    assert.equal(v1.totais.vCOFINS, '24.01');
    assert.equal(v1.itens.length, 3);
    const soma = v1.itens.reduce((s, i) => s + Number(i.valorTotal), 0);
    assert.equal(soma.toFixed(2), v1.totais.vProd);
    const icms = v1.itens.reduce((s, i) => s + Number(i.vICMS), 0);
    assert.equal(icms.toFixed(2), v1.totais.vICMS);
    assert.deepEqual(
      { ...v1.itens[0], ibscbs: undefined },
      {
        nItem: '1', codigo: 'CAF-500', ean: 'SEM GTIN', descricao: 'CAFE TORRADO E MOIDO 500 G', ncm: '09012100',
        cfop: '5102', unidade: 'UN', quantidade: '10.0000', valorUnitario: '18.9000000000', valorTotal: '189.00',
        desconto: null, vICMS: '34.02', vIPI: null, vPIS: '3.12', vCOFINS: '14.36', ibscbs: undefined,
      },
    );
  });

  test('NFe solta (sem protocolo) também é aceita', () => {
    assert.equal(v2.chave, CHAVE_V2);
    assert.equal(v2.protocolo, null);
    assert.equal(v2.itens.length, 4);
    assert.equal(v2.totais.vNF, '389.48');
  });

  test('exemplos são de homologação e o aviso aparece; sem contradições na chave', () => {
    assert.ok(v1.avisos.some((a) => a.includes('homologação')));
    assert.ok(!v1.avisos.some((a) => a.startsWith('A chave indica')));
    assert.ok(!v1.avisos.some((a) => a.includes('namespace')));
  });

  test('sem IBS/CBS nos exemplos', () => {
    assert.deepEqual(v1.ibscbs, { totais: [], outros: [] });
  });
});

describe('erros e avisos', () => {
  test('XML sem infNFe', () => {
    assert.throws(() => ler('<?xml version="1.0"?><pedido><x>1</x></pedido>'), {
      name: 'ErroNFe',
      message: 'Este arquivo não é uma NF-e: falta o elemento infNFe.',
    });
  });

  test('evento de cancelamento tem mensagem própria', () => {
    assert.throws(() => ler(`<procEventoNFe xmlns="${NS_NFE}"><evento/></procEventoNFe>`), /evento da NF-e/);
  });

  test('documento com parsererror (como o navegador devolve)', () => {
    assert.throws(() => ler('<html><parsererror>erro</parsererror></html>'), /não é um XML válido/);
  });

  test('documento vazio', () => {
    assert.throws(() => lerNFe(null), ErroNFe);
  });

  test('sem namespace: lê e avisa', () => {
    const n = ler(nfeMinima({ ns: false }));
    assert.equal(n.numero, '1234');
    assert.ok(n.avisos.some((a) => a.includes('namespace')));
  });

  test('NFC-e sem destinatário', () => {
    const n = ler(nfeMinima().replace('<mod>55</mod>', '<mod>65</mod>'));
    assert.equal(n.destinatario, null);
    assert.equal(n.descricaoModelo, 'NFC-e');
    // A chave diz 55 e a nota diz 65: deve apontar a contradição
    assert.ok(n.avisos.some((a) => a.includes('A chave indica modelo')));
  });

  test('Id sem chave: usa a do protocolo e avisa', () => {
    const xml = `<nfeProc xmlns="${NS_NFE}">${nfeMinima({ id: 'X' }).replace(/^<\?xml[^>]*>\s*/, '')}<protNFe><infProt><chNFe>${CHAVE_V1}</chNFe><cStat>100</cStat></infProt></protNFe></nfeProc>`;
    const n = ler(xml);
    assert.equal(n.chave, CHAVE_V1);
    assert.ok(n.avisos.some((a) => a.includes('chave do protocolo')));
  });

  test('CNPJ da chave diferente do emitente', () => {
    const n = ler(nfeMinima().replace('<CNPJ>11222333000181</CNPJ>', '<CNPJ>11444777000161</CNPJ>'));
    assert.ok(n.avisos.some((a) => a.includes('diferente do emitente')));
  });
});

describe('IBS/CBS (procura genérica)', () => {
  // Estrutura sintética, só para testar a busca por nomes que começam com IBS/CBS.
  // Não é uma reprodução fiel do leiaute da NT 2025.002.
  const xml = nfeMinima({
    extraImposto: '<IBSCBS><CST>000</CST><gIBSCBS><vBC>10.00</vBC><vIBS>0.10</vIBS><vCBS>0.90</vCBS></gIBSCBS></IBSCBS>',
    extraTotal: '<IBSCBSTot><vBCIBSCBS>10.00</vBCIBSCBS><gIBS><vIBS>0.10</vIBS></gIBS><gCBS><vCBS>0.90</vCBS></gCBS></IBSCBSTot>',
  });
  const n = ler(xml);

  test('acha os grupos no total e no item, com caminho', () => {
    assert.deepEqual(n.ibscbs.totais, [
      { caminho: 'IBSCBSTot/vBCIBSCBS', valor: '10.00' },
      { caminho: 'IBSCBSTot/gIBS/vIBS', valor: '0.10' },
      { caminho: 'IBSCBSTot/gCBS/vCBS', valor: '0.90' },
    ]);
    assert.deepEqual(n.itens[0].ibscbs.map((x) => x.caminho), [
      'IBSCBS/CST',
      'IBSCBS/gIBSCBS/vBC',
      'IBSCBS/gIBSCBS/vIBS',
      'IBSCBS/gIBSCBS/vCBS',
    ]);
    assert.deepEqual(n.ibscbs.outros, []);
  });

  test('coletarIBSCBS sem raiz devolve lista vazia', () => {
    assert.deepEqual(coletarIBSCBS(null), []);
  });

  test('diferença de IBS/CBS aparece na comparação', () => {
    const b = ler(xml.replace('<gIBS><vIBS>0.10</vIBS></gIBS>', '<gIBS><vIBS>0.20</vIBS></gIBS>'));
    const d = compararNFe(n, b);
    const l = d.ibscbs.find((x) => x.campo === 'IBSCBSTot/gIBS/vIBS');
    assert.equal(l.status, 'alterado');
    assert.equal(l.diferenca, 0.1);
  });
});

describe('exportação', () => {
  const v1 = ler(exemplo('nfe-exemplo-v1.xml'));

  test('CSV com BOM, ponto e vírgula, vírgula decimal e CRLF', () => {
    const csv = itensParaCSV(v1);
    assert.ok(csv.startsWith('﻿'));
    const linhas = csv.slice(1).split('\r\n');
    assert.equal(linhas[0], 'Item;Código;Descrição;NCM;CFOP;Unidade;Quantidade;Valor unitário;Valor total');
    assert.equal(linhas[1], '1;CAF-500;CAFE TORRADO E MOIDO 500 G;09012100;5102;UN;10,0000;18,9000000000;189,00');
    assert.equal(linhas.length, 5); // cabeçalho + 3 itens + linha vazia final
  });

  test('CSV escapa aspas e ponto e vírgula, e neutraliza fórmulas', () => {
    const nota = { itens: [{ nItem: '1', codigo: '=CMD()', descricao: 'Parafuso "M6"; aço', quantidade: '1.5' }] };
    const linha = itensParaCSV(nota).slice(1).split('\r\n')[1];
    assert.equal(linha, `1;'=CMD();"Parafuso ""M6""; aço";;;;1,5;;`);
  });

  test('JSON é válido e preserva os valores do XML', () => {
    const obj = JSON.parse(resumoParaJSON(v1));
    assert.equal(obj.chave, CHAVE_V1);
    assert.equal(obj.totais.vNF, '316.00');
    assert.equal(obj.itens.length, 3);
  });
});

describe('compararNFe com os exemplos', () => {
  const d = compararNFe(ler(exemplo('nfe-exemplo-v1.xml')), ler(exemplo('nfe-exemplo-v2.xml')));
  const campo = (lista, nome) => lista.find((l) => l.campo === nome);

  test('cabeçalho: número e chave mudaram; emitente igual; protocolo saiu', () => {
    assert.equal(campo(d.cabecalho, 'numero').status, 'alterado');
    assert.equal(campo(d.cabecalho, 'chave').status, 'alterado');
    assert.equal(campo(d.cabecalho, 'emitente.documento').status, 'igual');
    assert.equal(campo(d.cabecalho, 'protocolo.numero').status, 'removido');
  });

  test('totais: vNF de 316,00 para 389,48', () => {
    const vnf = campo(d.totais, 'vNF');
    assert.equal(vnf.status, 'alterado');
    assert.equal(vnf.antes, '316.00');
    assert.equal(vnf.depois, '389.48');
    assert.equal(vnf.diferenca, 73.48);
    assert.equal(campo(d.totais, 'vFrete').status, 'igual');
  });

  test('itens: 1 alterado (preço do café), 2 iguais, 1 incluído (leite)', () => {
    assert.deepEqual(d.itens.map((i) => [i.nItem, i.status]), [
      ['1', 'alterado'],
      ['2', 'igual'],
      ['3', 'igual'],
      ['4', 'incluido'],
    ]);
    const cafe = d.itens[0];
    assert.equal(campo(cafe.campos, 'valorUnitario').status, 'alterado');
    assert.equal(campo(cafe.campos, 'quantidade').status, 'igual');
    assert.equal(d.itens[3].descricao, 'LEITE INTEGRAL UHT 1 L');
    assert.deepEqual(d.resumo, {
      camposCabecalhoAlterados: 4,
      totaisAlterados: 6,
      ibscbsAlterados: 0,
      itensAlterados: 1,
      itensIncluidos: 1,
      itensRemovidos: 0,
      itensIguais: 2,
    });
  });

  test('comparação invertida mostra o item como removido', () => {
    const inv = compararNFe(ler(exemplo('nfe-exemplo-v2.xml')), ler(exemplo('nfe-exemplo-v1.xml')));
    assert.equal(inv.itens[3].status, 'removido');
  });

  test('"10.00" e "10.0" são iguais (comparação numérica)', () => {
    const a = ler(nfeMinima());
    const b = ler(nfeMinima().replace('<vNF>10.00</vNF>', '<vNF>10.0</vNF>'));
    assert.equal(campo(compararNFe(a, b).totais, 'vNF').status, 'igual');
  });
});
