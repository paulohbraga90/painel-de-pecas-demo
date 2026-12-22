// Tela principal: ferramentas e contadores no cabeçalho, e as colunas.
(function () {
  const P = globalThis.Painel;
  const { app, dias, regras } = P;
  const { el, botao, plural } = app;
  const filtros = { situacao: '', oficinaId: '', busca: '' };

  const { TIPOS } = regras;
  const COLUNAS = [['cotacao', 'Cotação de Peças'], ['pedido', 'Pedido Realizado'], ['entregue', 'Peça Entregue'],
    ['nfPendente', 'Nota Fiscal Pendente'], ['concluido', 'Concluído']];
  // Congeladas não têm destaque no painel: aparecem no veículo e no filtro de status.
  const CONTADORES = [['atrasada', 'ruim', 'peça atrasada', 'peças atrasadas'], ['hoje', 'atencao', 'peça vence hoje', 'peças vencem hoje'],
    ['noPrazo', 'bom', 'peça no prazo', 'peças no prazo']];
  const STATUS = [['', 'Todos'], ['atrasada', 'Atrasada'], ['hoje', 'Vence hoje'], ['noPrazo', 'No prazo'],
    ['aguardando', 'Aguardando pedido'], ['congelada', 'Congelada'], ['entregue', 'Peça entregue'],
    ['entregueForaDoPrazo', 'Entregue fora do prazo'], ['nfPendente', 'Nota fiscal pendente'], ['nf', 'NF recebida'],
    ['concluido', 'Concluído'], ['encerrado', 'Encerrado antes do fim'], ['cancelada', 'Cancelada']]
    .sort(([a, x], [b, y]) => (b === '') - (a === '') || x.localeCompare(y, 'pt-BR'));
  const CURTOS = { cotacao: 'Cotação', pedido: 'Pedido', entregue: 'Entregue', nfPendente: 'NF pendente', concluido: 'Concluído' };
  const rolagens = {}; // posição de cada coluna, mantida quando o quadro é redesenhado

  const selo = (classe, texto) => el('span', { class: `selo ${classe}` }, texto);
  const placa = texto => el('span', { class: 'placa' }, texto);
  const diasUteis = n => plural(n, 'dia útil', 'dias úteis');

  function selos(cartao, coluna, c) {
    const lista = [];
    const { encerrado } = cartao.veiculo;
    if (encerrado) return [selo('encerrado', `Encerrado: ${regras.rotuloEncerramento(encerrado)}`)];
    if (cartao.soOficina) return [selo('neutro', 'Só peças da oficina')];
    if (cartao.atrasadas) {
      const quanto = cartao.maiorAtraso ? `até ${diasUteis(cartao.maiorAtraso)}` : `desde ${dias.formatar(cartao.proximoPrazo)}`;
      lista.push(selo('ruim', `${plural(cartao.atrasadas, 'atrasada', 'atrasadas')}, ${quanto}`));
    }
    if (cartao.venceHoje) lista.push(selo('atencao', plural(cartao.venceHoje, 'vence hoje', 'vencem hoje')));
    if (coluna === 'pedido' && !cartao.atrasadas && !cartao.venceHoje) lista.push(selo('bom', `Próximo prazo ${dias.formatar(cartao.proximoPrazo)}`));
    const conferirForn = cartao.pecas.filter(regras.conferirFornecimento).length;
    if (conferirForn) lista.push(selo('atencao', `${conferirForn} para conferir fornecimento`));
    if (cartao.canceladas) lista.push(selo('neutro', plural(cartao.canceladas, 'cancelada', 'canceladas')));
    if (coluna === 'cotacao' && cartao.pecas.length > cartao.congeladas + cartao.canceladas) lista.push(selo('neutro', 'Aguardando pedido'));
    if (coluna === 'entregue') {
      const fora = cartao.pecas.filter(p => regras.situacao(p, c.hoje, c.locais).codigo === 'entregueForaDoPrazo').length;
      if (fora) lista.push(selo('ruim', plural(fora, 'entregue fora do prazo', 'entregues fora do prazo')));
      lista.push(selo('neutro', 'Falta enviar para NF'));
    }
    if (coluna === 'nfPendente') lista.push(selo('neutro', `${cartao.recebidas} de ${cartao.total} NFs recebidas`));
    if (coluna === 'concluido') lista.push(selo('bom', 'Concluído'));
    return lista;
  }

  function cartaoVeiculo(cartao, coluna, c) {
    const { veiculo, oficina } = cartao;
    const urgencia = cartao.atrasadas ? ' urgente' : cartao.venceHoje ? ' hoje' : '';
    // O primeiro selo é o mais importante: vira a faixa no topo do cartão.
    const [principal, ...demais] = selos(cartao, coluna, c);
    principal?.classList.replace('selo', 'faixa');
    // Realça os outros cartões do mesmo veículo enquanto este está sob o mouse ou com o foco.
    const realcar = ligar => () => {
      for (const outro of document.querySelectorAll(`.cartao[data-veiculo="${CSS.escape(veiculo.id)}"]`)) {
        outro.classList.toggle('irmao', ligar && cartao.outras.length > 0);
      }
    };
    return el('li', {}, el('button', { type: 'button', class: `cartao${urgencia}`, 'data-foco': `${coluna}-${veiculo.id}`,
      'data-veiculo': veiculo.id, onclick: () => P.detalhe?.abrir(veiculo.id, coluna),
      onmouseenter: realcar(true), onmouseleave: realcar(false), onfocus: realcar(true), onblur: realcar(false) },
    principal,
    el('span', { class: 'conteudo-cartao' },
      el('span', { class: 'linha-placa' }, placa(veiculo.placa), el('span', { class: 'meta' }, plural(cartao.pecas.length, 'peça', 'peças'))),
      el('span', { class: 'modelo' }, veiculo.modelo),
      el('span', {}, `${oficina?.nome || 'Oficina não encontrada'} · ${TIPOS[veiculo.tipo] || veiculo.tipo}`),
      demais.length ? el('span', { class: 'selos' }, demais) : null,
      cartao.outras.length ? el('span', { class: 'outras' }, `Também em: ${cartao.outras.map(c => CURTOS[c]).join(', ')}`) : null)));
  }

  function conteudo(area) {
    if (seletorStatus) seletorStatus.value = filtros.situacao;
    const c = app.contexto();
    const { colunas, contadores } = regras.montarQuadro(c.estado, c.hoje, filtros);
    const semResultado = Object.values(filtros).some(Boolean) && COLUNAS.every(([chave]) => !colunas[chave].length);
    pilulas.replaceChildren(
      ...CONTADORES.map(([codigo, classe, um, varios]) => botao([el('strong', {}, contadores[codigo]), ' ',
        el('span', {}, contadores[codigo] === 1 ? um : varios)], () => {
        filtros.situacao = filtros.situacao === codigo ? '' : codigo;
        conteudo(area);
        pilulas.querySelector(`[data-foco="contador-${codigo}"]`)?.focus();
      }, { class: `contador ${contadores[codigo] ? classe : 'zero'}`,
        'aria-pressed': String(filtros.situacao === codigo), 'data-foco': `contador-${codigo}` })),
      filtros.situacao && botao('Limpar filtro', () => { filtros.situacao = ''; conteudo(area); }, { class: 'discreto', 'data-foco': 'limpar-contador' }));
    area.replaceChildren(
      semResultado ? el('div', { class: 'sem-resultado' },
        el('p', {}, 'Nenhum veículo encontrado com estes filtros.'),
        botao('Limpar filtros', limparFiltros, { class: 'principal' }))
        : el('div', { class: 'quadro' }, COLUNAS.map(([chave, titulo]) => el('section', { 'aria-label': titulo },
        el('h2', {}, el('span', {}, titulo), ' ', el('span', { class: 'qtd' }, colunas[chave].length)),
        colunas[chave].length
          ? el('ul', { 'data-coluna': chave, onscroll: ev => { rolagens[chave] = ev.target.scrollTop; } },
            colunas[chave].map(cartao => cartaoVeiculo(cartao, chave, c)))
          : el('p', { class: 'vazio' }, 'Nenhum veículo.')))));
    function limparFiltros() {
      Object.assign(filtros, { situacao: '', oficinaId: '', busca: '' });
      campoBusca.value = seletorOficina.value = '';
      conteudo(area);
      campoBusca.focus();
    }
    for (const lista of area.querySelectorAll('ul[data-coluna]')) lista.scrollTop = rolagens[lista.dataset.coluna] || 0;
  }

  let seletorStatus = null, seletorOficina = null, campoBusca = null;
  // Os contadores ficam no cabeçalho; este grupo é refeito junto com o quadro.
  const pilulas = el('div', { class: 'contadores', role: 'group', 'aria-label': 'Filtrar por situação' });

  // Todos os veículos, independentemente da busca e dos filtros do quadro.
  const cobranca = () => app.baixarPlanilha(({ estado, usuario, hoje, locais }) => {
    const dados = P.relatorio.dadosCobranca(estado, hoje, locais);
    if (!dados.resumo.pecas) {
      app.avisar('Nenhuma peça atrasada', 'Não há o que cobrar hoje.');
      return null;
    }
    return { nome: P.relatorio.nomeCobranca(hoje), planilha: P.relatorio.planilhaCobranca(dados, { usuario, hoje }) };
  });

  function desenhar(principal, cabecalho) {
    const c = app.contexto();
    const area = el('div', {});
    const oficinas = Object.values(c.estado.oficinas).sort((a, b) => a.nome.localeCompare(b.nome));
    const seletor = el('select', { 'data-foco': 'oficina', 'aria-label': 'Filtrar por oficina', onchange: ev => { filtros.oficinaId = ev.target.value; conteudo(area); } },
      el('option', { value: '' }, 'Todas as oficinas'), oficinas.map(o => el('option', { value: o.id }, o.nome)));
    seletor.value = filtros.oficinaId;
    seletorOficina = seletor;
    campoBusca = el('input', { type: 'search', class: 'busca', value: filtros.busca, 'data-foco': 'busca', placeholder: 'Buscar placa ou sinistro', 'aria-label': 'Buscar placa ou sinistro',
      oninput: ev => { filtros.busca = ev.target.value; conteudo(area); } });
    seletorStatus = el('select', { 'data-foco': 'status', 'aria-label': 'Filtrar por status', onchange: ev => { filtros.situacao = ev.target.value; conteudo(area); } },
      STATUS.map(([valor, rotulo]) => el('option', { value: valor }, valor ? rotulo : 'Todos os status')));
    principal.classList.add('painel');
    // Contadores entre as abas e o usuário; as ferramentas numa segunda linha do cabeçalho.
    cabecalho.insertBefore(pilulas, cabecalho.querySelector('.usuario'));
    cabecalho.append(
      el('div', { class: 'barra ferramentas' },
        c.podeEditar && P.importar && [botao('+ Importar PDF', P.importar.pdf, { class: 'principal', title: 'Orçamento do Cilia ou cotação de peças', 'data-foco': 'novo-pdf' }),
          botao('+ Veículo manual', P.importar.manual, { 'data-foco': 'novo-manual' })],
        campoBusca,
        seletorStatus,
        seletor,
        botao('Cobrança (.xlsx)', cobranca, { title: 'Peças atrasadas de todos os veículos, por fornecedor', 'data-foco': 'cobranca' })));
    principal.append(area);
    conteudo(area);
  }

  app.registrarAba('Painel', desenhar);
  P.quadro = { TIPOS, STATUS, placa };
})();
