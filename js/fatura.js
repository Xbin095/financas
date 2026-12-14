// Lê o texto de prints de fatura de cartão e separa as compras.
// Cada compra vira uma linha editável; nada é salvo sem você confirmar.
import { norm, parseValorBR, sugerirCategoria, MESES_ABREV } from './parser.js';

const IGNORAR = /\b(total|pagamento|pagto|saldo|limite|vencimento|venc\.?|fechamento|minimo|disponivel|fatura (atual|fechada|aberta)|resumo|encargos|anuidade em|credito de|estorno|ajuste a credito|valor a pagar)\b/;
const RE_DATA_INI = /^\s*(\d{1,2})\s*(?:[\/.\-]\s*(\d{1,2})|\s*(?:de\s*)?(jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)[a-z]*\.?)\b/i;
const RE_VALOR_RS = /(-?\s*R\s?\$|RS|R5)\s*(-?\s*[0-9OolI.\s]{1,12}[,.][0-9Oo]{2})(?![0-9])/;
const RE_VALOR_FIM = /(?:^|\s)(-?[0-9]{1,3}(?:\.[0-9]{3})*,[0-9]{2})\s*$/;
const RE_PARCELA = /(?:parc(?:ela)?\.?\s*)?(\d{1,2})\s*(?:\/|de)\s*(\d{1,2})(?!\d)/i;

function limparNum(s) { return s.replace(/[Oo]/g, '0').replace(/[lI]/g, '1').replace(/\s/g, ''); }

function valorDaLinha(l) {
  let m = l.match(RE_VALOR_RS);
  if (m) {
    let raw = limparNum(m[2]); const neg = /-/.test(m[1] + raw); raw = raw.replace('-', '');
    if (/^\d+\.\d{2}$/.test(raw)) raw = raw.replace('.', ',');
    const v = parseValorBR(raw); if (v != null) return { v, neg, ini: m.index, txt: m[0] };
  }
  m = l.match(RE_VALOR_FIM);
  if (m) { const neg = m[1].startsWith('-'); const v = parseValorBR(m[1].replace('-', '')); if (v != null) return { v, neg, ini: l.lastIndexOf(m[1]), txt: m[1] }; }
  return null;
}

function dataDaLinha(l, anoRef) {
  const m = l.match(RE_DATA_INI); if (!m) return null;
  const d = +m[1]; const mes = m[2] ? +m[2] : MESES_ABREV.indexOf(m[3].toLowerCase().slice(0, 3)) + 1;
  if (d < 1 || d > 31 || mes < 1 || mes > 12) return null;
  return { iso: `${anoRef}-${String(mes).padStart(2, '0')}-${String(d).padStart(2, '0')}`, txt: m[0], mes };
}

function parcelaDe(txt) {
  const m = txt.match(RE_PARCELA); if (!m) return null;
  const n = +m[1], t = +m[2];
  if (t < 2 || t > 48 || n < 1 || n > t) return null;
  const explicito = /parc/i.test(m[0]) || /\bde\b/i.test(m[0]);
  return { n, total: t, txt: m[0], explicito };
}

function limparDescricao(s) {
  return s.replace(/[&$€][^\s]{0,3}\s*$/, '').replace(/\s+R\s?\$?\s*$/, '').replace(/[|_•·*]+/g, ' ').replace(/\s{2,}/g, ' ').replace(/^[\s\-–:.,]+|[\s\-–:]+$/g, '').trim();
}

// texto: OCR de um print. mesFatura: 'YYYY-MM'. historico: lançamentos para aprender categorias.
export function lerFatura(texto, mesFatura, historico = []) {
  const ano = +mesFatura.slice(0, 4), mesF = +mesFatura.slice(5, 7);
  const linhas = String(texto || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const itens = []; let totalDeclarado = null; let ignorados = 0;
  let descPendente = '', dataPendente = null;
  for (const linha of linhas) {
    const n = norm(linha);
    const val = valorDaLinha(linha);
    if (!val) {
      // "Parcela 2/10" sozinha embaixo da compra
      const pSo = parcelaDe(linha);
      if (pSo && itens.length && !itens[itens.length - 1].parcela && norm(linha.replace(pSo.txt, '')).replace(/parcela|parc\.?/g, '').trim().length < 3) {
        itens[itens.length - 1].parcela = { n: pSo.n, total: pSo.total }; continue;
      }
      // linha só com texto: pode ser a descrição da compra que vem na linha de baixo
      const dt = dataDaLinha(linha, ano);
      if (dt && norm(linha.slice(dt.txt.length)).length < 2) { dataPendente = dt; continue; }
      if (!IGNORAR.test(n) && /[a-zA-Z]{2,}/.test(linha) && linha.length <= 60) {
        descPendente = linha; if (dt) { dataPendente = dt; descPendente = linha.slice(dt.txt.length); }
      }
      continue;
    }
    if (IGNORAR.test(n)) {
      if (/\btotal\b/.test(n) && !/minimo/.test(n) && totalDeclarado == null) totalDeclarado = val.v;
      ignorados++; descPendente = ''; continue;
    }
    if (val.neg) { ignorados++; descPendente = ''; continue; }
    let resto = linha.slice(0, val.ini) + ' ' + linha.slice(val.ini + val.txt.length);
    let dt = dataDaLinha(resto, ano);
    if (dt) resto = resto.slice(resto.indexOf(dt.txt) + dt.txt.length);
    let par = parcelaDe(resto);
    if (par) resto = resto.replace(par.txt, ' ');
    resto = limparDescricao(resto.replace(/\bparcela\b/i, ''));
    let desc = resto;
    if (!/[a-zA-Z]{2,}/.test(desc)) {
      desc = limparDescricao(descPendente);
      if (!par) { par = parcelaDe(descPendente); if (par) desc = limparDescricao(descPendente.replace(par.txt, ' ').replace(/\bparcela\b/i, '')); }
    }
    if (!dt && dataPendente) dt = dataPendente;
    descPendente = ''; dataPendente = null;
    // compra de dezembro numa fatura de janeiro é do ano anterior
    let data = dt ? dt.iso : '';
    if (dt && dt.mes > mesF + 1) data = `${ano - 1}${data.slice(4)}`;
    const conferir = [];
    if (!desc) conferir.push('descricao');
    const cat = desc ? sugerirCategoria({ pessoa: desc }, 'saida', historico) : { categoria: '' };
    itens.push({ descricao: desc, valor: val.v, data, parcela: par ? { n: par.n, total: par.total } : null, categoria: cat.categoria || 'Outros', categoriaSugerida: !!cat.categoria, conferir, incluir: true });
  }
  return { itens, totalDeclarado, ignorados };
}

// Junta vários prints da mesma fatura tirando a sobreposição entre telas roladas.
export function juntarPrints(listas) {
  const out = []; let anterior = [];
  for (const lista of listas) {
    const usados = new Map();
    const chaves = anterior.map(chaveItem);
    for (const it of lista) {
      const k = chaveItem(it);
      const vistosAntes = chaves.filter(x => x === k).length;
      const jaUsados = usados.get(k) || 0;
      if (jaUsados < vistosAntes) { usados.set(k, jaUsados + 1); out.push({ ...it, incluir: false, repetidoDoPrint: true }); continue; }
      out.push(it);
    }
    anterior = lista;
  }
  return out;
}
function chaveItem(it) { return [norm(it.descricao), it.valor, it.data, it.parcela ? it.parcela.n + '/' + it.parcela.total : ''].join('|'); }
