// Importação do orçamento em PDF e cadastro manual, sempre passando pela conferência.
(function () {
  const P = globalThis.Painel;
  const { app, dinheiro, orcamento, pasta } = P;
  const { el, botao, plural } = app;

  const chave = v => String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

  // Carregado só na primeira importação: quem apenas observa não precisa dos 1,5 MB.
  let biblioteca = null;
  const script = src => new Promise((resolver, rejeitar) => {
    document.head.append(el('script', { src, onload: resolver, onerror: () => rejeitar(new Error(src)) }));
  });
  const carregarLeitor = () => (biblioteca ||= script('app/vendor/pdf.min.js')
    .then(() => script('app/vendor/pdf.worker.min.js'))
    .catch(erro => { biblioteca = null; throw erro; }));

  function pdf() {
    const entrada = el('input', { type: 'file', accept: 'application/pdf,.pdf' });
    entrada.onchange = () => ler(entrada.files[0]);
    entrada.click();
  }

  // Um orçamento por vez: soltar outro durante a leitura não abre duas conferências.
  const ler = P.regras.semRepetir(async arquivo => {
      if (!arquivo) return;
      try { await carregarLeitor(); }
      catch {
        app.avisar('Leitor de PDF indisponível', 'Não foi possível carregar o leitor. Confira se a pasta app\\vendor está completa.');
        return;
      }
      // Só aparece se demorar, para não piscar em leituras rápidas.
      let espera = null;
      const aguarde = setTimeout(() => { espera = app.dialogo('Lendo o orçamento…'); }, 200);
      const pronto = () => { clearTimeout(aguarde); espera?.fechar(); };
      try {
        const bytes = new Uint8Array(await arquivo.arrayBuffer());
        const paginas = await orcamento.extrairPaginas(globalThis.pdfjsLib, bytes);
        // A cotação de peças tem leitura e conferência próprias.
        if (P.cotacao.ehCotacao(paginas)) {
          pronto();
          await P.cotacaoTela.importar(paginas, bytes);
          return;
        }
        const lido = orcamento.lerOrcamento(paginas);
        pronto();
        conferir({ ...lido, pecas: orcamento.marcarDuvidas(lido.pecas) }, bytes);
        if (!lido.pecas.length) {
          app.avisar('Nenhuma peça encontrada', 'O orçamento não tem peças de troca (T) fornecidas pela Associação. Confira no PDF antes de incluir manualmente.');
        }
      } catch (erro) {
        console.warn(erro);
        pronto();
        conferir({ pecas: [] }, null);
        const falha = orcamento.descreverFalha(erro);
        app.avisar(falha.titulo, falha.motivo, 'Se for o caso, preencha os dados manualmente.', `Informe ao suporte: ${falha.detalhe}`);
      }
  });

  // Arrastar e soltar. O navegador nunca pode abrir o arquivo no lugar do painel.
  const comArquivos = ev => [...(ev.dataTransfer?.types || [])].includes('Files');
  const janelaAberta = () => !!document.querySelector('dialog[open]');
  // Nas telas de entrada ninguém está identificado, mesmo que a permissão anterior continue.
  const podeImportar = () => app.contexto().podeEditar && !!document.getElementById('app').dataset.aberto;
  let alvo = null;
  const esconder = () => { alvo?.remove(); alvo = null; };
  document.addEventListener('dragover', ev => {
    if (!comArquivos(ev)) return;
    ev.preventDefault();
    const aceita = podeImportar() && !janelaAberta();
    ev.dataTransfer.dropEffect = aceita ? 'copy' : 'none';
    if (aceita && !alvo) document.body.append(alvo = el('div', { class: 'soltar', role: 'status' }, el('p', {}, 'Solte o PDF aqui')));
  });
  // Sem destino relacionado, o arquivo saiu da janela.
  document.addEventListener('dragleave', ev => { if (!ev.relatedTarget) esconder(); });
  document.addEventListener('dragend', esconder);
  document.addEventListener('drop', ev => {
    if (!comArquivos(ev)) return;
    ev.preventDefault();
    esconder();
    const { arquivo, aviso } = orcamento.arquivoSolto([...ev.dataTransfer.files], podeImportar(), janelaAberta());
    if (aviso) app.avisar('Arquivo não importado', aviso);
    else ler(arquivo);
  });

  const manual = () => conferir({ pecas: [] }, null);

  function conferir(lido, bytes) {
    const c = app.contexto();
    const oficinas = Object.values(c.estado.oficinas).filter(o => o.ativa).sort((a, b) => a.nome.localeCompare(b.nome));
    if (!oficinas.length) app.avisar('Cadastre uma oficina', 'Para incluir um veículo é preciso ter ao menos uma oficina ativa. Use a aba Oficinas.');
    const d = app.dialogo(bytes ? 'Conferir orçamento' : 'Novo veículo', { class: 'largo importar' });
    d.janela.addEventListener('cancel', ev => ev.preventDefault()); // Esc não descarta a conferência

    const texto = (nome, rotulo, valor) => el('label', { class: 'campo' }, el('span', {}, rotulo),
      el('input', { name: nome, value: valor || '', required: true }));
    const selecao = (nome, rotulo, opcoes) => el('label', { class: 'campo' }, el('span', {}, rotulo),
      el('select', { name: nome, required: true }, el('option', { value: '' }, 'Escolha…'), opcoes.map(([v, r]) => el('option', { value: v }, r))));

    const linhas = el('tbody', {});
    const somas = el('div', { class: 'totais', 'aria-live': 'polite' });
    const daOficina = (lido.pecasOficina || []).map(p => ({ ...p, fornecimento: 'oficina' }));
    const somar = () => {
      const marcadas = [...linhas.rows].filter(l => l.querySelector('[data-campo=incluir]').checked)
        .map(l => ({ quantidade: Number(l.querySelector('[data-campo=quantidade]').value),
          preco: dinheiro.lerReais(l.querySelector('[data-campo=preco]').value) }));
      const t = dinheiro.totais([...marcadas, ...daOficina]);
      somas.replaceChildren(...[['Total Associação', t.associacao], ['Total Oficina', t.oficina], ['Total', t.total]]
        .map(([r, v]) => el('span', {}, `${r}: `, el('strong', {}, dinheiro.formatar(v)))),
      ...(t.semPreco ? [el('small', {}, `${plural(t.semPreco, 'peça sem preço', 'peças sem preço')} fora da soma`)] : []));
    };
    const incluirLinha = (p = { quantidade: 1 }, doPdf = false) => {
      const duvidas = p.duvidas || [];
      const entrada = (nome, rotulo, valor, extra = {}) => el('input', { 'data-campo': nome, 'aria-label': rotulo, value: valor ?? '', ...extra });
      const linha = el('tr', { class: duvidas.length ? 'duvida' : null },
        el('td', {}, el('label', { class: 'marca' }, el('input', { type: 'checkbox', 'data-campo': 'incluir', 'aria-label': 'Incluir peça', checked: true }))),
        el('td', { 'data-rotulo': 'Qtd.' }, entrada('quantidade', 'Quantidade', p.quantidade, { type: 'number', min: 1 })),
        el('td', { 'data-rotulo': 'Código' }, entrada('codigo', 'Código', p.codigo)),
        el('td', { 'data-rotulo': 'Peça', class: 'nome' }, entrada('nome', 'Nome da peça', p.nome, { size: 34 })),
        el('td', { 'data-rotulo': 'Complemento' }, entrada('complemento', 'Complemento', p.complemento, { size: 24 })),
        el('td', { 'data-rotulo': 'Preço unit.' }, entrada('preco', 'Preço unitário', dinheiro.formatar(p.preco), { size: 12, inputmode: 'decimal' })),
        el('td', {}, duvidas.length ? el('span', { class: 'selo atencao' }, `Conferir: ${duvidas.join(', ').toLowerCase()}`) : ''),
        el('td', {}, botao('Remover', () => { linha.remove(); somar(); }, { class: 'discreto destrutivo' })));
      // Guarda como veio no PDF, para reconhecer a peça depois de corrigida.
      linha.origem = doPdf ? { codigo: p.codigo || '', nome: p.nome || '' } : null;
      linha.lida = doPdf ? p : null;
      linhas.append(linha);
    };
    lido.pecas.forEach(p => incluirLinha(p, !!bytes));
    if (!bytes && !lido.pecas.length) incluirLinha();
    const nomes = { associacao: 'Associação', oficina: 'Oficina' };
    const divergencias = bytes && lido.totais ? orcamento.conferirTotais(lido) : [];

    const comDuvida = lido.pecas.filter(p => p.duvidas?.length).length;
    const soDuvidas = el('input', { type: 'checkbox' });
    soDuvidas.onchange = () => { for (const l of linhas.rows) l.hidden = soDuvidas.checked && !l.classList.contains('duvida'); };
    const form = el('form', {},
      el('div', { class: 'campos' },
        texto('placa', 'Placa', lido.placa), texto('sinistro', 'Número do sinistro', lido.sinistro),
        texto('modelo', 'Modelo do veículo', lido.modelo),
        selecao('tipo', 'Tipo de veículo', Object.entries(P.quadro.TIPOS)),
        selecao('oficinaId', 'Oficina', oficinas.map(o => [o.id, o.nome]))),
      bytes && el('p', {}, `${plural(lido.pecas.length, 'peça encontrada', 'peças encontradas')}.`,
        comDuvida ? ` ${plural(comDuvida, 'pede', 'pedem')} conferência (linhas destacadas). Desmarque o que não for pedir.` : ''),
      divergencias.length ? el('div', { class: 'alerta', role: 'alert' }, el('strong', {}, 'Confira os preços no PDF'),
        divergencias.map(t => el('p', {}, `${nomes[t.fornecimento]}: ${t.documento === null
          ? `o total de peças não foi encontrado no documento, então a soma lida (${dinheiro.formatar(t.lido)}) não foi conferida.`
          : `a soma lida (${dinheiro.formatar(t.lido)}) não confere com o documento (${dinheiro.formatar(t.documento)}).`}`))) : null,
      comDuvida ? el('div', { class: 'opcoes' }, el('label', {}, soDuvidas, ` Mostrar só as que pedem conferência (${comDuvida})`)) : null,
      el('div', { class: 'rolagem' }, el('table', {},
        el('thead', {}, el('tr', {}, ['Incluir', 'Qtd.', 'Código', 'Peça', 'Complemento', 'Preço unit.', 'Atenção', ''].map(t => el('th', { scope: 'col' }, t)))), linhas)),
      el('div', { class: 'rodape' }, botao('+ Adicionar peça', () => { incluirLinha(); somar(); })),
      somas,
      lido.pecasOficina?.length ? P.detalhe.listaOficina(lido.pecasOficina, lido.pecas) : null,
      el('div', { class: 'rodape' }, el('button', { type: 'submit', class: 'principal' }, 'Salvar')));
    form.lastElementChild.append(app.botaoDescartar(d, form));

    form.onsubmit = async ev => {
      ev.preventDefault();
      const v = nome => form.elements[nome].value.trim();
      const veiculo = { placa: v('placa').toUpperCase().replace(/\s/g, ''), sinistro: v('sinistro'), modelo: v('modelo'),
        tipo: v('tipo'), oficinaId: v('oficinaId') };
      const digitadas = [...linhas.rows].map(l => {
        const de = nome => l.querySelector(`[data-campo=${nome}]`).value.trim();
        return { incluir: l.querySelector('[data-campo=incluir]').checked, lida: l.lida, origem: l.origem,
          ...Object.fromEntries(['quantidade', 'codigo', 'nome', 'complemento', 'preco'].map(n => [n, de(n)])) };
      });
      const { pecas, lidas, invalido } = orcamento.lerConferencia(digitadas, lido.pecas);
      if (invalido) return app.avisar('Preço não reconhecido', `Corrija o preço de “${invalido}”, por exemplo 1.234,56, ou deixe em branco.`);
      if (await gravar(veiculo, comId(pecas), bytes, { ...lido, pecas: lidas })) d.fechar();
    };
    // Campo inválido em linha escondida pelo filtro volta a aparecer; senão o envio travaria em silêncio.
    form.addEventListener('invalid', ev => { const linha = ev.target.closest('tr'); if (linha) linha.hidden = false; }, true);
    form.addEventListener('input', somar);
    somar();
    d.corpo.append(form);
    form.elements.placa.focus();
  }

  // O PDF é gravado só depois da confirmação e antes do registro; se falhar, nada é registrado.
  const guardarPdf = (nome, bytes) => bytes && (() => pasta.gravarPdf(app.contexto().raiz, nome, bytes));

  function complementar(estado, existente, pecas, bytes, lido) {
    const atuais = Object.values(estado.pecas).filter(p => p.veiculoId === existente.id);
    const plano = orcamento.planejarComplemento(atuais, pecas, lido, !!bytes);
    const { atualizacoes, removidas, trocaram } = plano;
    const novas = comId(plano.novas);
    const alertaMudou = bytes && atuais.some(p => !!p.agoraOficina !== trocaram.includes(p.id));
    // Lista antiga, só de consulta: no primeiro complemento ela vira peças.
    const converte = bytes && !!existente.pecasOficina?.length;
    if (!novas.length && !atualizacoes.length && !removidas.length && !alertaMudou && !converte) {
      app.avisar('Sinistro já cadastrado', `O veículo ${existente.placa} já está atualizado com esse orçamento. Nada foi gravado.`);
      return false;
    }
    const nome = id => estado.pecas[id].nome;
    const precos = atualizacoes.filter(a => 'preco' in a.campos).map(a =>
      `${nome(a.pecaId)} ${dinheiro.formatar(estado.pecas[a.pecaId].preco) || 'sem preço'} → ${dinheiro.formatar(a.campos.preco) || 'sem preço'}`);
    const mantidos = atualizacoes.filter(a => 'precoOrcamento' in a.campos && !('preco' in a.campos)
      && estado.pecas[a.pecaId].preco !== a.campos.precoOrcamento).map(a => nome(a.pecaId));
    const daAssociacao = novas.filter(p => p.fornecimento !== 'oficina').map(p => p.nome);
    const daOficina = novas.filter(p => p.fornecimento === 'oficina').map(p => p.nome);
    const voltam = atualizacoes.filter(a => a.campos.fornecimento === 'associacao').map(a => nome(a.pecaId));
    const partes = [`O sinistro ${existente.sinistro} já está cadastrado para a placa ${existente.placa}.`,
      daAssociacao.length ? `${plural(daAssociacao.length, 'peça nova será adicionada', 'peças novas serão adicionadas')}: ${daAssociacao.join(', ')}.`
        : 'Nenhuma peça nova da Associação.',
      daOficina.length && `Entram como peças da oficina, somente consulta: ${daOficina.join(', ')}.`,
      mantidos.length && `Preços da cotação ou digitados no painel são mantidos: ${mantidos.join(', ')}.`,
      precos.length && `Preços alterados: ${precos.join('; ')}.`,
      voltam.length && `Passam a ser acompanhadas pela Associação: ${voltam.join(', ')}.`,
      removidas.length && `Saem das peças da oficina: ${removidas.map(nome).join(', ')}.`,
      trocaram.length && `ATENÇÃO: ${trocaram.map(nome).join(', ')} ${trocaram.length === 1 ? 'passou' : 'passaram'} a constar como `
        + 'fornecida pela oficina. O painel continua cobrando o prazo até você escolher “Passar para Oficina” ou “Manter na Associação”.',
      'Os dados do veículo não mudam.'];
    const dados = { veiculoId: existente.id, pecas: novas, base: atuais.map(p => p.id),
      ...(bytes ? { pecasOficina: [], trocaram, atualizacoes, removidas } : {}) };
    return app.salvar('orcamento.complementar', dados,
      { resumo: partes.filter(Boolean).join(' '), antesDeGravar: guardarPdf(`${existente.id}-${Date.now()}`, bytes) });
  }

  const comId = pecas => pecas.map(p => ({ ...p, id: p.id || app.novoId() }));

  async function gravar(veiculo, pecas, bytes, lido) {
    const { estado } = app.contexto();
    const doSinistro = Object.values(estado.veiculos).filter(v => chave(v.sinistro) === chave(veiculo.sinistro));
    // Um sinistro pode ter dois carros (associado e terceiro): só a mesma placa é o mesmo veículo.
    const existente = doSinistro.find(v => chave(v.placa) === chave(veiculo.placa));

    if (existente) return complementar(estado, existente, pecas, bytes, lido);

    const id = app.novoId();
    const aviso = doSinistro.length
      ? ` Atenção: o sinistro ${veiculo.sinistro} já tem outro veículo (${doSinistro.map(v => v.placa).join(', ')}).` : '';
    const todas = comId(orcamento.compararOrcamento([], pecas, lido.pecasOficina || []).novas);
    const daOficina = todas.length - pecas.length;
    const oculto = daOficina && !pecas.length
      ? ' Sem peças da Associação, o veículo não aparece no quadro: procure pela placa ou pelo sinistro.' : '';
    return app.salvar('veiculo.criar', { veiculo: { id, ...veiculo, pdf: bytes ? `orcamentos/${id}.pdf` : null, pecasOficina: [] }, pecas: todas },
      { resumo: `Cadastrar o veículo ${veiculo.placa} com ${plural(pecas.length, 'peça', 'peças')}${daOficina ? ` e ${daOficina} da oficina` : ''}.${oculto}${aviso}`,
        antesDeGravar: guardarPdf(id, bytes) });
  }

  P.importar = { pdf, manual, conferir };
})();
