import { z } from 'zod';
import type { StatusAtividade } from './operacao';

export const TIPOS_AREA = {
  PERIMETRO: 'Perímetro da fazenda',
  TALHAO: 'Talhão',
  RESERVA: 'Área de reserva',
  PASTAGEM: 'Pastagem',
  ESTRADA: 'Estrada',
  CARREADOR: 'Carreador',
  OUTRA: 'Outra área',
} as const;
export type TipoArea = keyof typeof TIPOS_AREA;
export const ehLinha = (tipo: TipoArea) => tipo === 'ESTRADA' || tipo === 'CARREADOR';

/** Cor do talhão no mapa. O rótulo acompanha sempre a cor. */
export const SITUACOES_MAPA = {
  ATRASADO: { rotulo: 'Serviços atrasados', cor: '#d03b3b', sinal: '⚠' },
  EM_ANDAMENTO: { rotulo: 'Serviços em andamento', cor: '#2a78d6', sinal: '▶' },
  PROGRAMADO: { rotulo: 'Serviços programados', cor: '#eda100', sinal: '◷' },
  CONCLUIDO: { rotulo: 'Serviços concluídos', cor: '#1f8f3a', sinal: '✓' },
  SEM_ATIVIDADE: { rotulo: 'Sem atividades programadas', cor: '#8a8a85', sinal: '–' },
} as const;
export type SituacaoMapa = keyof typeof SITUACOES_MAPA;

/** Prioridade quando há vários serviços: atrasado, em andamento, programado, concluído. */
export function situacaoNoMapa(atividades: readonly { status: StatusAtividade; atrasada: boolean }[]): SituacaoMapa {
  const validas = atividades.filter((a) => a.status !== 'CANCELADA');
  if (validas.some((a) => a.atrasada)) return 'ATRASADO';
  if (validas.some((a) => a.status === 'EM_ANDAMENTO')) return 'EM_ANDAMENTO';
  if (validas.some((a) => a.status !== 'CONCLUIDA')) return 'PROGRAMADO';
  return validas.length ? 'CONCLUIDO' : 'SEM_ATIVIDADE';
}

const posicao = z
  .tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)], 'Coordenada inválida');
const anel = z
  .array(posicao)
  .min(4, 'Um polígono precisa de ao menos 3 pontos')
  .max(2000, 'Contorno com pontos demais')
  .refine((p) => p[0]![0] === p.at(-1)![0] && p[0]![1] === p.at(-1)![1], 'O contorno precisa ser fechado');

export const geometriaSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('Polygon'), coordinates: z.array(anel).min(1).max(20) }),
  z.object({ type: z.literal('LineString'), coordinates: z.array(posicao).min(2).max(2000) }),
]);
export type Geometria = z.infer<typeof geometriaSchema>;

export const areaMapaSchema = z
  .object({
    tipo: z.enum(Object.keys(TIPOS_AREA) as [TipoArea, ...TipoArea[]]),
    nome: z.string().trim().min(1, 'Preencha este campo').max(80),
    talhaoId: z.string().max(60).nullish().transform((v) => v || null),
    geometria: geometriaSchema,
  })
  .refine((a) => (a.geometria.type === 'LineString') === ehLinha(a.tipo), {
    path: ['geometria'],
    message: 'Estradas e carreadores são linhas; as demais áreas são polígonos',
  })
  .refine((a) => (a.tipo === 'TALHAO') === !!a.talhaoId, { path: ['talhaoId'], message: 'Escolha o talhão' });

export interface AreaExportada {
  nome: string;
  tipo: TipoArea;
  geometria: Geometria;
}

export function paraGeoJson(areas: readonly AreaExportada[]) {
  return {
    type: 'FeatureCollection' as const,
    features: areas.map((a) => ({
      type: 'Feature' as const,
      properties: { name: a.nome, tipo: a.tipo },
      geometry: a.geometria,
    })),
  };
}

const escapar = (t: string) =>
  t.replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[c]!);

export function paraKml(areas: readonly AreaExportada[]): string {
  const pontos = (p: readonly [number, number][]) => p.map(([lon, lat]) => `${lon},${lat},0`).join(' ');
  const geometria = (g: Geometria) => {
    if (g.type === 'LineString') return `<LineString><coordinates>${pontos(g.coordinates)}</coordinates></LineString>`;
    const [externo, ...furos] = g.coordinates;
    const borda = (tag: string, p: [number, number][]) =>
      `<${tag}><LinearRing><coordinates>${pontos(p)}</coordinates></LinearRing></${tag}>`;
    return `<Polygon>${borda('outerBoundaryIs', externo!)}${furos.map((f) => borda('innerBoundaryIs', f)).join('')}</Polygon>`;
  };
  const marcas = areas
    .map((a) => `<Placemark><name>${escapar(a.nome)}</name><description>${escapar(TIPOS_AREA[a.tipo])}</description>${geometria(a.geometria)}</Placemark>`)
    .join('');
  return `<?xml version="1.0" encoding="UTF-8"?><kml xmlns="http://www.opengis.net/kml/2.2"><Document>${marcas}</Document></kml>`;
}

/** Extrai polígonos e linhas de um GeoJSON qualquer, ignorando altitude e o que não servir. */
export function lerGeoJson(dados: unknown): { nome: string; geometria: Geometria }[] {
  const itens: { nome: string; geometria: Geometria }[] = [];
  const plano = (p: unknown): unknown => (Array.isArray(p) && typeof p[0] === 'number' ? p.slice(0, 2) : Array.isArray(p) ? p.map(plano) : p);
  function visitar(no: any, nome: string) {
    if (!no || typeof no !== 'object') return;
    if (no.type === 'FeatureCollection') no.features?.forEach((f: unknown) => visitar(f, nome));
    else if (no.type === 'Feature') visitar(no.geometry, String(no.properties?.name ?? no.properties?.nome ?? ''));
    else if (no.type === 'GeometryCollection') no.geometries?.forEach((g: unknown) => visitar(g, nome));
    else if (no.type === 'MultiPolygon' || no.type === 'MultiLineString') {
      const type = no.type.slice(5);
      no.coordinates?.forEach((coordinates: unknown) => visitar({ type, coordinates }, nome));
    } else {
      const lido = geometriaSchema.safeParse({ type: no.type, coordinates: plano(no.coordinates) });
      if (lido.success) itens.push({ nome, geometria: lido.data });
    }
  }
  visitar(dados, '');
  return itens.slice(0, 500);
}
