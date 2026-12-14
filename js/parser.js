// Extrai campos de um comprovante a partir do texto lido (OCR).
// Regra principal: se um campo não está claro, ele fica vazio e marcado como "conferir".
// Nada aqui faz chamadas de rede.

export const CATEGORIAS = [
  'Alimentação', 'Mercado', 'Transporte', 'Contas', 'Moradia', 'Saúde',
  'Compras', 'Lazer', 'Assinaturas', 'Educação', 'Salário', 'Recebimentos', 'Outros'
];

const MESES = ['janeiro','fevereiro','marco','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];
const MESES_ABREV = ['jan','fev','mar','abr','mai','jun','jul','ago','set','out','nov','dez'];

export function norm(s) {
  return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

// ---------- dinheiro em centavos ----------
// "1.234,56" -> 123456 ; "45,00" -> 4500 ; "45" -> 4500
export function parseValorBR(txt) {
  if (txt == null) return null;
  let s = String(txt).trim().replace(/\s/g, '').replace(/^R\$?/i, '');
  if (!/^\d{1,3}(\.\d{3})*(,\d{1,2})?$|^\d+(,\d{1,2})?$/.test(s)) return null;
  const [int, dec = ''] = s.replace(/\./g, '').split(',');
  return parseInt(int, 10) * 100 + parseInt((dec + '00').slice(0, 2), 10);
}

export function fmtBRL(centavos) {
  const neg = centavos < 0; let c = Math.abs(Math.round(centavos));
  const int = Math.floor(c / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return (neg ? '-' : '') + 'R$ ' + int + ',' + String(c % 100).padStart(2, '0');
}

export function centavosParaCampo(c) {
  if (c == null) return '';
  return Math.floor(c / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ',' + String(c % 100).padStart(2, '0');
}

// Corrige trocas comuns do OCR só dentro de trechos que parecem dinheiro
function limparNumeroOCR(s) {
  return s.replace(/[Oo]/g, '0').replace(/[lI|]/g, '1').replace(/S(?=\d)/g, '5');
}

const RE_VALOR = /(?:R\s?\$|RS|R5)\s*([0-9OolI.,\s]{1,16}[,.][0-9Oo]{2})(?![0-9])/g;

function valoresNaLinha(linha) {
  const out = []; let m; RE_VALOR.lastIndex = 0;
  while ((m = RE_VALOR.exec(linha))) {
    let raw = limparNumeroOCR(m[1]).replace(/\s/g, '');
    // "50.00" escrito com ponto decimal
    if (/^\d+\.\d{2}$/.test(raw)) raw = raw.replace('.', ',');
    const v = parseValorBR(raw);
    if (v != null && v > 0) out.push(v);
  }
  return out;
}

function extrairValor(linhas) {
  const rotulo = /\b(valor|total|quantia|montante)\b/;
  const ignorar = /\b(tarifa|taxa|saldo|limite|desconto|juros|multa|cashback)\b/;
  const candidatos = [];
  linhas.forEach((l, i) => {
    const n = norm(l);
    let vs = valoresNaLinha(l);
    // rótulo numa linha, valor na seguinte
    if (!vs.length && rotulo.test(n) && linhas[i + 1]) {
      vs = valoresNaLinha(linhas[i + 1]);
    }
    vs.forEach(v => candidatos.push({ v, rot: rotulo.test(n) && !ignorar.test(n), ign: ignorar.test(n) }));
  });
  const validos = candidatos.filter(c => !c.ign);
  if (!validos.length) return { valor: null, conferir: true };
  const rot = validos.filter(c => c.rot);
  if (rot.length) {
    const unicos = [...new Set(rot.map(c => c.v))];
    return { valor: unicos[0], conferir: unicos.length > 1 };
  }
  const unicos = [...new Set(validos.map(c => c.v))];
  return { valor: unicos[0], conferir: unicos.length > 1 };
}

// ---------- datas ----------
function isoData(d, m, a) {
  if (a < 100) a += 2000;
  const dt = new Date(a, m - 1, d);
  if (dt.getFullYear() !== a || dt.getMonth() !== m - 1 || dt.getDate() !== d) return null;
  return `${a}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function datasNaLinha(linha) {
  const out = []; const n = norm(linha);
  let m;
  const r1 = /\b(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})\b/g;
  while ((m = r1.exec(n))) { const d = isoData(+m[1], +m[2], +m[3]); if (d) out.push(d); }
  const r2 = /\b(\d{1,2})\s*(?:de\s+)?(jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)[a-z]*\.?\s*(?:de\s+)?(\d{4})\b/g;
  while ((m = r2.exec(n))) { const d = isoData(+m[1], MESES_ABREV.indexOf(m[2]) + 1, +m[3]); if (d) out.push(d); }
  const r3 = /\b(\d{1,2})[\/\s](jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)[\/\s](\d{4})\b/g;
  while ((m = r3.exec(n))) { const d = isoData(+m[1], MESES_ABREV.indexOf(m[2]) + 1, +m[3]); if (d) out.push(d); }
  return out;
}

function extrairData(linhas) {
  const rot = /\b(data|realizad|efetuad|pago em|recebido em|feito em|transferencia em|quando)\b/;
  let geral = [];
  for (let i = 0; i < linhas.length; i++) {
    const ds = datasNaLinha(linhas[i]);
    if (rot.test(norm(linhas[i]))) {
      const aqui = ds.length ? ds : datasNaLinha(linhas[i + 1] || '');
      if (aqui.length) return { data: aqui[0], conferir: false };
    }
    geral = geral.concat(ds);
  }
  const unicas = [...new Set(geral)];
  if (!unicas.length) return { data: null, conferir: true };
  return { data: unicas[0], conferir: unicas.length > 1 };
}

// ---------- nomes ----------
const ROT_DESTINO = /^(para|destino|destinatario|recebedor|favorecido|quem recebeu|beneficiario|pago a|enviado para|dados do recebedor|dados de quem recebeu)\b/;
const ROT_ORIGEM = /^(de|origem|pagador|quem pagou|remetente|enviado por|dados do pagador|dados de quem pagou|dados de quem enviou)\b/;
const ROT_NOME = /^(nome|razao social)\b/;
const NAO_NOME = /(cpf|cnpj|\*\*\*|instituic|banco|agencia|conta|chave|tipo|id da|autentica|e2e|valor|data|hora|r\$|pix|comprovante|transac|codigo|\d{3}\.\d{3})/;

function limparNome(s) {
  let t = String(s || '').replace(/^[\s:\-–|]+/, '').replace(/[|_]+/g, ' ').replace(/\s+/g, ' ').trim();
  t = t.replace(/^(nome|razao social)\s*:?\s*/i, '');
  if (t.length < 2 || /\d{4,}/.test(t) || NAO_NOME.test(norm(t))) return '';
  if (!/[a-zA-ZÀ-ú]{2,}/.test(t)) return '';
  return t;
}

function nomeApos(linhas, i, rotulo) {
  const n = norm(linhas[i]);
  const resto = linhas[i].slice(linhas[i].length - (n.replace(rotulo, '').length)).trim();
  const r = limparNome(resto);
  if (r) return r;
  for (let j = i + 1; j < Math.min(i + 4, linhas.length); j++) {
    const nj = norm(linhas[j]);
    if (ROT_DESTINO.test(nj) || ROT_ORIGEM.test(nj)) break;
    if (ROT_NOME.test(nj)) { const x = limparNome(linhas[j]); if (x) return x; continue; }
    const x = limparNome(linhas[j]);
    if (x) return x;
  }
  return '';
}

function extrairNomes(linhas) {
  let destino = '', origem = '';
  linhas.forEach((l, i) => {
    const n = norm(l);
    if (!destino && ROT_DESTINO.test(n)) destino = nomeApos(linhas, i, ROT_DESTINO);
    else if (!origem && ROT_ORIGEM.test(n)) origem = nomeApos(linhas, i, ROT_ORIGEM);
  });
  return { destino, origem };
}

function extrairIdTransacao(texto) {
  const m = texto.replace(/\s/g, '').match(/E\d{8}[A-Za-z0-9]{20,30}/);
  return m ? m[0].toUpperCase() : '';
}

// ---------- tipo ----------
export function mesmoNome(a, b) {
  const x = norm(a).split(' ').filter(p => p.length > 2);
  const y = norm(b).split(' ').filter(p => p.length > 2);
  if (!x.length || !y.length) return false;
  const comuns = x.filter(p => y.includes(p));
  return comuns.length >= Math.min(2, x.length, y.length) && norm(a)[0] === norm(b)[0];
}

function extrairTipo(texto, nomes, meuNome) {
  const t = norm(texto);
  // mesma pessoa dos dois lados = transferência entre suas contas
  if (nomes.origem && nomes.destino && mesmoNome(nomes.origem, nomes.destino)) return { tipo: 'transferencia', conferir: false };
  if (meuNome) {
    const deMim = nomes.origem && mesmoNome(nomes.origem, meuNome);
    const paraMim = nomes.destino && mesmoNome(nomes.destino, meuNome);
    if (deMim && paraMim) return { tipo: 'transferencia', conferir: false };
    if (paraMim && !deMim) return { tipo: 'entrada', conferir: !nomes.origem };
    if (deMim && !paraMim) return { tipo: 'saida', conferir: false };
  }
  if (/entre (suas|minhas) contas|transferencia entre contas|mesma titularidade/.test(t)) return { tipo: 'transferencia', conferir: false };
  if (/(pix|transferencia|dinheiro|pagamento) recebid|voce recebeu|recebeu um pix|credito recebido/.test(t)) return { tipo: 'entrada', conferir: false };
  if (/(pix|transferencia) (enviad|realizad|efetuad)|voce (pagou|enviou|transferiu)|pagamento (realizad|efetuad)|comprovante de pagamento|pagamento de boleto|compra aprovada/.test(t)) return { tipo: 'saida', conferir: false };
  return { tipo: '', conferir: true };
}

// ---------- categoria ----------
const REGRAS_CAT = [
  ['Alimentação', /ifood|rappi|restaurante|lanchonete|padaria|pizzaria|pizza|burger|lanche|bar e |bar do|cafe|cafeteria|acai|sorvete|mcdonald|bk |subway|churrasc|esfiha|sushi|pastel/],
  ['Mercado', /mercado(?! ?(livre|pago))|supermercad|atacad|assai|carrefour|hortifruti|acougue|sacolao|feira|pao de acucar|extra /],
  ['Transporte', /uber|99 ?(app|pop|tecnologia)|\b99\b|posto|combustiv|gasolina|shell|ipiranga|petrobras|estacionamento|metro|onibus|bilhete unico|sptrans|pedagio|sem parar|veloe|cabify|indrive/],
  ['Contas', /enel|light|cemig|copel|celesc|coelba|sabesp|sanepar|copasa|cedae|agua|energia|luz|gas natural|comgas|vivo|claro|tim |oi |internet|telefone|boleto|fatura|iptu|ipva|darf|condominio/],
  ['Moradia', /aluguel|imobiliaria|quinto andar|quintoandar/],
  ['Saúde', /farmacia|drogaria|droga raia|drogasil|pague menos|hospital|clinica|laboratorio|dentista|medic|plano de saude|unimed/],
  ['Assinaturas', /netflix|spotify|disney|prime video|amazon prime|hbo|max |youtube premium|deezer|game ?pass|xbox|playstation|psn|crunchyroll|icloud|google one|chatgpt|claude/],
  ['Lazer', /cinema|ingresso|show|teatro|steam|nuuvem|jogo|games|parque|viagem|hotel|airbnb|sympla|eventim/],
  ['Educação', /escola|faculdade|curso|udemy|alura|livraria|mensalidade/],
  ['Compras', /mercado ?livre|mercadopago|shopee|amazon|magalu|magazine|americanas|casas bahia|aliexpress|shein|renner|riachuelo|c&a|loja|store/],
  ['Salário', /salario|folha de pagamento|pagamento de salario|proventos/]
];

export function sugerirCategoria(texto, tipo, historico = []) {
  if (tipo === 'transferencia') return { categoria: 'Transferência', fonte: 'regra' };
  return sugerirCategoriaPorTexto(texto, tipo, historico);
}

function sugerirCategoriaPorTexto(texto, tipo, historico) {
  // 1) aprende com o que você já categorizou para a mesma pessoa/loja
  if (texto.pessoa) {
    const ant = historico.filter(l => l.pessoa && mesmoNomeOuIgual(l.pessoa, texto.pessoa) && l.categoria && l.tipo === tipo);
    if (ant.length) return { categoria: ant[ant.length - 1].categoria, fonte: 'historico' };
  }
  // 2) palavras-chave só no nome de quem recebeu/pagou (o resto do print cita bancos e confunde)
  const alvo = norm(texto.pessoa || '');
  if (!alvo) return { categoria: '', fonte: '' };
  if (tipo === 'entrada') {
    if (REGRAS_CAT.find(r => r[0] === 'Salário')[1].test(alvo)) return { categoria: 'Salário', fonte: 'regra' };
    return { categoria: 'Recebimentos', fonte: 'padrao' };
  }
  for (const [cat, re] of REGRAS_CAT) if (re.test(' ' + alvo + ' ')) return { categoria: cat, fonte: 'regra' };
  return { categoria: '', fonte: '' };
}

function mesmoNomeOuIgual(a, b) { return norm(a) === norm(b) || mesmoNome(a, b); }

// ---------- principal ----------
// Retorna { campos, conferir: Set de campos, legivel }
export function extrairComprovante(textoOCR, opts = {}) {
  const meuNome = (opts.meuNome || '').trim();
  const historico = opts.historico || [];
  const texto = String(textoOCR || '');
  const linhas = texto.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const conferir = new Set();
  const letras = (texto.match(/[A-Za-zÀ-ú]/g) || []).length;
  const legivel = letras >= 15 && (opts.confianca == null || opts.confianca >= 35);

  const v = extrairValor(linhas);
  const d = extrairData(linhas);
  const nomes = extrairNomes(linhas);
  const tp = extrairTipo(texto, nomes, meuNome);

  let pessoa = '';
  if (tp.tipo === 'entrada') pessoa = nomes.origem;
  else if (tp.tipo === 'saida') pessoa = nomes.destino;
  else if (tp.tipo === 'transferencia') pessoa = nomes.destino || nomes.origem;
  else pessoa = '';

  if (v.valor == null || v.conferir) conferir.add('valor');
  if (!d.data || d.conferir) conferir.add('data');
  if (tp.conferir || !tp.tipo) conferir.add('tipo');
  if (!pessoa) conferir.add('pessoa');

  const cat = tp.tipo
    ? sugerirCategoria({ pessoa, textoTodo: texto }, tp.tipo, historico)
    : { categoria: '', fonte: '' };
  if (!cat.categoria) conferir.add('categoria');

  if (!legivel) ['valor', 'data', 'tipo', 'pessoa', 'categoria'].forEach(c => conferir.add(c));

  return {
    legivel,
    conferir,
    campos: {
      valor: legivel ? v.valor : null,
      data: legivel ? d.data : null,
      tipo: legivel ? tp.tipo : '',
      pessoa: legivel ? pessoa : '',
      categoria: legivel ? cat.categoria : '',
      categoriaFonte: legivel ? cat.fonte : '',
      idTransacao: legivel ? extrairIdTransacao(texto) : '',
      origemNome: nomes.origem || '',
      destinoNome: nomes.destino || ''
    }
  };
}

// ---------- duplicados ----------
export function acharDuplicados(novo, lista, ignorarId) {
  return lista.filter(l => {
    if (l.id === ignorarId) return false;
    if (novo.hashImagem && l.hashImagem && novo.hashImagem === l.hashImagem) return true;
    if (novo.idTransacao && l.idTransacao && novo.idTransacao === l.idTransacao) return true;
    return novo.valor != null && l.valor === novo.valor && l.data === novo.data &&
      l.tipo === novo.tipo && !!novo.pessoa && norm(l.pessoa) === norm(novo.pessoa);
  });
}

// ---------- totais ----------
export function totaisDoMes(lista, mes) {
  const doMes = lista.filter(l => (l.data || '').slice(0, 7) === mes);
  let entradas = 0, saidas = 0; const porCat = {};
  for (const l of doMes) {
    if (l.tipo === 'entrada') entradas += l.valor;
    else if (l.tipo === 'saida') { saidas += l.valor; const c = l.categoria || 'Sem categoria'; porCat[c] = (porCat[c] || 0) + l.valor; }
  }
  const cats = Object.entries(porCat).sort((a, b) => b[1] - a[1]);
  return { entradas, saidas, saldo: entradas - saidas, cats, qtd: doMes.length };
}

export { MESES, MESES_ABREV };
