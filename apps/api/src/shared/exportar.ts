/** Gera PDF e Excel a partir do mesmo relatório. Dado ausente aparece como "sem dados", nunca zero. */
import { formatarData } from '@cafe/shared';
import PDFDocument from 'pdfkit';
import writeXlsxFile, { type Cell, type SheetData } from 'write-excel-file/node';

export interface Coluna {
  chave: string;
  titulo: string;
  tipo: 'texto' | 'numero' | 'moeda' | 'data';
}
export interface Relatorio {
  titulo: string;
  propriedade: string;
  demonstracao: boolean;
  filtros: string[];
  metodologia: string;
  geradoEm: string;
  colunas: Coluna[];
  linhas: Record<string, string | number | null>[];
}

const cabecalho = (r: Relatorio) => [
  r.propriedade + (r.demonstracao ? ' — DEMONSTRAÇÃO (dados fictícios)' : ''),
  `Filtros: ${r.filtros.join('; ') || 'nenhum'}`,
  `Metodologia: ${r.metodologia}`,
  `Gerado em ${r.geradoEm}`,
];

function exibir(coluna: Coluna, valor: string | number | null | undefined) {
  if (valor === null || valor === undefined || valor === '') return 'sem dados';
  if (coluna.tipo === 'data') return formatarData(String(valor));
  if (coluna.tipo === 'moeda') return Number(valor).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  if (coluna.tipo === 'numero') return Number(valor).toLocaleString('pt-BR', { maximumFractionDigits: 2 });
  return String(valor);
}

export function paraXlsx(r: Relatorio): Promise<Buffer> {
  // Textos são gravados como texto: um nome começando com "=" não vira fórmula.
  const celula = (c: Coluna, v: string | number | null | undefined): Cell => {
    if (v === null || v === undefined || v === '') return { value: 'sem dados', type: String };
    if (c.tipo === 'data') return { value: new Date(`${v}T00:00:00Z`), type: Date, format: 'dd/mm/yyyy' };
    if (c.tipo === 'texto') return { value: String(v), type: String };
    return { value: Number(v), type: Number, format: c.tipo === 'moeda' ? '"R$" #,##0.00' : '#,##0.##' };
  };
  const dados: SheetData = [
    [{ value: r.titulo, type: String, fontWeight: 'bold' }],
    ...cabecalho(r).map((linha) => [{ value: linha, type: String }]),
    [],
    r.colunas.map((c) => ({ value: c.titulo, type: String, fontWeight: 'bold' as const })),
    ...r.linhas.map((linha) => r.colunas.map((c) => celula(c, linha[c.chave]))),
  ];
  return writeXlsxFile(dados, { sheet: 'Relatório', columns: r.colunas.map((c) => ({ width: c.tipo === 'texto' ? 24 : 16 })) }).toBuffer();
}

export function paraPdf(r: Relatorio): Promise<Buffer> {
  const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 30, bufferPages: true });
  const partes: Buffer[] = [];
  doc.on('data', (p: Buffer) => partes.push(p));
  const pronto = new Promise<Buffer>((resolver) => doc.on('end', () => resolver(Buffer.concat(partes))));

  const largura = doc.page.width - 60;
  const fim = () => doc.page.height - 50;
  doc.font('Helvetica-Bold').fontSize(15).fillColor('#1d4a33').text(r.titulo);
  doc.font('Helvetica').fontSize(8).fillColor('#222');
  for (const linha of cabecalho(r)) doc.text(linha, { width: largura });
  doc.moveDown(0.8);

  // Colunas de texto recebem mais espaço que as numéricas.
  const pesos = r.colunas.map((c) => (c.tipo === 'texto' ? 1.5 : 1));
  const total = pesos.reduce((a, b) => a + b, 0);
  const larguras = pesos.map((p) => (largura * p) / total);

  function linha(textos: string[], negrito: boolean) {
    doc.font(negrito ? 'Helvetica-Bold' : 'Helvetica').fontSize(7.5);
    const altura = Math.max(...textos.map((t, i) => doc.heightOfString(t, { width: larguras[i]! - 6 }))) + 5;
    const y = doc.y;
    let x = 30;
    textos.forEach((t, i) => {
      doc.text(t, x + 3, y + 2, { width: larguras[i]! - 6, align: r.colunas[i]!.tipo === 'texto' || r.colunas[i]!.tipo === 'data' ? 'left' : 'right' });
      x += larguras[i]!;
    });
    doc.moveTo(30, y + altura).lineTo(30 + largura, y + altura).lineWidth(0.5).strokeColor('#ccc').stroke();
    doc.x = 30;
    doc.y = y + altura;
    return altura;
  }
  const titulos = r.colunas.map((c) => c.titulo);
  linha(titulos, true);
  for (const dados of r.linhas) {
    const textos = r.colunas.map((c) => exibir(c, dados[c.chave]));
    doc.font('Helvetica').fontSize(7.5);
    const altura = Math.max(...textos.map((t, i) => doc.heightOfString(t, { width: larguras[i]! - 6 }))) + 5;
    if (doc.y + altura > fim()) {
      doc.addPage();
      linha(titulos, true);
    }
    linha(textos, false);
  }
  if (!r.linhas.length) doc.moveDown().fontSize(9).text('Nenhum registro com esses filtros.', 30);

  const paginas = doc.bufferedPageRange().count;
  for (let i = 0; i < paginas; i++) {
    doc.switchToPage(i);
    doc.page.margins.bottom = 0;
    doc.fontSize(7).fillColor('#666').text(`Página ${i + 1} de ${paginas}`, 30, doc.page.height - 25, { width: largura, align: 'right', lineBreak: false });
  }
  doc.end();
  return pronto;
}
