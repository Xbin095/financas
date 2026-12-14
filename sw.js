// Guarda os arquivos do app pra funcionar offline. Não guarda nenhum dado seu.
const CACHE = 'financas-print-v3.3.0';
const ARQUIVOS = [
  './', 'index.html', 'css/app.css', 'manifest.webmanifest',
  'js/app.js', 'js/db.js', 'js/ocr.js', 'js/parser.js', 'js/perguntas.js', 'js/orcamento.js', 'js/fatura.js', 'js/marcas.js', 'js/importar.js', 'js/importar-contas.js', 'js/imagem.js', 'js/fechamento.js',
  'fonts/bsc-500.woff2', 'fonts/bsc-600.woff2', 'fonts/bsc-700.woff2', 'fonts/bsc-800.woff2',
  'vendor/tesseract.min.js', 'vendor/worker.min.js',
  'vendor/core/tesseract-core-simd-lstm.wasm.js', 'vendor/core/tesseract-core-lstm.wasm.js',
  'vendor/lang/por.traineddata.gz',
  'icons/marcas/nubank.png', 'icons/marcas/santander.png', 'icons/marcas/mercado-pago.svg', 'icons/marcas/ifood.png',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png'
];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(ARQUIVOS.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(r => r || fetch(e.request)));
});
