// Pasta em memória com a mesma interface do navegador. Usada nos testes e no modo ?demo.
(function () {
  const erro = nome => Object.assign(new Error(nome), { name: nome });

  function criarPastaFalsa(arquivos = { 'painel.html': '' }, { somenteLeitura = false, falhaAoGravar = false } = {}) {
    const dados = new Map(Object.entries(arquivos));
    const pastas = new Set([...dados.keys()].filter(c => c.includes('/')).map(c => c.split('/')[0]));
    const marcas = new Map(); let relogio = 0; // muda a cada gravação, como a data do arquivo
    const conferirGravacao = () => { if (somenteLeitura) throw erro('NotAllowedError'); };

    function arquivo(caminho) {
      return {
        kind: 'file',
        name: caminho.split('/').at(-1),
        async getFile() {
          const c = dados.get(caminho);
          return { size: c.length, lastModified: marcas.get(caminho) || 0, text: async () => (typeof c === 'string' ? c : new TextDecoder().decode(c)), arrayBuffer: async () => c };
        },
        async createWritable() {
          conferirGravacao();
          let novo = '';
          return { write: async c => { if (falhaAoGravar) throw new Error('rede indisponível'); novo = c; }, close: async () => { dados.set(caminho, novo); marcas.set(caminho, ++relogio); }, abort: async () => {} };
        },
      };
    }

    function diretorio(prefixo) {
      return {
        kind: 'directory',
        async getDirectoryHandle(nome, { create = false } = {}) {
          if (!pastas.has(nome)) {
            if (!create) throw erro('NotFoundError');
            conferirGravacao();
            pastas.add(nome);
          }
          return diretorio(nome + '/');
        },
        async getFileHandle(nome, { create = false } = {}) {
          const caminho = prefixo + nome;
          if (!dados.has(caminho)) {
            if (!create) throw erro('NotFoundError');
            conferirGravacao();
            dados.set(caminho, '');
          }
          return arquivo(caminho);
        },
        async removeEntry(nome) { conferirGravacao(); dados.delete(prefixo + nome); },
        async *values() {
          for (const c of [...dados.keys()]) {
            if (c.startsWith(prefixo) && !c.slice(prefixo.length).includes('/')) yield arquivo(c);
          }
        },
      };
    }

    return Object.assign(diretorio(''), {
      listar: () => [...dados.keys()].sort(),
      escrever: (caminho, conteudo) => { dados.set(caminho, conteudo); marcas.set(caminho, ++relogio); },
    });
  }

  const api = { criarPastaFalsa };
  (globalThis.Painel ||= {}).pastaFalsa = api;
  if (typeof module !== 'undefined') module.exports = api;
})();
