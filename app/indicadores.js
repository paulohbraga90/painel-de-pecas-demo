// Indicadores da aba Análise: só cálculo, sem tela. Tudo sai do estado atual das peças.
(function () {
  const no = typeof module !== 'undefined';
  const dias = no ? require('./dias.js') : globalThis.Painel.dias;
  const dinheiro = no ? require('./dinheiro.js') : globalThis.Painel.dinheiro;
  const regras = no ? require('./regras.js') : globalThis.Painel.regras;

  const PEDIDAS = ['pedida', 'entregue', 'nfPendente', 'nf'];
  const POUCOS = 10; // abaixo disso a média não é confiável
  const SEM = 'Sem fornecedor';
  const ROTULOS_MES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
  const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
  const pct = v => Math.round(100 * v);
  const media = (soma, n) => (n ? soma / n : null);
  const maisDias = (iso, n) => {
    const [a, m, d] = iso.split('-').map(Number);
    return new Date(Date.UTC(a, m - 1, d + n)).toISOString().slice(0, 10);
  };

  // Os 12 meses de calendário até o de hoje, os 90 dias contando hoje, ou um mês 'AAAA-MM'.
  function noPeriodo(periodo, hoje, dataPedido) {
    if (periodo === 'tudo') return true;
    if (/^\d{4}-\d{2}$/.test(periodo)) return dataPedido.startsWith(periodo);
    if (periodo === 'ult90') return dataPedido >= maisDias(hoje, -89);
    const [a, m] = hoje.split('-').map(Number);
    return dataPedido >= new Date(Date.UTC(a, m - 12, 1)).toISOString().slice(0, 10);
  }

  // Atrasada: entregue depois do prazo, ou aberta com o prazo vencido. O atraso é em dias úteis e pode ser 0.
  // Data fora do formato vira "sem atraso": uma peça com dado ruim não pode travar nem derrubar a aba.
  function atrasoDe(p, hoje, locais) {
    if (p.status !== 'pedida') {
      return dias.dataValida(p.prazo) && dias.dataValida(p.dataEntrega) && p.dataEntrega > p.prazo
        ? { atrasada: true, aberta: false, dias: dias.diasUteisEntre(p.prazo, p.dataEntrega, locais) } : { atrasada: false };
    }
    return dias.dataValida(p.prazo) && p.prazo < hoje ? { atrasada: true, aberta: true, dias: dias.diasUteisEntre(p.prazo, hoje, locais) } : { atrasada: false };
  }

  const pecaAtiva = (estado, p) => {
    const veiculo = estado.veiculos[p.veiculoId];
    return veiculo && !veiculo.encerrado && !regras.daOficina(p);
  };
  const pecasConsideradas = estado => Object.values(estado.pecas).filter(p => pecaAtiva(estado, p) && PEDIDAS.includes(p.status) && dias.dataValida(p.dataPedido));

  // O fornecedor de uma peça: a chave leva um prefixo para um fornecedor chamado "Sem" não se misturar às peças sem fornecedor.
  function grupoDe(p) {
    const nome = String(p.fornecedor ?? '').replace(/\s+/g, ' ').trim();
    const chave = regras.chaveFornecedor(nome);
    return chave ? { chave: `f:${chave}`, nome, semFornecedor: false } : { chave: 'sem', nome: SEM, semFornecedor: true };
  }

  const valorDe = p => (p.preco === null || p.preco === undefined ? null : p.preco * (p.quantidade || 1));

  // "Agora": peças abertas com o prazo vencido, de qualquer pedido. É o mesmo número do quadro e da cobrança, e não depende do período.
  function abertasAgora(estado, hoje) {
    return Object.values(estado.pecas).filter(p => pecaAtiva(estado, p) && p.status === 'pedida' && dias.dataValida(p.prazo) && p.prazo < hoje)
      .map(p => ({ ...grupoDe(p), valor: valorDe(p) }));
  }

  // Os 12 meses até o de hoje, do mais antigo ao atual; não dependem do período escolhido.
  function mesesDe(pecas, hoje, locais) {
    const [a, m] = hoje.split('-').map(Number);
    const meses = Array.from({ length: 12 }, (_, i) => {
      const d = new Date(Date.UTC(a, m - 1 - (11 - i), 1));
      return { mes: d.toISOString().slice(0, 7), rotulo: ROTULOS_MES[d.getUTCMonth()], pedidas: 0, atrasadas: 0 };
    });
    for (const p of pecas) {
      const item = meses.find(x => x.mes === p.dataPedido.slice(0, 7));
      if (!item) continue;
      item.pedidas++;
      if (atrasoDe(p, hoje, locais).atrasada) item.atrasadas++;
    }
    return meses.map(x => ({ ...x, percentual: media(x.atrasadas, x.pedidas) }));
  }

  function calcular(estado, hoje, locais, periodo = 'ult12') {
    const grupos = new Map();
    const total = { pedidas: 0, atrasadas: 0, somaAtraso: 0, somaEntrega: 0, entregues: 0 };
    const todas = pecasConsideradas(estado);
    for (const p of todas.filter(x => noPeriodo(periodo, hoje, x.dataPedido))) {
      const { chave, nome, semFornecedor } = grupoDe(p);
      if (!grupos.has(chave)) grupos.set(chave, { chave, nome, semFornecedor, pedidas: 0, entreguesAtrasadas: 0, abertasAtrasadas: 0, somaAtraso: 0, valor: 0, semPreco: 0 });
      const g = grupos.get(chave);
      const atraso = atrasoDe(p, hoje, locais);
      const preco = valorDe(p);
      g.pedidas++;
      total.pedidas++;
      if (preco === null) g.semPreco++; else g.valor += preco;
      if (atraso.atrasada) {
        g.somaAtraso += atraso.dias;
        total.somaAtraso += atraso.dias;
        total.atrasadas++;
        if (atraso.aberta) g.abertasAtrasadas++; else g.entreguesAtrasadas++;
      }
      if (dias.dataValida(p.dataEntrega)) {
        total.somaEntrega += dias.diasUteisEntre(p.dataPedido, p.dataEntrega, locais);
        total.entregues++;
      }
    }
    const fornecedores = [...grupos.values()].map(({ somaAtraso, ...g }) => {
      const atrasadas = g.entreguesAtrasadas + g.abertasAtrasadas;
      const comPreco = g.pedidas - g.semPreco;
      return { ...g, atrasadas, noPrazo: g.pedidas - atrasadas, percentual: media(atrasadas, g.pedidas), atrasoMedio: media(somaAtraso, atrasadas),
        valorPorPeca: comPreco ? Math.round(g.valor / comPreco) : null, poucosDados: g.pedidas < POUCOS };
    });
    const abertas = abertasAgora(estado, hoje);
    const resumo = { pedidas: total.pedidas, atrasadas: total.atrasadas, percentual: media(total.atrasadas, total.pedidas),
      atrasoMedio: media(total.somaAtraso, total.atrasadas), valorEmAtraso: abertas.reduce((t, a) => t + (a.valor ?? 0), 0),
      abertasAtrasadas: abertas.length, abertasSemPreco: abertas.filter(a => a.valor === null).length, prazoMedioEntrega: media(total.somaEntrega, total.entregues) };
    const meses = mesesDe(todas, hoje, locais);
    const mesesDisponiveis = [...new Set(todas.map(p => p.dataPedido.slice(0, 7)))].sort().reverse().slice(0, 24);
    return { periodo, resumo, fornecedores, meses, mesesDisponiveis, insights: insights(resumo, fornecedores, meses, abertas) };
  }

  // Maior primeiro; vazios no fim; empate por nome.
  const CRITERIOS = { atraso: f => f.atrasoMedio, percentual: f => f.percentual, valor: f => f.valor };
  const ordenar = (fornecedores, criterio) => regras.ordenarLista(fornecedores, CRITERIOS[criterio], -1, f => f.nome);

  // Os 5 primeiros, ou todos quando expandido. `restantes` é quantos ficaram de fora.
  function topo(lista, expandido, limite = 5) {
    if (expandido || lista.length <= limite) return { itens: lista, restantes: 0 };
    return { itens: lista.slice(0, limite), restantes: lista.length - limite };
  }

  // Frases geradas dos dados, da mais importante para a menos. Cada uma exige peças suficientes.
  function insights(resumo, fornecedores, meses, abertas) {
    if (resumo.pedidas < POUCOS) {
      return [{ tipo: 'info', texto: `Poucos dados no período: ${plural(resumo.pedidas, 'peça pedida', 'peças pedidas')}. Os números ainda variam muito.` }];
    }
    const lista = [];
    const comparaveis = fornecedores.filter(f => !f.semFornecedor);
    const confiaveis = comparaveis.filter(f => !f.poucosDados);
    const concentrado = confiaveis.filter(f => resumo.atrasadas && f.atrasadas / resumo.atrasadas - f.pedidas / resumo.pedidas >= 0.1)
      .sort((a, b) => b.atrasadas - a.atrasadas)[0];
    if (concentrado) {
      lista.push({ tipo: 'alerta', texto: `${concentrado.nome} responde por ${pct(concentrado.atrasadas / resumo.atrasadas)}% das peças atrasadas (${concentrado.atrasadas} de ${resumo.atrasadas}), com ${pct(concentrado.pedidas / resumo.pedidas)}% dos pedidos.` });
    }
    // O mês em andamento ainda tem peças no prazo que podem atrasar: a tendência compara os dois últimos meses fechados.
    const [anterior, atual] = meses.slice(-3, -1);
    if (anterior.pedidas >= POUCOS && atual.pedidas >= POUCOS && Math.abs(atual.percentual - anterior.percentual) >= 0.05) {
      const subiu = atual.percentual > anterior.percentual;
      lista.push({ tipo: subiu ? 'aviso' : 'info', texto: `A taxa de atraso ${subiu ? 'subiu' : 'caiu'} de ${pct(anterior.percentual)}% para ${pct(atual.percentual)}% de ${anterior.rotulo} para ${atual.rotulo}.` });
    }
    if (resumo.abertasAtrasadas) {
      const contagem = new Map();
      for (const a of abertas.filter(x => !x.semFornecedor)) contagem.set(a.nome, (contagem.get(a.nome) || 0) + 1);
      const [nomeMaior, quantas] = [...contagem].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'pt-BR'))[0] || [];
      const valor = resumo.valorEmAtraso ? ` ${resumo.abertasAtrasadas === 1 ? 'soma' : 'somam'} ${dinheiro.formatar(resumo.valorEmAtraso)}` : '';
      lista.push({ tipo: 'aviso', texto: `${plural(resumo.abertasAtrasadas, 'peça aberta', 'peças abertas')}${valor} em atraso${resumo.abertasSemPreco ? ` (${resumo.abertasSemPreco} sem preço)` : ''}${nomeMaior ? `; ${quantas} delas são de ${nomeMaior}` : ''}.` });
    }
    const pouco = comparaveis.filter(f => f.poucosDados && f.percentual >= 0.5).sort((a, b) => b.percentual - a.percentual)[0];
    if (pouco) lista.push({ tipo: 'info', texto: `${pouco.nome}: ${pouco.atrasadas} de ${pouco.pedidas} ${pouco.atrasadas === 1 ? 'atrasou' : 'atrasaram'}, mas são poucos dados; evite concluir por enquanto.` });
    const valorTotal = fornecedores.reduce((t, f) => t + f.valor, 0);
    const maiorValor = confiaveis.filter(f => f.valor > 0).sort((a, b) => b.valor - a.valor)[0];
    if (maiorValor) {
      const atraso = maiorValor.percentual ? `atrasa em ${pct(maiorValor.percentual)}% das peças` : 'está sem atraso no período';
      lista.push({ tipo: 'info', texto: `${maiorValor.nome} é o maior em valor (${dinheiro.formatar(maiorValor.valor)}, ${pct(maiorValor.valor / valorTotal)}% do total) e ${atraso}.` });
    }
    const sem = fornecedores.find(f => f.semFornecedor);
    if (sem) {
      const detalhe = [sem.valor ? dinheiro.formatar(sem.valor) : '', sem.semPreco ? `${sem.semPreco} sem preço` : ''].filter(Boolean).join(', ');
      lista.push({ tipo: 'info', texto: `${plural(sem.pedidas, 'peça pedida', 'peças pedidas')} sem fornecedor${detalhe ? ` (${detalhe})` : ''}: informe o fornecedor para ${sem.pedidas === 1 ? 'entrar' : 'entrarem'} na comparação.` });
    }
    return lista.slice(0, 6);
  }

  const api = { POUCOS, calcular, ordenar, topo };
  (globalThis.Painel ||= {}).indicadores = api;
  if (no) module.exports = api;
})();
