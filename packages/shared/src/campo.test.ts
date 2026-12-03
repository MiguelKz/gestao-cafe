import { describe, expect, it } from 'vitest';
import { areaMapaSchema, lerGeoJson, paraGeoJson, paraKml, situacaoNoMapa, type Geometria } from './mapa';
import { classificar, processarFila, type Operacao, type Resposta } from './sincronizacao';

const quadrado: Geometria = {
  type: 'Polygon',
  coordinates: [[[-46.99, -18.94], [-46.98, -18.94], [-46.98, -18.93], [-46.99, -18.94]]],
};

describe('situação do talhão no mapa', () => {
  const a = (status: 'PENDENTE' | 'EM_ANDAMENTO' | 'CONCLUIDA' | 'CANCELADA', atrasada = false) => ({ status, atrasada });
  it('segue a prioridade atrasado, andamento, programado, concluído', () => {
    expect(situacaoNoMapa([a('CONCLUIDA'), a('EM_ANDAMENTO'), a('PENDENTE', true)])).toBe('ATRASADO');
    expect(situacaoNoMapa([a('CONCLUIDA'), a('PENDENTE'), a('EM_ANDAMENTO')])).toBe('EM_ANDAMENTO');
    expect(situacaoNoMapa([a('CONCLUIDA'), a('PENDENTE')])).toBe('PROGRAMADO');
    expect(situacaoNoMapa([a('CONCLUIDA')])).toBe('CONCLUIDO');
    expect(situacaoNoMapa([a('CANCELADA')])).toBe('SEM_ATIVIDADE');
  });
});

describe('geometrias', () => {
  it('exige polígono fechado, coordenadas válidas e tipo coerente', () => {
    const base = { tipo: 'RESERVA', nome: 'Mata', geometria: quadrado };
    expect(areaMapaSchema.safeParse(base).success).toBe(true);
    expect(areaMapaSchema.safeParse({ ...base, tipo: 'ESTRADA' }).success).toBe(false);
    expect(areaMapaSchema.safeParse({ ...base, tipo: 'TALHAO' }).success).toBe(false);
    const aberto = { type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, 1], [0, 1]]] };
    expect(areaMapaSchema.safeParse({ ...base, geometria: aberto }).success).toBe(false);
  });

  it('exporta KML sem permitir injeção e reimporta o GeoJSON', () => {
    const areas = [{ nome: 'T01 <script>&', tipo: 'TALHAO' as const, geometria: quadrado }];
    expect(paraKml(areas)).toContain('T01 &lt;script&gt;&amp;');
    expect(paraKml(areas)).toContain('-46.99,-18.94,0');
    expect(lerGeoJson(paraGeoJson(areas))).toEqual([{ nome: 'T01 <script>&', geometria: quadrado }]);
  });

  it('ignora altitude, separa multipolígonos e descarta o que não serve', () => {
    const comAltitude = quadrado.coordinates.map((anel) => anel.map((p) => [...(p as number[]), 800]));
    const lido = lerGeoJson({
      type: 'FeatureCollection',
      features: [
        { type: 'Feature', properties: { nome: 'Dois' }, geometry: { type: 'MultiPolygon', coordinates: [comAltitude, comAltitude] } },
        { type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [0, 0] } },
      ],
    });
    expect(lido).toHaveLength(2);
    expect(lido[0]).toEqual({ nome: 'Dois', geometria: quadrado });
    expect(lerGeoJson(null)).toEqual([]);
  });
});

describe('fila de sincronização', () => {
  const op = (id: string, grupo: string, criadaEm: number, extra: Partial<Operacao> = {}): Operacao => ({
    id, grupo, criadaEm, url: '/x', rotulo: id, estado: 'pendente', ...extra,
  });
  async function rodar(fila: Operacao[], respostas: Record<string, Resposta>) {
    const enviadas: string[] = [];
    const removidas: string[] = [];
    const atualizadas: Operacao[] = [];
    const r = await processarFila(
      fila,
      async (o) => {
        enviadas.push(o.id);
        return respostas[o.id] ?? { tipo: 'ok' };
      },
      { remover: async (id) => void removidas.push(id), atualizar: async (o) => void atualizadas.push(o) },
    );
    return { r, enviadas, removidas, atualizadas };
  }

  it('envia na ordem de criação e remove o que foi aceito', async () => {
    const { removidas } = await rodar([op('b', 'g', 2), op('a', 'g', 1)], {});
    expect(removidas).toEqual(['a', 'b']);
  });

  it('sem conexão não descarta nada', async () => {
    const { r, enviadas, removidas } = await rodar([op('a', 'g', 1), op('b', 'h', 2)], { a: { tipo: 'sem-conexao' } });
    expect(r.parou).toBe('sem-conexao');
    expect(enviadas).toEqual(['a']);
    expect(removidas).toEqual([]);
  });

  it('recusa fica marcada, segura o grupo e não bloqueia os outros', async () => {
    const { removidas, atualizadas } = await rodar(
      [op('conclusao', 'g', 1), op('foto', 'g', 2), op('outra', 'h', 3)],
      { conclusao: { tipo: 'recusada', mensagem: 'Atividade cancelada' } },
    );
    expect(atualizadas).toMatchObject([{ id: 'conclusao', estado: 'recusada', mensagem: 'Atividade cancelada' }]);
    expect(removidas).toEqual(['outra']);
  });

  it('só tenta de novo o que pode dar certo depois', () => {
    expect(classificar(204).tipo).toBe('ok');
    expect(classificar(0).tipo).toBe('sem-conexao');
    expect(classificar(503).tipo).toBe('sem-conexao');
    expect(classificar(401).tipo).toBe('sem-sessao');
    expect(classificar(409).tipo).toBe('recusada');
  });
});
