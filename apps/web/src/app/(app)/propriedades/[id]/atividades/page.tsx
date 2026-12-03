'use client';
import { STATUS_ATIVIDADE, TIPOS_ATIVIDADE } from '@cafe/shared';
import { useState } from 'react';
import { Calendario, deslocar, periodo, titulo, type Visao } from '@/components/Calendario';
import { camposAtividade, type Opcoes } from '@/components/campos-operacao';
import { CartaoAtividade } from '@/components/CartaoAtividade';
import { Formulario } from '@/components/Formulario';
import { usePropriedade } from '@/components/propriedade';
import { ComSafra } from '@/components/safra';
import { Aviso, Botao, Carregando, Cartao, Vazio } from '@/components/ui';
import { api } from '@/lib/api';
import { hoje } from '@/lib/formatos';
import type { SafraDetalhe } from '@/lib/tipos';
import type { Atividade, Funcionario, Maquina } from '@/lib/tipos-operacao';
import { useDados } from '@/lib/useDados';

export default function Pagina() {
  return <ComSafra>{(safra) => <Atividades safra={safra} />}</ComSafra>;
}

const PRODUTO = { nome: '', quantidade: '', unidade: '', dose: '', carenciaDias: '', reentradaHoras: '' };
const COLUNAS = [
  ['nome', 'Produto'], ['quantidade', 'Quantidade'], ['unidade', 'Unidade'], ['dose', 'Dose'],
  ['carenciaDias', 'Carência (dias)'], ['reentradaHoras', 'Reentrada (horas)'],
] as const;

function Atividades({ safra }: { safra: SafraDetalhe }) {
  const { propriedade, permitido } = usePropriedade();
  const base = `/propriedades/${propriedade.id}`;
  const [visao, setVisao] = useState<Visao>('mes');
  const [referencia, setReferencia] = useState(hoje());
  const { de, ate } = periodo(visao, referencia);
  const agenda = useDados<Atividade[]>(`${base}/agenda?de=${de}&ate=${ate}`);
  const todas = useDados<Atividade[]>(`/safras/${safra.id}/atividades`);
  const funcionarios = useDados<Funcionario[]>(`${base}/funcionarios`);
  const maquinas = useDados<Maquina[]>(`${base}/maquinas`);
  const [editando, setEditando] = useState<Atividade | 'nova' | null>(null);
  const [produtos, setProdutos] = useState<(typeof PRODUTO)[]>([]);
  const [filtro, setFiltro] = useState({ status: 'ABERTAS', tipo: '', responsavel: '' });
  const [falha, setFalha] = useState('');
  const gestor = permitido('editar_operacao') && safra.status !== 'ENCERRADA';

  const opMaquinas: Opcoes = (maquinas.dados ?? []).map((m) => [m.id, m.nome]);
  const opFuncionarios: Opcoes = (funcionarios.dados ?? []).map((f) => [f.id, f.nome]);
  const talhoes: Opcoes = safra.talhoes.map((t) => [t.talhaoId, `${t.talhao.codigo} — ${t.talhao.nome}`]);
  const atualizar = () => Promise.all([agenda.recarregar(), todas.recarregar()]);

  function abrir(a: Atividade | 'nova') {
    setEditando(a);
    setProdutos(a === 'nova' ? [] : a.produtos.map((p) => Object.fromEntries(
      COLUNAS.map(([c]) => [c, p[c] === null ? '' : String(p[c]).replace('.', ',')]),
    ) as typeof PRODUTO));
    window.scrollTo({ top: 0 });
  }

  const lista = (todas.dados ?? []).filter((a) =>
    (filtro.status === '' || (filtro.status === 'ABERTAS' ? !['CONCLUIDA', 'CANCELADA'].includes(a.status) : filtro.status === 'ATRASADAS' ? a.atrasada : a.status === filtro.status)) &&
    (!filtro.tipo || a.tipo === filtro.tipo) && (!filtro.responsavel || a.responsavelId === filtro.responsavel));

  const cartao = (a: Atividade) => (
    <CartaoAtividade key={a.id} atividade={a} maquinas={opMaquinas} podeExecutar={permitido('editar_operacao')} aoMudar={atualizar}>
      {gestor && a.safraId === safra.id && (
        <>
          <Botao tipo="secundario" onClick={() => abrir(a)}>Editar</Botao>
          {!['CONCLUIDA', 'CANCELADA'].includes(a.status) && (
            <Botao tipo="perigo" onClick={async () => {
              if (!confirm(`Cancelar “${a.nome}”?`)) return;
              try {
                await api(`/atividades/${a.id}/status`, 'POST', { status: 'CANCELADA' });
                await atualizar();
              } catch (e) {
                setFalha((e as Error).message);
              }
            }}>
              Cancelar atividade
            </Botao>
          )}
        </>
      )}
    </CartaoAtividade>
  );
  const filtroClasse = 'min-h-11 rounded-lg border border-linha bg-white px-3 text-sm';

  return (
    <>
      {falha && <Aviso>{falha}</Aviso>}
      {editando && (
        <Cartao titulo={editando === 'nova' ? 'Nova atividade' : 'Editar atividade'}>
          <Formulario
            key={editando === 'nova' ? 'nova' : editando.id}
            campos={camposAtividade({ talhoes, funcionarios: opFuncionarios, maquinas: opMaquinas, comCustos: permitido('editar_financeiro') })}
            inicial={editando === 'nova' ? { data: referencia, prioridade: 'MEDIA' } : { ...editando }}
            cancelar={() => setEditando(null)}
            extra={() => (
              <fieldset className="space-y-2 rounded-lg border border-linha p-3">
                <legend className="px-1 text-sm font-medium">Produtos (opcional)</legend>
                {produtos.map((p, i) => (
                  <div key={i} className="grid grid-cols-2 gap-2 sm:grid-cols-7">
                    {COLUNAS.map(([campo, rotulo]) => (
                      <input key={campo} aria-label={rotulo} placeholder={rotulo} value={p[campo]} className="min-h-11 min-w-0 rounded-lg border border-linha px-2 text-sm"
                        onChange={(e) => setProdutos((l) => l.map((x, j) => (j === i ? { ...x, [campo]: e.target.value } : x)))} />
                    ))}
                    <Botao tipo="perigo" onClick={() => setProdutos((l) => l.filter((_, j) => j !== i))}>Tirar</Botao>
                  </div>
                ))}
                <Botao tipo="secundario" onClick={() => setProdutos((l) => [...l, PRODUTO])}>Adicionar produto</Botao>
                <p className="text-xs text-gray-500">O sistema não recomenda produtos nem doses. Siga o receituário do seu agrônomo.</p>
              </fieldset>
            )}
            enviar={async (campos) => {
              const corpo = {
                ...campos,
                produtos: produtos.filter((p) => p.nome.trim()).map((p) => ({
                  ...p,
                  quantidade: p.quantidade.trim().replace(',', '.') || null,
                  carenciaDias: p.carenciaDias.trim() || null,
                  reentradaHoras: p.reentradaHoras.trim() || null,
                })),
              };
              if (editando === 'nova') await api(`/safras/${safra.id}/atividades`, 'POST', corpo);
              else await api(`/atividades/${editando.id}`, 'PUT', corpo);
              setEditando(null);
              await atualizar();
            }}
          />
        </Cartao>
      )}

      <Cartao titulo="Calendário agrícola" acoes={gestor && !editando && <Botao onClick={() => abrir('nova')}>Nova atividade</Botao>}>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          {(['dia', 'semana', 'mes'] as const).map((v) => (
            <Botao key={v} tipo={visao === v ? 'principal' : 'secundario'} onClick={() => setVisao(v)}>
              {{ dia: 'Dia', semana: 'Semana', mes: 'Mês' }[v]}
            </Botao>
          ))}
          <Botao tipo="secundario" aria-label="Período anterior" onClick={() => setReferencia(deslocar(visao, referencia, -1))}>‹</Botao>
          <Botao tipo="secundario" onClick={() => setReferencia(hoje())}>Hoje</Botao>
          <Botao tipo="secundario" aria-label="Próximo período" onClick={() => setReferencia(deslocar(visao, referencia, 1))}>›</Botao>
          <strong className="inline-block first-letter:uppercase">{titulo(visao, referencia)}</strong>
        </div>
        {!agenda.dados ? <Carregando erro={agenda.erro} tentar={agenda.recarregar} /> : visao === 'dia' ? (
          agenda.dados.length === 0 ? <Vazio>Nada programado neste dia.</Vazio> : <ul className="space-y-3">{agenda.dados.map(cartao)}</ul>
        ) : (
          <Calendario visao={visao} referencia={referencia} atividades={agenda.dados} abrirDia={(d) => { setReferencia(d); setVisao('dia'); }} />
        )}
      </Cartao>

      <Cartao titulo={`Lista e histórico da safra ${safra.nome}`}>
        <div className="mb-3 flex flex-wrap gap-2">
          <select aria-label="Situação" className={filtroClasse} value={filtro.status} onChange={(e) => setFiltro((f) => ({ ...f, status: e.target.value }))}>
            <option value="ABERTAS">Em aberto</option>
            <option value="ATRASADAS">Atrasadas</option>
            <option value="">Todas</option>
            {Object.entries(STATUS_ATIVIDADE).map(([v, n]) => <option key={v} value={v}>{n}</option>)}
          </select>
          <select aria-label="Tipo de serviço" className={filtroClasse} value={filtro.tipo} onChange={(e) => setFiltro((f) => ({ ...f, tipo: e.target.value }))}>
            <option value="">Todos os serviços</option>
            {Object.entries(TIPOS_ATIVIDADE).map(([v, n]) => <option key={v} value={v}>{n}</option>)}
          </select>
          <select aria-label="Responsável" className={filtroClasse} value={filtro.responsavel} onChange={(e) => setFiltro((f) => ({ ...f, responsavel: e.target.value }))}>
            <option value="">Toda a equipe</option>
            {opFuncionarios.map(([v, n]) => <option key={v} value={v}>{n}</option>)}
          </select>
        </div>
        {!todas.dados ? <Carregando erro={todas.erro} tentar={todas.recarregar} /> : lista.length === 0 ? <Vazio>Nenhuma atividade com esses filtros.</Vazio> : <ul className="space-y-3">{lista.map(cartao)}</ul>}
      </Cartao>
    </>
  );
}
