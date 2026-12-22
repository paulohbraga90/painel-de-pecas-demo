// Ações sobre o veículo e as peças: cada uma pede o que falta e entrega a gravação a `gravar`.
(function () {
  const P = globalThis.Painel;
  const { app, dias, dinheiro, regras } = P;
  const { plural } = app;
  const { ANTERIOR } = regras;
  const ROTULOS_DATA = { dataPedido: 'Data do pedido', prazo: 'Prazo', dataEntrega: 'Data da entrega', dataNF: 'Data da NF' };

  function criar(gravar) {
    // Sempre pelos nomes: é o que se confere antes de confirmar.
    const alvo = (pecas, veiculo) => `${pecas.length === 1 ? `“${pecas[0].nome}”`
      : `${pecas.length} peças: ${pecas.map(p => p.nome).join(', ')}`} (veículo ${veiculo.placa})`;
    const ids = pecas => pecas.map(p => p.id);

    // Uma janela só: os campos, o que vai acontecer e o botão que já confirma em nome de quem está usando.
    const pedirDados = (titulo, verbo, intro, campos, aoEnviar, opcoes) => app.formulario(titulo, campos, aoEnviar,
      { intro, rotulo: `${verbo} como ${app.contexto().usuario}`, ...opcoes });
    const registrar = (tipo, dados, motivo) => gravar(tipo, dados, '', motivo, { confirmado: true });
    // Sem nada a preencher, a própria confirmação é a única janela.
    const direto = (tipo, dados, resumo, verbo) => gravar(tipo, dados, resumo, undefined, { verbo });

    function comMotivo(titulo, tipo, dados, intro, verbo, perigo) {
      pedirDados(titulo, verbo, intro, [{ nome: 'motivo', rotulo: 'Motivo', tipo: 'textarea', obrigatorio: true }],
        v => registrar(tipo, dados, v.motivo), { perigo });
    }
    const congelar = (p, v) => comMotivo('Congelar peça', 'pecas.congelar', { pecaIds: ids(p) }, `Congelar ${alvo(p, v)}.`, 'Congelar');
    const descongelar = (p, v) => direto('pecas.descongelar', { pecaIds: ids(p) }, `Descongelar ${alvo(p, v)}.`, 'Descongelar');
    const cancelar = (p, v) => comMotivo('Cancelar peças', 'pecas.cancelar', { pecaIds: ids(p) }, `Cancelar ${alvo(p, v)}.`, 'Cancelar peças', true);
    const reativar = (p, v) => direto('pecas.reativar', { pecaIds: ids(p) }, `Reativar ${alvo(p, v)}.`, 'Reativar');
    const voltar = (p, v) => comMotivo('Voltar etapa', 'pecas.voltar',
      { itens: p.map(x => ({ pecaId: x.id, destino: ANTERIOR[x.status] })) }, `Voltar uma etapa de ${alvo(p, v)}.`, 'Voltar etapa');

    function pedir(pecas, veiculo) {
      const { hoje, locais } = app.contexto();
      let prazoEditado = false;
      pedirDados('Confirmar pedido', 'Confirmar pedido', `Pedido de ${alvo(pecas, veiculo)}.`, [
        { nome: 'dataPedido', rotulo: 'Data do pedido', tipo: 'date', valor: hoje, max: hoje, obrigatorio: true },
        { nome: 'prazo', rotulo: 'Prazo de entrega (padrão: 2 dias úteis)', tipo: 'date', valor: dias.somarDiasUteis(hoje, 2, locais), obrigatorio: true },
      ], v => registrar('pecas.pedir', { pecaIds: ids(pecas), ...v }), {
        aoMudar: (nome, v, definir) => {
          if (nome === 'prazo') prazoEditado = true;
          // Só recalcula com a data completa: durante a digitação o ano pode vir como 0002.
          else if (!prazoEditado && v.dataPedido >= '2000-01-01') definir('prazo', dias.somarDiasUteis(v.dataPedido, 2, locais));
        },
      });
    }
    function comData(titulo, verbo, rotulo, tipo, pecas, intro) {
      const { hoje } = app.contexto();
      pedirDados(titulo, verbo, intro, [{ nome: 'data', rotulo, tipo: 'date', valor: hoje, max: hoje, obrigatorio: true }],
        v => registrar(tipo, { pecaIds: ids(pecas), data: v.data }));
    }
    const entregar = (p, v) => comData('Confirmar entrega', 'Confirmar entrega', 'Data da entrega na oficina', 'pecas.entregar', p, `Entrega de ${alvo(p, v)}.`);
    const receberNF = (p, v) => comData('Confirmar nota fiscal', 'Confirmar NF', 'Data de recebimento da NF', 'pecas.nf', p, `NF recebida de ${alvo(p, v)}.`);
    const enviarNF = (p, v) => direto('pecas.enviarNF', { pecaIds: ids(p) }, `Enviar ${alvo(p, v)} para nota fiscal pendente.`, 'Enviar para NF');
    // Marcação uma a uma: usa a data de hoje, que pode ser corrigida em "Datas".
    function marcarNF(peca, veiculo) {
      const { hoje } = app.contexto();
      return direto('pecas.nf', { pecaIds: [peca.id], data: hoje },
        `Marcar NF recebida de ${alvo([peca], veiculo)} em ${dias.formatar(hoje)}.`, 'Confirmar NF');
    }
    function editarDatas(pecas, veiculo, somente) {
      const { hoje } = app.contexto();
      const nomes = somente || Object.keys(ROTULOS_DATA).filter(n => pecas.every(p => p[n]));
      // Datas diferentes entre as peças selecionadas começam em branco e só mudam se preenchidas.
      const comum = n => (pecas.every(p => p[n] === pecas[0][n]) ? pecas[0][n] : '');
      pedirDados(somente ? `Alterar ${ROTULOS_DATA[somente[0]].toLowerCase()}` : 'Editar datas', 'Salvar datas',
        `Datas de ${alvo(pecas, veiculo)}.`, nomes.map(n => ({ nome: n, rotulo: ROTULOS_DATA[n], tipo: 'date', valor: comum(n),
        max: n === 'prazo' ? null : hoje })), valores => {
        const campos = Object.fromEntries(Object.entries(valores).filter(([n, v]) => v && pecas.some(p => p[n] !== v)));
        if (!Object.keys(campos).length) return true;
        return registrar('pecas.datas', { pecaIds: ids(pecas), campos });
      });
    }

    function encerrar(veiculo, pecas) {
      const pendentes = pecas.filter(p => p.status === 'pedida' && !regras.daOficina(p)).length;
      const aviso = pendentes ? ` Atenção: ${plural(pendentes, 'peça pedida e não entregue deixa de ser cobrada',
        'peças pedidas e não entregues deixam de ser cobradas')} pelo painel. Confirme o cancelamento com o fornecedor.` : '';
      pedirDados('Concluir antes do fim', 'Concluir veículo', `Concluir o veículo ${veiculo.placa} antes do fim.${aviso}`, [
        { nome: 'categoria', rotulo: 'Motivo do encerramento', tipo: 'select', obrigatorio: true,
          opcoes: [['', 'Escolha…'], ...Object.entries(regras.ENCERRAMENTOS)] },
        { nome: 'motivo', rotulo: 'Detalhes (obrigatório em “Outro motivo”)', tipo: 'textarea' },
      ], v => registrar('veiculo.encerrar', { veiculoId: veiculo.id, categoria: v.categoria }, v.motivo), { perigo: true });
    }
    function reabrir(veiculo) {
      comMotivo('Reabrir veículo', 'veiculo.reabrir', { veiculoId: veiculo.id },
        `Reabrir o veículo ${veiculo.placa}. As peças voltam à etapa em que estavam e os prazos voltam a contar.`, 'Reabrir');
    }

    const manter = (p, veiculo) => direto('peca.editar', { pecaId: p.id, campos: { agoraOficina: false, mantida: true } },
      `Manter ${alvo([p], veiculo)} como fornecida pela Associação.`, 'Manter na Associação');
    const passarOficina = (p, v) => comMotivo('Passar para Oficina', 'pecas.fornecimento', { pecaIds: ids(p), destino: 'oficina' },
      `Passar ${alvo(p, v)} para a oficina. O prazo congela e a peça fica somente para consulta.`, 'Passar para Oficina');
    function paraAssociacao(peca, veiculo) {
      const { hoje, locais } = app.contexto();
      // Peça que volta já pedida precisa de um prazo novo.
      const pedida = peca.status === 'pedida';
      pedirDados('Passar para Associação', 'Passar para Associação', `Passar ${alvo([peca], veiculo)} para a Associação.`, [
        ...(pedida ? [{ nome: 'prazo', rotulo: 'Novo prazo de entrega', tipo: 'date', min: hoje, valor: dias.somarDiasUteis(hoje, 2, locais), obrigatorio: true }] : []),
        { nome: 'motivo', rotulo: 'Motivo', tipo: 'textarea', obrigatorio: true },
      ], v => registrar('pecas.fornecimento', { pecaIds: [peca.id], destino: 'associacao', ...(pedida && { prazo: v.prazo }) }, v.motivo));
    }
    // Nomes já usados em qualquer veículo, para não grafar o mesmo fornecedor de dois jeitos.
    const fornecedores = () => [...new Set(Object.values(app.contexto().estado.pecas).map(p => p.fornecedor).filter(Boolean))]
      .sort((a, b) => a.localeCompare(b, 'pt-BR'));
    function definirFornecedor(pecas, veiculo) {
      const comum = pecas.every(p => p.fornecedor === pecas[0].fornecedor) ? pecas[0].fornecedor : '';
      pedirDados('Definir fornecedor', 'Definir fornecedor', `Fornecedor de ${alvo(pecas, veiculo)}.`,
        [{ nome: 'fornecedor', rotulo: 'Fornecedor (em branco apaga)', valor: comum, sugestoes: fornecedores() }],
        ({ fornecedor }) => {
          if (pecas.every(p => (p.fornecedor || '') === fornecedor)) return true;
          return registrar('pecas.fornecedor', { pecaIds: ids(pecas), fornecedor });
        });
    }
    // Texto em branco apaga o preço; texto que não é um valor é recusado.
    function precoDigitado(texto) {
      const preco = dinheiro.lerReais(texto);
      if (texto && preco === null) {
        app.avisar('Preço não reconhecido', 'Digite o valor de uma unidade, como 1.234,56.');
        return undefined;
      }
      return preco;
    }
    const campoPreco = p => ({ nome: 'preco', rotulo: 'Preço unitário (R$)', valor: dinheiro.formatar(p.preco) });
    function editarPreco(p) {
      pedirDados('Alterar preço', 'Alterar preço', `Preço de uma unidade de “${p.nome}”.`, [campoPreco(p)], v => {
        const preco = precoDigitado(v.preco);
        if (preco === undefined) return false;
        if (preco === (p.preco ?? null)) return true;
        return registrar('peca.editar', { pecaId: p.id, campos: { preco } });
      });
    }

    function editarVeiculo(id) {
      const c = app.contexto();
      const v = c.estado.veiculos[id];
      const oficinas = Object.values(c.estado.oficinas).filter(o => o.ativa || o.id === v.oficinaId);
      pedirDados('Editar veículo', 'Salvar', `Dados do veículo ${v.placa}.`, [
        { nome: 'placa', rotulo: 'Placa', valor: v.placa, obrigatorio: true },
        { nome: 'sinistro', rotulo: 'Número do sinistro', valor: v.sinistro, obrigatorio: true },
        { nome: 'modelo', rotulo: 'Modelo', valor: v.modelo, obrigatorio: true },
        { nome: 'tipo', rotulo: 'Tipo', tipo: 'select', valor: v.tipo, opcoes: Object.entries(P.quadro.TIPOS), obrigatorio: true },
        { nome: 'oficinaId', rotulo: 'Oficina', tipo: 'select', valor: v.oficinaId, opcoes: oficinas.map(o => [o.id, o.nome]), obrigatorio: true },
      ], valores => {
        valores.placa = valores.placa.toUpperCase();
        const campos = Object.fromEntries(Object.entries(valores).filter(([k, x]) => x !== v[k]));
        if (!Object.keys(campos).length) return true;
        return registrar('veiculo.editar', { veiculoId: id, campos });
      });
    }
    const camposPeca = p => [
      { nome: 'nome', rotulo: 'Nome da peça', valor: p.nome, obrigatorio: true },
      { nome: 'complemento', rotulo: 'Complemento', valor: p.complemento },
      { nome: 'observacao', rotulo: 'Observação', valor: p.observacao },
      { nome: 'codigo', rotulo: 'Código', valor: p.codigo },
      { nome: 'quantidade', rotulo: 'Quantidade', tipo: 'number', min: 1, valor: p.quantidade, obrigatorio: true },
      // Peça cancelada não recebe preço nem fornecedor.
      ...(p.status === 'cancelada' ? [] : [campoPreco(p),
        { nome: 'fornecedor', rotulo: 'Fornecedor', valor: p.fornecedor, sugestoes: fornecedores() }]),
    ];
    function editarPeca(id) {
      const p = app.contexto().estado.pecas[id];
      pedirDados('Editar peça', 'Salvar', `Dados de “${p.nome}”.`, camposPeca(p), valores => {
        const preco = 'preco' in valores ? precoDigitado(valores.preco) : null;
        if (preco === undefined) return false;
        const novos = { ...valores, quantidade: Number(valores.quantidade), ...('preco' in valores && { preco }) };
        const campos = Object.fromEntries(Object.entries(novos).filter(([k, x]) => x !== (p[k] ?? (k === 'preco' ? null : ''))));
        if (!Object.keys(campos).length) return true;
        return registrar('peca.editar', { pecaId: id, campos });
      });
    }
    function adicionarPeca(veiculo) {
      pedirDados('Adicionar peça', 'Adicionar peça', `Nova peça no veículo ${veiculo.placa}.`, camposPeca({ quantidade: 1 }), valores => {
        const preco = precoDigitado(valores.preco);
        if (preco === undefined) return false;
        return registrar('pecas.adicionar',
          { veiculoId: veiculo.id, pecas: [{ id: app.novoId(), ...valores, quantidade: Number(valores.quantidade), preco, manual: true }] });
      });
    }

    return { congelar, descongelar, cancelar, reativar, voltar, pedir, entregar, receberNF, enviarNF, marcarNF, editarDatas, encerrar, reabrir, manter, passarOficina, paraAssociacao, definirFornecedor, editarPreco, editarVeiculo, editarPeca, adicionarPeca };
  }

  P.acoes = { criar, ROTULOS_DATA };
})();
