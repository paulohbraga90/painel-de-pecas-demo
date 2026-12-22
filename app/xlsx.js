// Gera um .xlsx de uma aba: XML dentro de um zip sem compressão, sem dependências.
(function () {
  const GRAFITE = 'FF2C2F33', VERMELHO = 'FFC81E1E', ROSA = 'FFFFEBEB', RUIM = 'FF9F1616',
    BRANCO = 'FFFFFFFF', CINZA = 'FF54595F', CLARO = 'FFF4F4F5', LINHA = 'FFE0E2E5';

  const fonte = (tamanho, cor = 'FF232528', negrito = false) =>
    `<font>${negrito ? '<b/>' : ''}<sz val="${tamanho}"/><color rgb="${cor}"/><name val="Calibri"/><family val="2"/></font>`;
  const fundo = cor => `<fill><patternFill patternType="solid"><fgColor rgb="${cor}"/><bgColor indexed="64"/></patternFill></fill>`;
  const borda = (cor, traco = 'thin') => `<border><left/><right/><top/><bottom style="${traco}"><color rgb="${cor}"/></bottom><diagonal/></border>`;
  const FUNDOS = { grafite: 2, vermelho: 3, rosa: 4, claro: 5 };
  const BORDAS = { fina: 1, forte: 2 };
  const FORMATOS = { moeda: 164, data: 165, inteiro: 3 };

  // nome: [fonte, opções]
  const ESTILOS = {
    faixa: [fonte(10, BRANCO), { fundo: 'grafite' }],
    faixaTitulo: [fonte(16, BRANCO, true), { fundo: 'grafite', v: 'bottom' }],
    faixaTexto: [fonte(10, 'FFD3D5D9'), { fundo: 'grafite', v: 'top', quebra: true }],
    faixaLinha: [fonte(2), { fundo: 'vermelho' }],
    resumoRotulo: [fonte(9, CINZA), { fundo: 'claro', v: 'bottom' }],
    resumoValor: [fonte(14, undefined, true), { fundo: 'claro', h: 'left', v: 'top' }],
    resumoMoeda: [fonte(14, undefined, true), { fundo: 'claro', formato: 'moeda', h: 'left', v: 'top' }],
    resumoAlertaRotulo: [fonte(9, RUIM), { fundo: 'rosa', v: 'bottom' }],
    resumoAlertaValor: [fonte(14, RUIM, true), { fundo: 'rosa', h: 'left', v: 'top' }],
    resumoAlertaMoeda: [fonte(14, RUIM, true), { fundo: 'rosa', formato: 'moeda', h: 'left', v: 'top' }],
    cabecalho: [fonte(10, undefined, true), { borda: 'forte', quebra: true, v: 'bottom', h: 'left', recuo: 1 }],
    cabecalhoCentro: [fonte(10, undefined, true), { borda: 'forte', v: 'bottom', h: 'center' }],
    cabecalhoValor: [fonte(10, undefined, true), { borda: 'forte', v: 'bottom', h: 'right' }],
    grupo: [fonte(11, 'FF7D1212', true), { fundo: 'rosa', v: 'center', quebra: true }],
    grupoValor: [fonte(11, 'FF7D1212', true), { fundo: 'rosa', formato: 'moeda', v: 'center' }],
    texto: [fonte(10), { borda: 'fina', quebra: true, h: 'left', recuo: 1 }],
    centro: [fonte(10), { borda: 'fina', h: 'center' }],
    inteiro: [fonte(10), { borda: 'fina', formato: 'inteiro', h: 'center' }],
    moeda: [fonte(10), { borda: 'fina', formato: 'moeda' }],
    data: [fonte(10), { borda: 'fina', formato: 'data', h: 'center' }],
    atrasada: [fonte(10, RUIM, true), { borda: 'fina', quebra: true, h: 'left', recuo: 1 }],
    rodape: [fonte(9, CINZA), { quebra: false }],
  };
  const NOMES = Object.keys(ESTILOS);

  // Remove o que o XML não aceita e protege a sequência _xHHHH_, que o Excel decodificaria.
  const escapar = v => String(v).slice(0, 32767).replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '')
    .replace(/_(?=x[0-9A-Fa-f]{4}_)/g, '_x005F_')
    .replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

  const CABECA = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const PACOTE = 'http://schemas.openxmlformats.org/package/2006';
  const relacoes = (...alvos) => `<Relationships xmlns="${PACOTE}/relationships">${alvos
    .map(([tipo, alvo], i) => `<Relationship Id="rId${i + 1}" Type="${REL}/${tipo}" Target="${alvo}"/>`).join('')}</Relationships>`;

  function estilos() {
    const xfs = NOMES.map((nome, i) => {
      const o = ESTILOS[nome][1];
      const formato = FORMATOS[o.formato] || 0;
      return `<xf numFmtId="${formato}" fontId="${i + 1}" fillId="${FUNDOS[o.fundo] || 0}" borderId="${BORDAS[o.borda] || 0}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">`
        + `<alignment${o.h ? ` horizontal="${o.h}"` : ''}${o.recuo ? ` indent="${o.recuo}"` : ''} vertical="${o.v || 'top'}"${o.quebra ? ' wrapText="1"' : ''}/></xf>`;
    });
    return `<styleSheet xmlns="${MAIN}">`
      + `<numFmts count="2"><numFmt numFmtId="164" formatCode="&quot;R$&quot; #,##0.00"/><numFmt numFmtId="165" formatCode="dd/mm/yyyy"/></numFmts>`
      + `<fonts count="${NOMES.length + 1}">${fonte(11)}${NOMES.map(n => ESTILOS[n][0]).join('')}</fonts>`
      + `<fills count="6"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${[GRAFITE, VERMELHO, ROSA, CLARO].map(fundo).join('')}</fills>`
      + `<borders count="3"><border><left/><right/><top/><bottom/><diagonal/></border>${borda(LINHA)}${borda(GRAFITE, 'medium')}</borders>`
      + '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
      + `<cellXfs count="${NOMES.length + 1}"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>${xfs.join('')}</cellXfs>`
      + '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
  }

  const coluna = i => (i < 26 ? '' : coluna(Math.floor(i / 26) - 1)) + String.fromCharCode(65 + i % 26);

  function folha({ larguras, linhas, imagem }) {
    const mesclas = [];
    const dados = linhas.map((linha, l) => {
      const celulas = [];
      let c = 0;
      for (const celula of linha.celulas) {
        if (!celula) { c++; continue; }
        const { valor, estilo, mesclar = 1 } = celula;
        const s = estilo ? NOMES.indexOf(estilo) + 1 : 0;
        if (estilo && !s) throw new Error(`Estilo desconhecido: ${estilo}`);
        const ref = `${coluna(c)}${l + 1}`;
        if (typeof valor === 'number' && Number.isFinite(valor)) celulas.push(`<c r="${ref}" s="${s}"><v>${valor}</v></c>`);
        else if (typeof valor === 'string' && valor !== '') celulas.push(`<c r="${ref}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${escapar(valor)}</t></is></c>`);
        else celulas.push(`<c r="${ref}" s="${s}"/>`);
        // As células cobertas repetem o estilo, para o fundo ir até o fim.
        for (let i = 1; i < mesclar; i++) celulas.push(`<c r="${coluna(c + i)}${l + 1}" s="${s}"/>`);
        if (mesclar > 1) mesclas.push(`${ref}:${coluna(c + mesclar - 1)}${l + 1}`);
        c += mesclar;
      }
      const altura = linha.altura ? ` ht="${linha.altura}" customHeight="1"` : '';
      return `<row r="${l + 1}"${altura}>${celulas.join('')}</row>`;
    });
    // A ordem dos elementos é exigida pelo formato.
    return `<worksheet xmlns="${MAIN}" xmlns:r="${REL}"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>`
      + '<sheetViews><sheetView workbookViewId="0" showGridLines="0"/></sheetViews><sheetFormatPr defaultRowHeight="15"/>'
      + `<cols>${larguras.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>`
      + `<sheetData>${dados.join('')}</sheetData>`
      + (mesclas.length ? `<mergeCells count="${mesclas.length}">${mesclas.map(m => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>` : '')
      + '<printOptions horizontalCentered="1"/><pageMargins left="0.3" right="0.3" top="0.4" bottom="0.6" header="0.2" footer="0.3"/>'
      + `<pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/>`
      + '<headerFooter><oddFooter>&amp;LBraga Proteção Veicular&amp;RPágina &amp;P de &amp;N</oddFooter></headerFooter>'
      + `${imagem ? '<drawing r:id="rId1"/>' : ''}</worksheet>`;
  }

  // Medidas em EMU; a folga afasta a imagem das bordas da célula.
  function desenho({ coluna: c, linha: l, largura, altura }) {
    const emu = px => px * 9525;
    return '<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">'
      + `<xdr:oneCellAnchor><xdr:from><xdr:col>${c}</xdr:col><xdr:colOff>${emu(10)}</xdr:colOff><xdr:row>${l}</xdr:row><xdr:rowOff>${emu(20)}</xdr:rowOff></xdr:from>`
      + `<xdr:ext cx="${emu(largura)}" cy="${emu(altura)}"/><xdr:pic><xdr:nvPicPr><xdr:cNvPr id="1" name="Braga" descr="Logo da Braga Proteção Veicular"/><xdr:cNvPicPr/></xdr:nvPicPr>`
      + `<xdr:blipFill><a:blip xmlns:r="${REL}" r:embed="rId1"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill>`
      + `<xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${emu(largura)}" cy="${emu(altura)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:oneCellAnchor></xdr:wsDr>`;
  }

  const TABELA = Array.from({ length: 256 }, (_, n) => {
    for (let i = 0; i < 8; i++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1;
    return n >>> 0;
  });
  function crc32(dados) {
    let c = 0xFFFFFFFF;
    for (const b of dados) c = TABELA[(c ^ b) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }

  // Zip sem compressão (método 0), nomes em UTF-8, data fixa.
  function zipar(partes) {
    const registro = campos => {
      const bytes = new Uint8Array(campos.reduce((s, [t]) => s + t, 0));
      const visao = new DataView(bytes.buffer);
      let pos = 0;
      for (const [tamanho, valor] of campos) {
        visao[tamanho === 2 ? 'setUint16' : 'setUint32'](pos, valor, true);
        pos += tamanho;
      }
      return bytes;
    };
    const locais = [], central = [];
    let posicao = 0;
    for (const [nome, dados] of partes) {
      const n = new TextEncoder().encode(nome);
      const comum = [[2, 20], [2, 0x0800], [2, 0], [2, 0], [2, 0x21], [4, crc32(dados)], [4, dados.length], [4, dados.length], [2, n.length], [2, 0]];
      central.push(registro([[4, 0x02014b50], [2, 20], ...comum, [2, 0], [2, 0], [2, 0], [4, 0], [4, posicao]]), n);
      locais.push(registro([[4, 0x04034b50], ...comum]), n, dados);
      posicao += 30 + n.length + dados.length;
    }
    const tamanhoCentral = central.reduce((s, b) => s + b.length, 0);
    const fim = registro([[4, 0x06054b50], [2, 0], [2, 0], [2, partes.length], [2, partes.length], [4, tamanhoCentral], [4, posicao], [2, 0]]);
    const blocos = [...locais, ...central, fim];
    const saida = new Uint8Array(blocos.reduce((s, b) => s + b.length, 0));
    let pos = 0;
    for (const b of blocos) { saida.set(b, pos); pos += b.length; }
    return saida;
  }

  function gerar(planilha) {
    const { imagem, repetirLinha } = planilha;
    const nome = String(planilha.nome).replace(/[[\]:*?/\\]/g, '').slice(0, 31) || 'Planilha';
    const tipo = (parte, t) => `<Override PartName="/${parte}" ContentType="application/vnd.openxmlformats-officedocument.${t}+xml"/>`;
    const xml = {
      '[Content_Types].xml': `<Types xmlns="${PACOTE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>`
        + '<Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/>'
        + tipo('xl/workbook.xml', 'spreadsheetml.sheet.main') + tipo('xl/styles.xml', 'spreadsheetml.styles')
        + tipo('xl/worksheets/sheet1.xml', 'spreadsheetml.worksheet') + (imagem ? tipo('xl/drawings/drawing1.xml', 'drawing') : '') + '</Types>',
      '_rels/.rels': relacoes(['officeDocument', 'xl/workbook.xml']),
      'xl/workbook.xml': `<workbook xmlns="${MAIN}" xmlns:r="${REL}"><sheets><sheet name="${escapar(nome)}" sheetId="1" r:id="rId1"/></sheets>`
        + (repetirLinha ? `<definedNames><definedName name="_xlnm.Print_Titles" localSheetId="0">'${escapar(nome).replace(/'/g, "''")}'!$${repetirLinha}:$${repetirLinha}</definedName></definedNames>` : '')
        + '</workbook>',
      'xl/_rels/workbook.xml.rels': relacoes(['worksheet', 'worksheets/sheet1.xml'], ['styles', 'styles.xml']),
      'xl/styles.xml': estilos(),
      'xl/worksheets/sheet1.xml': folha(planilha),
      ...(imagem && {
        'xl/worksheets/_rels/sheet1.xml.rels': relacoes(['drawing', '../drawings/drawing1.xml']),
        'xl/drawings/drawing1.xml': desenho(imagem),
        'xl/drawings/_rels/drawing1.xml.rels': relacoes(['image', '../media/image1.png']),
      }),
    };
    const codificar = new TextEncoder();
    return zipar([...Object.entries(xml).map(([n, x]) => [n, codificar.encode(CABECA + x)]),
      ...(imagem ? [['xl/media/image1.png', imagem.png]] : [])]);
  }

  // Dias desde 30/12/1899, a data zero do Excel.
  const serialData = iso => (Date.parse(`${iso}T00:00:00Z`) - Date.UTC(1899, 11, 30)) / 86400000;

  const api = { gerar, serialData };
  (globalThis.Painel ||= {}).xlsx = api;
  if (typeof module !== 'undefined') module.exports = api;
})();
