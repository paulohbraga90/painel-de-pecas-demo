const test = require('node:test'), assert = require('node:assert');
const ind = require('../app/indicadores.js');
const { aplicarEventos } = require('../app/estado.js');

const HOJE = '2026-12-03'; // quinta-feira
let n = 0;
const ev = (tipo, dados, extra = {}) => ({ v: 1, id: String(++n).padStart(5, '0'), quando: '2026-11-20T12:00:00Z', usuario: 'Ana', tipo, dados, antes: {}, ...extra });
const oficina = ev('oficina.salvar', { oficina: { id: 'o1', nome: 'Oficina Exemplo', ativa: true } });
// pecas: [id, fornecedor, campos]
const veiculo = (id, pecas, extra = {}) => ev('veiculo.criar', {
  veiculo: { id, placa: 'AAA0A00', sinistro: `S${id}`, modelo: 'MODELO', tipo: 'carro', oficinaId: 'o1', pdf: null, ...extra },
  pecas: pecas.map(([pid, fornecedor, campos = {}]) => ({ id: pid, nome: pid, quantidade: 1, codigo: pid, complemento: '', fornecedor, preco: 1000, ...campos })) });
const pedir = (ids, dataPedido, prazo) => ev('pecas.pedir', { pecaIds: ids, dataPedido, prazo });
const entregar = (ids, data) => ev('pecas.entregar', { pecaIds: ids, data });
const montar = (...eventos) => aplicarEventos([oficina, ...eventos]);
const calc = (estado, periodo = 'tudo') => ind.calcular(estado, HOJE, [], periodo);
const porNome = analise => Object.fromEntries(analise.fornecedores.map(f => [f.nome, f]));
const semNaN = valor => { for (const v of Object.values(valor ?? {})) { if (typeof v === 'number') assert.ok(!Number.isNaN(v)); else if (v && typeof v === 'object') semNaN(v); } };

test('atrasada: entregue depois do prazo e aberta vencida; no prazo e vence hoje não', () => {
  const s = montar(veiculo('v1', [['a', 'F'], ['b', 'F'], ['c', 'F'], ['d', 'F'], ['e', 'F']]),
    pedir(['a'], '2026-11-10', '2026-11-20'), entregar(['a'], '2026-11-25'),   // entregue atrasada: 3 dias úteis
    pedir(['b'], '2026-11-10', '2026-11-30'),                                   // aberta vencida: 3 dias úteis
    pedir(['c'], '2026-11-10', '2026-11-20'), entregar(['c'], '2026-11-18'),   // no prazo
    pedir(['d'], '2026-11-10', HOJE));                                          // vence hoje; e nunca foi pedida
  const f = porNome(calc(s)).F;
  assert.deepEqual([f.pedidas, f.atrasadas, f.entreguesAtrasadas, f.abertasAtrasadas, f.noPrazo], [4, 2, 1, 1, 2]);
  assert.deepEqual([f.atrasoMedio, f.percentual], [3, 0.5]);
  assert.deepEqual([calc(s).resumo.valorEmAtraso, calc(s).resumo.abertasAtrasadas], [1000, 1]);
});

test('entrega no sábado para prazo de sexta é atrasada com atraso 0', () => {
  const s = montar(veiculo('v1', [['a', 'G']]), pedir(['a'], '2026-11-20', '2026-11-27'), entregar(['a'], '2026-11-28'));
  const g = porNome(calc(s)).G;
  assert.deepEqual([g.atrasadas, g.atrasoMedio], [1, 0]);
});

test('só entram pedidas da Associação, de veículo aberto e não canceladas', () => {
  const s = montar(veiculo('v1', [['ok', 'F'], ['of', 'F', { fornecimento: 'oficina' }], ['can', 'F'], ['nova', 'F']]),
    veiculo('v2', [['enc', 'F']]),
    pedir(['ok', 'of', 'can', 'enc'], '2026-11-10', '2026-11-30'),
    ev('pecas.cancelar', { pecaIds: ['can'] }, { motivo: 'm' }),
    ev('veiculo.encerrar', { veiculoId: 'v2', categoria: 'acordo' }));
  assert.equal(calc(s).resumo.pedidas, 1);
});

test('fornecedor com caixa, acento e espaço diferentes é uma linha', () => {
  const s = montar(veiculo('v1', [['a', 'Loja  X '], ['b', 'LOJA X'], ['c', 'Lója x']]), pedir(['a', 'b', 'c'], '2026-11-10', '2026-12-30'));
  const { fornecedores } = calc(s);
  assert.equal(fornecedores.length, 1);
  assert.deepEqual([fornecedores[0].nome, fornecedores[0].pedidas, fornecedores[0].semFornecedor], ['Loja X', 3, false]);
});

test('peça sem fornecedor forma o grupo "Sem fornecedor"', () => {
  const s = montar(veiculo('v1', [['a', ''], ['b', '  ']]), pedir(['a', 'b'], '2026-11-10', '2026-12-30'));
  const [g] = calc(s).fornecedores;
  assert.deepEqual([g.nome, g.semFornecedor, g.pedidas], ['Sem fornecedor', true, 2]);
});

test('resumo bate com a soma dos fornecedores', () => {
  const s = montar(veiculo('v1', [['a', 'F'], ['b', 'G'], ['c', '']]), pedir(['a', 'b', 'c'], '2026-11-10', '2026-11-30'), entregar(['a'], '2026-11-25'));
  const { resumo, fornecedores } = calc(s);
  assert.equal(resumo.pedidas, fornecedores.reduce((t, f) => t + f.pedidas, 0));
  assert.equal(resumo.atrasadas, fornecedores.reduce((t, f) => t + f.atrasadas, 0));
  assert.equal(resumo.percentual, resumo.atrasadas / resumo.pedidas);
});

test('atraso médio é só das atrasadas; sem atrasadas é null', () => {
  const s = montar(veiculo('v1', [['a', 'F']]), pedir(['a'], '2026-11-10', '2026-11-20'), entregar(['a'], '2026-11-18'));
  const { resumo, fornecedores } = calc(s);
  assert.deepEqual([resumo.atrasoMedio, fornecedores[0].atrasoMedio, resumo.percentual], [null, null, 0]);
});

test('valor usa quantidade e peça sem preço é contada à parte', () => {
  const s = montar(veiculo('v1', [['a', 'F', { quantidade: 4, preco: 1250 }], ['b', 'F', { preco: null }], ['c', 'F', { preco: 1000 }]]),
    pedir(['a', 'b', 'c'], '2026-11-10', '2026-11-30'));
  const f = porNome(calc(s)).F;
  assert.deepEqual([f.valor, f.semPreco, f.pedidas, f.valorPorPeca], [6000, 1, 3, 3000]);
  assert.deepEqual([calc(s).resumo.valorEmAtraso, calc(s).resumo.abertasSemPreco], [6000, 1]);
});

test('prazo médio de entrega usa pedido até entrega em dias úteis', () => {
  const s = montar(veiculo('v1', [['a', 'F'], ['b', 'F']]), pedir(['a', 'b'], '2026-11-03', '2026-12-30'),
    entregar(['a'], '2026-11-06'), entregar(['b'], '2026-11-10'));
  assert.equal(calc(s).resumo.prazoMedioEntrega, 4); // 3 e 5 dias úteis
});

test('períodos ult12, ult90, mês e tudo filtram pela data do pedido', () => {
  const s = montar(veiculo('v1', [['r', 'F'], ['t', 'F'], ['a', 'F'], ['m', 'F']]),
    pedir(['r'], '2026-12-01', '2027-01-31'), pedir(['t'], '2026-09-01', '2027-01-31'),
    pedir(['a'], '2025-12-02', '2027-01-31'), pedir(['m'], '2026-01-15', '2027-01-31'));
  const pedidas = periodo => calc(s, periodo).resumo.pedidas;
  assert.deepEqual([pedidas('tudo'), pedidas('ult12'), pedidas('ult90'), pedidas('2026-09'), pedidas('2026-10')], [4, 3, 1, 1, 0]);
});

test('sem peças: tudo zerado, percentuais null e sem NaN', () => {
  const vazio = calc(montar());
  assert.deepEqual(vazio.resumo, { pedidas: 0, atrasadas: 0, percentual: null, atrasoMedio: null, valorEmAtraso: 0,
    abertasAtrasadas: 0, abertasSemPreco: 0, prazoMedioEntrega: null });
  assert.deepEqual(vazio.fornecedores, []);
  const semPreco = calc(montar(veiculo('v1', [['a', 'F', { preco: null }]]), pedir(['a'], '2026-11-10', '2026-11-30')));
  semNaN(semPreco);
  assert.deepEqual([semPreco.fornecedores[0].valor, semPreco.fornecedores[0].valorPorPeca], [0, null]);
});

test('poucosDados abaixo de 10 peças', () => {
  const ids = n => Array.from({ length: n }, (_, i) => [`p${n}-${i}`, `F${n}`]);
  const nove = ids(9), dez = ids(10);
  const s = montar(veiculo('v1', [...nove, ...dez]), pedir([...nove, ...dez].map(p => p[0]), '2026-11-10', '2026-12-30'));
  const f = porNome(calc(s));
  assert.deepEqual([f.F9.poucosDados, f.F10.poucosDados], [true, false]);
});

// --- Task 3: meses, ordenação, corte e insights ---
let lotes = 0;
// Um veículo novo com `quantidade` peças do fornecedor, todas pedidas na mesma data e prazo.
const lote = (fornecedor, quantidade, dataPedido, prazo, extra = {}) => {
  const id = `lote${++lotes}`;
  const pecas = Array.from({ length: quantidade }, (_, i) => [`${id}-${i}`, fornecedor, extra]);
  return [veiculo(id, pecas), pedir(pecas.map(p => p[0]), dataPedido, prazo)];
};
const doLote = (...grupos) => montar(...grupos.flat());
const ATRASADO = '2026-11-20', NO_PRAZO = '2027-01-31';
const textos = analise => analise.insights.map(i => i.texto);

test('meses: 12 colunas até o mês de hoje, com a virada de ano', () => {
  const s = doLote(lote('F', 3, '2026-12-10', '2026-12-20'), lote('F', 1, '2027-01-05', NO_PRAZO));
  const { meses } = ind.calcular(s, '2027-01-15', [], 'tudo');
  assert.equal(meses.length, 12);
  assert.deepEqual([meses[0].mes, meses[0].rotulo, meses[11].mes, meses[11].rotulo, meses[10].rotulo], ['2026-02', 'Fev', '2027-01', 'Jan', 'Dez']);
  assert.deepEqual([meses[10].pedidas, meses[10].atrasadas, meses[10].percentual], [3, 3, 1]);
  assert.deepEqual([meses[11].pedidas, meses[11].atrasadas, meses[11].percentual], [1, 0, 0]);
});

test('mês sem pedidos tem percentual null', () => {
  const s = doLote(lote('F', 1, '2026-12-10', NO_PRAZO));
  const [primeiro] = calc(s).meses;
  assert.deepEqual([primeiro.pedidas, primeiro.percentual], [0, null]);
});

test('mesesDisponiveis: só meses com pedidos, recentes primeiro, até 24', () => {
  const poucos = doLote(lote('F', 1, '2026-10-10', NO_PRAZO), lote('F', 1, '2026-12-01', NO_PRAZO), lote('F', 1, '2026-12-02', NO_PRAZO));
  assert.deepEqual(calc(poucos).mesesDisponiveis, ['2026-12', '2026-10']);
  const muitos = doLote(...Array.from({ length: 30 }, (_, i) => lote('F', 1, new Date(Date.UTC(2026, 11 - i, 10)).toISOString().slice(0, 10), NO_PRAZO)));
  const lista = calc(muitos).mesesDisponiveis;
  assert.deepEqual([lista.length, lista[0], lista[23]], [24, '2026-12', '2025-01']);
});

test('os meses não mudam com o período escolhido', () => {
  const s = doLote(lote('F', 2, '2026-09-10', ATRASADO), lote('F', 1, '2026-12-01', NO_PRAZO));
  assert.deepEqual(calc(s, 'ult90').meses, calc(s, 'tudo').meses);
  assert.deepEqual(calc(s, '2026-09').meses, calc(s, 'tudo').meses);
});

test('ordenar: por atraso, percentual e valor, com empate por nome e vazios no fim', () => {
  const lista = [{ nome: 'B', atrasoMedio: 2, percentual: 0.5, valor: 100 }, { nome: 'A', atrasoMedio: 2, percentual: 0.5, valor: 300 },
    { nome: 'C', atrasoMedio: null, percentual: null, valor: 200 }, { nome: 'D', atrasoMedio: 5, percentual: 0.9, valor: 0 }];
  const nomes = criterio => ind.ordenar(lista, criterio).map(f => f.nome);
  assert.deepEqual(nomes('atraso'), ['D', 'A', 'B', 'C']);
  assert.deepEqual(nomes('percentual'), ['D', 'A', 'B', 'C']);
  assert.deepEqual(nomes('valor'), ['A', 'C', 'B', 'D']);
  assert.equal(lista[0].nome, 'B'); // não altera a lista original
});

test('topo: 5 primeiros, e sem restantes quando são 5 ou menos ou quando expandido', () => {
  const seis = ['a', 'b', 'c', 'd', 'e', 'f'];
  assert.deepEqual(ind.topo(seis, false), { itens: ['a', 'b', 'c', 'd', 'e'], restantes: 1 });
  assert.deepEqual(ind.topo(seis, true), { itens: seis, restantes: 0 });
  assert.deepEqual(ind.topo(seis.slice(0, 5), false), { itens: seis.slice(0, 5), restantes: 0 });
  assert.deepEqual(ind.topo(seis.slice(0, 3), false), { itens: seis.slice(0, 3), restantes: 0 });
});

test('insight de concentração cita o fornecedor, as peças e as participações', () => {
  const s = doLote(lote('F1', 10, '2026-11-10', ATRASADO), lote('F1', 2, '2026-11-10', NO_PRAZO), lote('F2', 28, '2026-11-10', NO_PRAZO));
  const t = textos(calc(s));
  assert.ok(t.some(x => x.includes('F1 responde por 100% das peças atrasadas (10 de 10), com 30% dos pedidos')), t.join('|'));
});

test('"Sem fornecedor" não entra no insight de concentração', () => {
  const s = doLote(lote('', 12, '2026-11-10', ATRASADO), lote('F', 12, '2026-11-10', NO_PRAZO));
  assert.ok(!textos(calc(s)).some(x => x.includes('responde por')));
});

test('insight de tendência exige 10 peças por mês e 5 pontos de diferença', () => {
  const mes = (outubro, novembro) => doLote(lote('F', outubro[0], '2026-10-10', NO_PRAZO), lote('F', outubro[1], '2026-10-10', ATRASADO),
    lote('F', novembro[0], '2026-11-10', NO_PRAZO), lote('F', novembro[1], '2026-11-10', ATRASADO));
  const tendencia = s => textos(calc(s)).filter(x => x.includes('taxa de atraso'));
  assert.ok(tendencia(mes([8, 2], [5, 5]))[0].includes('subiu de 20% para 50%'));
  assert.ok(tendencia(mes([5, 5], [8, 2]))[0].includes('caiu de 50% para 20%'));
  assert.deepEqual(tendencia(mes([8, 2], [8, 2])), []);   // mesma taxa
  assert.deepEqual(tendencia(mes([8, 2], [4, 5])), []);   // novembro tem só 9 peças
});

test('a tendência ignora o mês em andamento', () => {
  const fechados = [lote('F', 8, '2026-10-10', NO_PRAZO), lote('F', 2, '2026-10-10', ATRASADO), lote('F', 5, '2026-11-10', NO_PRAZO), lote('F', 5, '2026-11-10', ATRASADO)];
  const comDezembro = doLote(...fechados, lote('F', 12, '2026-12-01', '2026-12-08')); // dezembro: tudo aberto e no prazo
  const t = textos(calc(comDezembro)).filter(x => x.includes('taxa de atraso'));
  assert.equal(t.length, 1);
  assert.ok(t[0].includes('subiu de 20% para 50% de Out para Nov'), t[0]);
});

test('valor em atraso agora ignora o período e conta peça sem data de pedido', () => {
  const s = doLote(lote('F', 1, '2025-10-01', '2025-10-10'), lote('F', 1, '2026-11-01', '2026-11-10'), lote('F', 10, '2026-11-02', NO_PRAZO));
  const x = Object.values(s.pecas).find(p => p.dataPedido === '2025-10-01');
  const semData = montar(veiculo('vx', [['sd', 'F']]), pedir(['sd'], '2026-11-02', '2026-11-10'));
  Object.values(semData.pecas)[0].dataPedido = null;
  const { resumo } = calc(s, 'ult12');
  assert.deepEqual([resumo.pedidas, resumo.abertasAtrasadas, resumo.valorEmAtraso], [11, 2, 2000]);
  assert.equal(calc(s, '2026-11').resumo.abertasAtrasadas, 2);
  assert.ok(x);
  assert.equal(calc(semData).resumo.abertasAtrasadas, 1);
});

test('fornecedor chamado "Sem" não se funde com as peças sem fornecedor', () => {
  const s = montar(veiculo('v1', [['a', 'Sem'], ['b', ''], ['c', 'SEM']]), pedir(['a', 'b', 'c'], '2026-11-10', NO_PRAZO));
  const f = calc(s).fornecedores;
  assert.deepEqual(f.map(g => [g.nome, g.pedidas, g.semFornecedor]).sort((a, b) => a[0].localeCompare(b[0])), [['Sem', 2, false], ['Sem fornecedor', 1, true]]);
});

test('"últimos 90 dias" são 90 dias contando hoje', () => {
  const s = montar(veiculo('v1', [['a', 'F'], ['b', 'F']]), pedir(['a'], '2026-09-04', NO_PRAZO), pedir(['b'], '2026-09-05', NO_PRAZO)); // hoje 2026-12-03
  assert.equal(calc(s, 'ult90').resumo.pedidas, 1);
});

test('data inválida em uma peça não derruba o cálculo', () => {
  const s = montar(veiculo('v1', [['a', 'F'], ['b', 'F']]), pedir(['a', 'b'], '2026-11-10', '2026-11-20'), entregar(['a'], '2026-11-25'));
  s.pecas.a.dataEntrega = 'lixo';
  s.pecas.b.prazo = '31/12/2026';
  const analise = calc(s);
  semNaN(analise);
  assert.ok(analise.resumo.pedidas >= 0);
});

test('insights concordam no singular', () => {
  const um = doLote(lote('G', 10, '2026-11-10', NO_PRAZO), lote('H', 1, '2026-11-10', ATRASADO), lote('', 1, '2026-11-10', NO_PRAZO));
  const t = textos(calc(um)).join('|');
  assert.ok(t.includes('1 peça pedida sem fornecedor') && t.includes('para entrar na comparação'), t);
  const poucos = doLote(lote('G', 10, '2026-11-10', NO_PRAZO), lote('H', 1, '2026-11-10', ATRASADO));
  assert.ok(textos(calc(poucos)).some(x => x.includes('H: 1 de 1 atrasou')), textos(calc(poucos)).join('|'));
  const sem = doLote(lote('G', 10, '2026-11-10', NO_PRAZO));
  assert.ok(textos(calc(sem)).some(x => x.includes('G é o maior em valor') && x.includes('sem atraso no período')), textos(calc(sem)).join('|'));
});

test('insight de poucos dados e de peças sem fornecedor', () => {
  const s = doLote(lote('F', 2, '2026-11-10', NO_PRAZO), lote('F', 4, '2026-11-10', ATRASADO), lote('G', 10, '2026-11-10', NO_PRAZO),
    lote('', 2, '2026-11-10', NO_PRAZO), lote('', 1, '2026-11-10', NO_PRAZO, { preco: null }));
  const t = textos(calc(s));
  assert.ok(t.some(x => x.includes('F: 4 de 6 atrasaram, mas são poucos dados')), t.join('|'));
  assert.ok(t.some(x => x.includes('3 peças pedidas sem fornecedor') && x.includes('1 sem preço')), t.join('|'));
});

test('com menos de 10 peças só aparece o aviso de poucos dados', () => {
  const s = doLote(lote('F', 5, '2026-11-10', ATRASADO));
  const { insights } = calc(s);
  assert.equal(insights.length, 1);
  assert.ok(insights[0].texto.startsWith('Poucos dados'));
});

test('insights: no máximo seis, com tipo válido', () => {
  const s = doLote(lote('F1', 10, '2026-11-10', ATRASADO), lote('F2', 28, '2026-11-10', NO_PRAZO), lote('', 3, '2026-11-10', NO_PRAZO),
    lote('G', 4, '2026-11-10', ATRASADO));
  const { insights } = calc(s);
  assert.ok(insights.length > 0 && insights.length <= 6);
  assert.ok(insights.every(i => ['alerta', 'aviso', 'info'].includes(i.tipo) && typeof i.texto === 'string'));
});

test('insight de valor em atraso concorda no singular e no plural', () => {
  const um = doLote(lote('F', 10, '2026-11-10', NO_PRAZO), lote('F', 1, '2026-11-10', ATRASADO));
  assert.ok(textos(calc(um)).some(x => x.startsWith('1 peça aberta soma R$ 10,00 em atraso')), textos(calc(um)).join('|'));
  const dois = doLote(lote('F', 10, '2026-11-10', NO_PRAZO), lote('F', 2, '2026-11-10', ATRASADO));
  assert.ok(textos(calc(dois)).some(x => x.startsWith('2 peças abertas somam R$ 20,00 em atraso')), textos(calc(dois)).join('|'));
});
