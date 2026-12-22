// Importação da cotação de peças: acha o veículo pela placa e confere antes de gravar.
(function () {
  const P = globalThis.Painel;
  const { app, cotacao, dinheiro, pasta, regras } = P;
  const { el, botao, plural } = app;

  async function importar(paginas, bytes) {
    let lido;
    try { lido = cotacao.lerCotacao(paginas, await cotacao.extrairCores(globalThis.pdfjsLib, bytes)); }
    catch (erro) {
      console.warn(erro);
      app.avisar('Cotação não lida', erro.name === 'CotacaoNaoLida' ? erro.message : 'Não foi possível ler este arquivo.', 'Nada foi importado.');
      return;
    }
    const { abertos, encerrados } = cotacao.veiculosDaPlaca(app.contexto().estado, lido.placa);
    if (!abertos.length) {
      app.avisar(...(encerrados.length
        ? ['Veículo encerrado', `O veículo ${lido.placa} está encerrado. Reabra antes de importar a cotação.`]
        : ['Veículo não encontrado', `Nenhum veículo cadastrado com a placa ${lido.placa}. Importe primeiro o orçamento ou cadastre o veículo.`]),
      'Nada foi importado.');
    } else if (abertos.length === 1) conferir(abertos[0].id, lido, bytes);
    else {
      app.formulario('Qual veículo?', [{ nome: 'veiculoId', rotulo: `Há mais de um cadastro com a placa ${lido.placa}`, tipo: 'select', obrigatorio: true,
        opcoes: [['', 'Escolha…'], ...abertos.map(v => [v.id, `Sinistro ${v.sinistro} — ${v.modelo}`])] }],
      ({ veiculoId }) => { setTimeout(() => conferir(veiculoId, lido, bytes)); return true; });
    }
  }

  function conferir(veiculoId, lido, bytes) {
    P.detalhe.abrir(veiculoId);
    const { estado } = app.contexto();
    const veiculo = estado.veiculos[veiculoId];
    // Retrato das peças no momento da conferência: se mudarem, a gravação é recusada.
    const pecas = Object.values(estado.pecas).filter(p => p.veiculoId === veiculoId);
    const porId = new Map(pecas.map(p => [p.id, p]));
    const opcoes = pecas.filter(p => p.status !== 'cancelada').sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
      .map(p => [p.id, [p.nome, p.codigo, regras.daOficina(p) && 'oficina'].filter(Boolean).join(' · ')]);
    const casamento = cotacao.casarCotacao(lido.linhas, pecas);

    const d = app.dialogo('Conferir cotação', { class: 'largo cotacao' });
    d.janela.addEventListener('cancel', ev => ev.preventDefault()); // Esc não descarta a conferência

    const limparErros = onde => {
      for (const e of onde.querySelectorAll('.erro-linha')) e.remove();
      for (const e of onde.querySelectorAll('[aria-invalid]')) { e.removeAttribute('aria-invalid'); e.removeAttribute('aria-describedby'); }
    };

    const linhas = casamento.itens.map(({ linha, pecaId, avisos }) => {
      const nome = linha.nome || linha.codigo;
      const entrada = (rotulo, valor, extra = {}) => el('input', { 'aria-label': `${rotulo} de ${nome}`, value: valor, disabled: linha.oficina, ...extra });
      // Linha amarela: o que está escrito nela fica guardado na peça, e pode ser ajustado aqui.
      const observacao = linha.destaque ? el('input', { 'aria-label': `Observação de ${nome}`, class: 'observacao',
        value: cotacao.observacaoDe(linha) }) : null;
      const marcar = el('input', { type: 'checkbox', 'aria-label': `Importar ${nome}`,
        checked: !!pecaId && !linha.incerta && (linha.oficina || linha.destaque || linha.preco !== null) });
      const destino = el('select', { 'aria-label': `Peça no painel para ${nome}` },
        [['', 'Não identificada'], ['nova', 'Adicionar como peça nova'], ...opcoes].map(([v, r]) => el('option', { value: v }, r)));
      destino.value = pecaId;
      const fornecedor = entrada('Fornecedor', linha.fornecedor, { class: 'fornecedor' });
      const preco = entrada('Preço unitário', dinheiro.formatar(linha.preco), { size: 11, inputmode: 'decimal' });
      const atual = el('small', {});
      const mostrarAtual = () => {
        const p = porId.get(destino.value);
        // Só aparece quando há o que será trocado.
        atual.textContent = p && ((p.preco ?? null) !== null || p.fornecedor)
          ? `Hoje: ${dinheiro.formatar(p.preco) || 'sem preço'} · ${p.fornecedor || 'sem fornecedor'}` : '';
      };
      const selos = el('td', {});
      const mostrarSelos = () => {
        const escolhidaAMao = destino.value !== pecaId;
        const textos = [
          linha.oficina && 'Fornecida pela oficina',
          linha.destaque && 'Destacada em amarelo',
          !linha.oficina && linha.preco === null && !linha.duvidas.length && 'Sem escolha na cotação',
          !destino.value && 'Peça não identificada',
          ...linha.duvidas, ...(escolhidaAMao ? [] : avisos),
        ].filter(Boolean);
        selos.replaceChildren(...textos.map(t => el('span', { class: 'selo atencao' }, t)));
        tr.className = textos.length ? 'duvida' : '';
      };
      const tr = el('tr', {},
        el('td', { class: 'selecao' }, el('label', { class: 'marca' }, marcar)),
        el('td', { class: 'nome' }, nome, el('small', {}, [`Item ${linha.item}`, linha.codigo, `Qtd. ${linha.quantidade ?? '—'}`, linha.complemento]
          .filter(Boolean).join(' · ')), observacao && el('label', { class: 'campo' }, el('span', {}, 'Observação salva na peça'), observacao)),
        el('td', { 'data-rotulo': 'Peça no painel' }, destino, atual),
        el('td', { 'data-rotulo': 'Fornecedor' }, fornecedor),
        el('td', { 'data-rotulo': 'Preço unit.' }, preco),
        selos);
      destino.onchange = () => {
        marcar.checked = !!destino.value && (linha.oficina || !!observacao?.value.trim() || !!preco.value.trim());
        mostrarAtual();
        mostrarSelos();
      };
      mostrarAtual();
      mostrarSelos();
      // Mexer na linha apaga o erro que estava nela.
      tr.addEventListener('input', () => limparErros(tr));
      return { tr, linha, marcar, destino, fornecedor, preco, observacao, selos };
    });

    const casadas = casamento.itens.filter(i => i.pecaId).length;
    const atencao = linhas.filter(l => l.tr.className).length;
    const sobras = casamento.semCotacao.map(id => porId.get(id).nome);
    const resumoMarcadas = el('span', { class: 'resumo-marcadas', 'aria-live': 'polite' });
    const todas = el('input', { type: 'checkbox' });
    const soAtencao = el('input', { type: 'checkbox' });
    const marcaveis = () => linhas.filter(l => !l.tr.hidden && l.destino.value && !l.linha.incerta);
    const atualizarResumo = () => {
      const marcadas = linhas.filter(l => l.marcar.checked);
      const total = marcadas.reduce((s, l) => s + (l.linha.oficina ? 0 : dinheiro.lerReais(l.preco.value) || 0)
        * (porId.get(l.destino.value)?.quantidade || l.linha.quantidade || 1), 0);
      // Com o filtro ligado, o resumo (anunciado ao leitor de tela) diz quantas linhas sobraram.
      const filtro = soAtencao.checked ? `Mostrando ${linhas.filter(l => !l.tr.hidden).length} de ${linhas.length} linhas · ` : '';
      resumoMarcadas.textContent = `${filtro}${plural(marcadas.length, 'linha marcada', 'linhas marcadas')} · total ${dinheiro.formatar(total)}`;
      const podem = marcaveis();
      const feitas = podem.filter(l => l.marcar.checked).length;
      todas.disabled = !podem.length;
      todas.checked = !!podem.length && feitas === podem.length;
      todas.indeterminate = feitas > 0 && feitas < podem.length;
    };
    todas.onchange = () => {
      // Marcar só alcança linhas com peça escolhida e sem leitura duvidosa; desmarcar alcança todas as visíveis.
      for (const l of todas.checked ? marcaveis() : linhas.filter(l => !l.tr.hidden)) l.marcar.checked = todas.checked;
    };
    soAtencao.onchange = () => { for (const l of linhas) l.tr.hidden = soAtencao.checked && !l.tr.className; };

    // O erro fica na própria linha, que é trazida para a tela.
    const apontar = erros => {
      limparErros(form);
      for (const { l, campo, texto } of erros) {
        l.tr.hidden = false;
        const id = `erro-${app.novoId()}`;
        l.selos.append(el('span', { class: 'erro-linha', role: 'alert', id }, texto));
        l[campo].setAttribute('aria-invalid', 'true');
        l[campo].setAttribute('aria-describedby', id);
      }
      const [{ l, campo }] = erros;
      l.tr.scrollIntoView({ block: 'center' });
      l[campo].focus({ preventScroll: true });
    };

    const form = el('form', {},
      el('p', {}, `Veículo ${veiculo.placa} · sinistro ${veiculo.sinistro}. ${casadas} de ${plural(lido.linhas.length, 'linha', 'linhas')} com a peça identificada no painel`,
        atencao ? `; ${plural(atencao, 'pede', 'pedem')} atenção (destacadas).` : '.'),
      lido.confere ? null : el('div', { class: 'alerta', role: 'alert' }, el('strong', {}, 'Confira os valores no PDF'),
        el('p', {}, lido.totalGeral === null
          ? `O total geral não foi encontrado, então a soma em azul (${dinheiro.formatar(lido.soma)}) não foi conferida.`
          : `A soma em azul (${dinheiro.formatar(lido.soma)}) não confere com o total geral (${dinheiro.formatar(lido.totalGeral)}).`)),
      el('div', { class: 'opcoes' }, el('label', {}, todas, ' Marcar todas'),
        atencao ? el('label', {}, soAtencao, ` Mostrar só as que pedem atenção (${atencao})`) : null),
      el('div', { class: 'rolagem' }, el('table', {},
        el('thead', {}, el('tr', {}, ['Importar', 'Linha da cotação', 'Peça no painel', 'Fornecedor', 'Preço unit.', 'Atenção']
          .map(t => el('th', { scope: 'col' }, t)))),
        el('tbody', {}, linhas.map(l => l.tr)))),
      sobras.length ? el('p', {}, el('strong', {}, 'Sem linha identificada na cotação (não mudam): '), `${sobras.join(', ')}.`) : null,
      el('div', { class: 'rodape' }, el('button', { type: 'submit', class: 'principal' }, 'Salvar'), resumoMarcadas));
    resumoMarcadas.before(app.botaoDescartar(d, form));
    // "Marcar todas" muda o que será gravado, apesar de ficar junto das opções de visualização.
    todas.addEventListener('change', () => form.dispatchEvent(new Event('change')));

    form.onsubmit = async ev => {
      ev.preventDefault();
      const marcadas = linhas.filter(l => l.marcar.checked);
      const semPeca = marcadas.filter(l => !l.destino.value);
      if (semPeca.length) return apontar(semPeca.map(l => ({ l, campo: 'destino', texto: 'Escolha a peça ou desmarque a linha.' })));
      const plano = cotacao.planejarCotacao(marcadas.map(l => ({ linha: l.linha, destino: l.destino.value,
        fornecedor: l.fornecedor.value.trim(), preco: l.preco.value.trim(), observacao: l.observacao?.value.trim() })), pecas);
      if (plano.erros.length) return apontar(plano.erros.map(e => ({ ...e, l: linhas.find(l => l.linha === e.linha) })));
      const { itens, oficina, avisos } = plano;
      const novas = plano.novas.map(p => ({ ...p, id: app.novoId() }));
      if (!itens.length && !oficina.length && !novas.length) {
        d.fechar();
        return app.avisar('Nada a atualizar', 'As peças marcadas já estão como na cotação. Nada foi gravado.', ...avisos);
      }
      const precos = itens.filter(i => 'preco' in i).length;
      const fornecedores = itens.filter(i => i.fornecedor).length;
      const observacoes = itens.filter(i => i.observacao).length;
      const resumo = [`Aplicar a cotação ao veículo ${veiculo.placa}:`,
        [precos && plural(precos, 'preço', 'preços'), fornecedores && plural(fornecedores, 'fornecedor', 'fornecedores'),
          observacoes && plural(observacoes, 'observação', 'observações'),
          oficina.length && `${plural(oficina.length, 'peça passa', 'peças passam')} para a oficina`,
          novas.length && plural(novas.length, 'peça nova', 'peças novas')].filter(Boolean).join(', ') + '.',
        ...avisos].join(' ');
      const salvou = await app.salvar('cotacao.aplicar', { veiculoId, base: pecas.map(p => p.id), itens, oficina, novas }, {
        resumo, ...(oficina.length && { motivo: 'Informado na cotação' }),
        antesDeGravar: () => pasta.gravarPdf(app.contexto().raiz, `${veiculoId}-cotacao-${Date.now()}`, bytes),
      });
      if (salvou) d.fechar();
    };
    // Depois dos eventos da própria linha, que podem marcar ou desmarcar.
    // Caixa de marcar só no "change": no "input" o resumo desfaria o clique em "Marcar todas".
    form.addEventListener('input', ev => { if (ev.target.type !== 'checkbox') atualizarResumo(); });
    form.addEventListener('change', atualizarResumo);
    atualizarResumo();
    d.corpo.append(form);
    // Pelo teclado, a conferência começa no topo, na ordem da leitura.
    form.querySelector('.opcoes input:not(:disabled), tbody input, tbody select').focus({ preventScroll: true });
    d.corpo.scrollTop = 0;
  }

  P.cotacaoTela = { importar };
})();
