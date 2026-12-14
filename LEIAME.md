# Finanças por Print, versão 1.0.0

App web instalável no Android. Você manda o print de um Pix ou comprovante e o app lê o valor, a data, quem recebeu ou pagou e o tipo (entrada, saída ou transferência entre suas contas). Em seguida, ele mostra uma ficha pra você conferir antes de salvar.

- A leitura do print acontece no próprio celular. O leitor de texto (Tesseract) e o idioma português vêm dentro do app.
- Os dados ficam só no aparelho, guardados no navegador (IndexedDB).
- A imagem do print não é guardada. O app mostra a imagem na ficha e depois descarta.
- O app não tem login, assinatura nem conexão com banco. Ele não faz nenhuma chamada a servidores de terceiros.
- **Atenção:** limpar os dados do app ou do Chrome, ou desinstalar o app, pode apagar o histórico. Use **Ajustes → Fazer backup (JSON)** de vez em quando.

## 1. Colocar o app no ar (uma vez só)

Para instalar no Android, o app precisa estar num endereço com https. Os dois caminhos abaixo são gratuitos. Esses serviços só hospedam os arquivos do app. Seus lançamentos continuam no celular.

### Opção A: GitHub Pages
1. Crie uma conta grátis em github.com.
2. Clique em **New repository**, dê um nome (ex.: `financas`) e marque **Public**.
3. Clique em **uploading an existing file** e arraste **todo o conteúdo** desta pasta: `index.html`, `sw.js`, `manifest.webmanifest` e as pastas `css`, `js`, `vendor` e `icons`. Depois clique em **Commit changes**.
4. Vá em **Settings → Pages**. Em *Branch*, escolha `main` e a pasta `/ (root)`, depois clique em **Save**.
5. Depois de 1 a 2 minutos, o app fica em `https://SEU-USUARIO.github.io/financas/`.

### Opção B: Netlify Drop
1. Acesse app.netlify.com/drop e arraste esta pasta inteira.
2. Crie a conta grátis quando o site pedir, pra o endereço não expirar.

## 2. Instalar no Android
1. Abra o endereço no **Chrome** do celular.
2. Toque nos **⋮** e depois em **Instalar app** (ou **Adicionar à tela inicial**).
3. Abra o app pelo ícone. Vá em **Ajustes** (engrenagem) e preencha:
   - **Seu nome como aparece no Pix**: é o que permite separar entrada, saída e transferência entre suas contas.
   - **Suas contas**: por exemplo, Nubank, Inter, Carteira.

Depois de aberto uma vez, o app funciona sem internet.

## 3. Roteiro de teste (pasta `exemplos/`)
Os prints da pasta `exemplos/` são fictícios e estão em nome de "Bin Souza". Para testar com eles, coloque **Bin Souza** como seu nome em Ajustes. Depois volte para o seu nome de verdade e apague os testes em Ajustes.

| Print | O que deve acontecer |
|---|---|
| 1_pix_pago | Saída de R$ 45,90 em 12/12/2026 para Lanchonete Sabor da Vila, sugestão Alimentação |
| 2_pix_recebido_escuro | Entrada de R$ 150,00 de Maria Oliveira Santos (print em tema escuro) |
| 3_transferencia_propria | Entre minhas contas, R$ 500,00. Não entra nas entradas nem nas saídas |
| 4_pix_pago_repetido | Aviso de comprovante repetido, mostrando o lançamento anterior |
| 5_ilegivel | Todos os campos vazios e marcados **Conferir**. O app não salva sem valor, data e tipo |
| 6_uber | Saída de R$ 23,40, sugestão Transporte |

Depois, feche o app pelo multitarefa, abra de novo e confira se o histórico continua lá.

Perguntas para testar: "Onde eu mais gastei esse mês?", "Quanto gastei com comida em novembro?", "Quanto paguei pra Lanchonete?", "Quanto recebi da Maria?". As respostas mostram o valor, o período e os lançamentos usados. Sem período na pergunta, a conta usa todo o histórico.

## Como o app decide
- **Valores** são calculados em centavos (números inteiros) e mostrados no formato R$ 1.234,56.
- **Tipo**: o app compara os nomes de origem e destino com o seu nome. Se os dois lados são a mesma pessoa, é transferência entre suas contas. Sem nome configurado, ele usa frases como "Pix recebido" ou "Pix enviado". Se não tiver certeza, marca **Conferir**.
- **Categoria**: primeiro o app repete a categoria que você já usou para a mesma pessoa ou loja. Se não houver, usa palavras-chave no nome (iFood, Uber, posto, farmácia...). Sem pista, deixa em branco com **Conferir**.
- **Repetido**: o app avisa quando encontra o mesmo arquivo de imagem, o mesmo ID de transação do Pix, ou o mesmo valor, data, tipo e pessoa.
- **CSV**: separado por `;` e com vírgula decimal, pra abrir direto no Excel ou no Google Planilhas.

## Arquivos
- `index.html`, `css/app.css`: telas.
- `js/app.js`: fluxo, ficha, histórico, resumo, CSV e backup.
- `js/parser.js`: extração dos campos e cálculos em centavos.
- `js/perguntas.js`: respostas às perguntas.
- `js/ocr.js`: leitura do print no aparelho.
- `js/db.js`: armazenamento local.
- `sw.js`, `manifest.webmanifest`, `icons/`: instalação e uso offline.
- `vendor/`: Tesseract.js 5.1.1 e o idioma português (licença Apache-2.0).

## Limites desta versão
- A leitura foi testada com prints fictícios. Layouts de bancos reais variam, então alguns campos podem vir com **Conferir** até a extração ser ajustada para eles.
- Comprovantes de cartão e boletos são lidos pelo mesmo método, mas não foram testados.
- A primeira leitura demora um pouco mais, porque o leitor ainda está carregando.
