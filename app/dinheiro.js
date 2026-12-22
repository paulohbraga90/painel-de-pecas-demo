// Valores em centavos inteiros; preço desconhecido é null, nunca zero.
(function () {
  // Aceita "R$ 2.500,00", "2300" ou "46,11"; devolve null para o que não for um valor.
  function lerReais(texto) {
    const limpo = String(texto ?? '').replace(/R\$/i, '').replace(/\s/g, '');
    if (!/^(\d{1,3}(\.\d{3})+|\d+)(,\d{1,2})?$/.test(limpo)) return null;
    const [reais, centavos = ''] = limpo.replace(/\./g, '').split(',');
    return Number(reais) * 100 + Number(centavos.padEnd(2, '0'));
  }

  function formatar(centavos) {
    if (centavos === null || centavos === undefined) return '';
    const reais = String(Math.floor(centavos / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    return `R$ ${reais},${String(centavos % 100).padStart(2, '0')}`;
  }

  function totais(pecas) {
    const t = { associacao: 0, oficina: 0, total: 0, quantidade: 0, semPreco: 0 };
    for (const p of pecas) {
      if (p.status === 'cancelada') continue;
      t.quantidade++;
      if (p.preco === null || p.preco === undefined) { t.semPreco++; continue; }
      const valor = p.preco * (p.quantidade || 1);
      t[p.fornecimento === 'oficina' ? 'oficina' : 'associacao'] += valor;
      t.total += valor;
    }
    return t;
  }

  const api = { lerReais, formatar, totais };
  (globalThis.Painel ||= {}).dinheiro = api;
  if (typeof module !== 'undefined') module.exports = api;
})();
