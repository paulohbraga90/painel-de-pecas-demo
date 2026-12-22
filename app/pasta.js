// Acesso à pasta compartilhada (File System Access API). Nenhum evento é apagado; só o arquivo
// mensal do próprio computador é regravado, acrescentando eventos.
(function () {
  const EVENTOS = 'alteracoes';

  const escolher = modo => globalThis.showDirectoryPicker({ mode: modo });

  function banco(modo, acao) {
    return new Promise((resolver, rejeitar) => {
      const abrir = indexedDB.open('demo-painel-pecas', 1);
      abrir.onupgradeneeded = () => abrir.result.createObjectStore('pasta');
      abrir.onerror = () => rejeitar(abrir.error);
      abrir.onsuccess = () => {
        const transacao = abrir.result.transaction('pasta', modo);
        const pedido = acao(transacao.objectStore('pasta'));
        transacao.oncomplete = () => resolver(pedido.result);
        transacao.onerror = () => rejeitar(transacao.error);
      };
    });
  }
  // A chave inclui o endereço do painel: uma cópia em outra pasta não herda a pasta lembrada.
  const chave = () => globalThis.location.pathname;
  const lembrar = raiz => banco('readwrite', s => s.put(raiz, chave())).catch(() => {});
  const lembrada = () => banco('readonly', s => s.get(chave())).then(r => r || null).catch(() => null);

  const chaveMemo = () => `memo:${globalThis.location.pathname}`;
  const carregarMemo = () => banco('readonly', s => s.get(chaveMemo())).then(m => m || new Map()).catch(() => new Map());
  const guardarMemo = cache => banco('readwrite', s => s.put(cache, chaveMemo())).catch(() => {});

  async function validar(raiz) {
    try { await raiz.getFileHandle('painel.html'); }
    catch { throw new Error('Esta pasta não contém o painel.html. Escolha a pasta do servidor onde o painel está.'); }
  }

  // A troca do conteúdo só acontece no close(): uma falha antes disso mantém o que havia.
  async function sobrescrever(arquivo, conteudo) {
    const escrita = await arquivo.createWritable();
    try {
      await escrita.write(conteudo);
      await escrita.close();
    } catch (erro) {
      await escrita.abort().catch(() => {});
      throw erro;
    }
  }
  // O arquivo vazio nunca chegou a ter registro; se ficasse, só atrapalharia.
  async function removerSeVazio(dir, arquivo, nome) {
    if (await arquivo.getFile().then(f => f.size === 0, () => false)) await dir.removeEntry(nome).catch(() => {});
  }

  async function escrever(raiz, subpasta, nome, conteudo) {
    const dir = await raiz.getDirectoryHandle(subpasta, { create: true });
    const arquivo = await dir.getFileHandle(nome, { create: true });
    try { await sobrescrever(arquivo, conteudo); }
    catch (erro) {
      await removerSeVazio(dir, arquivo, nome);
      throw erro;
    }
    return dir;
  }

  async function podeGravar(raiz) {
    const nome = `.teste-${Math.random().toString(36).slice(2, 10)}`;
    try {
      const dir = await escrever(raiz, EVENTOS, nome, 'teste');
      await dir.removeEntry(nome);
      return true;
    } catch { return false; }
  }

  const simples = v => String(v).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
  const nomeArquivo = e => `${e.quando.replace(/[-:.]/g, '')}_${simples(e.usuario) || 'usuario'}_${simples(e.id)}.json`;

  const dois = n => String(n).padStart(2, '0');
  // Um arquivo por pessoa, computador e mês: cada computador só regrava o próprio.
  const nomeArquivoMensal = (usuario, computador, data) =>
    `${data.getFullYear()}-${dois(data.getMonth() + 1)}_${simples(usuario) || 'usuario'}_${computador}.json`;

  let codigoSemArmazenamento = '';
  function codigoComputador(armazenamento) {
    const sortear = () => Math.floor(Math.random() * 65536).toString(16).padStart(4, '0');
    try {
      const onde = armazenamento || globalThis.localStorage;
      let codigo = onde.getItem('painel-computador');
      if (!/^[0-9a-f]{4}$/.test(codigo || '')) {
        codigo = sortear();
        onde.setItem('painel-computador', codigo);
      }
      return codigo;
    } catch { return (codigoSemArmazenamento ||= sortear()); }
  }

  // Conteúdo de um arquivo mensal; null quando não dá para confiar nele.
  function eventosDoMes(texto) {
    try {
      const lido = JSON.parse(texto);
      return lido?.v === 2 && Array.isArray(lido.eventos) ? lido.eventos : null;
    } catch { return null; }
  }

  // Uma gravação por vez, inclusive entre abas do mesmo navegador.
  let fila = Promise.resolve();
  function comTrava(acao) {
    if (globalThis.navigator?.locks) return globalThis.navigator.locks.request('painel-gravacao', acao);
    const vez = fila.then(acao);
    fila = vez.catch(() => {});
    return vez;
  }

  // cache: o que este painel já leu, para não recriar um mês que ficou vazio ou sumiu.
  const gravarEvento = (raiz, evento, computador, agora = new Date(), cache = new Map()) => comTrava(async () => {
    const dir = await raiz.getDirectoryHandle(EVENTOS, { create: true });
    const nome = nomeArquivoMensal(evento.usuario, computador, agora);
    const existente = await dir.getFileHandle(nome).catch(erro => { if (erro.name === 'NotFoundError') return null; throw erro; });
    const texto = existente ? await (await existente.getFile()).text() : '';
    const anteriores = texto.length ? eventosDoMes(texto) : cache.get(nome)?.eventos.length ? null : [];
    // Nunca substituir o que não pôde ser lido: apagaria o mês inteiro.
    if (!anteriores) {
      throw new Error(`O arquivo deste mês (${nome}) está ilegível, vazio ou sumiu. Nada foi gravado. Peça a versão anterior pelo backup da pasta, sem renomear nem apagar o arquivo.`);
    }
    const arquivo = existente || await dir.getFileHandle(nome, { create: true });
    try {
      await sobrescrever(arquivo, JSON.stringify({ v: 2, eventos: [...anteriores, evento] }));
    } catch (erro) {
      if (!existente) await removerSeVazio(dir, arquivo, nome);
      throw erro;
    }
    // Depois do close() o registro pode estar na pasta: a falha aqui não é "nada foi gravado".
    const gravado = await arquivo.getFile().then(f => f.text()).then(eventosDoMes, () => null);
    if (!gravado?.some(e => e.id === evento.id)) {
      throw Object.assign(new Error('A gravação não foi confirmada. Confira o histórico antes de repetir.'), { name: 'NaoConfirmada' });
    }
    return nome;
  });

  // 'salvo', 'falhou' ou 'naoConfirmada'. `apareceu` relê a pasta e diz se o registro está lá.
  async function tentarGravar(gravacao, apareceu) {
    try { await gravacao(); return { situacao: 'salvo' }; }
    catch (erro) {
      if (erro.name !== 'NaoConfirmada') return { situacao: 'falhou', erro };
      return { situacao: await apareceu() ? 'salvo' : 'naoConfirmada', erro };
    }
  }

  const MENSAL = /^\d{4}-\d{2}_/;
  // Cópia antiga guardava o próprio evento; a atual guarda { marca, eventos }.
  const entradaDe = v => (Array.isArray(v?.eventos) ? v : { eventos: [v] });

  // cache: nome do arquivo -> { marca, eventos }. memo: a mesma coisa, guardada de outra sessão.
  // Arquivo solto nunca muda e é lido uma vez; o mensal é relido quando muda.
  async function lerEventos(raiz, cache, memo = new Map()) {
    const reunir = (ilegiveis, mudou) => ({ eventos: [...cache.values()].flatMap(e => e.eventos), ilegiveis, mudou });
    let dir;
    try { dir = await raiz.getDirectoryHandle(EVENTOS); }
    catch (erro) {
      if (erro.name === 'NotFoundError' && !cache.size) return reunir([], false);
      throw erro;
    }
    const itens = [];
    for await (const item of dir.values()) {
      if (item.kind !== 'file' || !item.name.endsWith('.json')) continue;
      if (MENSAL.test(item.name) || !cache.has(item.name)) itens.push(item);
    }
    const ilegiveis = [];
    let mudou = false;
    const guardar = (nome, entrada) => { cache.set(nome, entrada); mudou = true; };
    async function lerItem(item) {
      const mensal = MENSAL.test(item.name);
      const copia = memo.get(item.name);
      // Só vale a cópia de um arquivo que continua na pasta.
      if (!mensal && copia) return guardar(item.name, entradaDe(copia));
      try {
        const arquivo = await item.getFile();
        if (!mensal) return guardar(item.name, { eventos: [JSON.parse(await arquivo.text())] });
        const marca = `${arquivo.size}-${arquivo.lastModified}`;
        if (cache.get(item.name)?.marca === marca) return;
        if (copia?.marca === marca) return guardar(item.name, entradaDe(copia));
        const texto = await arquivo.text();
        // Vazio sem leitura anterior é sobra de uma queda; com leitura anterior, é perda a avisar.
        const antes = cache.get(item.name) || (copia && entradaDe(copia));
        // Reaberto o painel, a cópia local mantém na tela o que o arquivo tinha.
        if (!texto.length && antes?.eventos.length && !cache.has(item.name)) guardar(item.name, antes);
        const eventos = !texto.length && !antes?.eventos.length ? [] : eventosDoMes(texto);
        if (!eventos) return ilegiveis.push(item.name);
        return guardar(item.name, { marca, eventos });
      } catch { return ilegiveis.push(item.name); }
    }
    // Em lotes, para não abrir milhares de arquivos da rede ao mesmo tempo.
    for (let i = 0; i < itens.length; i += 32) await Promise.all(itens.slice(i, i + 32).map(lerItem));
    return reunir(ilegiveis, mudou);
  }

  async function gravarPdf(raiz, nome, bytes) {
    await escrever(raiz, 'orcamentos', `${nome}.pdf`, bytes);
    return `orcamentos/${nome}.pdf`;
  }

  const api = { carregarMemo, guardarMemo, escolher, lembrar, lembrada, validar, podeGravar, nomeArquivo, nomeArquivoMensal, codigoComputador, gravarEvento, tentarGravar, lerEventos, gravarPdf };
  (globalThis.Painel ||= {}).pasta = api;
  if (typeof module !== 'undefined') module.exports = api;
})();
