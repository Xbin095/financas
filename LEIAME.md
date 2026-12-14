# Finanças por Print, versão 2.0

Orçamento do mês no seu celular: salário e outras rendas, contas fixas, contas parceladas e cartões de crédito. O app lê prints de Pix e da fatura do cartão.

Tudo fica no aparelho. Não tem login nem assinatura, e nenhum dado vai pra servidor.

## Como atualizar o app que você já publicou no GitHub
1. Extraia este zip no PC (botão direito → **Extrair tudo**).
2. Abra seu repositório **financas** no GitHub e clique em **Add file → Upload files**.
3. Entre na pasta extraída, aperte **Ctrl+A** e arraste tudo pra página. Os arquivos com o mesmo nome são substituídos.
4. Clique em **Commit changes** e espere 1 ou 2 minutos.
5. No celular, abra o app, feche e abra de novo. Na segunda vez ele já abre na versão 2.0. Os lançamentos da versão 1 continuam lá.

## O que tem de novo
- **Tela de orçamento do mês**:
  - No topo, três cartões: Entradas previstas, Falta pagar e Sobra prevista.
  - **Contas a pagar**: cada conta tem um selo com a cor e a sigla da empresa, e o total vem embaixo.
  - **Entradas do mês**: o salário e as rendas extras. Uma renda pode ficar **em branco** no mês em que não entra nada.
  - **Resumo do mês**: entradas menos contas, mais quanto já foi pago e quanto falta pagar. No fim, ele diz se vai sobrar ou faltar.
- **Tipos de conta**:
  - **Todo mês** (ex.: Vivo, Internet): aparece sozinha nos meses seguintes. Dá pra mudar o valor só de um mês ou de um mês em diante.
  - **Parcelada** (ex.: Moto 3/5): vai até a última parcela e depois some.
  - **Cartão de crédito** (ex.: Nubank, Mercado Pago): o valor é a soma das compras da fatura.
  - **Só neste mês**: aparece num mês só.
- **Toque numa conta** pra ver os detalhes. No cartão aparece **onde foi o gasto**, separado por subcategoria (Mercado, Alimentação, Compras…). Tocando na subcategoria, aparece o nome de cada lugar (iFood, Supermercado…).
- **Print da fatura**: escolha o cartão e o mês, depois um ou vários prints da lista de compras. O app separa as compras, sugere a subcategoria e tira as repetidas quando um print pega o mesmo pedaço do anterior. Uma compra parcelada (ex.: **2/10**) já é lançada nos meses seguintes, até a última parcela.
- **Bolinha ao lado da conta**: toque pra marcar a conta como paga. Também dá pra ligar um Pix a uma conta ("Isso paga a Vivo?"). A conta fica paga e o valor não conta em dobro.
- **Pix recebido** pode ser ligado a uma renda ("Fulano me deve"). A renda é preenchida sozinha naquele mês.
- O visual agora é escuro, com borda roxa neon.

## Sobre os selos das empresas
Os selos são só a cor e a sigla (NU, MP, ML, VI…), não os logotipos oficiais. Quando o app não reconhece o nome, ele escolhe um ícone pelo nome (moto, internet, empréstimo…). Também dá pra escolher outro ícone em **Escolher outro ícone**.

## Teste rápido com os prints da pasta `exemplos/`
Os prints são fictícios.
- `f1_fatura_tela1.png` + `f2_fatura_tela2.png`: uma fatura em dois prints. Na revisão aparecem 7 compras somando R$ 476,35, e o iFood repetido entre os dois prints vem desmarcado. A Magazine Luiza 2/10 aparece também nos meses seguintes.
- `f3_fatura_escura.png`: fatura em tema escuro, com uma compra "Parcela 3 de 5".
- Os prints de Pix da versão 1 continuam valendo.

## Lembrete
Limpar os dados do Chrome ou do app, ou desinstalar, pode apagar tudo. Use **Ajustes → Fazer backup** de vez em quando. O backup da versão 2 guarda contas, rendas e lançamentos.

## Limites desta versão
- Testei a leitura de fatura com prints fictícios. As faturas reais do Nubank e do Mercado Pago podem ter outro layout. Se alguma compra vier errada, dá pra corrigir na revisão antes de salvar. Se você me mandar um print real, com as informações pessoais tapadas, eu ajusto a leitura.
