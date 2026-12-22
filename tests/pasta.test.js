const test = require('node:test'), assert = require('node:assert');
const pasta = require('../app/pasta.js');
const { criarPastaFalsa } = require('../app/pasta-falsa.js');

const evento = (id, usuario = 'Ana') => ({ v: 1, id, quando: '2026-11-25T14:30:12.345Z', usuario, tipo: 'x', dados: {} });
const NOV = new Date(2026, 10, 25, 11, 0), DEZ = new Date(2026, 11, 1, 9, 0);
const gravar = (raiz, id, { usuario, pc = 'a1b2', quando = NOV } = {}) => pasta.gravarEvento(raiz, evento(id, usuario), pc, quando);
const ids = r => r.eventos.map(e => e.id).sort();
const ler = (raiz, cache = new Map(), memo) => pasta.lerEventos(raiz, cache, memo);
const MENSAL = 'alteracoes/2026-11_ana_a1b2.json';
const conteudo = async (raiz, nome) => (await (await (await raiz.getDirectoryHandle('alteracoes')).getFileHandle(nome)).getFile()).text();
const solto = (id) => ({ ['alteracoes/20261125T143012345Z_ana_' + id + '.json']: JSON.stringify(evento(id)) });

test('recusa pasta sem painel.html e não cria nada', async () => {
  const raiz = criarPastaFalsa({ 'outro.txt': '' });
  await assert.rejects(pasta.validar(raiz), /painel\.html/);
  assert.deepEqual(raiz.listar(), ['outro.txt']);
});
test('aceita a pasta do painel', () => pasta.validar(criarPastaFalsa()));
test('nome do arquivo mensal pelo mês local, sem acentos, espaços ou barras', () =>
  assert.equal(pasta.nomeArquivoMensal('João / TI', 'a1b2', new Date(2026, 10, 30, 23, 59)), '2026-11_joao-ti_a1b2.json'));
test('nome de arquivo solto continua disponível', () =>
  assert.equal(pasta.nomeArquivo(evento('a1', 'João / TI')), '20261125T143012345Z_joao-ti_a1.json'));
test('mesmo mês, usuário e computador: um arquivo com os dois eventos', async () => {
  const raiz = criarPastaFalsa();
  assert.equal(await gravar(raiz, 'a1'), '2026-11_ana_a1b2.json');
  await gravar(raiz, 'a2');
  assert.deepEqual(raiz.listar(), [MENSAL, 'painel.html']);
  assert.deepEqual(ids(await ler(raiz)), ['a1', 'a2']);
});
test('meses e computadores diferentes geram arquivos diferentes', async () => {
  const raiz = criarPastaFalsa();
  await gravar(raiz, 'a1');
  await gravar(raiz, 'a2', { quando: DEZ });
  await gravar(raiz, 'a3', { pc: 'ffff' });
  assert.equal(raiz.listar().filter(n => n.endsWith('.json')).length, 3);
});
test('gravações simultâneas no mesmo arquivo não se perdem', async () => {
  const raiz = criarPastaFalsa();
  await Promise.all(Array.from({ length: 20 }, (_, i) => gravar(raiz, 'n' + i)));
  assert.equal((await ler(raiz)).eventos.length, 20);
});
test('arquivo mensal ilegível não é substituído', async () => {
  for (const estragado of ['{"v":2,', '{"v":1}', 'null', '{"v":2,"eventos":{}}']) {
    const raiz = criarPastaFalsa({ 'painel.html': '', [MENSAL]: estragado });
    await assert.rejects(gravar(raiz, 'a1'), /ilegível/);
    assert.equal(await conteudo(raiz, '2026-11_ana_a1b2.json'), estragado);
  }
});
test('arquivo mensal vazio, deixado por uma queda, recebe a gravação', async () => {
  const raiz = criarPastaFalsa({ 'painel.html': '', [MENSAL]: '' });
  await gravar(raiz, 'a1');
  assert.deepEqual(ids(await ler(raiz)), ['a1']);
});
test('falha de escrita mantém o conteúdo anterior e não deixa arquivo novo vazio', async () => {
  const anterior = JSON.stringify({ v: 2, eventos: [evento('a0')] });
  const com = criarPastaFalsa({ 'painel.html': '', [MENSAL]: anterior }, { falhaAoGravar: true });
  await assert.rejects(gravar(com, 'a1'), /rede/);
  assert.equal(await conteudo(com, '2026-11_ana_a1b2.json'), anterior);
  const sem = criarPastaFalsa(undefined, { falhaAoGravar: true });
  await assert.rejects(gravar(sem, 'a1'), /rede/);
  assert.deepEqual(sem.listar(), ['painel.html']);
});
test('somente leitura não grava', async () => {
  const raiz = criarPastaFalsa(undefined, { somenteLeitura: true });
  assert.equal(await pasta.podeGravar(raiz), false);
  await assert.rejects(gravar(raiz, 'a1'));
});
test('teste de gravação não deixa arquivo', async () => {
  const raiz = criarPastaFalsa();
  assert.equal(await pasta.podeGravar(raiz), true);
  assert.deepEqual(raiz.listar(), ['painel.html']);
});
test('sem pasta de alterações, lista vazia', async () =>
  assert.deepEqual(await ler(criarPastaFalsa()), { eventos: [], ilegiveis: [], mudou: false }));
test('pasta de alterações sumiu depois de lida: erro, não painel vazio', async () => {
  const cache = new Map([['a.json', { eventos: [evento('a')] }]]);
  await assert.rejects(ler(criarPastaFalsa(), cache));
});
test('relê o mensal só quando muda', async () => {
  const raiz = criarPastaFalsa();
  const cache = new Map();
  await gravar(raiz, 'a1');
  assert.equal((await ler(raiz, cache)).mudou, true);
  const entrada = cache.get('2026-11_ana_a1b2.json');
  assert.equal((await ler(raiz, cache)).mudou, false);
  assert.equal(cache.get('2026-11_ana_a1b2.json'), entrada);
  await gravar(raiz, 'a2');
  const depois = await ler(raiz, cache);
  assert.deepEqual([depois.mudou, ids(depois)], [true, ['a1', 'a2']]);
});
test('mensal que fica ilegível mantém o que já foi lido e avisa', async () => {
  const raiz = criarPastaFalsa();
  const cache = new Map();
  await gravar(raiz, 'a1');
  await ler(raiz, cache);
  for (const estragado of ['{"v":2,"eve', '']) {
    raiz.escrever(MENSAL, estragado);
    const r = await ler(raiz, cache);
    assert.deepEqual([ids(r), r.ilegiveis], [['a1'], ['2026-11_ana_a1b2.json']]);
  }
});
test('arquivos soltos e mensais juntos, inclusive solto gravado depois por painel antigo', async () => {
  const raiz = criarPastaFalsa({ 'painel.html': '', ...solto('s1') });
  const cache = new Map();
  await gravar(raiz, 'm1');
  assert.deepEqual(ids(await ler(raiz, cache)), ['m1', 's1']);
  for (const [nome, texto] of Object.entries(solto('s2'))) raiz.escrever(nome, texto);
  assert.deepEqual(ids(await ler(raiz, cache)), ['m1', 's1', 's2']);
});
test('solto truncado é avisado e relido depois', async () => {
  const raiz = criarPastaFalsa({ 'painel.html': '', 'alteracoes/x.json': '{"v":1,' });
  const cache = new Map();
  assert.deepEqual(await ler(raiz, cache), { eventos: [], ilegiveis: ['x.json'], mudou: false });
  raiz.escrever('alteracoes/x.json', JSON.stringify(evento('x')));
  assert.deepEqual(await ler(raiz, cache), { eventos: [evento('x')], ilegiveis: [], mudou: true });
});
test('solto já lido não é relido', async () => {
  const raiz = criarPastaFalsa({ 'painel.html': '', 'alteracoes/x.json': JSON.stringify(evento('x')) });
  const cache = new Map();
  await ler(raiz, cache);
  raiz.escrever('alteracoes/x.json', 'estragado');
  assert.equal((await ler(raiz, cache)).eventos.length, 1);
});
test('cópia local no formato antigo é aproveitada sem ler o arquivo, e só para arquivo existente', async () => {
  const raiz = criarPastaFalsa({ 'painel.html': '', 'alteracoes/a.json': 'ilegível de propósito' });
  const memo = new Map([['a.json', evento('a')], ['sumiu.json', evento('sumiu')]]);
  const r = await ler(raiz, new Map(), memo);
  assert.deepEqual([r.eventos, r.ilegiveis], [[evento('a')], []]);
});
test('cópia local de mensal só vale se o arquivo não mudou', async () => {
  const raiz = criarPastaFalsa();
  await gravar(raiz, 'a1');
  const memo = new Map();
  await ler(raiz, memo);
  assert.equal((await ler(raiz, new Map(), memo)).eventos.length, 1);
  await gravar(raiz, 'a2');
  assert.equal((await ler(raiz, new Map(), memo)).eventos.length, 2);
});
test('lê muitos arquivos soltos, em lotes', async () => {
  const arquivos = { 'painel.html': '' };
  for (let i = 0; i < 75; i++) Object.assign(arquivos, solto('n' + i));
  assert.equal((await ler(criarPastaFalsa(arquivos))).eventos.length, 75);
});
test('código do computador é estável, mesmo sem armazenamento', () => {
  const guardado = new Map();
  const armazem = { getItem: k => guardado.get(k) ?? null, setItem: (k, v) => guardado.set(k, v) };
  const codigo = pasta.codigoComputador(armazem);
  assert.match(codigo, /^[0-9a-f]{4}$/);
  assert.equal(pasta.codigoComputador(armazem), codigo);
  const quebrado = { getItem() { throw new Error('bloqueado'); }, setItem() { throw new Error('bloqueado'); } };
  assert.equal(pasta.codigoComputador(quebrado), pasta.codigoComputador(quebrado));
});
test('grava o PDF', async () => {
  const raiz = criarPastaFalsa();
  assert.equal(await pasta.gravarPdf(raiz, 'v1', new Uint8Array([1, 2])), 'orcamentos/v1.pdf');
  assert.ok(raiz.listar().includes('orcamentos/v1.pdf'));
});

// A releitura depois do close() falha ou não traz o registro: não dá para afirmar que nada mudou.
for (const [nome, reler] of [['lança', () => { throw new Error('rede caiu'); }], ['vem vazia', () => ({ size: 0, lastModified: 0, text: async () => '' })]]) {
  test(`releitura que ${nome} vira gravação não confirmada, com o registro no arquivo`, async () => {
    const raiz = criarPastaFalsa();
    const dir = await raiz.getDirectoryHandle('alteracoes', { create: true });
    let fechou = false;
    const instavel = { getDirectoryHandle: async () => ({ ...dir, getFileHandle: async (n, opcoes) => {
      const a = await dir.getFileHandle(n, opcoes);
      return { ...a, getFile: async () => (fechou ? reler() : a.getFile()), createWritable: async () => {
        const w = await a.createWritable();
        return { ...w, close: async () => { await w.close(); fechou = true; } };
      } };
    } }) };
    await assert.rejects(gravar(instavel, 'a1'), { name: 'NaoConfirmada', message: /Confira o histórico/ });
    assert.deepEqual(ids(await ler(raiz)), ['a1']);
  });
}
test('mensagem de arquivo ilegível diz o que fazer', async () => {
  const raiz = criarPastaFalsa({ 'painel.html': '', [MENSAL]: '{' });
  await assert.rejects(gravar(raiz, 'a1'), /backup/);
});

test('mensal já lido que fica vazio ou some não é recriado', async () => {
  for (const estrago of [r => r.escrever(MENSAL, ''), async r => (await r.getDirectoryHandle('alteracoes')).removeEntry('2026-11_ana_a1b2.json')]) {
    const raiz = criarPastaFalsa();
    const cache = new Map();
    await gravar(raiz, 'a1');
    await ler(raiz, cache);
    await estrago(raiz);
    await assert.rejects(pasta.gravarEvento(raiz, evento('a2'), 'a1b2', NOV, cache), /backup/);
    assert.ok(!(await ler(raiz, new Map())).eventos.some(e => e.id === 'a2'));
  }
});
test('depois de reabrir, mensal vazio com cópia local avisa e mantém o que havia', async () => {
  const raiz = criarPastaFalsa();
  const memo = new Map();
  await gravar(raiz, 'a1');
  await ler(raiz, memo);
  raiz.escrever(MENSAL, '');
  const cache = new Map();
  const r = await ler(raiz, cache, memo);
  assert.deepEqual([ids(r), r.ilegiveis], [['a1'], ['2026-11_ana_a1b2.json']]);
  await assert.rejects(pasta.gravarEvento(raiz, evento('a2'), 'a1b2', NOV, cache), /backup/);
});

test('resultado da gravação: salvo, falhou ou não confirmada', async () => {
  const falha = nome => async () => { throw Object.assign(new Error('x'), { name: nome }); };
  const ver = async (gravacao, apareceu) => (await pasta.tentarGravar(gravacao, async () => apareceu)).situacao;
  assert.equal(await ver(async () => {}, false), 'salvo');
  assert.equal(await ver(falha('Error'), true), 'falhou');
  assert.equal(await ver(falha('NaoConfirmada'), true), 'salvo');
  assert.equal(await ver(falha('NaoConfirmada'), false), 'naoConfirmada');
});
