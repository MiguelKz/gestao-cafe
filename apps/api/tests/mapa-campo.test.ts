import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import { db } from '../src/shared/db';
import { contaComLavoura, convidar } from './apoio';

afterAll(() => db.$disconnect());

// Quadrado de ~0,003° perto de Patrocínio (MG): cerca de 10,5 por 11,1 km² / 1000.
const quadrado = (lon = -46.99, lat = -18.94, lado = 0.003) => ({
  type: 'Polygon',
  coordinates: [[[lon, lat], [lon + lado, lat], [lon + lado, lat + lado], [lon, lat + lado], [lon, lat]]],
});

async function cenario() {
  const c = await contaComLavoura();
  await c.nav.put(`/api/safras/${c.s.id}/talhoes/${c.t.id}`, { area: '10', variedade: 'Mundo Novo', situacao: 'PRODUCAO' }).expect(200);
  const operador = await convidar(c, 'OPERADOR');
  const usuario = await db.usuario.findUniqueOrThrow({ where: { email: operador.email } });
  const f = (await c.nav.post(`/api/propriedades/${c.p.id}/funcionarios`, { nome: 'João', funcao: 'Tratorista', contratacao: 'HORISTA', usuarioId: usuario.id })).body;
  const areas = `/api/propriedades/${c.p.id}/areas`;
  const desenhar = (extra: object = {}) =>
    c.nav.post(areas, { tipo: 'TALHAO', nome: 'T01', talhaoId: c.t.id, geometria: quadrado(), ...extra });
  const mapa = async (consulta = '', nav = c.nav) => (await nav.get(`/api/propriedades/${c.p.id}/mapa${consulta}`).expect(200)).body;
  const atividade = async (extra: object = {}) =>
    (await c.nav.post(`/api/safras/${c.s.id}/atividades`, { nome: 'Roçar', tipo: 'ROCAGEM', data: '2020-01-01', talhaoId: c.t.id, responsavelId: f.id, ...extra }).expect(201)).body.id as string;
  return { ...c, operador, f, desenhar, mapa, atividade };
}

describe('mapa', () => {
  it('calcula a área em hectares e só troca a informada quando o usuário escolhe', async () => {
    const c = await cenario();
    const area = (await c.desenhar().expect(201)).body;
    // 0,003° ≈ 315,9 m de longitude por 332,1 m de latitude ≈ 10,5 ha.
    expect(Number(area.areaHa)).toBeGreaterThan(10.3);
    expect(Number(area.areaHa)).toBeLessThan(10.7);
    expect((await c.mapa()).talhoes[0].area).toBe('10');
    await c.nav.post(`/api/areas/${area.id}/usar-area`).expect(204);
    expect((await c.mapa()).talhoes[0].area).toBe(area.areaHa);
    const detalhe = (await c.nav.get(`/api/safras/${c.s.id}`)).body;
    expect(detalhe.talhoes[0].area).toBe('10');
  });

  it('recusa contorno cruzado, talhão repetido e segundo perímetro', async () => {
    const c = await cenario();
    const cruzado = { type: 'Polygon', coordinates: [[[0, 0], [1, 1], [1, 0], [0, 1], [0, 0]]] };
    await c.desenhar({ geometria: cruzado }).expect(400);
    await c.desenhar().expect(201);
    await c.desenhar().expect(409);
    const perimetro = { tipo: 'PERIMETRO', nome: 'Fazenda', talhaoId: null, geometria: quadrado(-47, -19, 0.02) };
    await c.desenhar(perimetro).expect(201);
    await c.desenhar(perimetro).expect(409);
    const estrada = (await c.desenhar({ tipo: 'ESTRADA', nome: 'Acesso', talhaoId: null, geometria: { type: 'LineString', coordinates: [[-46.99, -18.94], [-46.98, -18.94]] } }).expect(201)).body;
    expect(estrada.areaHa).toBeNull();
    expect(Number(estrada.comprimentoM)).toBeGreaterThan(1000);
    const kml = await c.nav.get(`/api/propriedades/${c.p.id}/mapa/exportar?formato=kml`).expect(200);
    expect(kml.headers['content-disposition']).toContain('mapa.kml');
  });

  it('colore pelo serviço e filtra por tipo e funcionário', async () => {
    const c = await cenario();
    expect((await c.mapa()).talhoes[0].situacao).toBe('SEM_ATIVIDADE');
    await c.atividade();
    let [t] = (await c.mapa()).talhoes;
    expect(t).toMatchObject({ situacao: 'ATRASADO', temporarios: ['João'], corresponde: true });
    [t] = (await c.mapa('?tipo=PODA')).talhoes;
    expect(t).toMatchObject({ situacao: 'SEM_ATIVIDADE', corresponde: false });
    [t] = (await c.mapa(`?funcionarioId=${c.f.id}`)).talhoes;
    expect(t.corresponde).toBe(true);
  });

  it('operador vê só os próprios talhões e sem custos; outra conta não acessa', async () => {
    const c = await cenario();
    await c.desenhar().expect(201);
    expect((await c.mapa('', c.operador.nav)).talhoes).toHaveLength(0);
    await c.atividade();
    const visto = await c.mapa('', c.operador.nav);
    expect(visto.talhoes).toHaveLength(1);
    expect(visto.talhoes[0]).not.toHaveProperty('custoAcumulado');
    expect(visto.talhoes[0]).not.toHaveProperty('produtividade');
    await c.operador.nav.post(`/api/propriedades/${c.p.id}/areas`, {}).expect(403);
    await c.operador.nav.get(`/api/propriedades/${c.p.id}/mapa/exportar?formato=kml`).expect(403);

    const outro = await cenario();
    const area = (await db.areaMapa.findFirstOrThrow({ where: { propriedadeId: c.p.id } })).id;
    await outro.nav.get(`/api/propriedades/${c.p.id}/mapa`).expect(404);
    await outro.nav.delete(`/api/areas/${area}`).expect(404);
    await outro.desenhar({ talhaoId: c.t.id }).expect(400);
  });
});

describe('sincronização do campo', () => {
  const conclusao = { data: '2026-10-05', inicio: '08:00', fim: '12:00' };
  const comOperacao = (c: Awaited<ReturnType<typeof cenario>>, url: string, id: string, corpo: object) =>
    c.operador.nav.post(url, corpo).set('x-operacao', id);

  it('repetir o mesmo envio não duplica horas nem falha', async () => {
    const c = await cenario();
    const atividade = await c.atividade();
    const op = randomUUID();
    await comOperacao(c, `/api/atividades/${atividade}/concluir`, op, conclusao).expect(204);
    await comOperacao(c, `/api/atividades/${atividade}/concluir`, op, conclusao).expect(204);
    expect(await db.apontamento.count({ where: { atividadeId: atividade } })).toBe(1);
    // Um envio NOVO para atividade já concluída é conflito.
    await comOperacao(c, `/api/atividades/${atividade}/concluir`, randomUUID(), conclusao).expect(409);

    const horas = randomUUID();
    const corpo = { funcionarioId: c.f.id, data: '2026-10-06', inicio: '08:00', fim: '09:00' };
    await comOperacao(c, `/api/safras/${c.s.id}/apontamentos`, horas, corpo).expect(201);
    await comOperacao(c, `/api/safras/${c.s.id}/apontamentos`, horas, corpo).expect(204);
  });

  it('envio recusado não fica marcado como aplicado', async () => {
    const c = await cenario();
    const atividade = await c.atividade();
    await c.nav.post(`/api/atividades/${atividade}/status`, { status: 'CANCELADA' }).expect(204);
    const op = randomUUID();
    await comOperacao(c, `/api/atividades/${atividade}/concluir`, op, conclusao).expect(409);
    await comOperacao(c, `/api/atividades/${atividade}/concluir`, op, conclusao).expect(409);
  });

  it('entrega o pacote do campo só com o que é da pessoa', async () => {
    const c = await cenario();
    await c.atividade({ custoPrevisto: '900' });
    const pacote = (await c.operador.nav.get('/api/campo').expect(200)).body;
    expect(pacote.propriedades).toHaveLength(1);
    expect(pacote.propriedades[0].atividades[0]).not.toHaveProperty('custoPrevisto');
    expect((await c.nav.get('/api/campo')).body.propriedades).toHaveLength(0);
  });

  it('guarda fotos uma vez, só imagens, visíveis a quem pode', async () => {
    const c = await cenario();
    const atividade = await c.atividade();
    const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(100)]);
    const op = randomUUID();
    const enviar = (corpo: Buffer, id = op) =>
      c.operador.nav.post(`/api/atividades/${atividade}/fotos`).set('content-type', 'image/jpeg').set('x-operacao', id).send(corpo as never);
    const { id } = (await enviar(jpeg).expect(201)).body;
    await enviar(jpeg).expect(204);
    await enviar(Buffer.from('<svg onload=alert(1)>'), randomUUID()).expect(400);
    expect(await db.foto.count({ where: { atividadeId: atividade } })).toBe(1);
    await c.nav.get(`/api/fotos/${id}`).expect(200);
    await (await cenario()).nav.get(`/api/fotos/${id}`).expect(404);
    await (await convidar(c, 'OPERADOR')).nav.get(`/api/fotos/${id}`).expect(404);
  });
});
