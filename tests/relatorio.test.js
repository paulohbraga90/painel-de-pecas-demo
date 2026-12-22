const test = require('node:test'), assert = require('node:assert');
const rel = require('../app/relatorio.js');
const xlsx = require('../app/xlsx.js');
const { aplicarEventos } = require('../app/estado.js');

const HOJE = '2026-11-28'; // sábado
let n = 0;
const ev = (tipo, dados, extra = {}) => ({ v: 1, id: String(++n).padStart(4, '0'), quando: '2026-11-20T12:00:00Z', usuario: 'Ana', tipo, dados, antes: {}, ...extra });
const oficina = ev('oficina.salvar', { oficina: { id: 'o1', nome: 'Oficina Exemplo', ativa: true } });
const veiculo = (id, placa, pecas, extra = {}) => ev('veiculo.criar', {
  veiculo: { id, placa, sinistro: '2026-' + id, modelo: 'MODELO', tipo: 'carro', oficinaId: 'o1', pdf: null, ...extra },
  pecas: pecas.map(([pid, fornecedor, campos = {}]) => ({ id: pid, nome: pid, quantidade: 1, codigo: pid, complemento: '', fornecedor, preco: 1000, ...campos })) });
const pedir = (ids, prazo) => ev('pecas.pedir', { pecaIds: ids, dataPedido: '2026-11-02', prazo });
const montar = (...eventos) => aplicarEventos([oficina, ...eventos]);
const nomes = grupos => grupos.map(g => g.nome);
const ids = grupo => grupo.itens.map(i => i.peca.id);
const valores = planilha => planilha.linhas.flatMap(l => l.celulas.filter(Boolean).map(c => c.valor));

test('ordem dos grupos: atrasados pelo maior atraso, demais, sem fornecedor, oficina', () => {
  const s = montar(veiculo('v1', 'AAA0A00', [['a', 'Pouco'], ['b', 'Muito'], ['c', 'Zeta'], ['d', 'Beta'], ['e', ''],
    ['f', '', { fornecimento: 'oficina' }]]), pedir(['a'], '2026-11-26'), pedir(['b'], '2026-11-10'));
  assert.deepEqual(nomes(rel.dadosVeiculo(s, 'v1', HOJE, []).grupos),
    ['Muito', 'Pouco', 'Beta', 'Zeta', 'Sem fornecedor', 'Fornecidas pela oficina']);
});

test('sem fornecedor atrasado entra na ordem dos atrasados', () => {
  const s = montar(veiculo('v1', 'AAA0A00', [['a', 'Pouco'], ['b', ''], ['c', 'Beta']]), pedir(['a'], '2026-11-26'), pedir(['b'], '2026-11-10'));
  assert.deepEqual(nomes(rel.dadosCobranca(s, HOJE, []).grupos), ['Sem fornecedor', 'Pouco']);
});

test('empate: mais atrasadas primeiro, depois nome', () => {
  const s = montar(veiculo('v1', 'AAA0A00', [['a', 'Beta'], ['b', 'Zeta'], ['c', 'Zeta'], ['d', 'Alfa']]), pedir(['a', 'b', 'c', 'd'], '2026-11-24'));
  assert.deepEqual(nomes(rel.dadosCobranca(s, HOJE, []).grupos), ['Zeta', 'Alfa', 'Beta']);
});

test('dentro do grupo: atrasadas primeiro, maior atraso primeiro, depois nome', () => {
  const s = montar(veiculo('v1', 'AAA0A00', [['a', 'F'], ['b', 'F'], ['c', 'F'], ['d', 'F']]),
    pedir(['c'], '2026-11-27'), pedir(['d'], '2026-11-10'));
  assert.deepEqual(ids(rel.dadosVeiculo(s, 'v1', HOJE, []).grupos[0]), ['d', 'c', 'a', 'b']);
});

test('mesmo fornecedor escrito diferente é um grupo', () => {
  const s = montar(veiculo('v1', 'AAA0A00', [['a', 'Peças Ltda '], ['b', 'PECAS LTDA'], ['c', 'Peças']]), pedir(['a', 'b', 'c'], '2026-11-24'));
  const grupos = rel.dadosCobranca(s, HOJE, []).grupos;
  assert.deepEqual(nomes(grupos), ['Peças Ltda', 'Peças']);
  assert.equal(grupos[0].itens.length, 2);
});

test('atraso de 0 dias úteis entra na cobrança', () => {
  const s = montar(veiculo('v1', 'AAA0A00', [['a', 'F']]), pedir(['a'], '2026-11-27'));
  const dados = rel.dadosCobranca(s, HOJE, []);
  assert.deepEqual([dados.resumo.pecas, dados.grupos[0].itens[0].atraso], [1, 0]);
  assert.ok(valores(rel.planilhaCobranca(dados, { usuario: 'Ana', hoje: HOJE })).includes('Atrasada desde 27/11/2026'));
});

test('oficina, cancelada, entregue, sem pedido e veículo encerrado não entram na cobrança', () => {
  const s = montar(
    veiculo('v1', 'AAA0A00', [['of', 'F'], ['can', 'F'], ['ent', 'F'], ['sem', 'F'], ['ok', 'F']]),
    veiculo('v2', 'BBB0B00', [['enc', 'F']]),
    pedir(['of', 'can', 'ent', 'ok', 'enc'], '2026-11-10'),
    ev('pecas.fornecimento', { pecaIds: ['of'], destino: 'oficina' }, { motivo: 'm' }),
    ev('pecas.cancelar', { pecaIds: ['can'] }, { motivo: 'm' }),
    ev('pecas.entregar', { pecaIds: ['ent'], data: '2026-11-20' }),
    ev('veiculo.encerrar', { veiculoId: 'v2', categoria: 'acordo' }));
  const dados = rel.dadosCobranca(s, HOJE, []);
  assert.deepEqual(dados.grupos.flatMap(ids), ['ok']);
  assert.deepEqual(dados.resumo, { pecas: 1, veiculos: 1, fornecedores: 1, valor: 1000 });
});

test('vence hoje não é atraso', () => {
  const s = montar(veiculo('v1', 'AAA0A00', [['a', 'F']]), pedir(['a'], HOJE));
  assert.equal(rel.dadosCobranca(s, HOJE, []).resumo.pecas, 0);
});

test('subtotal usa quantidade e conta sem preço', () => {
  const s = montar(veiculo('v1', 'AAA0A00', [['a', 'F', { quantidade: 4, preco: 1250 }], ['b', 'F', { preco: null }]]), pedir(['a', 'b'], '2026-11-24'));
  const [g] = rel.dadosCobranca(s, HOJE, []).grupos;
  assert.deepEqual([g.subtotal, g.semPreco, g.atrasadas], [5000, 1, 2]);
  const textos = valores(rel.planilhaCobranca(rel.dadosCobranca(s, HOJE, []), { usuario: 'Ana', hoje: HOJE }));
  assert.ok(textos.includes('F · 2 atrasadas · 1 sem preço fora do subtotal'));
  assert.ok(textos.includes(50) && textos.includes(12.5));
});

test('relatório do veículo traz todas menos canceladas, e totais batem', () => {
  const s = montar(veiculo('v1', 'AAA0A00',
    [['a', 'F', { quantidade: 2 }], ['b', 'F'], ['c', 'F'], ['of', '', { fornecimento: 'oficina', preco: 500 }]],
    { pecasOficina: [{ nome: 'Antiga', quantidade: 1, preco: 200 }] }),
  pedir(['a', 'b', 'c'], '2026-11-24'), ev('pecas.entregar', { pecaIds: ['b'], data: '2026-11-20' }),
  ev('pecas.cancelar', { pecaIds: ['c'] }, { motivo: 'm' }));
  const dados = rel.dadosVeiculo(s, 'v1', HOJE, []);
  assert.deepEqual(dados.grupos.flatMap(g => g.itens.map(i => i.peca.nome)), ['a', 'b', 'Antiga', 'of']);
  assert.deepEqual(dados.resumo, { total: 3700, associacao: 3000, aguardando: 1, atrasadas: 1 });
});

test('observação aparece abaixo do nome e aumenta a linha', () => {
  const s = montar(veiculo('v1', 'AAA0A00', [['a', 'F', { complemento: 'LD', observacao: 'com grade' }]]));
  const linha = rel.planilhaVeiculo(rel.dadosVeiculo(s, 'v1', HOJE, []), { usuario: 'Ana', hoje: HOJE }).linhas
    .find(l => String(l.celulas[0]?.valor).startsWith('a\n'));
  assert.equal(linha.celulas[0].valor, 'a\nLD\nObservação: com grade');
  assert.ok(linha.altura >= 42);
});

test('veículo encerrado não mostra atraso e informa o encerramento na faixa', () => {
  const s = montar(veiculo('v1', 'AAA0A00', [['a', 'F']]), pedir(['a'], '2026-11-10'),
    ev('veiculo.encerrar', { veiculoId: 'v1', categoria: 'perdaTotal' }));
  const dados = rel.dadosVeiculo(s, 'v1', HOJE, []);
  assert.equal(dados.resumo.atrasadas, 0);
  const textos = valores(rel.planilhaVeiculo(dados, { usuario: 'Ana', hoje: HOJE })).map(String);
  assert.ok(textos.some(t => t.includes('Encerrado antes do fim em 20/11/2026: Perda total')));
  assert.ok(textos.includes('Pedida, não entregue'));
  assert.ok(!textos.some(t => t.startsWith('Atrasada')));
});

test('planilhas passam por xlsx.gerar sem erro e sem NaN', () => {
  const s = montar(veiculo('v1', 'AAA0A00', [['a', '=F', { preco: null }]], { oficinaId: 'sumiu' }), pedir(['a'], '2026-11-10'));
  const opcoes = { usuario: 'Ana', hoje: HOJE };
  for (const p of [rel.planilhaVeiculo(rel.dadosVeiculo(s, 'v1', HOJE, []), opcoes), rel.planilhaCobranca(rel.dadosCobranca(s, HOJE, []), opcoes)]) {
    const texto = Buffer.from(xlsx.gerar(p)).toString('utf8');
    assert.ok(!texto.includes('NaN') && !texto.includes('undefined'));
    assert.ok(valores(p).some(v => String(v).includes('Oficina não encontrada')));
    assert.equal(p.linhas[p.repetirLinha - 1].celulas[0].estilo, 'cabecalho');
    assert.equal(p.imagem.png[1], 80); // "P" de PNG
  }
});

test('nomes dos arquivos', () => {
  assert.equal(rel.nomeVeiculo('ABC1D23', HOJE), 'relatorio-ABC1D23-2026-11-28.xlsx');
  assert.equal(rel.nomeVeiculo('a/b:c', HOJE), 'relatorio-ABC-2026-11-28.xlsx');
  assert.equal(rel.nomeCobranca(HOJE), 'cobranca-fornecedores-2026-11-28.xlsx');
});

test('título de grupo longo quebra em vez de ser cortado', () => {
  const longo = 'Distribuidora Modelo de Peças Automotivas Ltda';
  const s = montar(veiculo('v1', 'AAA0A00', [['a', longo, { preco: null }], ['b', 'F']]), pedir(['a', 'b'], '2026-11-10'));
  const linhas = rel.planilhaVeiculo(rel.dadosVeiculo(s, 'v1', HOJE, []), { usuario: 'Ana', hoje: HOJE }).linhas;
  const grupo = nome => linhas.find(l => String(l.celulas[0]?.valor).startsWith(nome));
  assert.ok(grupo(longo).altura >= 30);
  assert.equal(grupo('F ·').altura, 20);
});

test('espaço duplo ou especial no meio do fornecedor não separa o grupo', () => {
  const s = montar(veiculo('v1', 'AAA0A00', [['a', 'Loja X'], ['b', 'LOJA  X'], ['c', 'Loja X']]), pedir(['a', 'b', 'c'], '2026-11-24'));
  const dados = rel.dadosCobranca(s, HOJE, []);
  assert.deepEqual([nomes(dados.grupos), dados.resumo.fornecedores], [['Loja X'], 1]);
});
