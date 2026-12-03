'use client';
import {
  ehLinha, formatarData, formatarNumero, type Geometria, SITUACOES_MAPA, type SituacaoMapa, TIPOS_AREA, TIPOS_ATIVIDADE, type TipoArea,
} from '@cafe/shared';
import dynamic from 'next/dynamic';
import { useCallback, useMemo, useState } from 'react';
import { camposAtividade, type Opcoes } from '@/components/campos-operacao';
import { Formulario } from '@/components/Formulario';
import { type AreaNoMapa, type Desenho, paraLatLng } from '@/components/Mapa';
import { usePropriedade } from '@/components/propriedade';
import { Aviso, Botao, Carregando, Cartao } from '@/components/ui';
import { api } from '@/lib/api';
import { hoje, reais } from '@/lib/formatos';
import { lerArquivoDeMapa } from '@/lib/kml';
import type { Funcionario, Maquina } from '@/lib/tipos-operacao';
import { useDados } from '@/lib/useDados';

// O Leaflet depende do navegador.
const Mapa = dynamic(() => import('@/components/Mapa'), { ssr: false, loading: () => <Carregando /> });

interface Servico { id: string; nome: string; data: string; atrasada: boolean; responsavel: string | null }
interface TalhaoMapa {
  id: string; codigo: string; nome: string; area: string; variedade: string; pes: number | null; anoPlantio: number | null;
  situacao: SituacaoMapa; corresponde: boolean; responsaveis: string[]; temporarios: string[]; pendentes: Servico[]; historico: Servico[];
  estimativaSacas?: string | null; produtividade?: { safra: string; sacas: string; sacasPorHa: string | null }[];
  custoAcumulado?: string | null;
}
interface Area extends AreaNoMapa { areaHa: string | null; comprimentoM: string | null }
interface DadosMapa {
  centro: [number, number] | null;
  safra: { id: string; nome: string; status: string } | null;
  safras: { id: string; nome: string }[];
  talhoes: TalhaoMapa[];
  areas: Area[];
}
interface Edicao { areaId: string | null; tipo: TipoArea; nome: string; talhaoId: string | null; furos: [number, number][][] }

const geometriaDe = (d: Desenho, furos: [number, number][][]): Geometria => {
  const lonLat = d.pontos.map(([lat, lon]) => [lon, lat] as [number, number]);
  return d.linha
    ? { type: 'LineString', coordinates: lonLat }
    : { type: 'Polygon', coordinates: [[...lonLat, lonLat[0]!], ...furos] };
};

export default function PaginaMapa() {
  const { propriedade, permitido } = usePropriedade();
  const base = `/propriedades/${propriedade.id}`;
  const [filtro, setFiltro] = useState({ safraId: '', funcionarioId: '', tipo: '', talhaoId: '' });
  const consulta = new URLSearchParams(Object.entries(filtro).filter(([, v]) => v));
  const { dados, erro, recarregar } = useDados<DadosMapa>(`${base}/mapa?${consulta}`);
  // Mantém o mapa montado enquanto um filtro novo carrega.
  const [anterior, setAnterior] = useState<DadosMapa>();
  if (dados && dados !== anterior) setAnterior(dados);
  const m = dados ?? anterior;

  const [selecionada, setSelecionada] = useState<string | null>(null);
  const [desenho, setDesenho] = useState<Desenho | null>(null);
  const [edicao, setEdicao] = useState<Edicao | null>(null);
  const [importados, setImportados] = useState<{ nome: string; geometria: Geometria; destino: string }[]>([]);
  const [falha, setFalha] = useState('');
  const podeEditar = permitido('editar_lavoura');

  const situacoes = useMemo(
    () => Object.fromEntries((m?.talhoes ?? []).map((t) => [t.id, { situacao: t.situacao, rotulo: t.codigo }])),
    [m],
  );
  const apagados = useMemo(() => new Set((m?.talhoes ?? []).filter((t) => !t.corresponde).map((t) => t.id)), [m]);
  const selecionar = useCallback((a: AreaNoMapa) => setSelecionada(a.id), []);

  if (!m) return <Carregando erro={erro} tentar={recarregar} />;

  const area = m.areas.find((a) => a.id === selecionada);
  const talhao = m.talhoes.find((t) => t.id === area?.talhaoId);
  const semDesenho = m.talhoes.filter((t) => !m.areas.some((a) => a.talhaoId === t.id));

  async function executar(acao: () => Promise<unknown>) {
    setFalha('');
    try {
      await acao();
      await recarregar();
    } catch (e) {
      setFalha((e as Error).message);
    }
  }

  function novoDesenho(tipo: TipoArea = 'TALHAO') {
    setSelecionada(null);
    setImportados([]);
    setEdicao({ areaId: null, tipo, nome: '', talhaoId: null, furos: [] });
    setDesenho({ pontos: [], linha: ehLinha(tipo), selecionado: null });
  }
  function editarContorno(a: Area) {
    const aberto = a.geometria.type === 'LineString' ? a.geometria.coordinates : a.geometria.coordinates[0]!.slice(0, -1);
    setEdicao({
      areaId: a.id, tipo: a.tipo, nome: a.nome, talhaoId: a.talhaoId,
      furos: a.geometria.type === 'Polygon' ? a.geometria.coordinates.slice(1) : [],
    });
    setDesenho({ pontos: paraLatLng(aberto), linha: a.geometria.type === 'LineString', selecionado: null });
  }
  const fecharEdicao = () => {
    setEdicao(null);
    setDesenho(null);
    setFalha('');
  };

  async function salvarDesenho() {
    if (!edicao || !desenho) return;
    const minimo = desenho.linha ? 2 : 3;
    if (desenho.pontos.length < minimo) return setFalha(`Marque ao menos ${minimo} pontos no mapa.`);
    const t = m!.talhoes.find((x) => x.id === edicao.talhaoId);
    const corpo = {
      tipo: edicao.tipo,
      nome: edicao.tipo === 'TALHAO' ? (t ? `${t.codigo} — ${t.nome}`.slice(0, 80) : edicao.nome) : edicao.nome || TIPOS_AREA[edicao.tipo],
      talhaoId: edicao.tipo === 'TALHAO' ? edicao.talhaoId : null,
      geometria: geometriaDe(desenho, edicao.furos),
    };
    if (corpo.tipo === 'TALHAO' && !corpo.talhaoId) return setFalha('Escolha qual talhão está desenhando.');
    await executar(async () => {
      const salva = edicao.areaId ? await api<Area>(`/areas/${edicao.areaId}`, 'PUT', corpo) : await api<Area>(`${base}/areas`, 'POST', corpo);
      setEdicao(null);
      setDesenho(null);
      setSelecionada(salva.id);
    });
  }

  async function importar(arquivo: File) {
    setFalha('');
    fecharEdicao();
    try {
      if (arquivo.size > 5_000_000) throw new Error('Arquivo maior que 5 MB.');
      const itens = lerArquivoDeMapa(await arquivo.text());
      if (!itens.length) throw new Error('Nenhum polígono ou linha encontrado no arquivo.');
      setImportados(itens.map((i) => {
        const nome = i.nome.toLowerCase();
        const t = semDesenho.find((x) => nome && (nome.startsWith(x.codigo.toLowerCase()) || nome === x.nome.toLowerCase()));
        return { ...i, destino: i.geometria.type === 'LineString' ? 'CARREADOR' : t ? `TALHAO:${t.id}` : 'OUTRA' };
      }));
    } catch (e) {
      setFalha((e as Error).message);
    }
  }

  async function salvarImportados() {
    const restantes = [...importados];
    await executar(async () => {
      while (restantes.length) {
        const i = restantes[0]!;
        if (i.destino) {
          const [tipo, talhaoId] = i.destino.split(':') as [TipoArea, string?];
          await api(`${base}/areas`, 'POST', { tipo, talhaoId: talhaoId ?? null, nome: i.nome.slice(0, 80) || TIPOS_AREA[tipo], geometria: i.geometria });
        }
        restantes.shift();
        setImportados([...restantes]);
      }
    });
    await recarregar();
  }

  const seletor = 'min-h-11 rounded-lg border border-linha bg-white px-3 text-sm';

  return (
    <>
      {(falha || erro) && <Aviso>{falha || erro}</Aviso>}
      <div className="flex flex-wrap gap-2">
        <select aria-label="Safra" className={seletor} value={filtro.safraId || m.safra?.id || ''} onChange={(e) => setFiltro((f) => ({ ...f, safraId: e.target.value }))}>
          {m.safras.map((s) => <option key={s.id} value={s.id}>Safra {s.nome}</option>)}
        </select>
        <select aria-label="Tipo de atividade" className={seletor} value={filtro.tipo} onChange={(e) => setFiltro((f) => ({ ...f, tipo: e.target.value }))}>
          <option value="">Todas as atividades</option>
          {Object.entries(TIPOS_ATIVIDADE).map(([v, n]) => <option key={v} value={v}>{n}</option>)}
        </select>
        {permitido('ver_operacao') && <FiltroFuncionario base={base} classe={seletor} valor={filtro.funcionarioId} mudar={(v) => setFiltro((f) => ({ ...f, funcionarioId: v }))} />}
        <select aria-label="Talhão" className={seletor} value={filtro.talhaoId} onChange={(e) => {
          setFiltro((f) => ({ ...f, talhaoId: e.target.value }));
          setSelecionada(m.areas.find((a) => a.talhaoId === e.target.value)?.id ?? null);
        }}>
          <option value="">Todos os talhões</option>
          {(filtro.talhaoId ? anterior?.talhoes ?? m.talhoes : m.talhoes).map((t) => <option key={t.id} value={t.id}>{t.codigo} — {t.nome}</option>)}
        </select>
      </div>

      {podeEditar && !edicao && (
        <div className="flex flex-wrap items-center gap-2">
          <Botao onClick={() => novoDesenho()}>Desenhar área</Botao>
          <label className="inline-flex min-h-11 cursor-pointer items-center rounded-lg border border-linha bg-white px-4 font-medium text-mata focus-within:outline">
            Importar KML ou GeoJSON
            <input type="file" className="sr-only" accept=".kml,.json,.geojson" onChange={(e) => {
              const arquivo = e.target.files?.[0];
              e.target.value = '';
              if (arquivo) void importar(arquivo);
            }} />
          </label>
          {(['kml', 'geojson'] as const).map((f) => (
            <Botao key={f} tipo="secundario" onClick={() => executar(async () => { await api('/eu'); location.assign(`/api${base}/mapa/exportar?formato=${f}`); })}>
              Exportar {f === 'kml' ? 'KML' : 'GeoJSON'}
            </Botao>
          ))}
        </div>
      )}

      {edicao && desenho && (
        <Cartao titulo={edicao.areaId ? `Editando: ${edicao.nome}` : 'Novo desenho'}>
          <p className="mb-3 text-sm text-gray-600">Toque no mapa para marcar os cantos. Arraste um ponto para ajustar; o ponto amarelo cria um novo no meio do lado.</p>
          <div className="mb-3 flex flex-wrap gap-2">
            {!edicao.areaId && (
              <select aria-label="O que está desenhando" className={seletor} value={edicao.tipo} onChange={(e) => {
                const tipo = e.target.value as TipoArea;
                setEdicao({ ...edicao, tipo });
                setDesenho({ ...desenho, linha: ehLinha(tipo) });
              }}>
                {Object.entries(TIPOS_AREA).map(([v, n]) => <option key={v} value={v}>{n}</option>)}
              </select>
            )}
            {edicao.tipo === 'TALHAO' ? !edicao.areaId && (
              <select aria-label="Qual talhão" className={seletor} value={edicao.talhaoId ?? ''} onChange={(e) => setEdicao({ ...edicao, talhaoId: e.target.value || null })}>
                <option value="">Qual talhão?</option>
                {semDesenho.map((t) => <option key={t.id} value={t.id}>{t.codigo} — {t.nome}</option>)}
              </select>
            ) : (
              <input aria-label="Nome da área" placeholder="Nome, número ou código" className={seletor} value={edicao.nome} onChange={(e) => setEdicao({ ...edicao, nome: e.target.value })} />
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <Botao onClick={salvarDesenho}>Salvar contorno ({desenho.pontos.length} pontos)</Botao>
            <Botao tipo="secundario" disabled={!desenho.pontos.length} onClick={() => setDesenho({
              ...desenho, selecionado: null,
              pontos: desenho.pontos.filter((_, i) => i !== (desenho.selecionado ?? desenho.pontos.length - 1)),
            })}>
              {desenho.selecionado === null ? 'Desfazer último ponto' : `Remover ponto ${desenho.selecionado + 1}`}
            </Botao>
            <Botao tipo="secundario" onClick={fecharEdicao}>Cancelar</Botao>
          </div>
        </Cartao>
      )}

      {importados.length > 0 && (
        <Cartao titulo={`Importar ${importados.length} contorno(s)`}>
          <ul className="mb-3 space-y-2">
            {importados.map((i, n) => (
              <li key={n} className="flex flex-wrap items-center gap-2 text-sm">
                <span className="min-w-40">{i.nome || `Contorno ${n + 1}`}</span>
                <select aria-label={`Destino de ${i.nome}`} className={seletor} value={i.destino} onChange={(e) => setImportados((l) => l.map((x, j) => (j === n ? { ...x, destino: e.target.value } : x)))}>
                  <option value="">Não importar</option>
                  {i.geometria.type === 'LineString' ? (
                    <><option value="CARREADOR">{TIPOS_AREA.CARREADOR}</option><option value="ESTRADA">{TIPOS_AREA.ESTRADA}</option></>
                  ) : (
                    <>
                      {(['PERIMETRO', 'RESERVA', 'PASTAGEM', 'OUTRA'] as const).map((t) => <option key={t} value={t}>{TIPOS_AREA[t]}</option>)}
                      {semDesenho.map((t) => <option key={t.id} value={`TALHAO:${t.id}`}>Talhão {t.codigo} — {t.nome}</option>)}
                    </>
                  )}
                </select>
              </li>
            ))}
          </ul>
          <div className="flex gap-2">
            <Botao onClick={salvarImportados}>Salvar no mapa</Botao>
            <Botao tipo="secundario" onClick={() => setImportados([])}>Cancelar</Botao>
          </div>
        </Cartao>
      )}

      <Mapa areas={edicao?.areaId ? m.areas.filter((a) => a.id !== edicao.areaId) : m.areas} situacoes={situacoes} apagados={apagados}
        selecionada={selecionada} desenho={desenho} centro={m.centro} aoSelecionar={selecionar} aoDesenhar={setDesenho} />

      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm" aria-label="Legenda">
        {Object.values(SITUACOES_MAPA).map((s) => (
          <li key={s.rotulo} className="flex items-center gap-1">
            <span className="inline-block size-4 rounded" style={{ background: s.cor }} /> {s.sinal} {s.rotulo}
          </li>
        ))}
      </ul>

      {area && !talhao && (
        <Cartao titulo={area.nome} acoes={podeEditar && !edicao && <AcoesArea editar={() => editarContorno(area)} excluir={() => executar(async () => { await api(`/areas/${area.id}`, 'DELETE'); setSelecionada(null); })} />}>
          <p>{TIPOS_AREA[area.tipo]} · {area.areaHa ? `${formatarNumero(area.areaHa, 4)} ha` : `${formatarNumero(area.comprimentoM, 0)} m`}</p>
        </Cartao>
      )}

      {talhao && area && (
        <FichaTalhao key={talhao.id} base={base} talhao={talhao} area={area} safra={m.safra}
          acoes={podeEditar && !edicao && <AcoesArea editar={() => editarContorno(area)} excluir={() => executar(async () => { await api(`/areas/${area.id}`, 'DELETE'); setSelecionada(null); })} />}
          usarAreaDesenhada={podeEditar ? () => executar(() => api(`/areas/${area.id}/usar-area`, 'POST')) : undefined}
          aoCriar={recarregar} />
      )}

      <Cartao titulo="Talhões">
        <ul className="grid gap-2 sm:grid-cols-2">
          {m.talhoes.filter((t) => t.corresponde).map((t) => {
            const desenhado = m.areas.find((a) => a.talhaoId === t.id);
            return (
              <li key={t.id}>
                <button type="button" disabled={!desenhado} onClick={() => setSelecionada(desenhado!.id)} className="w-full rounded-lg border border-linha p-3 text-left disabled:opacity-70">
                  <span className="mr-2 inline-block size-3 rounded" style={{ background: SITUACOES_MAPA[t.situacao].cor }} />
                  <strong>{t.codigo}</strong> — {t.nome}
                  <span className="block text-sm text-gray-600">{SITUACOES_MAPA[t.situacao].rotulo}{!desenhado && ' · sem desenho no mapa'}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </Cartao>
    </>
  );
}

function AcoesArea({ editar, excluir }: { editar: () => void; excluir: () => void }) {
  return (
    <>
      <Botao tipo="secundario" onClick={editar}>Editar contorno</Botao>
      <Botao tipo="perigo" onClick={() => confirm('Excluir este desenho? O cadastro do talhão é mantido.') && excluir()}>Excluir desenho</Botao>
    </>
  );
}

function FiltroFuncionario({ base, classe, valor, mudar }: { base: string; classe: string; valor: string; mudar: (v: string) => void }) {
  const { dados } = useDados<Funcionario[]>(`${base}/funcionarios`);
  return (
    <select aria-label="Funcionário" className={classe} value={valor} onChange={(e) => mudar(e.target.value)}>
      <option value="">Toda a equipe</option>
      {dados?.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}
    </select>
  );
}

function FichaTalhao({ base, talhao: t, area, safra, acoes, usarAreaDesenhada, aoCriar }: {
  base: string; talhao: TalhaoMapa; area: Area; safra: DadosMapa['safra']; acoes: React.ReactNode;
  usarAreaDesenhada?: () => void; aoCriar: () => Promise<unknown>;
}) {
  const { permitido } = usePropriedade();
  const [criando, setCriando] = useState(false);
  const divergente = area.areaHa && Math.abs(Number(area.areaHa) - Number(t.area)) > 0.01;
  const contorno = area.geometria.type === 'Polygon' ? area.geometria.coordinates[0]!.slice(0, -1) : [];
  const centro = contorno.length
    ? `${(contorno.reduce((s, p) => s + p[1], 0) / contorno.length).toFixed(5)}; ${(contorno.reduce((s, p) => s + p[0], 0) / contorno.length).toFixed(5)}`
    : '—';
  const itens: [string, string][] = [
    ['Área informada', `${formatarNumero(t.area, 4)} ha`],
    ['Área desenhada', `${formatarNumero(area.areaHa, 4)} ha`],
    ['Variedade', t.variedade],
    ['Pés', formatarNumero(t.pes)],
    ['Idade da lavoura', t.anoPlantio ? `${new Date().getFullYear() - t.anoPlantio} anos` : 'sem dados'],
    ['Centro aproximado', centro],
    ['Responsáveis', t.responsaveis.join(', ') || 'não definido'],
    ...(t.temporarios.length ? [['Responsáveis por serviço', t.temporarios.join(', ')] as [string, string]] : []),
    ...(t.estimativaSacas !== undefined ? [['Produção estimada', `${formatarNumero(t.estimativaSacas)} sacas`] as [string, string]] : []),
    ...(t.custoAcumulado !== undefined ? [['Custos acumulados (todas as safras)', reais(t.custoAcumulado)] as [string, string]] : []),
  ];
  const lista = (titulo: string, servicos: Servico[]) => (
    <div>
      <h3 className="font-medium">{titulo}</h3>
      {servicos.length === 0 ? <p className="text-sm text-gray-600">Nenhum.</p> : (
        <ul className="text-sm">
          {servicos.map((s) => <li key={s.id}>{s.atrasada && '⚠ '}{formatarData(s.data)} — {s.nome}{s.responsavel && ` (${s.responsavel})`}</li>)}
        </ul>
      )}
    </div>
  );

  return (
    <Cartao titulo={`${t.codigo} — ${t.nome}`} acoes={acoes}>
      <p className="mb-2 text-sm font-medium">{SITUACOES_MAPA[t.situacao].sinal} {SITUACOES_MAPA[t.situacao].rotulo}</p>
      <dl className="mb-3 grid gap-2 sm:grid-cols-3">
        {itens.map(([rotulo, valor]) => <div key={rotulo}><dt className="text-xs text-gray-600">{rotulo}</dt><dd>{valor}</dd></div>)}
      </dl>
      {divergente && usarAreaDesenhada && (
        <div className="mb-3 space-y-2">
          <Aviso tom="info">A área desenhada difere da informada. Vale a informada até você escolher a outra.</Aviso>
          <Botao tipo="secundario" onClick={() => confirm('Passar a usar a área desenhada no cadastro do talhão? Safras já lançadas não mudam.') && usarAreaDesenhada()}>
            Usar a área desenhada
          </Botao>
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        {lista('Serviços pendentes', t.pendentes)}
        {lista('Histórico de atividades', t.historico)}
      </div>
      {t.produtividade && t.produtividade.length > 0 && (
        <p className="mt-3 text-sm">Produtividade: {t.produtividade.map((p) => `${p.safra}: ${formatarNumero(p.sacasPorHa)} sacas/ha`).join(' · ')}</p>
      )}
      {permitido('editar_operacao') && safra && safra.status !== 'ENCERRADA' && (
        <div className="mt-3">
          {!criando ? <Botao onClick={() => setCriando(true)}>Nova atividade neste talhão</Botao> : (
            <NovaAtividade base={base} safraId={safra.id} talhaoId={t.id} fechar={() => setCriando(false)} aoCriar={aoCriar} />
          )}
        </div>
      )}
    </Cartao>
  );
}

function NovaAtividade({ base, safraId, talhaoId, fechar, aoCriar }: {
  base: string; safraId: string; talhaoId: string; fechar: () => void; aoCriar: () => Promise<unknown>;
}) {
  const funcionarios = useDados<Funcionario[]>(`${base}/funcionarios`);
  const maquinas = useDados<Maquina[]>(`${base}/maquinas`);
  const { permitido } = usePropriedade();
  const op = (l?: { id: string; nome: string }[]): Opcoes => (l ?? []).map((x) => [x.id, x.nome]);
  return (
    <Formulario
      inicial={{ data: hoje(), prioridade: 'MEDIA' }}
      cancelar={fechar}
      campos={camposAtividade({ talhoes: [], funcionarios: op(funcionarios.dados), maquinas: op(maquinas.dados), comCustos: permitido('editar_financeiro') })
        .filter((c) => c.nome !== 'talhaoId')}
      enviar={async (c) => {
        await api(`/safras/${safraId}/atividades`, 'POST', { ...c, talhaoId });
        fechar();
        await aoCriar();
      }}
    />
  );
}
