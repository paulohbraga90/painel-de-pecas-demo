const test = require('node:test'), assert = require('node:assert');
const { aplicarEventos } = require('../app/estado.js');
const ev = (id, quando, tipo, dados, extra = {}) => ({ v: 1, id, quando, usuario: 'Ana', tipo, dados, antes: {}, ...extra });
const criar = ev('1', '2026-11-25T10:00:00Z', 'veiculo.criar', {
  veiculo: { id: 'v1', placa: 'AAA0A00', sinistro: '2026-00001', modelo: 'TESTE', tipo: 'carro', oficinaId: 'o1', pdf: null },
  pecas: [{ id: 'p1', quantidade: 1, codigo: 'X1', nome: 'CAPÔ', complemento: '' }] });
const pedir = (id, quando, prazo) => ev(id, quando, 'pecas.pedir', { pecaIds: ['p1'], dataPedido: '2026-11-25', prazo });

test('independe da ordem de leitura e o posterior vence', () => {
  const s = aplicarEventos([pedir('3', '2026-11-25T12:00:00Z', '2026-12-03'), pedir('2', '2026-11-25T11:00:00Z', '2026-11-27'), criar]);
  assert.equal(s.pecas.p1.status, 'pedida');
  assert.equal(s.pecas.p1.prazo, '2026-12-03');
});
test('relógio atrasado: pedido anterior à criação ainda vale', () =>
  assert.equal(aplicarEventos([criar, pedir('2', '2026-11-25T09:00:00Z', '2026-11-27')]).pecas.p1.status, 'pedida'));
test('voltar para aguardando remove o prazo', () => {
  const s = aplicarEventos([criar, pedir('2', '2026-11-25T11:00:00Z', '2026-11-27'),
    ev('3', '2026-11-25T12:00:00Z', 'pecas.voltar', { itens: [{ pecaId: 'p1', destino: 'aguardando' }] }, { motivo: 'erro' })]);
  assert.equal(s.pecas.p1.prazo, null);
  assert.equal(s.pecas.p1.dataPedido, null);
});
test('congelar guarda data e motivo; descongelar limpa', () => {
  const congelar = ev('2', '2026-11-25T12:00:00Z', 'pecas.congelar', { pecaIds: ['p1'] }, { motivo: 'apontamento' });
  const p = aplicarEventos([criar, congelar]).pecas.p1;
  assert.deepEqual([p.status, p.congeladaEm, p.motivoCongelamento], ['congelada', '2026-11-25', 'apontamento']);
  const q = aplicarEventos([criar, congelar, ev('3', '2026-11-25T13:00:00Z', 'pecas.descongelar', { pecaIds: ['p1'] })]).pecas.p1;
  assert.deepEqual([q.status, q.congeladaEm, q.motivoCongelamento], ['aguardando', null, null]);
});
test('não altera os eventos recebidos', () => {
  const copia = JSON.stringify(criar);
  aplicarEventos([criar, ev('2', '2026-11-25T11:00:00Z', 'veiculo.editar', { veiculoId: 'v1', campos: { modelo: 'OUTRO' } })]);
  assert.equal(JSON.stringify(criar), copia);
});
test('evento duplicado conta uma vez', () => assert.equal(Object.keys(aplicarEventos([criar, criar]).pecas).length, 1));
test('inválido, versão nova, tipo ou alvo desconhecido: avisa e segue', () => {
  const s = aplicarEventos([criar, null, { lixo: 1 }, { ...criar, id: '9', v: 2 }, ev('4', '2026-11-25T11:00:00Z', 'x.y', {}),
    ev('5', '2026-11-25T11:00:00Z', 'pecas.cancelar', { pecaIds: ['nao-existe'] }, { motivo: 'm' })]);
  assert.equal(s.pecas.p1.status, 'aguardando');
  assert.equal(s.avisos.length, 5);
});

test('relógio atrasado de outro PC não desfaz o que veio depois', () => {
  const { proximaOrdem } = require('../app/estado.js');
  const lidos = [criar, pedir('2', '2026-11-25T10:01:00.000Z', '2026-11-27'),
    ev('3', '2026-11-25T10:05:00.000Z', 'pecas.entregar', { pecaIds: ['p1'], data: '2026-11-25' })];
  const quando = '2026-11-25T10:01:30.000Z';
  const nf = ev('4', quando, 'pecas.nf', { pecaIds: ['p1'], data: '2026-11-25' }, { ordem: proximaOrdem(lidos, quando) });
  const p = aplicarEventos([...lidos, nf]).pecas.p1;
  assert.deepEqual([p.status, p.dataNF], ['nf', '2026-11-25']);
  assert.equal(nf.quando, quando);
});
test('ordem usa o relógio quando ele já está à frente e ignora registros inválidos', () => {
  const { proximaOrdem } = require('../app/estado.js');
  assert.equal(proximaOrdem([null, { lixo: 1 }, criar], '2026-11-26T00:00:00.000Z'), '2026-11-26T00:00:00.000Z');
  assert.equal(proximaOrdem([{ ...criar, ordem: '2026-11-27T00:00:00.000Z' }], '2026-11-26T00:00:00.000Z'), '2026-11-27T00:00:00.001Z');
});
test('salvar oficina e feriado altera só os campos enviados', () => {
  const s = aplicarEventos([
    ev('1', '2026-11-25T10:00:00Z', 'oficina.salvar', { oficina: { id: 'o1', nome: 'A', telefone: '', ativa: true } }),
    ev('2', '2026-11-25T11:00:00Z', 'oficina.salvar', { oficina: { id: 'o1', ativa: false } }),
    ev('3', '2026-11-25T12:00:00Z', 'oficina.salvar', { oficina: { id: 'o1', telefone: '9' } }),
    ev('4', '2026-11-25T10:00:00Z', 'feriado.salvar', { feriado: { data: '2026-11-30', nome: 'L', ativo: true } }),
    ev('5', '2026-11-25T11:00:00Z', 'feriado.salvar', { feriado: { data: '2026-11-30', ativo: false } })]);
  assert.deepEqual(s.oficinas.o1, { id: 'o1', nome: 'A', telefone: '9', ativa: false });
  assert.deepEqual(s.feriados['2026-11-30'], { data: '2026-11-30', nome: 'L', ativo: false });
});

test('NF pendente, edição de datas e volta de etapa', () => {
  const eventos = [criar, pedir('2', '2026-11-25T11:00:00Z', '2026-11-27'),
    ev('3', '2026-11-25T12:00:00Z', 'pecas.entregar', { pecaIds: ['p1'], data: '2026-11-25' }),
    ev('4', '2026-11-25T13:00:00Z', 'pecas.enviarNF', { pecaIds: ['p1'] })];
  assert.equal(aplicarEventos(eventos).pecas.p1.status, 'nfPendente');
  const datas = ev('5', '2026-11-25T14:00:00Z', 'pecas.datas', { pecaIds: ['p1'], campos: { dataEntrega: '2026-11-24' } });
  const p = aplicarEventos([...eventos, datas]).pecas.p1;
  assert.deepEqual([p.status, p.dataEntrega, p.prazo], ['nfPendente', '2026-11-24', '2026-11-27']);
  const nf = ev('6', '2026-11-25T15:00:00Z', 'pecas.nf', { pecaIds: ['p1'], data: '2026-11-25' });
  const volta = ev('7', '2026-11-25T16:00:00Z', 'pecas.voltar', { itens: [{ pecaId: 'p1', destino: 'nfPendente' }] }, { motivo: 'm' });
  const q = aplicarEventos([...eventos, nf, volta]).pecas.p1;
  assert.deepEqual([q.status, q.dataNF], ['nfPendente', null]);
});

test('encerrar guarda motivo, data e autor; reabrir limpa; peças ficam como estavam', () => {
  const enc = ev('3', '2026-11-25T12:00:00Z', 'veiculo.encerrar', { veiculoId: 'v1', categoria: 'perdaTotal' }, { motivo: 'laudo' });
  const antes = [criar, pedir('2', '2026-11-25T11:00:00Z', '2026-11-27'), enc];
  const s = aplicarEventos(antes);
  assert.deepEqual(s.veiculos.v1.encerrado, { categoria: 'perdaTotal', motivo: 'laudo', em: '2026-11-25', por: 'Ana' });
  assert.equal(s.pecas.p1.status, 'pedida');
  const r = aplicarEventos([...antes, ev('4', '2026-11-25T13:00:00Z', 'veiculo.reabrir', { veiculoId: 'v1' }, { motivo: 'engano' })]);
  assert.equal(r.veiculos.v1.encerrado, null);
});

test('orçamento complementar adiciona peças, substitui a lista da oficina e marca quem trocou', () => {
  const friso = [{ quantidade: 1, codigo: 'F', nome: 'FRISO', complemento: '' }];
  const comp = ev('2', '2026-11-25T11:00:00Z', 'orcamento.complementar', { veiculoId: 'v1',
    pecas: [{ id: 'p2', quantidade: 1, nome: 'GRADE' }], pecasOficina: friso, trocaram: ['p1'] });
  const s = aplicarEventos([criar, comp]);
  assert.deepEqual([s.pecas.p2.status, s.pecas.p1.agoraOficina, s.veiculos.v1.pecasOficina], ['aguardando', true, friso]);
  const manter = ev('3', '2026-11-25T12:00:00Z', 'peca.editar', { pecaId: 'p1', campos: { agoraOficina: false } });
  assert.equal(aplicarEventos([criar, comp, manter]).pecas.p1.agoraOficina, false);
  const outro = ev('4', '2026-11-25T13:00:00Z', 'orcamento.complementar', { veiculoId: 'v1', pecas: [], pecasOficina: [], trocaram: [] });
  const f = aplicarEventos([criar, comp, outro]);
  assert.deepEqual([f.pecas.p1.agoraOficina, f.veiculos.v1.pecasOficina], [false, []]);
});
test('complementar sem PDF não apaga a lista da oficina', () => {
  const base = { ...criar, dados: { ...criar.dados, veiculo: { ...criar.dados.veiculo, pecasOficina: [{ nome: 'X' }] } } };
  const comp = ev('2', '2026-11-25T11:00:00Z', 'orcamento.complementar', { veiculoId: 'v1', pecas: [{ id: 'p2', quantidade: 1, nome: 'G' }] });
  assert.equal(aplicarEventos([base, comp]).veiculos.v1.pecasOficina.length, 1);
});

test('spec 4 e 5: complementar posterior não reativa o alerta de peça mantida', () => {
  const manter = ev('2', '2026-11-25T11:00:00Z', 'peca.editar', { pecaId: 'p1', campos: { agoraOficina: false, mantida: true } });
  const comp = ev('3', '2026-11-25T12:00:00Z', 'orcamento.complementar', { veiculoId: 'v1', pecas: [], trocaram: ['p1'] });
  assert.equal(aplicarEventos([criar, manter, comp]).pecas.p1.agoraOficina, false);
});
test('spec 6: datas não se aplicam a peça que voltou para antes do pedido', () => {
  const volta = ev('3', '2026-11-25T12:00:00Z', 'pecas.voltar', { itens: [{ pecaId: 'p1', destino: 'aguardando' }] }, { motivo: 'm' });
  for (const [tipo, dados] of [['pecas.datas', { pecaIds: ['p1'], campos: { prazo: '2026-12-03' } }], ['pecas.prazo', { pecaIds: ['p1'], prazo: '2026-12-03' }]]) {
    const s = aplicarEventos([criar, pedir('2', '2026-11-25T11:00:00Z', '2026-11-27'), volta, ev('4', '2026-11-25T13:00:00Z', tipo, dados)]);
    assert.equal(s.pecas.p1.prazo, null, tipo);
  }
});
test('spec 6: alteração concorrente não atinge veículo encerrado e é avisada', () => {
  const enc = ev('3', '2026-11-25T12:00:00Z', 'veiculo.encerrar', { veiculoId: 'v1', categoria: 'acordo' });
  const entrega = ev('4', '2026-11-25T13:00:00Z', 'pecas.entregar', { pecaIds: ['p1'], data: '2026-11-25' });
  const s = aplicarEventos([criar, pedir('2', '2026-11-25T11:00:00Z', '2026-11-27'), enc, entrega]);
  assert.equal(s.pecas.p1.status, 'pedida');
  assert.equal(s.avisos.length, 1);
});

test('alteração de oficina cuja criação não foi lida é ignorada com aviso', () => {
  const s = aplicarEventos([ev('2', '2026-11-25T11:00:00Z', 'oficina.salvar', { oficina: { id: 'o9', ativa: false } })]);
  assert.deepEqual([s.oficinas, s.avisos.length], [{}, 1]);
});

const cotar = (id, dados, quando = '2026-11-26T10:00:00Z') => ev(id, quando, 'cotacao.aplicar',
  { veiculoId: 'v1', base: ['p1'], itens: [], oficina: [], novas: [], ...dados });
const comPreco = ev('1b', '2026-11-25T10:30:00Z', 'peca.editar', { pecaId: 'p1', campos: { preco: 500 } });

test('cotação grava preço e fornecedor, guarda o anterior e marca a origem', () => {
  const s = aplicarEventos([criar, comPreco, cotar('2', { itens: [{ pecaId: 'p1', preco: 900, fornecedor: 'LOJA' }] })]);
  assert.deepEqual([s.pecas.p1.preco, s.pecas.p1.precoAnterior, s.pecas.p1.fornecedor, s.pecas.p1.precoDeCotacao], [900, 500, 'LOJA', true]);
  assert.deepEqual(s.avisos, []);
});
test('cotação passa para a oficina sem mudar a etapa e inclui peça nova', () => {
  const nova = { id: 'p2', nome: 'PIVO', quantidade: 1, preco: 100, manual: true, precoDeCotacao: true };
  const s = aplicarEventos([criar, pedir('2', '2026-11-25T11:00:00Z', '2026-11-27'), cotar('3', { oficina: ['p1'], novas: [nova] })]);
  assert.deepEqual([s.pecas.p1.fornecimento, s.pecas.p1.status, s.pecas.p1.fornecimentoManual, s.pecas.p1.fornecimentoEm], ['oficina', 'pedida', true, '2026-11-26']);
  assert.deepEqual([s.pecas.p2.veiculoId, s.pecas.p2.status, s.pecas.p2.precoDeCotacao], ['v1', 'aguardando', true]);
});
test('preço editado depois deixa de ser o da cotação', () => {
  const s = aplicarEventos([criar, cotar('2', { itens: [{ pecaId: 'p1', preco: 900 }] }),
    ev('3', '2026-11-27T10:00:00Z', 'peca.editar', { pecaId: 'p1', campos: { preco: 700 } })]);
  assert.deepEqual([s.pecas.p1.preco, s.pecas.p1.precoDeCotacao], [700, false]);
});
test('peça cancelada fica de fora e o resto da cotação vale', () => {
  const nova = { id: 'p2', nome: 'PIVO', quantidade: 1 };
  const s = aplicarEventos([criar, ev('2', '2026-11-25T11:00:00Z', 'pecas.cancelar', { pecaIds: ['p1'] }),
    cotar('3', { itens: [{ pecaId: 'p1', preco: 900 }], novas: [nova] })]);
  assert.equal(s.pecas.p1.preco, null);
  assert.ok(s.pecas.p2);
  assert.match(s.avisos.join(), /em parte.*cancelada/);
});
test('cotação grava a observação sem mexer no preço', () => {
  const s = aplicarEventos([criar, comPreco, cotar('2', { itens: [{ pecaId: 'p1', observacao: 'VEM NA GRADE' }] })]);
  assert.deepEqual([s.pecas.p1.observacao, s.pecas.p1.preco, s.pecas.p1.precoDeCotacao], ['VEM NA GRADE', 500, false]);
});
