// Abertura, identificação, gravação confirmada e atualização periódica.
(function () {
  const P = globalThis.Painel;
  const { dias, estado: eventos, regras, pasta } = P;
  const abas = [];
  const ouvintes = new Set();
  const ctx = { raiz: null, cache: new Map(), eventos: [], estado: eventos.aplicarEventos([]), usuario: null, podeEditar: false };
  let abaAtual = 0, erroPasta = '', ilegiveis = [], assinatura = '', lendo = null, demo = false, memo = new Map();

  function el(tag, atributos = {}, ...filhos) {
    const no = document.createElement(tag);
    for (const [nome, valor] of Object.entries(atributos)) {
      if (valor === null || valor === undefined || valor === false) continue;
      if (typeof valor === 'function' || nome === 'value' || nome === 'checked') no[nome] = valor;
      else no.setAttribute(nome, valor === true ? '' : valor);
    }
    no.append(...filhos.flat(Infinity).filter(f => f !== null && f !== undefined && f !== false));
    return no;
  }

  function icone(tracos) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', width: 16, height: 16, fill: 'none', stroke: 'currentColor',
      'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) svg.setAttribute(k, v);
    const traco = document.createElementNS(ns, 'path');
    traco.setAttribute('d', tracos);
    svg.append(traco);
    return svg;
  }

  // Tema claro por padrão; a escolha fica guardada neste navegador.
  const SOL = 'M12 8a4 4 0 1 0 0 8a4 4 0 0 0 0-8zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4';
  const LUA = 'M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z';
  const temaEscuro = () => document.documentElement.dataset.tema === 'escuro';
  const aplicarTema = escuro => {
    if (escuro) document.documentElement.dataset.tema = 'escuro';
    else delete document.documentElement.dataset.tema;
  };
  try { aplicarTema(localStorage.getItem('painel-tema') === 'escuro'); } catch { /* sem armazenamento */ }

  function botaoTema() {
    const b = el('button', { type: 'button', class: 'tema', 'data-foco': 'tema' });
    const pintar = () => {
      const rotulo = temaEscuro() ? 'Usar tema claro' : 'Usar tema escuro';
      b.title = rotulo;
      b.setAttribute('aria-label', rotulo);
      b.replaceChildren(icone(temaEscuro() ? SOL : LUA));
    };
    b.onclick = () => {
      aplicarTema(!temaEscuro());
      try { localStorage.setItem('painel-tema', temaEscuro() ? 'escuro' : 'claro'); } catch { /* sem armazenamento */ }
      pintar();
    };
    pintar();
    return b;
  }

  document.addEventListener('keydown', () => { document.documentElement.dataset.entrada = 'teclado'; }, true);
  document.addEventListener('pointerdown', () => { delete document.documentElement.dataset.entrada; }, true);

  const botao = (texto, onclick, atributos = {}) => el('button', { type: 'button', ...atributos, onclick }, texto);
  const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

  function dialogo(titulo, atributos = {}) {
    const corpo = el('div', { class: 'corpo' });
    const rodape = el('div', { class: 'rodape' });
    // O nome da janela é o título visível, que pode mudar (ex.: placa do veículo).
    const id = `titulo-${novoId()}`;
    const janela = el('dialog', { 'aria-labelledby': id, ...atributos }, el('h2', { id }, titulo), corpo, rodape);
    janela.addEventListener('close', () => janela.remove());
    document.body.append(janela);
    janela.showModal();
    return { janela, corpo, rodape, fechar: () => janela.close() };
  }

  function avisar(titulo, ...linhas) {
    const d = dialogo(titulo);
    d.corpo.append(...linhas.map(l => el('p', {}, l)));
    d.rodape.append(botao('Entendi', d.fechar, { class: 'principal' }));
    d.rodape.querySelector('button').focus();
  }

  function recusar(erros) {
    const form = [...document.querySelectorAll('dialog[open]')].at(-1)?.querySelector('form');
    if (!form) return avisar('Não foi salvo', ...erros);
    form.querySelector('.erros')?.remove();
    const caixa = el('div', { class: 'erros', role: 'alert', tabindex: '-1' }, el('strong', {}, 'Não foi salvo'),
      el('ul', {}, erros.map(e => el('li', {}, e))));
    // Junto dos botões, que ficam sempre visíveis.
    [...form.querySelectorAll('.rodape')].at(-1).prepend(caixa);
    // O campo recusado é marcado e recebe o foco; sem campo identificado, o foco vai ao resumo.
    const placa = erros.some(e => e.startsWith('Informe uma placa')) && form.elements.placa;
    if (placa) {
      caixa.id = `erros-${novoId()}`;
      placa.setAttribute('aria-invalid', 'true');
      placa.setAttribute('aria-describedby', caixa.id);
    }
    form.addEventListener('input', () => {
      caixa.remove();
      placa?.removeAttribute?.('aria-invalid');
      placa?.removeAttribute?.('aria-describedby');
    }, { once: true });
    (placa || caixa).focus();
  }

  function perguntar(titulo, texto, rotuloSim, rotuloNao = 'Cancelar') {
    return new Promise(resolver => {
      const d = dialogo(titulo);
      let resposta = false;
      d.corpo.append(el('p', {}, texto));
      d.rodape.append(botao(rotuloSim, () => { resposta = true; d.fechar(); }, { class: 'principal' }), botao(rotuloNao, d.fechar));
      d.janela.addEventListener('close', () => resolver(resposta));
      d.rodape.querySelector('button').focus();
    });
  }

  // Botão de sair de uma conferência: se algo foi mudado, confirma antes de jogar fora.
  function botaoDescartar(d, form) {
    let mexeu = false;
    // O que fica em `.opcoes` só muda a visualização.
    const mudou = ev => { if (!ev.target.closest('.opcoes')) mexeu = true; };
    form.addEventListener('input', mudou);
    form.addEventListener('change', mudou);
    const sair = botao('Cancelar', async () => {
      if (!mexeu) return d.fechar();
      const pergunta = perguntar('Descartar a conferência?', 'O que você mudou aqui será perdido. Nada foi gravado.', 'Descartar', 'Continuar conferindo');
      // Um Enter distraído não pode descartar: o foco começa em continuar.
      [...document.querySelectorAll('dialog[open]')].at(-1).querySelector('.rodape button:last-child').focus();
      if (await pergunta) d.fechar();
    });
    form.addEventListener('click', ev => {
      const b = ev.target.closest('button');
      if (b && b !== sair && b.type !== 'submit') mexeu = true;
    });
    return sair;
  }

  function campo(c) {
    const comum = { name: c.nome, required: c.obrigatorio, max: c.max, min: c.min };
    const entrada = c.tipo === 'select'
      ? el('select', comum, c.opcoes.map(([v, r]) => el('option', { value: v }, r)))
      : el(c.tipo === 'textarea' ? 'textarea' : 'input', { ...comum, type: c.tipo === 'textarea' ? null : c.tipo || 'text' });
    entrada.value = c.valor ?? '';
    const lista = c.sugestoes && `sugestoes-${c.nome}`;
    if (lista) entrada.setAttribute('list', lista);
    return el('label', { class: 'campo' }, el('span', {}, c.rotulo), entrada,
      lista && el('datalist', { id: lista }, c.sugestoes.map(v => el('option', { value: v }))));
  }

  // Formulário em diálogo. Só fecha se aoEnviar devolver true, para não perder o que foi digitado.
  // `intro` diz o que vai acontecer; o botão com o nome de quem grava já é a confirmação.
  function formulario(titulo, campos, aoEnviar, { rotulo = 'Continuar', aoMudar, intro, perigo } = {}) {
    const d = dialogo(titulo);
    const form = el('form', {}, intro && el('p', { class: 'intro' }, intro), campos.map(campo));
    const valores = () => Object.fromEntries(campos.map(c => [c.nome, form.elements[c.nome].value.trim()]));
    form.onsubmit = async ev => {
      ev.preventDefault();
      if (await aoEnviar(valores())) d.fechar();
    };
    if (aoMudar) form.oninput = ev => aoMudar(ev.target.name, valores(), (n, v) => { form.elements[n].value = v; });
    form.append(el('div', { class: 'rodape' }, el('button', { type: 'submit', class: perigo ? 'perigo' : 'principal' }, rotulo),
      botao(perigo ? 'Voltar' : 'Cancelar', d.fechar)));
    d.corpo.append(form);
    form.querySelector('input, select, textarea')?.focus();
  }

  const locais = () => Object.values(ctx.estado.feriados).filter(f => f.ativo).map(f => f.data);
  const contexto = () => ({ ...ctx, hoje: dias.hojeISO(), locais: locais() });

  function atualizar() {
    lendo ||= (async () => {
      let mudou = false;
      try {
        const lido = await pasta.lerEventos(ctx.raiz, ctx.cache, memo);
        mudou = lido.mudou;
        if (!demo && mudou) pasta.guardarMemo(ctx.cache);
        ctx.eventos = lido.eventos;
        ilegiveis = lido.ilegiveis;
        ctx.estado = eventos.aplicarEventos(ctx.eventos);
        erroPasta = '';
      } catch {
        erroPasta = 'Não foi possível ler a pasta. Os dados na tela podem estar desatualizados.';
      } finally { lendo = null; }
      const nova = JSON.stringify([ctx.eventos.length, ilegiveis, erroPasta, dias.hojeISO()]);
      // Um arquivo substituído pode ter a mesma quantidade de registros.
      if (mudou || nova !== assinatura) { assinatura = nova; desenhar(); }
    })();
    return lendo;
  }

  const novoId = () => (globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`);

  async function gravarAlteracao(tipo, dados, { motivo, resumo, antesDeGravar, confirmado, verbo = 'Confirmar' } = {}) {
    if (!ctx.podeEditar) return false;
    const conferir = async () => {
      await atualizar();
      if (erroPasta) { recusar([erroPasta]); return false; }
      const erros = regras.validarAcao(ctx.estado, tipo, dados, motivo, dias.hojeISO());
      if (erros.length) { recusar(erros); return false; }
      return true;
    };
    if (!await conferir()) return false;
    // Quem já confirmou no próprio formulário não é perguntado de novo.
    if (!confirmado) {
      // Enquanto a pessoa decide, nada está em andamento.
      document.querySelector('.aviso-flutuante.andamento')?.remove();
      if (!await perguntar('Confirmar alteração', resumo, `${verbo} como ${ctx.usuario}`)) return false;
      // Outra pessoa pode ter alterado enquanto a confirmação estava aberta.
      if (!await conferir()) return false;
    }
    indicar('Salvando…');
    const quando = new Date().toISOString();
    const evento = { v: 1, id: novoId(), quando, ordem: eventos.proximaOrdem(ctx.eventos, quando), usuario: ctx.usuario, tipo, dados,
      antes: regras.capturarAntes(ctx.estado, tipo, dados), ...(motivo ? { motivo } : {}) };
    const { situacao, erro } = await pasta.tentarGravar(async () => {
      if (antesDeGravar) await antesDeGravar();
      await pasta.gravarEvento(ctx.raiz, evento, pasta.codigoComputador(), new Date(), ctx.cache);
    }, async () => {
      await reler();
      return ctx.eventos.some(e => e?.id === evento.id);
    });
    if (situacao === 'falhou') {
      recusar(['A gravação na pasta falhou. Nada foi alterado.', erro.message]);
      return false;
    }
    if (situacao === 'naoConfirmada') {
      avisar('Gravação não confirmada', erro.message);
      return false;
    }
    await reler();
    // Depois que o formulário que chamou a gravação se fechar.
    setTimeout(() => {
      if (document.activeElement === document.body) focar(ultimoFoco);
      sucesso('Alteração salva.');
    });
    return true;
  }

  async function reler() {
    await lendo; // uma leitura iniciada antes da gravação não mostraria a alteração
    assinatura = '';
    await atualizar();
  }

  // Mostra que há trabalho em curso e trava o envio dos formulários abertos.
  function indicar(texto) {
    document.body.classList.add('gravando');
    for (const b of document.querySelectorAll('dialog button[type="submit"]')) {
      b.dataset.rotulo ||= b.textContent;
      b.textContent = texto;
      b.disabled = true;
    }
    mensagem(texto);
  }
  function liberar() {
    document.body.classList.remove('gravando');
    for (const b of document.querySelectorAll('dialog button[type="submit"][data-rotulo]')) {
      b.textContent = b.dataset.rotulo;
      b.disabled = false;
      delete b.dataset.rotulo;
    }
    document.querySelector('.aviso-flutuante.andamento')?.remove();
  }
  const salvar = regras.semRepetir(async (...args) => {
    indicar('Aguarde…');
    try { return await gravarAlteracao(...args); } finally { liberar(); }
  });

  // O quadro é redesenhado a cada alteração: guarda onde o teclado estava para devolver o foco.
  let ultimoFoco = '';
  document.addEventListener('focusin', ev => {
    if (ev.target.dataset?.foco && ev.target.closest('#app')) ultimoFoco = ev.target.dataset.foco;
  });
  const focar = chave => chave && document.querySelector(`#app [data-foco="${CSS.escape(chave)}"]`)?.focus();

  // Dentro do diálogo aberto, se houver: fora dele o aviso ficaria escondido atrás do fundo.
  function mensagem(texto, classe = 'andamento') {
    document.querySelector('.aviso-flutuante')?.remove();
    const aviso = el('p', { class: `aviso-flutuante ${classe}`, role: 'status' });
    ([...document.querySelectorAll('dialog[open]')].at(-1) || document.body).append(aviso);
    setTimeout(() => { aviso.textContent = texto; }, 50); // a região precisa existir antes do texto para ser lida
    return aviso;
  }
  function sucesso(texto) {
    const aviso = mensagem(texto, 'feito');
    setTimeout(() => aviso.classList.add('saindo'), 3880);
    setTimeout(() => aviso.remove(), 4000);
  }

  // Monta e baixa uma planilha com a situação atual; não grava nada na pasta.
  // `montar` devolve { nome, planilha } ou null quando não há o que gerar.
  function baixarPlanilha(montar) {
    try {
      const pronto = montar(contexto());
      if (!pronto) return;
      const url = URL.createObjectURL(new Blob([P.xlsx.gerar(pronto.planilha)],
        { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
      el('a', { href: url, download: pronto.nome }).click();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      sucesso(`Relatório gerado: ${pronto.nome}`);
    } catch (erro) {
      avisar('Não foi possível gerar o relatório', erro.message);
    }
  }

  // Região para leitor de tela que permanece na página: recriada, ela não seria anunciada.
  function anunciar(texto, onde = document.body) {
    let regiao = onde.querySelector(':scope > .so-leitor');
    if (!regiao) {
      regiao = el('p', { class: 'so-leitor', role: 'status' });
      onde.append(regiao);
    }
    setTimeout(() => { if (regiao.textContent !== texto) regiao.textContent = texto; }, 50);
  }

  // Cabeçalho de coluna que ordena ao clicar. direcao: 1 crescente, -1 decrescente, 0 sem ordem.
  const ORDEM = { cresce: 'M12 19V5M6 11l6-6 6 6', decresce: 'M12 5v14M6 13l6 6 6-6', ordenavel: 'M8 9l4-4 4 4M8 15l4 4 4-4' };
  const cabecalhoOrdenavel = (rotulo, direcao, aoClicar, foco) => el('th', { scope: 'col', role: 'columnheader',
    'aria-sort': direcao === 1 ? 'ascending' : direcao === -1 ? 'descending' : 'none' },
  el('button', { type: 'button', class: 'ordenar', title: `Ordenar por ${rotulo}`, 'data-foco': foco, onclick: aoClicar },
    rotulo, icone(direcao === 1 ? ORDEM.cresce : direcao === -1 ? ORDEM.decresce : ORDEM.ordenavel)));

  const registrarAba = (nome, desenharAba) => abas.push({ nome, desenharAba });
  const aoMudar = fn => { ouvintes.add(fn); return () => ouvintes.delete(fn); };

  function desenhar() {
    if (!ctx.usuario && ctx.podeEditar) return;
    const raiz = document.getElementById('app');
    if (!raiz.dataset.aberto) return;
    const foco = document.activeElement?.dataset?.foco;
    const cursor = document.activeElement?.selectionStart;
    const avisos = [erroPasta,
      ilegiveis.length && `${plural(ilegiveis.length, 'registro ainda não pôde ser lido', 'registros ainda não puderam ser lidos')}. O painel tentará de novo.`,
      ...new Set(ctx.estado.avisos), demo && 'Modo demonstração: dados fictícios, nada é gravado.'].filter(Boolean);
    const principal = el('main', {});
    raiz.replaceChildren(
      el('header', {},
        el('div', { class: 'marca' }, logo(), el('h1', {}, 'Entrega de peças')),
        el('nav', { 'aria-label': 'Abas' }, abas.map((a, i) => botao(a.nome, () => { abaAtual = i; desenhar(); },
          { 'aria-current': i === abaAtual ? 'page' : null }))),
        el('div', { class: 'usuario' }, ctx.podeEditar ? ['Usuário: ', el('strong', {}, ctx.usuario)] : el('strong', {}, 'Somente observação'),
          botao('Trocar', identificar, { class: 'discreto' }), botaoTema())),
      avisos.length ? el('div', { class: 'avisos' }, avisos.map(a => el('p', {}, a))) : '',
      principal);
    anunciar(avisos.join(' '));
    // A aba pode colocar suas ferramentas no cabeçalho.
    abas[abaAtual].desenharAba(principal, raiz.querySelector('header'));
    raiz.querySelectorAll('nav button').forEach((b, i) => { b.dataset.foco = `aba-${i}`; });
    if (foco) {
      const alvo = raiz.querySelector(`[data-foco="${CSS.escape(foco)}"]`);
      alvo?.focus();
      if (cursor !== undefined && cursor !== null && alvo?.setSelectionRange) alvo.setSelectionRange(cursor, cursor);
    }
    for (const fn of ouvintes) fn();
  }

  const logo = () => el('img', { class: 'logo', src: 'app/marca/logo-branca.png', alt: 'Braga Proteção Veicular', width: 155, height: 30 });

  function tela(...filhos) {
    const raiz = document.getElementById('app');
    delete raiz.dataset.aberto;
    raiz.replaceChildren(el('div', { class: 'faixa-marca' }, logo(), botaoTema()), el('main', { class: 'entrada' }, el('h1', {}, 'Entrega de peças'), filhos));
  }

  function identificar() {
    const conhecidos = [...new Set(ctx.eventos.map(e => e?.usuario).filter(Boolean))].sort((a, b) => a.localeCompare(b));
    let anterior = '';
    try { anterior = localStorage.getItem('painel-usuario') || ''; } catch { /* sem armazenamento */ }
    const entrada = el('input', { name: 'nome', list: 'nomes', maxlength: 40, value: anterior, required: true, autocomplete: 'off' });
    const abrir = () => { document.getElementById('app').dataset.aberto = '1'; desenhar(); };
    const observar = () => { ctx.usuario = null; ctx.podeEditar = false; abrir(); };
    const form = el('form', {
      onsubmit: async ev => {
        ev.preventDefault();
        const nome = entrada.value.trim();
        if (!nome) return;
        if (!await pasta.podeGravar(ctx.raiz)) {
          observar();
          avisar('Somente observação', 'Esta pasta não permite gravação para o seu usuário.');
          return;
        }
        ctx.usuario = nome;
        ctx.podeEditar = true;
        try { localStorage.setItem('painel-usuario', nome); } catch { /* sem armazenamento */ }
        abrir();
      },
    },
    el('label', { class: 'campo' }, el('span', {}, 'Seu nome'), entrada),
    el('datalist', { id: 'nomes' }, conhecidos.map(n => el('option', { value: n }))),
    el('div', { class: 'rodape' }, el('button', { type: 'submit', class: 'principal' }, 'Entrar para editar'), botao('Somente observar', observar)));
    tela(el('p', {}, 'Identifique-se. Seu nome fica registrado em cada alteração.'), form);
    entrada.focus();
  }

  async function usarPasta(raiz) {
    await pasta.validar(raiz);
    ctx.raiz = raiz;
    ctx.cache = new Map();
    if (!demo) memo = await pasta.carregarMemo();
    await atualizar();
    if (erroPasta) throw new Error(erroPasta);
    if (!demo) await pasta.lembrar(raiz);
    identificar();
    setInterval(atualizar, 30000);
    window.addEventListener('focus', atualizar);
  }

  async function telaPasta(mensagem) {
    const guardada = await pasta.lembrada();
    const tentar = obter => async () => {
      try { await usarPasta(await obter()); }
      catch (erro) {
        telaPasta(erro.name === 'AbortError' ? 'Nenhuma pasta foi aberta.' : erro.message);
      }
    };
    const reabrir = async () => {
      // A permissão só pode ser pedida a partir de um clique.
      if (await guardada.requestPermission({ mode: 'readwrite' }) !== 'granted'
        && await guardada.requestPermission({ mode: 'read' }) !== 'granted') throw new Error('Permissão não concedida.');
      return guardada;
    };
    tela(
      el('p', {}, 'Escolha a pasta do servidor onde está este painel.'),
      mensagem && el('p', { class: 'erro', role: 'alert' }, mensagem),
      el('div', { class: 'rodape' },
        guardada && botao(`Continuar na pasta “${guardada.name}”`, tentar(reabrir), { class: 'principal' }),
        botao('Escolher a pasta', tentar(() => pasta.escolher('readwrite')), { class: guardada ? null : 'principal' }),
        botao('Abrir só para observar', tentar(() => pasta.escolher('read')))));
  }

  async function iniciar() {
    demo = new URLSearchParams(location.search).has('demo');
    if (demo) return usarPasta(P.demo.criar());
    if (!window.showDirectoryPicker) return tela(el('p', { class: 'erro', role: 'alert' }, 'Abra este painel no Microsoft Edge ou no Google Chrome.'));
    return telaPasta();
  }

  P.app = { cabecalhoOrdenavel, baixarPlanilha, botaoDescartar, el, icone, botao, plural, dialogo, avisar, perguntar, formulario, contexto, salvar, anunciar, registrarAba, aoMudar, novoId, iniciar };
})();
