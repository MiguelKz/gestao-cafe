/**
 * Adaptadores de cotação. Cada fonte vira uma lista { data, valor }.
 * Nenhum valor é inventado: se a fonte falhar, fica o último guardado, marcado pela data.
 */
import { db } from './db';

export type BuscarJson = (url: string, cabecalhos?: Record<string, string>) => Promise<unknown>;

export const buscarJsonHttp: BuscarJson = async (url, cabecalhos) => {
  const r = await fetch(url, { headers: { accept: 'application/json', ...cabecalhos }, signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
};

interface Fonte {
  ativo: 'DOLAR' | 'CAFE_FISICO';
  nome: string;
  buscar: (buscarJson: BuscarJson) => Promise<{ data: string; valor: number }[]>;
}

const br = (d: Date) => d.toISOString().slice(0, 10).split('-').reverse().join('/');

/** Banco Central, SGS série 1: dólar PTAX de venda, publicado uma vez por dia útil. */
const ptax: Fonte = {
  ativo: 'DOLAR',
  nome: 'Banco Central do Brasil — PTAX venda (SGS 1)',
  buscar: async (buscarJson) => {
    const fim = new Date();
    const inicio = new Date(fim.getTime() - 400 * 86_400_000);
    const dados = await buscarJson(
      `https://api.bcb.gov.br/dados/serie/bcdata.sgs.1/dados?formato=json&dataInicial=${br(inicio)}&dataFinal=${br(fim)}`,
    );
    if (!Array.isArray(dados)) throw new Error('resposta inesperada');
    return dados.map((d) => ({ data: String(d.data).split('/').reverse().join('-'), valor: Number(d.valor) }));
  },
};

/**
 * Café: só com um provedor que você tenha licença para usar. O endereço deve responder
 * [{ "data": "AAAA-MM-DD", "valor": 0.00 }] em reais por saca de 60 kg.
 */
function cafeContratado(): Fonte | null {
  const url = process.env.COTACAO_CAFE_URL;
  if (!url) return null;
  const token = process.env.COTACAO_CAFE_TOKEN;
  return {
    ativo: 'CAFE_FISICO',
    nome: process.env.COTACAO_CAFE_FONTE || 'Provedor de café contratado',
    buscar: async (buscarJson) => {
      const dados = await buscarJson(url, token ? { authorization: `Bearer ${token}` } : undefined);
      if (!Array.isArray(dados)) throw new Error('resposta inesperada');
      return dados.map((d) => ({ data: String(d.data), valor: Number(d.valor) }));
    },
  };
}

export const cafeAutomatico = () => cafeContratado() !== null;

const INTERVALO = 6 * 3_600_000;
const tentativas = new Map<string, number>();
export const esquecerTentativas = () => tentativas.clear();

/** Intervalo mínimo quando alguém pede pelo botão. A consulta vale para todos, então não repete a cada clique. */
const INTERVALO_PEDIDO = 60_000;

/** Atualiza no máximo a cada 6 horas. Devolve avisos quando uma fonte falha. */
export const atualizarCotacoes = (buscarJson: BuscarJson) => consultar(buscarJson, [ptax, cafeContratado()], INTERVALO);

/** A pedido: o valor de mercado do momento e, se houver novidade, a PTAX do Banco Central. */
export async function atualizarDolar(buscarJson: BuscarJson): Promise<string[]> {
  const avisos = await consultarDolarAgora(buscarJson);
  return [...avisos, ...(await consultar(buscarJson, [ptax], INTERVALO_PEDIDO))];
}

/**
 * Dólar comercial do momento, pela AwesomeAPI. Só é consultado quando alguém pede.
 * Sem chave o provedor repete a mesma resposta por 1 minuto; com AWESOMEAPI_KEY (gratuita), não.
 * Fica guardado à parte da PTAX, que continua sendo a referência dos cálculos e do histórico.
 */
const AGORA = { escopo: 'global', ativo: 'DOLAR_AGORA' };
const FONTE_AGORA = 'AwesomeAPI — dólar comercial (venda)';

async function consultarDolarAgora(buscarJson: BuscarJson): Promise<string[]> {
  const chave = process.env.AWESOMEAPI_KEY;
  if (Date.now() - (tentativas.get(AGORA.ativo) ?? 0) < (chave ? 5_000 : 30_000)) return [];
  tentativas.set(AGORA.ativo, Date.now());
  try {
    const dados = (await buscarJson(
      'https://economia.awesomeapi.com.br/json/last/USD-BRL',
      chave ? { 'x-api-key': chave } : undefined,
    )) as { USDBRL?: { ask?: string; timestamp?: string } } | null;
    const valor = Number(dados?.USDBRL?.ask);
    const marca = Number(dados?.USDBRL?.timestamp);
    // A documentação mostra o horário ora em segundos, ora em milissegundos.
    const hora = new Date(marca > 1e12 ? marca : marca * 1000);
    if (!(valor > 0) || !Number.isFinite(valor) || !(marca > 0) || Number.isNaN(hora.getTime())) throw new Error('resposta inesperada');
    const data = new Date(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(hora));
    // Uma linha por dia, sempre com o último valor consultado.
    await db.cotacao.upsert({
      where: { escopo_ativo_data: { ...AGORA, data } },
      create: { ...AGORA, data, valor, fonte: FONTE_AGORA, obtidaEm: hora },
      update: { valor, obtidaEm: hora },
    });
    return [];
  } catch (erro) {
    console.error('Falha no dólar em tempo real:', (erro as Error).message);
    return ['Não foi possível consultar o dólar agora. Mostrando o último valor guardado.'];
  }
}

/** Último valor de mercado consultado, com o horário da negociação. */
export async function dolarAgora() {
  const c = await db.cotacao.findFirst({ where: AGORA, orderBy: { data: 'desc' } });
  return c && { valor: c.valor.toString(), data: c.data.toISOString().slice(0, 10), hora: c.obtidaEm, fonte: c.fonte };
}

async function consultar(buscarJson: BuscarJson, fontes: (Fonte | null)[], intervalo: number): Promise<string[]> {
  const avisos: string[] = [];
  for (const fonte of fontes) {
    if (!fonte) continue;
    const ultima = await db.cotacao.findFirst({ where: { escopo: 'global', ativo: fonte.ativo }, orderBy: { obtidaEm: 'desc' } });
    const recente = Math.max(ultima?.obtidaEm.getTime() ?? 0, tentativas.get(fonte.ativo) ?? 0);
    if (Date.now() - recente < intervalo) continue;
    tentativas.set(fonte.ativo, Date.now());
    try {
      const pontos = (await fonte.buscar(buscarJson)).filter(
        (p) => /^\d{4}-\d{2}-\d{2}$/.test(p.data) && Number.isFinite(p.valor) && p.valor > 0,
      );
      if (!pontos.length) throw new Error('sem dados');
      const agora = new Date();
      await db.cotacao.createMany({
        data: pontos.map((p) => ({ escopo: 'global', ativo: fonte.ativo, data: new Date(p.data), valor: p.valor, fonte: fonte.nome, obtidaEm: agora })),
        skipDuplicates: true,
      });
      // Marca a consulta mesmo quando não há ponto novo.
      await db.cotacao.updateMany({
        where: { escopo: 'global', ativo: fonte.ativo, data: new Date(pontos.at(-1)!.data) },
        data: { obtidaEm: agora },
      });
    } catch (erro) {
      console.error(`Falha na cotação ${fonte.ativo}:`, (erro as Error).message);
      avisos.push(`Não foi possível consultar ${fonte.nome}. Mostrando o último valor guardado.`);
    }
  }
  return avisos;
}
