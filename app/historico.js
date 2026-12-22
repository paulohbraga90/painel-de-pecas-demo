// Transforma os eventos em linhas legíveis: quem, quando, o quê, antes e depois.
(function () {
  const dias = typeof module !== 'undefined' ? require('./dias.js') : globalThis.Painel.dias;
  const regras = typeof module !== 'undefined' ? require('./regras.js') : globalThis.Painel.regras;
  const dinheiro = typeof module !== 'undefined' ? require('./dinheiro.js') : globalThis.Painel.dinheiro;

  const DESCRICOES = {
    'oficina.salvar': 'Oficina salva', 'feriado.salvar': 'Feriado salvo', 'veiculo.criar': 'Veículo cadastrado',
    'veiculo.encerrar': 'Veículo encerrado antes do fim', 'veiculo.reabrir': 'Veículo reaberto',
    'orcamento.complementar': 'Orçamento complementar', 'cotacao.aplicar': 'Cotação aplicada',
    'veiculo.editar': 'Veículo alterado', 'pecas.adicionar': 'Peças adicionadas', 'peca.editar': 'Peça alterada',
    'pecas.congelar': 'Peças congeladas', 'pecas.descongelar': 'Peças descongeladas', 'pecas.pedir': 'Pedido confirmado',
    'pecas.prazo': 'Prazo alterado', 'pecas.entregar': 'Entrega confirmada', 'pecas.nf': 'NF recebida',
    'pecas.enviarNF': 'Enviadas para NF pendente', 'pecas.datas': 'Datas alteradas',
    'pecas.fornecimento': 'Fornecimento alterado', 'pecas.fornecedor': 'Fornecedor alterado',
    'pecas.voltar': 'Etapa desfeita', 'pecas.cancelar': 'Peças canceladas', 'pecas.reativar': 'Peças reativadas',
  };
  const ROTULOS = {
    fornecimento: 'Fornecimento', fornecedor: 'Fornecedor', preco: 'Preço', status: 'Situação', prazo: 'Prazo', dataPedido: 'Pedido', dataEntrega: 'Entrega', dataNF: 'NF', motivoCongelamento: 'Congelamento',
    placa: 'Placa', sinistro: 'Sinistro', modelo: 'Modelo', tipo: 'Tipo', oficinaId: 'Oficina', nome: 'Nome', complemento: 'Complemento', observacao: 'Observação',
    codigo: 'Código', quantidade: 'Quantidade', agoraOficina: 'Consta como oficina', mantida: 'Mantida na Associação', cidade: 'Cidade', contato: 'Contato', telefone: 'Telefone', ativa: 'Ativa', ativo: 'Ativo', data: 'Data',
  };
  const VALORES = {
    aguardando: 'Aguardando pedido', congelada: 'Congelada', pedida: 'Pedida', entregue: 'Entregue', nfPendente: 'NF pendente', nf: 'NF recebida',
    cancelada: 'Cancelada', associacao: 'Associação', oficina: 'Oficina', ...regras.TIPOS,
  };
  const limpo = { status: 'aguardando', dataPedido: null, prazo: null, dataEntrega: null, dataNF: null };

  // Valores que a ação gravou, para uma peça.
  const NOVOS = {
    'pecas.congelar': (d, id, e) => ({ status: 'congelada', motivoCongelamento: e.motivo }),
    'pecas.descongelar': () => ({ status: 'aguardando', motivoCongelamento: null }),
    'pecas.pedir': d => ({ status: 'pedida', dataPedido: d.dataPedido, prazo: d.prazo }),
    'pecas.prazo': d => ({ prazo: d.prazo }),
    'pecas.entregar': d => ({ status: 'entregue', dataEntrega: d.data }),
    'pecas.nf': d => ({ status: 'nf', dataNF: d.data }),
    'pecas.enviarNF': () => ({ status: 'nfPendente' }),
    'pecas.datas': d => d.campos,
    'pecas.voltar': (d, id) => ({ status: d.itens.find(i => i.pecaId === id).destino }),
    'pecas.cancelar': () => ({ status: 'cancelada' }),
    'pecas.reativar': () => limpo,
    'pecas.fornecimento': d => ({ fornecimento: d.destino, ...(d.prazo && { prazo: d.prazo }) }),
    'pecas.fornecedor': d => ({ fornecedor: d.fornecedor }),
  };

  function formatarCampos(campos, estado) {
    return Object.entries(campos || {}).filter(([k]) => k !== 'id').map(([k, v]) => {
      let valor = v;
      if (v === null || v === undefined || v === '') valor = '—';
      else if (typeof v === 'boolean') valor = v ? 'sim' : 'não';
      else if (k === 'oficinaId') valor = estado.oficinas[v]?.nome || v;
      else if (k === 'status' || k === 'tipo' || k === 'fornecimento') valor = VALORES[v] || v;
      else if (k === 'preco') valor = dinheiro.formatar(v);
      else if (/^\d{4}-\d{2}-\d{2}$/.test(v)) valor = dias.formatar(v);
      return `${ROTULOS[k] || k}: ${valor}`;
    }).join('; ');
  }

  // Quando todas as peças têm o mesmo texto, mostra uma vez só.
  function juntar(porPeca) {
    const textos = [...new Set(porPeca.map(p => p.texto))];
    if (textos.length <= 1) return textos[0] || '—';
    return porPeca.map(p => `${p.nome} (${p.texto})`).join(' | ');
  }

  function linha(e, estado) {
    const d = e.dados;
    const antes = e.antes || {};
    const ids = d.pecaIds || d.itens?.map(i => i.pecaId) || (d.pecaId ? [d.pecaId] : []);
    const novas = d.pecas || d.novas || [];
    const veiculo = estado.veiculos[d.veiculoId || d.veiculo?.id || estado.pecas[ids[0]]?.veiculoId];
    const nome = id => estado.pecas[id]?.nome || 'peça desconhecida';
    const alteradas = e.tipo === 'cotacao.aplicar'
      ? [...(d.itens || []).map(i => i.pecaId), ...(d.oficina || [])] : [];
    const pecas = ids.length ? ids.map(nome) : alteradas.length ? [...new Set(alteradas)].map(nome) : novas.map(p => p.nome);
    const feriado = d.feriado && { ...estado.feriados[d.feriado.data], ...d.feriado };
    const objeto = (d.oficina && (d.oficina.nome || estado.oficinas[d.oficina.id]?.nome))
      || (feriado && `${dias.formatar(feriado.data)} ${feriado.nome}`) || pecas.join(', ');

    let de = '—', para = '—';
    const encerramento = x => (x ? `Encerrado: ${regras.rotuloEncerramento(x)}` : 'Em andamento');
    const nomes = lista => lista.map(p => p.nome).join(', ') || 'nenhuma';
    if (e.tipo === 'orcamento.complementar') {
      const anterior = antes[d.veiculoId]?.pecasOficina;
      const emConferencia = Object.keys(antes).filter(id => antes[id].agoraOficina).map(nome);
      de = [anterior && `Fornecidas pela oficina: ${nomes(anterior)}`,
        emConferencia.length && `Em conferência: ${emConferencia.join(', ')}`].filter(Boolean).join('; ') || '—';
      const mudancas = (d.atualizacoes || []).flatMap(({ pecaId, campos }) => [
        'preco' in campos && `${nome(pecaId)}: ${dinheiro.formatar(antes[pecaId]?.preco) || '—'} → ${dinheiro.formatar(campos.preco) || '—'}`,
        campos.fornecimento && `${nome(pecaId)}: passou para ${VALORES[campos.fornecimento]}`,
      ]).filter(Boolean);
      para = [`Peças novas: ${novas.length}`, ...mudancas,
        d.removidas?.length && `Removidas do orçamento: ${d.removidas.map(nome).join(', ')}`,
        d.pecasOficina?.length && `Fornecidas pela oficina: ${nomes(d.pecasOficina)}`,
        d.trocaram?.length && `Conferir fornecimento: ${d.trocaram.map(nome).join(', ')}`].filter(Boolean).join('; ');
    } else if (e.tipo === 'cotacao.aplicar') {
      const itens = d.itens || [];
      de = itens.filter(i => antes[i.pecaId]).map(i => `${nome(i.pecaId)}: ${formatarCampos(Object.fromEntries(
        ['preco', 'fornecedor', 'observacao'].filter(k => k in i).map(k => [k, antes[i.pecaId][k]])), estado)}`).join(' | ') || '—';
      para = [...itens.flatMap(i => [
        'preco' in i && `${nome(i.pecaId)}: ${dinheiro.formatar(antes[i.pecaId]?.preco) || '—'} → ${dinheiro.formatar(i.preco)}`,
        i.fornecedor && `${nome(i.pecaId)}: fornecedor ${i.fornecedor}`,
        i.observacao && `${nome(i.pecaId)}: observação "${i.observacao}"`,
      ]), d.oficina?.length && `Passaram para a oficina: ${d.oficina.map(nome).join(', ')}`,
      novas.length && `Peças novas: ${nomes(novas)}`].filter(Boolean).join('; ') || '—';
    } else if (e.tipo === 'veiculo.encerrar' || e.tipo === 'veiculo.reabrir') {
      de = encerramento(antes[d.veiculoId]?.encerrado);
      para = encerramento(e.tipo === 'veiculo.encerrar' ? d : null);
    } else if (NOVOS[e.tipo]) {
      de = juntar(ids.map(id => ({ nome: nome(id), texto: formatarCampos(antes[id], estado) || '—' })));
      para = juntar(ids.map(id => ({ nome: nome(id), texto: formatarCampos(NOVOS[e.tipo](d, id, e), estado) })));
    } else {
      const alvo = d.veiculoId && d.campos ? d.veiculoId : d.pecaId || d.oficina?.id || d.feriado?.data;
      const campos = d.campos || d.oficina || d.feriado;
      if (campos) {
        de = formatarCampos(antes[alvo], estado) || '—';
        para = formatarCampos(campos, estado);
      }
    }
    // Muitas peças viram só a contagem; o texto completo continua disponível.
    const resumo = pecas.length > 3 && objeto === pecas.join(', ') ? `${DESCRICOES[e.tipo]}: ${pecas.length} peças` : '';
    return { quando: e.quando, usuario: e.usuario, placa: veiculo?.placa || '', resumo,
      descricao: `${DESCRICOES[e.tipo]}${objeto ? `: ${objeto}` : ''}`, antes: de, depois: para, motivo: e.motivo || '' };
  }

  const chave = v => String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

  function linhas(eventos, estado, { placa, usuario, de, ate } = {}) {
    const validos = eventos.filter(e => e && e.v === 1 && e.dados && typeof e.quando === 'string' && Object.hasOwn(DESCRICOES, e.tipo));
    // O mesmo registro pode estar em dois arquivos (cópia ou restauração): conta uma vez.
    return [...new Map(validos.map(e => [e.id, e])).values()]
      .sort((a, b) => String(b.ordem || b.quando).localeCompare(String(a.ordem || a.quando)))
      .flatMap(e => {
        const dia = dias.hojeISO(new Date(e.quando));
        if ((usuario && e.usuario !== usuario) || (de && dia < de) || (ate && dia > ate)) return [];
        try {
          const l = linha(e, estado);
          return !placa || chave(l.placa).includes(chave(placa)) ? [l] : [];
        } catch { return []; }
      });
  }

  const api = { linhas };
  (globalThis.Painel ||= {}).historico = api;
  if (typeof module !== 'undefined') module.exports = api;
})();
