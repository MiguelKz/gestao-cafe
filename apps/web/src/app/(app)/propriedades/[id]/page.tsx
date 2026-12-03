'use client';
import { formatarData, formatarNumero, pode } from '@cafe/shared';
import Link from 'next/link';
import { useState } from 'react';
import { camposPropriedade } from '@/components/campos';
import { Formulario } from '@/components/Formulario';
import { CartaoCotacao, HistoricoCotacao, type Panorama } from '@/components/Mercado';
import { usePropriedade } from '@/components/propriedade';
import { Aviso, Botao, Carregando, Cartao, Indicador } from '@/components/ui';
import { api } from '@/lib/api';
import { useDados } from '@/lib/useDados';

export default function VisaoGeral() {
  const { propriedade: p, recarregar, permitido } = usePropriedade();
  const [editando, setEditando] = useState(false);
  const [erro, setErro] = useState('');

  if (p.perfil === 'OPERADOR') {
    return (
      <Link className="block rounded-xl bg-mata p-5 text-center text-lg font-semibold text-white" href={`/propriedades/${p.id}/minhas`}>
        Ver minhas atividades
      </Link>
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
      {pode(p.perfil, p.permissoes, 'ver_operacao') && <ResumoOperacao id={p.id} />}
      <MercadoResumo id={p.id} />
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
  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Indicador rotulo="Atividades atrasadas" valor={r.atrasadas} />
        <Indicador rotulo="Serviços pendentes" valor={r.pendentes} />
        <Indicador rotulo="Funcionários" valor={r.funcionarios} />
        <Indicador rotulo="Máquinas" valor={r.maquinas} />
      </div>
      {r.manutencoesVencidas.length > 0 && <Aviso tom="info">Manutenção vencida: {r.manutencoesVencidas.join(', ')}.</Aviso>}
      <Cartao titulo="Próximas atividades" acoes={<Link className="text-mata underline" href={`/propriedades/${id}/atividades`}>Abrir calendário</Link>}>
        {r.proximas.length === 0 ? <p className="text-sm text-gray-600">Nada programado.</p> : (
          <ul className="space-y-1 text-sm">
            {r.proximas.map((a) => <li key={a.id}>{formatarData(a.data)} — {a.nome}{a.talhao && ` (${a.talhao.codigo})`}</li>)}
          </ul>
        )}
      </Cartao>
    </>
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
