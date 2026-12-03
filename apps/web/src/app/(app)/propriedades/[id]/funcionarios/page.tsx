'use client';
import { CONTRATACOES, formatarData, formatarNumero, MODALIDADES, TIPOS_ATIVIDADE } from '@cafe/shared';
import { useState } from 'react';
import { camposFuncionario, camposRemuneracao, type Opcoes } from '@/components/campos-operacao';
import { Formulario } from '@/components/Formulario';
import { usePropriedade } from '@/components/propriedade';
import { Aviso, Botao, Carregando, Cartao, Tabela, Vazio } from '@/components/ui';
import { api } from '@/lib/api';
import { hoje, reais } from '@/lib/formatos';
import type { Talhao } from '@/lib/tipos';
import type { Funcionario, Maquina } from '@/lib/tipos-operacao';
import { useDados } from '@/lib/useDados';

interface Atribuicao {
  id: string; talhaoId: string; funcionarioId: string; inicio: string; fim: string | null;
  talhao: { codigo: string; nome: string }; funcionario: { nome: string };
}
interface Produtividade {
  id: string; nome: string; horas: string; hectares: string; servicos: number; pendentes: number; impedidas: number;
  talhoes: string[]; custo?: string; porTipo: { tipo: string | null; horas: string; hectares: string; servicos: number }[];
}

export default function Funcionarios() {
  const { propriedade, permitido } = usePropriedade();
  const base = `/propriedades/${propriedade.id}`;
  const gestor = permitido('editar_operacao');
  const lista = useDados<Funcionario[]>(`${base}/funcionarios`);
  const arquivados = useDados<Funcionario[]>(`${base}/funcionarios?arquivados=1`);
  const atribuicoes = useDados<Atribuicao[]>(`${base}/atribuicoes`);
  const talhoes = useDados<Talhao[]>(`${base}/talhoes`);
  const maquinas = useDados<Maquina[]>(`${base}/maquinas`);
  const [editando, setEditando] = useState<Funcionario | 'novo' | null>(null);
  const [remunerando, setRemunerando] = useState('');
  const [falha, setFalha] = useState('');

  async function executar(acao: () => Promise<unknown>) {
    setFalha('');
    try {
      await acao();
      await Promise.all([lista.recarregar(), atribuicoes.recarregar(), arquivados.recarregar()]);
    } catch (e) {
      setFalha((e as Error).message);
    }
  }

  return (
    <>
      {falha && <Aviso>{falha}</Aviso>}
      {editando && <FormularioFuncionario base={base} funcionario={editando} fechar={() => setEditando(null)} salvo={lista.recarregar} />}

      <Cartao titulo="Funcionários" acoes={gestor && !editando && <Botao onClick={() => setEditando('novo')}>Novo funcionário</Botao>}>
        <p className="mb-3 text-xs text-gray-500">Controle gerencial: não substitui folha de pagamento, eSocial nem obrigações trabalhistas.</p>
        {!lista.dados ? <Carregando erro={lista.erro} tentar={lista.recarregar} /> : lista.dados.length === 0 ? <Vazio>Nenhum funcionário cadastrado.</Vazio> : (
          <ul className="space-y-3">
            {lista.dados.map((f) => (
              <li key={f.id} className="rounded-lg border border-linha p-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold text-mata">{f.nome}</p>
                    <p className="text-sm text-gray-600">
                      {f.funcao} · {CONTRATACOES[f.contratacao]}{f.dataContratacao && ` · desde ${formatarData(f.dataContratacao)}`}
                      {f.usuario && ` · acesso: ${f.usuario.email}`}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {gestor && <Botao tipo="secundario" onClick={() => setEditando(f)}>Editar</Botao>}
                    {permitido('editar_financeiro') && <Botao tipo="secundario" onClick={() => setRemunerando(remunerando === f.id ? '' : f.id)}>Valores</Botao>}
                    {gestor && <Botao tipo="perigo" onClick={() => confirm(`Arquivar ${f.nome}? O histórico é preservado.`) && executar(() => api(`/funcionarios/${f.id}/arquivar`, 'POST'))}>Arquivar</Botao>}
                  </div>
                </div>
                {f.remuneracoes && (
                  <ul className="mt-2 text-sm">
                    {f.remuneracoes.length === 0 && <li className="text-gray-600">Sem valor cadastrado.</li>}
                    {f.remuneracoes.map((r) => (
                      <li key={r.id}>
                        {MODALIDADES[r.modalidade]}: {reais(r.valor)} a partir de {formatarData(r.vigenteDe)}
                        {r.maquina && ` · ${r.maquina.nome}`}{r.tipoServico && ` · ${TIPOS_ATIVIDADE[r.tipoServico]}`}
                        {remunerando === f.id && <button type="button" className="ml-2 text-red-800 underline" onClick={() => executar(() => api(`/remuneracoes/${r.id}`, 'DELETE'))}>excluir</button>}
                      </li>
                    ))}
                  </ul>
                )}
                {remunerando === f.id && (
                  <div className="mt-3">
                    <Formulario
                      limpar
                      rotulo="Adicionar valor"
                      inicial={{ vigenteDe: hoje() }}
                      campos={camposRemuneracao((maquinas.dados ?? []).map((m) => [m.id, m.nome]))}
                      enviar={async (c) => {
                        await api(`/funcionarios/${f.id}/remuneracoes`, 'POST', c);
                        await lista.recarregar();
                      }}
                    />
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Cartao>

      {!!arquivados.dados?.length && (
        <details className="rounded-xl border border-linha bg-white p-4">
          <summary className="font-semibold text-mata">Arquivados ({arquivados.dados.length})</summary>
          <ul className="mt-3 space-y-2">
            {arquivados.dados.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                {a.nome} · {a.funcao}
                {gestor && (
                  <span className="flex flex-wrap gap-2">
                    <Botao tipo="secundario" onClick={() => executar(() => api(`/funcionarios/${a.id}/restaurar`, 'POST'))}>Restaurar</Botao>
                    {permitido('gerir_equipe') && (
                      <Botao tipo="perigo" onClick={() => confirm(`Remover os dados pessoais de ${a.nome}? Não tem volta. Horas e pagamentos ficam, sem o nome.`) && executar(() => api(`/funcionarios/${a.id}/anonimizar`, 'POST'))}>
                        Remover dados pessoais
                      </Botao>
                    )}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}

      <Cartao titulo="Responsáveis por talhão">
        {gestor && (
          <div className="mb-4">
            <Formulario
              limpar
              rotulo="Atribuir"
              inicial={{ inicio: hoje() }}
              campos={[
                { nome: 'funcionarioId', rotulo: 'Funcionário', tipo: 'selecao', opcoes: (lista.dados ?? []).map((f) => [f.id, f.nome] as const) },
                { nome: 'talhaoId', rotulo: 'Talhão', tipo: 'selecao', opcoes: (talhoes.dados ?? []).map((t) => [t.id, `${t.codigo} — ${t.nome}`] as const) },
                { nome: 'inicio', rotulo: 'A partir de', tipo: 'data', obrigatorio: true },
              ]}
              enviar={async (c) => {
                await api(`${base}/atribuicoes`, 'POST', c);
                await atribuicoes.recarregar();
              }}
            />
          </div>
        )}
        {!atribuicoes.dados ? <Carregando erro={atribuicoes.erro} tentar={atribuicoes.recarregar} /> : atribuicoes.dados.length === 0 ? <Vazio>Nenhuma responsabilidade definida.</Vazio> : (
          <Tabela colunas={['Talhão', 'Responsável', 'Início', 'Fim', '']}>
            {atribuicoes.dados.map((a) => (
              <tr key={a.id} className={a.fim ? 'text-gray-500' : ''}>
                <td className="whitespace-nowrap">{a.talhao.codigo} — {a.talhao.nome}</td>
                <td>{a.funcionario.nome}</td>
                <td>{formatarData(a.inicio)}</td>
                <td>{a.fim ? formatarData(a.fim) : 'atual'}</td>
                <td>{gestor && !a.fim && <Botao tipo="secundario" onClick={() => confirm(`Encerrar hoje a responsabilidade de ${a.funcionario.nome}?`) && executar(() => api(`/atribuicoes/${a.id}/encerrar`, 'POST', { fim: hoje() }))}>Encerrar</Botao>}</td>
              </tr>
            ))}
          </Tabela>
        )}
      </Cartao>

      <Desempenho base={base} />
    </>
  );
}

function FormularioFuncionario({ base, funcionario, fechar, salvo }: {
  base: string; funcionario: Funcionario | 'novo'; fechar: () => void; salvo: () => Promise<unknown>;
}) {
  const contas = useDados<{ id: string; nome: string; email: string }[]>(`${base}/contas`);
  if (!contas.dados) return <Carregando erro={contas.erro} tentar={contas.recarregar} />;
  const opcoes: Opcoes = contas.dados.map((c) => [c.id, `${c.nome} (${c.email})`]);
  return (
    <Cartao titulo={funcionario === 'novo' ? 'Novo funcionário' : `Editar ${funcionario.nome}`}>
      <Formulario
        key={funcionario === 'novo' ? 'novo' : funcionario.id}
        campos={camposFuncionario(opcoes)}
        inicial={funcionario === 'novo' ? {} : { ...funcionario }}
        cancelar={fechar}
        enviar={async (c) => {
          if (funcionario === 'novo') await api(`${base}/funcionarios`, 'POST', c);
          else await api(`/funcionarios/${funcionario.id}`, 'PUT', c);
          await salvo();
          fechar();
        }}
      />
    </Cartao>
  );
}

function Desempenho({ base }: { base: string }) {
  const [de, setDe] = useState(`${hoje().slice(0, 7)}-01`);
  const [ate, setAte] = useState(hoje());
  const { dados, erro, recarregar } = useDados<Produtividade[]>(`${base}/produtividade?de=${de}&ate=${ate}`);
  const campo = 'mt-1 block min-h-11 rounded-lg border border-linha px-3';
  return (
    <Cartao titulo="Produtividade operacional">
      <div className="mb-3 flex flex-wrap gap-3 text-sm">
        <label>De<input type="date" className={campo} value={de} onChange={(e) => e.target.value && setDe(e.target.value)} /></label>
        <label>Até<input type="date" className={campo} value={ate} onChange={(e) => e.target.value && setAte(e.target.value)} /></label>
      </div>
      {!dados ? <Carregando erro={erro} tentar={recarregar} /> : dados.length === 0 ? <Vazio>Nenhum funcionário.</Vazio> : (
        <>
          <Tabela colunas={['Nome', 'Horas', 'Hectares', 'Serviços', 'Pendentes', 'Impedidas', 'Talhões', ...(dados[0]!.custo !== undefined ? ['Custo de mão de obra'] : [])]}>
            {dados.map((p) => (
              <tr key={p.id}>
                <td>{p.nome}</td><td>{formatarNumero(p.horas)}</td><td>{formatarNumero(p.hectares)}</td><td>{p.servicos}</td>
                <td>{p.pendentes}</td><td>{p.impedidas}</td><td>{p.talhoes.join(', ') || '—'}</td>
                {p.custo !== undefined && <td className="whitespace-nowrap">{reais(p.custo)}</td>}
              </tr>
            ))}
          </Tabela>
          <h3 className="mb-1 mt-4 font-medium">Por tipo de serviço</h3>
          <p className="mb-2 text-xs text-gray-500">Compare apenas o mesmo serviço, e considere terreno, clima e máquina.</p>
          <Tabela colunas={['Nome', 'Serviço', 'Horas', 'Hectares', 'Concluídos']}>
            {dados.flatMap((p) => p.porTipo.map((t) => (
              <tr key={`${p.id}-${t.tipo}`}>
                <td>{p.nome}</td><td>{t.tipo ? TIPOS_ATIVIDADE[t.tipo as keyof typeof TIPOS_ATIVIDADE] : 'Horas sem atividade'}</td>
                <td>{formatarNumero(t.horas)}</td><td>{formatarNumero(t.hectares)}</td><td>{t.servicos}</td>
              </tr>
            )))}
          </Tabela>
        </>
      )}
    </Cartao>
  );
}
