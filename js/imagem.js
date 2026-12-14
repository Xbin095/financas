// Gera uma imagem (PNG) do orçamento do mês, no estilo escuro com neon roxo.
// Tudo é desenhado no próprio aparelho; nada é enviado.
import { fmtBRL } from './parser.js';
import { consolidarCartoes } from './fechamento.js';
import { acharSelo, iconePorNome, svgIcone } from './marcas.js';

const MESES = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
const COR = { bg: '#0c0711', painel: '#120a19', neon: '#b04cff', neon2: '#d58cff', ink: '#f3ecfa', mute: '#a99bb8', linha: '#2d1f3b', ent: '#2ef0c8', fal: '#ff4d6a', verde: '#22d65e', amar: '#ffd34d', acento: '#ff3b5c' };
const F = (peso, tam, italico) => `${italico ? 'italic ' : ''}${peso} ${tam}px BSC, "Barlow Semi Condensed", system-ui, sans-serif`;
const curto = c => (c % 100 === 0 ? fmtBRL(c).replace(/,00$/, '') : fmtBRL(c));

function carregarSvg(nome, cor, tam) {
  return new Promise(ok => {
    const img = new Image();
    img.onload = () => ok(img); img.onerror = () => ok(null);
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgIcone(nome, cor, tam).replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" '));
  });
}

function rr(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, w, h, r) : ctx.rect(x, y, w, h); }

function caber(ctx, texto, larg, peso, tam, min = 18) {
  let t = tam; ctx.font = F(peso, t);
  while (ctx.measureText(texto).width > larg && t > min) { t -= 1; ctx.font = F(peso, t); }
  return t;
}
function cortar(ctx, texto, larg) {
  if (ctx.measureText(texto).width <= larg) return texto;
  let t = texto; while (t.length > 1 && ctx.measureText(t + '…').width > larg) t = t.slice(0, -1);
  return t + '…';
}

function painel(ctx, x, y, w, h, titulo, iconeTitulo) {
  ctx.save();
  ctx.shadowColor = 'rgba(176,76,255,.55)'; ctx.shadowBlur = 22;
  rr(ctx, x, y, w, h, 26); ctx.fillStyle = COR.painel; ctx.fill();
  ctx.restore();
  rr(ctx, x, y, w, h, 26); ctx.lineWidth = 3; ctx.strokeStyle = COR.neon; ctx.stroke();
  if (titulo) {
    const g = ctx.createLinearGradient(0, y, 0, y + 82); g.addColorStop(0, 'rgba(176,76,255,.30)'); g.addColorStop(1, 'rgba(176,76,255,.06)');
    ctx.save(); rr(ctx, x, y, w, 82, [26, 26, 0, 0]); ctx.clip(); ctx.fillStyle = g; ctx.fillRect(x, y, w, 82); ctx.restore();
    ctx.strokeStyle = 'rgba(176,76,255,.45)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x + 2, y + 82); ctx.lineTo(x + w - 2, y + 82); ctx.stroke();
    ctx.fillStyle = COR.ink; ctx.font = F(800, 42); ctx.textBaseline = 'middle';
    let tx = x + 30;
    if (iconeTitulo) { ctx.fillStyle = COR.amar; ctx.fillText(iconeTitulo, tx, y + 43); tx += ctx.measureText(iconeTitulo).width + 14; ctx.fillStyle = COR.ink; }
    ctx.fillText(titulo, tx, y + 43);
  }
}

function pilula(ctx, x, y, w, h, texto, tipo) {
  const c = tipo === 'ok' ? COR.verde : tipo === 'amar' ? COR.amar : COR.fal;
  ctx.save(); ctx.shadowColor = c; ctx.shadowBlur = 12;
  rr(ctx, x, y, w, h, h / 2); ctx.fillStyle = tipo === 'ok' ? 'rgba(34,214,94,.16)' : tipo === 'amar' ? 'rgba(255,211,77,.14)' : 'rgba(255,77,106,.16)'; ctx.fill(); ctx.restore();
  rr(ctx, x, y, w, h, h / 2); ctx.lineWidth = 3; ctx.strokeStyle = c; ctx.stroke();
  ctx.fillStyle = tipo === 'ok' ? '#7dffb0' : tipo === 'amar' ? COR.amar : '#ff8a9c';
  ctx.font = F(800, 28); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(texto, x + w / 2, y + h / 2 + 1); ctx.textAlign = 'left';
}

function check(ctx, x, y, ok) {
  ctx.beginPath(); ctx.arc(x, y, 17, 0, Math.PI * 2);
  if (ok) { ctx.save(); ctx.shadowColor = COR.verde; ctx.shadowBlur = 10; ctx.fillStyle = COR.verde; ctx.fill(); ctx.restore();
    ctx.strokeStyle = '#062a12'; ctx.lineWidth = 4.5; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(x - 8, y); ctx.lineTo(x - 2, y + 7); ctx.lineTo(x + 9, y - 7); ctx.stroke(); }
  else { ctx.lineWidth = 3; ctx.strokeStyle = '#7a6a8e'; ctx.stroke(); }
}

async function marca(ctx, def, x, y, tam, corIcone) {
  const forcar = def.icone && def.icone !== 'auto';
  const selo = !forcar ? acharSelo(def.marca || def.nome) : null;
  if (selo) {
    if (selo.logo) {
      const img = await new Promise(ok=>{const im=new Image(); im.onload=()=>ok(im); im.onerror=()=>ok(null); im.src=selo.logo;});
      if (img) {
        ctx.save(); rr(ctx,x,y,tam,tam,tam*.24); ctx.clip(); ctx.fillStyle=selo.logoBg; ctx.fillRect(x,y,tam,tam);
        const pad = selo.logo.endsWith('.svg') ? tam*.14 : 0;
        ctx.drawImage(img,x+pad,y+pad,tam-2*pad,tam-2*pad); ctx.restore(); return;
      }
    }
    rr(ctx, x, y, tam, tam, tam * 0.24); ctx.fillStyle = selo.bg; ctx.fill();
    ctx.fillStyle = selo.fg; ctx.font = F(800, selo.txt.length > 2 ? tam * 0.34 : tam * 0.44); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(selo.txt, x + tam / 2, y + tam / 2 + 1); ctx.textAlign = 'left'; return;
  }
  const ic = forcar ? def.icone : (iconePorNome(def.nome) || def.iconePadrao || 'recibo');
  const img = await carregarSvg(ic, corIcone, 64);
  if (img) ctx.drawImage(img, x + tam * 0.1, y + tam * 0.1, tam * 0.8, tam * 0.8);
}

// r = resumoMes(...). real = true para mostrar Recebido/Pago/Saldo atual.
export async function gerarImagemMes(r, mes, real, fechado = false) {
  try { await Promise.all([document.fonts.load(F(800, 40)), document.fonts.load(F(600, 30)), document.fonts.load(F(500, 26))]); } catch { }
  const W = 1080, M = 40;
  const contas = r.contas, rendas = r.rendas;
  const linhaH = 76;
  const temSaldo = r.saldoInicial !== 0 || r.saldoManual;
  const hContas = 82 + Math.max(1, contas.length) * linhaH + 20;
  const hRendas = 82 + (Math.max(1, rendas.length) + (temSaldo ? 1 : 0)) * linhaH + 20;
  const aposLinhas = r.aReceber.length ? 2 : 1;
  const hApos = 82 + aposLinhas * 84 + 20;
  const ranking = fechado ? consolidarCartoes(contas).lojas.slice(0,8) : [];
  const hRanking = fechado ? 115 + Math.max(1,ranking.length)*64 : 0;
  const H = 140 + 200 + 34 + hContas + 30 + 120 + 30 + hRendas + 30 + hApos + 70 + hRanking;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d');

  // fundo
  ctx.fillStyle = COR.bg; ctx.fillRect(0, 0, W, H);
  let g = ctx.createRadialGradient(W, 0, 40, W, 0, W * 1.1); g.addColorStop(0, 'rgba(90,20,130,.55)'); g.addColorStop(1, 'rgba(12,7,17,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  g = ctx.createRadialGradient(0, H, 40, 0, H, W); g.addColorStop(0, 'rgba(60,12,90,.5)'); g.addColorStop(1, 'rgba(12,7,17,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);

  // título
  const [a, m] = mes.split('-').map(Number);
  const partes = [[fechado ? 'Fechamento de ' : 'Orçamento de ', COR.ink], [MESES[m - 1], COR.acento], [' de ' + a, COR.ink]];
  let tam = 70; ctx.font = F(800, tam, true);
  const larg = () => partes.reduce((s, p) => s + ctx.measureText(p[0]).width, 0);
  while (larg() > W - 2 * M - 90 && tam > 40) { tam -= 2; ctx.font = F(800, tam, true); }
  const cal = await carregarSvg('recibo', COR.neon2, 64);
  let x = (W - larg() - 80) / 2; ctx.textBaseline = 'middle';
  if (cal) ctx.drawImage(cal, x, 52, 62, 62);
  x += 80;
  for (const [t, c] of partes) { ctx.fillStyle = c; if (c === COR.acento) { ctx.save(); ctx.shadowColor = c; ctx.shadowBlur = 18; ctx.fillText(t, x, 84); ctx.restore(); } else ctx.fillText(t, x, 84); x += ctx.measureText(t).width; }

  // cartões do topo
  const kpis = real
    ? [['Recebido', r.recebido, COR.ent, 'moedas'], ['Pago', r.pago, COR.fal, 'recibo'], ['Saldo atual', r.saldoAtual, r.saldoAtual < 0 ? COR.fal : COR.ent, 'grafico']]
    : [['Entradas previstas', r.entradas, COR.ent, 'moedas'], ['Falta pagar', r.faltaPagar, COR.fal, 'recibo'], [r.sobra < 0 ? 'Falta prevista' : 'Sobra prevista', Math.abs(r.sobra), r.sobra < 0 ? COR.fal : COR.ent, 'grafico']];
  const kw = (W - 2 * M - 2 * 20) / 3, ky = 150, kh = 190;
  for (let i = 0; i < 3; i++) {
    const kx = M + i * (kw + 20); const [rot, val, cor, ic] = kpis[i];
    painel(ctx, kx, ky, kw, kh);
    ctx.beginPath(); ctx.arc(kx + kw / 2, ky + 50, 32, 0, Math.PI * 2); ctx.lineWidth = 3; ctx.strokeStyle = i === 1 ? COR.neon2 : COR.ent; ctx.save(); ctx.shadowColor = ctx.strokeStyle; ctx.shadowBlur = 12; ctx.stroke(); ctx.restore();
    const im = await carregarSvg(ic, i === 1 ? COR.neon2 : COR.ent, 64); if (im) ctx.drawImage(im, kx + kw / 2 - 20, ky + 30, 40, 40);
    ctx.textAlign = 'center'; ctx.fillStyle = COR.ink; caber(ctx, rot, kw - 24, 700, 32); ctx.fillText(rot, kx + kw / 2, ky + 112);
    const vt = curto(val); ctx.fillStyle = cor; caber(ctx, vt, kw - 24, 800, 52); ctx.fillText(vt, kx + kw / 2, ky + 158); ctx.textAlign = 'left';
  }

  // contas
  let y = ky + kh + 34;
  painel(ctx, M, y, W - 2 * M, hContas, 'Contas e compromissos');
  let ly = y + 82 + 10;
  if (!contas.length) { ctx.fillStyle = COR.mute; ctx.font = F(600, 30); ctx.fillText('Nenhuma conta neste mês', M + 30, ly + linhaH / 2); }
  for (let i = 0; i < contas.length; i++) {
    const c = contas[i]; const cy = ly + i * linhaH + linhaH / 2;
    if (i) { ctx.strokeStyle = COR.linha; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(M + 20, ly + i * linhaH); ctx.lineTo(W - M - 20, ly + i * linhaH); ctx.stroke(); }
    check(ctx, M + 40, cy, c.pago);
    await marca(ctx, c.virtual ? { nome: 'Pix', icone: 'pix' } : c.def, M + 74, cy - 26, 52, COR.neon2);
    const pillW = 170, pillX = W - M - 24 - pillW;
    pilula(ctx, pillX, cy - 25, pillW, 50, c.pago ? 'Pago' : 'Pendente', c.pago ? 'ok' : 'fal');
    const vt = curto(c.valor); ctx.font = F(800, 38); const vw = ctx.measureText(vt).width;
    ctx.fillStyle = COR.ink; ctx.textBaseline = 'middle'; ctx.fillText(vt, pillX - 24 - vw, cy);
    let nome = c.nome + (c.parcela ? ` (${c.parcela.n}/${c.parcela.total})` : '');
    ctx.font = F(600, 36); const nx = M + 146; const maxN = pillX - 24 - vw - 20 - nx;
    let sufixo = c.tipo === 'avulsa' ? ` (somente ${MESES[m - 1].slice(0, 3).toLowerCase()})` : '';
    ctx.fillText(cortar(ctx, nome, maxN), nx, cy);
    if (sufixo && ctx.measureText(nome).width + 10 < maxN) { const nw = ctx.measureText(nome).width; ctx.font = F(500, 28, true); ctx.fillStyle = COR.mute; ctx.fillText(cortar(ctx, sufixo, maxN - nw), nx + nw, cy + 2); }
  }

  // faixa falta pagar
  y += hContas + 30;
  const okTudo = r.faltaPagar <= 0;
  ctx.save(); ctx.shadowColor = okTudo ? COR.verde : COR.fal; ctx.shadowBlur = 24; rr(ctx, M, y, W - 2 * M, 120, 26);
  ctx.fillStyle = okTudo ? 'rgba(34,214,94,.10)' : 'rgba(255,77,106,.12)'; ctx.fill(); ctx.restore();
  rr(ctx, M, y, W - 2 * M, 120, 26); ctx.lineWidth = 3.5; ctx.strokeStyle = okTudo ? COR.verde : COR.fal; ctx.stroke();
  const mo = await carregarSvg('moedas', COR.ink, 64); if (mo) ctx.drawImage(mo, M + 40, y + 26, 68, 68);
  ctx.fillStyle = okTudo ? '#7dffb0' : COR.ink; ctx.font = F(800, 58); ctx.textBaseline = 'middle';
  ctx.fillText(okTudo ? 'Tudo pago!' : `Falta pagar: ${curto(r.faltaPagar)}`, M + 140, y + 62);

  // entradas
  y += 120 + 30;
  painel(ctx, M, y, W - 2 * M, hRendas, 'Entradas');
  ly = y + 82 + 10;
  const linhasR = [...rendas.map(x => ({ t: 'r', x })), ...(temSaldo ? [{ t: 's' }] : [])];
  if (!rendas.length && !temSaldo) { ctx.fillStyle = COR.mute; ctx.font = F(600, 30); ctx.fillText('Nenhuma entrada neste mês', M + 30, ly + linhaH / 2); }
  for (let i = 0; i < linhasR.length; i++) {
    const it = linhasR[i]; const cy = ly + i * linhaH + linhaH / 2;
    if (i) { ctx.strokeStyle = COR.linha; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(M + 20, ly + i * linhaH); ctx.lineTo(W - M - 20, ly + i * linhaH); ctx.stroke(); }
    const pillW = 190, pillX = W - M - 24 - pillW;
    let nome, valor, pill = null, def;
    if (it.t === 's') { nome = 'Sobra do mês anterior'; valor = r.saldoInicial; def = { nome: '', icone: 'grafico' }; }
    else { const x = it.x; nome = x.nome; valor = x.valor; def = x.virtual ? { nome: 'Pix', icone: 'pix' } : { ...x.def, iconePadrao: 'alvo' }; if (!x.emBranco) pill = x.recebido ? ['Recebido', 'ok'] : ['A receber', 'amar']; }
    await marca(ctx, def, M + 26, cy - 26, 52, COR.ent);
    if (pill) pilula(ctx, pillX, cy - 25, pillW, 50, pill[0], pill[1]);
    const vt = valor == null ? 'em branco' : curto(valor); ctx.font = F(800, 38); const vw = ctx.measureText(vt).width;
    ctx.fillStyle = valor == null ? COR.mute : COR.ink; ctx.textBaseline = 'middle'; ctx.fillText(vt, pillX - 24 - vw, cy);
    ctx.font = F(600, 36); ctx.fillStyle = COR.ink; ctx.fillText(cortar(ctx, nome, pillX - 24 - vw - 20 - (M + 100)), M + 100, cy);
  }

  // após pagar
  y += hRendas + 30;
  painel(ctx, M, y, W - 2 * M, hApos, 'Após pagar o restante', '⚡');
  ly = y + 82 + 10;
  const nomes = r.aReceber.map(x => x.nome).join(' e ');
  const linhasA = r.aReceber.length ? [['−', `Sem ${nomes}:`, r.aposSem], ['+', `Com ${nomes}:`, r.aposCom]] : [['=', r.aposSem < 0 ? 'Vai faltar:' : 'Vai sobrar:', Math.abs(r.aposSem)]];
  for (let i = 0; i < linhasA.length; i++) {
    const [s, rot, v] = linhasA[i]; const cy = ly + i * 84 + 42;
    if (i) { ctx.strokeStyle = COR.linha; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(M + 20, ly + i * 84); ctx.lineTo(W - M - 20, ly + i * 84); ctx.stroke(); }
    ctx.beginPath(); ctx.arc(M + 56, cy, 24, 0, Math.PI * 2); ctx.lineWidth = 3; ctx.strokeStyle = COR.neon2; ctx.stroke();
    ctx.fillStyle = COR.neon2; ctx.font = F(800, 36); ctx.textAlign = 'center'; ctx.fillText(s, M + 56, cy + 1); ctx.textAlign = 'left';
    ctx.fillStyle = COR.ink; ctx.font = F(700, 42); const rw = ctx.measureText(rot).width; const maxR = W - 2 * M - 300;
    ctx.fillText(cortar(ctx, rot, maxR), M + 100, cy);
    ctx.font = F(800, 46); ctx.fillStyle = v < 0 ? COR.fal : COR.ink; ctx.fillText(curto(v), M + 100 + Math.min(rw, maxR) + 18, cy);
  }

  if (fechado) {
    y += hApos + 28;
    painel(ctx,M,y,W-2*M,hRanking-22,'Mais gastos nos cartões · por loja');
    if (!ranking.length) {
      ctx.fillStyle=COR.mute; ctx.font=F(600,29); ctx.fillText('Nenhuma compra detalhada nas faturas.',M+28,y+116);
    }
    for (const [i,g] of ranking.entries()) {
      const cy=y+108+i*64;
      await marca(ctx,{nome:g.nome,iconePadrao:'sacola'},M+26,cy-21,42,COR.neon2);
      ctx.textBaseline='middle'; ctx.textAlign='left'; ctx.fillStyle=COR.ink; ctx.font=F(700,34);
      ctx.fillText(cortar(ctx,g.nome,W-2*M-305),M+86,cy);
      ctx.textAlign='right';ctx.fillText(curto(g.total),W-M-26,cy);ctx.textAlign='left';
    }
  }

  // rodapé
  ctx.fillStyle = '#6f6181'; ctx.font = F(500, 24); ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  const hoje = new Date();
  ctx.fillText(`Finanças por Print · gerado em ${hoje.toLocaleDateString('pt-BR')} às ${hoje.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`, W / 2, H - 28);
  ctx.textAlign = 'left';
  return new Promise(ok => cv.toBlob(b => ok(b), 'image/png'));
}
