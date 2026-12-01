// Gera os dois XMLs fictícios de exemplo em exemplos/ (rodar: node scripts/gerar-exemplos.mjs).
// Os valores de imposto e os totais são calculados aqui, e o DV da chave usa calcularDV do próprio projeto.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { calcularDV } from '../src/nfe.js';

const pasta = fileURLToPath(new URL('../exemplos/', import.meta.url));
const r2 = (x) => (Math.round(x * 100 + 1e-9) / 100).toFixed(2);

function chave(nNF, cNF) {
  // cUF 26 (PE) + AAMM 2611 + CNPJ + modelo 55 + série 001 + número + tpEmis 1 + cNF
  const base = '26' + '2611' + '11222333000181' + '55' + '001' + String(nNF).padStart(9, '0') + '1' + cNF;
  return base + calcularDV(base);
}

function item(n, it) {
  const v = it.q * it.vu;
  const vp = r2(v);
  const icms = r2(v * 0.18);
  const pis = r2(v * 0.0165);
  const cof = r2(v * 0.076);
  return {
    vp,
    icms,
    pis,
    cof,
    xml: `    <det nItem="${n}">
      <prod>
        <cProd>${it.c}</cProd>
        <cEAN>SEM GTIN</cEAN>
        <xProd>${it.d}</xProd>
        <NCM>${it.ncm}</NCM>
        <CFOP>5102</CFOP>
        <uCom>UN</uCom>
        <qCom>${it.q.toFixed(4)}</qCom>
        <vUnCom>${it.vu.toFixed(10)}</vUnCom>
        <vProd>${vp}</vProd>
        <cEANTrib>SEM GTIN</cEANTrib>
        <uTrib>UN</uTrib>
        <qTrib>${it.q.toFixed(4)}</qTrib>
        <vUnTrib>${it.vu.toFixed(10)}</vUnTrib>
        <indTot>1</indTot>
      </prod>
      <imposto>
        <ICMS>
          <ICMS00>
            <orig>0</orig>
            <CST>00</CST>
            <modBC>3</modBC>
            <vBC>${vp}</vBC>
            <pICMS>18.00</pICMS>
            <vICMS>${icms}</vICMS>
          </ICMS00>
        </ICMS>
        <PIS>
          <PISAliq>
            <CST>01</CST>
            <vBC>${vp}</vBC>
            <pPIS>1.65</pPIS>
            <vPIS>${pis}</vPIS>
          </PISAliq>
        </PIS>
        <COFINS>
          <COFINSAliq>
            <CST>01</CST>
            <vBC>${vp}</vBC>
            <pCOFINS>7.60</pCOFINS>
            <vCOFINS>${cof}</vCOFINS>
          </COFINSAliq>
        </COFINS>
      </imposto>
    </det>
`,
  };
}

function nfe({ nNF, cNF, dhEmi, itens, proc }) {
  const ch = chave(nNF, cNF);
  const its = itens.map((it, i) => item(i + 1, it));
  const soma = (k) => r2(its.reduce((s, x) => s + Number(x[k]), 0));
  const vProd = soma('vp');
  const nfeXml = `<NFe xmlns="http://www.portalfiscal.inf.br/nfe">
  <infNFe versao="4.00" Id="NFe${ch}">
    <ide>
      <cUF>26</cUF>
      <cNF>${cNF}</cNF>
      <natOp>VENDA DE MERCADORIA</natOp>
      <mod>55</mod>
      <serie>1</serie>
      <nNF>${nNF}</nNF>
      <dhEmi>${dhEmi}</dhEmi>
      <tpNF>1</tpNF>
      <idDest>1</idDest>
      <cMunFG>2611606</cMunFG>
      <tpImp>1</tpImp>
      <tpEmis>1</tpEmis>
      <cDV>${ch.slice(-1)}</cDV>
      <tpAmb>2</tpAmb>
      <finNFe>1</finNFe>
      <indFinal>0</indFinal>
      <indPres>1</indPres>
      <procEmi>0</procEmi>
      <verProc>exemplo-1.0</verProc>
    </ide>
    <emit>
      <CNPJ>11222333000181</CNPJ>
      <xNome>ARMAZEM FICTICIO DO CAPIBARIBE LTDA</xNome>
      <xFant>Armazém Fictício</xFant>
      <enderEmit>
        <xLgr>RUA DE EXEMPLO</xLgr>
        <nro>100</nro>
        <xBairro>CENTRO</xBairro>
        <cMun>2611606</cMun>
        <xMun>RECIFE</xMun>
        <UF>PE</UF>
        <CEP>50000000</CEP>
        <cPais>1058</cPais>
        <xPais>BRASIL</xPais>
      </enderEmit>
      <IE>0000000000</IE>
      <CRT>3</CRT>
    </emit>
    <dest>
      <CNPJ>11444777000161</CNPJ>
      <xNome>NF-E EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL</xNome>
      <enderDest>
        <xLgr>AVENIDA DE TESTE</xLgr>
        <nro>200</nro>
        <xBairro>BAIRRO MODELO</xBairro>
        <cMun>2604106</cMun>
        <xMun>CARUARU</xMun>
        <UF>PE</UF>
        <CEP>55000000</CEP>
        <cPais>1058</cPais>
        <xPais>BRASIL</xPais>
      </enderDest>
      <indIEDest>9</indIEDest>
    </dest>
${its.map((x) => x.xml).join('')}    <total>
      <ICMSTot>
        <vBC>${vProd}</vBC>
        <vICMS>${soma('icms')}</vICMS>
        <vICMSDeson>0.00</vICMSDeson>
        <vFCP>0.00</vFCP>
        <vBCST>0.00</vBCST>
        <vST>0.00</vST>
        <vFCPST>0.00</vFCPST>
        <vFCPSTRet>0.00</vFCPSTRet>
        <vProd>${vProd}</vProd>
        <vFrete>0.00</vFrete>
        <vSeg>0.00</vSeg>
        <vDesc>0.00</vDesc>
        <vII>0.00</vII>
        <vIPI>0.00</vIPI>
        <vIPIDevol>0.00</vIPIDevol>
        <vPIS>${soma('pis')}</vPIS>
        <vCOFINS>${soma('cof')}</vCOFINS>
        <vOutro>0.00</vOutro>
        <vNF>${vProd}</vNF>
      </ICMSTot>
    </total>
    <transp>
      <modFrete>9</modFrete>
    </transp>
    <pag>
      <detPag>
        <tPag>01</tPag>
        <vPag>${vProd}</vPag>
      </detPag>
    </pag>
    <infAdic>
      <infCpl>XML FICTICIO GERADO PARA DEMONSTRACAO DO PROJETO NFE-XML-DIFF. NAO TEM VALOR FISCAL.</infCpl>
    </infAdic>
  </infNFe>
</NFe>`;
  const corpo = proc
    ? `<nfeProc xmlns="http://www.portalfiscal.inf.br/nfe" versao="4.00">
${nfeXml.replace(/^/gm, '  ')}
  <protNFe versao="4.00">
    <infProt>
      <tpAmb>2</tpAmb>
      <verAplic>EXEMPLO</verAplic>
      <chNFe>${ch}</chNFe>
      <dhRecbto>2026-11-20T10:16:02-03:00</dhRecbto>
      <nProt>326000000000001</nProt>
      <digVal>AAAAAAAAAAAAAAAAAAAAAAAAAAA=</digVal>
      <cStat>100</cStat>
      <xMotivo>Autorizado o uso da NF-e</xMotivo>
    </infProt>
  </protNFe>
</nfeProc>`
    : nfeXml;
  console.log(`nº ${nNF} chave ${ch} vNF ${vProd} ICMS ${soma('icms')} PIS ${soma('pis')} COFINS ${soma('cof')}`);
  return `<?xml version="1.0" encoding="UTF-8"?>\n${corpo}\n`;
}

const base = [
  { c: 'CAF-500', d: 'CAFE TORRADO E MOIDO 500 G', ncm: '09012100', q: 10, vu: 18.9 },
  { c: 'ACU-1KG', d: 'ACUCAR CRISTAL 1 KG', ncm: '17019900', q: 20, vu: 4.75 },
  { c: 'FIL-103', d: 'FILTRO DE PAPEL 103 COM 30 UNIDADES', ncm: '48239099', q: 5, vu: 6.4 },
];
const alterada = [
  { ...base[0], vu: 19.9 },
  base[1],
  base[2],
  { c: 'LTE-1L', d: 'LEITE INTEGRAL UHT 1 L', ncm: '04012010', q: 12, vu: 5.29 },
];

writeFileSync(pasta + 'nfe-exemplo-v1.xml', nfe({ nNF: 1234, cNF: '12345678', dhEmi: '2026-11-20T10:15:00-03:00', itens: base, proc: true }));
writeFileSync(pasta + 'nfe-exemplo-v2.xml', nfe({ nNF: 1235, cNF: '87654321', dhEmi: '2026-11-21T09:40:00-03:00', itens: alterada, proc: false }));
