const test = require('node:test'), assert = require('node:assert');
const c = require('../app/cotacao.js');

const t = (texto, x, y, largura = texto.length * 4.5, altura = 7.2) => ({ texto, x, y, largura, altura });
const area = (cor, x0, x1, y) => ({ cor, x0, x1, y0: y - 7, y1: y + 2 });
const cabecalho = [t('COTAÇÃO DE PEÇAS', 376, 49), t('PLACA:', 123, 73), t('ABC-1D23', 155, 73), t('ORÇAMENTOS', 563, 100),
  t('LOJA UM', 435, 111), t('LOJA DOIS', 529, 111), t('ITEM', 66, 118), t('QUANT.', 91, 118), t('COD.', 142, 118),
  t('R$ UNIT.', 413, 138, 28), t('R$ TOTAL', 465, 138, 32), t('R$ UNIT.', 513, 138, 28), t('R$ TOTAL', 557, 138, 32),
  t('TOTAL', 562, 503), t('GERAL:', 597, 503)];
const peca = (n, y, { qtd = '1', cod = '', nome, extra = [] } = {}) => [t(String(n).padStart(2, '0'), 69, y),
  ...(qtd ? [t(qtd, 86, y, 4)] : []), ...(cod ? [t(cod, 123, y)] : []), ...(nome ? [t(nome, 178, y)] : []), ...extra];
const ler = (itens, cores = [], total) => c.lerCotacao([[...cabecalho, ...itens, ...(total ? [t(total, 690, 503, 40)] : [])]], [cores]);
const unica = (...a) => ler(...a).linhas[0];

test('azul no total usa a coluna e divide pela quantidade', () => {
  const r = ler(peca(1, 147, { qtd: '2', cod: '53326099', nome: 'PARABARRO ( XIS )', extra: [t('R$ 300,00', 547, 147, 40)] }),
    [area('azul', 545, 597, 147)], 'R$ 300,00');
  assert.deepEqual([r.placa, r.soma, r.totalGeral], ['ABC-1D23', 30000, 30000]);
  assert.deepEqual([r.linhas[0].fornecedor, r.linhas[0].preco, r.linhas[0].duvidas], ['LOJA DOIS', 15000, []]);
  assert.deepEqual([r.linhas[0].codigo, r.linhas[0].quantidade, r.linhas[0].item], ['53326099', 2, 1]);
});
test('azul na unidade usa o nome entre parênteses, mesmo em área que pega a descrição', () => {
  const l = unica(peca(1, 147, { nome: 'PIVO ( XIS )', extra: [t('R$ 85,14', 398, 147, 36)] }), [area('azul', 176, 456, 147)]);
  assert.deepEqual([l.fornecedor, l.preco, l.nome], ['XIS', 8514, 'PIVO ( XIS )']);
});
test('"R$" separado do valor é lido na coluna do total', () => {
  const l = unica(peca(1, 147, { nome: 'CAPO', extra: [t('R$', 459, 147, 8), t('1.569,00', 478, 147, 30)] }), [area('azul', 456, 505, 147)]);
  assert.deepEqual([l.fornecedor, l.preco], ['LOJA UM', 156900]);
});
test('texto da linha meio ponto acima do número do item é da mesma linha', () => {
  const l = unica([t('02', 69, 156), t('1', 86, 155, 4), t('PARABARRO', 178, 155), t('R$ 10,00', 547, 155, 36)], [area('azul', 545, 597, 156)]);
  assert.deepEqual([l.nome, l.preco], ['PARABARRO', 1000]);
});
test('parênteses em letra pequena é complemento', () => {
  const l = unica(peca(1, 147, { nome: 'FAROL DIREITO', extra: [t('(HALOGENO)', 235, 147, 30, 4.1)] }));
  assert.deepEqual([l.nome, l.complemento], ['FAROL DIREITO', 'HALOGENO']);
});
test('unidade em azul sem parênteses é dúvida', () => {
  const l = unica(peca(1, 147, { nome: 'PIVO', extra: [t('R$ 85,14', 398, 147, 36)] }), [area('azul', 396, 456, 147)]);
  assert.deepEqual([l.duvidas, l.preco, l.fornecedor], [['Fornecedor não indicado entre parênteses'], null, '']);
});
test('duas escolhas em azul não escolhem nenhuma', () => {
  const r = ler(peca(1, 147, { nome: 'CAPO', extra: [t('R$ 10,00', 465, 147, 36), t('R$ 20,00', 547, 147, 36)] }),
    [area('azul', 456, 505, 147), area('azul', 545, 597, 147)]);
  assert.deepEqual([r.linhas[0].duvidas, r.linhas[0].preco, r.soma], [['Duas escolhas em azul'], null, 3000]);
});
test('célula azul sem valor é dúvida', () =>
  assert.deepEqual(unica(peca(1, 147, { nome: 'CAPO' }), [area('azul', 545, 597, 147)]).duvidas, ['Célula azul sem valor']));
test('linha amarela é observação da peça, não fornecimento pela oficina', () => {
  for (const [de, ate] of [[176, 397], [396, 779]]) {
    const l = unica(peca(1, 147, { nome: 'FRISO ( VEM NA GRADE )' }), [area('amarelo', de, ate, 147)]);
    assert.deepEqual([l.destaque, l.oficina], [true, false]);
  }
  assert.equal(unica(peca(1, 147, { nome: 'CAPO' })).destaque, false);
});
test('oficina escrita no nome é da oficina', () =>
  assert.equal(unica(peca(1, 147, { nome: 'CAPO - FORNECIDO PELA OFICINA' })).oficina, true));
test('oficina com valor em azul é dúvida', () => {
  const l = unica(peca(1, 147, { nome: 'CAPO OFICINA', extra: [t('R$ 10,00', 547, 147, 36)] }), [area('azul', 545, 597, 147)]);
  assert.deepEqual([l.oficina, l.preco, l.duvidas], [false, null, ['Marcada como oficina e com valor em azul']]);
});
test('sem cor nada é escolhido', () => {
  const l = unica(peca(1, 147, { nome: 'CAPO', extra: [t('R$ 10,00', 547, 147, 36)] }));
  assert.deepEqual([l.oficina, l.fornecedor, l.preco, l.duvidas], [false, '', null, []]);
});
test('quantidade vazia é apontada e vale o total', () => {
  const l = unica(peca(1, 147, { qtd: '', nome: 'PIVO', extra: [t('R$ 65,00', 547, 147, 36)] }), [area('azul', 545, 597, 147)]);
  assert.deepEqual([l.quantidade, l.preco, l.duvidas], [null, 6500, ['Quantidade vazia']]);
});
test('divisão que não fecha é arredondada e apontada', () => {
  const l = unica(peca(1, 147, { qtd: '3', nome: 'GRAMPO', extra: [t('R$ 100,00', 547, 147, 40)] }), [area('azul', 545, 597, 147)]);
  assert.deepEqual([l.preco, l.duvidas], [3333, ['Valor arredondado']]);
});
test('linha sem nome nem código não é peça', () =>
  assert.deepEqual(ler([...peca(1, 147, { nome: 'CAPO' }), t('37', 69, 449), t('NOVO', 598, 449)]).linhas.length, 1));
test('o que não dá para ler inteiro é recusado', () => {
  const recusa = { name: 'CotacaoNaoLida' };
  const pagina = [...cabecalho, ...peca(1, 147, { nome: 'CAPO' })];
  assert.throws(() => c.lerCotacao([[t('COTAÇÃO DE PEÇAS', 376, 49), t('PLACA:', 123, 73), t('ABC-1D23', 155, 73)]], [[]]), recusa);
  // Continuação com texto de descrição que não cabe em linha nenhuma.
  assert.throws(() => c.lerCotacao([pagina, [t('CAPO', 178, 40)]], [[], []]), recusa);
  assert.throws(() => ler([t('05', 69, 181)], [area('azul', 545, 597, 181)]), recusa);
  assert.throws(() => ler([]), recusa);
  // Linha pintada de azul que não pertence a item nenhum não pode sumir em silêncio.
  assert.throws(() => ler(peca(1, 147, { nome: 'CAPO' }), [area('azul', 545, 597, 300)]), recusa);
});
test('continuação em outra página usa as colunas da primeira', () => {
  const primeira = [...cabecalho, ...peca(1, 147, { nome: 'CAPO' })];
  const segunda = peca(2, 40, { nome: 'FAROL', extra: [t('R$ 10,00', 547, 40, 36)] });
  const r = c.lerCotacao([primeira, segunda, [t('APROVAÇÕES:', 64, 20), t('TOTAL', 562, 30), t('GERAL:', 597, 30), t('R$ 10,00', 690, 30, 40)]],
    [[], [area('azul', 545, 597, 40)], [area('amarelo', 396, 779, 30)]]);
  assert.deepEqual(r.linhas.map(l => [l.nome, l.fornecedor]), [['CAPO', ''], ['FAROL', 'LOJA DOIS']]);
  assert.equal(r.confere, true);
});
test('texto solto junto de uma linha é apontado e deixa a linha incerta', () => {
  const r = ler([...peca(1, 147, { nome: 'CAPO' }), ...peca(2, 163, { nome: 'ESQ', extra: [t('PARACHOQUE', 178, 155)] }),
    ...peca(3, 171, { nome: 'FAROL' })].map(i => (i.texto === 'PARACHOQUE' ? { ...i, y: 155.2 } : i)));
  const soltas = r.linhas.filter(l => l.incerta);
  assert.equal(soltas.length, 1);
  assert.deepEqual(soltas[0].duvidas, ['Texto solto perto desta linha: "PARACHOQUE"']);
  assert.equal(r.linhas.find(l => l.nome === 'FAROL').incerta, false);
});
test('tamanho da letra é medido em cada linha', () => {
  const r = ler([...peca(1, 147, { nome: 'CAPO' }), t('02', 69, 160), t('GRADE', 178, 160, 30, 11)]);
  assert.deepEqual(r.linhas.map(l => [l.nome, l.complemento]), [['CAPO', ''], ['GRADE', '']]);
});
test('total geral confere contando a unidade uma vez ou pela quantidade', () => {
  const linha = peca(1, 147, { qtd: '2', nome: 'PIVO ( XIS )', extra: [t('R$ 10,00', 398, 147, 36)] });
  const azul = [area('azul', 396, 456, 147)];
  for (const total of ['R$ 10,00', 'R$ 20,00']) assert.equal(ler(linha, azul, total).confere, true);
  assert.equal(ler(linha, azul, 'R$ 30,00').confere, false);
  assert.equal(ler(linha, azul).confere, false);
});
test('azul em valores de concessionária não vira fornecedor', () => {
  const pagina = [...cabecalho, t('VALORES CONCESSIONÁRIA', 693, 111, 100), t('R$ UNIT.', 696, 138, 28), t('R$ TOTAL', 739, 138, 32),
    t('LOJA TRES', 624, 111), t('R$ UNIT.', 603, 138, 28), t('R$ TOTAL', 649, 138, 32),
    ...peca(1, 147, { nome: 'CAPO', extra: [t('R$ 10,00', 730, 147, 36)] })];
  const [l] = c.lerCotacao([pagina], [[area('azul', 728, 779, 147)]]).linhas;
  assert.deepEqual([l.preco, l.fornecedor, l.incerta, l.duvidas],
    [1000, '', true, ['Azul em valores de concessionária: informe o fornecedor']]);
});
test('reconhece a cotação pelo título e pela placa', () => {
  assert.equal(c.ehCotacao([cabecalho]), true);
  assert.equal(c.ehCotacao([[t('OPERAÇÕES', 1, 1)]]), false);
});

const L = (extra = {}) => ({ item: 1, quantidade: 1, codigo: '', nome: 'CAPÔ', complemento: '', oficina: false, fornecedor: 'LOJA', preco: 1000, duvidas: [], ...extra });
const P = (extra = {}) => ({ id: 'a', nome: 'Capo', codigo: '', quantidade: 1, status: 'aguardando', fornecimento: 'associacao', fornecedor: '', preco: null, ...extra });
const E = (linha, destino = 'a', extra = {}) => ({ linha, destino, fornecedor: linha.fornecedor, preco: linha.preco === null ? '' : (linha.preco / 100).toFixed(2).replace('.', ','), ...extra });

test('placa ignora hífen e separa os veículos encerrados', () => {
  const estado = { veiculos: { 1: { id: '1', placa: 'ABC-1234' }, 2: { id: '2', placa: 'ABC1234', encerrado: {} }, 3: { id: '3', placa: 'XYZ1A23' } } };
  const r = c.veiculosDaPlaca(estado, 'abc1234');
  assert.deepEqual([r.abertos.map(v => v.id), r.encerrados.map(v => v.id)], [['1'], ['2']]);
});
test('casa por código e avisa nome diferente', () => {
  const r = c.casarCotacao([L({ codigo: '53430193', nome: 'CAPO DIANTEIRO' })], [P({ codigo: '53430193' })]);
  assert.deepEqual([r.itens[0].pecaId, r.itens[0].criterio, r.itens[0].avisos], ['a', 'codigo', ['Nome diferente']]);
});
test('casa pelo nome ignorando acento e parênteses, e avisa a quantidade', () => {
  const r = c.casarCotacao([L({ nome: 'PIVO ( XIS )', quantidade: 2 })], [P({ nome: 'Pivô' })]);
  assert.deepEqual([r.itens[0].pecaId, r.itens[0].criterio, r.itens[0].avisos], ['a', 'nome', ['Quantidade no painel: 1']]);
});
test('compara com o código e o nome que vieram do orçamento', () => {
  const corrigida = P({ nome: 'Outro nome', codigo: 'ZZ', orig: { nome: 'CAPÔ', codigo: '' } });
  assert.equal(c.casarCotacao([L()], [corrigida]).itens[0].pecaId, 'a');
});
test('código curto ou iniciado em 0000 não identifica', () => {
  for (const codigo of ['1', '0000123']) assert.equal(c.casarCotacao([L({ codigo, nome: 'X' })], [P({ codigo })]).itens[0].pecaId, '');
});
test('nome repetido de qualquer lado não casa sozinho', () => {
  const r = c.casarCotacao([L(), L({ item: 2 })], [P()]);
  assert.deepEqual([r.itens.map(i => i.pecaId), r.semCotacao], [['', ''], ['a']]);
  assert.equal(c.casarCotacao([L()], [P(), P({ id: 'b' })]).itens[0].pecaId, '');
});
test('peça cancelada não concorre; peça da oficina é apontada', () => {
  assert.equal(c.casarCotacao([L()], [P({ status: 'cancelada' })]).itens[0].pecaId, '');
  assert.deepEqual(c.casarCotacao([L()], [P({ fornecimento: 'oficina' })]).itens[0].avisos, ['Peça fornecida pela oficina no painel']);
});
test('plano traz só o que muda, com o que a peça tinha antes', () => {
  const plano = c.planejarCotacao([E(L())], [P({ preco: 500 })]);
  assert.deepEqual(plano.itens, [{ pecaId: 'a', de: { preco: 500, fornecedor: '' }, preco: 1000, fornecedor: 'LOJA' }]);
});
test('preço igual ainda é marcado como da cotação na primeira vez', () => {
  const peca = P({ preco: 1000, fornecedor: 'LOJA' });
  assert.deepEqual(c.planejarCotacao([E(L())], [peca]).itens, [{ pecaId: 'a', de: { preco: 1000, fornecedor: 'LOJA' }, preco: 1000 }]);
});
test('reimportar a mesma cotação não muda nada', () => {
  const plano = c.planejarCotacao([E(L())], [P({ preco: 1000, fornecedor: 'LOJA', precoDeCotacao: true })]);
  assert.deepEqual([plano.itens, plano.oficina, plano.novas, plano.erros], [[], [], [], []]);
});
test('campo em branco não apaga o que existe', () => {
  const plano = c.planejarCotacao([E(L(), 'a', { preco: '', fornecedor: '' })], [P({ preco: 500, fornecedor: 'X' })]);
  assert.deepEqual(plano.itens, []);
});
test('peça escolhida duas vezes ou preço ilegível é erro', () => {
  assert.equal(c.planejarCotacao([E(L()), E(L({ item: 2 }))], [P()]).erros.length, 1);
  assert.equal(c.planejarCotacao([E(L(), 'a', { preco: 'abc' })], [P()]).erros.length, 1);
});
test('oficina muda o fornecimento só nas etapas permitidas', () => {
  const linha = L({ oficina: true, fornecedor: '', preco: null });
  assert.deepEqual(c.planejarCotacao([E(linha)], [P({ status: 'pedida' })]).oficina, ['a']);
  const entregue = c.planejarCotacao([E(linha)], [P({ status: 'entregue' })]);
  assert.deepEqual([entregue.oficina, entregue.avisos], [[], ['"Capo" não pode passar para a oficina nesta etapa.']]);
  assert.deepEqual(c.planejarCotacao([E(linha)], [P({ fornecimento: 'oficina' })]), { itens: [], oficina: [], novas: [], erros: [], avisos: [] });
});
test('linha cotada em peça da oficina não muda nada e avisa', () => {
  const plano = c.planejarCotacao([E(L())], [P({ fornecimento: 'oficina' })]);
  assert.deepEqual([plano.itens, plano.avisos.length], [[], 1]);
});
test('peça nova guarda só código de verdade', () => {
  const plano = c.planejarCotacao([E(L({ codigo: '4', quantidade: null }), 'nova')], []);
  assert.deepEqual(plano.novas, [{ nome: 'CAPÔ', codigo: '', complemento: '', quantidade: 1, fornecedor: 'LOJA', preco: 1000,
    fornecimento: 'associacao', manual: true, precoDeCotacao: true }]);
});
test('peça nova sai sem o fornecedor entre parênteses no nome', () => {
  const linha = L({ nome: 'PIVO ( XIS ) (ESQ)', fornecedor: 'XIS' });
  assert.equal(c.planejarCotacao([E(linha, 'nova')], []).novas[0].nome, 'PIVO (ESQ)');
});
test('parênteses que distinguem a peça não são ignorados', () => {
  const linha = L({ nome: 'MOLDURA (DIR)' });
  assert.equal(c.casarCotacao([linha], [P({ nome: 'MOLDURA (ESQ)' })]).itens[0].pecaId, '');
  const lados = [P({ nome: 'MOLDURA (ESQ)' }), P({ id: 'b', nome: 'MOLDURA (DIR)' })];
  assert.equal(c.casarCotacao([linha], lados).itens[0].pecaId, 'b');
  const r = c.casarCotacao([L({ nome: 'MOLDURA (ESQ)' }), L({ item: 2, nome: 'MOLDURA (DIR)' })], lados);
  assert.deepEqual(r.itens.map(i => i.pecaId), ['a', 'b']);
  assert.equal(c.casarCotacao([L({ nome: 'CAPO ( XIS )' })], [P({ nome: 'CAPO (TROCA)' })]).itens[0].pecaId, 'a');
});
test('casamento por código avisa quando os parênteses divergem', () => {
  const r = c.casarCotacao([L({ codigo: '53430193', nome: 'MOLDURA (DIR)' })], [P({ codigo: '53430193', nome: 'MOLDURA (ESQ)' })]);
  assert.deepEqual(r.itens[0].avisos, ['Nome diferente']);
});
test('nome repetido no painel não casa nem depois de uma delas casar por código', () => {
  const pecas = [P({ nome: 'FAROL', codigo: '53488816' }), P({ id: 'b', nome: 'FAROL' })];
  const r = c.casarCotacao([L({ codigo: '53488816', nome: 'OUTRO' }), L({ item: 2, nome: 'FAROL' })], pecas);
  assert.deepEqual(r.itens.map(i => i.pecaId), ['a', '']);
});
test('observação entra no plano só quando preenchida e diferente', () => {
  const linha = L({ destaque: true, fornecedor: '', preco: null });
  const escolha = E(linha, 'a', { observacao: 'VEM NA GRADE' });
  assert.deepEqual(c.planejarCotacao([escolha], [P()]).itens,
    [{ pecaId: 'a', de: { preco: null, fornecedor: '', observacao: '' }, observacao: 'VEM NA GRADE' }]);
  assert.deepEqual(c.planejarCotacao([escolha], [P({ observacao: 'VEM NA GRADE' })]).itens, []);
  assert.deepEqual(c.planejarCotacao([E(linha, 'a', { observacao: '' })], [P({ observacao: 'X' })]).itens, []);
  assert.equal(c.planejarCotacao([E(linha, 'nova', { observacao: 'VEM NA GRADE' })], []).novas[0].observacao, 'VEM NA GRADE');
});
test('observação acompanha a peça que passa para a oficina', () => {
  const linha = L({ oficina: true, destaque: true, fornecedor: '', preco: null });
  const plano = c.planejarCotacao([E(linha, 'a', { observacao: 'OBS' })], [P()]);
  assert.deepEqual([plano.oficina, plano.itens.map(i => i.observacao)], [['a'], ['OBS']]);
});
test('observação sugerida é o que vem além do nome da peça', () => {
  const de = (nome, complemento = '') => c.observacaoDe({ nome, complemento });
  assert.equal(de('FRISO DA GRADE ( VEM NA GRADE )'), 'VEM NA GRADE');
  assert.equal(de('IGNIÇÃO COMPLETA ( APÓS DESMONTAGEM )CHAVEIRO'), 'APÓS DESMONTAGEM CHAVEIRO');
  assert.equal(de('PARACHOQUE', 'SEM SENSOR'), 'SEM SENSOR');
  assert.equal(de('CAPO ( XIS )', 'PRIMER'), 'XIS PRIMER');
  assert.equal(de('CAPO AGUARDAR'), 'CAPO AGUARDAR');
});
test('cada erro do plano diz a linha e o campo', () => {
  const repetida = L({ item: 2 }), ilegivel = L({ item: 3 });
  const { erros } = c.planejarCotacao([E(L()), E(repetida), E(ilegivel, 'a', { preco: 'abc' })], [P()]);
  assert.deepEqual(erros.map(e => [e.linha.item, e.campo]), [[2, 'destino'], [3, 'preco']]);
  assert.match(erros[0].texto, /duas linhas/);
});
test('planilha sem o título "COD." e com colunas estreitas é lida', () => {
  const topo = cabecalho.filter(i => i.texto !== 'COD.').map(i => ({ ...i }));
  Object.assign(topo.find(i => i.texto === 'ITEM'), { x: 37 });
  Object.assign(topo.find(i => i.texto === 'QUANT.'), { x: 67, largura: 28 });
  const estreita = (n, y, nome, extra = []) => [t(String(n).padStart(2, '0'), 42, y), t('1', 78, y, 4), t('1', 117, y, 4), t(nome, 137, y), ...extra];
  const r = c.lerCotacao([[...topo, ...estreita(1, 147, 'CAPÔ', [t('R$ 10,00', 547, 147, 36)]),
    ...estreita(2, 156, 'FAROL DIREITO')]], [[area('azul', 545, 597, 147), area('amarelo', 135, 380, 156)]]);
  assert.deepEqual(r.linhas.map(l => [l.quantidade, l.codigo, l.nome, l.destaque, l.preco]),
    [[1, '1', 'CAPÔ', false, 1000], [1, '1', 'FAROL DIREITO', true, null]]);
});
test('código com letras não é confundido com o começo da descrição', () => {
  const l = unica(peca(1, 147, { cod: 'K68499115AA', nome: 'CAPO' }));
  assert.deepEqual([l.codigo, l.nome], ['K68499115AA', 'CAPO']);
});
