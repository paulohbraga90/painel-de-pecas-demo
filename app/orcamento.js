// Leitura do orçamento Cilia a partir das posições do texto no PDF.
(function () {
  const { lerReais } = typeof module !== 'undefined' ? require('./dinheiro.js') : globalThis.Painel.dinheiro;
  const COLUNAS = { 'QTD.': 'qtd', 'CÓDIGO': 'cod', 'TÍTULO': 'tit', 'FORNECIMENTO': 'forn', 'PREÇO': 'preco', 'PREÇO LÍQUIDO': 'liquido' };
  const TOTAIS = { associacao: 'Líquido de Peças (Associação)', oficina: 'Líquido de Peças (Oficina)' };
  const FOLGA = 5;        // tolerância horizontal em relação ao cabeçalho
  const MESMA_LINHA = 3;  // pt
  const LINHA_NOME = 11;  // linhas extras do nome ficam a até 9pt; peças distam ao menos 16pt

  async function extrairPaginas(pdfjsLib, bytes) {
    // isEvalSupported: false bloqueia a falha CVE-2024-4367. Não remover.
    const tarefa = pdfjsLib.getDocument({ data: bytes.slice(), isEvalSupported: false });
    const doc = await tarefa.promise;
    const paginas = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const pagina = await doc.getPage(n);
      const altura = pagina.view[3];
      const { items } = await pagina.getTextContent();
      paginas.push(items.filter(i => i.str.trim()).map(i =>
        ({ texto: i.str.trim(), x: i.transform[4], y: altura - i.transform[5], largura: i.width, altura: i.height })));
    }
    await tarefa.destroy();
    return paginas;
  }

  function recusar() {
    const erro = new Error('Este arquivo não parece ser um orçamento do Cilia.');
    erro.name = 'OrcamentoNaoReconhecido';
    return erro;
  }

  // O aviso a mostrar para uma falha na leitura. Decide pelo `name` do erro, nunca pelo texto da mensagem.
  // O detalhe é o erro real, para quem dá suporte; o pdf.js escreve as mensagens em inglês.
  function descreverFalha(erro) {
    const nome = erro?.name;
    const [titulo, motivo] = nome === 'PasswordException'
      ? ['PDF protegido por senha', 'Este PDF tem senha. Baixe o orçamento do Cilia de novo, sem proteção.']
      : nome === 'OrcamentoNaoReconhecido'
        ? ['PDF não reconhecido', 'Este arquivo não parece ser um orçamento do Cilia. Confira se é o arquivo certo.']
        : ['InvalidPDFException', 'MissingPDFException', 'FormatError'].includes(nome)
          ? ['PDF danificado', 'O arquivo está incompleto ou corrompido. Baixe-o de novo.']
          : ['Erro ao ler o PDF', 'Aconteceu um problema inesperado ao ler este arquivo.'];
    const detalhe = `${nome || 'Error'}: ${erro?.message || 'sem mensagem'}`.replace(/\s+/g, ' ').slice(0, 200);
    return { titulo, motivo, detalhe };
  }

  function valorAbaixo(itens, rotulo) {
    const r = itens.find(i => i.texto === rotulo);
    if (!r) return null;
    return itens.filter(i => Math.abs(i.x - r.x) < MESMA_LINHA && i.y > r.y + 1 && i.y - r.y < 15)
      .sort((a, b) => a.y - b.y)[0] || null;
  }

  function cabecalhos(itens) {
    return itens.filter(i => i.texto === 'OPERAÇÕES').map(inicio => {
      const x = {};
      for (const i of itens) if (COLUNAS[i.texto] && Math.abs(i.y - inicio.y) <= 1) x[COLUNAS[i.texto]] = i.x;
      return { y: inicio.y, x };
    }).filter(c => Object.keys(c.x).length === Object.keys(COLUNAS).length).sort((a, b) => a.y - b.y);
  }

  function lerTrecho(itens, x) {
    const faixa = (i, de, ate) => i.x >= x[de] - FOLGA && i.x < x[ate] - FOLGA;
    const op = itens.filter(i => i.x < x.qtd - FOLGA);
    const ancoras = itens.filter(i => faixa(i, 'forn', 'preco') && (i.texto === 'Associação' || i.texto === 'Oficina'))
      .map(i => ({ y: i.y, forn: i.texto }));
    // Linha de troca sem fornecimento legível ainda precisa aparecer na conferência.
    for (const t of op) {
      if (t.texto === 'T' && !ancoras.some(a => Math.abs(a.y - t.y) <= MESMA_LINHA)) ancoras.push({ y: t.y, forn: null });
    }
    ancoras.sort((a, b) => a.y - b.y);
    const maisProxima = i => ancoras.reduce((m, a) => (!m || Math.abs(a.y - i.y) < Math.abs(m.y - i.y) ? a : m), null);
    const titulos = itens.filter(i => faixa(i, 'tit', 'forn')).sort((a, b) => a.y - b.y || a.x - b.x);

    return ancoras.flatMap(a => {
      const naLinha = i => Math.abs(i.y - a.y) <= MESMA_LINHA;
      if (!op.some(i => naLinha(i) && i.texto === 'T')) return [];
      const completo = titulos.filter(i => Math.abs(i.y - a.y) <= LINHA_NOME && maisProxima(i) === a)
        .map(i => i.texto).join(' ');
      const corte = completo.search(/\((?!TROCA\)|\d+\))/);
      const nome = (corte < 0 ? completo : completo.slice(0, corte)).trim();
      const complemento = corte < 0 ? '' : completo.slice(corte + 1).replace(/\)\s*$/, '').trim();
      const quantidade = parseInt(itens.find(i => naLinha(i) && faixa(i, 'qtd', 'cod'))?.texto, 10) || null;
      const codigo = itens.filter(i => naLinha(i) && faixa(i, 'cod', 'tit')).map(i => i.texto).join('');
      // Preço líquido de uma unidade; "-" no orçamento fica sem preço.
      const preco = lerReais(itens.find(i => naLinha(i) && i.x >= x.liquido - FOLGA)?.texto);
      const peca = { quantidade, codigo, nome, complemento, preco };
      // Peça da oficina é só para consulta; sem fornecimento legível, vai para a conferência.
      return [a.forn === 'Oficina' ? { oficina: peca } : { ...peca, incompleta: !nome || !quantidade || !a.forn }];
    });
  }

  // Total de peças que o próprio documento informa, na mesma linha do rótulo.
  function lerTotal(paginas, rotulo) {
    for (const itens of paginas) {
      const r = itens.find(i => i.texto === rotulo);
      if (!r) continue;
      const valor = itens.filter(i => i.x > r.x && Math.abs(i.y - r.y) <= MESMA_LINHA).sort((a, b) => a.x - b.x)[0];
      return lerReais(valor?.texto);
    }
    return null;
  }

  // Divergências entre a soma das peças lidas e o total do documento.
  function conferirTotais({ pecas, pecasOficina, totais }) {
    const somar = lista => lista.reduce((s, p) => s + (p.preco || 0) * (p.quantidade || 1), 0);
    return [['associacao', pecas], ['oficina', pecasOficina]]
      .map(([fornecimento, lista]) => ({ fornecimento, lido: somar(lista), documento: totais[fornecimento] }))
      // Sem o total no documento não há como conferir, e isso também é avisado.
      .filter((t, i) => (t.documento === null ? [pecas, pecasOficina][i].length > 0 : t.documento !== t.lido));
  }

  function lerOrcamento(paginas) {
    const primeira = paginas[0] || [];
    const rotuloPlaca = primeira.find(i => i.texto === 'Placa');
    const placa = valorAbaixo(primeira, 'Placa')?.texto;
    const linhas = [];
    let colunas = null;
    let temTabela = false;
    for (const itens of paginas) {
      // Cada cabeçalho vale até o próximo, inclusive na página seguinte.
      const marcos = cabecalhos(itens);
      const trechos = [{ de: -Infinity, x: colunas }, ...marcos.map(m => ({ de: m.y + 1, x: m.x }))];
      trechos.forEach((t, n) => {
        const ate = marcos[n] ? marcos[n].y - 1 : Infinity;
        if (t.x) linhas.push(...lerTrecho(itens.filter(i => i.y > t.de && i.y < ate), t.x));
      });
      if (marcos.length) { colunas = marcos.at(-1).x; temTabela = true; }
    }
    if (!placa || !temTabela) throw recusar();
    const titulo = primeira.filter(i => i.y < rotuloPlaca.y - 10)
      .sort((a, b) => b.texto.length - a.texto.length)[0]?.texto || '';
    return {
      placa,
      sinistro: valorAbaixo(primeira, 'Evento')?.texto.replace(/^-$/, '') || '',
      modelo: titulo.replace(/^CASCO\s*-\s*/i, '').split(' - ').join(' '),
      pecas: linhas.filter(l => !l.oficina),
      pecasOficina: linhas.filter(l => l.oficina).map(l => l.oficina),
      totais: { associacao: lerTotal(paginas, TOTAIS.associacao), oficina: lerTotal(paginas, TOTAIS.oficina) },
    };
  }

  const normalizarNome = nome => String(nome || '').toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/\((TROCA|\d+)\)/g, ' ').replace(/\s+/g, ' ').trim();

  function marcarDuvidas(pecas) {
    const contar = chaves => chaves.reduce((m, c) => m.set(c, (m.get(c) || 0) + 1), new Map());
    const nomes = contar(pecas.map(p => normalizarNome(p.nome)));
    const codigos = contar(pecas.map(p => p.codigo));
    return pecas.map(p => ({
      ...p,
      duvidas: [
        p.nome && nomes.get(normalizarNome(p.nome)) > 1 && 'Nome repetido',
        p.codigo && codigos.get(p.codigo) > 1 && 'Código repetido',
        p.incompleta && 'Leitura incompleta',
      ].filter(Boolean),
    }));
  }

  // Como a peça veio no PDF, mesmo que tenha sido corrigida depois.
  const origem = p => p.orig || p;
  // Códigos vazios ou iniciados em 0000 são inclusões manuais do Cilia e mudam de um orçamento para outro.
  const codigoFixo = p => (origem(p).codigo && !origem(p).codigo.startsWith('0000') ? origem(p).codigo : '');
  const chave = p => `${codigoFixo(p)}|${normalizarNome(origem(p).nome)}`;

  const ladoDe = p => p.fornecimento || 'associacao';
  // Lado do orçamento em que a peça constava na última importação.
  const ladoNoOrcamento = p => p.noOrcamento || ladoDe(p);

  // `corrigido`: preço digitado na conferência; `preco` continua sendo o do PDF.
  const precoDe = linha => ('corrigido' in linha ? linha.corrigido : linha.preco ?? null);

  function novaPeca(linha, lado) {
    // Linha da oficina não passa por conferência: completa o mínimo para ser gravada.
    const base = { ...linha, quantidade: linha.quantidade || 1, nome: linha.nome || linha.codigo || 'Peça sem nome', fornecimento: lado };
    delete base.incompleta;
    delete base.duvidas;
    delete base.corrigido;
    if (linha.manual) return base;
    return { ...base, noOrcamento: lado, preco: precoDe(linha), precoOrcamento: linha.preco ?? null,
      orig: linha.orig || { codigo: linha.codigo || '', nome: linha.nome || '' } };
  }

  // O que o orçamento muda nas peças do veículo. Decisão tomada no painel prevalece.
  function compararOrcamento(atuais, assoc, oficina) {
    const livres = { associacao: [...assoc], oficina: [...oficina] };
    const pares = new Map();
    const parear = (p, lado, serve) => {
      const i = livres[lado].findIndex(serve);
      if (i >= 0) pares.set(p, { linha: livres[lado].splice(i, 1)[0], lado });
    };
    // Peça da oficina já retirada do orçamento não ocupa linha: se voltar, entra de novo.
    const candidatas = atuais.filter(p => !(ladoDe(p) === 'oficina' && p.status === 'cancelada'));
    // Primeiro quem tem o mesmo preço, para peças iguais não trocarem de valor se o orçamento mudar a ordem.
    const precoAnotado = p => p.precoOrcamento ?? p.preco ?? null;
    // As canceladas ficam por último: só usam as linhas que sobrarem das ativas.
    const grupos = [candidatas.filter(p => p.status !== 'cancelada'), candidatas.filter(p => p.status === 'cancelada')];
    for (const grupo of grupos) {
      for (const p of grupo) parear(p, ladoNoOrcamento(p), l => chave(l) === chave(p) && (l.preco ?? null) === precoAnotado(p));
      for (const p of grupo.filter(p => !pares.has(p))) parear(p, ladoNoOrcamento(p), l => chave(l) === chave(p));
    }
    // Peça criada pela cotação pode ter o nome escrito de outro jeito: vale o código, se único dos dois lados.
    for (const p of grupos[0].filter(p => !pares.has(p) && p.manual && 'precoDeCotacao' in p && codigoFixo(p))) {
      const lado = ladoNoOrcamento(p);
      const igual = l => codigoFixo(l) === codigoFixo(p);
      if (livres[lado].filter(igual).length === 1 && candidatas.filter(igual).length === 1) parear(p, lado, igual);
    }
    // Peça incluída à mão não veio do orçamento: só troca de lado se o painel a moveu.
    for (const p of grupos.flat().filter(p => !pares.has(p) && (!p.manual || p.fornecimentoManual))) {
      parear(p, ladoNoOrcamento(p) === 'oficina' ? 'associacao' : 'oficina',
        l => normalizarNome(origem(l).nome) === normalizarNome(origem(p).nome) || (!!codigoFixo(p) && codigoFixo(l) === codigoFixo(p)));
    }

    const atualizacoes = [], trocaram = [];
    for (const [p, { linha, lado }] of pares) {
      if (p.status === 'cancelada') continue;
      const campos = {};
      // Só o que mudou no orçamento: preço corrigido à mão fica até o orçamento mudar.
      if ((linha.preco ?? null) !== null && linha.preco !== (p.precoOrcamento ?? null)) {
        // Preço da cotação, ou digitado antes de vir um do PDF, prevalece: só fica anotado o do orçamento.
        const digitado = p.precoDeCotacao || ((p.precoOrcamento ?? null) === null && (p.preco ?? null) !== null);
        Object.assign(campos, !digitado && { preco: linha.preco }, { precoOrcamento: linha.preco });
      }
      if ('corrigido' in linha) {
        delete campos.preco;
        if (linha.corrigido !== (p.preco ?? null)) campos.preco = linha.corrigido;
      }
      if (lado !== ladoNoOrcamento(p)) campos.noOrcamento = lado;
      if (lado === 'associacao' && ladoDe(p) === 'oficina' && !p.fornecimentoManual) campos.fornecimento = lado;
      if (lado === 'oficina' && ladoDe(p) === 'associacao' && !p.manual && !p.mantida && !p.fornecimentoManual) trocaram.push(p.id);
      if (Object.keys(campos).length) atualizacoes.push({ pecaId: p.id, campos });
    }
    return {
      novas: ['associacao', 'oficina'].flatMap(lado => livres[lado].map(l => novaPeca(l, lado))),
      atualizacoes,
      trocaram,
      removidas: candidatas.filter(p => !pares.has(p) && ladoDe(p) === 'oficina' && !p.manual && !p.fornecimentoManual).map(p => p.id),
    };
  }

  // Linhas da conferência, como foram digitadas: {incluir, lida, origem, quantidade, codigo, nome, complemento, preco}.
  // `lida` é a linha do PDF que deu origem; as incluídas à mão não têm.
  function lerConferencia(linhas, lidas) {
    const corrigidos = new Map();
    let invalido = '';
    const pecas = linhas.filter(l => l.incluir).map(({ lida, origem, quantidade, codigo, nome, complemento, preco: digitado }) => {
      const preco = lerReais(digitado);
      if (digitado && preco === null) invalido ||= nome || 'sem nome';
      const peca = { quantidade: Number(quantidade), codigo, nome, complemento };
      if (!origem) return { ...peca, preco, manual: true };
      const doPdf = lida.preco ?? null;
      if (preco !== doPdf) corrigidos.set(lida, preco);
      return { ...peca, orig: origem, preco: doPdf, ...(preco !== doPdf && { corrigido: preco }) };
    });
    return { pecas, invalido, lidas: lidas.map(p => (corrigidos.has(p) ? { ...p, corrigido: corrigidos.get(p) } : p)) };
  }

  // O complemento usa o PDF inteiro; só as peças novas da Associação dependem das linhas marcadas.
  function planejarComplemento(atuais, marcadas, lido, comPdf) {
    const oficina = lido.pecasOficina || [];
    const novas = compararOrcamento(atuais, marcadas, oficina).novas.filter(p => p.fornecimento === 'associacao');
    if (!comPdf) return { novas, atualizacoes: [], removidas: [], trocaram: [] };
    const doPdf = compararOrcamento(atuais, lido.pecas, oficina);
    return { ...doPdf, novas: [...novas, ...doPdf.novas.filter(p => p.fornecimento === 'oficina')] };
  }

  // O que fazer com os arquivos soltos sobre o painel.
  function arquivoSolto(arquivos, podeEditar, janelaAberta) {
    if (!podeEditar || janelaAberta || !arquivos.length) return {};
    if (arquivos.length > 1) return { aviso: 'Solte um PDF por vez.' };
    const [arquivo] = arquivos;
    return arquivo.type === 'application/pdf' || /\.pdf$/i.test(arquivo.name)
      ? { arquivo } : { aviso: 'Só é possível importar o orçamento em PDF.' };
  }

  const api = { lerConferencia, planejarComplemento, arquivoSolto, extrairPaginas, descreverFalha, lerOrcamento, conferirTotais, normalizarNome, marcarDuvidas, compararOrcamento };
  (globalThis.Painel ||= {}).orcamento = api;
  if (typeof module !== 'undefined') module.exports = api;
})();
