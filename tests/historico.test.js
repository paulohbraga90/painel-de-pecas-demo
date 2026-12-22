const test = require('node:test'), assert = require('node:assert');
const { aplicarEventos } = require('../app/estado.js');
const { linhas } = require('../app/historico.js');

const ev = (id, quando, tipo, dados, extra = {}) => ({ v: 1, id, quando, usuario: 'Ana', tipo, dados, antes: {}, ...extra });
const eventos = [
  ev('1', '2026-11-20T12:00:00Z', 'oficina.salvar', { oficina: { id: 'o1', nome: 'Oficina A', ativa: true } }),
  ev('2', '2026-11-21T12:00:00Z', 'veiculo.criar', {
    veiculo: { id: 'v1', placa: 'AAA-0A00', sinistro: '2026-00001', modelo: 'TESTE', tipo: 'carro', oficinaId: 'o1', pdf: null },
    pecas: [{ id: 'p1', quantidade: 1, nome: 'CAPÔ' }, { id: 'p2', quantidade: 1, nome: 'FAROL' }] }),
  ev('3', '2026-11-25T12:00:00Z', 'pecas.prazo', { pecaIds: ['p1', 'p2'], prazo: '2026-12-01' },
    { usuario: 'Bia', antes: { p1: { prazo: '2026-11-27' }, p2: { prazo: '2026-11-27' } } }),
];
const ver = filtros => linhas(eventos, aplicarEventos(eventos), filtros);

test('mais recente primeiro, uma linha por evento', () => assert.deepEqual(ver().map(l => l.usuario), ['Bia', 'Ana', 'Ana']));
test('prazo mostra antes e depois, citando as peças', () => {
  const [l] = ver();
  assert.match(l.descricao, /CAPÔ.*FAROL/);
  assert.match(l.antes, /27\/11\/2026/);
  assert.match(l.depois, /01\/12\/2026/);
  assert.equal(l.placa, 'AAA-0A00');
});
test('filtra por placa sem hífen', () => assert.equal(ver({ placa: 'aaa0a00' }).length, 2));
test('filtra por usuário', () => assert.equal(ver({ usuario: 'Bia' }).length, 1));
test('período inclusivo', () => {
  assert.equal(ver({ de: '2026-11-21', ate: '2026-11-25' }).length, 2);
  assert.equal(ver({ de: '2026-11-25', ate: '2026-11-25' }).length, 1);
});
test('edição mostra o nome da oficina e o motivo aparece', () => {
  const e = ev('4', '2026-11-26T12:00:00Z', 'veiculo.editar', { veiculoId: 'v1', campos: { oficinaId: 'o1' } },
    { antes: { v1: { oficinaId: 'o1' } }, motivo: 'troca' });
  const [l] = linhas([...eventos, e], aplicarEventos([...eventos, e]));
  assert.equal(l.depois, 'Oficina: Oficina A');
  assert.equal(l.motivo, 'troca');
});
test('registro inválido ou desconhecido não quebra o histórico', () =>
  assert.equal(linhas([null, { lixo: 1 }, ev('9', '2026-11-26T12:00:00Z', 'x.y', {}), ...eventos], aplicarEventos(eventos)).length, 3));

test('alteração parcial de oficina cita o nome', () => {
  const e = ev('5', '2026-11-26T12:00:00Z', 'oficina.salvar', { oficina: { id: 'o1', ativa: false } }, { antes: { o1: { ativa: true } } });
  const [l] = linhas([...eventos, e], aplicarEventos([...eventos, e]));
  assert.equal(l.descricao, 'Oficina salva: Oficina A');
});

test('edição de datas mostra antes e depois', () => {
  const e = ev('6', '2026-11-26T12:00:00Z', 'pecas.datas', { pecaIds: ['p1'], campos: { dataEntrega: '2026-11-24' } },
    { antes: { p1: { dataEntrega: '2026-11-20' } } });
  const [l] = linhas([...eventos, e], aplicarEventos(eventos));
  assert.deepEqual([l.descricao, l.antes, l.depois], ['Datas alteradas: CAPÔ', 'Entrega: 20/11/2026', 'Entrega: 24/11/2026']);
});
test('envio para NF pendente', () => {
  const e = ev('7', '2026-11-26T12:00:00Z', 'pecas.enviarNF', { pecaIds: ['p1'] }, { antes: { p1: { status: 'entregue' } } });
  assert.equal(linhas([...eventos, e], aplicarEventos(eventos))[0].depois, 'Situação: NF pendente');
});

test('encerramento e reabertura aparecem com placa, categoria e motivo', () => {
  const enc = ev('8', '2026-11-26T12:00:00Z', 'veiculo.encerrar', { veiculoId: 'v1', categoria: 'perdaTotal' }, { motivo: 'laudo' });
  const re = ev('9', '2026-11-26T13:00:00Z', 'veiculo.reabrir', { veiculoId: 'v1' },
    { motivo: 'engano', antes: { v1: { encerrado: { categoria: 'perdaTotal' } } } });
  const todos = [...eventos, enc, re];
  const [b, a] = linhas(todos, aplicarEventos(todos));
  assert.deepEqual([a.placa, a.depois, a.motivo], ['AAA-0A00', 'Encerrado: Perda total', 'laudo']);
  assert.deepEqual([b.descricao, b.antes, b.depois], ['Veículo reaberto', 'Encerrado: Perda total', 'Em andamento']);
});

test('orçamento complementar resume o que mudou', () => {
  const e = ev('10', '2026-11-26T12:00:00Z', 'orcamento.complementar', { veiculoId: 'v1',
    pecas: [{ id: 'p9', nome: 'GRADE' }], pecasOficina: [{ nome: 'FRISO' }], trocaram: ['p1'] });
  const [l] = linhas([...eventos, e], aplicarEventos([...eventos, e]));
  assert.equal(l.descricao, 'Orçamento complementar: GRADE');
  assert.equal(l.depois, 'Peças novas: 1; Fornecidas pela oficina: FRISO; Conferir fornecimento: CAPÔ');
  assert.equal(l.placa, 'AAA-0A00');
});

test('spec 1: histórico do complementar mostra os itens antes e depois', () => {
  const e = ev('11', '2026-11-26T12:00:00Z', 'orcamento.complementar',
    { veiculoId: 'v1', pecas: [], pecasOficina: [{ nome: 'GRADE' }], trocaram: [] },
    { antes: { v1: { pecasOficina: [{ nome: 'FRISO' }, { nome: 'SUPORTE' }] }, p1: { agoraOficina: true } } });
  const [l] = linhas([...eventos, e], aplicarEventos([...eventos, e]));
  assert.equal(l.antes, 'Fornecidas pela oficina: FRISO, SUPORTE; Em conferência: CAPÔ');
  assert.match(l.depois, /Fornecidas pela oficina: GRADE/);
});

test('fornecimento, fornecedor e preço aparecem legíveis', () => {
  const de = (tipo, dados, antes) => {
    const todos = [...eventos, ev('8', '2026-11-26T12:00:00Z', tipo, dados, { antes })];
    return linhas(todos, aplicarEventos(todos))[0];
  };
  const f = de('pecas.fornecimento', { pecaIds: ['p1'], destino: 'oficina' }, { p1: { fornecimento: 'associacao', prazo: null } });
  assert.match(f.descricao, /^Fornecimento alterado/);
  assert.match(f.antes, /Associação/);
  assert.match(f.depois, /Oficina/);
  assert.match(de('pecas.fornecedor', { pecaIds: ['p1'], fornecedor: 'Auto Peças' }, { p1: { fornecedor: '' } }).descricao, /^Fornecedor alterado/);
  const p = de('peca.editar', { pecaId: 'p1', campos: { preco: 800 } }, { p1: { preco: 1000 } });
  assert.match(p.antes, /10,00/);
  assert.match(p.depois, /R\$ 8,00/);
});

test('complemento mostra mudança de preço e peças removidas', () => {
  const e = ev('8', '2026-11-26T12:00:00Z', 'orcamento.complementar',
    { veiculoId: 'v1', pecas: [], atualizacoes: [{ pecaId: 'p1', campos: { preco: 800 } }], removidas: ['p2'] },
    { antes: { p1: { preco: 1000, fornecimento: 'associacao' }, p2: { status: 'aguardando' } } });
  const [linha] = linhas([...eventos, e], aplicarEventos([...eventos, e]));
  assert.match(linha.depois.replace(/\u00a0/g, ' '), /CAPÔ: R\$ 10,00 → R\$ 8,00/);
  assert.match(linha.depois, /Removidas do orçamento: FAROL/);
});

test('preço apagado e peça mantida aparecem com texto atual', () => {
  const ver = e => { const todos = [...eventos, e]; return linhas(todos, aplicarEventos(todos))[0]; };
  const apagado = ver(ev('8', '2026-11-26T12:00:00Z', 'orcamento.complementar',
    { veiculoId: 'v1', pecas: [], atualizacoes: [{ pecaId: 'p1', campos: { preco: null } }] }, { antes: { p1: { preco: 1000 } } }));
  assert.match(apagado.depois, /→ —/);
  assert.match(ver(ev('9', '2026-11-26T12:00:00Z', 'peca.editar', { pecaId: 'p1', campos: { mantida: true } })).depois, /Mantida na Associação/);
});

test('o mesmo registro em dois arquivos aparece uma vez', () => {
  const copia = [...eventos, { ...eventos[0] }];
  assert.equal(linhas(copia, aplicarEventos(copia)).length, 3);
});

test('cotação aplicada mostra preço, fornecedor, oficina e peças novas', () => {
  const cotacao = ev('9', '2026-11-26T12:00:00Z', 'cotacao.aplicar', {
    veiculoId: 'v1', base: ['p1', 'p2'], itens: [{ pecaId: 'p1', preco: 90000, fornecedor: 'LOJA' }], oficina: ['p2'],
    novas: [{ id: 'p3', nome: 'PIVO', quantidade: 1 }] }, { antes: { p1: { preco: 50000, fornecedor: '' } }, motivo: 'Informado na cotação' });
  const todos = [...eventos, cotacao];
  const [l] = linhas(todos, aplicarEventos(todos));
  assert.match(l.descricao, /^Cotação aplicada/);
  assert.match(l.depois, /CAPÔ: R\$ 500,00 → R\$ 900,00.*CAPÔ: fornecedor LOJA.*Passaram para a oficina: FAROL.*Peças novas: PIVO/);
  assert.equal(l.placa, 'AAA-0A00');
});
test('cotação mostra a observação gravada', () => {
  const cotacao = ev('9', '2026-11-26T12:00:00Z', 'cotacao.aplicar',
    { veiculoId: 'v1', base: ['p1', 'p2'], itens: [{ pecaId: 'p1', observacao: 'VEM NA GRADE' }], oficina: [], novas: [] },
    { antes: { p1: { observacao: null } } });
  const todos = [...eventos, cotacao];
  assert.match(linhas(todos, aplicarEventos(todos))[0].depois, /CAPÔ: observação "VEM NA GRADE"/);
});
test('evento com muitas peças traz um resumo curto', () => {
  const pecas = ['A', 'B', 'C', 'D'].map((nome, i) => ({ id: 'n' + i, nome, quantidade: 1 }));
  const muitas = ev('9', '2026-11-26T12:00:00Z', 'pecas.adicionar', { veiculoId: 'v1', pecas });
  const todos = [...eventos, muitas];
  const [l, antiga] = linhas(todos, aplicarEventos(todos));
  assert.equal(l.resumo, 'Peças adicionadas: 4 peças');
  assert.equal(l.descricao, 'Peças adicionadas: A, B, C, D');
  assert.equal(antiga.resumo, '');
});
