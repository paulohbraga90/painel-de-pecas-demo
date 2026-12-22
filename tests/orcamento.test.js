const test = require('node:test'), assert = require('node:assert');
const o = require('../app/orcamento.js');

// Dados fictícios, com a mesma disposição do relatório Cilia: colunas definidas pelo cabeçalho de cada tabela.
const A = { op: 15, qtd: 132, cod: 153, tit: 202, forn: 376, preco: 434, liq: 525 };
const B = { op: 15, qtd: 98, cod: 122, tit: 194, forn: 352, preco: 417, liq: 517 };
const it = (texto, x, y) => ({ texto, x, y, largura: texto.length * 3 });
const topo = (titulo = 'CASCO - MARCA - MODELO 2020') => [it(titulo, 99, 21), it('Autorizado', 538, 27),
  it('Placa', 86, 51), it('AAA-0A00', 86, 60), it('Evento', 212, 80), it('2026-00001', 212, 89)];
const cabecalho = (y, c) => [it('OPERAÇÕES', c.op, y), it('QTD.', c.qtd, y), it('CÓDIGO', c.cod, y),
  it('TÍTULO', c.tit, y), it('FORNECIMENTO', c.forn, y), it('PREÇO', c.preco, y), it('PREÇO LÍQUIDO', c.liq, y)];
function linha(y, c, { op = 'T', qtd = '1', codigo = '', titulo = ['PEÇA'], forn = 'Associação', cheio = '-', liquido = '-' }) {
  const alturas = { 1: [0], 2: [-3, 3], 3: [-6, 0, 7] }[titulo.length];
  return [op && it(op, c.op + 3, y), qtd && it(qtd, c.qtd, y), codigo && it(codigo, c.cod, y),
    ...titulo.map((t, i) => it(t, c.tit, y + alturas[i])), forn && it(forn, c.forn, y), it(cheio, c.preco, y), it(liquido, c.liq, y)].filter(Boolean);
}
const ler = (...linhas) => o.lerOrcamento([[...topo(), ...cabecalho(282, A), ...linhas.flat()]]);

test('só entra peça T fornecida pela Associação', () => {
  const r = ler(linha(300, A, { codigo: 'A1', titulo: ['CAPÔ'] }),
    linha(320, A, { forn: 'Oficina', titulo: ['FRISO'] }),
    linha(340, A, { op: 'R&I', titulo: ['FORRO'] }),
    linha(360, A, { op: '', titulo: ['MÃO DE OBRA'] }));
  assert.deepEqual(r.pecas, [{ quantidade: 1, codigo: 'A1', nome: 'CAPÔ', complemento: '', preco: null, incompleta: false }]);
});
test('placa, sinistro e modelo', () => {
  const r = ler(linha(300, A, {}));
  assert.deepEqual([r.placa, r.sinistro, r.modelo], ['AAA-0A00', '2026-00001', 'MARCA MODELO 2020']);
});
test('nome em três linhas vira nome e complemento', () => {
  const [p] = ler(linha(300, A, { titulo: ['FAROL DIREITO', '(ARTEB, FOCO', 'DUPLO)'] }), linha(325, A, { forn: 'Oficina' })).pecas;
  assert.deepEqual([p.nome, p.complemento], ['FAROL DIREITO', 'ARTEB, FOCO DUPLO']);
});
test('(TROCA) fica no nome', () =>
  assert.equal(ler(linha(300, A, { titulo: ['PAINEL (TROCA)'] })).pecas[0].nome, 'PAINEL (TROCA)'));
test('rodapé da tabela não entra no nome', () =>
  assert.equal(ler(linha(300, A, {}), [it('Reparação', A.tit + 40, 318)]).pecas[0].nome, 'PEÇA'));
test('colunas deslocadas e continuação na página seguinte', () => {
  const r = o.lerOrcamento([
    [...topo(), ...cabecalho(282, A), ...linha(300, A, { titulo: ['UM'] }), ...cabecalho(779, B), ...linha(800, B, { titulo: ['DOIS'] })],
    [...linha(21, B, { titulo: ['TRÊS'], codigo: 'C3' }), ...cabecalho(639, A), ...linha(660, A, { titulo: ['QUATRO'] })],
  ]);
  assert.deepEqual(r.pecas.map(p => p.nome), ['UM', 'DOIS', 'TRÊS', 'QUATRO']);
  assert.equal(r.pecas[2].codigo, 'C3');
});
test('troca sem fornecimento ou sem quantidade vem como incompleta', () => {
  const r = ler(linha(300, A, { forn: '' }), linha(320, A, { qtd: '' }));
  assert.deepEqual(r.pecas.map(p => p.incompleta), [true, true]);
});
for (const [nome, paginas] of [['sem texto', [[]]], ['texto solto', [[it('Nota fiscal', 20, 20)]]], ['sem tabela', [topo()]]]) {
  test(`recusa PDF ${nome}`, () => assert.throws(() => o.lerOrcamento(paginas), { name: 'OrcamentoNaoReconhecido' }));
}
test('normaliza nomes', () => assert.equal(o.normalizarNome('Grade do Radiador (TROCA)'), 'GRADE DO RADIADOR'));
test('marca dúvidas', () => {
  const d = o.marcarDuvidas([{ nome: 'GRADE', codigo: '1' }, { nome: 'GRADE (TROCA)', codigo: '2' },
    { nome: 'X', codigo: '3' }, { nome: 'Y', codigo: '3' }, { nome: 'Z', codigo: '', incompleta: true }, { nome: 'W', codigo: '' }]);
  assert.deepEqual(d.map(p => p.duvidas), [['Nome repetido'], ['Nome repetido'], ['Código repetido'], ['Código repetido'], ['Leitura incompleta'], []]);
});
test('peças novas respeitam a quantidade de ocorrências', () => {
  const p = { codigo: '1', nome: 'GRADE' };
  assert.deepEqual(o.compararOrcamento([p], [p, { ...p }], []).novas.map(n => n.codigo), ['1']);
});

test('peças T da oficina vêm numa lista à parte', () => {
  const r = ler(linha(300, A, { codigo: 'A1' }), linha(320, A, { forn: 'Oficina', codigo: 'F1', titulo: ['FRISO'] }),
    linha(340, A, { op: 'R&I', forn: 'Oficina', titulo: ['FORRO'] }));
  assert.deepEqual(r.pecas.map(p => p.codigo), ['A1']);
  assert.deepEqual(r.pecasOficina, [{ quantidade: 1, codigo: 'F1', nome: 'FRISO', complemento: '', preco: null }]);
});

const p = (id, codigo, nome, extra = {}) => ({ id, codigo, nome, status: 'aguardando', ...extra });
const trocou = (existentes, assoc, oficina) => o.compararOrcamento(existentes, assoc, oficina).trocaram;
test('avisa a peça que saiu da Associação e passou para a oficina', () => {
  const existentes = [p('a', '111', 'FRISO'), p('b', '222', 'CAPÔ')];
  assert.deepEqual(trocou(existentes, [p('', '222', 'CAPÔ')], [p('', '111', 'FRISO')]), ['a']);
});
test('reconhece a troca mesmo com código manual diferente', () =>
  assert.deepEqual(trocou([p('a', '0000007', 'LANTERNA (TROCA)')], [], [p('', '0000008', 'LANTERNA (2)')]), ['a']));
test('não avisa quando a peça continua na Associação, ainda que a oficina tenha uma de nome igual', () =>
  assert.deepEqual(trocou([p('a', '0000007', 'LANTERNA (TROCA)')], [p('', '0000007', 'LANTERNA (TROCA)')], [p('', '0000008', 'LANTERNA (2)')]), []));
test('não avisa peça cancelada, nem peça que apenas sumiu do orçamento', () => {
  assert.deepEqual(trocou([p('a', '1', 'FRISO', { status: 'cancelada' })], [], [p('', '1', 'FRISO')]), []);
  assert.deepEqual(trocou([p('a', '1', 'FRISO')], [], []), []);
});
test('com duas iguais e só uma mantida, avisa uma', () =>
  assert.deepEqual(trocou([p('a', '1', 'FRISO'), p('b', '1', 'FRISO')], [p('', '1', 'FRISO')], [p('', '1', 'FRISO')]), ['b']));

test('spec 3: código manual que muda não duplica nem acusa troca', () => {
  const atual = [p('a', '0000001', 'PRESILHA')];
  const assoc = [p('', '0000002', 'PRESILHA')];
  assert.deepEqual(o.compararOrcamento(atual, assoc, []).novas, []);
  assert.deepEqual(trocou(atual, assoc, [p('', '0000003', 'PRESILHA')]), []);
});
test('spec 3: peça incluída à mão não é acusada de trocar de fornecedor', () =>
  assert.deepEqual(trocou([p('a', '', 'FRISO', { manual: true })], [], [p('', '1', 'FRISO')]), []));
test('spec 3: nome ou código corrigido na conferência não vira peça nova nem troca', () => {
  const atual = [p('a', '999', 'FRISO CORRIGIDO', { orig: { codigo: '111', nome: 'FRISO' } })];
  assert.deepEqual(o.compararOrcamento(atual, [p('', '111', 'FRISO')], []).novas, []);
  assert.deepEqual(trocou(atual, [p('', '111', 'FRISO')], [p('', '5', 'FRISO')]), []);
});
test('spec 4: peça mantida na Associação não volta a ser acusada', () =>
  assert.deepEqual(trocou([p('a', '111', 'FRISO', { mantida: true })], [], [p('', '111', 'FRISO')]), []));

test('vale o preço líquido, e "-" fica sem preço', () => {
  const r = ler(linha(300, A, { cheio: 'R$ 10,00', liquido: 'R$ 8,00' }), linha(320, A, { forn: 'Oficina', cheio: 'R$ 5,00' }));
  assert.equal(r.pecas[0].preco, 800);
  assert.equal(r.pecasOficina[0].preco, null);
});
test('lê os totais líquidos de peças do documento', () => {
  const resumo = [it('Líquido de Peças (Oficina)', 430, 600), it('R$ 2.345,67', 560, 601),
    it('Líquido de Peças (Associação)', 430, 650), it('R$ 12.345,67', 560, 650)];
  assert.deepEqual(ler(linha(300, A, {}), resumo).totais, { associacao: 1234567, oficina: 234567 });
  assert.deepEqual(ler(linha(300, A, {})).totais, { associacao: null, oficina: null });
});
test('confere a soma por unidade com o total do documento', () => {
  const lido = documento => ({ pecas: [{ preco: 800, quantidade: 2 }], pecasOficina: [], totais: { associacao: documento, oficina: null } });
  assert.deepEqual(o.conferirTotais(lido(1600)), []);
  assert.deepEqual(o.conferirTotais(lido(1700)), [{ fornecimento: 'associacao', lido: 1600, documento: 1700 }]);
});

const l = (nome, preco = 1000, extra = {}) => ({ quantidade: 1, codigo: nome, nome, complemento: '', preco, ...extra });
// Como as peças ficam depois da primeira importação.
const importadas = (assoc, oficina = []) => o.compararOrcamento([], assoc, oficina).novas
  .map((n, i) => ({ ...n, id: 'p' + i, status: 'aguardando' }));
const VAZIO = { novas: [], atualizacoes: [], trocaram: [], removidas: [] };

test('peças novas levam fornecimento, preço do orçamento e origem', () => {
  const [a, f] = importadas([l('CAPÔ')], [l('FRISO', null, { quantidade: null, nome: '' })]);
  assert.deepEqual([a.fornecimento, a.noOrcamento, a.preco, a.precoOrcamento, a.orig], ['associacao', 'associacao', 1000, 1000, { codigo: 'CAPÔ', nome: 'CAPÔ' }]);
  assert.deepEqual([f.fornecimento, f.quantidade, f.nome], ['oficina', 1, 'FRISO']);
  assert.deepEqual(o.compararOrcamento([], [l('X', 1, { manual: true })], []).novas[0].noOrcamento, undefined);
});
test('o mesmo orçamento duas vezes não muda nada, mesmo com peças iguais de preços diferentes', () => {
  const assoc = [l('GRADE', 100), l('GRADE', 200)], oficina = [l('FRISO', 300)];
  assert.deepEqual(o.compararOrcamento(importadas(assoc, oficina), assoc, oficina), VAZIO);
});
test('preço mudou no orçamento: atualiza', () => {
  const r = o.compararOrcamento(importadas([l('CAPÔ', 1000)]), [l('CAPÔ', 800)], []);
  assert.deepEqual(r.atualizacoes, [{ pecaId: 'p0', campos: { preco: 800, precoOrcamento: 800 } }]);
});
test('preço corrigido à mão só é trocado se o orçamento mudar', () => {
  const atuais = importadas([l('CAPÔ', 1000)]).map(p => ({ ...p, preco: 900 }));
  assert.deepEqual(o.compararOrcamento(atuais, [l('CAPÔ', 1000)], []), VAZIO);
  assert.equal(o.compararOrcamento(atuais, [l('CAPÔ', 700)], []).atualizacoes[0].campos.preco, 700);
});
test('peça antiga sem preço recebe o do orçamento; linha sem preço não apaga', () => {
  const antiga = [p('a', '1', 'FRISO')];
  assert.equal(o.compararOrcamento(antiga, [p('', '1', 'FRISO', { preco: 500 })], []).atualizacoes[0].campos.preco, 500);
  assert.deepEqual(o.compararOrcamento(importadas([l('CAPÔ')]), [l('CAPÔ', null)], []), VAZIO);
});
test('passou para a oficina no orçamento: alerta sem duplicar, salvo decisão do painel', () => {
  const atuais = importadas([l('FRISO')]);
  const r = o.compararOrcamento(atuais, [], [l('FRISO')]);
  assert.deepEqual([r.trocaram, r.novas, r.removidas], [['p0'], [], []]);
  const decidida = o.compararOrcamento([{ ...atuais[0], fornecimentoManual: true }], [], [l('FRISO')]);
  assert.deepEqual([decidida.trocaram, decidida.novas], [[], []]);
});
test('voltou para a Associação no orçamento: passa a ser acompanhada, salvo decisão do painel', () => {
  const atuais = importadas([], [l('FRISO')]);
  assert.equal(o.compararOrcamento(atuais, [l('FRISO')], []).atualizacoes[0].campos.fornecimento, 'associacao');
  const r = o.compararOrcamento([{ ...atuais[0], fornecimentoManual: true }], [l('FRISO')], []);
  assert.deepEqual([r.atualizacoes[0].campos.fornecimento, r.novas], [undefined, []]);
});
test('movida para a oficina no painel e ainda na Associação: não volta nem duplica, preço atualiza', () => {
  const atuais = importadas([l('FRISO', 1000)]).map(p => ({ ...p, fornecimento: 'oficina', fornecimentoManual: true }));
  assert.deepEqual(o.compararOrcamento(atuais, [l('FRISO', 800)], []),
    { ...VAZIO, atualizacoes: [{ pecaId: 'p0', campos: { preco: 800, precoOrcamento: 800 } }] });
});
test('peça da oficina que sumiu é removida e pode voltar; a movida no painel fica', () => {
  const atuais = importadas([], [l('FRISO')]);
  assert.deepEqual(o.compararOrcamento(atuais, [], []).removidas, ['p0']);
  assert.deepEqual(o.compararOrcamento([{ ...atuais[0], fornecimentoManual: true }], [], []).removidas, []);
  assert.equal(o.compararOrcamento([{ ...atuais[0], status: 'cancelada' }], [], [l('FRISO')]).novas.length, 1);
});

test('arquivo solto: aceita um PDF, avisa o resto e ignora sem edição ou com janela aberta', () => {
  const pdf = { name: 'a.pdf', type: 'application/pdf' }, semTipo = { name: 'A.PDF', type: '' };
  assert.deepEqual(o.arquivoSolto([pdf], true, false), { arquivo: pdf });
  assert.deepEqual(o.arquivoSolto([semTipo], true, false), { arquivo: semTipo });
  assert.match(o.arquivoSolto([{ name: 'foto.png', type: 'image/png' }], true, false).aviso, /PDF/);
  assert.match(o.arquivoSolto([pdf, pdf], true, false).aviso, /um PDF por vez/);
  for (const caso of [[[pdf], false, false], [[pdf], true, true], [[], true, false]]) assert.deepEqual(o.arquivoSolto(...caso), {});
});
test('preço corrigido na conferência vale, e o do orçamento continua registrado', () => {
  const linha = l('CAPÔ', 1000, { corrigido: 900 });
  const [nova] = o.compararOrcamento([], [linha], []).novas;
  assert.deepEqual([nova.preco, nova.precoOrcamento, 'corrigido' in nova], [900, 1000, false]);
  const atuais = importadas([l('CAPÔ', 1000)]);
  assert.deepEqual(o.compararOrcamento(atuais, [linha], []).atualizacoes, [{ pecaId: 'p0', campos: { preco: 900 } }]);
  assert.deepEqual(o.compararOrcamento([{ ...nova, id: 'p0', status: 'aguardando' }], [linha], []), VAZIO);
  assert.deepEqual(o.compararOrcamento([{ ...nova, id: 'p0', status: 'aguardando' }], [l('CAPÔ', 1000)], []), VAZIO);
});

test('peças iguais reordenadas no orçamento mantêm cada uma o seu preço', () => {
  const atuais = importadas([l('GRADE', 100), l('GRADE', 200)]);
  assert.deepEqual(o.compararOrcamento(atuais, [l('GRADE', 200), l('GRADE', 100)], []), VAZIO);
  const r = o.compararOrcamento(atuais, [l('GRADE', 200), l('GRADE', 150)], []);
  assert.deepEqual(r.atualizacoes, [{ pecaId: 'p0', campos: { preco: 150, precoOrcamento: 150 } }]);
});

test('quantidade ilegível conta como 1 na conferência, como nos totais', () => {
  const lido = { pecas: [{ preco: 800, quantidade: null }], pecasOficina: [], totais: { associacao: 800, oficina: null } };
  assert.deepEqual(o.conferirTotais(lido), []);
});

test('preço digitado antes de a peça vir com preço de um PDF prevalece', () => {
  const antiga = [p('a', '1', 'FRISO', { preco: 900 })];
  const linhaPdf = preco => [p('', '1', 'FRISO', { preco })];
  const primeira = o.compararOrcamento(antiga, linhaPdf(1000), []).atualizacoes;
  assert.deepEqual(primeira, [{ pecaId: 'a', campos: { precoOrcamento: 1000 } }]);
  const anotada = [{ ...antiga[0], precoOrcamento: 1000 }];
  assert.deepEqual(o.compararOrcamento(anotada, linhaPdf(1000), []).atualizacoes, []);
  assert.equal(o.compararOrcamento(anotada, linhaPdf(800), []).atualizacoes[0].campos.preco, 800);
});
test('peça cancelada não toma a linha da peça igual ativa', () => {
  const [a, b] = importadas([l('GRADE', 100), l('GRADE', 100)]);
  const atuais = [{ ...a, status: 'cancelada' }, b];
  assert.deepEqual(o.compararOrcamento(atuais, [l('GRADE', 150)], []).atualizacoes.map(x => x.pecaId), ['p1']);
  const diferentes = [{ ...a, status: 'cancelada' }, { ...b, preco: 200, precoOrcamento: 200 }];
  assert.deepEqual(o.compararOrcamento(diferentes, [l('GRADE', 100)], []).atualizacoes.map(x => x.pecaId), ['p1']);
});

test('peça incluída à mão não é casada com linha da oficina de mesmo nome', () => {
  const manual = p('m', '', 'PRESILHA', { manual: true });
  const r = o.compararOrcamento([manual], [], [l('PRESILHA', 5000)]);
  assert.deepEqual([r.atualizacoes, r.novas.map(n => n.fornecimento)], [[], ['oficina']]);
  const movida = { ...manual, fornecimento: 'oficina', fornecimentoManual: true };
  assert.deepEqual(o.compararOrcamento([movida], [l('PRESILHA', 5000)], []).novas, []);
});
test('sem o total no documento, a conferência avisa em vez de calar', () => {
  const lido = { pecas: [{ preco: 800, quantidade: 1 }], pecasOficina: [], totais: { associacao: null, oficina: null } };
  assert.deepEqual(o.conferirTotais(lido), [{ fornecimento: 'associacao', lido: 800, documento: null }]);
});
const campo = (lida, extra = {}) => ({ incluir: true, lida, origem: lida && { codigo: lida.codigo, nome: lida.nome },
  quantidade: '1', codigo: lida?.codigo || '', nome: lida?.nome || 'NOVA', complemento: '', preco: lida ? '10,00' : '', ...extra });
test('conferência: só as marcadas viram peça, e o preço corrigido acompanha a linha do PDF', () => {
  const capo = l('CAPÔ'), grade = l('GRADE'), farol = l('FAROL');
  const r = o.lerConferencia([campo(capo, { preco: '9,00' }), campo(grade, { incluir: false, preco: '1,00' }), campo(farol),
    campo(null, { preco: '2,50', quantidade: '3' })], [capo, grade, farol]);
  assert.deepEqual(r.pecas.map(x => [x.nome, x.preco, x.corrigido, x.manual]),
    [['CAPÔ', 1000, 900, undefined], ['FAROL', 1000, undefined, undefined], ['NOVA', 250, undefined, true]]);
  assert.equal(r.pecas[2].quantidade, 3);
  assert.deepEqual(r.lidas.map(x => x.corrigido), [900, undefined, undefined]);
  assert.equal(r.invalido, '');
  assert.equal(o.lerConferencia([campo(capo, { preco: 'xx' })], [capo]).invalido, 'CAPÔ');
});
test('complemento: linha desmarcada não entra, mas o resto do PDF continua valendo', () => {
  const atuais = importadas([l('CAPÔ', 1000)]);
  const lido = { pecas: [l('CAPÔ', 800), l('GRADE'), l('FAROL')], pecasOficina: [l('FRISO')] };
  const r = o.planejarComplemento(atuais, [lido.pecas[0], lido.pecas[2]], lido, true);
  assert.deepEqual(r.novas.map(n => [n.nome, n.fornecimento]), [['FAROL', 'associacao'], ['FRISO', 'oficina']]);
  assert.equal(r.atualizacoes[0].campos.preco, 800);
});
test('complemento sem PDF só acrescenta peças', () => {
  const r = o.planejarComplemento(importadas([], [l('FRISO')]), [l('NOVA', 1, { manual: true })], { pecas: [] }, false);
  assert.deepEqual([r.novas.map(n => n.nome), r.atualizacoes, r.removidas, r.trocaram], [['NOVA'], [], [], []]);
});

test('orçamento posterior não substitui o preço vindo da cotação', () => {
  const atual = { id: 'p1', nome: 'CAPÔ', codigo: 'A1', status: 'aguardando', preco: 900, precoOrcamento: 500, precoDeCotacao: true };
  const r = o.compararOrcamento([atual], [{ nome: 'CAPÔ', codigo: 'A1', quantidade: 1, preco: 700 }], []);
  assert.deepEqual(r.atualizacoes, [{ pecaId: 'p1', campos: { precoOrcamento: 700 } }]);
  const corrigido = o.compararOrcamento([atual], [{ nome: 'CAPÔ', codigo: 'A1', quantidade: 1, preco: 700, corrigido: 800 }], []);
  assert.equal(corrigido.atualizacoes[0].campos.preco, 800);
});

test('peça criada pela cotação é reconhecida pelo código no orçamento seguinte', () => {
  const nova = { id: 'p1', nome: 'PARABARRO DIANT DIR', codigo: '53326099', status: 'aguardando', manual: true, preco: 900, precoDeCotacao: true };
  const doCilia = { nome: 'PARA-BARRO DIANTEIRO DIREITO', codigo: '53326099', quantidade: 1, preco: 700 };
  const r = o.compararOrcamento([nova], [doCilia], []);
  assert.deepEqual([r.novas, r.atualizacoes], [[], [{ pecaId: 'p1', campos: { precoOrcamento: 700 } }]]);
  const depois = o.compararOrcamento([{ ...nova, precoOrcamento: 700 }], [doCilia], []);
  assert.deepEqual([depois.novas, depois.atualizacoes], [[], []]);
  // Código repetido não identifica: nada é casado por ele.
  assert.equal(o.compararOrcamento([nova], [doCilia, { ...doCilia, nome: 'OUTRA' }], []).novas.length, 2);
});

const erroNome = (name, message = 'x') => Object.assign(new Error(message), { name });
test('descreverFalha: PDF com senha, danificado e não reconhecido têm aviso próprio', () => {
  assert.equal(o.descreverFalha(erroNome('PasswordException')).titulo, 'PDF protegido por senha');
  for (const nome of ['InvalidPDFException', 'MissingPDFException', 'FormatError']) {
    assert.equal(o.descreverFalha(erroNome(nome)).titulo, 'PDF danificado', nome);
  }
  const real = (() => { try { o.lerOrcamento([[]]); } catch (e) { return e; } })();
  assert.equal(o.descreverFalha(real).titulo, 'PDF não reconhecido');
});
test('descreverFalha: erro desconhecido mostra o erro real no detalhe', () => {
  const f = o.descreverFalha(new TypeError('x is not a function'));
  assert.equal(f.titulo, 'Erro ao ler o PDF');
  assert.equal(f.detalhe, 'TypeError: x is not a function');
});
test('descreverFalha: entradas estranhas não lançam exceção', () => {
  for (const valor of [undefined, null, 'texto', {}, { name: 'X' }]) assert.equal(o.descreverFalha(valor).titulo, 'Erro ao ler o PDF');
  assert.match(o.descreverFalha(null).detalhe, /^Error: /);
});
test('descreverFalha: detalhe é curto e sem quebras de linha', () => {
  const f = o.descreverFalha(erroNome('Error', `a\nb${'c'.repeat(500)}`));
  assert.ok(f.detalhe.length <= 200 && !f.detalhe.includes('\n'));
});
