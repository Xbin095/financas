import { norm, parseValorBR } from './parser.js';

const MESES = 'janeiro fevereiro marco abril maio junho julho agosto setembro outubro novembro dezembro'.split(' ');
const CAB_CONTAS = /\b(contas?\s+a\s+pagar|despesas(?:\s+do\s+mes)?)\b/;
export const CAB_RENDA = /\b(?:entradas?(?:\s+(?:previstas?|do\s+mes))?|receitas?|rendas?|recebimentos|a\s+receber)\b/;
const DE_RENDA = /^(?:[\W_\d]*)(?:salario|ronda|holerite|renda|receita|bico|freela|pro\s*labore|pagamento\s+recebido|pix\s+recebido)\b/;
export function normalizarValorOCR(linha) {
  return linha.replace(/(?<=\d)\s*([.,])\s+(?=\d)/g, '$1').replace(/(?<=\d)\s+([.,])(?=\d)/g, '$1');
}
const OUTRA_SECAO = /^(?:as\s+)?(?:entradas?(?:\s+(?:previstas?|do\s+mes))?|receitas?(?:\s+previstas?)?|rendas?(?:\s+previstas?)?|saldo|resumo)(?:[ :|]*$|.*\br\s*\$)/;
const IGNORAR = /^(?:orcamento|contas?\s+a\s+pagar|despesas(?:\s+do\s+mes)?|falta\s+pagar|sobra(?:\s+prevista)?|total(?:\s|$)|subtotal|valor(?:\s|$)|saldo(?:\s|$)|resumo(?:\s|$)|(?:entradas?|receitas?|rendas?)\s+(?:previstas?|do\s+mes))\b/;
const VAL = '(\\d{1,3}(?:\\.\\d{3})+(?:,\\d{1,2})?|\\d+(?:,\\d{1,2})?)';
const COM_MOEDA = new RegExp('(?:R\\s*[$§S]|\\$)\\s*' + VAL + '(?![\\d.,])', 'gi');
const SEM_MOEDA = new RegExp('(?:\\s*[;|:\\t–—-]\\s*|\\s+)' + VAL + '\\s*$');
const SO_MOEDA = new RegExp('^\\s*(?:R\\s*[$§S]|\\$)\\s*' + VAL + '\\s*$','i');
function limpo(s) { return s.replace(/^[^\p{L}0-9]+/u, '').replace(/^\d+[.)]\s+/u, '').replace(/[\s,;|:\-–—]+$/u, '').trim(); }

export function extrairContas(texto) {
  const normal = norm(texto);
  const data = normal.match(new RegExp('\\b(' + MESES.join('|') + ')\\s*(?:de\\s*)?(20\\d{2})\\b'));
  const numerica = normal.match(/\b(0?[1-9]|1[0-2])\s*[/.-]\s*(20\d{2})\b/);
  const mes = data ? data[2] + '-' + String(MESES.indexOf(data[1]) + 1).padStart(2, '0')
    : numerica ? numerica[2] + '-' + numerica[1].padStart(2, '0') : '';
  const linhas = String(texto).replace(/\r/g, '').split('\n').map(x => normalizarValorOCR(x.trim())).filter(Boolean);
  const pausa = linhas.findIndex(l => CAB_CONTAS.test(norm(l)));
  const itens = []; const revisar = []; const vistos = new Set(); let pendente = '';
  function add(nomeBruto, numero) {
    let nome = limpo(nomeBruto);
    if (!/\p{L}/u.test(nome) || IGNORAR.test(norm(nome)) || DE_RENDA.test(norm(nome))) return;
    const par = nome.match(/(?:\(?\s*(?:parcela\s*)?(\d{1,3})\s*(?:\/|\sde\s)\s*(\d{1,3})\s*\)?)$/i);
    let n = 0, total = 0;
    if (par && +par[1] >= 1 && +par[2] >= 2 && +par[1] <= +par[2] && +par[2] <= 120) {
      n = +par[1]; total = +par[2]; nome = limpo(nome.slice(0, par.index));
    }
    const valor = parseValorBR(numero);
    if (!nome || !Number.isSafeInteger(valor) || valor <= 0) return;
    const chave = [norm(nome), valor, n, total].join('|');
    if (!vistos.has(chave)) { vistos.add(chave); itens.push({ nome, valor, n, total }); }
  }
  for (const linha of linhas.slice(pausa < 0 ? 0 : pausa + 1)) {
    const n = norm(linha);
    if (OUTRA_SECAO.test(n) || /^\W*(?:entradas?|receitas?|rendas?|recebimentos|a receber)(?:\s+(?:previstas?|do mes))?\s*[:|]*$/.test(n)) { if (pausa >= 0 || itens.length) break; pendente = ''; continue; }
    if (IGNORAR.test(n) || /^\d{1,2}[/.-]20\d{2}$/.test(n) || DE_RENDA.test(n)) { pendente = ''; continue; }
    const isolado = linha.match(SO_MOEDA);
    if (isolado) { if (pendente) add(pendente, isolado[1]); pendente = ''; continue; }
    const matches = [...linha.matchAll(COM_MOEDA)];
    if (matches.length) {
      if (matches.length !== 1 || /\d/.test(linha.slice(matches[0].index + matches[0][0].length))) {
        revisar.push(linha); pendente = ''; continue;
      }
      let cursor = 0;
      for (const m of matches) {
        const nome = linha.slice(cursor, m.index);
        // Uma segunda coluna no mesmo alinhamento não é uma nova conta.
        if (cursor) break;
        if (!OUTRA_SECAO.test(norm(nome))) add(nome || pendente, m[1]);
        cursor = m.index + m[0].length;
      }
      pendente = ''; continue;
    }
    if (/(?:\br\s*[$§]|\$)/i.test(linha) || /\d+[.,]\d+[.,]\d+\s*$/.test(linha)) { revisar.push(linha); pendente = ''; continue; }
    const sem = linha.match(SEM_MOEDA);
    if (sem) { add(linha.slice(0, sem.index), sem[1]); pendente = ''; }
    else pendente = /\p{L}{2}/u.test(linha) ? linha : '';
  }
  return { mes, itens, revisar };
}

// Tesseract fornece as coordenadas das palavras. Une nome e valor da linha,
// sem juntar o painel de entradas à direita com o painel de contas à esquerda.
export function temPainelDeContas(texto) { return CAB_CONTAS.test(norm(texto)) && /entradas?\s+(?:previstas?|do\s+mes)/.test(norm(texto)); }

export function analisarImagemContas(tsv, texto) {
  const words = String(tsv || '').split('\n').slice(1).map(l => l.split('\t')).filter(c => c[0] === '5' && c[11]?.trim()).map(c => ({
    x: +c[6], y: +c[7]+(+c[9]/2), h: +c[9], w: +c[8], s: c.slice(11).join('\t')
  })).sort((a,b) => a.y-b.y);
  const alturas = words.map(w=>w.h).sort((a,b)=>a-b);
  const tipica = alturas[Math.floor(alturas.length/2)] || 0;
  const rows = [];
  for (const word of words) {
    if (word.h > tipica * 1.9) continue;
    const last = rows.at(-1);
    if (last && word.y - last.y < Math.max(6, Math.min(word.h, last.h)*.55)) last.ws.push(word);
    else rows.push({ y:word.y, h:word.h, ws:[word] });
  }
  const arr = rows.map(r => { const ws=r.ws.sort((a,b)=>a.x-b.x); return {ws, text:ws.map(w=>w.s).join(' ')}; });
  const header = arr.findIndex(r => CAB_CONTAS.test(norm(r.text)));
  if (header < 0) return { texto, separado: false };
  // O título de renda não precisa estar na mesma linha do título de contas.
  // Compare posição e distância para não confundir com os KPIs no topo.

  const h = arr[header];
  const hX = h.ws.find(w=>/^(contas?|despesas)$/.test(norm(w.s)))?.x ?? h.ws[0].x;
  const candidatos = arr.map((r,i) => {
    const w = r.ws.find(x => /^(?:entradas?|receitas?|rendas?|recebimentos)$/.test(norm(x.s)));
    return w && CAB_RENDA.test(norm(r.text)) ? {i, w, y:r.ws[0].y} : null;
  }).filter(Boolean);
  const direita = candidatos.find(c => c.w.x > hX + tipica * 5 && Math.abs(c.y-h.ws[0].y) <= tipica * 2.8)?.w;
  const abaixo = candidatos.find(c => c.i > header && Math.abs(c.w.x-hX) <= tipica * 4
    && !/\d/.test(arr[c.i].text));
  const separado = !!(direita || abaixo);
  const dataLinha = new RegExp('\\b(' + MESES.join('|') + ')\\s*(?:de\\s*)?20\\d{2}\\b');
  const saida = [arr.slice(0,header).map(r=>r.text).find(t=>dataLinha.test(norm(t))) || String(texto).split('\n').find(t=>dataLinha.test(norm(t))) || '', 'Contas a pagar'];
  for (const r of arr.slice(header+1, abaixo && !direita ? abaixo.i : undefined)) {
    const esquerda = direita ? r.ws.filter(w => w.x+w.w/2 < direita.x - tipica) : [...r.ws];
    const [a,b] = esquerda;
    if (direita && b && a.x < h.ws[0].x + tipica && b.x-a.x-a.w > tipica*.48 && a.s.length <= 4) esquerda.shift();
    const linha = esquerda.map(w=>w.s).join(' ');
    if (linha) saida.push(linha);
  }
  const unido = saida.join('\n');
  if (!separado) return { texto, separado: false };
  return { texto: unido, separado: true };

}
