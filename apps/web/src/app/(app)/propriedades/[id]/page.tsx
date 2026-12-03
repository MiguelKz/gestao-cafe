'use client';
import { formatarNumero } from '@cafe/shared';
import { useState } from 'react';
import { camposPropriedade } from '@/components/campos';
import { Formulario } from '@/components/Formulario';
import { usePropriedade } from '@/components/propriedade';
import { Aviso, Botao, Cartao, Indicador } from '@/components/ui';
import { api } from '@/lib/api';

export default function VisaoGeral() {
  const { propriedade: p, recarregar, permitido } = usePropriedade();
  const [editando, setEditando] = useState(false);
  const [erro, setErro] = useState('');

  if (p.perfil === 'OPERADOR') {
    return <Aviso tom="info">Seus talhões e atividades aparecerão aqui quando o administrador fizer as atribuições (recurso das próximas fases).</Aviso>;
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
