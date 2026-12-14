import { banco, pedirPersistencia } from './db.js';
import { lerComprovante, hashArquivo } from './ocr.js';
import { extrairComprovante, acharDuplicados, totaisDoMes, fmtBRL, parseValorBR, centavosParaCampo, CATEGORIAS, norm } from './parser.js';
import { responder, textoResposta, rotuloMes } from './perguntas.js';

const VERSAO = '1.0.0';
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const TIPOS = { saida: 'Saída', entrada: 'Entrada', transferencia: 'Entre minhas contas' };
const CATS_FICHA = [...CATEGORIAS, 'Transferência'];

let lista = [];
let cfg = { meuNome: '', contas: [] };
let mesAtual = mesDe(new Date());

function mesDe(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); }
function hojeISO() { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
function dataBR(iso) { if (!iso) return 'sem data'; const [a, m, d] = iso.split('-'); return `${d}/${m}/${a}`; }
function dataLonga(iso) { if (!iso) return 'Sem data'; const [a, m, d] = iso.split('-').map(Number); return new Date(a, m - 1, d).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }); }
function maiuscula(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
function novoId() { return (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2)); }
function ordenar(ls) { return [...ls].sort((a, b) => (b.data || '').localeCompare(a.data || '') || (b.criadoEm || 0) - (a.criadoEm || 0)); }

function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), 2600); }

function confirmar(texto, botoes) {
  return new Promise(ok => {
    const d = $('#dlgConfirma');
    $('#confTexto').textContent = texto;
    const box = $('#confBotoes'); box.innerHTML = '';
    botoes.forEach(b => {
      const el = document.createElement('button'); el.type = 'button'; el.className = 'btn ' + (b.classe || ''); el.textContent = b.texto;
      el.onclick = () => { d.close(); ok(b.valor); };
      box.appendChild(el);
    });
    d.onclose = () => ok(null);
    d.showModal();
  });
}

// ---------- navegação ----------
const TITULOS = { inicio: 'Início', historico: 'Histórico', perguntar: 'Perguntar', ajustes: 'Ajustes' };
function irPara(tela) {
  document.querySelectorAll('.tela').forEach(s => s.classList.toggle('ativa', s.id === 'tela-' + tela));
  document.querySelectorAll('.abas button').forEach(b => b.classList.toggle('ativa', b.dataset.tela === tela));
  $('#tituloTela').textContent = TITULOS[tela];
  $('#fab').hidden = tela === 'ajustes';
  if (tela === 'historico') renderHistorico();
  if (tela === 'ajustes') renderAjustes();
  window.scrollTo(0, 0);
}
document.querySelectorAll('.abas button').forEach(b => b.addEventListener('click', () => irPara(b.dataset.tela)));
$('#btnAjustes').addEventListener('click', () => irPara('ajustes'));
document.querySelectorAll('[data-fechar]').forEach(b => b.addEventListener('click', () => b.closest('dialog').close()));

// ---------- item de lista ----------
function itemHTML(l) {
  const sinal = l.tipo === 'saida' ? '-' : l.tipo === 'entrada' ? '+' : '⇄';
  const letra = l.tipo === 'transferencia' ? '⇄' : (l.pessoa || l.categoria || '?').trim().charAt(0).toUpperCase();
  const sub = [dataBR(l.data), l.categoria, l.conta].filter(Boolean).join(' · ');
  return `<li><button class="item ${esc(l.tipo)}" type="button" data-id="${esc(l.id)}">
    <span class="bolinha" aria-hidden="true">${esc(letra)}</span>
    <span class="meio"><b>${esc(l.pessoa || TIPOS[l.tipo] || 'Lançamento')}</b><small>${esc(sub)}</small></span>
    <span class="v">${sinal === '⇄' ? '' : sinal}${esc(fmtBRL(l.valor))}</span></button></li>`;
}
function ligarItens(raiz) { raiz.querySelectorAll('.item[data-id]').forEach(b => b.addEventListener('click', () => abrirFicha({ id: b.dataset.id }))); }

// ---------- início ----------
function renderInicio() {
  $('#mesRotulo').textContent = maiuscula(rotuloMes(mesAtual));
  const t = totaisDoMes(lista, mesAtual);
  $('#totEnt').textContent = fmtBRL(t.entradas);
  $('#totSai').textContent = fmtBRL(t.saidas);
  $('#totSal').textContent = fmtBRL(t.saldo);
  const trf = lista.filter(l => l.tipo === 'transferencia' && (l.data || '').startsWith(mesAtual));
  $('#notaTransf').textContent = trf.length ? `${trf.length} transferência(s) entre suas contas neste mês (${fmtBRL(trf.reduce((s, l) => s + l.valor, 0))}) não entram como entrada nem saída.` : '';
  const max = t.cats.length ? t.cats[0][1] : 0;
  $('#catBarras').innerHTML = t.cats.length
    ? t.cats.map(([c, v]) => `<button class="barra" type="button" data-cat="${esc(c)}"><span class="l"><span>${esc(c)}</span><span>${esc(fmtBRL(v))}</span></span><span class="t"><i style="width:${Math.max(3, v / max * 100).toFixed(1)}%"></i></span></button>`).join('')
    : '<div class="vazio">Nenhuma saída neste mês ainda. Toque em <b>+ Adicionar print</b> pra começar.</div>';
  $('#catBarras').querySelectorAll('.barra').forEach(b => b.addEventListener('click', () => {
    filtros = { mes: mesAtual, tipo: 'saida', cat: b.dataset.cat, conta: '' };
    irPara('historico');
  }));
  const ult = ordenar(lista.filter(l => (l.data || '').startsWith(mesAtual))).slice(0, 5);
  $('#ultimos').innerHTML = ult.length ? ult.map(itemHTML).join('') : '<li class="vazio">Sem lançamentos neste mês.</li>';
  ligarItens($('#ultimos'));
  renderAvisos();
}
$('#mesAnt').addEventListener('click', () => { const [a, m] = mesAtual.split('-').map(Number); mesAtual = mesDe(new Date(a, m - 2, 1)); renderInicio(); });
$('#mesProx').addEventListener('click', () => { const [a, m] = mesAtual.split('-').map(Number); mesAtual = mesDe(new Date(a, m, 1)); renderInicio(); });

async function renderAvisos() {
  const box = $('#avisos'); const partes = [];
  if (!cfg.meuNome) partes.push(`<div class="aviso">Diga em <b>Ajustes</b> seu nome como aparece no Pix. Assim o app separa o que entrou, o que saiu e o que só mudou de conta.<br><button class="btn" type="button" id="avNome">Abrir ajustes</button></div>`);
  if (!(await banco.cfg('avisoDadosVisto', false))) partes.push(`<div class="aviso">Seus lançamentos ficam só neste aparelho. <b>Limpar os dados do app ou do navegador pode apagar o histórico.</b> Use o backup em Ajustes.<br><button class="btn" type="button" id="avOk">Entendi</button></div>`);
  box.innerHTML = partes.join('');
  const n = $('#avNome'); if (n) n.onclick = () => irPara('ajustes');
  const o = $('#avOk'); if (o) o.onclick = async () => { await banco.setCfg('avisoDadosVisto', true); renderAvisos(); };
}

// ---------- histórico ----------
let filtros = { mes: '', tipo: '', cat: '', conta: '' };
function opcoes(sel, valores, rotTodos, atual) {
  sel.innerHTML = `<option value="">${rotTodos}</option>` + valores.map(v => `<option value="${esc(v.v ?? v)}">${esc(v.r ?? v)}</option>`).join('');
  sel.value = atual || '';
  if (sel.value !== (atual || '')) { const o = document.createElement('option'); o.value = atual; o.textContent = atual; sel.appendChild(o); sel.value = atual; }
}
function renderHistorico() {
  const meses = [...new Set(lista.map(l => (l.data || '').slice(0, 7)).filter(Boolean))].sort().reverse();
  opcoes($('#fMes'), meses.map(m => ({ v: m, r: rotuloMes(m) })), 'Todos os meses', filtros.mes);
  $('#fTipo').value = filtros.tipo;
  const cats = [...new Set([...CATS_FICHA, ...lista.map(l => l.categoria).filter(Boolean)])];
  opcoes($('#fCat'), cats, 'Todas', filtros.cat);
  const contas = [...new Set([...cfg.contas, ...lista.map(l => l.conta).filter(Boolean)])];
  opcoes($('#fConta'), contas, 'Todas', filtros.conta);
  const ls = ordenar(lista.filter(l =>
    (!filtros.mes || (l.data || '').startsWith(filtros.mes)) &&
    (!filtros.tipo || l.tipo === filtros.tipo) &&
    (!filtros.cat || (l.categoria || '') === filtros.cat) &&
    (!filtros.conta || (l.conta || '') === filtros.conta)));
  const soma = t => ls.filter(l => l.tipo === t).reduce((s, l) => s + l.valor, 0);
  $('#histResumo').textContent = `${ls.length} lançamento(s) · entradas ${fmtBRL(soma('entrada'))} · saídas ${fmtBRL(soma('saida'))}`;
  let html = '', dia = null;
  for (const l of ls) {
    if (l.data !== dia) { if (dia !== null) html += '</ul>'; dia = l.data; html += `<p class="diaRot">${esc(maiuscula(dataLonga(l.data)))}</p><ul class="lista">`; }
    html += itemHTML(l);
  }
  if (ls.length) html += '</ul>';
  $('#histLista').outerHTML = `<div id="histLista">${html || '<div class="vazio">Nada encontrado com esses filtros.</div>'}</div>`;
  ligarItens($('#histLista'));
}
[['#fMes', 'mes'], ['#fTipo', 'tipo'], ['#fCat', 'cat'], ['#fConta', 'conta']].forEach(([s, k]) => $(s).addEventListener('change', e => { filtros[k] = e.target.value; renderHistorico(); }));

// ---------- adicionar ----------
$('#fab').addEventListener('click', () => $('#dlgAdd').showModal());
$('#btnManual').addEventListener('click', () => { $('#dlgAdd').close(); abrirFicha({ novo: true, campos: { data: hojeISO() }, conferir: new Set(), manual: true }); });
['#inGaleria', '#inCamera'].forEach(s => $(s).addEventListener('change', async e => {
  const f = e.target.files && e.target.files[0]; e.target.value = '';
  $('#dlgAdd').close();
  if (f) processarPrint(f);
}));

async function processarPrint(arquivo) {
  const dl = $('#dlgLendo'); $('#ocrBarra').style.width = '5%'; $('#ocrStatus').textContent = 'Preparando a leitura no aparelho';
  dl.showModal();
  const urlImg = URL.createObjectURL(arquivo);
  try {
    const [hash, r] = await Promise.all([hashArquivo(arquivo), lerComprovante(arquivo, m => {
      const st = { 'loading tesseract core': 'Carregando leitor', 'initializing tesseract': 'Iniciando leitor', 'loading language traineddata': 'Carregando português', 'initializing api': 'Quase lá', 'recognizing text': 'Lendo o texto', 'preparando imagem': 'Preparando imagem' }[m.status] || 'Lendo';
      $('#ocrStatus').textContent = st;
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

// ---------- ficha ----------
let fichaAtual = null;
const form = $('#formFicha');

function marcar(campo, on) { const el = form.querySelector(`.campo[data-c="${campo}"]`); if (el) el.classList.toggle('conferir', !!on); }

function abrirFicha(op) {
  let campos, conferir, editando = null;
  if (op.id) {
    editando = lista.find(l => l.id === op.id); if (!editando) return;
    campos = { ...editando }; conferir = new Set();
  } else { campos = op.campos || {}; conferir = op.conferir || new Set(); }
  fichaAtual = { editando, campos, img: op.img, dupDecidido: false };

  $('#fichaTitulo').textContent = editando ? 'Editar lançamento' : op.manual ? 'Novo lançamento' : 'Conferir lançamento';
  $('#btnExcluir').hidden = !editando;
  const aviso = $('#fichaAviso');
  if (op.erroLeitura) aviso.innerHTML = '<div class="aviso">Não consegui ler esse print. Preencha os campos abaixo.</div>';
  else if (op.legivel === false) aviso.innerHTML = '<div class="aviso">O print está ilegível pra mim. Não chutei nenhum valor: preencha os campos marcados com <b>Conferir</b>.</div>';
  else if (!editando && !op.manual) aviso.innerHTML = conferir.size ? '<div class="aviso">Confira os campos marcados antes de salvar.</div>' : '<p class="mini">Tudo foi lido. Dê uma olhada e salve.</p>';
  else aviso.innerHTML = '';
  const img = $('#fichaImg');
  if (op.img) { img.src = op.img; img.hidden = false; } else { img.removeAttribute('src'); img.hidden = true; }

  form.querySelectorAll('input[name=tipo]').forEach(r => r.checked = r.value === campos.tipo);
  form.valor.value = campos.valor != null ? centavosParaCampo(campos.valor) : '';
  form.data.value = campos.data || '';
  form.pessoa.value = campos.pessoa || '';
  form.categoria.innerHTML = '<option value="">Escolha…</option>' + CATS_FICHA.map(c => `<option>${esc(c)}</option>`).join('');
  if (campos.categoria && !CATS_FICHA.includes(campos.categoria)) form.categoria.insertAdjacentHTML('beforeend', `<option>${esc(campos.categoria)}</option>`);
  form.categoria.value = campos.categoria || '';
  $('#catFonte').textContent = campos.categoriaFonte === 'historico' ? '(como você categorizou antes)' : campos.categoriaFonte === 'regra' || campos.categoriaFonte === 'padrao' ? '(sugestão)' : '';
  form.conta.value = campos.conta || (editando ? '' : (cfg.contas.length === 1 ? cfg.contas[0] : ''));
  form.descricao.value = campos.descricao || '';
  ['tipo', 'valor', 'data', 'pessoa', 'categoria'].forEach(c => marcar(c, conferir.has(c)));
  atualizarRotPessoa();
  $('#fichaErro').textContent = '';
  $('#dlgFicha').showModal();
  form.scrollTop = 0; $('#dlgFicha').scrollTop = 0;
  checarDuplicado();
}

function atualizarRotPessoa() {
  const t = (form.querySelector('input[name=tipo]:checked') || {}).value;
  $('#rotPessoa').firstChild.textContent = t === 'entrada' ? 'Quem pagou ' : t === 'transferencia' ? 'Conta / titular ' : 'Pra quem foi (pessoa ou loja) ';
}

form.addEventListener('input', e => {
  const c = e.target.closest('.campo'); if (c) c.classList.remove('conferir');
  if (e.target.name === 'tipo') {
    atualizarRotPessoa();
    if (e.target.value === 'transferencia') { form.categoria.value = 'Transferência'; marcar('categoria', false); }
    else if (form.categoria.value === 'Transferência') { form.categoria.value = ''; }
  }
  if (e.target.name === 'categoria') $('#catFonte').textContent = '';
  if (['valor', 'data', 'pessoa', 'tipo'].includes(e.target.name)) { fichaAtual.dupDecidido = false; checarDuplicado(); }
});

function lerFicha() {
  const tipo = (form.querySelector('input[name=tipo]:checked') || {}).value || '';
  return {
    tipo, valor: parseValorBR(form.valor.value), data: form.data.value || '',
    pessoa: form.pessoa.value.trim(), categoria: form.categoria.value, conta: form.conta.value.trim(), descricao: form.descricao.value.trim()
  };
}

function checarDuplicado() {
  const box = $('#fichaDup');
  if (!fichaAtual) { box.innerHTML = ''; return []; }
  const f = lerFicha();
  const novo = { ...f, hashImagem: fichaAtual.campos.hashImagem, idTransacao: fichaAtual.campos.idTransacao };
  const dups = acharDuplicados(novo, lista, fichaAtual.editando && fichaAtual.editando.id);
  if (!dups.length || fichaAtual.dupDecidido) { box.innerHTML = ''; return dups; }
  box.innerHTML = `<div class="dup"><b>Parece um comprovante repetido.</b> Já existe:<ul class="lista">${dups.map(itemHTML).join('')}</ul>
    <div class="botoes"><button class="btn" type="button" id="dupDescartar">Descartar este</button><button class="btn" type="button" id="dupManter">É outro, manter</button></div></div>`;
  box.querySelectorAll('.item').forEach(b => b.addEventListener('click', ev => ev.preventDefault()));
  $('#dupDescartar').onclick = () => { $('#dlgFicha').close(); toast('Print descartado. Nada foi salvo.'); };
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
  if (f.tipo === 'transferencia') f.categoria = 'Transferência';
  else if (f.categoria === 'Transferência') f.categoria = '';
  const dups = checarDuplicado();
  if (dups.length && !fichaAtual.dupDecidido) { $('#fichaErro').textContent = 'Decida antes: é repetido ou é outro lançamento?'; $('#fichaDup').scrollIntoView({ block: 'center' }); return; }
  const base = fichaAtual.editando || { id: novoId(), criadoEm: Date.now(), origem: fichaAtual.img ? 'print' : 'manual', hashImagem: fichaAtual.campos.hashImagem || '', idTransacao: fichaAtual.campos.idTransacao || '' };
  const l = { ...base, ...f, atualizadoEm: Date.now() };
  await banco.salvar(l);
  lista = lista.filter(x => x.id !== l.id).concat(l);
  $('#dlgFicha').close();
  if (l.data) mesAtual = l.data.slice(0, 7);
  toast(fichaAtual.editando ? 'Lançamento atualizado' : 'Lançamento salvo');
  renderTudo();
});

$('#btnExcluir').addEventListener('click', async () => {
  const l = fichaAtual.editando; if (!l) return;
  $('#dlgFicha').close();
  const ok = await confirmar(`Excluir ${TIPOS[l.tipo] || 'lançamento'} de ${fmtBRL(l.valor)} (${l.pessoa || 'sem nome'}, ${dataBR(l.data)})?`, [{ texto: 'Cancelar', valor: false }, { texto: 'Excluir', valor: true, classe: 'perigo' }]);
  if (!ok) return;
  await banco.excluir(l.id); lista = lista.filter(x => x.id !== l.id);
  toast('Lançamento excluído'); renderTudo();
});

$('#dlgFicha').addEventListener('close', () => {
  if (fichaAtual && fichaAtual.img) URL.revokeObjectURL(fichaAtual.img);
  $('#fichaImg').removeAttribute('src');
  fichaAtual = null;
});

// ---------- perguntas ----------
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
  if (!r.ok) {
    box.innerHTML = `<div class="resp"><b>Não entendi essa.</b><p class="mini">Tente algo como: “Onde eu mais gastei esse mês?”, “Quanto gastei com transporte em novembro?”, “Quanto paguei pra Maria?”, “Quanto recebi em dezembro?”.</p></div>`;
    return;
  }
  const rank = r.ranking ? `<div class="ranking">${r.ranking.map(x => `<div><span>${esc(x.categoria)}</span><b>${esc(fmtBRL(x.total))}</b></div>`).join('')}</div>` : '';
  box.innerHTML = `<div class="resp" aria-live="polite">
    <div>${esc(r.titulo)}${r.vazio && !r.usados.length ? '' : ':'}</div>
    ${r.vazio && !r.usados.length ? '' : `<div class="grande">${esc(fmtBRL(r.valor))}</div>`}
    <div class="per">Período: ${esc(r.periodo.rotulo)} · ${r.usados.length} lançamento(s) usados no cálculo</div>
    ${rank}
    ${r.usados.length ? `<h2>Lançamentos usados</h2><ul class="lista">${ordenar(r.usados).map(itemHTML).join('')}</ul>` : ''}
  </div>`;
  ligarItens(box);
}
$('#formPergunta').addEventListener('submit', e => { e.preventDefault(); perguntar(); });

// ---------- ajustes, CSV, backup ----------
async function renderAjustes() {
  $('#cfgNome').value = cfg.meuNome;
  $('#cfgContas').value = cfg.contas.join('\n');
  $('#versao').textContent = VERSAO;
  let p = null; try { p = navigator.storage && navigator.storage.persisted ? await navigator.storage.persisted() : null; } catch { }
  $('#statusPersist').textContent = p === true ? 'O navegador marcou estes dados como persistentes (menos chance de serem apagados sozinhos).' : 'O navegador ainda pode apagar estes dados se faltar espaço. Instalar o app na tela inicial ajuda.';
}
$('#btnSalvarCfg').addEventListener('click', async () => {
  cfg.meuNome = $('#cfgNome').value.trim();
  cfg.contas = $('#cfgContas').value.split(/\n|,/).map(s => s.trim()).filter(Boolean);
  await banco.setCfg('meuNome', cfg.meuNome); await banco.setCfg('contas', cfg.contas);
  pedirPersistencia();
  toast('Ajustes salvos'); renderTudo();
});

function baixar(nome, conteudo, tipo) {
  const blob = new Blob([conteudo], { type: tipo });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nome;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
function carimbo() { const d = new Date(); return hojeISO() + '_' + String(d.getHours()).padStart(2, '0') + String(d.getMinutes()).padStart(2, '0'); }

export function gerarCSV(ls) {
  const cel = v => { const s = String(v ?? ''); return /[;"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const linhas = [['Data', 'Tipo', 'Valor', 'Pessoa ou loja', 'Categoria', 'Conta', 'Observação', 'Origem', 'ID da transação'].join(';')];
  for (const l of ordenar(ls).reverse()) linhas.push([dataBR(l.data), TIPOS[l.tipo] || l.tipo, (l.tipo === 'saida' ? '-' : '') + centavosParaCampo(l.valor).replace(/\./g, ''), l.pessoa, l.categoria, l.conta, l.descricao, l.origem, l.idTransacao].map(cel).join(';'));
  return '﻿' + linhas.join('\r\n');
}
$('#btnCsv').addEventListener('click', () => {
  if (!lista.length) return toast('Ainda não há lançamentos');
  baixar(`financas-lancamentos_${carimbo()}.csv`, gerarCSV(lista), 'text/csv;charset=utf-8');
});
$('#btnBackup').addEventListener('click', async () => {
  const dados = { app: 'financas-por-print', versao: 1, exportadoEm: new Date().toISOString(), config: { meuNome: cfg.meuNome, contas: cfg.contas }, lancamentos: lista };
  baixar(`financas-backup_${carimbo()}.json`, JSON.stringify(dados, null, 1), 'application/json');
  await banco.setCfg('ultimoBackup', Date.now());
  toast('Backup gerado');
});

function validarLanc(l) {
  return l && typeof l.id === 'string' && Number.isInteger(l.valor) && l.valor > 0 && ['saida', 'entrada', 'transferencia'].includes(l.tipo) && (!l.data || /^\d{4}-\d{2}-\d{2}$/.test(l.data));
}
$('#inRestaurar').addEventListener('change', async e => {
  const f = e.target.files && e.target.files[0]; e.target.value = ''; if (!f) return;
  let dados;
  try { dados = JSON.parse(await f.text()); } catch { return confirmar('Esse arquivo não é um backup válido.', [{ texto: 'Ok', valor: 1 }]); }
  if (!dados || dados.app !== 'financas-por-print' || !Array.isArray(dados.lancamentos)) return confirmar('Esse arquivo não é um backup deste app.', [{ texto: 'Ok', valor: 1 }]);
  const validos = dados.lancamentos.filter(validarLanc).map(l => ({
    id: l.id, tipo: l.tipo, valor: l.valor, data: l.data || '', pessoa: String(l.pessoa || ''), categoria: String(l.categoria || ''), conta: String(l.conta || ''),
    descricao: String(l.descricao || ''), origem: String(l.origem || ''), idTransacao: String(l.idTransacao || ''), hashImagem: String(l.hashImagem || ''), criadoEm: +l.criadoEm || Date.now(), atualizadoEm: +l.atualizadoEm || Date.now()
  }));
  const modo = await confirmar(`Backup com ${validos.length} lançamento(s)${validos.length < dados.lancamentos.length ? ` (${dados.lancamentos.length - validos.length} inválidos serão ignorados)` : ''}. Como restaurar?`,
    [{ texto: 'Cancelar', valor: null }, { texto: 'Juntar com os atuais', valor: 'juntar' }, { texto: 'Substituir tudo', valor: 'substituir', classe: 'perigo' }]);
  if (!modo) return;
  if (modo === 'substituir') { await banco.limpar(); lista = []; }
  const ids = new Set(lista.map(l => l.id));
  const novos = validos.filter(l => !ids.has(l.id));
  await banco.salvarVarios(novos); lista = lista.concat(novos);
  if (dados.config && modo === 'substituir') {
    cfg.meuNome = String(dados.config.meuNome || ''); cfg.contas = Array.isArray(dados.config.contas) ? dados.config.contas.map(String) : [];
    await banco.setCfg('meuNome', cfg.meuNome); await banco.setCfg('contas', cfg.contas);
  }
  toast(`${novos.length} lançamento(s) restaurado(s)`); renderTudo(); renderAjustes();
});
$('#btnApagarTudo').addEventListener('click', async () => {
  const ok = await confirmar(`Apagar os ${lista.length} lançamentos deste aparelho? Isso não tem volta. Faça um backup antes se quiser guardar.`, [{ texto: 'Cancelar', valor: false }, { texto: 'Apagar tudo', valor: true, classe: 'perigo' }]);
  if (!ok) return;
  await banco.limpar(); lista = []; toast('Lançamentos apagados'); renderTudo();
});

// ---------- geral ----------
function renderTudo() {
  renderInicio(); renderChips();
  if ($('#tela-historico').classList.contains('ativa')) renderHistorico();
  $('#dlContas').innerHTML = [...new Set([...cfg.contas, ...lista.map(l => l.conta).filter(Boolean)])].map(c => `<option value="${esc(c)}">`).join('');
  $('#dlPessoas').innerHTML = [...new Set(lista.map(l => l.pessoa).filter(Boolean))].map(c => `<option value="${esc(c)}">`).join('');
}

async function iniciar() {
  cfg.meuNome = await banco.cfg('meuNome', '');
  cfg.contas = await banco.cfg('contas', []);
  lista = await banco.todos();
  renderTudo();
  if (lista.length) pedirPersistencia();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
  window.__app = { pronto: true };
}
iniciar();
