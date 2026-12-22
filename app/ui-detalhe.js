// Detalhe do veículo: peças, seleção múltipla e ações de cada etapa.
(function () {
  const P = globalThis.Painel;
  const { app, dias, dinheiro, regras } = P;
  const { el, botao, plural } = app;

  // Cor do selo de cada situação; o texto vem das regras.
  const CORES = {
    aguardando: 'neutro', congelada: 'gelo', atrasada: 'ruim', hoje: 'atencao', noPrazo: 'bom', entregueNoPrazo: 'bom',
    entregueForaDoPrazo: 'ruim', entregue: 'neutro', nfPendente: 'atencao', nf: 'bom', cancelada: 'neutro',
  };
  const { ENTREGUES } = regras;
  const { ROTULOS_DATA } = P.acoes;
  const ORDEM = { cotacao: ['aguardando', 'congelada'], pedido: ['pedida'], entregue: ['entregue'],
    nfPendente: ['nfPendente', 'nf'], concluido: ['nf'] };
  const TITULOS = [['nome', 'Peça'], ['codigo', 'Código'], ['quantidade', 'Qtd.'], ['fornecimento', 'Fornecimento'],
    ['fornecedor', 'Fornecedor'], ['preco', 'Preço unit.'], ['situacao', 'Situação'],
    ['dataPedido', 'Pedido'], ['prazo', 'Prazo'], ['dataEntrega', 'Entrega'], ['dataNF', 'NF']];

  const TRACOS = { calendario: 'M4 6h16v14H4zM4 10h16M8 3v5M16 3v5', lapis: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4' };
  const icone = nome => app.icone(TRACOS[nome]);

  // Quando o preço mudou, o anterior aparece cortado; o leitor de tela ouve a frase inteira.
  function valorPreco({ preco, precoAnterior }) {
    const atual = dinheiro.formatar(preco) || '—';
    const anterior = dinheiro.formatar(precoAnterior);
    if (!anterior || precoAnterior === preco) return el('span', { class: 'preco' }, atual);
    return el('span', { class: 'preco' }, el('span', { class: 'so-leitor' }, `de ${anterior} para ${atual}`),
      el('s', { 'aria-hidden': 'true' }, anterior), ' ', el('span', { class: 'atual', 'aria-hidden': 'true' }, atual));
  }

  // Peças fornecidas pela oficina: somente consulta, sem etapas nem prazo.
  function listaOficina(pecas, acompanhadas = [], { botaoLinha, ...atributos } = {}) {
    const nomes = new Set(acompanhadas.map(p => P.orcamento.normalizarNome(p.nome)));
    return el('details', { class: 'oficina-lista', ...atributos },
      el('summary', {}, `Fornecidas pela oficina (${pecas.length}), somente consulta`),
      el('div', { class: 'rolagem' }, el('table', {},
        el('thead', {}, el('tr', {}, ['Peça', 'Código', 'Qtd.', 'Preço unit.', ''].map(t => el('th', { scope: 'col' }, t)))),
        el('tbody', {}, pecas.map(p => el('tr', {},
          el('td', {}, p.nome, p.complemento && el('small', {}, p.complemento), p.observacao && el('small', {}, `Observação: ${p.observacao}`), p.fornecedor && el('small', {}, `Fornecedor: ${p.fornecedor}`)),
          el('td', { 'data-rotulo': 'Código' }, p.codigo || '—'),
          el('td', { 'data-rotulo': 'Qtd.' }, p.quantidade ?? '—'),
          el('td', { 'data-rotulo': 'Preço unit.' }, valorPreco(p)),
          el('td', {}, nomes.has(P.orcamento.normalizarNome(p.nome))
            && el('span', { class: 'selo atencao' }, 'Nome também na Associação: conferir'), botaoLinha?.(p))))))));
  }

  function abrir(veiculoId, coluna) {
    const d = app.dialogo('Peças do veículo', { class: 'largo detalhe' });
    const marcadas = new Set();
    const filtro = { texto: '', status: '', fornecimento: '', fornecedor: '' };
    const filtrando = () => Object.values(filtro).some(Boolean);
    let ordem = null; // { coluna, direcao }; sem ordem, as peças da coluna de origem vêm primeiro
    let oficinaAberta = false;
    let ultimoFoco = '';
    const achar = chave => chave && d.janela.querySelector(`[data-foco="${CSS.escape(chave)}"]`);
    d.janela.addEventListener('focusin', ev => { if (ev.target.dataset.foco) ultimoFoco = ev.target.dataset.foco; });

    function desenhar() {
      const foco = document.activeElement?.dataset?.foco;
      const cursor = document.activeElement?.selectionStart;
      const c = app.contexto();
      const veiculo = c.estado.veiculos[veiculoId];
      if (!veiculo) return d.fechar();
      const primeiro = ORDEM[coluna] || [];
      const pecas = Object.values(c.estado.pecas).filter(p => p.veiculoId === veiculoId)
        .sort((a, b) => primeiro.includes(b.status) - primeiro.includes(a.status)
          || (a.status === 'cancelada') - (b.status === 'cancelada') || a.nome.localeCompare(b.nome));
      const acompanhadas = pecas.filter(p => !regras.daOficina(p));
      // Inclui a lista antiga, só de consulta, dos veículos ainda sem complemento.
      const daOficina = [...pecas.filter(p => regras.daOficina(p) && p.status !== 'cancelada'),
        ...(veiculo.pecasOficina || []).map(p => ({ ...p, fornecimento: 'oficina' }))];
      const filtrar = lista => regras.filtrarPecas(lista, filtro, c.hoje, c.locais, !!veiculo.encerrado);
      let visiveis = filtrar(acompanhadas);
      const visiveisOficina = filtrar(daOficina);
      if (ordem) visiveis = regras.ordenarPecas(visiveis, ordem.coluna, ordem.direcao, c.hoje, c.locais);
      // Peça escondida pelo filtro sai da seleção: nenhuma ação atinge o que não está na tela.
      for (const id of marcadas) if (!visiveis.some(p => p.id === id)) marcadas.delete(id);
      const oficina = c.estado.oficinas[veiculo.oficinaId];
      const fim = veiculo.encerrado;
      const visao = fim ? { ...c, podeEditar: false } : c;
      d.janela.querySelector('h2').replaceChildren(P.quadro.placa(veiculo.placa), el('span', {}, veiculo.modelo));
      d.corpo.replaceChildren(
        el('p', { class: 'ficha' }, [`Sinistro ${veiculo.sinistro}`, P.quadro.TIPOS[veiculo.tipo] || veiculo.tipo, oficina?.nome || 'Oficina não encontrada']
          .map(t => el('span', {}, t))),
        ...(fim ? [el('div', { class: 'encerramento' },
          el('strong', {}, `Encerrado antes do fim em ${dias.formatar(fim.em)} por ${fim.por}: ${regras.rotuloEncerramento(fim)}`),
          fim.motivo && el('p', {}, fim.motivo))] : []),
        ...(!fim && pecas.some(regras.conferirFornecimento) ? [el('div', { class: 'alerta' },
          el('strong', {}, 'Conferir fornecimento'),
          el('p', {}, 'No último orçamento há peça acompanhada que passou a constar como fornecida pela oficina.'
            + (visao.podeEditar ? ' Escolha “Passar para Oficina” ou “Manter na Associação”.' : '')))] : []),
        barraFiltro([...acompanhadas, ...daOficina], visiveis.length + visiveisOficina.length),
        visiveis.length ? el('div', { class: 'rolagem' }, tabela(visao, veiculo, visiveis))
          : el('p', { class: 'vazio' }, filtrando() ? 'Nenhuma peça da Associação com este filtro.' : 'Nenhuma peça acompanhada pela Associação.'),
        ...(visiveisOficina.length ? [quadroOficina(visao, veiculo, visiveisOficina, acompanhadas)] : []),
        totais([...acompanhadas, ...daOficina], [...visiveis, ...visiveisOficina]));
      // A barra fica fora da área que rola: a próxima ação está sempre à vista.
      d.janela.querySelector(':scope > .acoes')?.remove();
      if (visao.podeEditar) d.janela.insertBefore(acoes(veiculo, pecas.filter(p => marcadas.has(p.id)), visiveis), d.rodape);
      const edicao = !c.podeEditar ? []
        : fim ? [botao('Reabrir veículo', () => reabrir(veiculo), { class: 'principal', 'data-foco': 'reabrir' })]
          : [botao('Editar veículo', () => editarVeiculo(veiculo.id), { 'data-foco': 'editar-veiculo' }),
            botao('Adicionar peça', () => adicionarPeca(veiculo), { 'data-foco': 'adicionar-peca' }),
            ...(regras.concluidoPorNF(pecas) ? []
              : [botao('Concluir antes do fim', () => encerrar(veiculo, pecas), { class: 'perigo', 'data-foco': 'encerrar' })])];
      d.rodape.replaceChildren(...edicao, botao('Relatório (.xlsx)', relatorio, { 'data-foco': 'relatorio' }), botao('Fechar', d.fechar));
      app.anunciar(`${visiveis.length + visiveisOficina.length} de ${plural(acompanhadas.length + daOficina.length, 'peça', 'peças')}`, d.janela);
      if (foco) {
        const alvoFoco = d.janela.querySelector(`[data-foco="${CSS.escape(foco)}"]`);
        alvoFoco?.focus();
        if (cursor !== undefined && cursor !== null && alvoFoco?.setSelectionRange) alvoFoco.setSelectionRange(cursor, cursor);
      }
    }

    // Todas as peças do veículo, independentemente do filtro da tela.
    const relatorio = () => app.baixarPlanilha(({ estado, usuario, hoje, locais }) => ({
      nome: P.relatorio.nomeVeiculo(estado.veiculos[veiculoId].placa, hoje),
      planilha: P.relatorio.planilhaVeiculo(P.relatorio.dadosVeiculo(estado, veiculoId, hoje, locais), { usuario, hoje }),
    }));

    function seletor(nome, rotulo, opcoes) {
      const campo = el('select', { 'data-foco': `filtro-${nome}`, onchange: ev => { filtro[nome] = ev.target.value; desenhar(); } },
        opcoes.map(([v, r]) => el('option', { value: v }, r)));
      campo.value = filtro[nome];
      return el('label', {}, `${rotulo} `, campo);
    }

    function barraFiltro(todas, mostradas) {
      const nomes = [...new Set([...todas.map(p => (p.fornecedor || '').trim()), filtro.fornecedor]
        .filter(n => n && n !== regras.SEM_FORNECEDOR))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
      return el('div', { class: 'barra filtro-pecas' },
        el('label', {}, 'Filtrar peça, código ou fornecedor ', el('input', { type: 'search', value: filtro.texto, 'data-foco': 'filtro-texto',
          oninput: ev => { filtro.texto = ev.target.value; desenhar(); } })),
        // "Concluído" e "Encerrado" são do veículo, não de uma peça.
        seletor('status', 'Status', P.quadro.STATUS.filter(([v]) => !['concluido', 'encerrado'].includes(v))),
        seletor('fornecimento', 'Fornecimento', [['', 'Todos'], ['associacao', 'Associação'], ['oficina', 'Oficina']]),
        seletor('fornecedor', 'Fornecedor', [['', 'Todos'], ...nomes.map(n => [n, n]), [regras.SEM_FORNECEDOR, 'Sem fornecedor']]),
        el('span', {}, `${mostradas} de ${plural(todas.length, 'peça', 'peças')}`),
        ...(filtrando() ? [botao('Limpar filtro', () => { for (const k in filtro) filtro[k] = ''; desenhar(); },
          { class: 'discreto', 'data-foco': 'limpar-filtro' })] : []));
    }

    function quadroOficina(c, veiculo, pecas, acompanhadas) {
      // Aberto à força quando o filtro pede peças da oficina.
      const forcado = filtro.fornecimento === 'oficina';
      return listaOficina(pecas, acompanhadas.filter(p => p.status !== 'cancelada'), {
        open: oficinaAberta || forcado,
        ontoggle: ev => { if (!forcado) oficinaAberta = ev.target.open; },
        // Linhas da lista antiga não têm id: não há o que alterar.
        botaoLinha: p => c.podeEditar && p.id && regras.MUDA_FORNECIMENTO.includes(p.status)
          && botao('Passar para Associação', () => paraAssociacao(p, veiculo), { 'data-foco': `associacao-${p.id}` }),
      });
    }

    function totais(pecas, visiveis) {
      const geral = dinheiro.totais(pecas);
      const parcial = dinheiro.totais(visiveis);
      const item = (rotulo, valor) => el('span', {}, `${rotulo}: `, el('strong', {}, dinheiro.formatar(valor)));
      const faltam = n => n > 0 && el('small', {}, `${plural(n, 'peça sem preço', 'peças sem preço')} fora da soma`);
      return el('div', { class: 'totais' },
        item('Total Associação', geral.associacao), item('Total Oficina', geral.oficina), item('Total', geral.total), faltam(geral.semPreco),
        filtrando() && el('p', {}, item(`Total filtrado (${plural(parcial.quantidade, 'peça', 'peças')})`, parcial.total), faltam(parcial.semPreco)));
    }

    // Clique no título: crescente, decrescente e volta à ordem padrão.
    function cabecalho([coluna, rotulo]) {
      const ativa = ordem?.coluna === coluna ? ordem.direcao : 0;
      return app.cabecalhoOrdenavel(rotulo, ativa, () => {
        ordem = !ativa ? { coluna, direcao: 1 } : ativa === 1 ? { coluna, direcao: -1 } : null;
        desenhar();
      }, `ordem-${coluna}`);
    }

    function tabela(c, veiculo, pecas) {
      const todas = pecas.length > 0 && pecas.every(p => marcadas.has(p.id));
      const marcar = (ids, sim) => { for (const id of ids) sim ? marcadas.add(id) : marcadas.delete(id); desenhar(); };
      return el('table', { role: 'table' },
        el('thead', {}, el('tr', { role: 'row' },
          c.podeEditar && el('th', {}, el('label', { class: 'marca' }, el('input', { type: 'checkbox', 'aria-label': 'Selecionar todas',
            checked: todas, 'data-foco': 'todas', onchange: ev => marcar(pecas.map(p => p.id), ev.target.checked) }))),
          TITULOS.map(cabecalho), c.podeEditar && el('th', {}, 'Ajustes'))),
        el('tbody', {}, pecas.map(p => {
          const s = regras.situacao(p, c.hoje, c.locais);
          const codigo = regras.codigoExibido(p, c.hoje, c.locais);
          const parada = veiculo.encerrado && ['atrasada', 'hoje', 'noPrazo'].includes(s.codigo);
          const classe = parada ? 'neutro' : CORES[codigo];
          const rotulo = parada ? regras.ROTULO_PARADA : regras.ROTULOS_SITUACAO[codigo];
          const detalhe = parada ? ''
            : ['nfPendente', 'nf'].includes(p.status) && p.prazo
            ? (p.dataEntrega <= p.prazo ? 'entregue no prazo' : 'entregue fora do prazo')
            : s.codigo === 'atrasada' ? (s.atraso ? plural(s.atraso, 'dia útil', 'dias úteis') : `desde ${dias.formatar(p.prazo)}`)
            : s.codigo === 'congelada' ? `${veiculo.encerrado ? 'por' : 'há'} ${plural(dias.diasCorridos(p.congeladaEm, veiculo.encerrado?.em || c.hoje), 'dia', 'dias')}: ${p.motivoCongelamento}`
              : '';
          return el('tr', { role: 'row' },
            c.podeEditar && el('td', { role: 'cell', class: 'selecao' }, el('label', { class: 'marca' }, el('input', { type: 'checkbox', 'aria-label': `Selecionar ${p.nome}`,
              checked: marcadas.has(p.id), 'data-foco': `marca-${p.id}`, onchange: ev => marcar([p.id], ev.target.checked) }))),
            el('td', { role: 'cell', class: 'nome' }, p.nome, p.complemento && el('small', {}, p.complemento),
              p.observacao && el('small', {}, `Observação: ${p.observacao}`)),
            el('td', { role: 'cell', 'data-rotulo': 'Código' }, p.codigo || '—'), el('td', { role: 'cell', 'data-rotulo': 'Qtd.' }, p.quantidade),
            el('td', { role: 'cell', 'data-rotulo': 'Fornecimento' }, 'Associação'),
            el('td', { role: 'cell', 'data-rotulo': 'Fornecedor' }, p.fornecedor || '—'),
            el('td', { role: 'cell', class: 'valor', 'data-rotulo': 'Preço unit.' }, valorPreco(p),
              c.podeEditar && p.status !== 'cancelada' && botaoIcone('lapis', `Alterar preço de ${p.nome}`, `preco-${p.id}`, () => editarPreco(p))),
            el('td', { role: 'cell', 'data-rotulo': 'Situação' }, el('span', { class: `selo ${classe}` }, rotulo), detalhe && el('small', {}, detalhe),
              regras.conferirFornecimento(p) && el('small', {}, el('span', { class: 'selo atencao' }, 'Agora consta como oficina'))),
            Object.keys(ROTULOS_DATA).map(n => el('td', { role: 'cell', class: 'data', 'data-rotulo': TITULOS.find(t => t[0] === n)[1] }, dias.formatar(p[n]) || '—',
              c.podeEditar && p[n] && p.status !== 'cancelada' && botaoData(p, veiculo, n))),
            c.podeEditar && el('td', { role: 'cell', class: 'ajustes' },
              p.status === 'aguardando' && botao('Congelar', () => congelar([p], veiculo), { 'data-foco': `gelo-${p.id}` }),
              p.status === 'congelada' && botao('Descongelar', () => descongelar([p], veiculo), { 'data-foco': `gelo-${p.id}` }),
              p.status === 'entregue' && botao('Enviar para NF', () => enviarNF([p], veiculo), { 'data-foco': `nf-${p.id}` }),
              p.status === 'nfPendente' && botao('Marcar NF recebida', () => marcarNF(p, veiculo), { 'data-foco': `nf-${p.id}` }),
              regras.conferirFornecimento(p) && regras.MUDA_FORNECIMENTO.includes(p.status)
                && botao('Passar para Oficina', () => passarOficina([p], veiculo), { 'data-foco': `oficina-${p.id}` }),
              regras.conferirFornecimento(p) && botao('Manter na Associação', () => manter(p, veiculo), { 'data-foco': `manter-${p.id}` }),
              botao('Editar', () => editarPeca(p.id), { class: 'discreto', 'data-foco': `editar-${p.id}` })));
        })));
    }

    const botaoIcone = (desenho, rotulo, foco, onclick) => el('button', { type: 'button', class: desenho, title: rotulo,
      'aria-label': rotulo, 'data-foco': foco, onclick }, icone(desenho));
    const botaoData = (p, veiculo, nome) => botaoIcone('calendario', `Alterar ${ROTULOS_DATA[nome].toLowerCase()} de ${p.nome}`,
      `${nome}-${p.id}`, () => editarDatas([p], veiculo, [nome]));

    function soEstas(ids) {
      marcadas.clear();
      for (const id of ids) marcadas.add(id);
      desenhar();
      // O atalho usado some: o foco segue para a ação principal da etapa.
      d.janela.querySelector('.acoes button.principal, .acoes button:not(.atalho)')?.focus();
    }
    const atalhos = grupos => grupos.map(g => botao(`${g.rotulo} (${g.ids.length})`, () => soEstas(g.ids),
      { class: 'atalho', 'data-foco': `etapa-${g.status}` }));
    const barra = (...filhos) => el('div', { class: 'rodape acoes', role: 'group', 'aria-label': 'Ações' }, ...filhos);

    function acoes(veiculo, escolhidas, visiveis) {
      if (!escolhidas.length) {
        const comProxima = regras.gruposPorEtapa(visiveis).filter(g => !['nf', 'cancelada'].includes(g.status));
        return barra(el('span', {}, comProxima.length ? 'Marque peças na tabela ou selecione por etapa:' : 'Marque peças na tabela para ver as ações.'),
          atalhos(comProxima));
      }
      const grupos = regras.gruposPorEtapa(escolhidas);
      const todas = (...status) => escolhidas.every(p => status.includes(p.status));
      const acao = (condicao, rotulo, fn, classe) => condicao && botao(rotulo, () => fn(escolhidas, veiculo), { class: classe, 'data-foco': rotulo });
      return barra(
        el('strong', {}, plural(escolhidas.length, 'selecionada:', 'selecionadas:')),
        // Com etapas misturadas não há como avançar: diz o motivo e oferece ficar com uma delas.
        grupos.length > 1 && el('span', { class: 'etapas' }, 'Etapas diferentes. Para avançar, fique só com:', atalhos(grupos)),
        acao(todas('aguardando'), 'Confirmar pedido', pedir, 'principal'),
        acao(todas('aguardando'), 'Congelar', congelar),
        acao(todas('congelada'), 'Descongelar', descongelar, 'principal'),
        acao(todas('pedida'), 'Confirmar entrega', entregar, 'principal'),
        acao(todas('entregue'), 'Enviar para NF', enviarNF, 'principal'),
        acao(todas('nfPendente'), 'Marcar NF recebida', receberNF, 'principal'),
        acao(todas('pedida', ...ENTREGUES), 'Editar datas', editarDatas),
        acao(todas('pedida', ...ENTREGUES), 'Voltar etapa', voltar),
        acao(todas(...regras.MUDA_FORNECIMENTO), 'Passar para Oficina', passarOficina),
        acao(escolhidas.every(p => p.status !== 'cancelada'), 'Definir fornecedor', definirFornecedor),
        acao(todas('cancelada'), 'Reativar', reativar, 'principal'),
        // Ação de risco: separada das demais, no fim da barra.
        acao(escolhidas.every(p => p.status !== 'cancelada'), 'Cancelar peças', cancelar, 'perigo'));
    }

    // Grava e, se deu certo, limpa a seleção.
    async function gravar(tipo, dados, resumo, motivo, opcoes) {
      const origem = ultimoFoco;
      const peca = dados.pecaIds?.[0] || dados.itens?.[0]?.pecaId || dados.pecaId || dados.pecas?.[0]?.id;
      const ok = await app.salvar(tipo, dados, { resumo, motivo, ...opcoes });
      if (ok) {
        marcadas.clear();
        desenhar();
        // O botão usado pode ter sumido com a mudança de etapa: cai na linha da mesma peça.
        setTimeout(() => (achar(origem) || achar(`marca-${peca}`) || achar('todas'))?.focus());
      }
      return ok;
    }
    const { congelar, descongelar, reativar, pedir, entregar, receberNF, enviarNF, marcarNF, editarDatas, encerrar, reabrir, manter, passarOficina, paraAssociacao, definirFornecedor, editarPreco, editarVeiculo, editarPeca, adicionarPeca, voltar, cancelar } = P.acoes.criar(gravar);

    const parar = app.aoMudar(desenhar);
    d.janela.addEventListener('close', () => {
      parar();
      // Volta ao cartão do veículo; se ele mudou de coluna, ao primeiro cartão dele.
      setTimeout(() => (document.querySelector(`[data-foco="${CSS.escape(`${coluna}-${veiculoId}`)}"]`)
        || document.querySelector(`.cartao[data-foco$="-${CSS.escape(veiculoId)}"]`)
        || document.querySelector('[data-foco="busca"]'))?.focus());
    });
    desenhar();
  }

  P.detalhe = { abrir, listaOficina, valorPreco };
})();
