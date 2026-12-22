# Arquitetura

Guia para quem vai mexer no código. O comportamento esperado está descrito no [README](../README.md).

## Em uma frase

Não há servidor nem banco de dados: o painel é um HTML estático numa pasta compartilhada, e o "backend" é a reaplicação de eventos JSON, um por ação confirmada.

```
<pasta do servidor>\
  painel.html          aberto por file:// no Edge ou Chrome
  app\                 código
  alteracoes\          eventos, em arquivos mensais por computador (os dados do painel)
  orcamentos\          cópia dos PDFs importados (orçamentos e cotações)
```

## Por que assim

A empresa só dispõe de uma pasta de rede, sem programa rodando e sem instalação nos computadores. Cada computador gravar só no próprio arquivo evita que duas pessoas se sobrescrevam, e os eventos já produzem o histórico. Trocar isso por um servidor muda a premissa do projeto: decidam antes de codificar.

## Arquivos

| Arquivo | Responsabilidade | Roda no Node |
|---|---|---|
| `app/dias.js` | datas e dias úteis | sim |
| `app/dinheiro.js` | valores em centavos e totais | sim |
| `app/estado.js` | reaplicação dos eventos | sim |
| `app/regras.js` | validação, prazos, quadro, filtros | sim |
| `app/historico.js` | eventos em linhas legíveis | sim |
| `app/indicadores.js` | cálculos da aba Análise: atraso, % por fornecedor, meses e insights | sim |
| `app/xlsx.js` | gera o arquivo .xlsx (zip e XML), sem dependências | sim |
| `app/relatorio.js` | dados e desenho do relatório do veículo e da cobrança | sim |
| `app/marca/logo-relatorio.js` | `logo-branca.png` embutida; gerar de novo se a imagem mudar (um teste cobra) | sim |
| `app/orcamento.js` | leitura do PDF do Cilia | sim |
| `app/cotacao.js` | leitura da cotação de peças (texto e células pintadas), casamento com as peças e plano de alteração | sim |
| `app/pasta.js` | leitura e gravação na pasta, cópia local | sim (IndexedDB só no navegador) |
| `app/pasta-falsa.js` | pasta em memória (testes e demonstração) | sim |
| `app/app.js` | abertura, identificação, gravação, tema | não |
| `app/ui-*.js` | telas (`ui-acoes.js`: ações sobre veículo e peças, antes de `ui-detalhe.js`) | não |
| `app/demo.js` | dados fictícios de `painel.html?demo` | não |

Os scripts são clássicos (módulos ES não carregam por `file://`). Cada arquivo de lógica publica `globalThis.Painel.<nome>` e `module.exports`. **A ordem dos `<script>` em `painel.html` importa:** `dias`, `dinheiro`, `estado`, `regras` e depois quem depende deles (`orcamento` antes de `cotacao`).

## Caminho de uma ação

1. A tela chama `app.salvar(tipo, dados, { motivo, resumo, verbo, confirmado, antesDeGravar })`.
2. Os eventos são relidos e `regras.validarAcao` confere a ação contra a situação atual.
3. A confirmação em nome da pessoa vem de um dos dois jeitos: o próprio formulário, cujo botão já traz o verbo e o nome (`confirmado: true`, usado nas ações da ficha); ou a janela "Confirmar alteração", com o `resumo`, e nesse caso relê-se e valida-se de novo.
4. `regras.capturarAntes` guarda os valores que serão substituídos.
5. `pasta.gravarEvento` acrescenta o evento ao arquivo mensal e relê para confirmar. Só então a ação conta como salva.
6. `estado.aplicarEventos` recalcula tudo e a tela é redesenhada.

Enquanto uma gravação não termina, outra é ignorada (`regras.semRepetir`).

## Formato do evento

```json
{
  "v": 1,
  "id": "uuid",
  "quando": "2026-11-20T12:08:00.000Z",
  "ordem": "2026-11-20T12:08:00.000Z",
  "usuario": "Nome informado",
  "tipo": "pecas.pedir",
  "dados": {},
  "antes": {},
  "motivo": "quando a ação exige"
}
```

### Arquivo mensal

`alteracoes\AAAA-MM_<usuario simplificado>_<código do computador>.json` (`pasta.nomeArquivoMensal`), com o mês local da gravação:

```json
{ "v": 2, "eventos": [ /* eventos no formato acima */ ] }
```

- O código do computador (4 hexadecimais) fica no `localStorage`; limpar o navegador gera outro código e um arquivo novo.
- A gravação lê o arquivo inteiro, acrescenta o evento, grava e relê. Um arquivo que este painel já leu com registros e aparece vazio ou sumido não é recriado. `navigator.locks` impede duas abas ao mesmo tempo.
- Os outros computadores releem um mensal quando tamanho ou data mudam. Eventos repetidos contam uma vez (por `id`).
- Formato antigo, ainda lido: um evento por arquivo, `<quando sem separadores>_<usuario>_<id>.json` (`pasta.nomeArquivo`).

Há um exemplo de cada tipo em [`exemplos/eventos`](exemplos/eventos), todos fictícios.

## Tipos de evento

| Tipo | `dados` | Efeito |
|---|---|---|
| `oficina.salvar` | `{oficina}` (`id` e campos alterados) | cria ou mescla |
| `feriado.salvar` | `{feriado}` (`data` e campos) | cria ou mescla |
| `veiculo.criar` | `{veiculo, pecas}` | peças entram `aguardando` |
| `veiculo.editar` | `{veiculoId, campos}` | mescla |
| `veiculo.encerrar` | `{veiculoId, categoria}` e motivo | encerra; peças não mudam |
| `veiculo.reabrir` | `{veiculoId}` e motivo | desfaz o encerramento |
| `orcamento.complementar` | `{veiculoId, base, pecas, pecasOficina?, trocaram?, atualizacoes?, removidas?}` | peças novas, preços e fornecimento do orçamento, alerta de fornecimento; `removidas` (da oficina) viram `cancelada`. `atualizacoes`: `[{pecaId, campos}]` com `preco`, `precoOrcamento`, `noOrcamento`, `fornecimento` |
| `pecas.adicionar` | `{veiculoId, pecas}` | inclui peças |
| `peca.editar` | `{pecaId, campos}` | mescla; ao trocar o `preco`, o anterior vai para `precoAnterior` |
| `pecas.fornecimento` | `{pecaIds, destino, prazo?}` e motivo | `associacao` ou `oficina`, só antes da entrega; a situação não muda |
| `pecas.fornecedor` | `{pecaIds, fornecedor}` | define o fornecedor; vazio apaga |
| `cotacao.aplicar` | `{veiculoId, base, itens, oficina, novas}` | cotação conferida: `itens` (`{pecaId, de, preco?, fornecedor?, observacao?}`) gravam preço, fornecedor e a observação das linhas amarelas; `oficina` passa peças para a oficina (com motivo); `novas` são incluídas. Preço marcado como da cotação não é substituído pelo orçamento do Cilia |
| `pecas.congelar` | `{pecaIds}` e motivo | `congelada` |
| `pecas.descongelar` | `{pecaIds}` | `aguardando` |
| `pecas.pedir` | `{pecaIds, dataPedido, prazo}` | `pedida` |
| `pecas.datas` | `{pecaIds, campos}` | corrige datas válidas para a etapa |
| `pecas.entregar` | `{pecaIds, data}` | `entregue` |
| `pecas.enviarNF` | `{pecaIds}` | `nfPendente` |
| `pecas.nf` | `{pecaIds, data}` | `nf` |
| `pecas.voltar` | `{itens: [{pecaId, destino}]}` e motivo | volta uma etapa |
| `pecas.cancelar` | `{pecaIds}` e motivo | `cancelada` |
| `pecas.reativar` | `{pecaIds}` | `aguardando` |
| `pecas.prazo` | `{pecaIds, prazo}` | antigo: ainda é lido, não é mais gravado |

Situação da peça: `aguardando` ⇄ `congelada`; `aguardando` → `pedida` → `entregue` → `nfPendente` → `nf`; qualquer uma → `cancelada`. "Atrasada", "vence hoje" e "no prazo" não são gravadas: `regras.situacao` calcula a cada exibição.

Campos de peça com efeito próprio: `fornecedor`, `observacao` (particularidade vinda de linha amarela da cotação ou digitada), `precoDeCotacao` (preço vindo da cotação: o orçamento do Cilia anota o dele e não substitui; edição manual desliga), `orig` (código e nome como vieram do PDF, usados para reconhecer a peça), `manual` (incluída à mão), `agoraOficina` (conferir fornecimento), `mantida` (decisão de manter na Associação), `fornecimento` (ausente é `associacao`), `fornecimentoManual` (trocado pelo usuário) e `fornecimentoEm` (data da troca), `noOrcamento` e `precoOrcamento` (como constava no último PDF) e `preco`/`precoAnterior` (centavos por unidade).

Peça com fornecimento `oficina` é somente consulta: não entra em colunas, contadores nem na conclusão, e os demais eventos sobre ela viram aviso.

## Ordem de reaplicação

1. `oficina.salvar`, `feriado.salvar`, `veiculo.criar` e `pecas.adicionar` primeiro; depois o restante.
2. Em cada grupo, por `ordem` (ou `quando`) e depois `id`.
3. `ordem` é sempre maior que a dos eventos que o autor já tinha lido (`estado.proximaOrdem`), mesmo com o relógio atrasado. `quando` serve para exibir datas.
4. Em conflito simultâneo, vence o posterior. Veículo encerrado não recebe alterações, e datas só valem para peças na etapa correspondente.
5. Evento inválido, de versão nova ou inaplicável vira aviso na tela; nunca interrompe a leitura.

## Regras que não podem ser quebradas

- Nunca alterar nem apagar um evento. Correção é um evento novo.
- Cada computador só regrava o próprio arquivo mensal, e só acrescentando. Arquivo ilegível nunca é substituído.
- Mudança incompatível no formato exige tratar `v`: painéis antigos abertos ignoram o que não conhecem e pedem atualização.
- Eventos antigos precisam continuar sendo lidos.
- Só aparece como salvo o que foi gravado.
- Texto vindo de PDF, evento ou usuário entra no DOM por `textContent` (função `el`), nunca por `innerHTML`.
- pdf.js sempre com `isEvalSupported: false` (CVE-2024-4367 na versão 3.11.174).
- Datas sem hora são strings `AAAA-MM-DD` locais.
- Sem rede em uso, sem build e sem dependências.

## Como criar um tipo de evento

1. Escreva o teste em `tests/estado.test.js` e veja falhar.
2. `estado.js`: o efeito em `efeitos` (e em `CRIACOES`, se criar algo).
3. `regras.js`: `validarAcao` e `capturarAntes`.
4. `historico.js`: descrição e valores de antes e depois.
5. A tela que chama `app.salvar`.
6. Um exemplo em `docs/exemplos/eventos` e a linha na tabela acima (`tests/exemplos.test.js` cobra os dois).

## Limites conhecidos

- O nome informado identifica, não autentica. O controle real é a permissão da pasta.
- Duas gravações quase simultâneas ainda podem duplicar um veículo ou peças.
- Se duas pessoas editam o mesmo preço ou dado com janelas abertas, vale a última gravação, sem aviso. Mudanças de etapa incompatíveis são recusadas.
- Cada computador lê todos os eventos na primeira abertura; depois, só os novos (cópia em IndexedDB, que guarda placas e nomes). Os arquivos soltos antigos não são consolidados, e o tempo na rede não foi medido com muitos registros.
- Um arquivo mensal é regravado por inteiro a cada ação; se danificar, perde-se da tela o mês daquele computador até restaurar o backup.
- Dois perfis ou computadores com o mesmo código e o mesmo nome gravando juntos poderiam sobrescrever um ao outro (código de 4 hexadecimais, sorteado).
- As telas não têm testes automáticos.
- A leitura de PDF foi conferida apenas com orçamentos do Cilia e cotações em um modelo específico. Não há exemplo real de cotação com "OFICINA" escrito, quantidade maior que 1 ou duas páginas; mudança no modelo da planilha pode impedir a leitura.
