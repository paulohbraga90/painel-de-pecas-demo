// Relatórios: dados e desenho das planilhas, sem tela.
(function () {
  const no = typeof module !== 'undefined';
  const dias = no ? require('./dias.js') : globalThis.Painel.dias;
  const dinheiro = no ? require('./dinheiro.js') : globalThis.Painel.dinheiro;
  const regras = no ? require('./regras.js') : globalThis.Painel.regras;
  const xlsx = no ? require('./xlsx.js') : globalThis.Painel.xlsx;
  const logo = no ? require('./marca/logo-relatorio.js') : globalThis.Painel.logo;

  const SEM = 'Sem fornecedor', OFICINA = 'Fornecidas pela oficina';
  const comparar = (a, b) => a.localeCompare(b, 'pt-BR', { numeric: true });
  const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
  const temPreco = p => p.preco !== null && p.preco !== undefined;
  const reais = centavos => (centavos === null || centavos === undefined ? null : centavos / 100);
  const data = iso => (iso ? xlsx.serialData(iso) : null);

  function item(peca, veiculo, estado, hoje, locais) {
    const s = regras.situacao(peca, hoje, locais);
    const atrasada = !veiculo.encerrado && !regras.daOficina(peca) && s.codigo === 'atrasada';
    return { peca, veiculo, oficina: estado.oficinas[veiculo.oficinaId]?.nome || 'Oficina não encontrada', atrasada, atraso: atrasada ? s.atraso : 0 };
  }

  function grupos(itens) {
    const porChave = new Map();
    for (const i of itens) {
      const fornecedor = String(i.peca.fornecedor || '').replace(/\s+/g, ' ').trim();
      const [id, nome, posicao] = regras.daOficina(i.peca) ? ['oficina', OFICINA, 3]
        : fornecedor ? [`f:${regras.chaveFornecedor(fornecedor)}`, fornecedor, 1] : ['sem', SEM, 2];
      if (!porChave.has(id)) porChave.set(id, { nome, posicao, itens: [] });
      porChave.get(id).itens.push(i);
    }
    return [...porChave.values()].map(({ nome, posicao, itens: lista }) => {
      lista.sort((a, b) => b.atrasada - a.atrasada || b.atraso - a.atraso || comparar(a.peca.nome, b.peca.nome));
      const atrasadas = lista.filter(i => i.atrasada).length;
      return {
        nome, itens: lista, atrasadas,
        posicao: atrasadas ? 0 : posicao,
        maiorAtraso: Math.max(...lista.map(i => i.atraso)),
        subtotal: lista.reduce((s, { peca }) => s + (temPreco(peca) ? peca.preco * (peca.quantidade || 1) : 0), 0),
        semPreco: lista.filter(i => !temPreco(i.peca)).length,
      };
    }).sort((a, b) => a.posicao - b.posicao || b.maiorAtraso - a.maiorAtraso || b.atrasadas - a.atrasadas || comparar(a.nome, b.nome));
  }

  function dadosVeiculo(estado, veiculoId, hoje, locais) {
    const veiculo = estado.veiculos[veiculoId];
    if (!veiculo) throw new Error('Veículo não encontrado.');
    const pecas = [...Object.values(estado.pecas).filter(p => p.veiculoId === veiculoId && p.status !== 'cancelada'),
      // Lista antiga, só de consulta, dos veículos ainda sem complemento.
      ...(veiculo.pecasOficina || []).map(p => ({ ...p, fornecimento: 'oficina' }))];
    const itens = pecas.map(p => item(p, veiculo, estado, hoje, locais));
    const t = dinheiro.totais(pecas);
    return {
      veiculo, oficina: estado.oficinas[veiculo.oficinaId]?.nome || 'Oficina não encontrada', grupos: grupos(itens), semPreco: t.semPreco,
      resumo: {
        total: t.total, associacao: t.associacao,
        aguardando: pecas.filter(p => !regras.daOficina(p) && ['aguardando', 'congelada', 'pedida'].includes(p.status)).length,
        atrasadas: itens.filter(i => i.atrasada).length,
      },
    };
  }

  function dadosCobranca(estado, hoje, locais) {
    const itens = Object.values(estado.pecas).filter(p => estado.veiculos[p.veiculoId])
      .map(p => item(p, estado.veiculos[p.veiculoId], estado, hoje, locais)).filter(i => i.atrasada)
      // Mesmo nome de peça em vários veículos: a placa decide a ordem.
      .sort((a, b) => comparar(a.veiculo.placa, b.veiculo.placa));
    const lista = grupos(itens);
    return {
      grupos: lista, semPreco: lista.reduce((s, g) => s + g.semPreco, 0),
      resumo: {
        pecas: itens.length,
        veiculos: new Set(itens.map(i => i.veiculo.id)).size,
        fornecedores: lista.filter(g => g.nome !== SEM).length,
        valor: lista.reduce((s, g) => s + g.subtotal, 0),
      },
    };
  }

  const c = (valor, estilo, mesclar) => ({ valor, estilo, mesclar });
  const textoAtraso = ({ peca, atraso }) => (atraso ? plural(atraso, 'dia útil', 'dias úteis') : `desde ${dias.formatar(peca.prazo)}`);

  // Altura para o texto quebrado caber: o Excel não ajusta sozinho em todos os programas.
  function altura(celulas, larguras) {
    let coluna = 0, linhas = 1;
    for (const cel of celulas) {
      const largura = larguras.slice(coluna, coluna + (cel?.mesclar || 1)).reduce((a, b) => a + b, 0);
      if (typeof cel?.valor === 'string') {
        linhas = Math.max(linhas, cel.valor.split('\n').reduce((s, t) => s + Math.max(1, Math.ceil(t.length / (largura * 1.05))), 0));
      }
      coluna += cel?.mesclar || 1;
    }
    return linhas > 1 ? linhas * 14 + 2 : undefined;
  }

  const nomeDaPeca = p => [p.nome, p.complemento, p.observacao && `Observação: ${p.observacao}`].filter(Boolean).join('\n');

  // cartoes: [{ colunas, rotulo, valor, estilo }]; colunas: [{ titulo, largura, celula(item) }].
  function montar({ nome, titulo, detalhes, logoColunas, cartoes, colunas, colunaTotal, dados, vazio }) {
    const larguras = colunas.map(col => col.largura);
    const n = larguras.length;
    const faixa = (conteudo, estilo) => [c(null, 'faixa', logoColunas), c(conteudo, estilo, n - logoColunas)];
    const resumo = campo => {
      const celulas = [];
      let proxima = 0;
      for (const cartao of cartoes) {
        const [de, ate] = cartao.colunas;
        while (proxima < de) { celulas.push(null); proxima++; }
        celulas.push(campo === 'rotulo' ? c(cartao.rotulo, `${cartao.estilo}Rotulo`, ate - de + 1)
          : c(cartao.valor, `${cartao.estilo}${cartao.moeda ? 'Moeda' : 'Valor'}`, ate - de + 1));
        proxima = ate + 1;
      }
      return celulas;
    };
    const linha2 = faixa(detalhes, 'faixaTexto');
    const linhas = [
      { altura: 30, celulas: faixa(titulo, 'faixaTitulo') },
      { altura: Math.max(24, altura(linha2, larguras) || 0), celulas: linha2 },
      { altura: 4, celulas: [c(null, 'faixaLinha', n)] },
      { altura: 8, celulas: [] },
      { altura: 18, celulas: resumo('rotulo') },
      { altura: 24, celulas: resumo('valor') },
      { altura: 8, celulas: [] },
      { altura: 20, celulas: colunas.map(col => c(col.titulo, col.cabecalho || 'cabecalho')) },
    ];
    const repetirLinha = linhas.length;
    for (const g of dados.grupos) {
      const avisos = [g.nome, g.atrasadas && plural(g.atrasadas, 'atrasada', 'atrasadas'),
        g.semPreco && `${g.semPreco} sem preço fora do subtotal`].filter(Boolean).join(' · ');
      const cabeca = [c(avisos, 'grupo', colunaTotal), c(reais(g.subtotal), 'grupoValor'),
        ...(n - colunaTotal - 1 ? [c(null, 'grupo', n - colunaTotal - 1)] : [])];
      // Negrito maior que o texto das peças: conta como se coubesse menos.
      linhas.push({ altura: Math.max(20, altura(cabeca.slice(0, 1), larguras.map(l => l * 0.85)) || 0), celulas: cabeca });
      for (const i of g.itens) {
        const celulas = colunas.map(col => col.celula(i));
        linhas.push({ altura: altura(celulas, larguras), celulas });
      }
    }
    if (!dados.grupos.length) linhas.push({ celulas: [c(vazio, 'rodape', n)] });
    if (dados.semPreco) {
      linhas.push({ altura: 8, celulas: [] },
        { celulas: [c(`${plural(dados.semPreco, 'peça sem preço', 'peças sem preço')} fora das somas.`, 'rodape', n)] });
    }
    return {
      nome, larguras, linhas, repetirLinha,
      imagem: { png: Uint8Array.from(atob(logo.base64), x => x.charCodeAt(0)), coluna: 0, linha: 0, largura: 150, altura: Math.round(150 * logo.altura / logo.largura) },
    };
  }

  const comuns = {
    peca: (largura) => ({ titulo: 'Peça', largura, celula: i => c(nomeDaPeca(i.peca), 'texto') }),
    codigo: { titulo: 'Código', largura: 15, celula: i => c(i.peca.codigo || null, 'texto') },
    quantidade: { titulo: 'Qtd.', cabecalho: 'cabecalhoCentro', largura: 6, celula: i => c(i.peca.quantidade ?? null, 'inteiro') },
    preco: { titulo: 'Preço unit.', cabecalho: 'cabecalhoValor', largura: 13, celula: i => c(reais(i.peca.preco), 'moeda') },
    total: { titulo: 'Total', cabecalho: 'cabecalhoValor', largura: 13, celula: i => c(temPreco(i.peca) ? reais(i.peca.preco * (i.peca.quantidade || 1)) : null, 'moeda') },
    data: (titulo, campo) => ({ titulo, cabecalho: 'cabecalhoCentro', largura: 11, celula: i => c(regras.daOficina(i.peca) ? null : data(i.peca[campo]), 'data') }),
  };
  const emitido = ({ usuario, hoje }) => `Emitido em ${dias.formatar(hoje)}${usuario ? ` por ${usuario}` : ''}`;

  function planilhaVeiculo(dados, opcoes) {
    const { veiculo, resumo } = dados;
    const fim = veiculo.encerrado;
    const situacao = i => {
      if (regras.daOficina(i.peca)) return 'Fornecida pela oficina';
      const codigo = regras.codigoExibido(i.peca, opcoes.hoje, []);
      // Em veículo encerrado não há prazo correndo.
      return fim && ['atrasada', 'hoje', 'noPrazo'].includes(codigo) ? regras.ROTULO_PARADA : regras.ROTULOS_SITUACAO[codigo];
    };
    const alerta = resumo.atrasadas ? 'resumoAlerta' : 'resumo';
    return montar({
      nome: 'Peças', titulo: 'Acompanhamento de peças', logoColunas: 1, colunaTotal: 4, dados, vazio: 'Nenhuma peça neste veículo.',
      detalhes: [veiculo.placa, veiculo.modelo, `Sinistro ${veiculo.sinistro}`, dados.oficina, emitido(opcoes),
        fim && `Encerrado antes do fim em ${dias.formatar(fim.em)}: ${regras.rotuloEncerramento(fim)}`].filter(Boolean).join(' · '),
      cartoes: [
        { colunas: [0, 0], rotulo: 'Total do veículo', valor: reais(resumo.total), estilo: 'resumo', moeda: true },
        { colunas: [2, 3], rotulo: 'Total Associação', valor: reais(resumo.associacao), estilo: 'resumo', moeda: true },
        { colunas: [5, 6], rotulo: 'Aguardando entrega', valor: plural(resumo.aguardando, 'peça', 'peças'), estilo: 'resumo' },
        { colunas: [8, 9], rotulo: 'Em atraso', valor: plural(resumo.atrasadas, 'peça', 'peças'), estilo: alerta },
      ],
      colunas: [comuns.peca(38), comuns.codigo, comuns.quantidade, comuns.preco, comuns.total,
        { titulo: 'Situação', largura: 22, celula: i => c(situacao(i), i.atrasada ? 'atrasada' : 'texto') },
        { titulo: 'Atraso', largura: 16, celula: i => c(i.atrasada ? textoAtraso(i) : null, i.atrasada ? 'atrasada' : 'texto') },
        comuns.data('Prazo', 'prazo'), comuns.data('Entrega', 'dataEntrega'), comuns.data('NF', 'dataNF')],
    });
  }

  function planilhaCobranca(dados, opcoes) {
    const { resumo } = dados;
    return montar({
      nome: 'Cobrança', titulo: 'Cobrança por fornecedor', logoColunas: 2, colunaTotal: 7, dados, vazio: 'Nenhuma peça atrasada.',
      detalhes: `Peças atrasadas de todos os veículos · ${emitido(opcoes)}`,
      cartoes: [
        { colunas: [0, 1], rotulo: 'Peças atrasadas', valor: resumo.pecas, estilo: 'resumoAlerta' },
        { colunas: [3, 3], rotulo: 'Veículos afetados', valor: resumo.veiculos, estilo: 'resumo' },
        { colunas: [5, 7], rotulo: 'Fornecedores a cobrar', valor: resumo.fornecedores, estilo: 'resumo' },
        { colunas: [9, 10], rotulo: 'Valor em atraso', valor: reais(resumo.valor), estilo: 'resumo', moeda: true },
      ],
      colunas: [
        { titulo: 'Placa', largura: 10, celula: i => c(i.veiculo.placa, 'texto') },
        { titulo: 'Sinistro', largura: 13, celula: i => c(i.veiculo.sinistro, 'texto') },
        { titulo: 'Oficina', largura: 20, celula: i => c(i.oficina, 'texto') },
        comuns.peca(34), comuns.codigo, comuns.quantidade, comuns.preco, comuns.total,
        comuns.data('Pedido', 'dataPedido'), comuns.data('Prazo', 'prazo'),
        { titulo: 'Atraso', largura: 24, celula: i => c(`Atrasada ${i.atraso ? '· ' : ''}${textoAtraso(i)}`, 'atrasada') },
      ],
    });
  }

  const nomeVeiculo = (placa, hoje) => `relatorio-${String(placa).replace(/[^A-Za-z0-9-]/g, '').toUpperCase()}-${hoje}.xlsx`;
  const nomeCobranca = hoje => `cobranca-fornecedores-${hoje}.xlsx`;

  const api = { grupos, dadosVeiculo, dadosCobranca, planilhaVeiculo, planilhaCobranca, nomeVeiculo, nomeCobranca };
  (globalThis.Painel ||= {}).relatorio = api;
  if (no) module.exports = api;
})();
