// Selos das empresas (cor + sigla, com imagens locais para marcas selecionadas) e ícones genéricos.
import { norm } from './parser.js';

export const SELOS = [
  { re: /nubank|\bnu\b|nu pagamentos/, bg: '#8a2be2', fg: '#fff', txt: 'NU', nome: 'Nubank', logo: 'icons/marcas/nubank.png', logoBg:'#820ad1' },
  { re: /\bmercado[\s.-]*pago\b/, bg: '#0aa5e0', fg: '#fff', txt: 'MP', nome: 'Mercado Pago', logo: 'icons/marcas/mercado-pago.svg', logoBg:'#def7ff' },
  { re: /mercado ?livre/, bg: '#ffe14d', fg: '#2a2a2a', txt: 'ML', nome: 'Mercado Livre' },
  { re: /\bvivo\b/, bg: '#7b1fa2', fg: '#fff', txt: 'VI', nome: 'Vivo' },
  { re: /\bclaro\b/, bg: '#e2231a', fg: '#fff', txt: 'CL', nome: 'Claro' },
  { re: /\btim\b/, bg: '#1a4fa3', fg: '#fff', txt: 'TIM', nome: 'TIM' },
  { re: /\boi\b/, bg: '#f5a300', fg: '#1d1d1d', txt: 'OI', nome: 'Oi' },
  { re: /santander/, bg: '#e60000', fg: '#fff', txt: 'SA', nome: 'Santander', logo: 'icons/marcas/santander.png', logoBg:'#fff' },
  { re: /itau/, bg: '#ef7d00', fg: '#13235b', txt: 'IT', nome: 'Itaú' },
  { re: /bradesco/, bg: '#cc0a3a', fg: '#fff', txt: 'BR', nome: 'Bradesco' },
  { re: /banco do brasil|\bbb\b/, bg: '#f9dd16', fg: '#1d3a8a', txt: 'BB', nome: 'Banco do Brasil' },
  { re: /caixa/, bg: '#1460aa', fg: '#fff', txt: 'CX', nome: 'Caixa' },
  { re: /\binter\b|banco inter/, bg: '#ff7a00', fg: '#fff', txt: 'IN', nome: 'Inter' },
  { re: /\bc6\b/, bg: '#2b2b2b', fg: '#fff', txt: 'C6', nome: 'C6' },
  { re: /picpay/, bg: '#1fbf63', fg: '#fff', txt: 'PP', nome: 'PicPay' },
  { re: /\bneon\b/, bg: '#00c4e8', fg: '#062a33', txt: 'NE', nome: 'Neon' },
  { re: /pagbank|pagseguro/, bg: '#16a34a', fg: '#fff', txt: 'PB', nome: 'PagBank' },
  { re: /will ?bank/, bg: '#ffd400', fg: '#1d1d1d', txt: 'WB', nome: 'Will Bank' },
  { re: /\bi[\s.-]*food\b/, bg: '#e8202f', fg: '#fff', txt: 'IF', nome: 'iFood', logo: 'icons/marcas/ifood.png', logoBg:'#fff' },
  { re: /netflix/, bg: '#141414', fg: '#e50914', txt: 'NF', nome: 'Netflix' },
  { re: /spotify/, bg: '#1db954', fg: '#0b0b0b', txt: 'SP', nome: 'Spotify' },
  { re: /\benel\b/, bg: '#2c6bd6', fg: '#fff', txt: 'EN', nome: 'Enel' },
  { re: /sabesp/, bg: '#0068b4', fg: '#fff', txt: 'SB', nome: 'Sabesp' },
  { re: /cemig/, bg: '#00964a', fg: '#fff', txt: 'CE', nome: 'Cemig' },
  { re: /\bcpfl\b/, bg: '#00579c', fg: '#fff', txt: 'CP', nome: 'CPFL' },
  { re: /shopee/, bg: '#ee4d2d', fg: '#fff', txt: 'SH', nome: 'Shopee' },
  { re: /amazon/, bg: '#232f3e', fg: '#ff9900', txt: 'AM', nome: 'Amazon' },
  { re: /\buber\b/, bg: '#111', fg: '#fff', txt: 'UB', nome: 'Uber' },
  { re: /\b99\b/, bg: '#ffdd00', fg: '#111', txt: '99', nome: '99' },
  { re: /xbox|game ?pass/, bg: '#107c10', fg: '#fff', txt: 'XB', nome: 'Xbox' }
];

// Ícones de traço simples (24x24)
const P = {
  dinheiro: '<path d="M9 4h6l-1.5 3h-3z"/><path d="M8 8h8c3 3 4 6 4 8a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4c0-2 1-5 4-8z"/><path d="M12 10.5v7M14 12h-3a1.3 1.3 0 0 0 0 2.6h2a1.3 1.3 0 0 1 0 2.6h-3"/>',
  cartao: '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M3 10h18M7 15h4"/>',
  wifi: '<path d="M2.5 9a14 14 0 0 1 19 0M5.5 12.5a9.5 9.5 0 0 1 13 0M8.5 16a5 5 0 0 1 7 0"/><circle cx="12" cy="19" r="1"/>',
  telefone: '<path d="M6 3h3l1.5 5-2 1.5a11 11 0 0 0 6 6l1.5-2 5 1.5v3a2 2 0 0 1-2 2A17 17 0 0 1 4 5a2 2 0 0 1 2-2z"/>',
  moto: '<circle cx="5.5" cy="16.5" r="3"/><circle cx="18.5" cy="16.5" r="3"/><path d="M5.5 16.5 9 11h5l2-3h3M9 11l3 5.5h3.5L18.5 16.5M14 8h-2"/>',
  carro: '<path d="M4 16v-4l2-5h12l2 5v4z"/><path d="M4 12h16"/><circle cx="7.5" cy="16.5" r="1.8"/><circle cx="16.5" cy="16.5" r="1.8"/>',
  casa: '<path d="M3 11 12 4l9 7"/><path d="M5 10v10h14V10M10 20v-5h4v5"/>',
  luz: '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z"/>',
  agua: '<path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z"/>',
  carteira: '<path d="M4 7h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a1 1 0 0 1-1-1z"/><path d="M4 7V6a2 2 0 0 1 2-2h10v3M15 12.5h5v3h-5a1.5 1.5 0 0 1 0-3z"/>',
  alvo: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1"/>',
  pessoa: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  globo: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3.5 3 14.5 0 18M12 3c-3 3.5-3 14.5 0 18"/>',
  carrinho: '<path d="M3 4h2.5l2.2 10.5h10.6L20.5 7H7"/><circle cx="9" cy="19" r="1.5"/><circle cx="17" cy="19" r="1.5"/>',
  comida: '<path d="M7 3v8M5 3v5a2 2 0 0 0 4 0V3M7 11v10M17 21V3c-2.5 1.5-3.5 4-3.5 8h3.5"/>',
  saude: '<path d="M12 20s-7.5-4.5-7.5-10A4.5 4.5 0 0 1 12 7a4.5 4.5 0 0 1 7.5 3c0 5.5-7.5 10-7.5 10z"/><path d="M12 10v5M9.5 12.5h5"/>',
  estudo: '<path d="M2 9l10-5 10 5-10 5z"/><path d="M6 11v5c3.5 2.5 8.5 2.5 12 0v-5"/>',
  jogo: '<path d="M7 8h10a4 4 0 0 1 4 4l-.5 4a2.5 2.5 0 0 1-4.5 1.2L15 16H9l-1 1.2A2.5 2.5 0 0 1 3.5 16L3 12a4 4 0 0 1 4-4z"/><path d="M7.5 11v3M6 12.5h3"/><circle cx="16" cy="11.5" r=".8"/><circle cx="17.5" cy="13.5" r=".8"/>',
  play: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M10 9v6l5-3z"/>',
  sacola: '<path d="M5 8h14l-1 13H6z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>',
  transporte: '<rect x="5" y="3" width="14" height="14" rx="3"/><path d="M5 11h14M8 17l-2 4M16 17l2 4"/><circle cx="8.5" cy="14" r=".8"/><circle cx="15.5" cy="14" r=".8"/>',
  pix: '<path d="M12 3 21 12 12 21 3 12z"/><path d="M8 12l4-4 4 4-4 4z"/>',
  recibo: '<path d="M6 3h12v18l-2-1.5L14 21l-2-1.5L10 21l-2-1.5L6 21z"/><path d="M9 8h6M9 12h6M9 16h3"/>',
  outros: '<circle cx="6" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="18" cy="12" r="1.5"/>',
  moedas: '<ellipse cx="12" cy="6" rx="7" ry="2.5"/><path d="M5 6v4c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5V6M5 10v4c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5v-4M5 14v4c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5v-4"/>',
  grafico: '<path d="M5 20V14M10 20V10M15 20V12M20 20V5"/>'
};
export const ICONES = Object.keys(P);
export const ROTULO_ICONE = { dinheiro: 'Empréstimo', cartao: 'Cartão', wifi: 'Internet', telefone: 'Telefone', moto: 'Moto', carro: 'Carro', casa: 'Casa/aluguel', luz: 'Luz', agua: 'Água', carteira: 'Salário', alvo: 'Renda extra', pessoa: 'Pessoa', globo: 'Internet (renda)', carrinho: 'Mercado', comida: 'Comida', saude: 'Saúde', estudo: 'Estudo', jogo: 'Jogos', play: 'Streaming', sacola: 'Compras', transporte: 'Transporte', pix: 'Pix', recibo: 'Conta', outros: 'Outros', moedas: 'Moedas', grafico: 'Gráfico' };

export function svgIcone(nome, cor = 'currentColor', tam = 24) {
  return `<svg viewBox="0 0 24 24" width="${tam}" height="${tam}" fill="none" stroke="${cor}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[nome] || P.outros}</svg>`;
}

export function acharSelo(nome) {
  const n = ' ' + norm(nome) + ' ';
  return SELOS.find(s => s.re.test(n)) || null;
}

const ICONE_POR_NOME = [
  [/emprest|financ|consignad|divida/, 'dinheiro'], [/internet|wi-?fi|fibra|net\b/, 'wifi'], [/celular|telefone|plano/, 'telefone'],
  [/moto/, 'moto'], [/carro|veiculo|ipva|seguro auto/, 'carro'], [/aluguel|condominio|casa|iptu/, 'casa'], [/\bluz\b|energia|eletric/, 'luz'],
  [/agua|saneamento/, 'agua'], [/salario|holerite|trabalho|emprego/, 'carteira'], [/ronda|bico|freela|extra|segundo/, 'alvo'],
  [/youtube|tiktok|internet|online|monetiz/, 'globo'], [/deve|emprestei|amigo|irmao|mae|pai/, 'pessoa'], [/cartao|fatura|credito/, 'cartao'],
  [/mercado|supermerc/, 'carrinho'], [/comida|ifood|restaurante|lanche/, 'comida'], [/farmacia|saude|medic|plano de saude/, 'saude'],
  [/faculdade|curso|escola/, 'estudo'], [/jogo|game|steam|xbox|playstation/, 'jogo'], [/netflix|spotify|streaming|disney|prime/, 'play']
];
export function iconePorNome(nome) {
  const n = norm(nome);
  for (const [re, ic] of ICONE_POR_NOME) if (re.test(n)) return ic;
  return null;
}

export const ICONE_CATEGORIA = {
  'Alimentação': 'comida', 'Mercado': 'carrinho', 'Transporte': 'transporte', 'Contas': 'recibo', 'Moradia': 'casa', 'Saúde': 'saude',
  'Compras': 'sacola', 'Lazer': 'jogo', 'Assinaturas': 'play', 'Educação': 'estudo', 'Salário': 'carteira', 'Recebimentos': 'pix', 'Outros': 'outros', 'Transferência': 'pix'
};

// HTML do selo/ícone de uma conta ou renda. def: {nome, icone, marca}
export function marcaHTML(def, tam = 40) {
  const forcarIcone = def.icone && def.icone !== 'auto';
  const selo = !forcarIcone ? acharSelo(def.marca || def.nome) : null;
  if (selo?.logo) return `<span class="selo selo-logo" style="width:${tam}px;height:${tam}px;background:${selo.logoBg}" aria-hidden="true"><img src="${selo.logo}" alt="" width="${tam}" height="${tam}"></span>`;
  if (selo) {
    const fs = selo.txt.length > 2 ? tam * 0.34 : tam * 0.42;
    return `<span class="selo" style="width:${tam}px;height:${tam}px;background:${selo.bg};color:${selo.fg};font-size:${fs.toFixed(0)}px" aria-hidden="true">${selo.txt}</span>`;
  }
  const ic = forcarIcone ? def.icone : (iconePorNome(def.nome) || def.iconePadrao || 'recibo');
  const renda = ['carteira','alvo'].includes(ic) ? ' ico-renda' : '';
  return `<span class="ico${renda}" style="width:${tam}px;height:${tam}px" aria-hidden="true">${svgIcone(ic, 'currentColor', Math.round(tam * 0.62))}</span>`;
}
