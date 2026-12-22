const test = require('node:test'), assert = require('node:assert');
const d = require('../app/dinheiro.js');
test('lê valores', () => {
  assert.equal(d.lerReais('R$ 2.500,00'), 250000);
  assert.equal(d.lerReais(' 2300 '), 230000);
  assert.equal(d.lerReais('46,11'), 4611);
  assert.equal(d.lerReais('R$ 0,00'), 0);
  for (const v of ['-', '', 'abc', '1,234', '-5', undefined]) assert.equal(d.lerReais(v), null, String(v));
});
test('formata', () => {
  assert.equal(d.formatar(1234567), 'R$ 12.345,67');
  assert.equal(d.formatar(5), 'R$ 0,05');
  assert.equal(d.formatar(null), '');
});
test('totais por unidade, sem canceladas, contando as sem preço', () => {
  const p = (preco, extra) => ({ preco, quantidade: 1, status: 'aguardando', ...extra });
  assert.deepEqual(d.totais([p(1000, { quantidade: 3 }), p(500, { fornecimento: 'oficina' }), p(null), p(9999, { status: 'cancelada' })]),
    { associacao: 3000, oficina: 500, total: 3500, quantidade: 3, semPreco: 1 });
});
