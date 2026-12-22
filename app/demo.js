// Dados fictícios para o modo painel.html?demo. Datas relativas a hoje.
(function () {
  const P = globalThis.Painel;

  function criar() {
    const { dias, pasta, pastaFalsa } = P;
    const hoje = dias.hojeISO();
    const mover = (n) => {
      const d = new Date(`${hoje}T12:00:00`);
      d.setDate(d.getDate() + n);
      return dias.hojeISO(d);
    };
    let n = 0;
    const arquivos = { 'painel.html': '' };
    const ev = (tipo, dados, extra = {}, haDias = 0) => {
      const e = { v: 1, id: `demo-${String(++n).padStart(3, '0')}`, quando: new Date(Date.now() - haDias * 864e5 + n).toISOString(),
        usuario: 'Ana (demo)', tipo, dados, antes: {}, ...extra };
      arquivos[`alteracoes/${pasta.nomeArquivo(e)}`] = JSON.stringify(e);
    };
    const oficina = (id, nome) => ev('oficina.salvar', { oficina: { id, nome, cidade: 'Cidade Exemplo', contato: '', telefone: '', ativa: true } }, {}, 40);
    const veiculo = (id, placa, modelo, tipo, oficinaId, nomes) => ev('veiculo.criar', {
      veiculo: { id, placa, sinistro: `2026-9000${id.slice(1)}`, modelo, tipo, oficinaId, pdf: null },
      pecas: nomes.map((nome, i) => ({ id: `${id}-${i}`, quantidade: 1, codigo: `DEMO${id}${i}`, nome, complemento: '',
        preco: 12500 * (i + 1) + 990 })) }, {}, 10);
    const pedir = (ids, dataPedido, prazo) => ev('pecas.pedir', { pecaIds: ids, dataPedido, prazo }, {}, 8);

    oficina('o1', 'Oficina Exemplo A');
    oficina('o2', 'Oficina Exemplo B');
    veiculo('v1', 'AAA1A11', 'MODELO FICTÍCIO SEDAN', 'carro', 'o1', ['CAPÔ', 'FAROL DIREITO', 'PARACHOQUE', 'GRADE', 'EMBLEMA', 'FRISO']);
    veiculo('v2', 'BBB2B22', 'MODELO FICTÍCIO MOTO', 'moto', 'o2', ['RETROVISOR', 'CARENAGEM']);
    veiculo('v3', 'CCC3C33', 'MODELO FICTÍCIO CAMINHÃO', 'caminhao', 'o2', ['PORTA', 'PARALAMA']);
    ev('orcamento.complementar', { veiculoId: 'v1', trocaram: ['v1-4'], pecasOficina: [], pecas: [
      { id: 'v1-of1', quantidade: 1, codigo: 'DEMOOF1', nome: 'EMBLEMA', complemento: '', fornecimento: 'oficina', preco: 4600 },
      { id: 'v1-of2', quantidade: 2, codigo: 'DEMOOF2', nome: 'PRESILHA', complemento: 'FICTÍCIA', fornecimento: 'oficina', preco: 350 }] }, {}, 9);
    ev('pecas.fornecimento', { pecaIds: ['v1-5'], destino: 'oficina' }, { motivo: 'Oficina vai fornecer' }, 5);
    ev('pecas.fornecedor', { pecaIds: ['v1-0', 'v1-1'], fornecedor: 'Auto Peças Exemplo' }, {}, 5);
    ev('peca.editar', { pecaId: 'v1-0', campos: { preco: 11900 } }, {}, 4);
    pedir(['v1-0'], mover(-10), mover(-6));
    pedir(['v1-1'], mover(-1), hoje);
    pedir(['v1-2'], hoje, dias.somarDiasUteis(hoje, 2, []));
    ev('pecas.congelar', { pecaIds: ['v1-3'] }, { motivo: 'Aguardando apontamento' }, 6);
    pedir(['v2-0', 'v2-1'], mover(-9), mover(-5));
    ev('pecas.entregar', { pecaIds: ['v2-0'], data: mover(-6) });
    ev('pecas.entregar', { pecaIds: ['v2-1'], data: mover(-1) });
    pedir(['v3-0', 'v3-1'], mover(-9), mover(-5));
    ev('pecas.entregar', { pecaIds: ['v3-0', 'v3-1'], data: mover(-6) });
    ev('pecas.enviarNF', { pecaIds: ['v3-0', 'v2-0'] });
    ev('pecas.nf', { pecaIds: ['v3-0'], data: mover(-2) });
    veiculo('v4', 'DDD4D44', 'MODELO FICTÍCIO HATCH', 'carro', 'o1', ['LANTERNA']);
    pedir(['v4-0'], mover(-9), mover(-5));
    ev('pecas.entregar', { pecaIds: ['v4-0'], data: mover(-6) });
    ev('pecas.enviarNF', { pecaIds: ['v4-0'] });
    ev('pecas.nf', { pecaIds: ['v4-0'], data: mover(-1) });
    veiculo('v5', 'EEE5E55', 'MODELO FICTÍCIO PICAPE', 'carro', 'o2', ['PORTA TRASEIRA']);
    pedir(['v5-0'], mover(-9), mover(-5));
    ev('veiculo.encerrar', { veiculoId: 'v5', categoria: 'perdaTotal' }, { motivo: 'Laudo fictício' });
    // Histórico fictício para a aba Análise: de 2 a 9 meses atrás, quase tudo já recebido (some do quadro).
    // Cada fornecedor tem uma chance de atraso diferente; "Peças Brasil" só aparece nos últimos meses (poucos dados).
    const FORNECEDORES = [['Auto Peças Exemplo', 2], ['Distribuidora Modelo', 5], ['Casa do Farol', 2], ['Peças Brasil', 4], ['Loja Exemplo', 3],
      ['Comercial Fictícia', 1], ['', 2]];
    let h = 0;
    for (let meses = 9; meses >= 2; meses--) {
      FORNECEDORES.forEach(([fornecedor, chanceAtraso], f) => {
        if (fornecedor === 'Peças Brasil' && meses > 4) return;
        const id = `h${++h}`, haDias = 30 * meses, ids = [0, 1, 2].map(i => `${id}-${i}`);
        ev('veiculo.criar', { veiculo: { id, placa: `HST${String(h).padStart(4, '0')}`, sinistro: `2026-8${String(h).padStart(4, '0')}`, modelo: 'MODELO FICTÍCIO HISTÓRICO',
          tipo: 'carro', oficinaId: 'o1', pdf: null },
        pecas: ids.map((pid, i) => ({ id: pid, quantidade: 1 + (h % 3 === 0 ? 1 : 0), codigo: `HIST${h}${i}`, nome: `PEÇA FICTÍCIA ${h}-${i + 1}`, complemento: '',
          fornecedor, preco: 9000 + ((h * 37 + i * 1300) % 31000) })) }, {}, haDias);
        const pedido = mover(-30 * meses + f), prazo = dias.somarDiasUteis(pedido, 5, []);
        const entrega = (h * 3 + f * 7) % 10 < chanceAtraso ? dias.somarDiasUteis(prazo, 1 + (h % 5), []) : dias.somarDiasUteis(pedido, 3 + (h % 3), []);
        ev('pecas.pedir', { pecaIds: ids, dataPedido: pedido, prazo }, {}, haDias);
        ev('pecas.entregar', { pecaIds: ids, data: entrega }, {}, haDias);
        ev('pecas.enviarNF', { pecaIds: ids }, {}, haDias);
        ev('pecas.nf', { pecaIds: ids, data: dias.somarDiasUteis(entrega, 2, []) }, {}, haDias);
      });
    }
    return pastaFalsa.criarPastaFalsa(arquivos);
  }

  P.demo = { criar };
})();
