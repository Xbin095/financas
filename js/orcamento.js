// Orçamento do mês: rendas, contas fixas, parceladas, cartões e avulsas.
// Tudo calculado na hora a partir das definições, então os meses seguintes
// já aparecem com as contas fixas e as parcelas, sem precisar "criar" o mês.
import { norm } from './parser.js';

export function addMes(m, k) {
  const [a, mm] = m.split('-').map(Number);
  const d = new Date(a, mm - 1 + k, 1);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
}
export function diffMes(a, b) { // b - a em meses
  const [y1, m1] = a.split('-').map(Number), [y2, m2] = b.split('-').map(Number);
  return (y2 - y1) * 12 + (m2 - m1);
}
export function mesDaData(iso) { return (iso || '').slice(0, 7); }

// valor vigente de uma definição com histórico [{desde, valor}]
export function valorVigente(def, m) {
  const vs = (def.valores || []).filter(v => v.desde <= m).sort((a, b) => a.desde.localeCompare(b.desde));
  return vs.length ? vs[vs.length - 1].valor : null;
}

function ativoNoMes(def, m) {
  if (def.inicio && m < def.inicio) return false;
  if (def.fim && m > def.fim) return false;
  return true;
}

export function parcelaNoMes(def, m) {
  const p = def.parcelas; if (!p) return null;
  const n = (p.primeira || 1) + diffMes(def.inicio, m);
  if (n < (p.primeira || 1) || n > p.total) return null;
  return { n, total: p.total };
}

const chave = (m, t, id) => `${m}|${t}|${id}`;

// Lançamentos que contam no mês da conta (compras do cartão vão pelo mês da fatura)
export function mesDoLancamento(l) { return l.mesFatura || mesDaData(l.data); }

export function lancamentoDaConta(l, def) {
  if (l.contaId) return l.contaId === def.id;
  return !!l.conta && norm(l.conta) === norm(def.nome);
}

// state = { contas:[], rendas:[], ajustes:{chave:{...}}, lancamentos:[] }
export function linhasContas(m, st) {
  const out = [];
  const cartoes = st.contas.filter(c => c.tipo === 'cartao');
  for (const def of st.contas) {
    if (!ativoNoMes(def, m)) continue;
    const aj = st.ajustes[chave(m, 'c', def.id)] || {};
    if (aj.oculto) continue;
    let valor = null, parcela = null, compras = [];
    if (def.tipo === 'fixa') valor = valorVigente(def, m);
    else if (def.tipo === 'avulsa') { if (def.inicio !== m) continue; valor = def.valor; }
    else if (def.tipo === 'parcelada') { parcela = parcelaNoMes(def, m); if (!parcela) continue; valor = def.valor; }
    else if (def.tipo === 'cartao') {
      compras = st.lancamentos.filter(l => l.tipo === 'saida' && !l.pagamentoDe && lancamentoDaConta(l, def) && mesDoLancamento(l) === m);
      valor = compras.reduce((s, l) => s + l.valor, 0);
    }
    if (aj.valor != null) valor = aj.valor;
    const pagamentos = st.lancamentos.filter(l => l.pagamentoDe === def.id && mesDaData(l.data) === m);
    const parcial = Number.isSafeInteger(aj.valorPagoParcial) ? Math.min(valor || 0, Math.max(0, aj.valorPagoParcial)) : null;
    const pago = parcial != null ? parcial >= (valor || 0) : (aj.pago != null ? !!aj.pago : pagamentos.length > 0);
    out.push({ key: chave(m, 'c', def.id), id: def.id, def, tipo: def.tipo, nome: def.nome, valor: valor || 0, parcela, pago, valorPagoParcial: parcial, pagamentos, compras, ajustado: aj.valor != null });
  }
  // gastos soltos (Pix, débito, dinheiro) que não são de cartão nem pagamento de conta
  const soltos = st.lancamentos.filter(l => l.tipo === 'saida' && !l.pagamentoDe && mesDoLancamento(l) === m && !cartoes.some(c => lancamentoDaConta(l, c)));
  if (soltos.length) out.push({ key: chave(m, 'c', '_soltos'), id: '_soltos', virtual: true, tipo: 'soltos', nome: 'Gastos do mês (Pix e débito)', valor: soltos.reduce((s, l) => s + l.valor, 0), pago: true, compras: soltos });
  return out;
}

export function linhasRendas(m, st) {
  const out = [];
  for (const def of st.rendas) {
    if (!ativoNoMes(def, m)) continue;
    if (def.tipo === 'avulsa' && def.inicio !== m) continue;
    const aj = st.ajustes[chave(m, 'r', def.id)] || {};
    if (aj.oculto) continue;
    const ligados = st.lancamentos.filter(l => l.tipo === 'entrada' && l.rendaId === def.id && mesDoLancamento(l) === m);
    let valor = def.tipo === 'fixa' ? valorVigente(def, m) : (def.valor ?? null);
    if (def.tipo !== 'fixa' && ligados.length) valor = ligados.reduce((s, l) => s + l.valor, 0);
    if (aj.valor !== undefined) valor = aj.valor;
    const recebido = aj.recebido != null ? !!aj.recebido : ligados.length > 0;
    out.push({ key: chave(m, 'r', def.id), id: def.id, def, tipo: def.tipo, nome: def.nome, valor, recebido, ligados, emBranco: valor == null });
  }
  const pix = st.lancamentos.filter(l => l.tipo === 'entrada' && mesDoLancamento(l) === m && !l.rendaId);
  if (pix.length) out.push({ key: chave(m, 'r', '_pix'), id: '_pix', virtual: true, tipo: 'pix', nome: 'Recebidos por Pix', valor: pix.reduce((s, l) => s + l.valor, 0), recebido: true, itens: pix });
  return out;
}

function primeiroMes(st) {
  const ms = [...st.contas.map(c => c.inicio), ...st.rendas.map(r => r.inicio), ...st.lancamentos.map(mesDoLancamento), ...Object.keys(st.ajustes).map(k => k.slice(0, 7))].filter(Boolean).sort();
  return ms[0] || null;
}
function saldoManual(m, st) { const a = st.ajustes[`${m}|s|saldo`]; return a && a.valor != null ? a.valor : null; }
function base(m, st) {
  const contas = linhasContas(m, st), rendas = linhasRendas(m, st);
  return { contas, rendas, entradas: rendas.reduce((s, r) => s + (r.valor || 0), 0), totalContas: contas.reduce((s, c) => s + c.valor, 0) };
}
// Sobra que vem do mês anterior. Começa do primeiro mês com dados e vai somando
// (entradas - contas) de cada mês. Um valor digitado à mão num mês vale a partir dele.
export function saldoInicial(m, st) {
  const man = saldoManual(m, st); if (man != null) return { valor: man, manual: true };
  const p = primeiroMes(st); if (!p || m <= p) return { valor: 0, manual: false };
  let s = 0, mm = p, passos = 0;
  while (mm < m && passos < 240) {
    const mmMan = saldoManual(mm, st); if (mmMan != null) s = mmMan;
    const b = base(mm, st); s += b.entradas - b.totalContas;
    mm = addMes(mm, 1); passos++;
  }
  return { valor: s, manual: false };
}

export function resumoMes(m, st) {
  const { contas, rendas, entradas, totalContas } = base(m, st);
  const si = saldoInicial(m, st);
  const recebido = rendas.filter(r => r.recebido).reduce((s, r) => s + (r.valor || 0), 0);
  const aReceber = rendas.filter(r => !r.recebido && r.valor > 0);
  const faltaPagar = contas.filter(c => !c.pago).reduce((s, c) => s + c.valor - (c.valorPagoParcial || 0), 0);
  const pago = totalContas - faltaPagar;
  const saldoAtual = si.valor + recebido - pago;
  const aposSem = saldoAtual - faltaPagar;
  const aposCom = aposSem + aReceber.reduce((s, r) => s + r.valor, 0);
  return { mes: m, contas, rendas, entradas, recebido, aReceber, totalContas, faltaPagar, pago, saldoInicial: si.valor, saldoManual: si.manual,
    sobra: si.valor + entradas - totalContas, saldoAtual, aposSem, aposCom };
}

// Subcategorias de uma conta: categoria -> lugares -> compras
export function subcategorias(compras) {
  const cats = {};
  for (const l of compras) {
    const c = l.categoria || 'Outros';
    const lugar = (l.pessoa || l.descricao || 'Sem nome').trim();
    cats[c] = cats[c] || { categoria: c, total: 0, lugares: {} };
    cats[c].total += l.valor;
    const k = norm(lugar);
    cats[c].lugares[k] = cats[c].lugares[k] || { nome: lugar, total: 0, itens: [] };
    cats[c].lugares[k].total += l.valor; cats[c].lugares[k].itens.push(l);
  }
  return Object.values(cats).map(c => ({ ...c, lugares: Object.values(c.lugares).sort((a, b) => b.total - a.total) })).sort((a, b) => b.total - a.total);
}

// Uma compra parcelada vista na fatura do mês M como parcela n de total:
// gera o lançamento de M e os das parcelas seguintes nos meses seguintes.
export function gerarParcelas(base, n, total, mesFatura, novoId) {
  const grupo = base.grupo || novoId();
  const out = [];
  for (let k = n; k <= total; k++) {
    out.push({ ...base, id: novoId(), grupo, mesFatura: addMes(mesFatura, k - n), parcela: { n: k, total }, projetada: k > n });
  }
  return out;
}

export function textoParcela(p) { return p ? `${p.n}/${p.total}` : ''; }
