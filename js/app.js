import { banco, pedirPersistencia } from './db.js';
import { lerComprovante, hashArquivo } from './ocr.js';
import { extrairComprovante, acharDuplicados, fmtBRL, parseValorBR, centavosParaCampo, CATEGORIAS, norm, sugerirCategoria } from './parser.js';
import { responder, rotuloMes } from './perguntas.js';
import { resumoMes, subcategorias, gerarParcelas, addMes, mesDaData, mesDoLancamento, lancamentoDaConta, valorVigente, parcelaNoMes, diffMes } from './orcamento.js';
import { marcaHTML, svgIcone, ICONES, ROTULO_ICONE, ICONE_CATEGORIA, acharSelo } from './marcas.js';
import { lerFatura, juntarPrints } from './fatura.js';
import { lerLista } from './importar.js';
import { gerarImagemMes } from './imagem.js';

import { extrairContas, temPainelDeContas, analisarImagemContas } from './importar-contas.js';
import { consolidarCartoes } from './fechamento.js';
const VERSAO = '3.3.0';
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const TIPOS = { saida: 'Saída', entrada: 'Entrada', transferencia: 'Entre minhas contas' };
const TIPO_CONTA = { fixa: 'Todo mês', parcelada: 'Parcelada', cartao: 'Cartão de crédito', avulsa: 'Só neste mês' };
const TIPO_RENDA = { fixa: 'Todo mês, valor fixo', variavel: 'Todo mês, valor muda', avulsa: 'Só neste mês' };
const MESES_NOME = ['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];

let lista = [], contas = [], rendas = [], ajustes = {};
let cfg = { meuNome: '' };
let mesAtual = mesDe(new Date());

function mesDe(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); }
function hojeISO() { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
function dataBR(iso) { if (!iso) return 'sem data'; const [a, m, d] = iso.split('-'); return `${d}/${m}/${a}`; }
function dataLonga(iso) { if (!iso) return 'Sem data'; const [a, m, d] = iso.split('-').map(Number); return new Date(a, m - 1, d).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }); }
function maiuscula(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
function mesCurto(m) { const [a, mm] = m.split('-').map(Number); return MESES_NOME[mm - 1].slice(0, 3) + '/' + a; }
function mesNome(m) { const [a, mm] = m.split('-').map(Number); return maiuscula(MESES_NOME[mm - 1]) + ' de ' + a; }
function novoId() { return (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2)); }
function ordenar(ls) { return [...ls].sort((a, b) => (b.data || '').localeCompare(a.data || '') || (b.criadoEm || 0) - (a.criadoEm || 0)); }
function fmtCurto(c) { if (c == null) return '—'; return c % 100 === 0 ? fmtBRL(c).replace(/,00$/, '') : fmtBRL(c); }
function estado() { return { contas, rendas, ajustes, lancamentos: lista }; }
function contaPorNome(nome) { const n = norm(nome); return n ? contas.find(c => norm(c.nome) === n) : null; }
function cartaoPorNome(nome) { const c = contaPorNome(nome); return c && c.tipo === 'cartao' ? c : null; }

function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), 2800); }

function confirmar(texto, botoes) {
  return new Promise(ok => {
    const d = $('#dlgConfirma');
    $('#confTexto').textContent = texto;
    const box = $('#confBotoes'); box.innerHTML = '';
    let resolvido = false;
    botoes.forEach(b => {
      const el = document.createElement('button'); el.type = 'button'; el.className = 'btn ' + (b.classe || ''); el.textContent = b.texto;
      el.onclick = () => { resolvido = true; d.close(); ok(b.valor); };
      box.appendChild(el);
    });
    d.onclose = () => { if (!resolvido) ok(null); };
    d.showModal();
  });
}

// ---------- navegação ----------
const TITULOS = { orcamento: 'Orçamento', gastos: 'Gastos', perguntar: 'Perguntar', ajustes: 'Ajustes' };
function irPara(tela) {
  document.querySelectorAll('.tela').forEach(s => s.classList.toggle('ativa', s.id === 'tela-' + tela));
  document.querySelectorAll('.abas button').forEach(b => b.classList.toggle('ativa', b.dataset.tela === tela));
  $('#tituloTela').textContent = TITULOS[tela];
  $('#fab').hidden = tela === 'ajustes' || (tela === 'orcamento' && mesEncerrado(mesAtual));
  if (tela === 'orcamento') renderOrcamento();
  if (tela === 'gastos') renderGastos();
  if (tela === 'ajustes') renderAjustes();
  window.scrollTo(0, 0);
}
document.querySelectorAll('.abas button').forEach(b => b.addEventListener('click', () => irPara(b.dataset.tela)));
$('#btnAjustes').addEventListener('click', () => irPara('ajustes'));
document.addEventListener('click', e => { const f = e.target.closest('[data-fechar]'); if (f) f.closest('dialog').close(); });

// ---------- item de lançamento ----------
function itemHTML(l) {
  const sinal = l.tipo === 'saida' ? '-' : l.tipo === 'entrada' ? '+' : '';
  const letra = l.tipo === 'transferencia' ? '⇄' : (l.pessoa || l.categoria || '?').trim().charAt(0).toUpperCase();
  const conta = l.contaId ? (contas.find(c => c.id === l.contaId) || {}).nome : l.conta;
  const marca = l.tipo !== 'transferencia' && [l.pessoa, l.categoria, conta].find(nome => acharSelo(nome)?.logo);
  const sub = [dataBR(l.data), l.categoria, conta, l.parcela ? `parcela ${l.parcela.n}/${l.parcela.total}` : '', l.mesFatura && l.mesFatura !== mesDaData(l.data) ? 'fatura ' + mesCurto(l.mesFatura) : ''].filter(Boolean).join(' · ');
  return `<li><button class="item ${esc(l.tipo)}" type="button" data-id="${esc(l.id)}">
    ${marca ? marcaHTML({nome:marca},32) : `<span class="bolinha" aria-hidden="true">${esc(letra)}</span>`}
    <span class="meio"><b>${esc(l.pessoa || TIPOS[l.tipo] || 'Lançamento')}</b><small>${esc(sub)}</small></span>
    <span class="v">${sinal}${esc(fmtBRL(l.valor))}</span></button></li>`;
}
function ligarItens(raiz) { raiz.querySelectorAll('.item[data-id]').forEach(b => b.addEventListener('click', () => abrirFicha({ id: b.dataset.id }))); }

// ---------- ORÇAMENTO ----------
$('#kicoEnt').innerHTML = svgIcone('moedas', 'currentColor', 22);
$('#kicoFal').innerHTML = svgIcone('recibo', 'currentColor', 22);
$('#kicoSob').innerHTML = svgIcone('grafico', 'currentColor', 22);

function modoReal(m) { return m <= mesDe(new Date()); }

const mesEncerrado = mes => mes < mesDe(new Date());
function renderFechamento(r) {
  const box = $('#fechamentoMes');
  const compras = consolidarCartoes(r.contas);
  const status = (texto, ok) => `<span class="pill ${ok ? 'pago' : 'pend'}">${esc(texto)}</span>`;
  const linha = (marca, nome, valor, estado, info='') => `<li><div class="lin fechamento-linha">${marca}<span class="nm">${esc(nome)}${info ? `<small>${esc(info)}</small>` : ''}</span><b class="vl">${valor == null ? '—' : esc(fmtCurto(valor))}</b></div>${estado}</li>`;
  const contas = r.contas.map(c=>linha(c.virtual ? marcaHTML({nome:'Pix',icone:'pix'},34) : marcaHTML(c.def,34),
    c.nome+(c.parcela ? ` (${c.parcela.n}/${c.parcela.total})` : ''),c.valor,
    status(c.pago ? 'Pago' : c.valorPagoParcial ? 'Parcial' : 'Pendente', c.pago),
    !c.pago && c.valorPagoParcial ? fmtBRL(c.valor-c.valorPagoParcial)+' em aberto' : '')).join('');
  const entradas = r.rendas.map(e=>linha(marcaHTML({...e.def,nome:e.nome,iconePadrao:'alvo'},34),e.nome,e.valor,
    status(e.recebido ? 'Recebido' : e.valor == null ? 'Sem valor' : 'A receber',e.recebido))).join('');
  const painel = (rot, itens, vazio) => `<div class="painel"><div class="phead"><h2>${esc(rot)}</h2></div><ul class="fechamento-lista">${itens || `<li class="vazio">${esc(vazio)}</li>`}</ul></div>`;
  const rank = (a,tipo) => a.map(g=>`<li><details class="fechamento-grupo"><summary>${marcaHTML({nome:g.nome,iconePadrao:tipo==='loja'?'sacola':ICONE_CATEGORIA[g.nome] || 'outros'},34)}<span>${esc(g.nome)}<small>${g.compras} compra${g.compras===1?'':'s'}</small></span><b>${esc(fmtBRL(g.total))}</b></summary><ul>${g.cartoes.map(([cartao,valor])=>`<li><span>${esc(cartao)}</span><b>${esc(fmtBRL(valor))}</b></li>`).join('')}</ul></details></li>`).join('');
  box.innerHTML = `
    <div class="fechamento-cab"><span class="tag">Mês encerrado · consulta</span><button type="button" class="btn" id="btnImagemFechamento">Salvar imagem</button></div>
    <div class="fechamento-numeros">
      <div><span>Recebido</span><b>${esc(fmtCurto(r.recebido))}</b></div>
      <div><span>Pago</span><b>${esc(fmtCurto(r.pago))}</b></div>
      <div><span>Pendente</span><b>${esc(fmtCurto(r.faltaPagar))}</b></div>
    </div>
    ${painel('Entradas do mês',entradas,'Nenhuma entrada registrada.')}
    ${painel('Contas do mês',contas,'Nenhuma conta registrada.')}
    <div class="painel"><div class="phead"><h2>Gastos nos cartões</h2></div><div class="pcorpo">
      <p class="mini">Total das faturas: <b>${esc(fmtBRL(compras.faturado))}</b> · Compras detalhadas: <b>${esc(fmtBRL(compras.detalhado))}</b>.</p>
      ${compras.pendenteDetalhar ? `<p class="mini">Ainda sem detalhar: ${esc(fmtBRL(compras.pendenteDetalhar))}.</p>` : ''}
      ${compras.excedenteDetalhado ? `<p class="mini">Compras acima do total informado em alguns cartões: ${esc(fmtBRL(compras.excedenteDetalhado))}.</p>` : ''}
      <p class="mini">O ranking junta compras registradas nas faturas, sem contar pagamento de fatura de novo. Toque numa linha para ver os cartões.</p>
    </div></div>
    ${painel('Por loja',rank(compras.lojas,'loja'),'Nenhuma compra detalhada nos cartões.')}
    ${painel('Por categoria',rank(compras.categorias,'categoria'),'Nenhuma categoria registrada nas faturas.')}`;
  $('#btnImagemFechamento').onclick = () => $('#btnImagem').click();
}

function renderOrcamento() {
  const [a, m] = mesAtual.split('-').map(Number);
  $('#mesTitulo').innerHTML = `Orçamento de <em>${esc(maiuscula(MESES_NOME[m - 1]))}</em> de ${a}`;
  const r = resumoMes(mesAtual, estado());
  const real = modoReal(mesAtual), fechado = mesEncerrado(mesAtual);
  $('#orcamentoEditavel').hidden = fechado;
  $('#fechamentoMes').hidden = !fechado;
  if ($('#tela-orcamento').classList.contains('ativa')) $('#fab').hidden = fechado;
  if (fechado) {
    $('#mesTitulo').innerHTML = `Fechamento de <em>${esc(maiuscula(MESES_NOME[m - 1]))}</em> de ${a}`;
    renderFechamento(r);
    return;
  }
  // cartões do topo: mês atual/passado mostra o que já aconteceu; mês futuro mostra a previsão
  if (real) {
    $('#kEntRot').textContent = 'Recebido'; $('#kEnt').textContent = fmtCurto(r.recebido);
    $('#kFalRot').textContent = 'Pago'; $('#kFal').textContent = fmtCurto(r.pago);
    $('#kSobRot').textContent = 'Saldo atual'; $('#kSob').textContent = fmtCurto(r.saldoAtual);
    document.querySelector('.kpi.sob').classList.toggle('neg', r.saldoAtual < 0);
  } else {
    $('#kEntRot').textContent = 'Entradas previstas'; $('#kEnt').textContent = fmtCurto(r.entradas);
    $('#kFalRot').textContent = 'Falta pagar'; $('#kFal').textContent = fmtCurto(r.faltaPagar);
    $('#kSobRot').textContent = r.sobra < 0 ? 'Falta prevista' : 'Sobra prevista'; $('#kSob').textContent = fmtCurto(Math.abs(r.sobra));
    document.querySelector('.kpi.sob').classList.toggle('neg', r.sobra < 0);
  }

  // contas
  const mesAbrev = MESES_NOME[m - 1].slice(0, 3);
  $('#listaContas').innerHTML = r.contas.length ? r.contas.map(c => {
    const sub = c.tipo === 'cartao' ? `${c.compras.length} compra${c.compras.length === 1 ? '' : 's'} na fatura` : c.tipo === 'soltos' ? `${c.compras.length} gasto${c.compras.length === 1 ? '' : 's'}` : c.tipo === 'fixa' ? 'todo mês' : '';
    const emAberto = c.valorPagoParcial && !c.pago ? `<small>${esc(fmtBRL(c.valor-c.valorPagoParcial))} em aberto</small>` : '';
    const nome = esc(c.nome) + (c.parcela ? ` (${c.parcela.n}/${c.parcela.total})` : '') + (c.tipo === 'avulsa' ? ` <i>(somente ${esc(mesAbrev)})</i>` : '');
    const marca = c.virtual ? `<span class="ico" style="width:38px;height:38px">${svgIcone('pix', 'currentColor', 23)}</span>` : marcaHTML(c.def, 38);
    const pill = c.virtual ? '<span class="pill pago fixo" aria-hidden="true">Pago</span>'
      : `<button class="pill ${c.pago ? 'pago' : 'pend'}" type="button" data-pago="${esc(c.id)}" aria-pressed="${c.pago}" aria-label="${esc(c.nome)}: ${c.pago ? 'pago, tocar pra voltar a pendente' : 'pendente, tocar pra marcar como pago'}">${c.pago ? 'Pago' : 'Pendente'}</button>`;
    return `<li class="linhaConta"><button class="lin" type="button" data-conta="${esc(c.id)}"><span class="st ${c.pago ? 'ok' : ''}" aria-hidden="true"></span>${marca}<span class="nm">${nome}${sub ? `<small>${esc(sub)}${c.ajustado ? ' · valor ajustado' : ''}</small>` : ''}${emAberto}</span><span class="vl">${esc(fmtCurto(c.valor))}</span></button>${pill}</li>`;
  }).join('') : `<li class="vazio">Nenhuma conta em ${esc(rotuloMes(mesAtual))}.<div class="botoes"><button class="btn prim" type="button" data-acao="novaConta">+ Adicionar conta</button><button class="btn" type="button" data-acao="importar">Várias de uma vez</button></div></li>`;
  $('#totContas').textContent = fmtCurto(r.totalContas);
  $('#listaContas').querySelectorAll('[data-conta]').forEach(b => b.addEventListener('click', () => abrirDetalhe(b.dataset.conta)));
  $('#listaContas').querySelectorAll('[data-pago]').forEach(b => b.addEventListener('click', () => alternarPago(b.dataset.pago)));

  // faixa
  const fx = $('#faixaFalta');
  if (!r.contas.length) { fx.innerHTML = ''; fx.className = 'faixa'; }
  else if (r.faltaPagar > 0) { fx.className = 'faixa'; fx.innerHTML = `${svgIcone('moedas', 'currentColor', 30)}<span>Falta pagar: ${esc(fmtCurto(r.faltaPagar))}</span>`; }
  else { fx.className = 'faixa ok'; fx.innerHTML = `<span>✓ Tudo pago neste mês</span>`; }

  // entradas
  const linhasR = r.rendas.map(x => {
    const marca = x.virtual ? `<span class="ico verde ico-renda" style="width:38px;height:38px">${svgIcone('pix', 'currentColor', 23)}</span>` : marcaHTML({ ...x.def, iconePadrao: 'alvo' }, 38).replace('class="ico"', 'class="ico verde"');
    const sub = x.virtual ? `${x.itens.length} Pix recebido${x.itens.length === 1 ? '' : 's'}` : x.emBranco ? 'toque pra preencher se entrar' : x.tipo === 'avulsa' ? `somente ${mesAbrev}` : x.tipo === 'fixa' ? 'todo mês' : '';
    const pill = x.virtual ? '<span class="pill pago fixo" aria-hidden="true">Recebido</span>' : x.emBranco ? '<span class="pill-vazio"></span>'
      : `<button class="pill ${x.recebido ? 'pago' : 'areceber'}" type="button" data-receb="${esc(x.id)}" aria-pressed="${x.recebido}" aria-label="${esc(x.nome)}: ${x.recebido ? 'recebido' : 'a receber'}">${x.recebido ? 'Recebido' : 'A receber'}</button>`;
    return `<li class="linhaRenda"><button class="lin" type="button" data-renda="${esc(x.id)}">${marca}<span class="nm">${esc(x.nome)}<small>${esc(sub)}</small></span><span class="vl ${x.emBranco ? 'branco' : ''}" style="${x.emBranco ? '' : 'color:var(--ent)'}">${x.emBranco ? 'em branco' : esc(fmtCurto(x.valor))}</span></button>${pill}</li>`;
  });
  const temSaldo = r.saldoInicial !== 0 || r.saldoManual || r.rendas.length;
  if (temSaldo) linhasR.push(`<li class="linhaRenda linhaSaldo"><button class="lin" type="button" id="btnSaldoAnt"><span class="ico" style="width:38px;height:38px">${svgIcone('grafico', 'currentColor', 23)}</span><span class="nm">Sobra do mês anterior<small>${r.saldoManual ? 'valor colocado por você' : 'calculada sozinha · toque pra ajustar'}</small></span><span class="vl" style="${r.saldoInicial < 0 ? 'color:var(--fal)' : ''}">${esc(fmtCurto(r.saldoInicial))}</span></button><span class="pill-vazio"></span></li>`);
  $('#listaRendas').innerHTML = r.rendas.length ? linhasR.join('') : `<li class="vazio">Coloque aqui seu salário e outras rendas.<div class="botoes"><button class="btn prim" type="button" data-acao="novaRenda">+ Adicionar renda</button></div></li>` + linhasR.join('');
  $('#totRendas').textContent = fmtCurto(r.entradas);
  $('#listaRendas').querySelectorAll('[data-renda]').forEach(b => b.addEventListener('click', () => abrirRendaMes(b.dataset.renda)));
  $('#listaRendas').querySelectorAll('[data-receb]').forEach(b => b.addEventListener('click', () => alternarRecebido(b.dataset.receb)));
  const bs = $('#btnSaldoAnt'); if (bs) bs.onclick = () => abrirSaldoAnterior(r);
  document.querySelectorAll('#tela-orcamento [data-acao=novaConta]').forEach(b => b.onclick = () => abrirFormConta(null));
  document.querySelectorAll('#tela-orcamento [data-acao=novaRenda]').forEach(b => b.onclick = () => abrirFormRenda(null));
  document.querySelectorAll('#tela-orcamento [data-acao=importar]').forEach(b => b.onclick = () => abrirImportar());

  // após pagar o restante
  const nomes = r.aReceber.map(x => x.nome).join(' e ');
  const lin = (s, rot, v) => `<li><div class="lin"><span class="sinal" aria-hidden="true">${s}</span><span class="nm">${esc(rot)}</span><span class="vl" style="${v < 0 ? 'color:var(--fal)' : ''}">${esc(fmtCurto(v))}</span></div></li>`;
  $('#listaApos').innerHTML = r.aReceber.length ? lin('−', `Sem ${nomes}`, r.aposSem) + lin('+', `Com ${nomes}`, r.aposCom) : lin('=', 'Saldo no fim do mês', r.aposSem);
  const final = r.aReceber.length ? r.aposCom : r.aposSem;
  const v = $('#veredito');
  if (!r.entradas && !r.totalContas && !r.saldoInicial) { v.textContent = 'Adicione rendas e contas pra ver se vai sobrar.'; v.className = 'veredito'; }
  else if (final >= 0) { v.textContent = `Vai sobrar ${fmtCurto(final)}${r.aReceber.length ? ' se tudo entrar' : ''}`; v.className = 'veredito'; }
  else { v.textContent = `Vai faltar ${fmtCurto(-final)}`; v.className = 'veredito neg'; }
  renderAvisos();
}

async function alternarRecebido(id) {
  const linha = resumoMes(mesAtual, estado()).rendas.find(x => x.id === id); if (!linha) return;
  const temPix = linha.ligados && linha.ligados.length;
  await setAjuste(mesAtual, 'r', id, { recebido: !linha.recebido ? (temPix ? undefined : true) : (temPix ? false : undefined) });
  renderTudo();
}

function abrirSaldoAnterior(r) {
  const d = $('#dlgB'); const ant = addMes(mesAtual, -1);
  d.innerHTML = `<form id="fSaldo"><div class="cab"><h2>Sobra do mês anterior</h2><button class="icone x" type="button" data-fechar aria-label="Fechar">✕</button></div>
    <p class="mini">É o dinheiro que sobrou de ${esc(rotuloMes(ant))} e começa ${esc(rotuloMes(mesAtual))} com você. O app calcula sozinho (entradas menos contas do mês anterior), mas você pode colocar o valor certo.</p>
    <label class="campo"><span class="rot">Valor (use - se faltou)</span><input name="v" inputmode="text" value="${esc((r.saldoInicial < 0 ? '-' : '') + centavosParaCampo(Math.abs(r.saldoInicial)))}" autocomplete="off"></label>
    <p class="erro" id="sErro"></p>
    <div class="acoes">${r.saldoManual ? '<button class="btn" type="button" id="sAuto">Calcular sozinho</button>' : ''}<button class="btn prim" type="submit">Salvar</button></div></form>`;
  d.showModal();
  const f = d.querySelector('#fSaldo');
  const au = d.querySelector('#sAuto'); if (au) au.onclick = async () => { await setAjuste(mesAtual, 's', 'saldo', { valor: undefined }); d.close(); renderTudo(); };
  f.onsubmit = async e => {
    e.preventDefault();
    const t = f.v.value.trim(); const neg = t.startsWith('-'); const v = parseValorBR(t.replace(/^-\s*/, ''));
    if (v == null) return d.querySelector('#sErro').textContent = 'Valor inválido. Ex.: 226,00';
    await setAjuste(mesAtual, 's', 'saldo', { valor: neg ? -v : v }); d.close(); toast('Sobra do mês anterior salva'); renderTudo();
  };
}

$('#mesAnt').addEventListener('click', () => { mesAtual = addMes(mesAtual, -1); renderOrcamento(); });
$('#mesProx').addEventListener('click', () => { mesAtual = addMes(mesAtual, 1); renderOrcamento(); });
$('#btnNovaConta').addEventListener('click', () => abrirFormConta(null));
$('#btnNovaRenda').addEventListener('click', () => abrirFormRenda(null));

async function renderAvisos() {
  const box = $('#avisos'); const partes = [];
  if (!(await banco.cfg('avisoDadosVisto', false))) partes.push(`<div class="aviso">Seus dados ficam só neste aparelho. <b>Limpar os dados do Chrome ou do app pode apagar tudo.</b> Use o backup em Ajustes.<br><button class="btn" type="button" id="avOk">Entendi</button></div>`);
  box.innerHTML = partes.join('');
  const o = $('#avOk'); if (o) o.onclick = async () => { await banco.setCfg('avisoDadosVisto', true); renderAvisos(); };
}

async function setAjuste(m, t, id, patch) {
  const k = `${m}|${t}|${id}`;
  const novo = { ...(ajustes[k] || {}), ...patch };
  Object.keys(novo).forEach(x => novo[x] === undefined && delete novo[x]);
  if (Object.keys(novo).length) ajustes[k] = novo; else delete ajustes[k];
  await banco.setAjuste(k, ajustes[k]);
}

async function alternarPago(id) {
  const linha = resumoMes(mesAtual, estado()).contas.find(c => c.id === id); if (!linha) return;
  const temPix = linha.pagamentos && linha.pagamentos.length;
  await setAjuste(mesAtual, 'c', id, { valorPagoParcial: undefined, pago: !linha.pago ? (temPix ? undefined : true) : (temPix ? false : undefined) });
  toast(!linha.pago ? `${linha.nome} marcada como paga` : `${linha.nome} voltou pra falta pagar`);
  renderTudo();
}

// ---------- DETALHE DA CONTA ----------
function abrirDetalhe(id) {
  const d = $('#dlgA');
  const r = resumoMes(mesAtual, estado());
  const c = r.contas.find(x => x.id === id);
  if (!c) { d.close(); return; }
  const def = c.def;
  let sub = '';
  if (c.tipo === 'parcelada') { const fimM = addMes(def.inicio, def.parcelas.total - (def.parcelas.primeira || 1)); sub = `Parcela ${c.parcela.n} de ${c.parcela.total} · última em ${mesCurto(fimM)}`; }
  else if (c.tipo === 'cartao') sub = `Cartão de crédito · fatura de ${rotuloMes(mesAtual)}`;
  else if (c.tipo === 'soltos') sub = `Pix, débito e dinheiro de ${rotuloMes(mesAtual)}`;
  else sub = TIPO_CONTA[c.tipo] + ' · ' + rotuloMes(mesAtual);
  const marca = c.virtual ? `<span class="ico" style="width:52px;height:52px">${svgIcone('pix', 'currentColor', 32)}</span>` : marcaHTML(def, 52);

  let corpo = '';
  if (c.tipo === 'cartao' || c.tipo === 'soltos') {
    const cats = subcategorias(c.compras);
    const detalhado = c.compras.reduce((s, l) => s + l.valor, 0);
    const tot = detalhado || 1;
    if (c.tipo === 'cartao') {
      const resto = c.valor-detalhado;
      corpo += `<div class="fat-resumo"><div><span>Total da fatura</span><b>${esc(fmtBRL(c.valor))}</b></div><div><span>Compras detalhadas</span><b>${esc(fmtBRL(detalhado))}</b></div>${resto ? `<div class="fat-dif"><span>${resto > 0 ? 'Falta detalhar' : 'Acima do total informado'}</span><b>${esc(fmtBRL(Math.abs(resto)))}</b></div>` : ''}</div>`;
    }
    if (c.tipo === 'cartao') corpo += `<div class="botoes"><button class="btn prim" type="button" data-a="fatura">Ler print da fatura</button><button class="btn" type="button" data-a="compra">+ Compra manual</button></div>`;
    corpo += `<h2 style="margin:18px 0 10px;font-size:21px">Onde foi o gasto</h2>`;
    corpo += cats.length ? cats.map(sc => `<details class="subcat"><summary>${marcaHTML({nome:sc.categoria,iconePadrao:ICONE_CATEGORIA[sc.categoria] || 'outros'},40)}
      <span class="sc-nm">${esc(sc.categoria)}<small>${sc.lugares.map(l => esc(l.nome)).slice(0, 3).join(', ')}${sc.lugares.length > 3 ? '…' : ''}</small><span class="sc-bar"><i style="width:${(sc.total / tot * 100).toFixed(1)}%"></i></span></span>
      <span class="sc-v">${esc(fmtCurto(sc.total))}</span></summary>
      <ul class="lugares">${sc.lugares.map(lg => `<li><details class="fat-loja"><summary><span>${acharSelo(lg.nome)?.logo ? marcaHTML({nome:lg.nome},24) : ''}${esc(lg.nome)}</span><small>${lg.itens.length} · ${esc(fmtCurto(lg.total))}</small></summary><ul class="lista">${lg.itens.map(itemHTML).join('')}</ul></details></li>`).join('')}</ul></details>`).join('')
      : `<p class="mini">Nenhuma compra lançada nesta fatura ainda.</p>`;
  } else {
    const prox = [];
    for (let k = 1; k <= 4; k++) {
      const m = addMes(mesAtual, k);
      const l = resumoMes(m, estado()).contas.find(x => x.id === id);
      if (l) prox.push(`<div class="ranking" style="margin:0"><div><span>${esc(maiuscula(rotuloMes(m)))}${l.parcela ? ` (${l.parcela.n}/${l.parcela.total})` : ''}</span><b>${esc(fmtCurto(l.valor))}</b></div></div>`);
    }
    corpo += `<h2 style="margin:18px 0 8px;font-size:21px">Próximos meses</h2>` + (prox.length ? `<div class="pcorpo" style="padding:0;display:grid;gap:8px">${prox.join('')}</div>` : `<p class="mini">Não aparece nos próximos meses.</p>`);
  }
  if (c.pagamentos && c.pagamentos.length) corpo += `<h2 style="margin:18px 0 8px;font-size:21px">Pagamentos ligados</h2><ul class="lista">${c.pagamentos.map(itemHTML).join('')}</ul>`;

  const acoes = c.virtual ? '' : `<div class="botoes" style="margin-top:18px">
      <button class="btn" type="button" data-a="valor">${c.tipo === 'cartao' ? 'Informar total da fatura' : 'Mudar valor deste mês'}</button>
      <button class="btn" type="button" data-a="editar">Editar conta</button>
      ${c.tipo !== 'avulsa' ? '<button class="btn perigo" type="button" data-a="parar">Parar a partir deste mês</button>' : ''}
      <button class="btn perigo" type="button" data-a="excluir">Excluir conta</button></div>`;

  d.innerHTML = `<div class="cab">${marca}<div style="flex:1"><h2>${esc(c.nome)}</h2><small class="mini" style="margin:0">${esc(sub)}</small></div><button class="icone x" type="button" data-fechar aria-label="Fechar">✕</button></div>
    <div class="det-valor">${esc(fmtCurto(c.valor))}${c.ajustado ? '<small>ajustado só neste mês</small>' : ''}</div>
    <div class="tags">${c.virtual ? '' : c.pago ? '<span class="tag ok">Paga</span>' : '<span class="tag no">Falta pagar</span>'}${c.tipo === 'cartao' ? `<span class="tag">${c.compras.length} compra${c.compras.length === 1 ? '' : 's'}</span>` : ''}</div>
    ${c.virtual ? '' : `<button class="btn ${c.pago ? '' : 'verde'} grande" type="button" data-a="pago">${c.pago ? 'Desmarcar pagamento' : 'Marcar como paga'}</button>`}
    ${corpo}${acoes}`;
  d.querySelectorAll('[data-lanc]').forEach(b => b.addEventListener('click', () => abrirFicha({ id: b.dataset.lanc })));
  d.querySelectorAll('.lista [data-id]').forEach(b => b.addEventListener('click', () => abrirFicha({ id: b.dataset.id })));
  const ac = a => d.querySelector(`[data-a="${a}"]`);
  if (ac('pago')) ac('pago').onclick = async () => { await alternarPago(id); abrirDetalhe(id); };
  if (ac('fatura')) ac('fatura').onclick = () => abrirFatura(def.id);
  if (ac('compra')) ac('compra').onclick = () => abrirFicha({ novo: true, manual: true, campos: { tipo: 'saida', data: hojeISO(), conta: def.nome, mesFatura: mesAtual }, conferir: new Set() });
  if (ac('valor')) ac('valor').onclick = () => abrirValorMes(c);
  if (ac('editar')) ac('editar').onclick = () => abrirFormConta(def);
  if (ac('parar')) ac('parar').onclick = async () => {
    const ok = await confirmar(`Parar ${c.nome} a partir de ${rotuloMes(mesAtual)}? Os meses anteriores continuam como estão.`, [{ texto: 'Cancelar', valor: false }, { texto: 'Parar', valor: true, classe: 'perigo' }]);
    if (!ok) return;
    const nd = { ...def, fim: addMes(mesAtual, -1) }; await salvarConta(nd); d.close(); toast(`${c.nome} não aparece mais a partir de ${rotuloMes(mesAtual)}`); renderTudo();
  };
  if (ac('excluir')) ac('excluir').onclick = async () => {
    const ok = await confirmar(`Excluir ${c.nome} de todos os meses? As compras e Pix já lançados continuam em Gastos.`, [{ texto: 'Cancelar', valor: false }, { texto: 'Excluir', valor: true, classe: 'perigo' }]);
    if (!ok) return;
    await banco.del('contas', def.id); contas = contas.filter(x => x.id !== def.id); d.close(); toast('Conta excluída'); renderTudo();
  };
  d.dataset.conta = id;
  if (!d.open) d.showModal();
}

function abrirValorMes(c) {
  const d = $('#dlgB');
  const fixa = c.tipo === 'fixa', cartao = c.tipo === 'cartao';
  const soma = cartao ? c.compras.reduce((s, l) => s + l.valor, 0) : null;
  d.innerHTML = `<form id="fValor"><div class="cab"><h2>Valor de ${esc(c.nome)}</h2><button class="icone x" type="button" data-fechar aria-label="Fechar">✕</button></div>
    <p class="mini">${esc(maiuscula(rotuloMes(mesAtual)))}${cartao ? ` · soma das compras lançadas: ${esc(fmtBRL(soma))}` : ''}</p>
    <label class="campo"><span class="rot">Valor (R$)</span><input name="v" inputmode="decimal" value="${esc(centavosParaCampo(c.valor))}" autocomplete="off"></label>
    ${fixa ? `<div class="campo"><span class="rot">Vale pra</span><div class="seg"><label><input type="radio" name="q" value="mes" checked><span>Só este mês</span></label><label><input type="radio" name="q" value="diante"><span>Deste mês em diante</span></label></div></div>` : ''}
    <p class="erro" id="vErro"></p>
    <div class="acoes">${c.ajustado ? `<button class="btn" type="button" id="vLimpar">${cartao ? 'Usar soma das compras' : 'Voltar ao valor normal'}</button>` : ''}<button class="btn prim" type="submit">Salvar</button></div></form>`;
  d.showModal();
  const f = d.querySelector('#fValor');
  const lim = d.querySelector('#vLimpar');
  if (lim) lim.onclick = async () => { await setAjuste(mesAtual, 'c', c.id, { valor: undefined }); d.close(); renderTudo(); abrirDetalhe(c.id); };
  f.onsubmit = async e => {
    e.preventDefault();
    const v = parseValorBR(f.v.value); if (v == null) { d.querySelector('#vErro').textContent = 'Valor inválido. Ex.: 60,00'; return; }
    if (fixa && f.q.value === 'diante') {
      const def = { ...c.def, valores: [...(c.def.valores || []).filter(x => x.desde !== mesAtual), { desde: mesAtual, valor: v }] };
      await salvarConta(def); await setAjuste(mesAtual, 'c', c.id, { valor: undefined });
    } else await setAjuste(mesAtual, 'c', c.id, { valor: v });
    d.close(); renderTudo(); abrirDetalhe(c.id);
  };
}

// ---------- FORMULÁRIO DE CONTA ----------
async function salvarConta(def) { await banco.put('contas', def); contas = contas.filter(x => x.id !== def.id).concat(def); }
async function salvarRenda(def) { await banco.put('rendas', def); rendas = rendas.filter(x => x.id !== def.id).concat(def); }

function gradeIcones(atual) {
  return `<div class="icones"><label><input type="radio" name="icone" value="auto" ${!atual || atual === 'auto' ? 'checked' : ''}><span>Auto</span></label>${ICONES.map(i => `<label title="${esc(ROTULO_ICONE[i])}"><input type="radio" name="icone" value="${i}" ${atual === i ? 'checked' : ''} aria-label="${esc(ROTULO_ICONE[i])}"><span>${svgIcone(i, 'currentColor', 24)}</span></label>`).join('')}</div>`;
}

function abrirFormConta(def, tipoInicial) {
  $('#dlgAdd').close();
  const d = $('#dlgB'); const ed = !!def;
  const t = def ? def.tipo : (tipoInicial || 'fixa');
  const valorAtual = def ? (def.tipo === 'fixa' ? valorVigente(def, mesAtual) ?? valorVigente(def, '9999-12') : def.valor) : null;
  const pAtual = def && def.tipo === 'parcelada' ? parcelaNoMes(def, mesAtual) : null;
  d.innerHTML = `<form id="frmConta" novalidate><div class="cab"><h2>${ed ? 'Editar conta' : 'Nova conta a pagar'}</h2><button class="icone x" type="button" data-fechar aria-label="Fechar">✕</button></div>
    <div class="previa" id="cPrev"></div>
    <label class="campo"><span class="rot">Nome</span><input name="nome" value="${esc(def ? def.nome : '')}" placeholder="Ex.: Vivo, Nubank, Empréstimo, Moto" autocomplete="off"></label>
    <div class="campo"><span class="rot">Como ela se repete</span><div class="seg" style="grid-auto-flow:row;grid-template-columns:repeat(2,minmax(0,1fr))">
      ${Object.entries(TIPO_CONTA).map(([k, r]) => `<label><input type="radio" name="tipo" value="${k}" ${t === k ? 'checked' : ''}><span>${r}</span></label>`).join('')}</div></div>
    <label class="campo" id="cValor"><span class="rot" id="cValorRot">Valor (R$)</span><input name="valor" inputmode="decimal" value="${valorAtual != null ? esc(centavosParaCampo(valorAtual)) : ''}" placeholder="0,00" autocomplete="off"></label>
    <div class="campo" id="cParc"><span class="rot">Parcela deste mês</span><div class="duas"><input name="pn" inputmode="numeric" placeholder="Atual (ex.: 2)" value="${pAtual ? pAtual.n : def && def.parcelas ? def.parcelas.primeira : ''}"><input name="pt" inputmode="numeric" placeholder="De quantas (ex.: 9)" value="${def && def.parcelas ? def.parcelas.total : ''}"></div></div>
    <label class="campo" id="cInicio"><span class="rot">Começa em</span><input name="inicio" type="month" value="${esc(def ? (def.tipo === 'parcelada' && pAtual ? mesAtual : def.inicio) : mesAtual)}"></label>
    <p class="mini" id="cDica"></p>
    <details><summary class="mini" style="cursor:pointer">Escolher outro ícone</summary>${gradeIcones(def && def.icone)}</details>
    <p class="erro" id="cErro"></p>
    <div class="acoes"><button class="btn" type="button" data-fechar>Cancelar</button><button class="btn prim" type="submit">Salvar</button></div></form>`;
  d.showModal();
  const f = d.querySelector('#frmConta');
  const atualizar = () => {
    const tipo = f.tipo.value;
    d.querySelector('#cValor').hidden = tipo === 'cartao';
    d.querySelector('#cParc').hidden = tipo !== 'parcelada';
    d.querySelector('#cValorRot').textContent = tipo === 'parcelada' ? 'Valor da parcela (R$)' : 'Valor (R$)';
    d.querySelector('#cInicio').querySelector('.rot').textContent = tipo === 'avulsa' ? 'Mês' : tipo === 'parcelada' ? 'Mês da parcela acima' : 'Começa em';
    d.querySelector('#cDica').textContent = { fixa: 'Aparece sozinha em todos os meses seguintes, até você parar.', parcelada: 'Aparece nos meses seguintes até a última parcela.', cartao: 'O valor é a soma das compras da fatura. Você pode ler o print da fatura depois.', avulsa: 'Só aparece no mês escolhido.' }[tipo];
    const ic = (f.querySelector('input[name=icone]:checked') || {}).value;
    d.querySelector('#cPrev').innerHTML = marcaHTML({ nome: f.nome.value || '?', icone: ic, iconePadrao: tipo === 'cartao' ? 'cartao' : 'recibo' }, 46) + `<span class="nm">${esc(f.nome.value || 'Nome da conta')}</span>`;
  };
  f.addEventListener('input', atualizar); atualizar();
  f.onsubmit = async e => {
    e.preventDefault();
    const err = d.querySelector('#cErro'); const tipo = f.tipo.value; const nome = f.nome.value.trim();
    const valor = parseValorBR(f.valor.value); const inicio = f.inicio.value || mesAtual;
    if (!nome) return err.textContent = 'Dê um nome pra conta.';
    if (tipo !== 'cartao' && (valor == null || valor <= 0)) return err.textContent = 'Coloque o valor. Ex.: 60,00';
    const icone = (f.querySelector('input[name=icone]:checked') || {}).value || 'auto';
    const nd = { ...(def || { id: novoId(), criadoEm: Date.now() }), nome, tipo, icone, inicio };
    delete nd.parcelas; delete nd.valor; if (tipo !== 'fixa') delete nd.valores;
    if (tipo === 'fixa') nd.valores = novosValores(def, inicio, valor);
    else if (tipo === 'parcelada') {
      const pn = parseInt(f.pn.value, 10), pt = parseInt(f.pt.value, 10);
      if (!(pt >= 2 && pn >= 1 && pn <= pt && pt <= 120)) return err.textContent = 'Parcelas inválidas. Ex.: parcela 2 de 9.';
      nd.valor = valor; nd.parcelas = { primeira: pn, total: pt };
    } else if (tipo === 'avulsa') nd.valor = valor;
    await salvarConta(nd);
    d.close(); toast(ed ? 'Conta atualizada' : 'Conta adicionada'); renderTudo();
    if ($('#dlgA').open) abrirDetalhe(nd.id);
  };
}

// valor de conta/renda fixa: mudança vale do mês que você está vendo em diante
function novosValores(def, inicio, valor) {
  let vs;
  if (def && def.tipo === 'fixa' && def.valores && def.valores.length) {
    const desde = mesAtual > inicio ? mesAtual : inicio;
    vs = valorVigente(def, desde) === valor ? [...def.valores] : [...def.valores.filter(x => x.desde < desde), { desde, valor }];
  } else vs = [{ desde: inicio, valor }];
  vs.sort((a, b) => a.desde.localeCompare(b.desde));
  if (vs[0].desde > inicio) vs[0] = { ...vs[0], desde: inicio };
  return vs;
}

// ---------- RENDAS ----------
function abrirFormRenda(def) {
  $('#dlgAdd').close();
  const d = $('#dlgB'); const ed = !!def; const t = def ? def.tipo : 'fixa';
  const v = def ? (def.tipo === 'fixa' ? valorVigente(def, mesAtual) ?? valorVigente(def, '9999-12') : def.valor) : null;
  d.innerHTML = `<form id="fRenda" novalidate><div class="cab"><h2>${ed ? 'Editar renda' : 'Nova renda'}</h2><button class="icone x" type="button" data-fechar aria-label="Fechar">✕</button></div>
    <div class="previa" id="rPrev"></div>
    <label class="campo"><span class="rot">Nome</span><input name="nome" value="${esc(def ? def.nome : '')}" placeholder="Ex.: Salário, Ronda, Internet, Fulano me deve" autocomplete="off"></label>
    <div class="campo"><span class="rot">Como ela entra</span><div class="seg" style="grid-auto-flow:row">
      ${Object.entries(TIPO_RENDA).map(([k, r]) => `<label><input type="radio" name="tipo" value="${k}" ${t === k ? 'checked' : ''}><span>${r}</span></label>`).join('')}</div></div>
    <label class="campo" id="rValor"><span class="rot" id="rValorRot">Valor (R$)</span><input name="valor" inputmode="decimal" value="${v != null ? esc(centavosParaCampo(v)) : ''}" placeholder="0,00" autocomplete="off"></label>
    <label class="campo"><span class="rot" id="rIniRot">Começa em</span><input name="inicio" type="month" value="${esc(def ? def.inicio : mesAtual)}"></label>
    <p class="mini" id="rDica"></p>
    <details><summary class="mini" style="cursor:pointer">Escolher outro ícone</summary>${gradeIcones(def && def.icone)}</details>
    <p class="erro" id="rErro"></p>
    <div class="acoes">${ed ? '<button class="btn perigo" type="button" id="rExcluir">Excluir</button>' : ''}<button class="btn" type="button" data-fechar>Cancelar</button><button class="btn prim" type="submit">Salvar</button></div></form>`;
  d.showModal();
  const f = d.querySelector('#fRenda');
  const atualizar = () => {
    const tipo = f.tipo.value;
    d.querySelector('#rValorRot').textContent = tipo === 'variavel' ? 'Valor (pode deixar em branco)' : 'Valor (R$)';
    d.querySelector('#rIniRot').textContent = tipo === 'avulsa' ? 'Mês' : 'Começa em';
    d.querySelector('#rDica').textContent = { fixa: 'Aparece todo mês com esse valor. Você pode mudar só num mês.', variavel: 'Aparece todo mês em branco. No mês que entrar, você toca e preenche.', avulsa: 'Só neste mês.' }[tipo];
    const ic = (f.querySelector('input[name=icone]:checked') || {}).value;
    d.querySelector('#rPrev').innerHTML = marcaHTML({ nome: f.nome.value || '?', icone: ic, iconePadrao: 'alvo' }, 46).replace('class="ico"', 'class="ico verde"') + `<span class="nm">${esc(f.nome.value || 'Nome da renda')}</span>`;
  };
  f.addEventListener('input', atualizar); atualizar();
  const ex = d.querySelector('#rExcluir');
  if (ex) ex.onclick = async () => {
    const ok = await confirmar(`Excluir ${def.nome} de todos os meses?`, [{ texto: 'Cancelar', valor: false }, { texto: 'Excluir', valor: true, classe: 'perigo' }]);
    if (!ok) return; await banco.del('rendas', def.id); rendas = rendas.filter(x => x.id !== def.id); d.close(); renderTudo();
  };
  f.onsubmit = async e => {
    e.preventDefault();
    const err = d.querySelector('#rErro'); const tipo = f.tipo.value; const nome = f.nome.value.trim();
    const valor = f.valor.value.trim() ? parseValorBR(f.valor.value) : null; const inicio = f.inicio.value || mesAtual;
    if (!nome) return err.textContent = 'Dê um nome pra renda.';
    if (f.valor.value.trim() && valor == null) return err.textContent = 'Valor inválido. Ex.: 2.200,00';
    if (tipo !== 'variavel' && valor == null) return err.textContent = 'Coloque o valor.';
    const icone = (f.querySelector('input[name=icone]:checked') || {}).value || 'auto';
    const nd = { ...(def || { id: novoId(), criadoEm: Date.now() }), nome, tipo, icone, inicio };
    delete nd.valores; delete nd.valor;
    if (tipo === 'fixa') nd.valores = novosValores(def, inicio, valor);
    else if (valor != null) nd.valor = valor;
    await salvarRenda(nd); d.close(); toast(ed ? 'Renda atualizada' : 'Renda adicionada'); renderTudo();
  };
}

function abrirRendaMes(id) {
  const r = resumoMes(mesAtual, estado()).rendas.find(x => x.id === id); if (!r) return;
  if (r.virtual) { filtros = { mes: mesAtual, tipo: 'entrada', cat: '', conta: '' }; irPara('gastos'); return; }
  const d = $('#dlgB');
  d.innerHTML = `<form id="fRM"><div class="cab">${marcaHTML({ ...r.def, iconePadrao: 'alvo' }, 46).replace('class="ico"', 'class="ico verde"')}<h2>${esc(r.nome)}</h2><button class="icone x" type="button" data-fechar aria-label="Fechar">✕</button></div>
    <p class="mini">${esc(maiuscula(rotuloMes(mesAtual)))} · ${esc(TIPO_RENDA[r.tipo])}</p>
    <label class="campo"><span class="rot">Valor deste mês (deixe em branco se não entrar)</span><input name="v" inputmode="decimal" value="${r.valor != null ? esc(centavosParaCampo(r.valor)) : ''}" placeholder="em branco" autocomplete="off"></label>
    <div class="campo"><span class="rot">Situação</span><div class="seg"><label><input type="radio" name="rec" value="0" ${r.recebido ? '' : 'checked'}><span>Previsto</span></label><label><input type="radio" name="rec" value="1" ${r.recebido ? 'checked' : ''}><span>Já recebi</span></label></div></div>
    ${r.ligados && r.ligados.length ? `<p class="mini">Ligado a ${r.ligados.length} Pix recebido(s).</p>` : ''}
    <p class="erro" id="rmErro"></p>
    <div class="acoes"><button class="btn" type="button" id="rmEditar">Editar renda</button><button class="btn prim" type="submit">Salvar</button></div></form>`;
  d.showModal();
  const f = d.querySelector('#fRM');
  d.querySelector('#rmEditar').onclick = () => abrirFormRenda(r.def);
  f.onsubmit = async e => {
    e.preventDefault();
    const txt = f.v.value.trim(); const v = txt ? parseValorBR(txt) : null;
    if (txt && v == null) return d.querySelector('#rmErro').textContent = 'Valor inválido. Ex.: 350,00';
    const padrao = r.def.tipo === 'fixa' ? valorVigente(r.def, mesAtual) : r.def.tipo === 'avulsa' ? r.def.valor : undefined;
    const patch = { recebido: f.rec.value === '1' ? true : (r.ligados && r.ligados.length ? false : undefined) };
    if (r.def.tipo === 'variavel') patch.valor = v == null ? undefined : v;
    else patch.valor = v === padrao ? undefined : v;
    await setAjuste(mesAtual, 'r', id, patch);
    d.close(); renderTudo();
  };
}

// ---------- GASTOS ----------
let filtros = { mes: '', tipo: '', cat: '', conta: '' };
function opcoes(sel, valores, rotTodos, atual) {
  sel.innerHTML = `<option value="">${rotTodos}</option>` + valores.map(v => `<option value="${esc(v.v ?? v)}">${esc(v.r ?? v)}</option>`).join('');
  sel.value = atual || '';
  if (sel.value !== (atual || '')) { const o = document.createElement('option'); o.value = atual; o.textContent = atual; sel.appendChild(o); sel.value = atual; }
}
function renderGastos() {
  const meses = [...new Set(lista.map(mesDoLancamento).filter(Boolean))].sort().reverse();
  opcoes($('#fMes'), meses.map(m => ({ v: m, r: maiuscula(rotuloMes(m)) })), 'Todos os meses', filtros.mes);
  $('#fTipo').value = filtros.tipo;
  const cats = [...new Set([...CATEGORIAS, 'Transferência', ...lista.map(l => l.categoria).filter(Boolean)])];
  opcoes($('#fCat'), cats, 'Todas', filtros.cat);
  const nomesConta = [...new Set([...contas.map(c => c.nome), ...lista.map(l => l.conta).filter(Boolean)])];
  opcoes($('#fConta'), nomesConta, 'Todas', filtros.conta);
  const ls = ordenar(lista.filter(l =>
    (!filtros.mes || mesDoLancamento(l) === filtros.mes) &&
    (!filtros.tipo || l.tipo === filtros.tipo) &&
    (!filtros.cat || (l.categoria || '') === filtros.cat) &&
    (!filtros.conta || norm(l.contaId ? (contas.find(c => c.id === l.contaId) || {}).nome : l.conta) === norm(filtros.conta))));
  const soma = t => ls.filter(l => l.tipo === t).reduce((s, l) => s + l.valor, 0);
  $('#histResumo').textContent = `${ls.length} lançamento(s) · entradas ${fmtBRL(soma('entrada'))} · saídas ${fmtBRL(soma('saida'))}`;
  let html = '', dia = null;
  for (const l of ls) {
    if (l.data !== dia) { if (dia !== null) html += '</ul>'; dia = l.data; html += `<p class="diaRot">${esc(maiuscula(dataLonga(l.data)))}</p><ul class="lista">`; }
    html += itemHTML(l);
  }
  if (ls.length) html += '</ul>';
  $('#histLista').innerHTML = html || '<div class="vazio">Nada encontrado com esses filtros.</div>';
  ligarItens($('#histLista'));
}
[['#fMes', 'mes'], ['#fTipo', 'tipo'], ['#fCat', 'cat'], ['#fConta', 'conta']].forEach(([s, k]) => $(s).addEventListener('change', e => { filtros[k] = e.target.value; renderGastos(); }));

// ---------- ADICIONAR ----------
$('#fab').addEventListener('click', () => $('#dlgAdd').showModal());
$('#btnManual').addEventListener('click', () => { $('#dlgAdd').close(); abrirFicha({ novo: true, campos: { data: hojeISO() }, conferir: new Set(), manual: true }); });
$('#btnFatura').addEventListener('click', () => { $('#dlgAdd').close(); abrirFatura(null); });
$('#btnAddConta').addEventListener('click', () => abrirFormConta(null));
$('#btnAddRenda').addEventListener('click', () => abrirFormRenda(null));
['#inGaleria', '#inCamera'].forEach(s => $(s).addEventListener('change', async e => {
  const f = e.target.files && e.target.files[0]; e.target.value = '';
  $('#dlgAdd').close();
  if (f) processarPrint(f);
}));

const STATUS_OCR = { 'loading tesseract core': 'Carregando leitor', 'initializing tesseract': 'Iniciando leitor', 'loading language traineddata': 'Carregando português', 'initializing api': 'Quase lá', 'recognizing text': 'Lendo o texto', 'preparando imagem': 'Preparando imagem' };

async function processarPrint(arquivo) {
  const dl = $('#dlgLendo'); $('#ocrTitulo').textContent = 'Lendo o comprovante…'; $('#ocrBarra').style.width = '5%'; $('#ocrStatus').textContent = 'Preparando a leitura no aparelho';
  dl.showModal();
  const urlImg = URL.createObjectURL(arquivo);
  try {
    const [hash, r] = await Promise.all([hashArquivo(arquivo), lerComprovante(arquivo, m => {
      $('#ocrStatus').textContent = STATUS_OCR[m.status] || 'Lendo';
      if (m.status === 'recognizing text') $('#ocrBarra').style.width = (20 + m.progress * 80).toFixed(0) + '%';
    })]);
    const x = extrairComprovante(r.texto, { meuNome: cfg.meuNome, historico: lista, confianca: r.confianca });
    dl.close();
    abrirFicha({ novo: true, campos: { ...x.campos, hashImagem: hash }, conferir: x.conferir, legivel: x.legivel, img: urlImg });
  } catch (err) {
    console.error(err); dl.close();
    abrirFicha({ novo: true, campos: { hashImagem: '' }, conferir: new Set(['valor', 'data', 'tipo', 'pessoa', 'categoria']), legivel: false, img: urlImg, erroLeitura: true });
  }
}

// ---------- FICHA DE LANÇAMENTO ----------
let fichaAtual = null;
const form = $('#formFicha');
const CATS_FICHA = () => [...new Set([...CATEGORIAS, 'Transferência', ...lista.map(l => l.categoria).filter(Boolean)])];
function marcar(campo, on) { const el = form.querySelector(`.campo[data-c="${campo}"]`); if (el) el.classList.toggle('conferir', !!on); }

function abrirFicha(op) {
  let campos, conferir, editando = null;
  if (op.id) {
    editando = lista.find(l => l.id === op.id); if (!editando) return;
    campos = { ...editando }; if (editando.contaId && !campos.conta) campos.conta = (contas.find(c => c.id === editando.contaId) || {}).nome || '';
    conferir = new Set();
  } else { campos = op.campos || {}; conferir = op.conferir || new Set(); }
  fichaAtual = { editando, campos, img: op.img, dupDecidido: false };

  $('#fichaTitulo').textContent = editando ? 'Editar lançamento' : op.manual ? 'Novo lançamento' : 'Conferir lançamento';
  $('#btnExcluir').hidden = !editando;
  const aviso = $('#fichaAviso');
  if (op.erroLeitura) aviso.innerHTML = '<div class="aviso">Não consegui ler esse print. Preencha os campos abaixo.</div>';
  else if (op.legivel === false) aviso.innerHTML = '<div class="aviso">O print está ilegível pra mim. Não chutei nenhum valor: preencha os campos marcados com <b>Conferir</b>.</div>';
  else if (!editando && !op.manual) aviso.innerHTML = conferir.size ? '<div class="aviso">Confira os campos marcados antes de salvar.</div>' : '<p class="mini">Tudo foi lido. Dê uma olhada e salve.</p>';
  else if (editando && editando.grupo) aviso.innerHTML = '<p class="mini">Esta é uma parcela. Mudanças aqui valem só pra ela.</p>';
  else aviso.innerHTML = '';
  const img = $('#fichaImg');
  if (op.img) { img.src = op.img; img.hidden = false; } else { img.removeAttribute('src'); img.hidden = true; }

  form.querySelectorAll('input[name=tipo]').forEach(r => r.checked = r.value === campos.tipo);
  form.valor.value = campos.valor != null ? centavosParaCampo(campos.valor) : '';
  form.data.value = campos.data || '';
  form.pessoa.value = campos.pessoa || '';
  const cats = CATS_FICHA();
  $('#dlCategorias').innerHTML = cats.map(c => `<option value="${esc(c)}"></option>`).join('');
  form.categoria.value = campos.categoria || '';
  $('#catFonte').textContent = campos.categoriaFonte === 'historico' ? '(como você categorizou antes)' : campos.categoriaFonte ? '(sugestão)' : '';
  form.conta.value = campos.conta || '';
  form.mesFatura.value = campos.mesFatura || '';
  form.parN.value = ''; form.parT.value = '';
  form.descricao.value = campos.descricao || '';
  ['tipo', 'valor', 'data', 'pessoa', 'categoria'].forEach(c => marcar(c, conferir.has(c)));
  fichaAtual.pagamentoDe = campos.pagamentoDe || ''; fichaAtual.rendaId = campos.rendaId || '';
  atualizarFicha();
  $('#fichaErro').textContent = '';
  $('#dlgFicha').showModal();
  $('#dlgFicha').scrollTop = 0;
  checarDuplicado();
}

function atualizarFicha() {
  const t = (form.querySelector('input[name=tipo]:checked') || {}).value;
  $('#rotPessoa').firstChild.textContent = t === 'entrada' ? 'Quem pagou ' : t === 'transferencia' ? 'Conta / titular ' : 'Pra quem foi (pessoa ou loja) ';
  const cartao = t === 'saida' && cartaoPorNome(form.conta.value);
  $('#campoMesFatura').hidden = !cartao;
  $('#campoParcelas').hidden = !(cartao && (!fichaAtual || !fichaAtual.editando));
  if (cartao && !form.mesFatura.value) form.mesFatura.value = mesDaData(form.data.value) || mesAtual;
  // paga uma conta?
  const mesRef = mesDaData(form.data.value) || mesAtual;
  const opcoesConta = resumoMes(mesRef, estado()).contas.filter(c => !c.virtual);
  $('#campoPagaConta').hidden = !(t === 'saida' && !cartao && opcoesConta.length);
  form.pagamentoDe.innerHTML = '<option value="">Não, é um gasto</option>' + opcoesConta.map(c => `<option value="${esc(c.id)}">Sim, paga ${esc(c.nome)}${c.parcela ? ` (${c.parcela.n}/${c.parcela.total})` : ''} · ${esc(fmtCurto(c.valor))}</option>`).join('');
  form.pagamentoDe.value = fichaAtual && opcoesConta.some(c => c.id === fichaAtual.pagamentoDe) ? fichaAtual.pagamentoDe : '';
  const rs = resumoMes(mesRef, estado()).rendas.filter(r => !r.virtual);
  $('#campoRenda').hidden = !(t === 'entrada' && rs.length);
  form.rendaId.innerHTML = '<option value="">Nenhuma (fica em Recebidos por Pix)</option>' + rs.map(r => `<option value="${esc(r.id)}">${esc(r.nome)}</option>`).join('');
  form.rendaId.value = fichaAtual && rs.some(r => r.id === fichaAtual.rendaId) ? fichaAtual.rendaId : '';
}

form.addEventListener('input', e => {
  const c = e.target.closest('.campo'); if (c) c.classList.remove('conferir');
  if (e.target.name === 'tipo') {
    if (e.target.value === 'transferencia') { form.categoria.value = 'Transferência'; marcar('categoria', false); }
    else if (form.categoria.value === 'Transferência') form.categoria.value = '';
  }
  if (e.target.name === 'pagamentoDe') fichaAtual.pagamentoDe = e.target.value;
  if (e.target.name === 'rendaId') fichaAtual.rendaId = e.target.value;
  if (e.target.name === 'categoria') $('#catFonte').textContent = '';
  if (['tipo', 'conta', 'data'].includes(e.target.name)) atualizarFicha();
  if (e.target.name === 'pessoa' && !form.categoria.value) {
    const t = (form.querySelector('input[name=tipo]:checked') || {}).value;
    const s = sugerirCategoria({ pessoa: form.pessoa.value }, t || 'saida', lista);
    if (s.categoria) { form.categoria.value = s.categoria; $('#catFonte').textContent = '(sugestão)'; }
  }
  if (['valor', 'data', 'pessoa', 'tipo'].includes(e.target.name)) { fichaAtual.dupDecidido = false; checarDuplicado(); }
});

function lerFicha() {
  const tipo = (form.querySelector('input[name=tipo]:checked') || {}).value || '';
  return {
    tipo, valor: parseValorBR(form.valor.value), data: form.data.value || '',
    pessoa: form.pessoa.value.trim(), categoria: form.categoria.value.trim().replace(/\s+/g, ' ').slice(0,50), conta: form.conta.value.trim(), descricao: form.descricao.value.trim()
  };
}

function checarDuplicado() {
  const box = $('#fichaDup');
  if (!fichaAtual) { box.innerHTML = ''; return []; }
  const f = lerFicha();
  const novo = { ...f, hashImagem: fichaAtual.campos.hashImagem, idTransacao: fichaAtual.campos.idTransacao };
  const dups = acharDuplicados(novo, lista, fichaAtual.editando && fichaAtual.editando.id).filter(l => !(fichaAtual.editando && l.grupo && l.grupo === fichaAtual.editando.grupo));
  if (!dups.length || fichaAtual.dupDecidido) { box.innerHTML = ''; return dups; }
  box.innerHTML = `<div class="dup"><b>Parece um comprovante repetido.</b> Já existe:<ul class="lista">${dups.map(itemHTML).join('')}</ul>
    <div class="botoes"><button class="btn" type="button" id="dupDescartar">Descartar este</button><button class="btn" type="button" id="dupManter">É outro, manter</button></div></div>`;
  box.querySelectorAll('.item').forEach(b => b.addEventListener('click', ev => ev.preventDefault()));
  $('#dupDescartar').onclick = () => { $('#dlgFicha').close(); toast('Descartado. Nada foi salvo.'); };
  $('#dupManter').onclick = () => { fichaAtual.dupDecidido = true; box.innerHTML = ''; };
  return dups;
}

form.addEventListener('submit', async e => {
  e.preventDefault();
  const f = lerFicha(); const erros = [];
  if (!f.tipo) { erros.push('o tipo'); marcar('tipo', true); }
  if (f.valor == null || f.valor <= 0) { erros.push('o valor (ex.: 45,90)'); marcar('valor', true); }
  if (!f.data) { erros.push('a data'); marcar('data', true); }
  if (erros.length) { $('#fichaErro').textContent = 'Falta preencher ' + erros.join(', ') + '.'; return; }
  f.categoria = CATS_FICHA().find(c => norm(c) === norm(f.categoria)) || f.categoria || 'Outros';
  if (f.tipo === 'transferencia') f.categoria = 'Transferência';
  else if (f.categoria === 'Transferência') f.categoria = '';
  const dups = checarDuplicado();
  if (dups.length && !fichaAtual.dupDecidido) { $('#fichaErro').textContent = 'Decida antes: é repetido ou é outro lançamento?'; $('#fichaDup').scrollIntoView({ block: 'center' }); return; }
  const cartao = f.tipo === 'saida' ? cartaoPorNome(f.conta) : null;
  const contaDef = contaPorNome(f.conta);
  const extra = {
    contaId: contaDef ? contaDef.id : '',
    mesFatura: cartao ? (form.mesFatura.value || mesDaData(f.data)) : '',
    pagamentoDe: f.tipo === 'saida' && !cartao ? (form.pagamentoDe.value || '') : '',
    rendaId: f.tipo === 'entrada' ? (form.rendaId.value || '') : ''
  };
  if (extra.pagamentoDe && !f.categoria) f.categoria = 'Contas';
  const base = fichaAtual.editando || { id: novoId(), criadoEm: Date.now(), origem: fichaAtual.img ? 'print' : 'manual', hashImagem: fichaAtual.campos.hashImagem || '', idTransacao: fichaAtual.campos.idTransacao || '' };
  const l = { ...base, ...f, ...extra, atualizadoEm: Date.now() };
  if (!l.mesFatura) delete l.mesFatura;
  const pn = parseInt(form.parN.value, 10), pt = parseInt(form.parT.value, 10);
  let novos = [l];
  if (!fichaAtual.editando && cartao && pt >= 2 && pn >= 1 && pn <= pt) novos = gerarParcelas({ ...l, id: undefined }, pn, pt, l.mesFatura, novoId);
  await banco.salvarVarios(novos);
  if (extra.pagamentoDe) await setAjuste(mesDaData(l.data), 'c', extra.pagamentoDe, { pago: undefined });
  if (extra.rendaId) await setAjuste(mesDoLancamento(l), 'r', extra.rendaId, { recebido: undefined });
  const ids = new Set(novos.map(x => x.id));
  lista = lista.filter(x => !ids.has(x.id) && x.id !== l.id).concat(novos);
  $('#dlgFicha').close();
  const mesL = novos[0].mesFatura || mesDaData(novos[0].data); if (mesL) mesAtual = mesL;
  toast(fichaAtual.editando ? 'Lançamento atualizado' : novos.length > 1 ? `Salvo em ${novos.length} parcelas, até ${mesCurto(novos[novos.length - 1].mesFatura)}` : extra.pagamentoDe ? 'Salvo e conta marcada como paga' : 'Lançamento salvo');
  renderTudo();
  if ($('#dlgA').open) abrirDetalhe($('#dlgA').dataset.conta);
});

$('#btnExcluir').addEventListener('click', async () => {
  const l = fichaAtual.editando; if (!l) return;
  $('#dlgFicha').close();
  const futuras = l.grupo ? lista.filter(x => x.grupo === l.grupo && x.parcela && l.parcela && x.parcela.n > l.parcela.n) : [];
  const botoes = [{ texto: 'Cancelar', valor: null }, { texto: 'Excluir', valor: 'um', classe: 'perigo' }];
  if (futuras.length) botoes.push({ texto: `Esta e as ${futuras.length} seguintes`, valor: 'todas', classe: 'perigo' });
  const ok = await confirmar(`Excluir ${l.pessoa || 'lançamento'} de ${fmtBRL(l.valor)} (${dataBR(l.data)})?`, botoes);
  if (!ok) return;
  const remover = ok === 'todas' ? [l, ...futuras] : [l];
  for (const x of remover) await banco.excluir(x.id);
  const ids = new Set(remover.map(x => x.id)); lista = lista.filter(x => !ids.has(x.id));
  toast(remover.length > 1 ? `${remover.length} parcelas excluídas` : 'Lançamento excluído'); renderTudo();
  if ($('#dlgA').open) abrirDetalhe($('#dlgA').dataset.conta);
});

$('#dlgFicha').addEventListener('close', () => {
  if (fichaAtual && fichaAtual.img) URL.revokeObjectURL(fichaAtual.img);
  $('#fichaImg').removeAttribute('src');
  fichaAtual = null;
});

// ---------- FATURA DO CARTÃO ----------
function abrirFatura(contaId) {
  const d = $('#dlgB');
  const cartoes = contas.filter(c => c.tipo === 'cartao');
  d.innerHTML = `<form id="fFat"><div class="cab"><h2>Print da fatura</h2><button class="icone x" type="button" data-fechar aria-label="Fechar">✕</button></div>
    <p class="mini">Tire print da lista de compras da fatura. Se ela for comprida, tire vários prints rolando a tela e escolha todos de uma vez.</p>
    <label class="campo"><span class="rot">Cartão</span><select name="cartao">${cartoes.map(c => `<option value="${esc(c.id)}" ${c.id === contaId ? 'selected' : ''}>${esc(c.nome)}</option>`).join('')}<option value="_novo" ${cartoes.length ? '' : 'selected'}>+ Novo cartão…</option></select></label>
    <label class="campo" id="fatNovo"><span class="rot">Nome do novo cartão</span><input name="novoNome" placeholder="Ex.: Nubank, Mercado Pago" autocomplete="off"></label>
    <label class="campo"><span class="rot">Mês da fatura</span><input name="mes" type="month" value="${esc(mesAtual)}"></label>
    <p class="erro" id="fatErro"></p>
    <label class="btn prim grande" for="inFat">Escolher prints da fatura</label>
    <input id="inFat" type="file" accept="image/*" multiple hidden></form>`;
  d.showModal();
  const f = d.querySelector('#fFat');
  const upd = () => { d.querySelector('#fatNovo').hidden = f.cartao.value !== '_novo'; };
  f.cartao.onchange = upd; upd();
  d.querySelector('#inFat').onchange = async e => {
    const arqs = [...(e.target.files || [])]; e.target.value = '';
    if (!arqs.length) return;
    const err = d.querySelector('#fatErro');
    let cartao = contas.find(c => c.id === f.cartao.value);
    const novoNome = f.novoNome.value.trim();
    if (!cartao) {
      if (!novoNome) { err.textContent = 'Escreva o nome do cartão.'; return; }
      cartao = contaPorNome(novoNome) || { id: novoId(), nome: novoNome, tipo: 'cartao', icone: 'auto', inicio: f.mes.value || mesAtual, criadoEm: Date.now(), _novo: true };
    }
    const mes = f.mes.value || mesAtual;
    d.close();
    const dl = $('#dlgLendo'); dl.showModal();
    const listas = []; let totalDeclarado = null, ignorados = 0, falhas = 0;
    for (let i = 0; i < arqs.length; i++) {
      $('#ocrTitulo').textContent = `Lendo print ${i + 1} de ${arqs.length}…`; $('#ocrBarra').style.width = '5%';
      try {
        const r = await lerComprovante(arqs[i], m => { $('#ocrStatus').textContent = STATUS_OCR[m.status] || 'Lendo'; if (m.status === 'recognizing text') $('#ocrBarra').style.width = (20 + m.progress * 80).toFixed(0) + '%'; });
        const lf = lerFatura(r.texto, mes, lista);
        listas.push(lf.itens); if (lf.totalDeclarado != null) totalDeclarado = lf.totalDeclarado; ignorados += lf.ignorados;
      } catch (er) { console.error(er); falhas++; listas.push([]); }
    }
    dl.close();
    let itens = juntarPrints(listas);
    // já lançado antes nesta fatura?
    const existentes = lista.filter(l => lancamentoDaConta(l, cartao) && mesDoLancamento(l) === mes);
    itens = itens.map(it => existentes.some(x => x.valor === it.valor && norm(x.pessoa) === norm(it.descricao) && (!it.data || x.data === it.data)) ? { ...it, incluir: false, jaLancado: true } : it);
    revisarFatura(cartao, mes, itens, { totalDeclarado, ignorados, falhas, prints: arqs.length });
  };
}

function revisarFatura(cartao, mes, itens, info) {
  const d = $('#dlgB');
  const cats = CATS_FICHA().filter(c => c !== 'Transferência' && c !== 'Salário' && c !== 'Recebimentos');
  const linha = (it, i) => `<div class="fat-item ${it.incluir ? '' : 'off'}" data-i="${i}">
      <input class="ck" type="checkbox" ${it.incluir ? 'checked' : ''} aria-label="Incluir compra">
      <div><div class="f2"><input data-k="descricao" value="${esc(it.descricao)}" placeholder="Loja / descrição" aria-label="Descrição"><input data-k="valor" inputmode="decimal" value="${esc(centavosParaCampo(it.valor))}" aria-label="Valor"></div>
      <div class="f3"><input data-k="categoria" list="fatCategorias" maxlength="50" placeholder="Categoria" aria-label="Categoria da compra" value="${esc(it.categoria || 'Outros')}"><input data-k="parcela" value="${it.parcela ? it.parcela.n + '/' + it.parcela.total : ''}" placeholder="Parcela" aria-label="Parcela"></div></div>
      ${it.repetidoDoPrint ? '<div class="nota">Apareceu também no print anterior (desmarcado)</div>' : it.jaLancado ? '<div class="nota">Já estava lançada nesta fatura (desmarcado)</div>' : !it.descricao ? '<div class="nota">Conferir: não li o nome da loja</div>' : it.data ? `<div class="nota" style="color:var(--mute)">${esc(dataBR(it.data))}</div>` : ''}
    </div>`;
  d.innerHTML = `<div class="cab">${marcaHTML({ ...cartao, iconePadrao: 'cartao' }, 46)}<div style="flex:1"><h2>${esc(cartao.nome)}</h2><small class="mini">Fatura de ${esc(rotuloMes(mes))} · ${info.prints} print(s)</small></div><button class="icone x" type="button" data-fechar aria-label="Fechar">✕</button></div>
    ${info.falhas ? `<div class="aviso">${info.falhas} print(s) não puderam ser lidos.</div>` : ''}
    ${itens.length ? `<p class="mini">Confira as compras. Desmarque o que não for compra e corrija o que estiver errado. Parcelas como 2/10 já vão para os meses seguintes até a última.</p>` : `<div class="aviso">Não encontrei compras nesse print. Você pode adicionar à mão abaixo.</div>`}
    <datalist id="fatCategorias">${cats.map(c => `<option value="${esc(c)}"></option>`).join('')}</datalist>
    <div id="fatLista">${itens.map(linha).join('')}</div>
    <button class="btn" type="button" id="fatAdd">+ Adicionar linha</button>
    <div class="fat-soma"><p id="fatSoma"></p><p class="erro" id="fatErro2"></p><div class="acoes"><button class="btn" type="button" data-fechar>Cancelar</button><button class="btn prim" type="button" id="fatSalvar">Salvar compras</button></div></div>`;
  if (!d.open) d.showModal();
  const sync = () => {
    d.querySelectorAll('.fat-item').forEach(el => {
      const it = itens[+el.dataset.i];
      it.incluir = el.querySelector('.ck').checked; el.classList.toggle('off', !it.incluir);
      it.descricao = el.querySelector('[data-k=descricao]').value.trim();
      it._valorTxt = el.querySelector('[data-k=valor]').value; it.valor = parseValorBR(it._valorTxt);
      const nomeCat = el.querySelector('[data-k=categoria]').value.trim().replace(/\s+/g, ' ').slice(0,50);
      it.categoria = cats.find(c=>norm(c) === norm(nomeCat)) || nomeCat || 'Outros';
      const p = el.querySelector('[data-k=parcela]').value.trim().match(/^(\d{1,2})\s*(?:\/|de)\s*(\d{1,3})$/);
      it.parcela = p && +p[2] >= 2 && +p[1] >= 1 && +p[1] <= +p[2] ? { n: +p[1], total: +p[2] } : null;
      it._parcelaTxt = el.querySelector('[data-k=parcela]').value.trim();
    });
    const sel = itens.filter(i => i.incluir);
    const soma = sel.reduce((s, i) => s + (i.valor || 0), 0);
    let txt = `<b>${sel.length} compra(s): ${esc(fmtBRL(soma))}</b>`;
    if (info.totalDeclarado != null) txt += soma === info.totalDeclarado ? ` · bate com o total do print` : ` · o print diz total ${esc(fmtBRL(info.totalDeclarado))}`;
    d.querySelector('#fatSoma').innerHTML = txt;
  };
  d.querySelector('#fatLista').addEventListener('input', sync);
  d.querySelector('#fatLista').addEventListener('change', sync);
  d.querySelector('#fatAdd').onclick = () => {
    sync(); itens.push({ descricao: '', valor: null, data: '', parcela: null, categoria: 'Outros', incluir: true });
    d.querySelector('#fatLista').insertAdjacentHTML('beforeend', linha(itens[itens.length - 1], itens.length - 1));
    d.querySelector(`.fat-item[data-i="${itens.length - 1}"] [data-k=descricao]`).focus(); sync();
  };
  sync();
  d.querySelector('#fatSalvar').onclick = async () => {
    sync();
    const sel = itens.filter(i => i.incluir);
    const err = d.querySelector('#fatErro2');
    const ruins = sel.filter(i => !i.valor || i.valor <= 0 || !i.descricao || (i._parcelaTxt && !i.parcela));
    if (!sel.length) return err.textContent = 'Nenhuma compra marcada.';
    if (ruins.length) return err.textContent = `Confira ${ruins.length} linha(s): falta nome, valor ou a parcela está diferente de 2/10.`;
    if (cartao._novo) { delete cartao._novo; await salvarConta(cartao); }
    const novos = [];
    for (const it of sel) {
      const base = { tipo: 'saida', valor: it.valor, data: it.data || `${mes}-01`, pessoa: it.descricao, categoria: it.categoria, contaId: cartao.id, conta: cartao.nome, origem: 'fatura', criadoEm: Date.now() };
      if (it.parcela) novos.push(...gerarParcelas(base, it.parcela.n, it.parcela.total, mes, novoId));
      else novos.push({ ...base, id: novoId(), mesFatura: mes });
    }
    await banco.salvarVarios(novos); lista = lista.concat(novos);
    const futuras = novos.filter(n => n.projetada);
    d.close(); mesAtual = mes;
    toast(`${sel.length} compra(s) salvas${futuras.length ? ` + ${futuras.length} parcela(s) nos próximos meses` : ''}`);
    renderTudo(); abrirDetalhe(cartao.id);
  };
}

// ---------- LISTA DE CONTAS (várias de uma vez) ----------
$('#btnImportar').addEventListener('click', () => { $('#dlgAdd').close(); abrirImportar(); });

function abrirImportar(textoInicial, mesInicial = mesAtual, fonteInicial = null) {
  const d = $('#dlgB');
  d.innerHTML = `<form id="fImp"><div class="cab"><h2>Importar contas do mês</h2><button class="icone x" type="button" data-fechar aria-label="Fechar">✕</button></div>
    <p class="mini">Cole sua lista, uma conta por linha. Confira o mês antes de salvar. Exemplo:</p>
    <pre class="mini" style="white-space:pre-wrap;margin:0 0 8px;background:var(--painel);padding:10px;border-radius:10px">Vivo 60 todo mês
Moto 222 3/5
Santander 290 2 parcelas
FIFA 180 somente dez
Internet 110 todo mês pendente
Entradas
Salário 2.800 recebido
Leo 303 a receber</pre>
    <label class="campo"><span class="rot">Mês das contas</span><input name="mes" type="month" value="${esc(mesInicial)}" required></label>
    <textarea class="lista" name="t" placeholder="Cole ou escreva aqui…">${esc(textoInicial || '')}</textarea>
    <div class="botoes"><label class="btn" for="impTxt">Abrir arquivo de texto</label><input id="impTxt" type="file" accept=".txt,.csv,text/plain" hidden>
    <label class="btn" for="impImg">Ler de um print</label><input id="impImg" type="file" accept="image/*" hidden></div>
    <p class="mini" id="impFonte" role="status"></p><p class="erro" id="impErro"></p>
    <div class="acoes"><button class="btn" type="button" data-fechar>Cancelar</button><button class="btn prim" type="submit">Ler lista</button></div></form>`;
  if (!d.open) d.showModal();
  const f = d.querySelector('#fImp'); if (textoInicial) f.dataset.mesManual = '1'; let fonte = fonteInicial; let ocupado = false;
  const mostrarFonte = () => { d.querySelector('#impFonte').textContent = !fonte ? '' : fonte.separado
    ? 'Separei as contas a pagar das entradas. Confira o texto e o mês.'
    : 'Não consegui separar contas e entradas com segurança. Recorte só a área de contas na galeria e tente de novo, ou abra a revisão e marque apenas as contas corretas.'; };
  mostrarFonte();
  d.querySelector('#impTxt').onchange = async e => { const a = e.target.files && e.target.files[0]; e.target.value = ''; if (a) { f.t.value = await a.text(); fonte = null; d.querySelector('#impFonte').textContent = ''; const {mes}=extrairContas(f.t.value); if (mes) f.mes.value=mes; } };
  d.querySelector('#impImg').onchange = async e => {
    const a = e.target.files && e.target.files[0]; e.target.value = ''; if (!a) return;
    const dl = $('#dlgLendo'); $('#ocrTitulo').textContent = 'Lendo a lista…'; $('#ocrBarra').style.width = '5%'; dl.showModal();
    ocupado = true;
    try {
      const r = await lerComprovante(a, m => { $('#ocrStatus').textContent = STATUS_OCR[m.status] || 'Lendo'; if (m.status === 'recognizing text') $('#ocrBarra').style.width = (20 + m.progress * 80).toFixed(0) + '%'; }, { psm:'11' });
      const imagem = analisarImagemContas(r.tsv, r.texto);
      f.t.value = imagem.texto.trim();
      fonte = { separado:imagem.separado, texto:f.t.value };
      mostrarFonte();
      const { mes } = extrairContas(f.t.value);
      if (mes) f.mes.value = mes;
      f.dataset.mesManual = '';
    } catch (er) { console.error(er); d.querySelector('#impErro').textContent = 'Não consegui ler esse print. Você pode colar a lista como texto.'; }
    finally { ocupado = false; if (dl.open) dl.close(); }
  };
  f.mes.addEventListener('input', () => { f.dataset.mesManual = '1'; });
  f.onsubmit = e => {
    e.preventDefault();
    if (ocupado) return;
    const extraido = extrairContas(f.t.value);
    const mes = f.dataset.mesManual ? f.mes.value : (extraido.mes || f.mes.value);
    if (!/^20\d{2}-(0[1-9]|1[0-2])$/.test(mes)) return d.querySelector('#impErro').textContent = 'Confira o mês.';
    const usarPainel = fonte || temPainelDeContas(f.t.value);
    const revisarTudo = !!fonte && (!fonte.separado || fonte.texto !== f.t.value);
    const itens = usarPainel ? extraido.itens.map(x => ({ kind:'conta', nome:x.nome, valor:x.valor, tipo:x.total ? 'parcelada' : 'avulsa', parcela:x.total ? {n:x.n,total:x.total} : null, incluir:!revisarTudo, status:false })) : lerLista(f.t.value, mes);
    if (!itens.length) return d.querySelector('#impErro').textContent = 'Não achei contas com valores claros. Tente recortar só as contas ou cole uma linha por conta, com nome e valor.';
    revisarImportacao(itens, f.t.value, mes, fonte, revisarTudo, usarPainel ? extraido.revisar.length : 0);
  };
}

const TIPOS_IMP_C = { fixa: 'Todo mês', parcelada: 'Parcelada', avulsa: 'Só neste mês', cartao: 'Cartão' };
const TIPOS_IMP_R = { fixa: 'Todo mês', variavel: 'Todo mês, valor muda', avulsa: 'Só neste mês' };

function revisarImportacao(itens, textoOriginal, mes, fonte, revisarTudo, duvidas) {
  const d = $('#dlgB');
  const r0 = resumoMes(mes, estado());
  const existente = it => (it.kind === 'conta' ? r0.contas : r0.rendas).find(x => !x.virtual && norm(x.nome) === norm(it.nome));
  const regra = it => {
    const x = existente(it);
    if (!x) return { bloqueada:false, nota:it.kind === 'conta' ? 'Nova conta neste mês.' : 'Nova entrada neste mês.' };
    if (it.kind !== 'conta') return { bloqueada:true, nota:'Entrada já cadastrada. Será mantida.' };
    const v = it.valor, atual = x.valor || 0;
    if (v == null) return { bloqueada:true, nota:'Confira o valor desta conta.' };
    if (v <= atual) return { bloqueada:true, nota:v === atual ? 'Valor igual. Nada muda.' : 'Valor menor. Mantém o valor atual.' };
    return { bloqueada:false, nota:`Já tem ${fmtBRL(atual)}. Acrescenta só ${fmtBRL(v-atual)} neste mês.` };
  };
  itens.forEach(it => { const r=regra(it); it.bloqueada=r.bloqueada; if (r.bloqueada) it.incluir=false; });
  const linha = (it, i) => {
    const tipos = it.kind === 'conta' ? TIPOS_IMP_C : TIPOS_IMP_R;
    const st = it.kind === 'conta' ? ['Pendente', 'Pago'] : ['A receber', 'Recebido'];
    return `<div class="imp-item ${it.incluir ? '' : 'off'}" data-i="${i}"><input class="ck" type="checkbox" ${it.incluir ? 'checked' : ''} ${it.bloqueada ? 'disabled' : ''} aria-label="Incluir">
      <div style="display:grid;gap:6px">
        <div class="g"><input data-k="nome" value="${esc(it.nome)}" aria-label="Nome"><input data-k="valor" inputmode="decimal" value="${esc(centavosParaCampo(it.valor))}" aria-label="Valor"></div>
        <div class="g"><select data-k="kind" aria-label="Conta ou entrada"><option value="conta" ${it.kind === 'conta' ? 'selected' : ''}>Conta</option><option value="renda" ${it.kind === 'renda' ? 'selected' : ''}>Entrada</option></select>
          <select data-k="tipo" aria-label="Como se repete">${Object.entries(tipos).map(([k, v]) => `<option value="${k}" ${it.tipo === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
        <div class="g"><select data-k="status" aria-label="Situação"><option value="0" ${it.status ? '' : 'selected'}>${st[0]}</option><option value="1" ${it.status ? 'selected' : ''}>${st[1]}</option></select>
          <input data-k="parcela" value="${it.parcela ? it.parcela.n + '/' + it.parcela.total : ''}" placeholder="Parcela 2/5" aria-label="Parcela" ${it.tipo === 'parcelada' ? '' : 'hidden'}></div>
      </div><div class="nota">${esc(regra(it).nota)}</div></div>`;
  };
  const desenhar = () => {
    d.innerHTML = `<div class="cab"><h2>Conferir lista</h2><button class="icone x" type="button" data-fechar aria-label="Fechar">✕</button></div>
      <p class="mini">${itens.length} linha(s) lidas pra ${esc(rotuloMes(mes))}. Confira o tipo de cada uma: <b>Todo mês</b> e <b>Parcelada</b> já vão pros meses seguintes.</p>
      ${revisarTudo ? '<p class="aviso">Não consegui separar as entradas com segurança. Nada veio marcado. Compare com o print e marque só as contas a pagar.</p>' : ''}
      ${duvidas ? '<p class="aviso">Algumas linhas com valores ambíguos ficaram de fora (' + duvidas + '). Toque em Voltar para corrigir o texto se precisar.</p>' : ''}
      <div id="impLista">${itens.map(linha).join('')}</div>
      <div class="fat-soma"><p id="impSoma"></p><p class="erro" id="impErro2"></p><div class="acoes"><button class="btn" type="button" id="impVoltar">Voltar</button><button class="btn prim" type="button" id="impSalvar">Salvar tudo</button></div></div>`;
    const sync = () => {
      let redesenhar = false;
      d.querySelectorAll('.imp-item').forEach(el => {
        const it = itens[+el.dataset.i];
        it.incluir = el.querySelector('.ck').checked; el.classList.toggle('off', !it.incluir);
        it.nome = el.querySelector('[data-k=nome]').value.trim();
        it.valor = parseValorBR(el.querySelector('[data-k=valor]').value);
        const kind = el.querySelector('[data-k=kind]').value; const tipo = el.querySelector('[data-k=tipo]').value;
        if (kind !== it.kind) { it.kind = kind; it.tipo = kind === 'renda' && tipo === 'parcelada' || kind === 'renda' && tipo === 'cartao' ? 'avulsa' : kind === 'conta' && tipo === 'variavel' ? 'fixa' : tipo; redesenhar = true; }
        else if (tipo !== it.tipo) { it.tipo = tipo; redesenhar = true; }
        it.status = el.querySelector('[data-k=status]').value === '1';
        const p = el.querySelector('[data-k=parcela]').value.trim().match(/^(\d{1,3})\s*(?:\/|de)\s*(\d{1,3})$/);
        it.parcela = p && +p[2] >= 2 && +p[1] >= 1 && +p[1] <= +p[2] ? { n: +p[1], total: +p[2] } : null;
        it._parcelaTxt = el.querySelector('[data-k=parcela]').value.trim();
        const r = regra(it), ck = el.querySelector('.ck');
        if (r.bloqueada) ck.checked = false;
        else if (it.bloqueada && !revisarTudo) ck.checked = true;
        it.bloqueada = ck.disabled = r.bloqueada; it.incluir = ck.checked;
        el.classList.toggle('off', !it.incluir);
        el.querySelector('.nota').textContent = r.nota;
      });
      if (redesenhar) { desenhar(); return; }
      const sel = itens.filter(i => i.incluir);
      const sc = sel.filter(i => i.kind === 'conta').reduce((s, i) => s + Math.max(0,(i.valor || 0)-(existente(i)?.valor || 0)), 0), sr = sel.filter(i => i.kind === 'renda').reduce((s, i) => s + (i.valor || 0), 0);
      d.querySelector('#impSoma').innerHTML = `<b>${sel.filter(i => i.kind === 'conta').length} conta(s) · acréscimo no mês: ${esc(fmtBRL(sc))}</b> · ${sel.filter(i => i.kind === 'renda').length} entrada(s): ${esc(fmtBRL(sr))}`;
    };
    d.querySelector('#impLista').addEventListener('change', () => sync(false));
    d.querySelector('#impLista').addEventListener('input', e => { if (e.target.tagName !== 'SELECT') sync(false); });
    d.querySelector('#impVoltar').onclick = () => abrirImportar(textoOriginal, mes, fonte);
    d.querySelector('#impSalvar').onclick = async () => {
      sync(false);
      const sel = itens.filter(i => i.incluir); const err = d.querySelector('#impErro2');
      if (!sel.length) return err.textContent = 'Nenhuma linha marcada.';
      const ruins = sel.filter(i => !i.nome || (!existente(i) && (((i.valor == null || i.valor <= 0) && i.tipo !== 'cartao' && i.tipo !== 'variavel') || (i.tipo === 'parcelada' && !i.parcela))));
      if (ruins.length) return err.textContent = `Confira ${ruins.length} linha(s): falta nome, valor ou parcela (ex.: 2/5).`;
      const cs = [], rs = [], ajustesNovos = [], vistos = new Set();
      for (const it of sel) {
        const chaveNome = it.kind+'|'+norm(it.nome);
        if (vistos.has(chaveNome)) return err.textContent = `“${it.nome}” aparece duas vezes na seleção. Desmarque a repetida.`;
        vistos.add(chaveNome);
        const anterior = existente(it);
        if (anterior) {
          if (regra(it).bloqueada) continue;
          const antigo = ajustes[anterior.key] || {};
          const parcial = anterior.pago ? anterior.valor : anterior.valorPagoParcial;
          ajustesNovos.push([anterior.key,{...antigo, valor:it.valor, ...(parcial != null ? {valorPagoParcial:parcial} : {})}]);
          continue;
        }
        const id = novoId(), def = {id, nome:it.nome, tipo:it.tipo, icone:'auto', inicio:mes, criadoEm:Date.now()};
        if (it.tipo === 'fixa') def.valores = [{desde:mes, valor:it.valor}];
        else if (it.tipo === 'parcelada') { def.valor=it.valor; def.parcelas={primeira:it.parcela.n,total:it.parcela.total}; }
        else if (it.tipo !== 'cartao' && it.valor != null) def.valor = it.valor;
        if (it.kind === 'conta') { cs.push(def); if (it.status) ajustesNovos.push([`${mes}|c|${id}`,{pago:true}]); }
        else { rs.push(def); if (it.status) ajustesNovos.push([`${mes}|r|${id}`,{recebido:true}]); }
      }
      const botao=d.querySelector('#impSalvar'); if (botao.disabled) return; botao.disabled = true;
      try {
        await banco.importarOrcamento(cs, rs, ajustesNovos);
        contas=contas.concat(cs); rendas=rendas.concat(rs);
        for (const [k,v] of ajustesNovos) ajustes[k]=v;
        mesAtual=mes; d.close(); irPara('orcamento'); renderTudo(); toast('Orçamento atualizado');
      } catch { err.textContent='Não foi possível salvar o lote. Nenhuma alteração foi gravada.'; }
      finally { botao.disabled=false; }
    };
    sync(false);
  };
  desenhar();
  if (!d.open) d.showModal();
}

// ---------- IMAGEM DO MÊS ----------
$('#btnImagem').addEventListener('click', async () => {
  const r = resumoMes(mesAtual, estado());
  const dl = $('#dlgLendo'); $('#ocrTitulo').textContent = 'Montando a imagem…'; $('#ocrBarra').style.width = '60%'; $('#ocrStatus').textContent = 'Desenhando no aparelho'; dl.showModal();
  let blob;
  try { blob = await gerarImagemMes(r, mesAtual, modoReal(mesAtual), mesEncerrado(mesAtual)); } catch (e) { console.error(e); }
  dl.close();
  if (!blob) return toast('Não consegui gerar a imagem');
  const nome = `orcamento-${mesAtual}.png`;
  const url = URL.createObjectURL(blob);
  const d = $('#dlgB');
  d.innerHTML = `<div class="cab"><h2>Imagem do mês</h2><button class="icone x" type="button" data-fechar aria-label="Fechar">✕</button></div>
    <img id="imgPrevia" src="${url}" alt="Imagem do orçamento de ${esc(rotuloMes(mesAtual))}">
    <div class="acoes"><button class="btn" type="button" id="imgCompart">Compartilhar</button><button class="btn prim" type="button" id="imgSalvar">Salvar na galeria</button></div>
    <p class="mini">Ao salvar, a imagem vai pra pasta Download, que aparece na galeria do celular.</p>`;
  d.showModal();
  d.addEventListener('close', () => URL.revokeObjectURL(url), { once: true });
  d.querySelector('#imgSalvar').onclick = () => { const a = document.createElement('a'); a.href = url; a.download = nome; document.body.appendChild(a); a.click(); a.remove(); toast('Imagem salva'); };
  const arquivo = new File([blob], nome, { type: 'image/png' });
  const bc = d.querySelector('#imgCompart');
  if (!(navigator.canShare && navigator.canShare({ files: [arquivo] }))) bc.hidden = true;
  bc.onclick = async () => { try { await navigator.share({ files: [arquivo], title: 'Orçamento de ' + rotuloMes(mesAtual) }); } catch { } };
});

// ---------- BACKUP DISCRETO ----------
$('#btnBackupRapido').addEventListener('click', () => {
  const d = $('#dlgB');
  d.innerHTML = `<div class="cab"><h2>Backup</h2><button class="icone x" type="button" data-fechar aria-label="Fechar">✕</button></div>
    <p class="mini">Uma cópia de tudo (contas, rendas e lançamentos) num arquivo. Se limpar o Chrome ou trocar de celular, é só restaurar.</p>
    <div class="acoes"><button class="btn" type="button" id="bkRest">Restaurar</button><button class="btn prim" type="button" id="bkFazer">Fazer backup</button></div>`;
  d.showModal();
  d.querySelector('#bkFazer').onclick = () => { $('#btnBackup').click(); d.close(); };
  d.querySelector('#bkRest').onclick = () => { d.close(); $('#inRestaurar').click(); };
});

// ---------- PERGUNTAS ----------
const EXEMPLOS = ['Onde eu mais gastei esse mês?', 'Quanto gastei com comida em novembro?', 'Quanto paguei pra ', 'Quanto recebi esse mês?', 'Qual o saldo do mês passado?'];
function renderChips() {
  const pessoas = [...new Set(lista.filter(l => l.tipo === 'saida' && l.pessoa).map(l => l.pessoa.split(' ').slice(0, 2).join(' ')))];
  $('#chips').innerHTML = EXEMPLOS.map(e => `<button type="button">${esc(e === 'Quanto paguei pra ' ? e + (pessoas[0] || 'fulano') + '?' : e)}</button>`).join('');
  $('#chips').querySelectorAll('button').forEach(b => b.addEventListener('click', () => { $('#qInput').value = b.textContent; perguntar(); }));
}
function perguntar() {
  const q = $('#qInput').value.trim(); if (!q) return;
  const r = responder(q, lista, new Date());
  const box = $('#resposta');
  if (!r.ok) { box.innerHTML = `<div class="resp"><b>Não entendi essa.</b><p class="mini">Tente: “Onde eu mais gastei esse mês?”, “Quanto gastei com transporte em novembro?”, “Quanto paguei pra Maria?”, “Quanto recebi em dezembro?”.</p></div>`; return; }
  const rank = r.ranking ? `<div class="ranking">${r.ranking.map(x => `<div><span>${esc(x.categoria)}</span><b>${esc(fmtBRL(x.total))}</b></div>`).join('')}</div>` : '';
  const semNada = r.vazio && !r.usados.length;
  box.innerHTML = `<div class="resp" aria-live="polite"><div>${esc(r.titulo)}${semNada ? '' : ':'}</div>
    ${semNada ? '' : `<div class="grande">${esc(fmtBRL(r.valor))}</div>`}
    <div class="per">Período: ${esc(r.periodo.rotulo)} · ${r.usados.length} lançamento(s) usados no cálculo</div>${rank}
    ${r.usados.length ? `<h2>Lançamentos usados</h2><ul class="lista">${ordenar(r.usados).map(itemHTML).join('')}</ul>` : ''}</div>`;
  ligarItens(box);
}
$('#formPergunta').addEventListener('submit', e => { e.preventDefault(); perguntar(); });

// ---------- AJUSTES, CSV, BACKUP ----------
async function renderAjustes() {
  $('#cfgNome').value = cfg.meuNome;
  $('#versao').textContent = VERSAO;
  let p = null; try { p = navigator.storage && navigator.storage.persisted ? await navigator.storage.persisted() : null; } catch { }
  $('#statusPersist').textContent = p === true ? 'O navegador marcou estes dados como persistentes (menos chance de serem apagados sozinhos).' : 'O navegador ainda pode apagar estes dados se faltar espaço. Instalar o app na tela inicial ajuda.';
}
$('#btnSalvarCfg').addEventListener('click', async () => {
  cfg.meuNome = $('#cfgNome').value.trim();
  await banco.setCfg('meuNome', cfg.meuNome); pedirPersistencia();
  toast('Ajustes salvos'); renderTudo();
});

function baixar(nome, conteudo, tipo) {
  const blob = new Blob([conteudo], { type: tipo });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nome;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
function carimbo() { const d = new Date(); return hojeISO() + '_' + String(d.getHours()).padStart(2, '0') + String(d.getMinutes()).padStart(2, '0'); }

function gerarCSV(ls) {
  const cel = v => { const s = String(v ?? ''); return /[;"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const linhas = [['Data', 'Tipo', 'Valor', 'Pessoa ou loja', 'Categoria', 'Conta ou cartão', 'Mês da fatura', 'Parcela', 'Observação', 'Origem', 'ID da transação'].join(';')];
  for (const l of ordenar(ls).reverse()) {
    const conta = l.contaId ? (contas.find(c => c.id === l.contaId) || {}).nome || l.conta : l.conta;
    linhas.push([dataBR(l.data), TIPOS[l.tipo] || l.tipo, (l.tipo === 'saida' ? '-' : '') + centavosParaCampo(l.valor).replace(/\./g, ''), l.pessoa, l.categoria, conta, l.mesFatura ? mesCurto(l.mesFatura) : '', l.parcela ? l.parcela.n + '/' + l.parcela.total : '', l.descricao, l.origem, l.idTransacao].map(cel).join(';'));
  }
  return '﻿' + linhas.join('\r\n');
}
$('#btnCsv').addEventListener('click', () => {
  if (!lista.length) return toast('Ainda não há lançamentos');
  baixar(`financas-lancamentos_${carimbo()}.csv`, gerarCSV(lista), 'text/csv;charset=utf-8');
});
$('#btnBackup').addEventListener('click', async () => {
  const dados = { app: 'financas-por-print', versao: 2, exportadoEm: new Date().toISOString(), config: { meuNome: cfg.meuNome }, contas, rendas, ajustes, lancamentos: lista };
  baixar(`financas-backup_${carimbo()}.json`, JSON.stringify(dados, null, 1), 'application/json');
  await banco.setCfg('ultimoBackup', Date.now()); toast('Backup gerado');
});

const STR = v => String(v ?? '');
const MES_OK = m => /^\d{4}-\d{2}$/.test(m || '');
function limparLanc(l) {
  if (!(l && typeof l.id === 'string' && Number.isInteger(l.valor) && l.valor > 0 && ['saida', 'entrada', 'transferencia'].includes(l.tipo) && (!l.data || /^\d{4}-\d{2}-\d{2}$/.test(l.data)))) return null;
  const o = { id: l.id, tipo: l.tipo, valor: l.valor, data: l.data || '', pessoa: STR(l.pessoa), categoria: STR(l.categoria), conta: STR(l.conta), descricao: STR(l.descricao), origem: STR(l.origem), idTransacao: STR(l.idTransacao), hashImagem: STR(l.hashImagem), criadoEm: +l.criadoEm || Date.now(), atualizadoEm: +l.atualizadoEm || Date.now() };
  if (l.contaId) o.contaId = STR(l.contaId); if (MES_OK(l.mesFatura)) o.mesFatura = l.mesFatura; if (l.pagamentoDe) o.pagamentoDe = STR(l.pagamentoDe); if (l.rendaId) o.rendaId = STR(l.rendaId);
  if (l.grupo) o.grupo = STR(l.grupo); if (l.parcela && Number.isInteger(l.parcela.n) && Number.isInteger(l.parcela.total)) o.parcela = { n: l.parcela.n, total: l.parcela.total }; if (l.projetada) o.projetada = true;
  return o;
}
function limparDef(c, tiposOk) {
  if (!(c && typeof c.id === 'string' && STR(c.nome) && tiposOk.includes(c.tipo) && MES_OK(c.inicio))) return null;
  const o = { id: c.id, nome: STR(c.nome), tipo: c.tipo, icone: STR(c.icone || 'auto'), inicio: c.inicio, criadoEm: +c.criadoEm || Date.now() };
  if (MES_OK(c.fim)) o.fim = c.fim;
  if (Array.isArray(c.valores)) o.valores = c.valores.filter(v => MES_OK(v.desde) && Number.isInteger(v.valor)).map(v => ({ desde: v.desde, valor: v.valor }));
  if (Number.isInteger(c.valor)) o.valor = c.valor;
  if (c.parcelas && Number.isInteger(c.parcelas.total)) o.parcelas = { primeira: +c.parcelas.primeira || 1, total: c.parcelas.total };
  return o;
}
$('#inRestaurar').addEventListener('change', async e => {
  const f = e.target.files && e.target.files[0]; e.target.value = ''; if (!f) return;
  let dados;
  try { dados = JSON.parse(await f.text()); } catch { return confirmar('Esse arquivo não é um backup válido.', [{ texto: 'Ok', valor: 1 }]); }
  if (!dados || dados.app !== 'financas-por-print' || !Array.isArray(dados.lancamentos)) return confirmar('Esse arquivo não é um backup deste app.', [{ texto: 'Ok', valor: 1 }]);
  const ls = dados.lancamentos.map(limparLanc).filter(Boolean);
  const cs = (dados.contas || []).map(c => limparDef(c, ['fixa', 'parcelada', 'cartao', 'avulsa'])).filter(Boolean);
  const rs = (dados.rendas || []).map(c => limparDef(c, ['fixa', 'variavel', 'avulsa'])).filter(Boolean);
  const modo = await confirmar(`Backup com ${ls.length} lançamento(s), ${cs.length} conta(s) e ${rs.length} renda(s). Como restaurar?`,
    [{ texto: 'Cancelar', valor: null }, { texto: 'Juntar com os atuais', valor: 'juntar' }, { texto: 'Substituir tudo', valor: 'substituir', classe: 'perigo' }]);
  if (!modo) return;
  if (modo === 'substituir') {
    for (const s of ['lancamentos', 'contas', 'rendas', 'ajustes']) await banco.limparStore(s);
    lista = []; contas = []; rendas = []; ajustes = {};
    cfg.meuNome = STR(dados.config && dados.config.meuNome); await banco.setCfg('meuNome', cfg.meuNome);
  }
  const idsL = new Set(lista.map(l => l.id)), idsC = new Set(contas.map(c => c.id)), idsR = new Set(rendas.map(r => r.id));
  const nl = ls.filter(l => !idsL.has(l.id)), nc = cs.filter(c => !idsC.has(c.id)), nr = rs.filter(r => !idsR.has(r.id));
  await banco.salvarVarios(nl); lista = lista.concat(nl);
  for (const c of nc) await salvarConta(c);
  for (const r of nr) await salvarRenda(r);
  if (dados.ajustes && typeof dados.ajustes === 'object') for (const [k, v] of Object.entries(dados.ajustes)) {
    if (!/^\d{4}-\d{2}\|[crs]\|[\w-]+$/.test(k) || !v || typeof v !== 'object' || (modo === 'juntar' && ajustes[k])) continue;
    const o = {}; if (Number.isInteger(v.valor) || v.valor === null) o.valor = v.valor; if (Number.isSafeInteger(v.valorPagoParcial) && v.valorPagoParcial >= 0) o.valorPagoParcial = v.valorPagoParcial; if (typeof v.pago === 'boolean') o.pago = v.pago; if (typeof v.recebido === 'boolean') o.recebido = v.recebido; if (v.oculto === true) o.oculto = true;
    ajustes[k] = o; await banco.setAjuste(k, o);
  }
  toast(`Restaurado: ${nl.length} lançamento(s), ${nc.length} conta(s), ${nr.length} renda(s)`); renderTudo(); renderAjustes();
});
$('#btnApagarTudo').addEventListener('click', async () => {
  const ok = await confirmar(`Apagar tudo deste aparelho (${lista.length} lançamentos, ${contas.length} contas, ${rendas.length} rendas)? Isso não tem volta. Faça um backup antes se quiser guardar.`, [{ texto: 'Cancelar', valor: false }, { texto: 'Apagar tudo', valor: true, classe: 'perigo' }]);
  if (!ok) return;
  for (const s of ['lancamentos', 'contas', 'rendas', 'ajustes']) await banco.limparStore(s);
  lista = []; contas = []; rendas = []; ajustes = {};
  toast('Tudo apagado'); renderTudo();
});

// ---------- geral ----------
function renderTudo() {
  renderOrcamento(); renderChips();
  if ($('#tela-gastos').classList.contains('ativa')) renderGastos();
  $('#dlContas').innerHTML = [...new Set([...contas.filter(c => c.tipo === 'cartao').map(c => c.nome), ...lista.map(l => l.conta).filter(Boolean)])].map(c => `<option value="${esc(c)}">`).join('');
  $('#dlPessoas').innerHTML = [...new Set(lista.map(l => l.pessoa).filter(Boolean))].map(c => `<option value="${esc(c)}">`).join('');
}

async function iniciar() {
  cfg.meuNome = await banco.cfg('meuNome', '');
  [lista, contas, rendas, ajustes] = await Promise.all([banco.todos(), banco.lista('contas'), banco.lista('rendas'), banco.ajustesTodos()]);
  renderTudo();
  if (lista.length || contas.length) pedirPersistencia();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    // quando sair uma versão nova, recarrega uma vez pra já abrir atualizado
    const tinha = !!navigator.serviceWorker.controller; let recarregou = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (tinha && !recarregou) { recarregou = true; location.reload(); } });
    navigator.serviceWorker.register('sw.js').then(r => r.update && r.update()).catch(() => {});
  }
  window.__app = { pronto: true };
}
iniciar();
