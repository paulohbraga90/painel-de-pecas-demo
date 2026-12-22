const test = require('node:test'), assert = require('node:assert');
const r = require('../app/regras.js');
const { aplicarEventos } = require('../app/estado.js');

const HOJE = '2026-11-25';
let n = 0;
const ev = (tipo, dados, extra = {}) => ({ v: 1, id: String(++n).padStart(4, '0'), quando: '2026-11-20T10:00:00Z', usuario: 'Ana', tipo, dados, antes: {}, ...extra });
const oficina = ev('oficina.salvar', { oficina: { id: 'o1', nome: 'Oficina A', cidade: '', contato: '', telefone: '', ativa: true } });
const veiculo = (id, placa, ids) => ev('veiculo.criar', {
  veiculo: { id, placa, sinistro: '2026-0000' + id.slice(1), modelo: 'TESTE', tipo: 'carro', oficinaId: 'o1', pdf: null },
  pecas: ids.map(p => ({ id: p, quantidade: 1, codigo: p, nome: p, complemento: '' })) });
const pedir = (ids, prazo, dataPedido = '2026-11-01') => ev('pecas.pedir', { pecaIds: ids, dataPedido, prazo });
const montar = (...eventos) => aplicarEventos([oficina, ...eventos]);
const base = () => montar(veiculo('v1', 'AAA0A00', ['p1', 'p2']), pedir(['p1'], '2026-11-27'));

const p = o => ({ status: 'pedida', prazo: '2026-11-27', dataEntrega: null, ...o });
test('situações', () => {
  assert.deepEqual(r.situacao(p({ prazo: '2026-11-19' }), HOJE, []), { codigo: 'atrasada', atraso: 3 });
  assert.equal(r.situacao(p({}), '2026-11-27', []).codigo, 'hoje');
  assert.equal(r.situacao(p({}), HOJE, []).codigo, 'noPrazo');
  assert.deepEqual(r.situacao(p({}), '2026-11-28', []), { codigo: 'atrasada', atraso: 0 });
  assert.equal(r.situacao(p({ status: 'entregue', dataEntrega: '2026-11-27' }), '2026-12-01', []).codigo, 'entregueNoPrazo');
  assert.equal(r.situacao(p({ status: 'entregue', dataEntrega: '2026-11-30' }), '2026-12-01', []).codigo, 'entregueForaDoPrazo');
  assert.equal(r.situacao(p({ status: 'entregue', prazo: null, dataEntrega: '2026-11-30' }), '2026-12-01', []).codigo, 'entregue');
});

const erros = (estado, tipo, dados, motivo) => r.validarAcao(estado, tipo, dados, motivo, HOJE);
test('pedir peça congelada é recusado', () => {
  const s = montar(veiculo('v1', 'AAA0A00', ['p1']), ev('pecas.congelar', { pecaIds: ['p1'] }, { motivo: 'm' }));
  assert.equal(erros(s, 'pecas.pedir', { pecaIds: ['p1'], dataPedido: HOJE, prazo: '2026-11-27' }).length, 1);
});
test('motivo em branco é recusado', () =>
  assert.equal(erros(base(), 'pecas.congelar', { pecaIds: ['p2'] }, '  ').length, 1));
test('data futura de entrega é recusada', () =>
  assert.equal(erros(base(), 'pecas.entregar', { pecaIds: ['p1'], data: '2026-11-26' }).length, 1));
test('entrega anterior ao pedido é recusada', () =>
  assert.equal(erros(base(), 'pecas.entregar', { pecaIds: ['p1'], data: '2026-10-31' }).length, 1));
test('prazo anterior ao pedido é recusado', () =>
  assert.equal(erros(base(), 'pecas.pedir', { pecaIds: ['p2'], dataPedido: HOJE, prazo: '2026-11-24' }).length, 1));
test('data inexistente é recusada', () =>
  assert.equal(erros(base(), 'pecas.datas', { pecaIds: ['p1'], campos: { prazo: '2026-02-30' } }).length, 1));
test('ação válida não tem erros', () =>
  assert.deepEqual(erros(base(), 'pecas.pedir', { pecaIds: ['p2'], dataPedido: HOJE, prazo: '2026-11-27' }), []));
test('voltar só um passo', () => {
  assert.deepEqual(erros(base(), 'pecas.voltar', { itens: [{ pecaId: 'p1', destino: 'aguardando' }] }, 'm'), []);
  assert.equal(erros(base(), 'pecas.voltar', { itens: [{ pecaId: 'p2', destino: 'aguardando' }] }, 'm').length, 1);
});
test('veículo exige placa, sinistro, modelo, tipo, oficina ativa e peças', () => {
  const dados = { veiculo: { id: 'v9', placa: 'X', sinistro: '', modelo: ' ', tipo: '', oficinaId: 'nao', pdf: null }, pecas: [] };
  assert.equal(erros(base(), 'veiculo.criar', dados).length, 6);
});
test('editar veículo mantém oficina desativada já escolhida', () => {
  const s = montar(veiculo('v1', 'AAA0A00', ['p1']), ev('oficina.salvar', { oficina: { id: 'o1', nome: 'Oficina A', ativa: false } }));
  assert.deepEqual(erros(s, 'veiculo.editar', { veiculoId: 'v1', campos: { modelo: 'NOVO' } }), []);
});
test('oficina exige nome', () =>
  assert.equal(erros(base(), 'oficina.salvar', { oficina: { id: 'o2', nome: ' ', ativa: true } }).length, 1));
test('captura o prazo anterior', () =>
  assert.deepEqual(r.capturarAntes(base(), 'pecas.datas', { pecaIds: ['p1'], campos: { prazo: '2026-12-01' } }), { p1: { prazo: '2026-11-27' } }));
test('criação não tem valores anteriores', () =>
  assert.deepEqual(r.capturarAntes(base(), 'veiculo.criar', {}), {}));

const quadro = (s, filtros = {}) => r.montarQuadro(s, HOJE, filtros);
test('veículo aparece em cada coluna onde tem peças', () => {
  const s = montar(veiculo('v1', 'AAA0A00', ['p1', 'p2']), pedir(['p1', 'p2'], '2026-11-27'),
    ev('pecas.entregar', { pecaIds: ['p2'], data: HOJE }, { quando: '2026-11-25T10:00:00Z' }));
  const q = quadro(s);
  assert.equal(q.colunas.pedido[0].pecas.length, 1);
  assert.equal(q.colunas.entregue[0].pecas.length, 1);
});
test('cartões ordenados por urgência', () => {
  const s = montar(veiculo('v1', 'AAA0A01', ['a']), veiculo('v2', 'AAA0A02', ['b']), veiculo('v3', 'AAA0A03', ['c']),
    pedir(['a'], '2026-11-30'), pedir(['b'], HOJE), pedir(['c'], '2026-11-19'));
  assert.deepEqual(quadro(s).colunas.pedido.map(c => c.veiculo.id), ['v3', 'v2', 'v1']);
});
test('canceladas ficam fora do quadro', () => {
  const s = montar(veiculo('v1', 'AAA0A00', ['p1']), ev('pecas.cancelar', { pecaIds: ['p1'] }, { motivo: 'm' }));
  assert.deepEqual(Object.values(quadro(s).colunas).map(c => c.length), [0, 0, 0, 0, 0]);
});
const comNF = data => montar(veiculo('v1', 'AAA-0A00', ['p1']), ev('pecas.nf', { pecaIds: ['p1'], data }));
test('NF sai do quadro após 30 dias e volta na busca', () => {
  assert.equal(quadro(comNF('2026-10-26')).colunas.concluido.length, 1);
  assert.equal(quadro(comNF('2026-10-25')).colunas.concluido.length, 0);
  assert.equal(quadro(comNF('2026-10-25'), { busca: 'aaa0a' }).colunas.concluido.length, 1);
});
test('filtro de situação mantém os contadores', () => {
  const s = montar(veiculo('v1', 'AAA0A00', ['a', 'b']), pedir(['a'], '2026-11-19'), pedir(['b'], '2026-11-30'));
  const q = quadro(s, { situacao: 'atrasada' });
  assert.deepEqual(q.colunas.pedido[0].pecas.map(x => x.id), ['a']);
  assert.deepEqual(q.contadores, { atrasada: 1, hoje: 0, noPrazo: 1, congelada: 0 });
});
test('filtro de oficina', () => assert.equal(quadro(base(), { oficinaId: 'outra' }).colunas.pedido.length, 0));

test('veículo só com peças canceladas aparece na busca, para reativar', () => {
  const s = montar(veiculo('v1', 'AAA0A00', ['p1']), ev('pecas.cancelar', { pecaIds: ['p1'] }, { motivo: 'm' }));
  const q = quadro(s, { busca: 'aaa0a00' });
  assert.equal(q.colunas.cotacao.length, 1);
  assert.equal(q.colunas.cotacao[0].canceladas, 1);
  assert.equal(quadro(s, { busca: 'aaa0a00', situacao: 'atrasada' }).colunas.cotacao.length, 0);
});
test('alteração parcial de oficina e feriado é válida', () => {
  assert.deepEqual(erros(base(), 'oficina.salvar', { oficina: { id: 'o1', ativa: false } }), []);
  const s = montar(ev('feriado.salvar', { feriado: { data: '2026-11-30', nome: 'L', ativo: true } }));
  assert.deepEqual(erros(s, 'feriado.salvar', { feriado: { data: '2026-11-30', ativo: false } }), []);
});

test('filtro por status das peças', () => {
  const s = montar(veiculo('v1', 'AAA0A00', ['a', 'b', 'c', 'd', 'e']),
    pedir(['a', 'b'], '2026-11-19'),
    ev('pecas.entregar', { pecaIds: ['b'], data: HOJE }, { quando: '2026-11-25T10:00:00Z' }),
    ev('pecas.congelar', { pecaIds: ['d'] }, { motivo: 'm' }),
    ev('pecas.cancelar', { pecaIds: ['e'] }, { motivo: 'm' }));
  const ids = situacao => Object.values(quadro(s, { situacao }).colunas).flat().flatMap(c => c.pecas.map(p => p.id));
  assert.deepEqual(ids('aguardando'), ['c']);
  assert.deepEqual(ids('congelada'), ['d']);
  assert.deepEqual(ids('entregue'), ['b']);
  assert.deepEqual(ids('entregueForaDoPrazo'), ['b']);
  assert.deepEqual(ids('cancelada'), ['e']);
  assert.deepEqual(quadro(s, { situacao: 'cancelada' }).contadores, quadro(s).contadores);
});

const base2 = (...mais) => montar(veiculo('v1', 'AAA0A00', ['a', 'b']), pedir(['a', 'b'], '2026-11-27'),
  ev('pecas.entregar', { pecaIds: ['a', 'b'], data: '2026-11-20' }, { quando: '2026-11-21T10:00:00Z' }), ...mais);
const enviar = ids => ev('pecas.enviarNF', { pecaIds: ids }, { quando: '2026-11-22T10:00:00Z' });
const marcarNF = ids => ev('pecas.nf', { pecaIds: ids, data: '2026-11-23' }, { quando: '2026-11-23T10:00:00Z' });

test('NF só pode ser marcada em peça com NF pendente', () => {
  assert.equal(erros(base2(), 'pecas.nf', { pecaIds: ['a'], data: HOJE }).length, 1);
  assert.deepEqual(erros(base2(), 'pecas.enviarNF', { pecaIds: ['a'] }), []);
  assert.deepEqual(erros(base2(enviar(['a'])), 'pecas.nf', { pecaIds: ['a'], data: HOJE }), []);
});
test('veículo só vai para Concluído com todas as NFs marcadas', () => {
  const parcial = quadro(base2(enviar(['a', 'b']), marcarNF(['a'])));
  assert.equal(parcial.colunas.concluido.length, 0);
  const [c] = parcial.colunas.nfPendente;
  assert.deepEqual([c.pecas.length, c.recebidas, c.total], [2, 1, 2]);
  const cheio = quadro(base2(enviar(['a', 'b']), marcarNF(['a', 'b'])));
  assert.deepEqual([cheio.colunas.concluido.length, cheio.colunas.nfPendente.length], [1, 0]);
});
test('peça com NF marcada fica em NF pendente enquanto outra não chegou lá', () => {
  const q = quadro(base2(enviar(['a']), marcarNF(['a'])));
  assert.deepEqual([q.colunas.entregue[0].pecas.length, q.colunas.nfPendente[0].pecas.length, q.colunas.concluido.length], [1, 1, 0]);
});
test('peça cancelada não impede a conclusão', () => {
  const q = quadro(base2(enviar(['a']), marcarNF(['a']),
    ev('pecas.cancelar', { pecaIds: ['b'] }, { motivo: 'm', quando: '2026-11-24T10:00:00Z' })));
  assert.equal(q.colunas.concluido.length, 1);
});
test('filtro Concluído mostra também os antigos', () => {
  assert.equal(quadro(comNF('2026-10-01'), { situacao: 'concluido' }).colunas.concluido.length, 1);
  assert.equal(quadro(base(), { situacao: 'concluido' }).colunas.pedido.length, 0);
});
test('voltar de NF recebida para pendente e de pendente para entregue', () => {
  const s = base2(enviar(['a', 'b']), marcarNF(['a']));
  const itens = [{ pecaId: 'a', destino: 'nfPendente' }, { pecaId: 'b', destino: 'entregue' }];
  assert.deepEqual(erros(s, 'pecas.voltar', { itens }, 'm'), []);
});
const datas = (s, ids, campos) => erros(s, 'pecas.datas', { pecaIds: ids, campos });
test('editar datas', () => {
  assert.deepEqual(datas(base2(), ['a'], { dataPedido: '2026-11-02', prazo: '2026-11-18', dataEntrega: '2026-11-19' }), []);
  assert.equal(datas(base2(), ['a'], {}).length, 1, 'nada a alterar');
  assert.equal(datas(base2(), ['a'], { dataEntrega: '2026-11-26' }).length, 1, 'futura');
  assert.equal(datas(base2(), ['a'], { dataEntrega: '2026-10-31' }).length, 1, 'antes do pedido');
  assert.equal(datas(base2(), ['a'], { dataPedido: '2026-11-21' }).length, 1, 'pedido depois da entrega');
  assert.equal(datas(base2(), ['a'], { prazo: '2026-10-31' }).length, 1, 'prazo antes do pedido');
  assert.equal(datas(base2(), ['a'], { dataNF: HOJE }).length, 1, 'ainda sem NF');
  assert.equal(datas(base(), ['p2'], { prazo: HOJE }).length, 1, 'ainda não pedida');
  assert.equal(datas(base2(), ['a'], { status: 'nf' }).length, 1, 'campo que não é data');
});
test('captura as datas anteriores', () =>
  assert.deepEqual(r.capturarAntes(base2(), 'pecas.datas', { pecaIds: ['a'], campos: { dataEntrega: HOJE } }),
    { a: { dataEntrega: '2026-11-20' } }));

const encerrar = (extra = {}) => ev('veiculo.encerrar', { veiculoId: 'v1', categoria: 'acordo' },
  { quando: '2026-11-22T12:00:00Z', ...extra });
const fechado = (...mais) => montar(veiculo('v1', 'AAA0A00', ['a', 'b']), pedir(['a'], '2026-11-19'), encerrar(), ...mais);

test('veículo encerrado vai para Concluído e deixa de contar prazo', () => {
  const q = quadro(fechado());
  assert.deepEqual(Object.entries(q.colunas).filter(([, c]) => c.length).map(([n]) => n), ['concluido']);
  assert.equal(q.colunas.concluido[0].pecas.length, 2);
  assert.equal(q.colunas.concluido[0].atrasadas, 0);
  assert.deepEqual(q.contadores, { atrasada: 0, hoje: 0, noPrazo: 0, congelada: 0 });
});
test('filtros do veículo encerrado', () => {
  const total = (s, situacao) => Object.values(quadro(s, { situacao }).colunas).flat().length;
  assert.equal(total(fechado(), 'atrasada'), 0);
  assert.equal(total(fechado(), 'concluido'), 1);
  assert.equal(total(fechado(), 'encerrado'), 1);
  assert.equal(total(base(), 'encerrado'), 0);
  assert.equal(total(comNF('2026-11-20'), 'encerrado'), 0);
});
test('encerrado há mais de 30 dias sai do quadro e volta no filtro ou na busca', () => {
  const s = montar(veiculo('v1', 'AAA0A00', ['a']), encerrar({ quando: '2026-10-01T12:00:00Z' }));
  assert.equal(quadro(s).colunas.concluido.length, 0);
  assert.equal(quadro(s, { situacao: 'concluido' }).colunas.concluido.length, 1);
  assert.equal(quadro(s, { busca: 'aaa' }).colunas.concluido.length, 1);
});
test('encerrar exige motivo conhecido; "outro" exige descrição', () => {
  const dados = categoria => ({ veiculoId: 'v1', categoria });
  assert.deepEqual(erros(base(), 'veiculo.encerrar', dados('perdaTotal')), []);
  assert.equal(erros(base(), 'veiculo.encerrar', dados('')).length, 1);
  assert.equal(erros(base(), 'veiculo.encerrar', dados('outro'), '  ').length, 1);
  assert.deepEqual(erros(base(), 'veiculo.encerrar', dados('outro'), 'desistência'), []);
  assert.equal(erros(fechado(), 'veiculo.encerrar', dados('acordo')).length, 1, 'já encerrado');
  assert.equal(erros(comNF('2026-11-20'), 'veiculo.encerrar', dados('acordo')).length, 1, 'já concluído');
});
test('veículo encerrado não aceita alterações até ser reaberto', () => {
  for (const [tipo, dados] of [['pecas.pedir', { pecaIds: ['b'], dataPedido: HOJE, prazo: HOJE }],
    ['pecas.cancelar', { pecaIds: ['b'] }], ['pecas.adicionar', { veiculoId: 'v1', pecas: [{ nome: 'X', quantidade: 1 }] }],
    ['peca.editar', { pecaId: 'a', campos: { nome: 'Y' } }], ['veiculo.editar', { veiculoId: 'v1', campos: { modelo: 'Z' } }]]) {
    assert.match(erros(fechado(), tipo, dados, 'm')[0] || '', /encerrado/, tipo);
  }
  assert.deepEqual(erros(fechado(), 'veiculo.reabrir', { veiculoId: 'v1' }, 'engano'), []);
  assert.equal(erros(fechado(), 'veiculo.reabrir', { veiculoId: 'v1' }).length, 1, 'sem motivo');
  assert.equal(erros(base(), 'veiculo.reabrir', { veiculoId: 'v1' }, 'm').length, 1, 'não está encerrado');
});
test('captura o encerramento anterior', () =>
  assert.equal(r.capturarAntes(fechado(), 'veiculo.reabrir', { veiculoId: 'v1' }).v1.encerrado.categoria, 'acordo'));

test('cartão informa em quais outras colunas o veículo tem peças, mesmo com filtro', () => {
  const s = montar(veiculo('v1', 'AAA0A00', ['a', 'b', 'c']), pedir(['a', 'b'], '2026-11-19'),
    ev('pecas.entregar', { pecaIds: ['b'], data: HOJE }, { quando: '2026-11-25T10:00:00Z' }));
  const q = quadro(s);
  assert.deepEqual(q.colunas.cotacao[0].outras, ['pedido', 'entregue']);
  assert.deepEqual(q.colunas.pedido[0].outras, ['cotacao', 'entregue']);
  assert.deepEqual(quadro(s, { situacao: 'atrasada' }).colunas.pedido[0].outras, ['cotacao', 'entregue']);
});
test('veículo em uma só coluna, ou encerrado, não indica outras', () => {
  assert.deepEqual(quadro(montar(veiculo('v1', 'AAA0A00', ['a']))).colunas.cotacao[0].outras, []);
  assert.deepEqual(quadro(fechado()).colunas.concluido[0].outras, []);
});

const peca = (id, extra) => ({ id, nome: id, codigo: '', complemento: '', quantidade: 1, status: 'aguardando',
  dataPedido: null, prazo: null, dataEntrega: null, dataNF: null, ...extra });
const lista = [
  peca('CAPÔ', { codigo: 'B2', quantidade: 2, status: 'pedida', prazo: '2026-11-30' }),
  peca('FAROL', { codigo: 'A10', complemento: 'LED direito', quantidade: 10, status: 'pedida', prazo: '2026-11-19' }),
  peca('GRADE', { codigo: 'A9', status: 'congelada' }),
  peca('ÂNCORA', { status: 'cancelada' })];
const nomes = l => l.map(p => p.nome);
const filtrar = f => nomes(r.filtrarPecas(lista, f, HOJE, []));
const ordenar = (coluna, direcao) => nomes(r.ordenarPecas(lista, coluna, direcao, HOJE, []));

test('filtra peças por texto sem acento, código ou complemento', () => {
  assert.deepEqual(filtrar({ texto: 'capo' }), ['CAPÔ']);
  assert.deepEqual(filtrar({ texto: 'a10' }), ['FAROL']);
  assert.deepEqual(filtrar({ texto: ' led ' }), ['FAROL']);
  assert.equal(filtrar({}).length, 4);
});
test('filtra peças por status ou situação, combinando com o texto', () => {
  assert.deepEqual(filtrar({ status: 'atrasada' }), ['FAROL']);
  assert.deepEqual(filtrar({ status: 'congelada' }), ['GRADE']);
  assert.deepEqual(filtrar({ status: 'atrasada', texto: 'capo' }), []);
});
test('ordena por nome e código como uma pessoa leria', () => {
  assert.deepEqual(ordenar('nome', 1), ['ÂNCORA', 'CAPÔ', 'FAROL', 'GRADE']);
  assert.deepEqual(ordenar('codigo', 1), ['GRADE', 'FAROL', 'CAPÔ', 'ÂNCORA']);
  assert.deepEqual(ordenar('quantidade', -1).slice(0, 2), ['FAROL', 'CAPÔ']);
});
test('datas vazias ficam no fim nas duas direções', () => {
  assert.deepEqual(ordenar('prazo', 1).slice(0, 2), ['FAROL', 'CAPÔ']);
  assert.deepEqual(ordenar('prazo', -1).slice(0, 2), ['CAPÔ', 'FAROL']);
});
test('ordena a situação pela urgência', () =>
  assert.deepEqual(ordenar('situacao', 1), ['FAROL', 'CAPÔ', 'GRADE', 'ÂNCORA']));
test('ordenar não altera a lista recebida', () => {
  ordenar('nome', -1);
  assert.equal(lista[0].nome, 'CAPÔ');
});
test('ônibus e outros são tipos de veículo válidos', () => {
  for (const tipo of ['onibus', 'outros']) {
    assert.deepEqual(erros(base(), 'veiculo.editar', { veiculoId: 'v1', campos: { tipo } }), [], tipo);
  }
});

test('orçamento complementar exige veículo aberto, peças válidas e alguma mudança', () => {
  const dados = extra => ({ veiculoId: 'v1', pecas: [], ...extra });
  assert.deepEqual(erros(base(), 'orcamento.complementar', dados({ pecasOficina: [], trocaram: [] })), []);
  assert.equal(erros(base(), 'orcamento.complementar', dados({})).length, 1);
  assert.equal(erros(base(), 'orcamento.complementar', dados({ pecas: [{ nome: '', quantidade: 1 }] })).length, 1);
  assert.match(erros(fechado(), 'orcamento.complementar', dados({ pecasOficina: [] }))[0], /encerrado/);
});

test('gravação em andamento ignora uma segunda tentativa e libera ao terminar', async () => {
  let vezes = 0, liberar;
  const salvar = r.semRepetir(async valor => { vezes++; await new Promise(ok => { liberar = ok; }); return valor; });
  const primeira = salvar('a');
  assert.equal(await salvar('b'), false);
  liberar();
  assert.equal(await primeira, 'a');
  const segunda = salvar('c');
  liberar();
  assert.deepEqual([await segunda, vezes], ['c', 2]);
});
test('falha na gravação não deixa o painel travado', async () => {
  let vezes = 0;
  const salvar = r.semRepetir(async () => { if (++vezes === 1) throw new Error('rede'); return true; });
  await assert.rejects(salvar(), /rede/);
  assert.equal(await salvar(), true);
});

test('spec 2: encerrado com todas as peças canceladas continua em Concluído e nos filtros', () => {
  const s = montar(veiculo('v1', 'AAA0A00', ['a']), ev('pecas.cancelar', { pecaIds: ['a'] }, { motivo: 'm' }), encerrar());
  for (const filtro of [{}, { situacao: 'concluido' }, { situacao: 'encerrado' }]) {
    assert.equal(quadro(s, filtro).colunas.concluido.length, 1, JSON.stringify(filtro));
  }
});
test('spec 5: importação feita sobre dados antigos é recusada', () => {
  const s = montar(veiculo('v1', 'AAA0A00', ['a', 'b']));
  const dados = base2 => ({ veiculoId: 'v1', base: base2, pecas: [{ nome: 'X', quantidade: 1 }] });
  assert.deepEqual(erros(s, 'orcamento.complementar', dados(['b', 'a'])), []);
  assert.match(erros(s, 'orcamento.complementar', dados(['a']))[0], /outra pessoa/i);
  const repetido = { veiculo: { ...Object.values(s.veiculos)[0], id: 'v2', placa: 'AAA-0A00' }, pecas: [{ nome: 'X', quantidade: 1 }] };
  assert.match(erros(s, 'veiculo.criar', repetido)[0], /já está cadastrado/);
});
test('spec 7: veículo encerrado não tem situação de prazo no filtro das peças', () => {
  const l = [{ id: 'a', nome: 'A', status: 'pedida', prazo: '2026-11-19' }];
  assert.equal(r.filtrarPecas(l, { status: 'atrasada' }, HOJE, [], true).length, 0);
  assert.equal(r.filtrarPecas(l, { status: 'pedida' }, HOJE, [], true).length, 1);
});
test('spec 1: captura a lista da oficina e os alertas anteriores', () => {
  const s = montar(veiculo('v1', 'AAA0A00', ['a']),
    ev('orcamento.complementar', { veiculoId: 'v1', pecas: [], pecasOficina: [{ nome: 'FRISO' }], trocaram: ['a'] }));
  const antes = r.capturarAntes(s, 'orcamento.complementar', { veiculoId: 'v1', pecas: [], pecasOficina: [], trocaram: [] });
  assert.deepEqual(antes, { v1: { pecasOficina: [{ nome: 'FRISO' }] }, a: { agoraOficina: true } });
});

const forn = (ids, destino, extra = {}) => ev('pecas.fornecimento', { pecaIds: ids, destino, ...extra }, { motivo: 'm' });
const vencida = () => [veiculo('v1', 'AAA0A00', ['p1', 'p2']), pedir(['p1'], '2026-11-19')];
test('peça vencida passada para a oficina deixa de contar atraso e sai do pedido', () => {
  const q = quadro(montar(...vencida(), forn(['p1'], 'oficina')));
  assert.equal(q.contadores.atrasada, 0);
  assert.equal(q.colunas.pedido.length, 0);
});
test('voltar à Associação peça pedida exige prazo a partir de hoje', () => {
  const s = montar(...vencida(), forn(['p1'], 'oficina'));
  const voltar = prazo => erros(s, 'pecas.fornecimento', { pecaIds: ['p1'], destino: 'associacao', prazo }, 'm');
  assert.equal(voltar(undefined).length, 1);
  assert.equal(voltar('2026-11-24').length, 1);
  assert.deepEqual(voltar('2026-11-27'), []);
  const p1 = montar(...vencida(), forn(['p1'], 'oficina'), forn(['p1'], 'associacao', { prazo: '2026-11-27' })).pecas.p1;
  assert.deepEqual([p1.status, r.situacao(p1, HOJE, []).codigo], ['pedida', 'noPrazo']);
});
test('peça congelada vai e volta continuando congelada', () => {
  const s = montar(veiculo('v1', 'AAA0A00', ['p1']), ev('pecas.congelar', { pecaIds: ['p1'] }, { motivo: 'm' }), forn(['p1'], 'oficina'));
  assert.deepEqual(erros(s, 'pecas.fornecimento', { pecaIds: ['p1'], destino: 'associacao' }, 'm'), []);
  assert.equal(s.pecas.p1.status, 'congelada');
});
test('mudar fornecimento: etapa, motivo e destino são conferidos', () => {
  const s = montar(...vencida(), ev('pecas.entregar', { pecaIds: ['p1'], data: HOJE }));
  assert.equal(erros(s, 'pecas.fornecimento', { pecaIds: ['p1'], destino: 'oficina' }, 'm').length, 1);
  assert.equal(erros(s, 'pecas.fornecimento', { pecaIds: ['p2'], destino: 'oficina' }, ' ').length, 1);
  assert.equal(erros(s, 'pecas.fornecimento', { pecaIds: ['p2'], destino: 'associacao' }, 'm').length, 1);
});
test('peça da oficina é somente consulta, na tela e na reaplicação', () => {
  const s = montar(...vencida(), forn(['p1'], 'oficina'));
  assert.match(erros(s, 'pecas.pedir', { pecaIds: ['p1'], dataPedido: HOJE, prazo: HOJE }, '')[0], /somente consulta/);
  assert.match(erros(s, 'peca.editar', { pecaId: 'p1', campos: { nome: 'X' } }, '')[0], /somente consulta/);
  const depois = montar(...vencida(), forn(['p1'], 'oficina'), ev('pecas.entregar', { pecaIds: ['p1'], data: HOJE }));
  assert.deepEqual([depois.pecas.p1.status, depois.avisos.length], ['pedida', 1]);
});
test('na reaplicação a peça da oficina não impede as outras do mesmo evento', () => {
  const s = montar(veiculo('v1', 'AAA0A00', ['p1', 'p2']), forn(['p1'], 'oficina'),
    ev('pecas.pedir', { pecaIds: ['p1', 'p2'], dataPedido: HOJE, prazo: HOJE }));
  assert.deepEqual([s.pecas.p1.status, s.pecas.p2.status, s.avisos.length], ['aguardando', 'pedida', 1]);
});
test('peça da oficina não impede a conclusão; veículo só dela aparece apenas na busca', () => {
  const nf = montar(veiculo('v1', 'AAA0A00', ['p1', 'p2']), forn(['p2'], 'oficina'), pedir(['p1'], HOJE),
    ev('pecas.entregar', { pecaIds: ['p1'], data: HOJE }), ev('pecas.enviarNF', { pecaIds: ['p1'] }), ev('pecas.nf', { pecaIds: ['p1'], data: HOJE }));
  assert.equal(quadro(nf).colunas.concluido.length, 1);
  assert.equal(quadro(nf).colunas.cotacao.length, 0);
  const so = montar(veiculo('v1', 'AAA0A00', ['p1']), forn(['p1'], 'oficina'));
  assert.equal(Object.values(quadro(so).colunas).flat().length, 0);
  const [cartao] = Object.values(quadro(so, { busca: 'AAA0A00' }).colunas).flat();
  assert.equal(cartao.soOficina, true);
});
test('fornecedor é definido, apagado e recusado em cancelada', () => {
  const nome = fornecedor => ev('pecas.fornecedor', { pecaIds: ['p1'], fornecedor });
  assert.equal(montar(veiculo('v1', 'AAA0A00', ['p1']), nome('Auto Peças')).pecas.p1.fornecedor, 'Auto Peças');
  assert.equal(montar(veiculo('v1', 'AAA0A00', ['p1']), nome('Auto Peças'), nome('')).pecas.p1.fornecedor, '');
  const s = montar(veiculo('v1', 'AAA0A00', ['p1']), ev('pecas.cancelar', { pecaIds: ['p1'] }, { motivo: 'm' }));
  assert.equal(erros(s, 'pecas.fornecedor', { pecaIds: ['p1'], fornecedor: 'X' }, '').length, 1);
});
const pecasNaNF = (...extra) => montar(veiculo('v1', 'AAA0A00', ['p1', 'p2']), pedir(['p1', 'p2'], HOJE),
  ev('pecas.entregar', { pecaIds: ['p1', 'p2'], data: HOJE }), ev('pecas.enviarNF', { pecaIds: ['p1', 'p2'] }),
  ev('pecas.nf', { pecaIds: ['p1'], data: HOJE }), ...extra);
const preco = (id, valor) => ev('peca.editar', { pecaId: id, campos: { preco: valor } });
test('preço pode ser editado em NF pendente e em veículo concluído, não em encerrado', () => {
  assert.deepEqual(erros(pecasNaNF(), 'peca.editar', { pecaId: 'p2', campos: { preco: 900 } }, ''), []);
  const nf2 = { ...ev('pecas.nf', { pecaIds: ['p2'], data: HOJE }), quando: '2026-11-21T10:00:00Z' }; // depois das etapas de base
  const s = pecasNaNF(nf2, preco('p1', 900));
  assert.deepEqual(erros(s, 'peca.editar', { pecaId: 'p1', campos: { preco: 800 } }, ''), []);
  assert.deepEqual([s.pecas.p1.status, s.avisos, quadro(s).colunas.concluido.length], ['nf', [], 1]);
  const fechado = montar(veiculo('v1', 'AAA0A00', ['p1']), ev('veiculo.encerrar', { veiculoId: 'v1', categoria: 'acordo' }));
  assert.equal(erros(fechado, 'peca.editar', { pecaId: 'p1', campos: { preco: 1 } }, '').length, 1);
});
test('preço antigo é guardado só quando o valor muda', () => {
  const p1 = (...e) => montar(veiculo('v1', 'AAA0A00', ['p1']), ...e).pecas.p1;
  assert.equal(p1(preco('p1', 1000)).precoAnterior, null);
  assert.equal(p1(preco('p1', 1000), preco('p1', 800)).precoAnterior, 1000);
  assert.equal(p1(preco('p1', 1000), preco('p1', 800), preco('p1', 800)).precoAnterior, 1000);
});
test('preço inválido é recusado', () =>
  assert.equal(erros(base(), 'peca.editar', { pecaId: 'p1', campos: { preco: -1 } }, '').length, 1));
test('filtro e ordenação por fornecimento, fornecedor e preço', () => {
  const pecas = [{ id: 'a', nome: 'A', status: 'pedida', prazo: HOJE, fornecimento: 'oficina', preco: null },
    { id: 'b', nome: 'B', status: 'pedida', prazo: HOJE, fornecedor: 'Auto Peças', preco: 500 },
    { id: 'c', nome: 'C', status: 'aguardando', preco: 100 }];
  const f = filtro => r.filtrarPecas(pecas, filtro, HOJE, []).map(p => p.id);
  assert.deepEqual(f({ fornecimento: 'oficina' }), ['a']);
  assert.deepEqual(f({ fornecedor: 'Auto Peças' }), ['b']);
  assert.deepEqual(f({ fornecedor: r.SEM_FORNECEDOR }), ['a', 'c']);
  assert.deepEqual(f({ texto: 'auto' }), ['b']);
  assert.deepEqual(f({ status: 'pedida' }), ['b']);
  assert.deepEqual(r.ordenarPecas(pecas, 'preco', 1, HOJE, []).map(p => p.id), ['c', 'b', 'a']);
});
test('guarda o fornecimento e o prazo anteriores', () =>
  assert.deepEqual(r.capturarAntes(base(), 'pecas.fornecimento', { pecaIds: ['p1'], destino: 'oficina' }),
    { p1: { fornecimento: 'associacao', prazo: '2026-11-27' } }));

const complemento = dados => ev('orcamento.complementar', { veiculoId: 'v1', ...dados });
test('complemento aceita só preços; recusa vazio e campo não permitido', () => {
  const s = montar(veiculo('v1', 'AAA0A00', ['p1']));
  const ver = dados => erros(s, 'orcamento.complementar', { veiculoId: 'v1', ...dados }, '');
  assert.deepEqual(ver({ atualizacoes: [{ pecaId: 'p1', campos: { preco: 800 } }] }), []);
  assert.deepEqual(ver({ removidas: ['p1'] }), []);
  assert.equal(ver({ pecas: [], atualizacoes: [], removidas: [] }).length, 1);
  assert.equal(ver({ atualizacoes: [{ pecaId: 'p1', campos: { status: 'nf' } }] }).length, 1);
  assert.equal(ver({ atualizacoes: [{ pecaId: 'x', campos: { preco: 1 } }] }).length, 1);
});
test('complemento guarda preço anterior, respeita decisão do painel e cancela as removidas', () => {
  const s = montar(veiculo('v1', 'AAA0A00', ['p1', 'p2', 'p3']),
    ev('peca.editar', { pecaId: 'p1', campos: { preco: 1000 } }),
    forn(['p2'], 'oficina'),
    { ...complemento({ atualizacoes: [{ pecaId: 'p1', campos: { preco: 800, precoOrcamento: 800, status: 'nf' } },
      { pecaId: 'p2', campos: { fornecimento: 'associacao', preco: 50 } }], removidas: ['p2', 'p3'] }), quando: '2026-11-21T10:00:00Z' });
  assert.deepEqual([s.pecas.p1.preco, s.pecas.p1.precoAnterior, s.pecas.p1.status], [800, 1000, 'aguardando']);
  assert.deepEqual([s.pecas.p2.fornecimento, s.pecas.p2.preco, s.pecas.p2.status, s.pecas.p3.status], ['oficina', 50, 'aguardando', 'aguardando']);
  const oficina = montar(veiculo('v1', 'AAA0A00', ['p1']), complemento({ atualizacoes: [{ pecaId: 'p1', campos: { fornecimento: 'oficina' } }] }),
    { ...complemento({ removidas: ['p1'] }), quando: '2026-11-21T10:00:00Z' });
  assert.equal(oficina.pecas.p1.status, 'cancelada');
});
test('complemento antigo, sem os campos novos, continua valendo', () => {
  const s = montar(veiculo('v1', 'AAA0A00', ['p1']), complemento({ pecas: [{ id: 'p9', nome: 'N', quantidade: 1 }], trocaram: ['p1'] }));
  assert.deepEqual([s.pecas.p9.status, s.pecas.p1.agoraOficina, s.avisos], ['aguardando', true, []]);
});
test('complemento guarda os valores anteriores', () => {
  const s = montar(veiculo('v1', 'AAA0A00', ['p1', 'p2']), ev('peca.editar', { pecaId: 'p1', campos: { preco: 1000 } }));
  assert.deepEqual(r.capturarAntes(s, 'orcamento.complementar',
    { veiculoId: 'v1', atualizacoes: [{ pecaId: 'p1', campos: { preco: 800 } }], removidas: ['p2'] }),
    { v1: { pecasOficina: null }, p1: { preco: 1000, fornecimento: 'associacao' }, p2: { status: 'aguardando' } });
});

test('peça cancelada não aceita preço nem fornecedor, mas aceita corrigir o nome', () => {
  const s = montar(veiculo('v1', 'AAA0A00', ['p1']), ev('pecas.cancelar', { pecaIds: ['p1'] }, { motivo: 'm' }));
  const editar = campos => erros(s, 'peca.editar', { pecaId: 'p1', campos }, '');
  assert.equal(editar({ preco: 100 }).length, 1);
  assert.equal(editar({ fornecedor: 'X' }).length, 1);
  assert.deepEqual(editar({ nome: 'OUTRO' }), []);
});
test('aviso distingue registro aplicado em parte do que não foi aplicado', () => {
  const pedido = ids => ev('pecas.pedir', { pecaIds: ids, dataPedido: HOJE, prazo: HOJE });
  const cenario = ids => montar(veiculo('v1', 'AAA0A00', ['p1', 'p2']), forn(['p1'], 'oficina'), pedido(ids)).avisos;
  assert.match(cenario(['p1', 'p2'])[0], /aplicado só em parte/);
  assert.match(cenario(['p1'])[0], /não pôde ser aplicado/);
  const varios = montar(veiculo('v1', 'AAA0A00', ['p1', 'p2']), pedir(['p1'], HOJE),
    ev('pecas.entregar', { pecaIds: ['p1'], data: HOJE }), forn(['p1', 'p2'], 'oficina'));
  assert.match(varios.avisos[0], /aplicado só em parte/);
});

test('peça retirada da oficina não entra no filtro de canceladas', () => {
  const s = montar(veiculo('v1', 'AAA0A00', ['p1', 'p2']), forn(['p2'], 'oficina'),
    { ...complemento({ removidas: ['p2'] }), quando: '2026-11-21T10:00:00Z' });
  s.pecas.p2.status = 'cancelada';
  assert.equal(Object.values(quadro(s, { situacao: 'cancelada' }).colunas).flat().length, 0);
});
test('veículo concluído pela troca de fornecimento conta o prazo a partir da troca', () => {
  const antigo = '2026-10-01';
  const s = montar(veiculo('v1', 'AAA0A00', ['p1', 'p2']), pedir(['p1'], antigo, antigo),
    ev('pecas.entregar', { pecaIds: ['p1'], data: antigo }), ev('pecas.enviarNF', { pecaIds: ['p1'] }),
    ev('pecas.nf', { pecaIds: ['p1'], data: antigo }), { ...forn(['p2'], 'oficina'), quando: '2026-11-25T10:00:00Z' });
  assert.equal(quadro(s).colunas.concluido.length, 1);
});

const cotacao = (dados = {}) => ({ veiculoId: 'v1', base: ['p1', 'p2'], itens: [], oficina: [], novas: [], ...dados });
const item = { pecaId: 'p1', de: { preco: null, fornecedor: '' }, preco: 900 };
test('cotação válida é aceita', () => {
  assert.deepEqual(erros(base(), 'cotacao.aplicar', cotacao({ itens: [item], oficina: ['p2'] }), 'Informado na cotação'), []);
  assert.deepEqual(erros(base(), 'cotacao.aplicar', cotacao({ novas: [{ id: 'n', nome: 'PIVO', quantidade: 1 }] })), []);
});
test('cotação é recusada se alguém mudou as peças', () => {
  for (const dados of [cotacao({ base: ['p1'], itens: [item] }),
    cotacao({ itens: [{ ...item, de: { preco: 100, fornecedor: '' } }] }),
    cotacao({ itens: [{ ...item, de: { preco: null, fornecedor: 'X' } }] })]) {
    assert.match(erros(base(), 'cotacao.aplicar', dados).join(), /Importe a cotação novamente/);
  }
});
test('cotação vazia, de peça de fora ou em veículo encerrado é recusada', () => {
  assert.deepEqual(erros(base(), 'cotacao.aplicar', cotacao()), ['A cotação não traz nada novo.']);
  assert.equal(erros(base(), 'cotacao.aplicar', cotacao({ itens: [{ ...item, pecaId: 'zz' }] })).length, 1);
  assert.equal(erros(base(), 'cotacao.aplicar', cotacao({ itens: [{ ...item, campo: 1, preco: -1 }] })).length, 1);
  const encerrado = montar(veiculo('v1', 'AAA0A00', ['p1', 'p2']), ev('veiculo.encerrar', { veiculoId: 'v1', categoria: 'acordo' }));
  assert.match(erros(encerrado, 'cotacao.aplicar', cotacao({ itens: [item] })).join(), /encerrado/);
});
test('cotação não passa para a oficina peça já entregue nem sem motivo', () => {
  const s = montar(veiculo('v1', 'AAA0A00', ['p1', 'p2']), pedir(['p1'], '2026-11-27'), ev('pecas.entregar', { pecaIds: ['p1'], data: HOJE }));
  assert.equal(erros(s, 'cotacao.aplicar', cotacao({ oficina: ['p1'] }), 'm').length, 1);
  assert.deepEqual(erros(base(), 'cotacao.aplicar', cotacao({ oficina: ['p2'] })), ['Informe o motivo.']);
});
test('antes da cotação guarda preço, fornecedor e fornecimento', () =>
  assert.deepEqual(r.capturarAntes(base(), 'cotacao.aplicar', cotacao({ itens: [item], oficina: ['p2'] })), {
    p1: { preco: null, fornecedor: '', fornecimento: 'associacao', observacao: null },
    p2: { preco: null, fornecedor: '', fornecimento: 'associacao', observacao: null } }));
test('observação mudada por outra pessoa recusa a cotação', () => {
  const obs = { pecaId: 'p1', de: { preco: null, fornecedor: '', observacao: '' }, observacao: 'A' };
  assert.deepEqual(erros(base(), 'cotacao.aplicar', cotacao({ itens: [obs] })), []);
  const outra = { ...obs, de: { ...obs.de, observacao: 'antiga' } };
  assert.match(erros(base(), 'cotacao.aplicar', cotacao({ itens: [outra] })).join(), /Importe a cotação novamente/);
});
test('agrupa a seleção por etapa, na ordem do fluxo', () => {
  const p = (id, status) => ({ id, status });
  const grupos = r.gruposPorEtapa([p('a', 'pedida'), p('b', 'aguardando'), p('c', 'pedida'), p('d', 'cancelada')]);
  assert.deepEqual(grupos.map(g => [g.status, g.rotulo, g.ids]), [['aguardando', 'Aguardando pedido', ['b']],
    ['pedida', 'Pedidas', ['a', 'c']], ['cancelada', 'Canceladas', ['d']]]);
  assert.deepEqual(r.gruposPorEtapa([]), []);
});

test('ordenarLista: crescente, decrescente, vazios no fim e desempate', () => {
  const lista = [{ n: 'Beta', c: 'Zé' }, { n: 'álamo', c: '' }, { n: 'Alfa', c: 'Ana' }, { n: 'Cabo', c: 'Ana' }];
  const nomes = (valor, direcao) => r.ordenarLista(lista, valor, direcao, o => o.n).map(o => o.n);
  assert.deepEqual(nomes(o => o.n, 1), ['álamo', 'Alfa', 'Beta', 'Cabo']);
  assert.deepEqual(nomes(o => o.n, -1), ['Cabo', 'Beta', 'Alfa', 'álamo']);
  // Vazio fica por último nas duas direções; empate (Ana) segue o desempate por nome.
  assert.deepEqual(nomes(o => o.c, 1), ['Alfa', 'Cabo', 'Beta', 'álamo']);
  assert.deepEqual(nomes(o => o.c, -1), ['Beta', 'Alfa', 'Cabo', 'álamo']);
  assert.equal(lista[0].n, 'Beta'); // não altera a lista original
});
test('ordenarLista: números e textos com número', () => {
  assert.deepEqual(r.ordenarLista([{ v: 10 }, { v: 9 }, { v: null }], o => o.v, 1, () => '').map(o => o.v), [9, 10, null]);
  assert.deepEqual(r.ordenarLista([{ v: 'Loja 10' }, { v: 'Loja 9' }], o => o.v, 1, () => '').map(o => o.v), ['Loja 9', 'Loja 10']);
});

test('filtrarOficinas: acha por nome, cidade, contato e telefone, sem acento nem caixa', () => {
  const lista = [{ nome: 'Funilaria São João', cidade: 'Cidade A', contato: 'Maria', telefone: '(11) 5555-0001' },
    { nome: 'Pintura Exemplo', cidade: 'Cidade B', contato: '', telefone: '' }];
  const achar = t => r.filtrarOficinas(lista, t).map(o => o.nome);
  assert.deepEqual(achar('sao joao'), ['Funilaria São João']);
  assert.deepEqual(achar('CIDADE b'), ['Pintura Exemplo']);
  assert.deepEqual(achar('maria'), ['Funilaria São João']);
  assert.deepEqual(achar('5555'), ['Funilaria São João']);
  assert.deepEqual(achar('  '), lista.map(o => o.nome)); // busca vazia mostra todas
  assert.deepEqual(achar('inexistente'), []);
});

test('chaveFornecedor: ignora caixa, acento e espaços', () => {
  assert.equal(r.chaveFornecedor('Loja  X '), r.chaveFornecedor('LOJA X'));
  assert.equal(r.chaveFornecedor('Lója x'), r.chaveFornecedor('loja x'));
  assert.equal(r.chaveFornecedor(null), '');
  assert.equal(r.chaveFornecedor('  '), '');
});
