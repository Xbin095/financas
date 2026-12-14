// Leitura do print no próprio aparelho com Tesseract (arquivos inclusos no app, sem servidor).
let workerP = null;
let aoProgresso = () => {};

function criarWorker() {
  if (workerP) return workerP;
  const base = new URL('../vendor/', import.meta.url).href;
  workerP = window.Tesseract.createWorker('por', 1, {
    workerPath: base + 'worker.min.js',
    corePath: base + 'core',
    langPath: base + 'lang',
    workerBlobURL: false,
    gzip: true,
    cacheMethod: 'none',
    logger: m => aoProgresso(m)
  }).catch(e => { workerP = null; throw e; });
  return workerP;
}

// Prepara a imagem: aumenta prints pequenos, deixa em tons de cinza e inverte se for tema escuro.
async function preparar(arquivo) {
  const bmp = await createImageBitmap(arquivo);
  let escala = 1;
  if (bmp.width < 900) escala = Math.min(2.5, 1100 / bmp.width);
  if (bmp.width * escala > 2000) escala = 2000 / bmp.width;
  const w = Math.round(bmp.width * escala), h = Math.round(bmp.height * escala);
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(bmp, 0, 0, w, h);
  bmp.close && bmp.close();
  const img = ctx.getImageData(0, 0, w, h); const d = img.data;
  let soma = 0;
  for (let i = 0; i < d.length; i += 4) { const g = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; d[i] = d[i + 1] = d[i + 2] = g; soma += g; }
  const media = soma / (d.length / 4);
  if (media < 110) for (let i = 0; i < d.length; i += 4) { d[i] = d[i + 1] = d[i + 2] = 255 - d[i]; }
  ctx.putImageData(img, 0, 0);
  return { canvas: c, escuro: media < 110 };
}

export async function lerComprovante(arquivo, progresso, opcoes = null) {
  aoProgresso = progresso || (() => {});
  aoProgresso({ status: 'preparando imagem', progress: 0 });
  const [{ canvas }, worker] = await Promise.all([preparar(arquivo), criarWorker()]);
  const r = opcoes ? await worker.recognize(canvas, { tessedit_pageseg_mode: opcoes.psm }, { text: true, tsv: true }) : await worker.recognize(canvas);
  return { texto: r.data.text || '', confianca: r.data.confidence, ...(opcoes ? { tsv: r.data.tsv || '' } : {}) };
}

export async function hashArquivo(arquivo) {
  try {
    const buf = await arquivo.arrayBuffer();
    const h = await crypto.subtle.digest('SHA-256', buf);
    return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, '0')).join('');
  } catch { return ''; }
}
