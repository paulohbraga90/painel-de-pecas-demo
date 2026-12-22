# 📦 Painel de Entrega de Peças

Acompanhe o prazo de cada peça em cada oficina, da cotação até a nota fiscal. É um arquivo HTML aberto direto de uma pasta compartilhada, sem servidor nem instalação.

👉 **[Abrir a demonstração](https://paulohbraga90.github.io/painel-de-pecas-demo/)** (use Edge ou Chrome; nada é gravado)

> 🧪 A marca **Braga Proteção Veicular** e todos os dados da demonstração são **fictícios**.

## 🎯 Que problema resolve

Peças atrasadas param o carro na oficina e ninguém percebe a tempo. O painel avisa o que está atrasado, o que vence hoje e o que ainda falta pedir.

## ✨ Principais recursos

- 🗂️ Quadro em cinco etapas: Cotação, Pedido Realizado, Peça Entregue, Nota Fiscal Pendente e Concluído
- 📄 Importação de orçamentos e cotações em PDF
- ⏰ Prazos em dias úteis, com feriados
- 📊 Análise de atraso e custo por fornecedor
- 📤 Relatório por veículo e cobrança em `.xlsx`
- 👥 Várias pessoas na mesma pasta, com histórico de quem alterou
- ✅ Testes automatizados com o Node, sem dependências

## 🖥️ Instalação no servidor

1. Copie `painel.html` e a pasta `app\` para uma pasta do servidor usada só pelo painel.
2. Peça à TI:
   - leitura e gravação para quem edita;
   - **somente leitura** para quem apenas observa (por exemplo, a diretoria);
   - inclusão da pasta no backup.
3. Abra `painel.html` no **Edge** ou no **Chrome** e escolha essa mesma pasta quando for pedido.

Na primeira vez, cadastre as oficinas na aba **Oficinas**.

O painel cria `alteracoes\` e `orcamentos\` (PDFs importados). **Não apague, edite nem renomeie esses arquivos**: eles são os dados do painel.

Em `alteracoes\` há um arquivo por pessoa, por computador e por mês (por exemplo, `2026-11_maria_c21b.json`). Arquivos antigos, de uma alteração cada, continuam valendo. Um arquivo danificado afeta o mês inteiro de uma pessoa: confirme que o backup da pasta guarda versões anteriores.

Se o painel disser que o arquivo do mês está ilegível, aquele computador não grava mais nele: restaure a versão anterior pelo backup, com o mesmo nome, e confira no histórico o que precisa ser refeito.

## 📖 Uso

- O nome informado na entrada identifica quem alterou, mas não é uma senha. Quem controla o acesso é a permissão da pasta.
- Alterações de outras pessoas aparecem em até 30 segundos.
- Para abrir mais rápido, cada navegador guarda uma cópia local dos registros já lidos (inclusive placas e nomes). Limpar os dados do navegador apaga a cópia, nunca os arquivos da pasta.
- Se duas pessoas alterarem a mesma peça, vale a alteração mais recente; as duas ficam no histórico. Mantenha o relógio dos computadores correto.
- Não importe o mesmo orçamento em dois computadores ao mesmo tempo: o veículo pode ficar duplicado.
- Um veículo com todas as peças canceladas sai do quadro; busque a placa para reativar.
- "Concluir antes do fim" (acordo, perda total etc.) para de cobrar os prazos; o painel não avisa o fornecedor. "Reabrir veículo" desfaz.
- Se o aviso "registro não pôde ser lido" não sumir em alguns minutos, chame quem mantém o painel antes de mexer na pasta.
- Preços são por unidade (preço líquido do orçamento) e ficam visíveis a todos que acessam a pasta. Quando mudam, o anterior aparece cortado; podem ser corrigidos até depois de Concluído.
- Peça passada para a oficina para de contar prazo e fica só para consulta; "Passar para Associação" desfaz.
- Se um PDF não puder ser lido, o aviso diz a causa (senha, arquivo danificado ou não reconhecido) e termina com "Informe ao suporte: …", o erro real. Quem dá suporte precisa dessa linha.
- O PDF do orçamento pode ser escolhido em "+ Importar PDF" ou arrastado para o painel.
- Na conferência da cotação, "Mostrar só as que pedem atenção" esconde o resto; o rodapé mostra quantas linhas e que valor serão gravados.
- A **cotação de peças** (PDF) entra pelo mesmo caminho: o painel acha o veículo pela placa e mostra, para conferir, o preço e o fornecedor pintados de azul. Azul em "R$ UNIT." vale para o fornecedor escrito entre parênteses no nome; "OFICINA" escrito no nome passa a peça para a oficina. Linha amarela é uma observação sobre a peça: o texto fica salvo nela (aparece abaixo do nome e pode ser mudado em "Editar") e não muda o fornecimento. O preço vindo da cotação não é substituído por um orçamento do Cilia importado depois.
- No painel, importar, buscar, filtrar e os contadores de prazo ficam no cabeçalho. Com as cinco colunas lado a lado, elas ocupam o resto da tela e rolam sozinhas.
- A aba **Análise** mostra, por fornecedor, atraso médio, % de pedidos atrasados, custo e volume, mais um gráfico mensal e insights em frases. Considera só peças da Associação já pedidas, de veículos não encerrados; atraso em dias úteis. O período vai por mês, 90 dias, 12 meses ou tudo, pela data do pedido. Cada gráfico mostra os 5 primeiros fornecedores e "Mostrar todos" expande. Fornecedor com menos de 10 peças aparece como "poucos dados". Atualiza sozinha com o painel.
- Na aba Oficinas, clique no título de uma coluna para ordenar (crescente, decrescente, volta à ordem padrão), nas oficinas e nos feriados. Um campo busca oficina por nome, cidade, contato ou telefone.
- Na ficha do veículo, a barra de baixo seleciona peças por etapa e mostra as ações; o botão com o seu nome confirma.
- **Relatório (.xlsx)**, na ficha do veículo, traz todas as peças não canceladas, agrupadas por fornecedor. **Cobrança (.xlsx)**, no painel, traz as peças atrasadas de todos os veículos. Os dois ignoram busca e filtros da tela, valem para quem só observa e são salvos na pasta de downloads. Contêm placas, sinistros e preços: antes de enviar a cobrança a um fornecedor, apague os grupos dos outros.
- Para experimentar sem gravar nada: abra `painel.html?demo`.

## 🔄 Atualização

**Todos precisam atualizar ao mesmo tempo.** Um painel antigo aberto não lê os arquivos mensais e mostraria a situação sem as alterações novas.

1. Peça que todos fechem o painel.
2. Faça uma cópia da pasta do servidor.
3. Substitua `painel.html` e `app\`, sem tocar em `alteracoes\` e `orcamentos\`.
4. Todos abrem o painel de novo.

Depois que alguém gravar com a versão nova, voltar para a anterior esconde essas alterações.

## 🛠️ Desenvolvimento

Comece pela [arquitetura](docs/ARQUITETURA.md).

`npm test` (Node 24, sem dependências).

pdf.js 3.11.174 está copiado em `app\vendor\` (licença Apache-2.0). Essa versão tem a falha CVE-2024-4367: mantenha `isEvalSupported: false`.

## 🔒 Dados pessoais

Não envie a este repositório orçamentos, planilhas, PDFs ou dados do painel. Eles contêm nomes, placas e chassis. Testes devem usar dados fictícios.
