// Aba Histórico, com filtros por placa, usuário e período.
(function () {
  const P = globalThis.Painel;
  const { app, historico } = P;
  const { el, botao, plural } = app;
  const filtros = { placa: '', usuario: '', de: '', ate: '' };
  const PASSO = 200;
  const COLUNAS = ['Quando', 'Quem', 'Placa', 'O que mudou', 'Antes', 'Depois', 'Motivo'];
  let limite = PASSO;

  const quando = iso => new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

  // Texto longo fica recolhido, para uma alteração não ocupar a tela toda.
  const recolher = (texto, resumo) => (resumo || texto.length > 160
    ? el('details', {}, el('summary', {}, resumo || 'Ver detalhes'), texto) : texto);

  function conteudo(area) {
    const c = app.contexto();
    const linhas = historico.linhas(c.eventos, c.estado, filtros);
    app.anunciar(plural(linhas.length, 'alteração', 'alterações'));
    area.replaceChildren(
      el('p', {}, plural(linhas.length, 'alteração', 'alterações')),
      el('div', { class: 'rolagem historico' }, el('table', {},
        el('thead', {}, el('tr', {}, COLUNAS.map(t => el('th', { scope: 'col' }, t)))),
        el('tbody', {}, linhas.slice(0, limite).map(l => el('tr', {},
          [quando(l.quando), l.usuario, l.placa || '—', recolher(l.descricao, l.resumo), recolher(l.antes), recolher(l.depois), l.motivo || '—']
            .map((v, n) => el('td', { 'data-rotulo': COLUNAS[n] }, v))))))),
      ...(linhas.length > limite ? [botao('Mostrar mais', () => { limite += PASSO; conteudo(area); })] : []));
  }

  function desenhar(principal) {
    const c = app.contexto();
    const area = el('div', {});
    const mudar = nome => ev => { filtros[nome] = ev.target.value; limite = PASSO; conteudo(area); };
    const entrada = (nome, rotulo, tipo) => el('label', {}, `${rotulo} `,
      el('input', { type: tipo, value: filtros[nome], 'data-foco': `h-${nome}`, oninput: mudar(nome) }));
    const usuarios = [...new Set(c.eventos.map(e => e?.usuario).filter(Boolean))].sort((a, b) => a.localeCompare(b));
    const seletor = el('select', { 'data-foco': 'h-usuario', onchange: mudar('usuario') },
      el('option', { value: '' }, 'Todos'), usuarios.map(u => el('option', { value: u }, u)));
    seletor.value = filtros.usuario;
    principal.append(
      el('h2', {}, 'Histórico de alterações'),
      el('div', { class: 'barra' }, entrada('placa', 'Placa', 'search'), el('label', {}, 'Usuário ', seletor),
        entrada('de', 'De', 'date'), entrada('ate', 'Até', 'date')),
      area);
    conteudo(area);
  }

  app.registrarAba('Histórico', desenhar);
})();
