// Armazenamento local (IndexedDB). Nada sai do aparelho.
const NOME = 'financas-por-print';
let dbp = null;

function abrir() {
  if (dbp) return dbp;
  dbp = new Promise((ok, erro) => {
    const r = indexedDB.open(NOME, 2);
    r.onupgradeneeded = () => {
      const db = r.result;
      if (!db.objectStoreNames.contains('lancamentos')) db.createObjectStore('lancamentos', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('config')) db.createObjectStore('config');
      // versão 2: orçamento
      if (!db.objectStoreNames.contains('contas')) db.createObjectStore('contas', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('rendas')) db.createObjectStore('rendas', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('ajustes')) db.createObjectStore('ajustes');
    };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => erro(r.error);
  });
  return dbp;
}

async function tx(store, modo, fn) {
  const db = await abrir();
  return new Promise((ok, erro) => {
    const t = db.transaction(store, modo);
    const s = t.objectStore(store);
    let res;
    Promise.resolve(fn(s)).then(v => { res = v; });
    t.oncomplete = () => ok(res);
    t.onerror = () => erro(t.error);
    t.onabort = () => erro(t.error);
  });
}

const req = r => new Promise((ok, erro) => { r.onsuccess = () => ok(r.result); r.onerror = () => erro(r.error); });

export const banco = {
  async todos() { return tx('lancamentos', 'readonly', s => req(s.getAll())); },
  async salvar(l) { return tx('lancamentos', 'readwrite', s => { s.put(l); }); },
  async importarOrcamento(cs, rs, valores) {
    const db = await abrir();
    return new Promise((ok, erro) => {
      const t = db.transaction(['contas', 'rendas', 'ajustes'], 'readwrite');
      t.oncomplete = () => ok();
      t.onerror = t.onabort = () => erro(t.error);
      const c = t.objectStore('contas'), a = t.objectStore('ajustes');
      cs.forEach(x => c.add(x));
      const r = t.objectStore('rendas'); rs.forEach(x => r.add(x));
      valores.forEach(([k, v]) => a.put(v, k));
    });
  },
  async salvarVarios(ls) { return tx('lancamentos', 'readwrite', s => { ls.forEach(l => s.put(l)); }); },
  async excluir(id) { return tx('lancamentos', 'readwrite', s => { s.delete(id); }); },
  async limpar() { return tx('lancamentos', 'readwrite', s => { s.clear(); }); },
  async lista(store) { return tx(store, 'readonly', s => req(s.getAll())); },
  async put(store, obj) { return tx(store, 'readwrite', s => { s.put(obj); }); },
  async del(store, id) { return tx(store, 'readwrite', s => { s.delete(id); }); },
  async limparStore(store) { return tx(store, 'readwrite', s => { s.clear(); }); },
  async ajustesTodos() {
    const db = await abrir();
    return new Promise((ok, erro) => {
      const out = {}; const t = db.transaction('ajustes', 'readonly'); const c = t.objectStore('ajustes').openCursor();
      c.onsuccess = () => { const cur = c.result; if (cur) { out[cur.key] = cur.value; cur.continue(); } };
      t.oncomplete = () => ok(out); t.onerror = () => erro(t.error);
    });
  },
  async setAjuste(chave, valor) { return tx('ajustes', 'readwrite', s => { if (valor && Object.keys(valor).length) s.put(valor, chave); else s.delete(chave); }); },
  async cfg(chave, padrao) { const v = await tx('config', 'readonly', s => req(s.get(chave))); return v === undefined ? padrao : v; },
  async setCfg(chave, valor) { return tx('config', 'readwrite', s => { s.put(valor, chave); }); }
};

export async function pedirPersistencia() {
  try {
    if (!navigator.storage || !navigator.storage.persist) return null;
    if (await navigator.storage.persisted()) return true;
    return await navigator.storage.persist();
  } catch { return null; }
}
