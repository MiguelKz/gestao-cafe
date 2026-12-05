'use client';
import { type Acao, formatarData, formatarNumero, type IndicadoresSafra, pode } from '@cafe/shared';
import { ArrowRight, CalendarPlus, CircleCheck, Map as MapIcon, Receipt, TriangleAlert, Wheat, Wrench } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { camposPropriedade } from '@/components/campos';
import { Formulario } from '@/components/Formulario';
import { CartaoCotacao, HistoricoCotacao, type Panorama } from '@/components/Mercado';
import { usePropriedade } from '@/components/propriedade';
import { Aviso, Botao, Carregando, Cartao, Indicador } from '@/components/ui';
import { api } from '@/lib/api';
import { reais } from '@/lib/formatos';
import type { Safra } from '@/lib/tipos';
import { useDados } from '@/lib/useDados';

export default function VisaoGeral() {
  const { propriedade: p, recarregar, permitido } = usePropriedade();
  const [editando, setEditando] = useState(false);
  const [erro, setErro] = useState('');

  if (p.perfil === 'OPERADOR') {
    return (
      <div className="space-y-3">
        <Link className="block rounded-2xl bg-mata p-6 text-center text-xl font-semibold text-white shadow-lg" href={`/propriedades/${p.id}/minhas`}>
          Ver minhas atividades
        </Link>
        <Link className="block rounded-2xl border border-linha bg-white p-5 text-center text-lg font-semibold text-mata" href={`/mensagens?propriedade=${p.id}`}>
          Falar com o proprietário
        </Link>
      </div>
    );
  }

  async function alternarArquivo() {
    const acao = p.arquivadaEm ? 'restaurar' : 'arquivar';
    if (acao === 'arquivar' && !confirm('Arquivar esta propriedade? Ela sai da lista, e nada é apagado.')) return;
    try {
      await api(`/propriedades/${p.id}/${acao}`, 'POST');
      await recarregar();
    } catch (e) {
      setErro((e as Error).message);
    }
  }

  const dados = [
    ['Proprietário', p.nomeProprietario],
    ['Coordenadas', p.latitude != null && p.longitude != null ? `${p.latitude}; ${p.longitude}` : null],
    ['Fuso horário', p.fuso],
    ['Características', p.caracteristicas],
    ['Observações', p.observacoes],
  ] as const;

  return (
    <>
      {erro && <Aviso>{erro}</Aviso>}
      <Atalhos id={p.id} permitido={permitido} />
      {pode(p.perfil, p.permissoes, 'ver_financeiro') && <ResumoSafra id={p.id} />}
      {pode(p.perfil, p.permissoes, 'ver_operacao') && <ResumoOperacao id={p.id} />}
      <MercadoResumo id={p.id} />
      <h2 className="text-xl font-bold text-mata">Sua fazenda</h2>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Indicador rotulo="Área total" valor={`${formatarNumero(p.areaTotal)} ha`} />
        <Indicador rotulo="Área de café" valor={`${formatarNumero(p.areaCafe)} ha`} />
        <Indicador rotulo="Talhões ativos" valor={p.resumo?.talhoes ?? 0} />
        <Indicador rotulo="Área dos talhões" valor={p.resumo?.areaTalhoes ? `${formatarNumero(p.resumo.areaTalhoes)} ha` : 'sem dados'} ajuda="Soma dos talhões ativos" />
        <Indicador rotulo="Pés informados" valor={formatarNumero(p.pesInformados)} ajuda="Valor do cadastro da propriedade" />
        <Indicador rotulo="Pés nos talhões" valor={formatarNumero(p.resumo?.pesTalhoes)} ajuda="Soma dos talhões ativos" />
      </div>
      <Cartao
        titulo="Cadastro"
        acoes={permitido('editar_propriedade') && !editando && (
          <>
            {!p.arquivadaEm && <Botao tipo="secundario" onClick={() => setEditando(true)}>Editar</Botao>}
            <Botao tipo={p.arquivadaEm ? 'secundario' : 'perigo'} onClick={alternarArquivo}>
              {p.arquivadaEm ? 'Restaurar' : 'Arquivar'}
            </Botao>
          </>
        )}
      >
        {editando ? (
          <Formulario
            campos={camposPropriedade}
            inicial={{ ...p }}
            cancelar={() => setEditando(false)}
            enviar={async (campos) => {
              await api(`/propriedades/${p.id}`, 'PUT', campos);
              await recarregar();
              setEditando(false);
            }}
          />
        ) : (
          <dl className="grid gap-3 sm:grid-cols-2">
            {dados.map(([rotulo, valor]) => (
              <div key={rotulo}>
                <dt className="text-sm text-gray-600">{rotulo}</dt>
                <dd className="whitespace-pre-wrap">{valor || 'sem dados'}</dd>
              </div>
            ))}
          </dl>
        )}
      </Cartao>
    </>
  );
}

interface Resumo {
  funcionarios: number; maquinas: number; manutencoesVencidas: string[]; pendentes: number; atrasadas: number;
  proximas: { id: string; nome: string; data: string; talhao: { codigo: string } | null }[];
}

function ResumoOperacao({ id }: { id: string }) {
  const { dados: r, erro, recarregar } = useDados<Resumo>(`/propriedades/${id}/resumo-operacao`);
  if (!r) return <Carregando erro={erro} tentar={recarregar} />;
  const tudoEmDia = r.atrasadas === 0 && r.manutencoesVencidas.length === 0;
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Cartao titulo="Precisa da sua atenção">
        {tudoEmDia ? (
          <p className="flex items-center gap-2 rounded-xl bg-broto p-3 text-mata">
            <CircleCheck className="size-6 shrink-0" aria-hidden="true" /> Nada atrasado. Tudo em dia.
          </p>
        ) : (
          <ul className="space-y-2">
            {r.atrasadas > 0 && (
              <li className="flex items-center gap-3 rounded-xl bg-red-50 p-3 text-cereja">
                <TriangleAlert className="size-6 shrink-0" aria-hidden="true" />
                <strong>{r.atrasadas} {r.atrasadas === 1 ? 'serviço atrasado' : 'serviços atrasados'}</strong>
              </li>
            )}
            {r.manutencoesVencidas.length > 0 && (
              <li className="flex items-center gap-3 rounded-xl bg-amber-50 p-3 text-amber-900">
                <Wrench className="size-6 shrink-0" aria-hidden="true" />
                Manutenção vencida: {r.manutencoesVencidas.join(', ')}
              </li>
            )}
          </ul>
        )}
        <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
          {([['Serviços pendentes', r.pendentes], ['Funcionários', r.funcionarios], ['Máquinas', r.maquinas]] as const).map(([rotulo, valor]) => (
            <div key={rotulo} className="rounded-xl bg-areia p-2">
              <dd className="text-2xl font-bold text-mata">{valor}</dd>
              <dt className="text-xs text-gray-600">{rotulo}</dt>
            </div>
          ))}
        </dl>
      </Cartao>
      <Cartao titulo="Próximas atividades" acoes={<Link className="text-sm font-semibold text-mata underline" href={`/propriedades/${id}/atividades`}>Abrir agenda</Link>}>
        {r.proximas.length === 0 ? <p className="text-gray-600">Nada programado.</p> : (
          <ul className="divide-y divide-linha">
            {r.proximas.map((a) => (
              <li key={a.id} className="flex items-center gap-3 py-2">
                <span className="w-14 shrink-0 rounded-xl bg-broto py-1 text-center text-sm font-bold text-mata">{formatarData(a.data).slice(0, 5)}</span>
                <span>{a.nome}{a.talhao && <span className="text-gray-500"> · {a.talhao.codigo}</span>}</span>
              </li>
            ))}
          </ul>
        )}
      </Cartao>
    </div>
  );
}

function Atalhos({ id, permitido }: { id: string; permitido: (acao: Acao) => boolean }) {
  const itens = [
    { acao: 'editar_financeiro', href: 'despesas', texto: 'Lançar gasto', icone: Receipt },
    { acao: 'editar_lavoura', href: 'producao', texto: 'Registrar colheita', icone: Wheat },
    { acao: 'editar_operacao', href: 'atividades', texto: 'Programar serviço', icone: CalendarPlus },
    { acao: 'ver_propriedade', href: 'mapa', texto: 'Abrir mapa', icone: MapIcon },
  ] as const;
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
      {itens.filter((i) => permitido(i.acao)).map(({ href, texto, icone: Icone }) => (
        <Link
          key={href}
          href={`/propriedades/${id}/${href}`}
          className="flex min-h-24 flex-col items-center justify-center gap-2 rounded-2xl border border-linha bg-white p-3 text-center font-semibold text-mata shadow-sm shadow-torra/5 transition hover:border-folha hover:bg-broto"
        >
          <Icone className="size-7" aria-hidden="true" />
          {texto}
        </Link>
      ))}
    </div>
  );
}

/** A primeira pergunta do produtor: quanto custa a saca. */
function ResumoSafra({ id }: { id: string }) {
  const safras = useDados<Safra[]>(`/propriedades/${id}/safras`);
  const safra = safras.dados?.find((s) => s.status === 'ABERTA') ?? safras.dados?.[0];
  if (!safra) return null;
  return <NumerosDaSafra key={safra.id} id={id} safra={safra} />;
}

function NumerosDaSafra({ id, safra }: { id: string; safra: Safra }) {
  const { dados: r, erro, recarregar } = useDados<IndicadoresSafra>(`/safras/${safra.id}/indicadores`);
  if (!r) return <Carregando erro={erro} tentar={recarregar} />;
  const real = r.base === 'REAL';
  const custo = real ? r.custoPorSaca : r.custoEstimadoPorSaca;
  const numeros = [
    ['Custo por hectare', reais(r.custoPorHa), 'gasto até agora'],
    ['Produção', real ? `${formatarNumero(r.sacasColhidas)} sacas` : `${formatarNumero(r.sacasEstimadas)} sacas`, real ? 'colhida' : 'estimada'],
    ['Resultado da safra', reais(r.resultado), r.resultadoDefinitivo ? 'definitivo' : r.resultado === null ? 'informe um preço no detalhe' : 'estimado'],
  ] as const;
  return (
    <section className="overflow-hidden rounded-2xl bg-mata-escura text-white shadow-lg shadow-torra/10">
      <div className="grid gap-6 p-5 sm:p-6 md:grid-cols-[1.1fr_2fr]">
        <div>
          <p className="text-sm text-green-100">Safra {safra.nome} · Custo por saca</p>
          <p className="mt-1 font-titulo text-4xl font-bold text-ouro">{reais(custo)}</p>
          <p className="text-sm text-green-100">
            {custo === null ? 'Lance despesas e produção para calcular' : real ? (r.custoDefinitivo ? 'Valor definitivo' : 'Parcial: safra ainda aberta') : 'Estimado pelo orçamento e pela produção prevista'}
          </p>
          <Link href={`/propriedades/${id}/painel`} className="mt-3 inline-flex min-h-11 items-center gap-1 rounded-xl bg-white px-4 font-semibold text-mata-escura hover:bg-broto">
            Ver detalhes <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        </div>
        <dl className="grid content-center gap-3 sm:grid-cols-3">
          {numeros.map(([rotulo, valor, nota]) => (
            <div key={rotulo} className="rounded-xl bg-white/10 p-3">
              <dt className="text-sm text-green-100">{rotulo}</dt>
              <dd className="text-xl font-bold">{valor}</dd>
              <dd className="text-xs text-green-100">{nota}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

function MercadoResumo({ id }: { id: string }) {
  const { dados: m } = useDados<Panorama>(`/propriedades/${id}/mercado?dias=30`);
  if (!m) return null;
  return (
    <Cartao titulo="Mercado" acoes={<Link className="text-mata underline" href={`/propriedades/${id}/mercado`}>Ver histórico</Link>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <CartaoCotacao ativo="CAFE_FISICO" resumo={m.cafe} />
        <CartaoCotacao ativo="DOLAR" resumo={m.dolar} />
      </div>
      {m.cafe.historico.length > 0 && <div className="mt-4"><HistoricoCotacao ativo="CAFE_FISICO" resumo={m.cafe} dias={30} /></div>}
    </Cartao>
  );
}
