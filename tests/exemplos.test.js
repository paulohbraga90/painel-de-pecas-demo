// Mantém docs/exemplos e docs/ARQUITETURA.md fiéis ao código.
const test = require('node:test'), assert = require('node:assert');
const fs = require('node:fs'), path = require('node:path');
const { aplicarEventos } = require('../app/estado.js');
const { nomeArquivo } = require('../app/pasta.js');

const docs = path.join(__dirname, '..', 'docs');
const pasta = path.join(docs, 'exemplos', 'eventos');
const nomes = fs.readdirSync(pasta);
const eventos = nomes.map(n => JSON.parse(fs.readFileSync(path.join(pasta, n), 'utf8')));

test('os exemplos se aplicam sem avisos e chegam à situação descrita', () => {
  const s = aplicarEventos(eventos);
  assert.deepEqual(s.avisos, []);
  assert.deepEqual(Object.fromEntries(Object.values(s.pecas).map(p => [p.id, p.status])),
    { 'peca-1': 'nf', 'peca-2': 'pedida', 'peca-3': 'cancelada', 'peca-4': 'aguardando', 'peca-5': 'aguardando' });
  assert.equal(s.veiculos['veiculo-1'].encerrado, null);
});
test('o nome de cada arquivo é o que o painel geraria', () =>
  eventos.forEach((e, i) => assert.equal(nomes[i], nomeArquivo(e))));
test('há exemplo e documentação para cada tipo de evento', () => {
  const codigo = fs.readFileSync(path.join(__dirname, '..', 'app', 'estado.js'), 'utf8');
  const tipos = [...codigo.slice(codigo.indexOf('const efeitos')).matchAll(/^ {4}'([a-z]+\.[a-zA-Z]+)':/gm)].map(m => m[1]);
  const guia = fs.readFileSync(path.join(docs, 'ARQUITETURA.md'), 'utf8');
  assert.ok(tipos.length >= 18, 'tipos encontrados: ' + tipos.length);
  for (const tipo of tipos) {
    assert.ok(guia.includes('`' + tipo + '`'), 'sem documentação: ' + tipo);
    // 'pecas.prazo' é antigo: o painel ainda lê, mas não grava mais.
    if (tipo !== 'pecas.prazo') assert.ok(eventos.some(e => e.tipo === tipo), 'sem exemplo: ' + tipo);
  }
});
