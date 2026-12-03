'use client';
import { formatarNumero } from '@cafe/shared';
import Link from 'next/link';
import { useState } from 'react';
import { camposHorario, type Opcoes } from '@/components/campos-operacao';
import { CartaoAtividade } from '@/components/CartaoAtividade';
import { Formulario } from '@/components/Formulario';
import { usePropriedade } from '@/components/propriedade';
import { Aviso, Botao, Carregando, Cartao, Tabela, Vazio } from '@/components/ui';
import { api } from '@/lib/api';
import { hoje } from '@/lib/formatos';
import type { Atividade, Maquina } from '@/lib/tipos-operacao';
import { useDados } from '@/lib/useDados';

interface Minhas {
  safraId: string | null;
  funcionario: { id: string; nome: string } | null;
  atividades: Atividade[];
  talhoes: { id: string; codigo: string; nome: string; area: string; variedade: string }[];
  horas: { id: string; inicioEm: string; fimEm: string; horas: string; atividade: { nome: string } | null }[];
  maquinas: Pick<Maquina, 'id' | 'nome' | 'horimetro'>[];
}

const quando = (v: string) => new Date(v).toLocaleString('pt-BR', { timeZone: 'UTC', dateStyle: 'short', timeStyle: 'short' });

export default function MinhasAtividades() {
  const { propriedade } = usePropriedade();
  const { dados, erro, recarregar } = useDados<Minhas>(`/propriedades/${propriedade.id}/minhas`);
  const [lancando, setLancando] = useState(false);
  if (!dados) return <Carregando erro={erro} tentar={recarregar} />;
  if (!dados.funcionario) {
    return <Aviso tom="info">Sua conta ainda não está ligada a um funcionário. Peça ao administrador para fazer o vínculo em “Funcionários”.</Aviso>;
  }
  const funcionarioId = dados.funcionario.id;
  const maquinas: Opcoes = dados.maquinas.map((m) => [m.id, m.nome]);
  const abertas = dados.atividades.filter((a) => a.status !== 'CONCLUIDA');
  const concluidas = dados.atividades.filter((a) => a.status === 'CONCLUIDA').reverse();
  const lista = (itens: Atividade[], vazio: string) =>
    itens.length === 0 ? <Vazio>{vazio}</Vazio> : (
      <ul className="space-y-3">
        {itens.map((a) => <CartaoAtividade key={a.id} atividade={a} maquinas={maquinas} podeExecutar aoMudar={recarregar} />)}
      </ul>
    );

  return (
    <>
      <Link href="/campo" className="block rounded-xl bg-mata p-4 text-center font-semibold text-white">
        Abrir modo campo (funciona sem internet)
      </Link>
      <Cartao titulo={`A fazer (${abertas.length})`}>{lista(abertas, 'Nenhum serviço pendente.')}</Cartao>
      <Cartao titulo="Meus talhões">
        {dados.talhoes.length === 0 ? <Vazio>Nenhum talhão sob sua responsabilidade.</Vazio> : (
          <ul className="grid gap-2 sm:grid-cols-2">
            {dados.talhoes.map((t) => (
              <li key={t.id} className="rounded-lg border border-linha p-3">
                <strong>{t.codigo}</strong> — {t.nome}
                <span className="block text-sm text-gray-600">{formatarNumero(t.area)} ha · {t.variedade}</span>
              </li>
            ))}
          </ul>
        )}
      </Cartao>
      <Cartao titulo="Minhas horas" acoes={!lancando && <Botao tipo="secundario" onClick={() => setLancando(true)}>Lançar horas</Botao>}>
        {lancando && !dados.safraId && <Aviso tom="info">Não há safra aberta para lançar horas.</Aviso>}
        {lancando && dados.safraId && (
          <div className="mb-4">
            <Formulario
              inicial={{ data: hoje() }}
              cancelar={() => setLancando(false)}
              campos={[...camposHorario, { nome: 'maquinaId', rotulo: 'Máquina', tipo: 'selecao', opcoes: maquinas }, { nome: 'observacoes', rotulo: 'O que foi feito', tipo: 'area' }]}
              enviar={async (c) => {
                await api(`/safras/${dados.safraId}/apontamentos`, 'POST', { ...c, funcionarioId });
                setLancando(false);
                await recarregar();
              }}
            />
          </div>
        )}
        {dados.horas.length === 0 ? <Vazio>Nenhuma hora lançada.</Vazio> : (
          <Tabela colunas={['Início', 'Fim', 'Horas', 'Serviço']}>
            {dados.horas.map((h) => (
              <tr key={h.id}><td>{quando(h.inicioEm)}</td><td>{quando(h.fimEm)}</td><td>{formatarNumero(h.horas)}</td><td>{h.atividade?.nome ?? '—'}</td></tr>
            ))}
          </Tabela>
        )}
      </Cartao>
      <Cartao titulo={`Concluídos (${concluidas.length})`}>{lista(concluidas, 'Nada concluído ainda.')}</Cartao>
    </>
  );
}
