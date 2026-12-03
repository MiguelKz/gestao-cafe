'use client';
import { formatarData, formatarNumero, TIPOS_ATIVIDADE, TIPOS_MAQUINA } from '@cafe/shared';
import { useState } from 'react';
import { camposHorario, camposMaquina, camposUsoExtra, type Opcoes } from '@/components/campos-operacao';
import { Formulario } from '@/components/Formulario';
import { usePropriedade } from '@/components/propriedade';
import { ComSafra } from '@/components/safra';
import { Aviso, Botao, Carregando, Cartao, Tabela, Vazio } from '@/components/ui';
import { api } from '@/lib/api';
import { hoje, reais } from '@/lib/formatos';
import type { SafraDetalhe } from '@/lib/tipos';
import type { Funcionario, Maquina } from '@/lib/tipos-operacao';
import { useDados } from '@/lib/useDados';

interface Uso {
  id: string; inicioEm: string; horas: string; area: string | null; combustivel: string | null; horimetroInicial: string | null;
  horimetroFinal: string | null; maquina: { nome: string }; implemento: { nome: string } | null;
  funcionario: { nome: string } | null; talhao: { codigo: string } | null; atividade: { nome: string } | null;
}
interface Custo {
  horas: string; area: string; combustivel: string; manutencao: string; lubrificantes: string; pecas: string;
  depreciacao: string; operador: string; total: string; custoPorHora: string | null; custoPorHectare: string | null;
}
interface Custos { maquinas: (Custo & { id: string; nome: string })[]; porAtividade: (Custo & { tipo: string | null })[] }

export default function Maquinas() {
  const { propriedade, permitido } = usePropriedade();
  const base = `/propriedades/${propriedade.id}`;
  const { dados, erro, recarregar } = useDados<Maquina[]>(`${base}/maquinas`);
  const [editando, setEditando] = useState<Maquina | 'nova' | null>(null);
  const [revisando, setRevisando] = useState('');
  const [falha, setFalha] = useState('');
  const gestor = permitido('editar_operacao');

  return (
    <>
      {falha && <Aviso>{falha}</Aviso>}
      {editando && (
        <Cartao titulo={editando === 'nova' ? 'Nova máquina' : `Editar ${editando.nome}`}>
          <Formulario
            key={editando === 'nova' ? 'nova' : editando.id}
            campos={camposMaquina(permitido('editar_financeiro'))}
            inicial={editando === 'nova' ? {} : { ...editando }}
            cancelar={() => setEditando(null)}
            enviar={async (c) => {
              if (editando === 'nova') await api(`${base}/maquinas`, 'POST', c);
              else await api(`/maquinas/${editando.id}`, 'PUT', c);
              setEditando(null);
              await recarregar();
            }}
          />
        </Cartao>
      )}
      <Cartao titulo="Máquinas e equipamentos" acoes={gestor && !editando && <Botao onClick={() => setEditando('nova')}>Nova máquina</Botao>}>
        {!dados ? <Carregando erro={erro} tentar={recarregar} /> : dados.length === 0 ? <Vazio>Nenhuma máquina cadastrada.</Vazio> : (
          <ul className="grid gap-3 sm:grid-cols-2">
            {dados.map((m) => (
              <li key={m.id} className="rounded-lg border border-linha p-3">
                <p className="font-semibold text-mata">{m.nome}</p>
                <p className="text-sm text-gray-600">{[TIPOS_MAQUINA[m.tipo as keyof typeof TIPOS_MAQUINA], m.marca, m.modelo, m.ano].filter(Boolean).join(' · ')}</p>
                <p className="text-sm">Horímetro: {formatarNumero(m.horimetro)} · última manutenção: {formatarData(m.ultimaManutencao)}</p>
                {m.manutencaoVencida && <p className="mt-1 rounded bg-amber-100 p-1 text-sm text-amber-900">⚠ Manutenção preventiva vencida</p>}
                {gestor && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    <Botao tipo="secundario" onClick={() => setEditando(m)}>Editar</Botao>
                    <Botao tipo="secundario" onClick={() => setRevisando(revisando === m.id ? '' : m.id)}>Registrar manutenção</Botao>
                    <Botao tipo="perigo" onClick={async () => {
                      if (!confirm(`Arquivar ${m.nome}? O histórico é preservado.`)) return;
                      try {
                        await api(`/maquinas/${m.id}/arquivar`, 'POST');
                        await recarregar();
                      } catch (e) {
                        setFalha((e as Error).message);
                      }
                    }}>Arquivar</Botao>
                  </div>
                )}
                {revisando === m.id && (
                  <div className="mt-3">
                    <Formulario
                      inicial={{ data: hoje(), horimetro: m.horimetro }}
                      cancelar={() => setRevisando('')}
                      campos={[{ nome: 'data', rotulo: 'Data', tipo: 'data', obrigatorio: true }, { nome: 'horimetro', rotulo: 'Horímetro', tipo: 'decimal' }]}
                      enviar={async (c) => {
                        await api(`/maquinas/${m.id}/manutencao`, 'POST', c);
                        setRevisando('');
                        await recarregar();
                      }}
                    />
                    <p className="mt-1 text-xs text-gray-500">O gasto com a manutenção é lançado em Despesas.</p>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Cartao>
      <ComSafra>{(safra) => <Utilizacao safra={safra} maquinas={dados ?? []} aoMudar={recarregar} />}</ComSafra>
    </>
  );
}

function Utilizacao({ safra, maquinas, aoMudar }: { safra: SafraDetalhe; maquinas: Maquina[]; aoMudar: () => Promise<unknown> }) {
  const { propriedade, permitido } = usePropriedade();
  const url = `/safras/${safra.id}/usos`;
  const usos = useDados<Uso[]>(url);
  const funcionarios = useDados<Funcionario[]>(`/propriedades/${propriedade.id}/funcionarios`);
  const [lancando, setLancando] = useState(false);
  const [versao, setVersao] = useState(0);
  const [falha, setFalha] = useState('');
  const gestor = permitido('editar_operacao') && safra.status !== 'ENCERRADA';
  const op: Opcoes = maquinas.map((m) => [m.id, m.nome]);
  const atualizar = async () => {
    await Promise.all([usos.recarregar(), aoMudar()]);
    setVersao((v) => v + 1);
  };

  return (
    <>
      {falha && <Aviso>{falha}</Aviso>}
      <Cartao titulo="Registro de utilização" acoes={gestor && !lancando && maquinas.length > 0 && <Botao onClick={() => setLancando(true)}>Registrar uso</Botao>}>
        {lancando && (
          <div className="mb-4">
            <Formulario
              inicial={{ data: hoje() }}
              cancelar={() => setLancando(false)}
              campos={[
                { nome: 'maquinaId', rotulo: 'Máquina', tipo: 'selecao', opcoes: op },
                { nome: 'implementoId', rotulo: 'Implemento', tipo: 'selecao', opcoes: op },
                { nome: 'funcionarioId', rotulo: 'Operador', tipo: 'selecao', opcoes: (funcionarios.dados ?? []).map((f) => [f.id, f.nome] as const), ajuda: 'As horas pagas são lançadas em Horas' },
                { nome: 'talhaoId', rotulo: 'Talhão', tipo: 'selecao', opcoes: safra.talhoes.map((t) => [t.talhaoId, `${t.talhao.codigo} — ${t.talhao.nome}`] as const) },
                ...camposHorario,
                ...camposUsoExtra,
                { nome: 'observacoes', rotulo: 'Observações', tipo: 'area' },
              ]}
              enviar={async (c) => {
                await api(url, 'POST', c);
                setLancando(false);
                await atualizar();
              }}
            />
          </div>
        )}
        {!usos.dados ? <Carregando erro={usos.erro} tentar={usos.recarregar} /> : usos.dados.length === 0 ? <Vazio>Nenhum uso registrado nesta safra.</Vazio> : (
          <Tabela colunas={['Data', 'Máquina', 'Operador', 'Onde', 'Horas', 'Hectares', 'Combustível (L)', 'Horímetro', '']}>
            {usos.dados.map((u) => (
              <tr key={u.id}>
                <td>{formatarData(u.inicioEm)}</td>
                <td>{u.maquina.nome}{u.implemento && ` + ${u.implemento.nome}`}<span className="block text-xs text-gray-500">{u.atividade?.nome}</span></td>
                <td>{u.funcionario?.nome ?? '—'}</td><td>{u.talhao?.codigo ?? '—'}</td>
                <td>{formatarNumero(u.horas)}</td><td>{formatarNumero(u.area)}</td><td>{formatarNumero(u.combustivel)}</td>
                <td className="whitespace-nowrap">{u.horimetroInicial || u.horimetroFinal ? `${formatarNumero(u.horimetroInicial)} → ${formatarNumero(u.horimetroFinal)}` : '—'}</td>
                <td>
                  {gestor && <Botao tipo="perigo" onClick={async () => {
                    if (!confirm('Cancelar este registro de uso?')) return;
                    setFalha('');
                    try {
                      await api(`/usos/${u.id}`, 'DELETE');
                      await atualizar();
                    } catch (e) {
                      setFalha((e as Error).message);
                    }
                  }}>Cancelar</Botao>}
                </td>
              </tr>
            ))}
          </Tabela>
        )}
      </Cartao>
      {permitido('ver_financeiro') && <CustoOperacional key={versao} safra={safra} />}
    </>
  );
}

function CustoOperacional({ safra }: { safra: SafraDetalhe }) {
  const { permitido } = usePropriedade();
  const { dados, erro, recarregar } = useDados<Custos>(`/safras/${safra.id}/custos-maquinas`);
  const [mensagem, setMensagem] = useState<{ tom: 'ok' | 'erro'; texto: string } | null>(null);
  const colunas = ['Horas', 'Hectares', 'Combustível', 'Manutenção', 'Lubrif. e peças', 'Depreciação', 'Operador', 'Total', 'Por hora', 'Por hectare'];
  const celulas = (c: Custo) => (
    <>
      <td>{formatarNumero(c.horas)}</td><td>{formatarNumero(c.area)}</td><td>{reais(c.combustivel)}</td><td>{reais(c.manutencao)}</td>
      <td>{reais(Number(c.lubrificantes) + Number(c.pecas))}</td><td>{reais(c.depreciacao)}</td><td>{reais(c.operador)}</td>
      <td className="font-semibold">{reais(c.total)}</td><td>{reais(c.custoPorHora)}</td><td>{reais(c.custoPorHectare)}</td>
    </>
  );

  return (
    <Cartao
      titulo="Custo operacional"
      acoes={permitido('editar_financeiro') && safra.status !== 'ENCERRADA' && (
        <Botao tipo="secundario" onClick={async () => {
          if (!confirm('Lançar a depreciação calculada pelo uso? Substitui a calculada antes. Se você já lançou depreciação à mão, cancele-a para não contar duas vezes.')) return;
          setMensagem(null);
          try {
            const r = await api<{ total: string }>(`/safras/${safra.id}/depreciacao`, 'POST');
            setMensagem({ tom: 'ok', texto: `Depreciação de ${reais(r.total)} lançada nas despesas da safra.` });
          } catch (e) {
            setMensagem({ tom: 'erro', texto: (e as Error).message });
          }
        }}>
          Lançar depreciação
        </Botao>
      )}
    >
      <p className="mb-3 text-sm text-gray-600">
        Análise do que cada máquina consome. Não cria despesas: diesel, peças e manutenção entram nos custos quando você lança a compra.
      </p>
      {mensagem && <div className="mb-3"><Aviso tom={mensagem.tom}>{mensagem.texto}</Aviso></div>}
      {!dados ? <Carregando erro={erro} tentar={recarregar} /> : dados.maquinas.length === 0 ? <Vazio>Registre o uso das máquinas para ver os custos.</Vazio> : (
        <>
          <Tabela colunas={['Máquina', ...colunas]}>
            {dados.maquinas.map((m) => <tr key={m.id}><td>{m.nome}</td>{celulas(m)}</tr>)}
          </Tabela>
          <h3 className="mb-1 mt-4 font-medium">Por atividade</h3>
          <Tabela colunas={['Serviço', ...colunas]}>
            {dados.porAtividade.map((a) => (
              <tr key={a.tipo ?? 'sem'}><td>{a.tipo ? TIPOS_ATIVIDADE[a.tipo as keyof typeof TIPOS_ATIVIDADE] : 'Sem atividade'}</td>{celulas(a)}</tr>
            ))}
          </Tabela>
        </>
      )}
    </Cartao>
  );
}
