// Prazos, validação das ações e montagem do quadro.
(function () {
  const dias = typeof module !== 'undefined' ? require('./dias.js') : globalThis.Painel.dias;
  const { DATAS, MUDA_FORNECIMENTO, DO_ORCAMENTO, daOficina } = typeof module !== 'undefined' ? require('./estado.js') : globalThis.Painel.estado;
  const TIPOS = { moto: 'Moto', carro: 'Carro', caminhao: 'Caminhão', onibus: 'Ônibus', outros: 'Outros' };
  const ENCERRAMENTOS = { acordo: 'Acordo financeiro', perdaTotal: 'Perda total', outro: 'Outro motivo' };
  const SEM_FORNECEDOR = '(sem)';
  // Acompanhadas: nem canceladas nem fornecidas pela oficina.
  const ativa = p => p.status !== 'cancelada' && !daOficina(p);
  const concluidoPorNF = pecas => pecas.some(ativa) && pecas.filter(ativa).every(p => p.status === 'nf');
  const COLUNA = { aguardando: 'cotacao', congelada: 'cotacao', pedida: 'pedido', entregue: 'entregue', nfPendente: 'nfPendente' };
  const ENTREGUES = ['entregue', 'nfPendente', 'nf'];
  const ORIGEM = {
    'pecas.congelar': 'aguardando', 'pecas.pedir': 'aguardando', 'pecas.descongelar': 'congelada',
    'pecas.entregar': 'pedida', 'pecas.enviarNF': 'entregue', 'pecas.nf': 'nfPendente',
    'pecas.reativar': 'cancelada',
  };
  const ANTERIOR = { pedida: 'aguardando', entregue: 'pedida', nfPendente: 'entregue', nf: 'nfPendente' };
  const ANTES = {
    'pecas.congelar': ['status', 'motivoCongelamento'],
    'pecas.descongelar': ['status', 'motivoCongelamento'],
    'pecas.pedir': ['status', 'dataPedido', 'prazo'],
    'pecas.entregar': ['status', 'dataEntrega'],
    'pecas.enviarNF': ['status'],
    'pecas.nf': ['status', 'dataNF'],
    'pecas.voltar': ['status', 'dataPedido', 'prazo', 'dataEntrega', 'dataNF'],
    'pecas.cancelar': ['status'],
    'pecas.reativar': ['status', 'dataPedido', 'prazo', 'dataEntrega', 'dataNF'],
    'pecas.fornecimento': ['fornecimento', 'prazo'],
    'pecas.fornecedor': ['fornecedor'],
  };

  // O texto de cada situação, usado nas telas e nos relatórios.
  const ROTULOS_SITUACAO = {
    aguardando: 'Aguardando pedido', congelada: 'Congelada', atrasada: 'Atrasada', hoje: 'Vence hoje', noPrazo: 'No prazo',
    entregueNoPrazo: 'Entregue no prazo', entregueForaDoPrazo: 'Entregue fora do prazo', entregue: 'Entregue',
    nfPendente: 'NF pendente', nf: 'NF recebida', cancelada: 'Cancelada',
  };
  // Em veículo encerrado não há prazo correndo.
  const ROTULO_PARADA = 'Pedida, não entregue';

  function situacao(peca, hoje, locais) {
    const de = (codigo, atraso = 0) => ({ codigo, atraso });
    if (peca.status === 'pedida') {
      if (peca.prazo < hoje) return de('atrasada', dias.diasUteisEntre(peca.prazo, hoje, locais));
      return de(peca.prazo === hoje ? 'hoje' : 'noPrazo');
    }
    if ((peca.status === 'entregue' || peca.status === 'nfPendente') && peca.prazo) {
      return de(peca.dataEntrega <= peca.prazo ? 'entregueNoPrazo' : 'entregueForaDoPrazo');
    }
    return de(peca.status);
  }

  const texto = v => String(v ?? '').trim();
  const { dataValida } = dias;
  const chaveBusca = v => String(v ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const idsOrdenados = lista => [...lista].sort().join();
  const placaValida = v => /^[A-Z]{3}-?\d[A-Z0-9]\d{2}$/.test(v || '');

  function errosVeiculo(estado, veiculo, conferirOficina) {
    const erros = [];
    if (!placaValida(veiculo.placa)) erros.push('Informe uma placa válida (ABC1D23 ou ABC-1234).');
    if (!texto(veiculo.sinistro)) erros.push('Informe o número do sinistro.');
    if (!texto(veiculo.modelo)) erros.push('Informe o modelo do veículo.');
    if (!Object.hasOwn(TIPOS, veiculo.tipo)) erros.push('Escolha o tipo de veículo.');
    if (conferirOficina && !estado.oficinas[veiculo.oficinaId]?.ativa) erros.push('Escolha uma oficina ativa.');
    return erros;
  }
  function errosPeca(peca) {
    const erros = [];
    if (!texto(peca.nome)) erros.push('Toda peça precisa de um nome.');
    if (!Number.isInteger(peca.quantidade) || peca.quantidade < 1) erros.push(`Quantidade inválida em "${texto(peca.nome)}".`);
    if ((peca.preco ?? null) !== null && !(Number.isInteger(peca.preco) && peca.preco >= 0)) erros.push(`Preço inválido em "${texto(peca.nome)}".`);
    return erros;
  }
  const errosPecas = pecas => (pecas?.length ? pecas.flatMap(errosPeca) : ['Inclua ao menos uma peça.']);

  function validarAcao(estado, tipo, dados, motivo, hoje) {
    if (tipo === 'veiculo.encerrar' || tipo === 'veiculo.reabrir') {
      const v = estado.veiculos[dados.veiculoId];
      if (!v) return ['Veículo não encontrado.'];
      if (tipo === 'veiculo.reabrir') {
        if (!v.encerrado) return ['Este veículo não está encerrado.'];
        return texto(motivo) ? [] : ['Informe o motivo.'];
      }
      if (v.encerrado) return ['Este veículo já está encerrado.'];
      if (concluidoPorNF(Object.values(estado.pecas).filter(p => p.veiculoId === v.id))) return ['Este veículo já está concluído.'];
      if (!Object.hasOwn(ENCERRAMENTOS, dados.categoria)) return ['Escolha o motivo do encerramento.'];
      return dados.categoria === 'outro' && !texto(motivo) ? ['Descreva o motivo.'] : [];
    }
    const idsAlvo = [dados.pecaId, ...(dados.pecaIds || []), ...(dados.itens || []).map(i => i.pecaId)].filter(Boolean);
    const alvos = [dados.veiculoId, ...idsAlvo.map(id => estado.pecas[id]?.veiculoId)];
    if (alvos.some(id => estado.veiculos[id]?.encerrado)) return ['Veículo encerrado. Reabra antes de alterar.'];
    if (tipo !== 'pecas.fornecimento' && idsAlvo.some(id => daOficina(estado.pecas[id]))) return ['Peça fornecida pela oficina: somente consulta.'];
    if (tipo === 'orcamento.complementar') {
      if (!estado.veiculos[dados.veiculoId]) return ['Veículo não encontrado.'];
      // base: as peças que existiam quando o orçamento foi comparado.
      const atuais = Object.values(estado.pecas).filter(p => p.veiculoId === dados.veiculoId).map(p => p.id);
      if (dados.base && idsOrdenados(atuais) !== idsOrdenados(dados.base)) {
        return ['Outra pessoa alterou as peças deste veículo. Importe o orçamento novamente.'];
      }
      const { atualizacoes = [], removidas = [] } = dados;
      const doVeiculo = id => atuais.includes(id);
      if (atualizacoes.some(a => !doVeiculo(a.pecaId) || Object.keys(a.campos).some(k => !DO_ORCAMENTO.includes(k)))
        || !removidas.every(doVeiculo)) return ['Alteração de orçamento inválida.'];
      if (dados.pecas?.length) return errosPecas(dados.pecas);
      return dados.pecasOficina || dados.trocaram || atualizacoes.length || removidas.length ? [] : ['O orçamento não traz nada novo.'];
    }
    if (tipo === 'cotacao.aplicar') return errosCotacao(estado, dados, motivo);
    if (tipo === 'veiculo.criar' && Object.values(estado.veiculos).some(v => chaveBusca(v.placa) === chaveBusca(dados.veiculo.placa)
      && chaveBusca(v.sinistro) === chaveBusca(dados.veiculo.sinistro) && chaveBusca(v.sinistro))) {
      return ['Este veículo já está cadastrado com esse sinistro, talvez por outra pessoa. Importe novamente para complementar.'];
    }
    if (tipo === 'veiculo.criar') return [...errosVeiculo(estado, dados.veiculo, true), ...errosPecas(dados.pecas)];
    if (tipo === 'veiculo.editar') {
      const atual = estado.veiculos[dados.veiculoId];
      if (!atual) return ['Veículo não encontrado.'];
      const novo = { ...atual, ...dados.campos };
      return errosVeiculo(estado, novo, novo.oficinaId !== atual.oficinaId);
    }
    if (tipo === 'pecas.adicionar') return estado.veiculos[dados.veiculoId] ? errosPecas(dados.pecas) : ['Veículo não encontrado.'];
    if (tipo === 'peca.editar') {
      const atual = estado.pecas[dados.pecaId];
      if (!atual) return ['Peça não encontrada.'];
      if (atual.status === 'cancelada' && ['preco', 'fornecedor'].some(k => k in dados.campos)) {
        return ['Peça cancelada não recebe preço nem fornecedor. Reative antes de alterar.'];
      }
      return errosPeca({ ...atual, ...dados.campos });
    }
    if (tipo === 'oficina.salvar') {
      const oficina = { ...estado.oficinas[dados.oficina.id], ...dados.oficina };
      return texto(oficina.nome) ? [] : ['Informe o nome da oficina.'];
    }
    if (tipo === 'feriado.salvar') {
      const feriado = { ...estado.feriados[dados.feriado.data], ...dados.feriado };
      return [...(dataValida(feriado.data) ? [] : ['Informe a data do feriado.']),
        ...(texto(feriado.nome) ? [] : ['Informe o nome do feriado.'])];
    }

    const ids = tipo === 'pecas.voltar' ? (dados.itens || []).map(i => i.pecaId) : dados.pecaIds || [];
    if (!ids.length) return ['Selecione ao menos uma peça.'];
    const pecas = ids.map(id => estado.pecas[id]);
    if (pecas.some(p => !p)) return ['Peça não encontrada.'];
    const erros = [];
    const situacaoErrada = 'A situação de uma das peças não permite esta ação. Ela pode ter sido alterada por outra pessoa.';
    if (ORIGEM[tipo] && pecas.some(p => p.status !== ORIGEM[tipo])) erros.push(situacaoErrada);
    if (['pecas.cancelar', 'pecas.fornecedor'].includes(tipo) && pecas.some(p => p.status === 'cancelada')) erros.push(situacaoErrada);
    if (tipo === 'pecas.fornecedor' && typeof dados.fornecedor !== 'string') erros.push('Informe o fornecedor.');
    if (tipo === 'pecas.fornecimento') {
      if (!['associacao', 'oficina'].includes(dados.destino)) erros.push('Escolha o fornecimento.');
      else if (pecas.some(p => !MUDA_FORNECIMENTO.includes(p.status))) erros.push(situacaoErrada);
      else if (pecas.some(p => daOficina(p) === (dados.destino === 'oficina'))) erros.push('Uma das peças já tem esse fornecimento.');
    }
    if (tipo === 'pecas.voltar' && dados.itens.some((i, n) => ANTERIOR[pecas[n].status] !== i.destino)) erros.push(situacaoErrada);
    if (['pecas.congelar', 'pecas.voltar', 'pecas.cancelar', 'pecas.fornecimento'].includes(tipo) && !texto(motivo)) erros.push('Informe o motivo.');
    if (erros.length) return erros;

    const passada = (v, nome) => {
      if (!dataValida(v)) erros.push(`Informe a data ${nome}.`);
      else if (v > hoje) erros.push(`A data ${nome} não pode ser futura.`);
    };
    const prazoOk = (prazo, pedido) => {
      if (!dataValida(prazo)) erros.push('Informe o prazo.');
      else if (pedido && prazo < pedido) erros.push('O prazo não pode ser anterior à data do pedido.');
    };
    if (tipo === 'pecas.pedir') { passada(dados.dataPedido, 'do pedido'); prazoOk(dados.prazo, dados.dataPedido); }
    if (tipo === 'pecas.entregar') {
      passada(dados.data, 'da entrega');
      if (pecas.some(p => dados.data < p.dataPedido)) erros.push('A entrega não pode ser anterior ao pedido.');
    }
    if (tipo === 'pecas.nf') passada(dados.data, 'da nota fiscal');
    // Quem volta já pedida precisa de um prazo que ainda possa ser cumprido.
    if (tipo === 'pecas.fornecimento' && dados.destino === 'associacao' && pecas.some(p => p.status === 'pedida')) {
      if (!dataValida(dados.prazo)) erros.push('Informe o prazo.');
      else if (dados.prazo < hoje) erros.push('O prazo não pode ser anterior a hoje.');
    }
    if (tipo === 'pecas.datas') return errosDatas(pecas, dados.campos || {}, hoje);
    return erros;
  }

  // `base` e `de`: o que existia quando a cotação foi conferida.
  function errosCotacao(estado, { veiculoId, base = [], itens = [], oficina = [], novas = [] }, motivo) {
    if (!estado.veiculos[veiculoId]) return ['Veículo não encontrado.'];
    const atuais = Object.values(estado.pecas).filter(p => p.veiculoId === veiculoId);
    const aberta = id => atuais.find(p => p.id === id && p.status !== 'cancelada' && !daOficina(p));
    const mudou = idsOrdenados(atuais.map(p => p.id)) !== idsOrdenados(base)
      || itens.some(({ pecaId, de }) => {
        const p = aberta(pecaId);
        return !p || !de || (p.preco ?? null) !== de.preco || (p.fornecedor || '') !== de.fornecedor
          || ('observacao' in de && (p.observacao || '') !== de.observacao);
      })
      || oficina.some(id => !MUDA_FORNECIMENTO.includes(aberta(id)?.status));
    if (mudou) return ['Outra pessoa alterou as peças deste veículo. Importe a cotação novamente.'];
    if (!itens.length && !oficina.length && !novas.length) return ['A cotação não traz nada novo.'];
    const erros = [
      ...itens.flatMap(i => errosPeca({ ...aberta(i.pecaId), ...('preco' in i && { preco: i.preco }) })),
      ...(novas.length ? errosPecas(novas) : []),
    ];
    if (oficina.length && !texto(motivo)) erros.push('Informe o motivo.');
    return erros;
  }

  const NOMES = { dataPedido: 'do pedido', prazo: 'do prazo', dataEntrega: 'da entrega', dataNF: 'da nota fiscal' };
  function errosDatas(pecas, campos, hoje) {
    const nomes = Object.keys(campos);
    if (!nomes.length) return ['Altere ao menos uma data.'];
    if (nomes.some(n => !Object.hasOwn(DATAS, n) || pecas.some(p => !DATAS[n].includes(p.status)))) {
      return ['Uma das datas não se aplica à situação da peça.'];
    }
    const erros = new Set();
    for (const n of nomes) {
      if (!dataValida(campos[n])) erros.add(`Informe a data ${NOMES[n]}.`);
      else if (n !== 'prazo' && campos[n] > hoje) erros.add(`A data ${NOMES[n]} não pode ser futura.`);
    }
    // Só compara datas que existem de verdade.
    for (const p of erros.size ? [] : pecas) {
      const nova = { ...p, ...campos };
      if (nova.prazo && nova.dataPedido && nova.prazo < nova.dataPedido) erros.add('O prazo não pode ser anterior à data do pedido.');
      if (nova.dataEntrega && nova.dataPedido && nova.dataEntrega < nova.dataPedido) erros.add('A entrega não pode ser anterior ao pedido.');
    }
    return [...erros];
  }

  // Valores que a ação vai substituir, guardados no próprio evento.
  function capturarAntes(estado, tipo, dados) {
    const pegar = (alvo, campos) => Object.fromEntries(campos.map(c => [c, alvo[c] ?? null]));
    const um = (colecao, id, campos) => (colecao[id] ? { [id]: pegar(colecao[id], campos) } : {});
    if (tipo === 'veiculo.encerrar' || tipo === 'veiculo.reabrir') return um(estado.veiculos, dados.veiculoId, ['encerrado']);
    if (tipo === 'orcamento.complementar') {
      const antes = um(estado.veiculos, dados.veiculoId, ['pecasOficina']);
      const guardar = (id, campos) => { if (estado.pecas[id]) antes[id] = { ...antes[id], ...pegar(estado.pecas[id], campos) }; };
      for (const p of Object.values(estado.pecas)) if (p.veiculoId === dados.veiculoId && p.agoraOficina) guardar(p.id, ['agoraOficina']);
      for (const a of dados.atualizacoes || []) guardar(a.pecaId, ['preco', 'fornecimento']);
      for (const id of dados.removidas || []) guardar(id, ['status']);
      return antes;
    }
    if (tipo === 'cotacao.aplicar') {
      const ids = [...(dados.itens || []).map(i => i.pecaId), ...(dados.oficina || [])];
      return Object.assign({}, ...ids.map(id => um(estado.pecas, id, ['preco', 'fornecedor', 'fornecimento', 'observacao'])));
    }
    if (tipo === 'veiculo.editar') return um(estado.veiculos, dados.veiculoId, Object.keys(dados.campos));
    if (tipo === 'peca.editar') return um(estado.pecas, dados.pecaId, Object.keys(dados.campos));
    if (tipo === 'oficina.salvar') return um(estado.oficinas, dados.oficina.id, Object.keys(dados.oficina));
    if (tipo === 'feriado.salvar') return um(estado.feriados, dados.feriado.data, Object.keys(dados.feriado));
    const campos = tipo === 'pecas.datas' ? Object.keys(dados.campos) : ANTES[tipo];
    if (!campos) return {};
    const ids = tipo === 'pecas.voltar' ? dados.itens.map(i => i.pecaId) : dados.pecaIds;
    return Object.assign({}, ...ids.map(id => um(estado.pecas, id, campos)));
  }


  function compararCartoes(a, b) {
    return (b.atrasadas > 0) - (a.atrasadas > 0)
      || b.maiorAtraso - a.maiorAtraso
      || (b.venceHoje > 0) - (a.venceHoje > 0)
      || (a.proximoPrazo || '9999').localeCompare(b.proximoPrazo || '9999')
      || a.veiculo.placa.localeCompare(b.veiculo.placa);
  }

  function montarQuadro(estado, hoje, filtros = {}) {
    const locais = Object.values(estado.feriados).filter(f => f.ativo).map(f => f.data);
    const colunas = { cotacao: [], pedido: [], entregue: [], nfPendente: [], concluido: [] };
    const contadores = { atrasada: 0, hoje: 0, noPrazo: 0, congelada: 0 };
    const busca = chaveBusca(filtros.busca);
    const porVeiculo = {};
    for (const p of Object.values(estado.pecas)) (porVeiculo[p.veiculoId] ||= []).push(p);
    for (const veiculo of Object.values(estado.veiculos)) {
      const todas = porVeiculo[veiculo.id] || [];
      const ativas = todas.filter(ativa);
      // Sem peças ativas o veículo só aparece na busca, para permitir reativar.
      const soCanceladas = filtros.situacao === 'cancelada';
      if (!todas.length || (!ativas.length && !busca && !soCanceladas && !veiculo.encerrado)) continue;
      if (filtros.oficinaId && veiculo.oficinaId !== filtros.oficinaId) continue;
      if (busca && !chaveBusca(veiculo.placa).includes(busca) && !chaveBusca(veiculo.sinistro).includes(busca)) continue;
      // Só é concluído com a NF de todas as peças ativas; antes disso as recebidas seguem em NF pendente.
      const encerrado = veiculo.encerrado || null;
      const concluido = !!encerrado || concluidoPorNF(todas);
      // A conclusão pode vir da última NF ou da passagem da última pendente para a oficina.
      const fim = encerrado ? encerrado.em : concluido
        && [...ativas.map(p => p.dataNF), ...todas.filter(daOficina).map(p => p.fornecimentoEm)].filter(Boolean).sort().at(-1);
      const antigo = concluido && dias.diasCorridos(fim, hoje) > 30;
      const pedeConcluidos = ['concluido', 'encerrado'].includes(filtros.situacao);
      if (antigo && !busca && !soCanceladas && !pedeConcluidos) continue;

      const grupos = {};
      for (const p of encerrado ? [] : ativas) {
        const codigo = situacao(p, hoje, locais).codigo;
        if (codigo in contadores) contadores[codigo]++;
      }
      // O filtro aceita tanto o status da peça quanto a situação do prazo.
      const exibidas = soCanceladas || !ativas.length ? todas.filter(p => !soCanceladas || (p.status === 'cancelada' && !daOficina(p))) : ativas;
      const f = filtros.situacao;
      // Veículo encerrado não tem prazo correndo: sai dos filtros de andamento.
      if (encerrado && f && !['concluido', 'encerrado', 'cancelada'].includes(f)) continue;
      const colunaDe = p => (encerrado ? 'concluido' : p.status === 'nf' ? (concluido ? 'concluido' : 'nfPendente') : COLUNA[p.status] || 'cotacao');
      // Considera todas as peças ativas, não só as que passam no filtro.
      const ocupadas = new Set(ativas.map(colunaDe));
      for (const p of exibidas) {
        // Sem prazo correndo: veículo encerrado ou peça da oficina (só aparece na busca).
        const parado = encerrado ? 'encerrado' : daOficina(p) && p.status !== 'cancelada' && 'oficina';
        const s = parado ? { codigo: parado, atraso: 0 } : situacao(p, hoje, locais);
        const coluna = colunaDe(p);
        const combina = f === 'concluido' ? concluido : f === 'encerrado' ? !!encerrado : s.codigo === f || (p.status === f && !daOficina(p));
        if (!f || combina) (grupos[coluna] ||= []).push({ p, s });
      }
      for (const [coluna, itens] of Object.entries(grupos)) {
        const de = codigo => itens.filter(i => i.s.codigo === codigo);
        colunas[coluna].push({
          veiculo,
          oficina: estado.oficinas[veiculo.oficinaId] || null,
          pecas: itens.map(i => i.p),
          outras: Object.keys(colunas).filter(c => c !== coluna && ocupadas.has(c)),
          recebidas: ativas.filter(p => p.status === 'nf').length,
          total: ativas.length,
          soOficina: !ativas.length && todas.some(p => daOficina(p) && p.status !== 'cancelada'),
          atrasadas: de('atrasada').length,
          venceHoje: de('hoje').length,
          congeladas: de('congelada').length,
          canceladas: de('cancelada').length,
          maiorAtraso: Math.max(0, ...de('atrasada').map(i => i.s.atraso)),
          proximoPrazo: itens.filter(i => i.p.status === 'pedida').map(i => i.p.prazo).sort()[0] || null,
        });
      }
    }
    for (const cartoes of Object.values(colunas)) cartoes.sort(compararCartoes);
    return { colunas, contadores };
  }

  // Do mais urgente ao encerrado: é a ordem da coluna "Situação".
  const URGENCIA = ['atrasada', 'hoje', 'noPrazo', 'aguardando', 'congelada', 'entregueForaDoPrazo', 'entregueNoPrazo',
    'entregue', 'nfPendente', 'nf', 'cancelada'];
  const semAcento = v => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

  function filtrarPecas(pecas, { texto: busca = '', status = '', fornecimento = '', fornecedor = '' }, hoje, locais, encerrado = false) {
    const trecho = semAcento(busca).trim();
    // Em veículo encerrado não há prazo correndo: só vale o status da peça.
    const doStatus = p => !daOficina(p) && (p.status === status || (!encerrado && situacao(p, hoje, locais).codigo === status));
    const doFornecedor = p => (fornecedor === SEM_FORNECEDOR ? !texto(p.fornecedor) : texto(p.fornecedor) === fornecedor);
    return pecas.filter(p => (!status || doStatus(p))
      && (!fornecimento || daOficina(p) === (fornecimento === 'oficina'))
      && (!fornecedor || doFornecedor(p))
      && (!trecho || [p.nome, p.complemento, p.codigo, p.fornecedor].some(v => semAcento(v).includes(trecho))));
  }

  // NF pendente aparece como tal na peça, embora o prazo de entrega já esteja encerrado.
  const codigoExibido = (p, hoje, locais) => (p.status === 'nfPendente' ? p.status : situacao(p, hoje, locais).codigo);
  const conferirFornecimento = p => !!p.agoraOficina && ativa(p);
  const rotuloEncerramento = e => ENCERRAMENTOS[e.categoria] || e.categoria;

  // A mesma chave agrupa o fornecedor nos relatórios e na análise: sem caixa, acentos nem espaços repetidos.
  const chaveFornecedor = nome => semAcento(String(nome ?? '').replace(/\s+/g, ' ').trim());
  const filtrarOficinas = (oficinas, busca = '') => {
    const trecho = semAcento(busca).trim();
    return trecho ? oficinas.filter(o => [o.nome, o.cidade, o.contato, o.telefone].some(v => semAcento(v).includes(trecho))) : oficinas;
  };

  // direcao: 1 crescente, -1 decrescente. Valores vazios ficam sempre no fim; empates seguem `desempate`, sempre crescente.
  function ordenarLista(lista, valor, direcao, desempate) {
    const vazio = v => v === null || v === undefined || v === '';
    return [...lista].sort((a, b) => {
      const x = valor(a), y = valor(b);
      if (vazio(x) || vazio(y)) return vazio(x) - vazio(y);
      const diferenca = typeof x === 'number' ? x - y : String(x).localeCompare(String(y), 'pt-BR', { numeric: true });
      return diferenca * direcao || String(desempate(a)).localeCompare(String(desempate(b)), 'pt-BR');
    });
  }

  function ordenarPecas(pecas, coluna, direcao, hoje, locais) {
    const valor = p => (coluna === 'situacao' ? URGENCIA.indexOf(codigoExibido(p, hoje, locais)) : p[coluna]);
    return ordenarLista(pecas, valor, direcao, p => p.nome);
  }

  // Enquanto uma gravação não termina, novas tentativas são ignoradas (devolvem false).
  function semRepetir(funcao) {
    let ocupado = false;
    return async (...args) => {
      if (ocupado) return false;
      ocupado = true;
      try { return await funcao(...args); } finally { ocupado = false; }
    };
  }

  // Etapas presentes numa lista de peças, na ordem do fluxo.
  const ETAPAS = [['aguardando', 'Aguardando pedido'], ['congelada', 'Congeladas'], ['pedida', 'Pedidas'], ['entregue', 'Entregues'],
    ['nfPendente', 'NF pendente'], ['nf', 'NF recebida'], ['cancelada', 'Canceladas']];
  const gruposPorEtapa = pecas => ETAPAS.map(([status, rotulo]) => ({ status, rotulo, ids: pecas.filter(p => p.status === status).map(p => p.id) }))
    .filter(g => g.ids.length);

  const api = { ROTULOS_SITUACAO, ROTULO_PARADA, gruposPorEtapa, SEM_FORNECEDOR, daOficina, MUDA_FORNECIMENTO, ANTERIOR, ENTREGUES, codigoExibido, conferirFornecimento, rotuloEncerramento, semRepetir, filtrarPecas, filtrarOficinas, chaveFornecedor, ordenarLista, ordenarPecas, situacao, validarAcao, capturarAntes, montarQuadro, concluidoPorNF, placaValida, TIPOS, ENCERRAMENTOS };
  (globalThis.Painel ||= {}).regras = api;
  if (typeof module !== 'undefined') module.exports = api;
})();
