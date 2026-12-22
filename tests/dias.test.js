const test = require('node:test'), assert = require('node:assert');
const d = require('../app/dias.js');
test('sexta + 2 = terça', () => assert.equal(d.somarDiasUteis('2026-11-27', 2, []), '2026-12-01'));
test('pula 20/11 e fim de semana', () => assert.equal(d.somarDiasUteis('2026-11-19', 2, []), '2026-11-24'));
test('feriado local', () => assert.equal(d.somarDiasUteis('2026-11-27', 2, ['2026-11-30']), '2026-12-02'));
test('Sexta-feira Santa', () => {
  assert.ok(d.feriadosNacionais(2026).includes('2026-04-03'));
  assert.ok(d.feriadosNacionais(2027).includes('2027-03-26'));
});
test('Carnaval é dia útil', () => assert.equal(d.ehDiaUtil('2026-02-16', []), true));
test('contagem de atraso', () => assert.equal(d.diasUteisEntre('2026-11-19', '2026-11-25', []), 3));
test('dias corridos', () => assert.equal(d.diasCorridos('2026-10-26', '2026-11-25'), 30));
test('data local', () => assert.equal(d.hojeISO(new Date(2026, 10, 25, 23, 59)), '2026-11-25'));
test('formato', () => assert.equal(d.formatar('2026-11-05'), '05/11/2026'));

test('feriados do ano são calculados uma vez só', () => assert.equal(d.feriadosNacionais(2027), d.feriadosNacionais(2027)));
