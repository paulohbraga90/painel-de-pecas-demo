// Aba Oficinas: cadastro de oficinas e feriados locais. Nada é apagado, só desativado.
(function () {
  const P = globalThis.Painel;
  const { app, dias, regras } = P;
  const { el, botao } = app;

  function editarOficina(oficina = { id: app.novoId(), ativa: true }) {
    app.formulario(oficina.nome ? 'Editar oficina' : 'Nova oficina', [
      { nome: 'nome', rotulo: 'Nome', valor: oficina.nome, obrigatorio: true },
      { nome: 'cidade', rotulo: 'Cidade', valor: oficina.cidade },
      { nome: 'contato', rotulo: 'Contato', valor: oficina.contato },
      { nome: 'telefone', rotulo: 'Telefone', tipo: 'tel', valor: oficina.telefone },
    ], v => {
      // Envia só o que mudou, para não desfazer o que outra pessoa alterou enquanto o formulário estava aberto.
      const campos = oficina.nome ? Object.fromEntries(Object.entries(v).filter(([k, x]) => x !== (oficina[k] ?? ''))) : { ...v, ativa: true };
      if (!Object.keys(campos).length) return true;
      return app.salvar('oficina.salvar', { oficina: { id: oficina.id, ...campos } }, { resumo: `Salvar a oficina “${v.nome}”.` });
    });
  }

  const alternarOficina = o => app.salvar('oficina.salvar', { oficina: { id: o.id, ativa: !o.ativa } },
    { resumo: `${o.ativa ? 'Desativar' : 'Reativar'} a oficina “${o.nome}”.` });

  function novoFeriado() {
    app.formulario('Novo feriado local', [
      { nome: 'data', rotulo: 'Data', tipo: 'date', obrigatorio: true },
      { nome: 'nome', rotulo: 'Nome', obrigatorio: true },
    ], v => app.salvar('feriado.salvar', { feriado: { ...v, ativo: true } },
      { resumo: `Cadastrar o feriado “${v.nome}” em ${dias.formatar(v.data)}. Prazos já gravados não mudam.` }));
  }

  const alternarFeriado = f => app.salvar('feriado.salvar', { feriado: { data: f.data, ativo: !f.ativo } },
    { resumo: `${f.ativo ? 'Desativar' : 'Reativar'} o feriado “${f.nome}” (${dias.formatar(f.data)}).` });

  // Coluna escolhida de cada tabela: { rotulo, direcao } ou null, que é a ordem padrão. Fica guardada entre os redesenhos.
  const ordem = { oficinas: null, feriados: null };

  // Texto da busca de cada tabela; fica guardado entre os redesenhos.
  const buscas = { oficinas: '' };

  // colunas: { rotulo, celula(item), valor?(item) }; sem `valor`, a coluna não ordena. `padrao` dá a ordem inicial e o desempate.
  // pesquisa (opcional): { rotulo, filtrar(itens, texto) } acrescenta um campo de busca acima da tabela.
  function tabela(id, colunas, itens, padrao, vazio, pesquisa) {
    if (!itens.length) return el('p', { class: 'vazio' }, vazio);
    const caixa = el('div', { class: 'rolagem' });
    function desenhar(foco) {
      const atual = ordem[id];
      const escolhida = colunas.find(c => c.valor && c.rotulo === atual?.rotulo);
      const achados = pesquisa ? pesquisa.filtrar(itens, buscas[id]) : itens;
      if (!achados.length) return caixa.replaceChildren(el('p', { class: 'vazio' }, 'Nenhum resultado para esta busca.'));
      const lista = regras.ordenarLista(achados, escolhida?.valor || padrao, escolhida ? atual.direcao : 1, padrao);
      caixa.replaceChildren(el('table', {},
        el('thead', {}, el('tr', {}, colunas.map((c, n) => (!c.valor ? el('th', { scope: 'col' }, c.rotulo)
          : app.cabecalhoOrdenavel(c.rotulo, escolhida === c ? atual.direcao : 0, () => {
            ordem[id] = escolhida !== c ? { rotulo: c.rotulo, direcao: 1 } : atual.direcao === 1 ? { rotulo: c.rotulo, direcao: -1 } : null;
            desenhar(`ordem-${id}-${n}`);
          }, `ordem-${id}-${n}`))))),
        el('tbody', {}, lista.map(item => el('tr', {}, colunas.map(c => el('td', {}, c.celula(item))))))));
      if (foco) caixa.querySelector(`[data-foco="${foco}"]`)?.focus();
    }
    desenhar();
    return pesquisa ? el('div', {}, el('div', { class: 'barra' }, el('label', {}, `${pesquisa.rotulo} `,
      el('input', { type: 'search', value: buscas[id], 'data-foco': `busca-${id}`, oninput: ev => { buscas[id] = ev.target.value; desenhar(); } }))), caixa) : caixa;
  }

  function desenhar(principal) {
    const c = app.contexto();
    const oficinas = Object.values(c.estado.oficinas);
    const feriados = Object.values(c.estado.feriados);
    const editar = c.podeEditar;
    principal.append(
      el('section', { class: 'cadastro' },
        el('h2', {}, 'Oficinas'),
        editar && el('p', {}, botao('+ Nova oficina', () => editarOficina(), { class: 'principal', 'data-foco': 'nova-oficina' })),
        tabela('oficinas', [
          { rotulo: 'Nome', valor: o => o.nome, celula: o => o.nome },
          { rotulo: 'Cidade', valor: o => o.cidade, celula: o => o.cidade || '—' },
          { rotulo: 'Contato', valor: o => o.contato, celula: o => o.contato || '—' },
          { rotulo: 'Telefone', valor: o => o.telefone, celula: o => o.telefone || '—' },
          { rotulo: 'Situação', valor: o => (o.ativa ? 'Ativa' : 'Desativada'), celula: o => (o.ativa ? 'Ativa' : 'Desativada') },
          ...(editar ? [{ rotulo: 'Ações', celula: o => [botao('Editar', () => editarOficina(o), { 'data-foco': `of-${o.id}` }), ' ',
            botao(o.ativa ? 'Desativar' : 'Reativar', () => alternarOficina(o), { class: o.ativa ? 'discreto destrutivo' : 'discreto', 'data-foco': `of-alternar-${o.id}` })] }] : []),
        ], oficinas, o => o.nome, 'Nenhuma oficina cadastrada.', { rotulo: 'Buscar oficina', filtrar: regras.filtrarOficinas })),
      el('section', { class: 'cadastro' },
        el('h2', {}, 'Feriados locais'),
        el('p', {}, 'Os feriados nacionais já são considerados. Carnaval e Corpus Christi só se forem cadastrados aqui.'),
        editar && el('p', {}, botao('+ Novo feriado', novoFeriado, { 'data-foco': 'novo-feriado' })),
        tabela('feriados', [
          { rotulo: 'Data', valor: f => f.data, celula: f => dias.formatar(f.data) },
          { rotulo: 'Nome', valor: f => f.nome, celula: f => f.nome },
          { rotulo: 'Situação', valor: f => (f.ativo ? 'Ativo' : 'Desativado'), celula: f => (f.ativo ? 'Ativo' : 'Desativado') },
          ...(editar ? [{ rotulo: 'Ações', celula: f => botao(f.ativo ? 'Desativar' : 'Reativar', () => alternarFeriado(f), { class: f.ativo ? 'discreto destrutivo' : 'discreto', 'data-foco': `feriado-${f.data}` }) }] : []),
        ], feriados, f => f.data, 'Nenhum feriado local cadastrado.')));
  }

  app.registrarAba('Oficinas', desenhar);
})();
