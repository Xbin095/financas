// Lê uma lista de contas e entradas (texto colado, arquivo .txt ou texto de um print)
// e devolve linhas pra você conferir antes de salvar.
import { norm, parseValorBR } from './parser.js';
import { normalizarValorOCR } from './importar-contas.js';

const CAB_ENTRADAS = /^(entradas?( previstas?| do mes)?|rendas?|recebimentos?|ganhos?|receitas?)\s*:?$/;
const CAB_CONTAS = /^(contas?( a pagar| e compromissos)?|compromissos|saidas?|despesas?|gastos?)\s*:?$/;
const IGNORAR = /^(total|soma|saldo|sobra|falta pagar|recebido|pago|or[cç]amento|apos pagar|sem |com |entradas previstas|sobra prevista)\b/;
const FIXA = /\b(todo mes|todos os meses|mensal|fixa|fixo|por mes|\/mes|ao mes)\b/;
const SO_MES = /\b(somente|so|apenas)\s+(nesse|neste|esse|este|em)?\s*(mes|jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)[a-z]*\b|\b(avulsa|avulso|unica|uma vez)\b/;
const RECORRENTES = /\b(vivo|claro|tim|oi|internet|net|luz|energia|enel|cemig|agua|sabesp|aluguel|condominio|netflix|spotify|academia|plano|celular|telefone|game ?pass|seguro)\b/;
const RENDA_PALAVRA = /\b(salario|holerite|pagamento do trabalho|renda|freela|bico|ronda|recebi|me deve|devendo)\b/;

function tiraAcentoLower(s) { return norm(s); }

// valores: "R$ 1.234,56", "1.234", "60", "60,00"
const RE_NUM = /(?<![\d.,/])(?:R\s*\$\s*)?(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:,\d{1,2})?)(?![\d.,/])/gi;

function acharValor(linha) {
  const cands = [];
  let m; RE_NUM.lastIndex = 0;
  while ((m = RE_NUM.exec(linha))) {
    const antes = linha.slice(Math.max(0, m.index - 1), m.index);
    const depois = linha.slice(m.index + m[0].length, m.index + m[0].length + 12).toLowerCase();
    if (antes === '/' || /^\s*(\/|x\b|parcelas?|vezes|de \d)/.test(depois)) continue; // é parcela, não valor
    const v = parseValorBR(m[1]);
    if (v == null) continue;
    cands.push({ v, txt: m[0], ini: m.index, rs: /R/i.test(m[0]) });
  }
  if (!cands.length || (/R\s*\$/i.test(linha) && !cands.some(c=>c.rs))) return null;
  return cands.find(c => c.rs) || cands[cands.length - 1];
}

export function lerLista(texto, mesAtual) {
  const linhas = String(texto || '').split(/\r?\n/).map(l => l.replace(/[✓✔✅❌•·▪►]/g, m => /[✓✔✅]/.test(m) ? ' ✓ ' : ' ').trim()).filter(Boolean);
  let modo = 'conta';
  const itens = [];
  for (const original of linhas) {
    const bruta = normalizarValorOCR(original);
    const n = tiraAcentoLower(bruta.replace(/[:*_#>-]+$/, '').replace(/^[\s*#>-]+/, ''));
    if (CAB_ENTRADAS.test(n)) { modo = 'renda'; continue; }
    if (CAB_CONTAS.test(n)) { modo = 'conta'; continue; }
    if (IGNORAR.test(n)) continue;
    const val = acharValor(bruta);
    if (!val) continue;
    let resto = bruta.slice(0, val.ini) + ' ' + bruta.slice(val.ini + val.txt.length);
    // nomes que contêm palavras de situação ("Mercado Pago") ficam protegidos
    const protegidos = [];
    resto = resto.replace(/mercado\s*pago|pag\s*bank|pague\s*menos/gi, m => { protegidos.push(m); return ` §${protegidos.length - 1}§ `; });
    const nr = tiraAcentoLower(resto);

    // tipo
    let kind = modo;
    if (/^\s*\+/.test(bruta) || /\b(a receber|recebido)\b/.test(nr) || (modo === 'conta' && RENDA_PALAVRA.test(nr) && !/\bpag/.test(nr))) kind = 'renda';
    let tipo = null, parcela = null;
    const p1 = resto.match(/\(?\s*(\d{1,2})\s*(?:\/|de)\s*(\d{1,3})\s*\)?/);
    const p2 = resto.match(/\(?\s*(\d{1,3})\s*(?:parcelas?|x|vezes)(?:\s*(?:restantes?|faltando|que faltam))?\s*\)?/i);
    if (p1 && +p1[2] >= 2 && +p1[1] >= 1 && +p1[1] <= +p1[2]) { tipo = 'parcelada'; parcela = { n: +p1[1], total: +p1[2] }; resto = resto.replace(p1[0], ' '); }
    else if (p2 && +p2[1] >= 1) { tipo = +p2[1] === 1 ? 'avulsa' : 'parcelada'; if (+p2[1] >= 2) parcela = { n: 1, total: +p2[1] }; resto = resto.replace(p2[0], ' '); }
    const nr2 = tiraAcentoLower(resto);
    const soMes = nr2.match(SO_MES);
    if (!tipo && soMes) tipo = 'avulsa';
    if (!tipo && FIXA.test(nr2)) tipo = 'fixa';
    if (soMes) resto = resto.replace(new RegExp(soMes[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'), ' ');

    // situação
    let status = null;
    if (/\b(pendente|a pagar|nao pago|em aberto|falta)\b/.test(nr2)) status = 'pendente';
    else if (/\b(a receber|nao recebi|falta receber)\b/.test(nr2)) status = 'pendente';
    else if (/\b(pago|paga|paguei|quitad)\b|✓/.test(nr2)) status = 'ok';
    else if (/\b(recebido|recebi)\b/.test(nr2)) status = 'ok';

    // nome: tira palavras de controle
    let nome = resto.replace(/✓/g, ' ')
      .replace(/\b(todo m[eê]s|todos os meses|mensal|fixa|fixo|por m[eê]s|ao m[eê]s|pendente|a pagar|n[aã]o pago|em aberto|pago|paga|paguei|quitad[oa]|a receber|recebido|recebi|R\s?\$)\b/gi, ' ')
      .replace(/[()\[\]{}:;=|]+/g, ' ').replace(/\s[-–—]\s/g, ' ').replace(/^[\s\-–—,.+]+|[\s\-–—,.]+$/g, '').replace(/\s{2,}/g, ' ').trim();
    nome = nome.replace(/§(\d+)§/g, (_, i) => protegidos[+i]).replace(/\s{2,}/g, ' ').trim();
    if (!nome || !/[a-zA-ZÀ-ú]/.test(nome)) continue;

    if (!tipo) {
      if (kind === 'renda') tipo = /salario|holerite/.test(tiraAcentoLower(nome)) ? 'fixa' : 'avulsa';
      else tipo = RECORRENTES.test(' ' + tiraAcentoLower(nome) + ' ') ? 'fixa' : 'avulsa';
    }
    if (kind === 'renda' && tipo === 'parcelada') tipo = 'avulsa';
    itens.push({ kind, nome, valor: val.v, tipo, parcela, status: status === 'ok', statusLido: status != null, incluir: true, mes: mesAtual });
  }
  return itens;
}
