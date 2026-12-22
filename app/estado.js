// Situação atual = todos os eventos aplicados em ordem. O evento posterior vence.
(function () {
  const dias = typeof module !== 'undefined' ? require('./dias.js') : globalThis.Painel.dias;
  const CRIACOES = ['oficina.salvar', 'feriado.salvar', 'veiculo.criar', 'pecas.adicionar'];
  const SEM_DATAS = { dataPedido: null, prazo: null, dataEntrega: null, dataNF: null };
  const SEM_GELO = { congeladaEm: null, motivoCongelamento: null };
  const PEDIDAS = ['pedida', 'entregue', 'nfPendente', 'nf'];
  // Em quais situações cada data existe e pode ser corrigida.
  const DATAS = { dataPedido: PEDIDAS, prazo: PEDIDAS, dataEntrega: ['entregue', 'nfPendente', 'nf'], dataNF: ['nf'] };
  const VOLTA = {
    aguardando: { status: 'aguardando', ...SEM_DATAS, ...SEM_GELO },
    pedida: { status: 'pedida', dataEntrega: null, dataNF: null },
    entregue: { status: 'entregue', dataNF: null },
    nfPendente: { status: 'nfPendente', dataNF: null },
  };

  const passarFornecimento = (p, destino, e) => Object.assign(p,
    { fornecimento: destino, fornecimentoManual: true, fornecimentoEm: dias.hojeISO(new Date(e.quando)), agoraOficina: false });

  // Peça da oficina é somente consulta: só a troca de fornecimento a altera.
  const daOficina = p => p?.fornecimento === 'oficina';
  const MUDA_FORNECIMENTO = ['aguardando', 'congelada', 'pedida'];
  const DO_ORCAMENTO = ['preco', 'precoOrcamento', 'noOrcamento', 'fornecimento'];
  // Ao trocar um preço que já existia, o anterior fica guardado para aparecer cortado.
  const comPrecoAnterior = (atual, campos) => (atual && 'preco' in campos && atual.preco !== null && campos.preco !== atual.preco
    ? { ...campos, precoAnterior: atual.preco } : campos);

  function exigir(alvo, descricao) {
    if (!alvo) throw new Error(`${descricao} não encontrado`);
    return alvo;
  }
  function exigirAberto(s, veiculoId) {
    if (s.veiculos[veiculoId]?.encerrado) throw new Error('o veículo está encerrado');
  }
  function criarPecas(s, veiculoId, pecas) {
    exigirAberto(s, veiculoId);
    for (const p of pecas) {
      s.pecas[p.id] = { codigo: '', complemento: '', fornecimento: 'associacao', fornecedor: '', preco: null, precoAnterior: null, ...p, veiculoId, status: 'aguardando', ...SEM_DATAS, ...SEM_GELO };
    }
  }
  // Aplica às peças que existem; avisa se alguma faltar.
  function mudar(s, ids, campos) {
    let faltou = false;
    for (const id of ids) {
      if (!s.pecas[id]) { faltou = true; continue; }
      exigirAberto(s, s.pecas[id].veiculoId);
      // As demais peças do mesmo registro continuam valendo; o aviso sai no fim.
      if (daOficina(s.pecas[id])) { s.recusa = 'peça fornecida pela oficina'; continue; }
      Object.assign(s.pecas[id], campos);
      if (Object.keys(campos).length) s.aplicou = true;
    }
    if (faltou) throw new Error('peça não encontrada');
  }

  // Cada data só vale para quem está numa etapa que a tem: evita prazo em peça que voltou para a cotação.
  function mudarDatas(s, ids, campos) {
    for (const id of ids) {
      const valem = Object.entries(campos).filter(([k]) => DATAS[k]?.includes(s.pecas[id]?.status));
      mudar(s, [id], Object.fromEntries(valem));
    }
  }

  const efeitos = {
    // Alteração sem a criação (arquivo ilegível) deixaria uma oficina sem nome nas telas.
    'oficina.salvar': (s, { oficina }) => {
      if (!oficina.nome) exigir(s.oficinas[oficina.id], 'oficina');
      s.oficinas[oficina.id] = { ...s.oficinas[oficina.id], ...oficina };
    },
    'feriado.salvar': (s, { feriado }) => { s.feriados[feriado.data] = { ...s.feriados[feriado.data], ...feriado }; },
    'veiculo.criar': (s, { veiculo, pecas }) => { s.veiculos[veiculo.id] = { ...veiculo }; criarPecas(s, veiculo.id, pecas); },
    'veiculo.editar': (s, { veiculoId, campos }) => { exigirAberto(s, veiculoId); Object.assign(exigir(s.veiculos[veiculoId], 'veículo'), campos); },
    // Encerramento antecipado: as peças ficam como estavam, para poder reabrir.
    'veiculo.encerrar': (s, { veiculoId, categoria }, e) => {
      exigir(s.veiculos[veiculoId], 'veículo').encerrado = { categoria, motivo: e.motivo || '', em: dias.hojeISO(new Date(e.quando)), por: e.usuario };
    },
    'veiculo.reabrir': (s, { veiculoId }) => { exigir(s.veiculos[veiculoId], 'veículo').encerrado = null; },
    // Reimportação do orçamento. Campos ausentes (cadastro sem PDF) não apagam o que já havia.
    'orcamento.complementar': (s, { veiculoId, pecas = [], pecasOficina, trocaram, atualizacoes = [], removidas = [] }) => {
      const veiculo = exigir(s.veiculos[veiculoId], 'veículo');
      criarPecas(s, veiculoId, pecas);
      if (pecasOficina) veiculo.pecasOficina = pecasOficina;
      for (const { pecaId, campos } of atualizacoes) {
        const p = s.pecas[pecaId];
        if (!p) continue;
        const valem = Object.fromEntries(Object.entries(campos)
          .filter(([k]) => DO_ORCAMENTO.includes(k) && !(k === 'fornecimento' && p.fornecimentoManual)));
        Object.assign(p, comPrecoAnterior(p, valem), 'preco' in valem && { precoDeCotacao: false });
      }
      for (const id of removidas) {
        const p = s.pecas[id];
        if (daOficina(p) && !p.fornecimentoManual) p.status = 'cancelada';
      }
      if (!trocaram) return;
      // Quem foi mantida na Associação não volta a ser acusada.
      for (const p of Object.values(s.pecas)) if (p.veiculoId === veiculoId) p.agoraOficina = trocaram.includes(p.id) && !p.mantida;
    },
    'pecas.adicionar': (s, { veiculoId, pecas }) => { exigir(s.veiculos[veiculoId], 'veículo'); criarPecas(s, veiculoId, pecas); },
    'peca.editar': (s, { pecaId, campos }) => mudar(s, [pecaId],
      { ...comPrecoAnterior(s.pecas[pecaId], campos), ...('preco' in campos && { precoDeCotacao: false }) }),
    // Tudo o que foi confirmado numa cotação: o que não couber mais é recusado, o resto vale.
    'cotacao.aplicar': (s, { veiculoId, itens = [], oficina = [], novas = [] }, e) => {
      exigir(s.veiculos[veiculoId], 'veículo');
      criarPecas(s, veiculoId, novas);
      if (novas.length) s.aplicou = true;
      const aberta = id => {
        const p = s.pecas[id];
        if (!p) s.recusa = 'peça não encontrada';
        else if (p.status === 'cancelada') s.recusa = 'peça cancelada';
        else if (daOficina(p)) s.recusa = 'peça fornecida pela oficina';
        else return p;
        return null;
      };
      for (const { pecaId, preco, fornecedor, observacao } of itens) {
        const p = aberta(pecaId);
        if (!p) continue;
        Object.assign(p, preco !== undefined && { ...comPrecoAnterior(p, { preco }), precoDeCotacao: true },
          fornecedor !== undefined && { fornecedor }, observacao !== undefined && { observacao });
        s.aplicou = true;
      }
      for (const id of oficina) {
        const p = aberta(id);
        if (!p) continue;
        if (!MUDA_FORNECIMENTO.includes(p.status)) { s.recusa = 'a etapa da peça não permite mudar o fornecimento'; continue; }
        passarFornecimento(p, 'oficina', e);
        s.aplicou = true;
      }
    },
    // A situação não muda: é ela que guarda a etapa para a volta.
    'pecas.fornecimento': (s, { pecaIds, destino, prazo }, e) => {
      for (const id of pecaIds) {
        const p = exigir(s.pecas[id], 'peça');
        exigirAberto(s, p.veiculoId);
        if (!MUDA_FORNECIMENTO.includes(p.status)) { s.recusa = 'a etapa da peça não permite mudar o fornecimento'; continue; }
        passarFornecimento(p, destino, e);
        if (destino === 'associacao' && prazo && p.status === 'pedida') p.prazo = prazo;
        s.aplicou = true;
      }
    },
    'pecas.fornecedor': (s, { pecaIds, fornecedor }) => mudar(s, pecaIds, { fornecedor }),
    'pecas.congelar': (s, { pecaIds }, e) => mudar(s, pecaIds,
      { status: 'congelada', congeladaEm: dias.hojeISO(new Date(e.quando)), motivoCongelamento: e.motivo || '' }),
    'pecas.descongelar': (s, { pecaIds }) => mudar(s, pecaIds, { status: 'aguardando', ...SEM_GELO }),
    'pecas.pedir': (s, { pecaIds, dataPedido, prazo }) => mudar(s, pecaIds,
      { status: 'pedida', dataPedido, prazo, dataEntrega: null, dataNF: null, ...SEM_GELO }),
    'pecas.prazo': (s, { pecaIds, prazo }) => mudarDatas(s, pecaIds, { prazo }),
    'pecas.entregar': (s, { pecaIds, data }) => mudar(s, pecaIds, { status: 'entregue', dataEntrega: data, dataNF: null, ...SEM_GELO }),
    'pecas.enviarNF': (s, { pecaIds }) => mudar(s, pecaIds, { status: 'nfPendente', dataNF: null, ...SEM_GELO }),
    'pecas.nf': (s, { pecaIds, data }) => mudar(s, pecaIds, { status: 'nf', dataNF: data, ...SEM_GELO }),
    // Só campos de data: o evento não pode mudar a situação da peça por aqui.
    'pecas.datas': (s, { pecaIds, campos }) => mudarDatas(s, pecaIds, campos),
    'pecas.voltar': (s, { itens }) => { for (const i of itens) mudar(s, [i.pecaId], exigir(VOLTA[i.destino], 'destino')); },
    'pecas.cancelar': (s, { pecaIds }) => mudar(s, pecaIds, { status: 'cancelada', ...SEM_GELO }),
    'pecas.reativar': (s, { pecaIds }) => mudar(s, pecaIds, { status: 'aguardando', ...SEM_DATAS, ...SEM_GELO }),
  };

  const comparar = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  // `ordem` é a posição na sequência; `quando` é o relógio do PC, usado só para exibir datas.
  const posicao = e => e.ordem || e.quando;

  // Quem grava já viu os eventos lidos: o novo vem depois de todos, mesmo com o relógio do PC atrasado.
  function proximaOrdem(eventos, quando) {
    let ordem = quando;
    for (const e of eventos) {
      const p = e && typeof e.quando === 'string' ? Date.parse(posicao(e)) : NaN;
      if (p >= Date.parse(ordem)) ordem = new Date(p + 1).toISOString();
    }
    return ordem;
  }

  function aplicarEventos(eventos) {
    const s = { veiculos: {}, pecas: {}, oficinas: {}, feriados: {}, avisos: [] };
    const validos = new Map();
    for (const e of eventos) {
      if (!e || typeof e.id !== 'string' || typeof e.quando !== 'string' || !e.dados) {
        s.avisos.push('Um registro inválido foi ignorado.');
      } else if (e.v !== 1 || !Object.hasOwn(efeitos, e.tipo)) {
        s.avisos.push('Há um registro de uma versão mais nova do painel. Atualize a página.');
      } else validos.set(e.id, e);
    }
    // Criações primeiro: o relógio atrasado de um PC não pode descartar uma alteração.
    const grupo = e => (CRIACOES.includes(e.tipo) ? 0 : 1);
    const ordem = [...validos.values()].sort((a, b) => grupo(a) - grupo(b) || comparar(posicao(a), posicao(b)) || comparar(a.id, b.id));
    for (const e of ordem) {
      try { efeitos[e.tipo](s, e.dados, e); if (s.recusa) throw new Error(s.recusa); }
      catch (erro) {
        s.avisos.push(`Um registro de ${e.usuario} ${s.aplicou ? 'foi aplicado só em parte' : 'não pôde ser aplicado'}: ${erro.message}.`);
      }
      delete s.recusa;
      delete s.aplicou;
    }
    return s;
  }

  const api = { aplicarEventos, proximaOrdem, daOficina, DATAS, MUDA_FORNECIMENTO, DO_ORCAMENTO };
  (globalThis.Painel ||= {}).estado = api;
  if (typeof module !== 'undefined') module.exports = api;
})();
