// Aba Análise: indicadores, gráficos por fornecedor e insights. Os números vêm de indicadores.js e se refazem a cada redesenho.
(function () {
  const P = globalThis.Painel;
  const { app, dinheiro, indicadores } = P;
  const { el, botao, plural } = app;

  const NOMES_MES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
  const FIXOS = [['ult12', 'Últimos 12 meses'], ['ult90', 'Últimos 90 dias'], ['tudo', 'Tudo']];
  let periodo = 'ult12';
  let expandido = false; // vale para os três gráficos por fornecedor

  const rotuloMes = mes => `${NOMES_MES[Number(mes.slice(5)) - 1]}/${mes.slice(0, 4)}`;
  const pct = v => (v === null ? '—' : `${Math.round(100 * v)}%`);
  const dec = v => (v === null ? '—' : v.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }));
  const reais = centavos => dinheiro.formatar(centavos) || 'R$ 0,00';
  const largura = (valor, maximo) => `${maximo ? Math.max(0, Math.min(100, 100 * valor / maximo)) : 0}%`;

  function svg(tag, atributos = {}, ...filhos) {
    const no = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [nome, valor] of Object.entries(atributos)) no.setAttribute(nome, valor);
    no.append(...filhos.flat().filter(f => f !== null && f !== undefined && f !== false));
    return no;
  }

  // Cada linha: nome, barra, valor e uma linha de apoio com quantas peças entraram na conta.
  const linha = (f, barra, valor, apoio) => el('li', {},
    el('span', { class: 'nome' }, f.nome),
    el('span', { class: 'trilho' }, barra),
    el('span', { class: 'num' }, valor),
    el('span', { class: 'apoio' }, apoio, f.poucosDados ? ' · poucos dados' : ''));

  function cartaoLista(id, titulo, subtitulo, fornecedores, desenharLinha, rodape, aoAlternar) {
    const { itens } = indicadores.topo(fornecedores, expandido);
    return el('section', { class: 'cartao-g', 'aria-label': titulo },
      el('h2', {}, titulo), el('p', { class: 'sub' }, subtitulo),
      itens.length ? el('ul', { class: 'lista' }, itens.map(desenharLinha)) : el('p', { class: 'vazio' }, 'Nenhum fornecedor no período.'),
      rodape,
      fornecedores.length > 5 && botao(expandido ? 'Mostrar só os 5 primeiros' : `Mostrar todos (${fornecedores.length})`, aoAlternar,
        { class: 'discreto expandir', 'data-foco': `analise-expandir-${id}` }));
  }

  function graficoMensal(analise) {
    const { meses, resumo } = analise;
    const L = 560, A = 190, base = 150, topo = 22, larg = 34, passo = (L - 40) / meses.length;
    const escala = Math.max(0.4, ...meses.map(m => m.percentual ?? 0));
    const alturaDe = p => (base - topo) * p / escala;
    const colunas = meses.map((m, i) => {
      const x = 30 + i * passo;
      const alt = m.percentual === null ? 0 : alturaDe(m.percentual);
      return svg('g', {},
        m.percentual === null ? null : svg('rect', { x, y: base - alt, width: larg, height: Math.max(alt, 1), rx: 4, class: `col${periodo === m.mes ? ' escolhido' : ''}` },
          svg('title', {}, `${rotuloMes(m.mes)}: ${pct(m.percentual)} de ${plural(m.pedidas, 'peça', 'peças')}`)),
        m.percentual === null ? null : svg('text', { x: x + larg / 2, y: base - alt - 5, 'text-anchor': 'middle', class: 'rot' }, pct(m.percentual)),
        svg('text', { x: x + larg / 2, y: base + 16, 'text-anchor': 'middle', class: `eixo${periodo === m.mes ? ' escolhido' : ''}` }, m.rotulo),
        svg('text', { x: x + larg / 2, y: base + 30, 'text-anchor': 'middle', class: 'eixo menor' }, String(m.pedidas)));
    });
    const media = resumo.percentual === null ? null : base - alturaDe(resumo.percentual);
    return el('section', { class: 'cartao-g', 'aria-label': '% de atraso por mês do pedido' },
      el('h2', {}, '% de atraso por mês do pedido'),
      el('p', { class: 'sub' }, 'Colunas: % atrasado · abaixo do mês: nº de peças pedidas'),
      svg('svg', { viewBox: `0 0 ${L} ${A}`, class: 'grafico', role: 'img',
        'aria-label': `Percentual de atraso por mês do pedido: ${meses.map(m => `${m.rotulo} ${m.percentual === null ? 'sem pedidos' : pct(m.percentual)}`).join(', ')}` },
      media === null ? null : svg('line', { class: 'meta', x1: 24, x2: L - 8, y1: media, y2: media }), colunas),
      resumo.percentual === null ? null : el('p', { class: 'legenda' }, `Linha tracejada: ${pct(resumo.percentual)} no período escolhido. Os últimos 12 meses aparecem sempre.`));
  }

  function conteudo(area, pronto) {
    const c = app.contexto();
    const analise = pronto || indicadores.calcular(c.estado, c.hoje, c.locais, periodo);
    const { resumo, fornecedores } = analise;
    const alternar = id => () => {
      expandido = !expandido;
      conteudo(area);
      area.querySelector(`[data-foco="analise-expandir-${id}"]`)?.focus();
    };
    if (!resumo.pedidas) {
      area.replaceChildren(el('p', { class: 'vazio' }, 'Nenhuma peça pedida neste período. Escolha outro período ou aguarde novos pedidos.'));
      return analise;
    }
    const comNome = fornecedores.filter(f => !f.semFornecedor).length;
    const kpi = (rotulo, valor, apoio, alerta) => el('div', { class: `kpi${alerta ? ' destaque' : ''}` }, el('span', {}, rotulo), el('b', {}, valor), el('small', {}, apoio));
    const maxAtraso = Math.max(0, ...fornecedores.map(f => f.atrasoMedio ?? 0));
    const maxValor = Math.max(0, ...fornecedores.map(f => f.valor));
    area.replaceChildren(
      el('div', { class: 'kpis', role: 'group', 'aria-label': 'Resumo' },
        kpi('Peças pedidas', String(resumo.pedidas), comNome ? `${plural(comNome, 'fornecedor', 'fornecedores')}${fornecedores.length > comNome ? ' e peças sem fornecedor' : ''}` : 'só peças sem fornecedor'),
        kpi('Pedidos com atraso', pct(resumo.percentual), `${resumo.atrasadas} de ${plural(resumo.pedidas, 'peça', 'peças')}`, resumo.atrasadas > 0),
        kpi('Atraso médio', resumo.atrasoMedio === null ? '—' : `${dec(resumo.atrasoMedio)} d.u.`, 'só as peças atrasadas'),
        kpi('Valor em atraso agora', reais(resumo.valorEmAtraso),
          `${plural(resumo.abertasAtrasadas, 'peça aberta', 'peças abertas')}${resumo.abertasSemPreco ? `, ${resumo.abertasSemPreco} sem preço` : ''}`),
        kpi('Prazo médio de entrega', resumo.prazoMedioEntrega === null ? '—' : `${dec(resumo.prazoMedioEntrega)} d.u.`, 'do pedido à entrega')),
      el('div', { class: 'grade' },
        cartaoLista('atraso', 'Atraso médio por fornecedor', 'Dias úteis de atraso, só nas peças atrasadas',
          indicadores.ordenar(fornecedores, 'atraso'),
          f => linha(f, el('span', { class: `barra-v${f.poucosDados ? ' pouco' : ''}`, style: `width:${largura(f.atrasoMedio ?? 0, maxAtraso)}` }),
            f.atrasoMedio === null ? '—' : [el('b', {}, dec(f.atrasoMedio)), ' d.u.'], `${f.atrasadas} de ${f.pedidas}`), null, alternar('atraso')),
        cartaoLista('percentual', 'Pedidos x atrasos por fornecedor', '% das peças pedidas que atrasaram',
          indicadores.ordenar(fornecedores, 'percentual'),
          f => linha(f, [['bom', f.noPrazo, 'no prazo'], ['medio', f.entreguesAtrasadas, 'entregues atrasadas'], ['ruim', f.abertasAtrasadas, 'atrasadas agora']]
            .map(([classe, n, texto]) => el('span', { class: `seg ${classe}`, style: `width:${largura(n, f.pedidas)}`, title: `${n} ${texto}` })),
          [el('b', {}, pct(f.percentual)), el('span', { class: 'so-leitor' }, ` (${f.noPrazo} no prazo, ${f.entreguesAtrasadas} entregues atrasadas, ${f.abertasAtrasadas} atrasadas agora)`)],
          `${plural(f.pedidas, 'pedida', 'pedidas')}`),
          el('p', { class: 'legenda' }, el('span', {}, el('i', { class: 'bom' }), 'No prazo'), el('span', {}, el('i', { class: 'medio' }), 'Entregue atrasada'),
            el('span', {}, el('i', { class: 'ruim' }), 'Atrasada agora')), alternar('percentual')),
        cartaoLista('valor', 'Custo e volume por fornecedor', 'Valor total (preço x quantidade) e número de peças',
          indicadores.ordenar(fornecedores, 'valor'),
          f => linha(f, el('span', { class: 'barra-v azul', style: `width:${largura(f.valor, maxValor)}` }), [el('b', {}, reais(f.valor))],
            `${plural(f.pedidas, 'peça', 'peças')}${f.valorPorPeca ? ` · ${reais(f.valorPorPeca)} por peça` : ''}${f.semPreco ? ` · ${f.semPreco} sem preço` : ''}`),
          null, alternar('valor')),
        graficoMensal(analise)),
      el('section', { class: 'cartao-g insights', 'aria-label': 'Insights' },
        el('h2', {}, 'Insights'), el('p', { class: 'sub' }, 'Frases geradas dos dados; só aparecem com peças suficientes'),
        analise.insights.length ? el('ul', {}, analise.insights.map(i => el('li', { class: `ins-${i.tipo}` }, el('span', {}, i.texto))))
          : el('p', { class: 'vazio' }, 'Nenhum destaque no período.')));
    const hora = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    area.querySelector('.kpis').before(el('p', { class: 'nota' }, `Calculado às ${hora} · peças da Associação já pedidas, atraso em dias úteis`));
    return analise;
  }

  function desenhar(principal) {
    const c = app.contexto();
    const analise = indicadores.calcular(c.estado, c.hoje, c.locais, periodo);
    const { mesesDisponiveis } = analise;
    const meses = mesesDisponiveis.includes(periodo) || FIXOS.some(([v]) => v === periodo) ? mesesDisponiveis : [periodo, ...mesesDisponiveis];
    const area = el('div', { class: 'analise' });
    const conteudoArea = el('div', {});
    const seletor = el('select', { 'data-foco': 'analise-periodo', 'aria-label': 'Período, pela data do pedido',
      onchange: ev => {
        periodo = ev.target.value;
        const nova = conteudo(conteudoArea);
        app.anunciar(`Período ${ev.target.selectedOptions[0].textContent}: ${plural(nova.resumo.pedidas, 'peça pedida', 'peças pedidas')}`);
      } },
    FIXOS.map(([valor, rotulo]) => el('option', { value: valor }, rotulo)),
    meses.length ? el('optgroup', { label: 'Mês do pedido' }, meses.map(mes => el('option', { value: mes }, rotuloMes(mes)))) : null);
    seletor.value = periodo;
    area.append(el('div', { class: 'analise-barra barra' }, el('label', {}, 'Período ', seletor)), conteudoArea);
    principal.append(area);
    conteudo(conteudoArea, analise);
  }

  app.registrarAba('Análise', desenhar);
})();
