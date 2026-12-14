// Responde perguntas em português calculando só sobre os lançamentos salvos.
import { norm, CATEGORIAS, MESES, MESES_ABREV, mesmoNome, fmtBRL } from './parser.js';

const SINONIMOS = {
  'Alimentação': ['comida', 'alimentacao', 'alimento', 'restaurante', 'lanche', 'ifood', 'delivery', 'comer'],
  'Mercado': ['mercado', 'supermercado', 'feira', 'compras de casa'],
  'Transporte': ['transporte', 'uber', 'gasolina', 'combustivel', 'onibus', 'carro', '99'],
  'Contas': ['contas', 'conta de luz', 'luz', 'agua', 'internet', 'boleto', 'boletos', 'celular', 'telefone'],
  'Moradia': ['moradia', 'aluguel', 'casa', 'condominio'],
  'Saúde': ['saude', 'farmacia', 'remedio', 'remedios', 'medico'],
  'Compras': ['compras', 'shopee', 'mercado livre', 'roupa', 'roupas', 'loja'],
  'Lazer': ['lazer', 'diversao', 'jogos', 'cinema', 'role', 'passeio'],
  'Assinaturas': ['assinaturas', 'assinatura', 'streaming', 'netflix', 'spotify'],
  'Educação': ['educacao', 'curso', 'cursos', 'escola', 'faculdade'],
  'Salário': ['salario'],
  'Recebimentos': ['recebimentos'],
  'Outros': ['outros']
};

function ym(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); }

export function rotuloMes(mes) {
  const [a, m] = mes.split('-').map(Number);
  const nomes = ['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];
  return nomes[m - 1] + ' de ' + a;
}

// Descobre o período citado. Sem período citado: todo o histórico.
export function acharPeriodo(q, hoje = new Date()) {
  const n = norm(q);
  if (/(esse|este|neste|nesse) mes|mes atual/.test(n)) { const m = ym(hoje); return { tipo: 'mes', mes: m, rotulo: rotuloMes(m) }; }
  if (/mes passado|ultimo mes/.test(n)) { const d = new Date(hoje.getFullYear(), hoje.getMonth() - 1, 1); const m = ym(d); return { tipo: 'mes', mes: m, rotulo: rotuloMes(m) }; }
  for (let i = 0; i < 12; i++) {
    const re = new RegExp('\\b(' + MESES[i] + '|' + MESES_ABREV[i] + ')\\b(?:\\s*(?:de\\s*)?(\\d{4}))?');
    const m = n.match(re);
    if (m) {
      let ano = m[2] ? +m[2] : hoje.getFullYear();
      if (!m[2] && i > hoje.getMonth()) ano -= 1; // "novembro" em março = novembro do ano passado
      const mes = ano + '-' + String(i + 1).padStart(2, '0');
      return { tipo: 'mes', mes, rotulo: rotuloMes(mes) };
    }
  }
  const a = n.match(/\b(?:em|no ano(?: de)?|de)\s*(20\d{2})\b/);
  if (a) return { tipo: 'ano', ano: a[1], rotulo: 'o ano de ' + a[1] };
  if (/(esse|este) ano/.test(n)) return { tipo: 'ano', ano: String(hoje.getFullYear()), rotulo: 'o ano de ' + hoje.getFullYear() };
  return { tipo: 'tudo', rotulo: 'todo o histórico salvo' };
}

function noPeriodo(l, p) {
  if (!l.data) return p.tipo === 'tudo';
  if (p.tipo === 'mes') return l.data.slice(0, 7) === p.mes;
  if (p.tipo === 'ano') return l.data.slice(0, 4) === p.ano;
  return true;
}

function acharCategoria(trecho) {
  const t = ' ' + norm(trecho) + ' ';
  for (const c of CATEGORIAS) if (t.includes(' ' + norm(c) + ' ')) return c;
  for (const [c, ws] of Object.entries(SINONIMOS)) for (const w of ws) if (t.includes(' ' + w + ' ')) return c;
  return null;
}

const PERIODO_RE = /\s*\b(em|no|na|nesse|neste|esse|este|durante|desde|no mes de|mes passado|ultimo mes)\b.*$/;

function limparAlvo(s) {
  return norm(s).replace(/[?!.]+$/g, '').replace(PERIODO_RE, '').replace(/^(o|a|os|as)\s+/, '').trim();
}

function combinaPessoa(l, alvo) {
  if (!l.pessoa || !alvo) return false;
  const p = norm(l.pessoa);
  return p.includes(alvo) || mesmoNome(l.pessoa, alvo) || alvo.split(' ').every(w => w.length > 1 && p.split(' ').includes(w));
}

function soma(ls) { return ls.reduce((s, l) => s + l.valor, 0); }

// Retorna { ok, titulo, valor (centavos|null), periodo, usados: [lançamentos], ranking? }
export function responder(pergunta, lista, hoje = new Date()) {
  const n = norm(pergunta);
  const p = acharPeriodo(pergunta, hoje);
  const doPeriodo = lista.filter(l => noPeriodo(l, p));
  const saidas = doPeriodo.filter(l => l.tipo === 'saida');
  const entradas = doPeriodo.filter(l => l.tipo === 'entrada');

  // Onde mais gastei
  if (/onde|com o que|em que|qual categoria/.test(n) && /mais gast|gastei mais/.test(n)) {
    if (!saidas.length) return { ok: true, vazio: true, titulo: 'Não há saídas salvas em ' + p.rotulo + '.', valor: null, periodo: p, usados: [] };
    const por = {};
    saidas.forEach(l => { const c = l.categoria || 'Sem categoria'; (por[c] = por[c] || []).push(l); });
    const ranking = Object.entries(por).map(([c, ls]) => ({ categoria: c, total: soma(ls), ls })).sort((a, b) => b.total - a.total);
    const top = ranking[0];
    return { ok: true, titulo: `Você mais gastou com ${top.categoria}`, valor: top.total, periodo: p, usados: top.ls, ranking };
  }

  // Quanto paguei / enviei / transferi pra fulano
  let m = n.match(/quanto (?:eu )?(?:paguei|enviei|mandei|transferi|dei|gastei)\s+(?:pra|para|pro|ao|a|à|com o|com a|na|no)\s+(.+)/);
  if (m && (/\b(paguei|enviei|mandei|transferi|dei)\b/.test(n) || !acharCategoria(m[1]))) {
    const alvo = limparAlvo(m[1]);
    const usados = saidas.filter(l => combinaPessoa(l, alvo));
    if (!usados.length) return { ok: true, vazio: true, titulo: `Não achei pagamentos para “${alvo}” em ${p.rotulo}.`, valor: 0, periodo: p, usados: [] };
    return { ok: true, titulo: `Você pagou para ${usados[0].pessoa}`, valor: soma(usados), periodo: p, usados };
  }

  // Quanto recebi de fulano
  m = n.match(/quanto (?:eu )?recebi\s+(?:de|do|da)\s+(.+)/);
  if (m) {
    const alvo = limparAlvo(m[1]);
    const usados = entradas.filter(l => combinaPessoa(l, alvo));
    if (!usados.length) return { ok: true, vazio: true, titulo: `Não achei entradas de “${alvo}” em ${p.rotulo}.`, valor: 0, periodo: p, usados: [] };
    return { ok: true, titulo: `Você recebeu de ${usados[0].pessoa}`, valor: soma(usados), periodo: p, usados };
  }

  // Quanto gastei com categoria
  m = n.match(/quanto (?:eu )?gastei\s+(?:com|de|em|no|na)\s+(.+)/);
  if (m) {
    const cat = acharCategoria(m[1]);
    if (cat) {
      const usados = saidas.filter(l => l.categoria === cat);
      return { ok: true, vazio: !usados.length, titulo: `Gastos com ${cat}`, valor: soma(usados), periodo: p, usados };
    }
    const alvo = limparAlvo(m[1]);
    const usados = saidas.filter(l => combinaPessoa(l, alvo));
    if (usados.length) return { ok: true, titulo: `Gastos com ${usados[0].pessoa}`, valor: soma(usados), periodo: p, usados };
    return { ok: true, vazio: true, titulo: `Não achei gastos com “${alvo}” em ${p.rotulo}.`, valor: 0, periodo: p, usados: [] };
  }

  // Quanto gastei (total)
  if (/quanto (?:eu )?(gastei|saiu|paguei)/.test(n)) return { ok: true, vazio: !saidas.length, titulo: 'Total de saídas', valor: soma(saidas), periodo: p, usados: saidas };
  if (/quanto (?:eu )?(recebi|entrou|ganhei)/.test(n)) return { ok: true, vazio: !entradas.length, titulo: 'Total de entradas', valor: soma(entradas), periodo: p, usados: entradas };
  if (/saldo|sobrou/.test(n)) {
    const usados = [...entradas, ...saidas];
    return { ok: true, titulo: 'Saldo (entradas menos saídas)', valor: soma(entradas) - soma(saidas), periodo: p, usados };
  }

  return { ok: false, titulo: 'Não entendi a pergunta.', valor: null, periodo: p, usados: [] };
}

export function textoResposta(r) {
  if (!r.ok) return r.titulo;
  if (r.vazio && !r.usados.length) return r.titulo;
  return `${r.titulo}: ${fmtBRL(r.valor)} em ${r.periodo.rotulo} (${r.usados.length} lançamento${r.usados.length === 1 ? '' : 's'}).`;
}
