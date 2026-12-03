import { type Geometria, geometriaSchema, lerGeoJson } from '@cafe/shared';

/** Lê KML ou GeoJSON no próprio navegador. O servidor valida de novo cada contorno. */
export function lerArquivoDeMapa(texto: string): { nome: string; geometria: Geometria }[] {
  const inicio = texto.trimStart();
  if (inicio.startsWith('{')) return lerGeoJson(JSON.parse(inicio));
  const xml = new DOMParser().parseFromString(texto, 'application/xml');
  if (xml.querySelector('parsererror')) throw new Error('O arquivo não é um KML ou GeoJSON válido.');
  const pontos = (no: Element) =>
    (no.querySelector('coordinates')?.textContent ?? '')
      .trim()
      .split(/\s+/)
      .map((p) => p.split(',').slice(0, 2).map(Number));
  const itens: { nome: string; geometria: Geometria }[] = [];
  for (const marca of Array.from(xml.getElementsByTagName('Placemark'))) {
    const nome = marca.getElementsByTagName('name')[0]?.textContent?.trim() ?? '';
    const candidatos = [
      ...Array.from(marca.getElementsByTagName('Polygon'), (p) => ({
        type: 'Polygon',
        coordinates: [
          ...Array.from(p.getElementsByTagName('outerBoundaryIs'), pontos),
          ...Array.from(p.getElementsByTagName('innerBoundaryIs'), pontos),
        ],
      })),
      ...Array.from(marca.getElementsByTagName('LineString'), (l) => ({ type: 'LineString', coordinates: pontos(l) })),
    ];
    for (const c of candidatos) {
      const lido = geometriaSchema.safeParse(c);
      if (lido.success) itens.push({ nome, geometria: lido.data });
    }
  }
  return itens.slice(0, 500);
}
