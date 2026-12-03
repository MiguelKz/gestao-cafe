'use client';
import { formatarData, formatarNumero, MODALIDADES, type Modalidade } from '@cafe/shared';
import { useState } from 'react';
import { camposHorario, type Opcoes } from '@/components/campos-operacao';
import { Formulario } from '@/components/Formulario';
import { usePropriedade } from '@/components/propriedade';
import { ComSafra } from '@/components/safra';
import { Aviso, Botao, Carregando, Cartao, Tabela, Vazio } from '@/components/ui';
import { api } from '@/lib/api';
import { hoje, reais } from '@/lib/formatos';
import type { SafraDetalhe } from '@/lib/tipos';
import type { Funcionario, Maquina } from '@/lib/tipos-operacao';
import { useDados } from '@/lib/useDados';

interface Apontamento {
  id: string; inicioEm: string; fimEm: string; horas: string; modalidade: Modalidade; total?: string | null; pagamentoId: string | null;
  funcionario: { nome: string }; talhao: { codigo: string } | null; maquina: { nome: string } | null; atividade: { nome: string } | null;
}
interface Pagamento {
  id: string; data: string; de: string; ate: string; total: string; funcionario: { nome: string };
  despesas: { id: string; pagamento: string | null }[];
}

const quando = (v: string) => new Date(v).toLocaleString('pt-BR', { timeZone: 'UTC', dateStyle: 'short', timeStyle: 'short' });

export default function Pagina() {
  return <ComSafra>{(safra) => <Horas safra={safra} />}</ComSafra>;
}

function Horas({ safra }: { safra: SafraDetalhe }) {
  const { propriedade, permitido } = usePropriedade();
  const base = `/propriedades/${propriedade.id}`;
  const horas = useDados<Apontamento[]>(`/safras/${safra.id}/apontamentos`);
  const funcionarios = useDados<Funcionario[]>(`${base}/funcionarios`);
  const maquinas = useDados<Maquina[]>(`${base}/maquinas`);
  const [lancando, setLancando] = useState(false);
  const [falha, setFalha] = useState('');
  const aberta = safra.status !== 'ENCERRADA';
  const gestor = permitido('editar_operacao') && aberta;
  const equipe: Opcoes = (funcionarios.dados ?? []).map((f) => [f.id, f.nome]);

  async function executar(acao: () => Promise<unknown>) {
    setFalha('');
    try {
      await acao();
      await horas.recarregar();
    } catch (e) {
      setFalha((e as Error).message);
    }
  }

  return (
    <>
      {falha && <Aviso>{falha}</Aviso>}
      {lancando && (
        <Cartao titulo="Lançar horas">
          <Formulario
            inicial={{ data: hoje() }}
            cancelar={() => setLancando(false)}
            campos={[
              { nome: 'funcionarioId', rotulo: 'Funcionário', tipo: 'selecao', opcoes: equipe },
              ...camposHorario,
              { nome: 'talhaoId', rotulo: 'Talhão', tipo: 'selecao', opcoes: safra.talhoes.map((t) => [t.talhaoId, `${t.talhao.codigo} — ${t.talhao.nome}`] as const) },
              { nome: 'maquinaId', rotulo: 'Máquina operada', tipo: 'selecao', opcoes: (maquinas.dados ?? []).map((m) => [m.id, m.nome] as const) },
              ...(permitido('editar_financeiro') ? [
                { nome: 'modalidade', rotulo: 'Modalidade', tipo: 'selecao' as const, opcoes: Object.entries(MODALIDADES), ajuda: 'Vazio: conforme a contratação' },
                { nome: 'valorUnitario', rotulo: 'Valor da hora ou diária (R$)', tipo: 'decimal' as const, ajuda: 'Vazio: usa o cadastro do funcionário' },
                { nome: 'adicionais', rotulo: 'Adicionais (R$)', tipo: 'decimal' as const },
              ] : []),
              { nome: 'observacoes', rotulo: 'Observações', tipo: 'area' },
            ]}
            enviar={async (c) => {
              await api(`/safras/${safra.id}/apontamentos`, 'POST', c);
              setLancando(false);
              await horas.recarregar();
            }}
          />
        </Cartao>
      )}
      <Cartao titulo="Horas trabalhadas" acoes={gestor && !lancando && <Botao onClick={() => setLancando(true)}>Lançar horas</Botao>}>
        {!horas.dados ? <Carregando erro={horas.erro} tentar={horas.recarregar} /> : horas.dados.length === 0 ? <Vazio>Nenhuma hora lançada nesta safra.</Vazio> : (
          <Tabela colunas={['Funcionário', 'Início', 'Fim', 'Horas', 'Onde', 'Máquina', 'Valor', '']}>
            {horas.dados.map((h) => (
              <tr key={h.id}>
                <td>{h.funcionario.nome}<span className="block text-xs text-gray-500">{MODALIDADES[h.modalidade]}{h.atividade && ` · ${h.atividade.nome}`}</span></td>
                <td className="whitespace-nowrap">{quando(h.inicioEm)}</td>
                <td className="whitespace-nowrap">{quando(h.fimEm)}</td>
                <td>{formatarNumero(h.horas)}</td>
                <td>{h.talhao?.codigo ?? '—'}</td>
                <td>{h.maquina?.nome ?? '—'}</td>
                <td className="whitespace-nowrap">
                  {h.total === undefined ? '—' : h.total === null ? 'sem valor' : reais(h.total)}
                  {h.pagamentoId && <span className="block text-xs text-green-800">✓ em pagamento</span>}
                </td>
                <td>{gestor && !h.pagamentoId && <Botao tipo="perigo" onClick={() => confirm('Cancelar este lançamento de horas?') && executar(() => api(`/apontamentos/${h.id}`, 'DELETE'))}>Cancelar</Botao>}</td>
              </tr>
            ))}
          </Tabela>
        )}
      </Cartao>
      {permitido('ver_financeiro') && <Pagamentos safra={safra} equipe={equipe} aoMudar={horas.recarregar} />}
    </>
  );
}

function Pagamentos({ safra, equipe, aoMudar }: { safra: SafraDetalhe; equipe: Opcoes; aoMudar: () => Promise<unknown> }) {
  const { permitido } = usePropriedade();
  const url = `/safras/${safra.id}/pagamentos`;
  const { dados, erro, recarregar } = useDados<Pagamento[]>(url);
  const [falha, setFalha] = useState('');
  const pode = permitido('editar_financeiro') && safra.status !== 'ENCERRADA';
  const atualizar = () => Promise.all([recarregar(), aoMudar()]);

  return (
    <Cartao titulo="Pagamentos">
      <p className="mb-3 text-sm text-gray-600">
        É o pagamento que transforma as horas em despesa de mão de obra. Não lance o mesmo valor também na tela de despesas.
      </p>
      {falha && <Aviso>{falha}</Aviso>}
      {pode && (
        <div className="mb-4">
          <Formulario
            limpar
            rotulo="Fechar pagamento"
            inicial={{ data: hoje(), de: `${hoje().slice(0, 7)}-01`, ate: hoje() }}
            campos={[
              { nome: 'funcionarioId', rotulo: 'Funcionário', tipo: 'selecao', opcoes: equipe },
              { nome: 'de', rotulo: 'Horas de', tipo: 'data', obrigatorio: true },
              { nome: 'ate', rotulo: 'Até', tipo: 'data', obrigatorio: true },
              { nome: 'data', rotulo: 'Data do lançamento', tipo: 'data', obrigatorio: true },
              { nome: 'salario', rotulo: 'Salário do período (R$)', tipo: 'decimal', ajuda: 'Só para mensalista; é rateado pelas horas' },
              { nome: 'pagoEm', rotulo: 'Já pago em', tipo: 'data', ajuda: 'Vazio: vai para contas a pagar' },
            ]}
            enviar={async (c) => {
              await api(url, 'POST', c);
              await atualizar();
            }}
          />
        </div>
      )}
      {!dados ? <Carregando erro={erro} tentar={recarregar} /> : dados.length === 0 ? <Vazio>Nenhum pagamento fechado.</Vazio> : (
        <Tabela colunas={['Funcionário', 'Período', 'Valor', 'Situação', '']}>
          {dados.map((p) => (
            <tr key={p.id}>
              <td>{p.funcionario.nome}</td>
              <td className="whitespace-nowrap">{formatarData(p.de)} a {formatarData(p.ate)}</td>
              <td className="whitespace-nowrap">{reais(p.total)}</td>
              <td>{p.despesas.every((d) => d.pagamento) ? 'Pago' : 'A pagar (em Despesas)'}</td>
              <td>
                {pode && (
                  <Botao tipo="perigo" onClick={async () => {
                    if (!confirm('Cancelar este pagamento? A despesa sai dos cálculos e as horas voltam a ficar em aberto.')) return;
                    setFalha('');
                    try {
                      await api(`/pagamentos/${p.id}`, 'DELETE');
                      await atualizar();
                    } catch (e) {
                      setFalha((e as Error).message);
                    }
                  }}>
                    Cancelar
                  </Botao>
                )}
              </td>
            </tr>
          ))}
        </Tabela>
      )}
    </Cartao>
  );
}
