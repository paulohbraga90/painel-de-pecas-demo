const test = require('node:test'), assert = require('node:assert');
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const x = require('../app/xlsx.js');

// Lê o zip pelo diretório central, como o Excel faz.
function abrir(bytes) {
  const b = Buffer.from(bytes);
  const fim = b.length - 22;
  assert.equal(b.readUInt32LE(fim), 0x06054b50);
  const partes = {};
  let pos = b.readUInt32LE(fim + 16);
  for (let i = 0; i < b.readUInt16LE(fim + 10); i++) {
    assert.equal(b.readUInt32LE(pos), 0x02014b50);
    const crc = b.readUInt32LE(pos + 16), tamanho = b.readUInt32LE(pos + 20), n = b.readUInt16LE(pos + 28);
    const local = b.readUInt32LE(pos + 42);
    const nome = b.toString('utf8', pos + 46, pos + 46 + n);
    assert.equal(b.readUInt32LE(local), 0x04034b50);
    const inicio = local + 30 + b.readUInt16LE(local + 26) + b.readUInt16LE(local + 28);
    const dados = b.subarray(inicio, inicio + tamanho);
    assert.equal(zlib.crc32(dados), crc, nome);
    partes[nome] = dados;
    pos += 46 + n + b.readUInt16LE(pos + 30) + b.readUInt16LE(pos + 32);
  }
  return partes;
}
const planilha = (extra = {}) => ({ nome: 'Peças', larguras: [30, 10, 12], linhas: [{ celulas: [{ valor: 'a', estilo: 'texto' }] }], ...extra });
const folha = p => abrir(x.gerar(p))['xl/worksheets/sheet1.xml'].toString('utf8');
const PNG = new Uint8Array([137, 80, 78, 71, 1, 2, 3]);

test('o zip tem as partes obrigatórias e CRC correto', () => {
  const partes = abrir(x.gerar(planilha()));
  for (const nome of ['[Content_Types].xml', '_rels/.rels', 'xl/workbook.xml', 'xl/_rels/workbook.xml.rels', 'xl/styles.xml', 'xl/worksheets/sheet1.xml']) {
    assert.ok(partes[nome], nome);
  }
});

test('texto perigoso vira texto', () => {
  const textos = ['=SOMA(A1)', '<a & "b">', 'x\u0001y', '😀\nz', '_x0041_', 'meio\ud800'];
  const xml = folha(planilha({ linhas: textos.map(valor => ({ celulas: [{ valor, estilo: 'texto' }] })) }));
  assert.ok(!xml.includes('<f>'));
  assert.match(xml, /t="inlineStr"[^>]*><is><t xml:space="preserve">=SOMA\(A1\)<\/t>/);
  assert.ok(xml.includes('&lt;a &amp; &quot;b&quot;&gt;'));
  assert.ok(xml.includes('>xy<'));
  assert.ok(xml.includes('😀\nz'));
  assert.ok(xml.includes('_x005F_x0041_'));
  assert.ok(xml.includes('>meio<'));
});

test('número, moeda e data são numéricos', () => {
  assert.equal(x.serialData('2026-11-28'), 46354);
  const xml = folha(planilha({ linhas: [{ celulas: [{ valor: 12.5, estilo: 'moeda' }, { valor: 46354, estilo: 'data' }, { valor: NaN, estilo: 'inteiro' }] }] }));
  assert.match(xml, /<c r="A1" s="\d+"><v>12\.5<\/v><\/c>/);
  assert.match(xml, /<c r="B1" s="\d+"><v>46354<\/v><\/c>/);
  assert.match(xml, /<c r="C1" s="\d+"\/>/);
  const estilos = abrir(x.gerar(planilha()))['xl/styles.xml'].toString('utf8');
  assert.ok(estilos.includes('&quot;R$&quot; #,##0.00'));
  assert.ok(estilos.includes('dd/mm/yyyy'));
});

test('estilo desconhecido é erro, não célula sem formato', () =>
  assert.throws(() => x.gerar(planilha({ linhas: [{ celulas: [{ valor: 'a', estilo: 'xyz' }] }] })), /xyz/));

test('mesclagem, largura, imagem e impressão aparecem', () => {
  const p = planilha({ repetirLinha: 2, imagem: { png: PNG, coluna: 0, linha: 0, largura: 150, altura: 29 },
    linhas: [{ altura: 54, celulas: [{ valor: 't', estilo: 'faixaTitulo', mesclar: 3 }] }, { celulas: [null, { valor: 'h', estilo: 'cabecalho' }] }] });
  const partes = abrir(x.gerar(p));
  const xml = partes['xl/worksheets/sheet1.xml'].toString('utf8');
  assert.ok(xml.includes('<mergeCell ref="A1:C1"/>'));
  assert.match(xml, /<c r="C1" s="\d+"\/>/); // a cor da faixa cobre a área mesclada
  assert.match(xml, /<row r="1" ht="54" customHeight="1">/);
  assert.match(xml, /<c r="B2"/);
  assert.ok(xml.includes('<col min="1" max="1" width="30" customWidth="1"/>'));
  assert.ok(xml.includes('orientation="landscape"') && xml.includes('paperSize="9"') && xml.includes('fitToWidth="1"') && xml.includes('fitToHeight="0"'));
  assert.ok(xml.includes('<oddFooter>&amp;LBraga Proteção Veicular&amp;RPágina &amp;P de &amp;N</oddFooter>'));
  assert.ok(xml.includes('showGridLines="0"'));
  assert.ok(partes['xl/workbook.xml'].toString('utf8').includes('<definedName name="_xlnm.Print_Titles" localSheetId="0">\'Peças\'!$2:$2</definedName>'));
  assert.deepEqual([...partes['xl/media/image1.png']], [...PNG]);
  assert.ok(partes['xl/drawings/drawing1.xml'].toString('utf8').includes(`cx="${150 * 9525}" cy="${29 * 9525}"`));
  assert.ok(partes['xl/drawings/_rels/drawing1.xml.rels'] && partes['xl/worksheets/_rels/sheet1.xml.rels']);
});

test('sem imagem não há drawing', () => {
  const partes = abrir(x.gerar(planilha()));
  assert.ok(!Object.keys(partes).some(n => n.includes('drawing') || n.includes('media')));
  assert.ok(!partes['xl/worksheets/sheet1.xml'].toString('utf8').includes('<drawing'));
});

test('nome da aba é limpo', () => {
  const livro = abrir(x.gerar(planilha({ nome: 'a/b\\c[d]e:f*g?h' + 'z'.repeat(40) })))['xl/workbook.xml'].toString('utf8');
  assert.ok(livro.includes(`<sheet name="abcdefgh${'z'.repeat(23)}"`));
});

test('500 linhas geram arquivo válido', () => {
  const linhas = Array.from({ length: 500 }, (_, i) => ({ celulas: [{ valor: `Peça ${i}`, estilo: 'texto' }, { valor: i, estilo: 'inteiro' }] }));
  assert.match(folha(planilha({ linhas })), /<c r="B500" s="\d+"><v>499<\/v>/);
});

test('a logo embutida é a mesma do PNG', () => {
  const logo = require('../app/marca/logo-relatorio.js');
  const png = fs.readFileSync(path.join(__dirname, '..', 'app', 'marca', 'logo-branca.png'));
  assert.ok(Buffer.from(logo.base64, 'base64').equals(png));
  assert.deepEqual([logo.largura, logo.altura], [196, 38]);
});

// Célula mesclada sem quebra não transborda: o fim do texto sumiria.
test('o texto da faixa quebra em linhas', () => {
  const partes = abrir(x.gerar(planilha({ linhas: [{ celulas: [{ valor: 'longo', estilo: 'faixaTexto', mesclar: 3 }] }] })));
  const s = Number(partes['xl/worksheets/sheet1.xml'].toString('utf8').match(/<c r="A1" s="(\d+)"/)[1]);
  const xfs = partes['xl/styles.xml'].toString('utf8').split('<cellXfs')[1].split('</cellXfs>')[0].split('<xf ').slice(1);
  assert.ok(xfs[s].includes('wrapText="1"'));
});
