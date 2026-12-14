import { norm } from './parser.js';
import { acharSelo } from './marcas.js';

// Compra pertence ao mês da fatura. Pagamentos da fatura nunca entram no ranking.
export function consolidarCartoes(contas) {
  const lojas = new Map(), categorias = new Map(), ids = new Set();
  let detalhado = 0, faturado = 0, pendenteDetalhar = 0, excedenteDetalhado = 0, compras = 0;
  function somar(grupos, chave, nome, cartao, valor) {
    let g = grupos.get(chave);
    if (!g) { g = { nome, total:0, compras:0, cartoes:new Map() }; grupos.set(chave,g); }
    g.total += valor; g.compras++;
    g.cartoes.set(cartao, (g.cartoes.get(cartao) || 0) + valor);
  }
  for (const c of contas.filter(c=> c.tipo === 'cartao' && !c.virtual)) {
    faturado += c.valor || 0;
    let soma = 0;
    for (const l of c.compras || []) {
      const valor = l.valor;
      if (l.tipo !== 'saida' || l.pagamentoDe || !Number.isSafeInteger(valor) || valor <= 0 || (l.id && ids.has(l.id))) continue;
      if (l.id) ids.add(l.id);
      soma += valor; detalhado += valor; compras++;
      const bruto = String(l.pessoa || '').trim();
      const marca = acharSelo(bruto);
      const loja = (marca?.logo && marca.nome) || bruto || 'Loja não identificada';
      const cat = String(l.categoria || '').trim() || 'Sem categoria';
      somar(lojas,norm(loja),loja,c.nome,valor);
      somar(categorias,norm(cat),cat,c.nome,valor);
    }
    pendenteDetalhar += Math.max(0, (c.valor || 0) - soma);
    excedenteDetalhado += Math.max(0, soma - (c.valor || 0));
  }
  const ordenado = grupos => [...grupos.values()].sort((a,b)=>b.total-a.total || a.nome.localeCompare(b.nome,'pt-BR'))
    .map(g=>({...g, cartoes:[...g.cartoes.entries()].sort((a,b)=>b[1]-a[1])}));
  return { lojas:ordenado(lojas), categorias:ordenado(categorias), compras, faturado, detalhado, pendenteDetalhar, excedenteDetalhado };
}
