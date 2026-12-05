'use client';
import { formatarNumero } from '@cafe/shared';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { camposTalhao } from '@/components/campos';
import { Formulario } from '@/components/Formulario';
import { usePropriedade } from '@/components/propriedade';
import { Aviso, Botao, Carregando, Cartao, Tabela, Vazio } from '@/components/ui';
import { api } from '@/lib/api';
import { NOMES, type SafraTalhao, type Talhao } from '@/lib/tipos';
import { useDados } from '@/lib/useDados';

type Detalhe = Talhao & { historico: (SafraTalhao & { safra: { id: string; nome: string } })[] };

export default function DetalheTalhao() {
  const { talhaoId } = useParams<{ talhaoId: string }>();
  const { propriedade, recarregar: recarregarPropriedade, permitido } = usePropriedade();
  const url = `/propriedades/${propriedade.id}/talhoes/${talhaoId}`;
  const { dados: t, erro, recarregar } = useDados<Detalhe>(url);
  const [editando, setEditando] = useState(false);
  const [falha, setFalha] = useState('');
  if (!t) return <Carregando erro={erro} tentar={recarregar} />;

  const idade = t.anoPlantio ? `${new Date().getFullYear() - t.anoPlantio} anos (plantio em ${t.anoPlantio})` : null;
  const dados = [
    ['Variedade', t.variedade],
    ['Área', `${formatarNumero(t.area, 4)} ha`],
    ['Pés', formatarNumero(t.pes)],
    ['Idade da lavoura', idade],
    ['Espaçamento', t.espacamentoLinhas && t.espacamentoPlantas ? `${formatarNumero(t.espacamentoLinhas)} × ${formatarNumero(t.espacamentoPlantas)} m` : null],
    ['Sistema de cultivo', t.sistemaCultivo],
    ['Irrigação', t.irrigacao],
    ['Observações', t.observacoes],
  ] as const;

  async function alternarArquivo(arquivado: boolean) {
    const acao = arquivado ? 'restaurar' : 'arquivar';
    if (acao === 'arquivar' && !confirm('Arquivar este talhão? O histórico é preservado.')) return;
    try {
      await api(`${url}/${acao}`, 'POST');
      await Promise.all([recarregar(), recarregarPropriedade()]);
    } catch (e) {
      setFalha((e as Error).message);
    }
  }

  return (
    <>
      {falha && <Aviso>{falha}</Aviso>}
      <Cartao
        titulo={`${t.codigo} — ${t.nome}`}
        acoes={permitido('editar_lavoura') && !editando && (
          <>
            <Botao tipo="secundario" onClick={() => setEditando(true)}>Editar</Botao>
            <Botao tipo={t.arquivadoEm ? 'secundario' : 'perigo'} onClick={() => alternarArquivo(!!t.arquivadoEm)}>
              {t.arquivadoEm ? 'Restaurar' : 'Arquivar'}
            </Botao>
          </>
        )}
      >
        {editando ? (
          <Formulario
            campos={camposTalhao}
            inicial={{ ...t }}
            cancelar={() => setEditando(false)}
            enviar={async (campos) => {
              await api(url, 'PUT', campos);
              await Promise.all([recarregar(), recarregarPropriedade()]);
              setEditando(false);
            }}
          />
        ) : (
          <dl className="grid gap-3 sm:grid-cols-2">
            {dados.map(([rotulo, valor]) => (
              <div key={rotulo}>
                <dt className="text-sm text-gray-600">{rotulo}</dt>
                <dd>{valor || 'sem dados'}</dd>
              </div>
            ))}
          </dl>
        )}
      </Cartao>
      <Cartao titulo="Histórico por safra">
        {t.historico.length === 0 ? <Vazio>Este talhão ainda não participa de nenhuma safra.</Vazio> : (
          <Tabela colunas={['Safra', 'Situação', 'Área (ha)', 'Variedade', 'Estimativa (sacas)']}>
            {t.historico.map((h) => (
              <tr key={h.id}>
                <td><Link className="text-cafe underline" href={`/propriedades/${propriedade.id}/safras/${h.safra.id}`}>{h.safra.nome}</Link></td>
                <td>{NOMES.situacao[h.situacao]}</td>
                <td>{formatarNumero(h.area, 4)}</td>
                <td>{h.variedade}</td>
                <td>{formatarNumero(h.estimativaSacas)}</td>
              </tr>
            ))}
          </Tabela>
        )}
      </Cartao>
    </>
  );
}
