'use client';
import { formatarData } from '@cafe/shared';
import { CORES, Grafico } from '@/components/Grafico';
import { usePropriedade } from '@/components/propriedade';
import { Carregando, Cartao, Tabela, Vazio } from '@/components/ui';
import { mes, reais } from '@/lib/formatos';
import { useDados } from '@/lib/useDados';

interface Conta { id: string; descricao: string; valor: string; vencimento: string | null; vencida: boolean }
interface DadosCaixa {
  aPagar: Conta[];
  aReceber: Conta[];
  fluxo: { mes: string; entradas: string; saidas: string; saldo: string }[];
}

function Contas({ titulo, itens, vazio }: { titulo: string; itens: Conta[]; vazio: string }) {
  return (
    <Cartao titulo={titulo}>
      {itens.length === 0 ? <Vazio>{vazio}</Vazio> : (
        <Tabela colunas={['Vencimento', 'Descrição', 'Valor']}>
          {itens.map((c) => (
            <tr key={c.id}>
              <td className="whitespace-nowrap">
                {c.vencimento ? formatarData(c.vencimento) : 'sem data'}
                {c.vencida && <span className="ml-1 rounded bg-red-100 px-1 text-xs text-red-900">⚠ vencida</span>}
              </td>
              <td>{c.descricao}</td>
              <td className="whitespace-nowrap text-right">{reais(c.valor)}</td>
            </tr>
          ))}
        </Tabela>
      )}
    </Cartao>
  );
}

export default function Caixa() {
  const { propriedade } = usePropriedade();
  const { dados, erro, recarregar } = useDados<DadosCaixa>(`/propriedades/${propriedade.id}/caixa`);
  if (!dados) return <Carregando erro={erro} tentar={recarregar} />;

  return (
    <>
      <Contas titulo="Contas a pagar" itens={dados.aPagar} vazio="Nada a pagar." />
      <Contas titulo="Contas a receber" itens={dados.aReceber} vazio="Nada a receber." />
      <Cartao titulo="Fluxo de caixa">
        {dados.fluxo.length === 0 ? <Vazio>Nenhum pagamento ou recebimento registrado.</Vazio> : (
          <>
            <Grafico
              titulo="Entradas e saídas por mês"
              dados={dados.fluxo.map((f) => ({ rotulo: mes(f.mes), entradas: Number(f.entradas), saidas: Number(f.saidas) }))}
              series={[{ chave: 'entradas', nome: 'Entradas', cor: CORES.receita }, { chave: 'saidas', nome: 'Saídas', cor: CORES.custo }]}
              formato={reais}
            />
            <Tabela colunas={['Mês', 'Entradas', 'Saídas', 'Saldo do mês']}>
              {dados.fluxo.map((f) => (
                <tr key={f.mes}><td>{mes(f.mes)}</td><td>{reais(f.entradas)}</td><td>{reais(f.saidas)}</td><td>{reais(f.saldo)}</td></tr>
              ))}
            </Tabela>
          </>
        )}
      </Cartao>
    </>
  );
}
