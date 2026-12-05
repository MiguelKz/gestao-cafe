'use client';
import { type Acao, formatarData, formatarNumero, type IndicadoresSafra, pode } from '@cafe/shared';
import Link from 'next/link';
import { useState } from 'react';
import { camposPropriedade } from '@/components/campos';
import { Formulario } from '@/components/Formulario';
import { AtualizarDolar, CartaoCotacao, HistoricoCotacao, type Panorama } from '@/components/Mercado';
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
      <div className="flex flex-col gap-3 sm:flex-row">
        <Link className="rounded bg-cafe px-5 py-4 text-center text-lg font-medium text-white" href={`/propriedades/${p.id}/minhas`}>
          Ver minhas atividades
        </Link>
        <Link className="rounded border border-gray-400 bg-white px-5 py-4 text-center text-lg font-medium" href={`/mensagens?propriedade=${p.id}`}>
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
      <h2 className="text-lg font-bold uppercase">Área e plantio</h2>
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
      <Cartao titulo="Pendências">
        {tudoEmDia ? (
          <p>Nada atrasado.</p>
        ) : (
          <ul className="space-y-1">
            {r.atrasadas > 0 && (
              <li className="font-semibold text-cereja">{r.atrasadas} {r.atrasadas === 1 ? 'serviço atrasado' : 'serviços atrasados'}</li>
            )}
            {r.manutencoesVencidas.length > 0 && (
              <li className="text-amber-800">Manutenção vencida: {r.manutencoesVencidas.join(', ')}</li>
            )}
          </ul>
        )}
        <dl className="mt-3 divide-y divide-linha border-t border-linha text-sm">
          {([['Serviços pendentes', r.pendentes], ['Funcionários', r.funcionarios], ['Máquinas', r.maquinas]] as const).map(([rotulo, valor]) => (
            <div key={rotulo} className="flex justify-between py-1.5">
              <dt className="text-gray-600">{rotulo}</dt>
              <dd className="font-semibold">{valor}</dd>
            </div>
          ))}
        </dl>
      </Cartao>
      <Cartao titulo="Próximas atividades" acoes={<Link className="text-sm text-cafe underline" href={`/propriedades/${id}/atividades`}>Abrir agenda</Link>}>
        {r.proximas.length === 0 ? <p className="text-gray-600">Nada programado.</p> : (
          <ul className="divide-y divide-linha text-sm">
            {r.proximas.map((a) => (
              <li key={a.id} className="flex gap-3 py-2">
                <span className="w-12 shrink-0 text-gray-600">{formatarData(a.data).slice(0, 5)}</span>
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
    { acao: 'editar_financeiro', href: 'despesas', texto: 'Lançar gasto' },
    { acao: 'editar_lavoura', href: 'producao', texto: 'Registrar colheita' },
    { acao: 'editar_operacao', href: 'atividades', texto: 'Programar serviço' },
    { acao: 'ver_propriedade', href: 'mapa', texto: 'Abrir mapa' },
  ] as const;
  return (
    <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
      {itens.filter((i) => permitido(i.acao)).map(({ href, texto }) => (
        <Link
          key={href}
          href={`/propriedades/${id}/${href}`}
          className="flex min-h-11 items-center justify-center rounded border border-gray-400 bg-white px-4 text-center text-sm font-medium hover:bg-crema"
        >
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
    <Cartao
      titulo={`Safra ${safra.nome}`}
      acoes={<Link href={`/propriedades/${id}/painel`} className="text-sm text-cafe underline">Ver detalhes</Link>}
    >
      <dl className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          ['Custo por saca', reais(custo), custo === null ? 'lance despesas e produção' : real ? (r.custoDefinitivo ? 'definitivo' : 'parcial: safra aberta') : 'estimado pelo orçamento'] as const,
          ...numeros,
        ].map(([rotulo, valor, nota]) => (
          <div key={rotulo} className="rounded border border-linha bg-areia p-3 first:border-torra first:bg-torra first:text-crema first:[&_dd]:text-crema first:[&_dt]:text-crema">
            <dt className="text-sm text-gray-600">{rotulo}</dt>
            <dd className="font-titulo text-3xl font-bold text-torra">{valor}</dd>
            <dd className="text-xs text-gray-500">{nota}</dd>
          </div>
        ))}
      </dl>
    </Cartao>
  );
}

function MercadoResumo({ id }: { id: string }) {
  const { dados: m, recarregar } = useDados<Panorama>(`/propriedades/${id}/mercado?dias=30`);
  if (!m) return null;
  return (
    <Cartao titulo="Mercado" acoes={<Link className="text-cafe underline" href={`/propriedades/${id}/mercado`}>Ver histórico</Link>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <CartaoCotacao ativo="CAFE_FISICO" resumo={m.cafe} />
        <CartaoCotacao ativo="DOLAR" resumo={m.dolar} agora={m.dolarAgora} acao={<AtualizarDolar compacto propriedadeId={id} aoAtualizar={recarregar} />} />
      </div>
      {m.cafe.historico.length > 0 && <div className="mt-4"><HistoricoCotacao ativo="CAFE_FISICO" resumo={m.cafe} dias={30} /></div>}
    </Cartao>
  );
}
