// Cotação de peças: planilha em PDF em que o fornecedor escolhido de cada linha vem pintado de azul.
(function () {
  const requer = (arquivo, nome) => (typeof module !== 'undefined' ? require(arquivo) : globalThis.Painel[nome]);
  const { lerReais } = requer('./dinheiro.js', 'dinheiro');
  const { normalizarNome } = requer('./orcamento.js', 'orcamento');
  const { daOficina, MUDA_FORNECIMENTO } = requer('./estado.js', 'estado');
  // Posições em pt, medidas na planilha.
  const MESMA_LINHA = 4;
  const MEIA_LETRA = 3;   // da linha de base até o meio da célula

  const ehAzul = ([r, , b]) => b > 180 && r < 150 && b - r > 60;
  const ehAmarelo = ([r, g, b]) => r > 200 && g > 200 && b < 100;

  // Áreas pintadas de cada página, com y medido do topo como o texto.
  async function extrairCores(pdfjsLib, bytes) {
    // isEvalSupported: false bloqueia a falha CVE-2024-4367. Não remover.
    const tarefa = pdfjsLib.getDocument({ data: bytes.slice(), isEvalSupported: false });
    const doc = await tarefa.promise;
    const { OPS, Util } = pdfjsLib;
    const paginas = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const pagina = await doc.getPage(n);
      const altura = pagina.view[3];
      const { fnArray, argsArray } = await pagina.getOperatorList();
      const areas = [], pilha = [];
      let matriz = [1, 0, 0, 1, 0, 0], cor = null, limites = null;
      fnArray.forEach((f, i) => {
        const args = argsArray[i];
        if (f === OPS.save) pilha.push([matriz, cor]);
        else if (f === OPS.restore) [matriz, cor] = pilha.pop() || [matriz, cor];
        else if (f === OPS.transform) matriz = Util.transform(matriz, args);
        else if (f === OPS.setFillRGBColor) cor = Array.from(args);
        else if (f === OPS.constructPath) limites = args[2];
        else if ((f === OPS.fill || f === OPS.eoFill) && cor && limites) {
          const nome = (ehAzul(cor) && 'azul') || (ehAmarelo(cor) && 'amarelo');
          if (!nome) return;
          const a = Util.applyTransform([limites[0], limites[2]], matriz);
          const b = Util.applyTransform([limites[1], limites[3]], matriz);
          areas.push({ cor: nome, x0: Math.min(a[0], b[0]), x1: Math.max(a[0], b[0]),
            y0: altura - Math.max(a[1], b[1]), y1: altura - Math.min(a[1], b[1]) });
        }
      });
      paginas.push(areas);
    }
    await tarefa.destroy();
    return paginas;
  }

  const ehCotacao = paginas => ['COTAÇÃO DE PEÇAS', 'PLACA:'].every(r => (paginas[0] || []).some(i => i.texto === r));

  function recusar(motivo) {
    const erro = new Error(motivo);
    erro.name = 'CotacaoNaoLida';
    return erro;
  }

  const centro = i => i.x + (i.largura || 0) / 2;
  const juntar = itens => [...itens].sort((a, b) => a.x - b.x).map(i => i.texto).join(' ');

  // Onde ficam as colunas, a partir do cabeçalho da tabela.
  function lerGrade(itens) {
    const achar = texto => itens.find(i => i.texto === texto);
    const [item, quant, titulo] = ['ITEM', 'QUANT.', 'ORÇAMENTOS'].map(achar);
    const colunas = itens.filter(i => i.texto === 'R$ UNIT.' || i.texto === 'R$ TOTAL').sort((a, b) => a.x - b.x);
    if (!item || !quant || !titulo || !colunas.length
      || colunas.some((c, n) => c.texto !== (n % 2 ? 'R$ TOTAL' : 'R$ UNIT.'))) {
      throw recusar('As colunas da cotação não foram encontradas.');
    }
    const centros = colunas.map(centro);
    const fornecedores = centros[0] - 35;
    const colunaDe = i => centros.reduce((m, c, n) => (Math.abs(centro(i) - c) < Math.abs(centro(i) - centros[m]) ? n : m), 0);
    const blocos = centros.filter((c, n) => n % 2 === 0).map((c, bloco) => juntar(itens.filter(i =>
      i.y > titulo.y + 5 && i.y < titulo.y + 15 && centro(i) >= fornecedores && Math.floor(colunaDe(i) / 2) === bloco)));

    return { item, quant, centros, fornecedores, colunaDe, blocos, topo: colunas[0].y + MEIA_LETRA };
  }

  // Onde começa a coluna da descrição: o alinhamento mais repetido entre os textos com mais letras que números.
  // A largura das colunas muda de uma planilha para outra.
  function inicioDescricao(itens, padrao) {
    const vezes = new Map();
    for (const i of itens) {
      const letras = (i.texto.match(/\p{L}/gu) || []).length;
      if (letras < 2 || letras <= (i.texto.match(/\d/g) || []).length) continue;
      const x = Math.round(i.x);
      vezes.set(x, (vezes.get(x) || 0) + 1);
    }
    return [...vezes].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0] ?? padrao;
  }

  const temCabecalho = itens => itens.some(i => ['ITEM', 'R$ UNIT.', 'R$ TOTAL'].includes(i.texto));

  // `continuacao`: página sem cabeçalho, que usa as colunas da anterior.
  function lerPagina(itens, areas, { item, quant, centros, fornecedores, colunaDe, blocos, topo }, continuacao) {
    const abaixo = continuacao ? itens : itens.filter(i => i.y > topo);
    const numeros = abaixo.filter(i => /^\d{2}$/.test(i.texto) && Math.abs(i.x - item.x) < 12);
    const doItem = i => numeros.reduce((m, n) => (!m || Math.abs(n.y - i.y) < Math.abs(m.y - i.y) ? n : m), null);
    const cobre = (area, x, y) => area.x0 <= x && x <= area.x1 && area.y0 <= y && y <= area.y1;
    // À direita do título "QUANT." começa o código; depois dele, a descrição.
    const fimQuantidade = quant.x + (quant.largura || 0) + 4;
    const descricaoEm = inicioDescricao(abaixo.filter(i => centro(i) >= fimQuantidade && centro(i) < fornecedores), fornecedores);
    const naDescricao = i => i.x >= descricaoEm - 3 && centro(i) < fornecedores;
    numeros.sort((a, b) => a.y - b.y);

    // Texto na coluna da descrição que não cabe em linha nenhuma (nome em duas linhas) não pode sumir.
    const soltos = new Map();
    for (const i of abaixo.filter(naDescricao)) {
      const numero = doItem(i);
      if (numero && Math.abs(numero.y - i.y) <= MESMA_LINHA) continue;
      if (!continuacao && (!numero || i.y < numeros[0].y - 12 || i.y > numeros.at(-1).y + 8)) continue;
      if (!numero) throw recusar('Há uma página da cotação que não pôde ser lida.');
      soltos.set(numero, [...(soltos.get(numero) || []), i]);
    }

    // Todo azul sobre os fornecedores precisa pertencer a um item.
    const azuis = areas.filter(a => a.cor === 'azul');
    if (azuis.some(a => centros.some(x => a.x0 <= x && x <= a.x1)
      && !numeros.some(n => a.y0 <= n.y - MEIA_LETRA && n.y - MEIA_LETRA <= a.y1))) {
      throw recusar('Há uma célula azul fora das linhas de peças.');
    }

    return numeros.flatMap(numero => {
      const meio = numero.y - MEIA_LETRA;
      const daLinha = abaixo.filter(i => i !== numero && Math.abs(i.y - numero.y) <= MESMA_LINHA && doItem(i) === numero);
      const descricao = daLinha.filter(naDescricao);
      // Medida na própria linha: uma linha digitada maior não transforma os outros nomes em complemento.
      const corpoLetra = Math.max(0, ...descricao.map(i => i.altura));
      const grande = i => i.altura >= 0.75 * corpoLetra;
      const nome = juntar(descricao.filter(grande));
      const complemento = juntar(descricao.filter(i => !grande(i))).replace(/^\(\s*|\s*\)$/g, '');
      const antes = daLinha.filter(i => i.x >= item.x + 14 && i.x < descricaoEm - 3);
      const codigo = juntar(antes.filter(i => centro(i) >= fimQuantidade)).replace(/\s/g, '');
      const escolhidas = centros.map((x, n) => n).filter(n => azuis.some(a => cobre(a, centros[n], meio)));
      if (!nome && !codigo) {
        if (soltos.has(numero)) throw recusar(`Há um texto que não pôde ser lido junto do item ${numero.texto}.`);
        if (escolhidas.length) throw recusar(`O item ${numero.texto} está em azul, mas sem nome nem código.`);
        return [];
      }
      const valores = escolhidas.map(n => lerReais(juntar(daLinha.filter(i => centro(i) >= fornecedores && colunaDe(i) === n))));
      const quantidade = parseInt(juntar(antes.filter(i => centro(i) < fimQuantidade)), 10) || null;
      // Amarelo marca uma particularidade da peça, escrita na própria linha.
      const destaque = areas.some(a => a.cor === 'amarelo' && a.x0 <= centros.at(-1) && a.x1 >= descricaoEm + 4
        && a.y0 <= meio && meio <= a.y1);
      let oficina = /\bOFICINA\b/.test(normalizarNome(nome));
      let fornecedor = '', preco = null, incerta = false;
      const duvidas = [];
      if (oficina && escolhidas.length) { duvidas.push('Marcada como oficina e com valor em azul'); oficina = false; }
      else if (escolhidas.length > 1) duvidas.push('Duas escolhas em azul');
      else if (escolhidas.length) {
        const [coluna] = escolhidas, [valor] = valores;
        const porUnidade = coluna % 2 === 0;
        const indicado = porUnidade ? [...nome.matchAll(/\(\s*([^()]*?)\s*\)/g)].at(-1)?.[1] : blocos[Math.floor(coluna / 2)];
        if (valor === null) duvidas.push('Célula azul sem valor');
        else if (!indicado) duvidas.push(porUnidade ? 'Fornecedor não indicado entre parênteses' : 'Fornecedor sem nome no topo da coluna');
        else {
          const partes = porUnidade ? 1 : quantidade || 1;
          fornecedor = indicado;
          preco = Math.round(valor / partes);
          if (!quantidade) duvidas.push('Quantidade vazia');
          if (valor % partes) duvidas.push('Valor arredondado');
        }
      }
      // A planilha de origem pode somar o valor por unidade uma vez ou pela quantidade.
      const soma = valores.reduce((s, v) => s + (v || 0), 0);
      const somaPorQuantidade = valores.reduce((s, v, n) => s + (v || 0) * (escolhidas[n] % 2 ? 1 : quantidade || 1), 0);
      if (soltos.has(numero)) {
        duvidas.push(`Texto solto perto desta linha: "${juntar(soltos.get(numero))}"`);
        incerta = true;
      }
      // A coluna de referência da concessionária não é um fornecedor.
      if (/CONCESSION/.test(normalizarNome(fornecedor))) {
        fornecedor = '';
        duvidas.push('Azul em valores de concessionária: informe o fornecedor');
        incerta = true;
      }
      return [{ item: Number(numero.texto), quantidade, codigo, nome, complemento, oficina, destaque, fornecedor, preco, duvidas, incerta,
        soma, somaPorQuantidade }];
    });
  }

  function lerTotalGeral(paginas) {
    for (const itens of paginas) {
      const r = itens.find(i => i.texto === 'GERAL:');
      const valor = r ? lerReais(juntar(itens.filter(i => i.x > r.x && Math.abs(i.y - r.y) <= 5))) : null;
      if (valor !== null) return valor;
    }
    return null;
  }

  function lerCotacao(paginas, cores) {
    const primeira = paginas[0] || [];
    const rotulo = primeira.find(i => i.texto === 'PLACA:');
    const placa = rotulo && primeira.filter(i => i.x > rotulo.x && Math.abs(i.y - rotulo.y) <= MEIA_LETRA)
      .sort((a, b) => a.x - b.x)[0]?.texto;
    if (!placa) throw recusar('A placa não foi encontrada na cotação.');
    // Página que não dá para ler interrompe tudo: importar parte seria pior.
    let grade = null;
    const lidas = paginas.flatMap((itens, n) => {
      if (!itens.length) return [];
      const continuacao = !!grade && !temCabecalho(itens);
      if (!continuacao) grade = lerGrade(itens);
      return lerPagina(itens, cores[n] || [], grade, continuacao);
    });
    if (!lidas.length) throw recusar('Nenhuma peça foi encontrada na cotação.');
    const somar = campo => lidas.reduce((s, l) => s + l[campo], 0);
    // Soma dos valores em azul como estão no documento, para conferir com o total dele.
    const soma = somar('soma');
    const totalGeral = lerTotalGeral(paginas);
    return {
      placa,
      linhas: lidas.map(({ soma: s, somaPorQuantidade, ...linha }) => linha),
      soma,
      totalGeral,
      confere: totalGeral !== null && [soma, somar('somaPorQuantidade')].includes(totalGeral),
    };
  }

  const alfanumerico = v => String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

  function veiculosDaPlaca(estado, placa) {
    const todos = Object.values(estado.veiculos).filter(v => alfanumerico(v.placa) === alfanumerico(placa));
    return { abertos: todos.filter(v => !v.encerrado), encerrados: todos.filter(v => v.encerrado) };
  }

  // Códigos curtos são numeração da planilha; os iniciados em 0000, inclusões manuais do Cilia.
  const codigoReal = v => { const c = alfanumerico(v); return c.length >= 5 && !c.startsWith('0000') ? c : ''; };
  const nomeChave = v => normalizarNome(String(v || '').replace(/\([^()]*\)/g, ' '));
  const codigosDe = p => [p.codigo, p.orig?.codigo].map(codigoReal).filter(Boolean);
  const parenteses = v => [...normalizarNome(v).matchAll(/\(\s*([^()]*?)\s*\)/g)].map(m => m[1]);
  // A cotação acrescenta o fornecedor entre parênteses; o que a peça do painel tem entre parênteses
  // (lado, versão) precisa estar na linha.
  function mesmoNome(linha, p) {
    const chave = nomeChave(linha.nome);
    const daLinha = parenteses(linha.nome);
    return !!chave && [p.nome, p.orig?.nome].some(n => nomeChave(n) === chave && parenteses(n).every(x => daLinha.includes(x)));
  }

  // Só casa quando o par é único na cotação e no veículo.
  function casarCotacao(linhas, pecas) {
    const candidatas = pecas.filter(p => p.status !== 'cancelada');
    const livres = new Set(candidatas);
    const pares = new Map();
    const mesmoCodigo = (l, p) => codigosDe(p).includes(codigoReal(l.codigo));
    for (const [criterio, serve] of [['codigo', mesmoCodigo], ['nome', mesmoNome]]) {
      for (const l of linhas) {
        if (pares.has(l)) continue;
        // Conta todas, inclusive as já casadas: nome ou código repetido não identifica ninguém.
        const iguais = candidatas.filter(p => serve(l, p));
        if (iguais.length !== 1 || !livres.has(iguais[0]) || linhas.filter(o => serve(o, iguais[0])).length > 1) continue;
        pares.set(l, { peca: iguais[0], criterio });
        livres.delete(iguais[0]);
      }
    }
    return {
      itens: linhas.map(linha => {
        const { peca, criterio = '' } = pares.get(linha) || {};
        const avisos = peca ? [
          criterio === 'codigo' && !mesmoNome(linha, peca) && 'Nome diferente',
          linha.quantidade && linha.quantidade !== peca.quantidade && `Quantidade no painel: ${peca.quantidade}`,
          daOficina(peca) && 'Peça fornecida pela oficina no painel',
        ].filter(Boolean) : [];
        return { linha, pecaId: peca?.id || '', criterio, avisos };
      }),
      semCotacao: [...livres].map(p => p.id),
    };
  }

  // Sem o fornecedor entre parênteses, a peça nova continua reconhecível no orçamento do Cilia.
  const semFornecedor = (nome, fornecedor) => nome.replace(/\(\s*([^()]*?)\s*\)/g, (grupo, dentro) =>
    (dentro === fornecedor ? ' ' : grupo)).replace(/\s+/g, ' ').trim();

  // O que a linha diz além do nome: do primeiro parêntese em diante, mais o complemento. Sem isso, a linha toda.
  function observacaoDe({ nome, complemento }) {
    const inicio = nome.indexOf('(');
    const extra = [inicio < 0 ? '' : nome.slice(inicio), complemento].join(' ').replace(/[()]/g, ' ').replace(/\s+/g, ' ').trim();
    return extra || nome;
  }

  // O que as escolhas da conferência mudam. Campo em branco não apaga nada.
  function planejarCotacao(escolhas, pecas) {
    const porId = new Map(pecas.map(p => [p.id, p]));
    const plano = { itens: [], oficina: [], novas: [], erros: [], avisos: [] };
    const usadas = new Set();
    for (const { linha, destino, fornecedor, preco: digitado, observacao } of escolhas) {
      const nomeLinha = linha.nome || linha.codigo;
      const preco = lerReais(digitado);
      if (digitado && preco === null) { plano.erros.push({ linha, campo: 'preco', texto: 'Preço não reconhecido. Use, por exemplo, 1.234,56.' }); continue; }
      if (destino === 'nova') {
        plano.novas.push({ nome: semFornecedor(nomeLinha, fornecedor), codigo: codigoReal(linha.codigo) ? linha.codigo : '',
          complemento: linha.complemento, quantidade: linha.quantidade || 1, fornecedor: linha.oficina ? '' : fornecedor,
          preco: linha.oficina ? null : preco, fornecimento: linha.oficina ? 'oficina' : 'associacao', manual: true,
          precoDeCotacao: !linha.oficina && preco !== null, ...(observacao && { observacao }) });
        continue;
      }
      const p = porId.get(destino);
      if (!p || p.status === 'cancelada') continue;
      if (usadas.has(destino)) { plano.erros.push({ linha, campo: 'destino', texto: `A peça "${p.nome}" foi escolhida em duas linhas.` }); continue; }
      usadas.add(destino);
      const de = { preco: p.preco ?? null, fornecedor: p.fornecedor || '' };
      const item = { pecaId: p.id, de };
      if (observacao && observacao !== (p.observacao || '')) {
        de.observacao = p.observacao || '';
        item.observacao = observacao;
      }
      if (linha.oficina) {
        if (daOficina(p)) continue;
        if ('observacao' in item) plano.itens.push(item);
        if (MUDA_FORNECIMENTO.includes(p.status)) plano.oficina.push(p.id);
        else plano.avisos.push(`"${p.nome}" não pode passar para a oficina nesta etapa.`);
        continue;
      }
      if (daOficina(p)) { plano.avisos.push(`"${p.nome}" é fornecida pela oficina no painel e não muda.`); continue; }
      if (preco !== null && (preco !== de.preco || !p.precoDeCotacao)) item.preco = preco;
      if (fornecedor && fornecedor !== de.fornecedor) item.fornecedor = fornecedor;
      if (['preco', 'fornecedor', 'observacao'].some(k => k in item)) plano.itens.push(item);
    }
    return plano;
  }

  const api = { extrairCores, ehCotacao, lerCotacao, veiculosDaPlaca, casarCotacao, observacaoDe, planejarCotacao };
  (globalThis.Painel ||= {}).cotacao = api;
  if (typeof module !== 'undefined') module.exports = api;
})();
