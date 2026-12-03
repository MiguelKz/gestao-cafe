'use client';
import { formatarData, formatarNumero, PRIORIDADES, STATUS_ATIVIDADE, TIPOS_ATIVIDADE } from '@cafe/shared';
import { type ReactNode, useState } from 'react';
import { api } from '@/lib/api';
import { comprimirFoto } from '@/lib/campo';
import { hoje, reais } from '@/lib/formatos';
import type { Atividade } from '@/lib/tipos-operacao';
import { camposHorario, camposUsoExtra, type Opcoes } from './campos-operacao';
import { Formulario } from './Formulario';
import { Aviso, Botao } from './ui';

/** Uma atividade com as ações de campo: iniciar, registrar impedimento e concluir. */
export function CartaoAtividade({ atividade: a, maquinas, podeExecutar, aoMudar, children }: {
  atividade: Atividade; maquinas: Opcoes; podeExecutar: boolean; aoMudar: () => Promise<unknown>; children?: ReactNode;
}) {
  const [modo, setModo] = useState<'concluir' | 'impedir' | null>(null);
  const [erro, setErro] = useState('');
  const aberta = a.status !== 'CONCLUIDA' && a.status !== 'CANCELADA';

  async function mudar(status: string, motivo?: string) {
    setErro('');
    try {
      await api(`/atividades/${a.id}/status`, 'POST', { status, motivo });
      await aoMudar();
    } catch (e) {
      setErro((e as Error).message);
    }
  }

  return (
    <li className="rounded-xl border border-linha bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="font-semibold text-mata">{a.nome}</p>
          <p className="text-sm text-gray-600">
            {TIPOS_ATIVIDADE[a.tipo]} · {a.talhao ? `${a.talhao.codigo} — ${a.talhao.nome}` : 'sem talhão'}
          </p>
        </div>
        <div className="flex gap-1 text-xs font-medium">
          {a.atrasada && <span className="rounded bg-red-100 px-2 py-1 text-red-900">⚠ Atrasada</span>}
          <span className="rounded bg-areia px-2 py-1">{STATUS_ATIVIDADE[a.status]}</span>
        </div>
      </div>
      <p className="mt-2 text-sm">
        {formatarData(a.data)}{a.horario && ` às ${a.horario}`} · prazo {formatarData(a.prazo)} · prioridade {PRIORIDADES[a.prioridade].toLowerCase()}
        <br />
        Responsável: {a.responsavel?.nome ?? 'a definir'}{a.maquina && ` · ${a.maquina.nome}`}
      </p>
      {a.produtos.length > 0 && (
        <p className="mt-1 text-sm">Produtos: {a.produtos.map((p) => [p.nome, p.quantidade && formatarNumero(p.quantidade), p.unidade, p.dose && `(dose ${p.dose})`].filter(Boolean).join(' ')).join('; ')}</p>
      )}
      {(a.descricao || a.observacoes) && <p className="mt-1 whitespace-pre-wrap text-sm text-gray-600">{[a.descricao, a.observacoes].filter(Boolean).join('\n')}</p>}
      {a.status === 'IMPEDIDA' && <p className="mt-1 text-sm">Impedimento: {a.motivo}</p>}
      {a.status === 'CONCLUIDA' && (
        <p className="mt-1 text-sm">
          Concluída em {formatarData(a.concluidaEm)} · {formatarNumero(a.horas)} h · {formatarNumero(a.hectares)} ha{a.conclusao && ` · ${a.conclusao}`}
        </p>
      )}
      {a.custoRealizado !== undefined && (
        <p className="mt-1 text-sm text-gray-600">Custo previsto {reais(a.custoPrevisto)} · apropriado {reais(a.custoRealizado)}</p>
      )}
      {a.avisos.map((t) => <p key={t} className="mt-2 rounded border border-amber-300 bg-amber-50 p-2 text-sm text-amber-900">⚠ {t}</p>)}
      {a.fotos.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-2">
          {a.fotos.map((f, i) => (
            <a key={f.id} href={`/api/fotos/${f.id}`} target="_blank" rel="noreferrer">
              {/* A foto exige sessão; o otimizador de imagens do Next não a alcançaria. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/api/fotos/${f.id}`} alt={`Foto ${i + 1} de ${a.nome}`} className="size-20 rounded-lg border border-linha object-cover" />
            </a>
          ))}
        </div>
      )}
      {podeExecutar && a.status !== 'CANCELADA' && (
        <label className="mt-2 inline-block cursor-pointer text-sm text-mata underline focus-within:outline">
          Adicionar foto
          <input type="file" accept="image/*" className="sr-only" onChange={async (e) => {
            const arquivo = e.target.files?.[0];
            e.target.value = '';
            if (!arquivo) return;
            setErro('');
            try {
              await api(`/atividades/${a.id}/fotos`, 'POST', await comprimirFoto(arquivo));
              await aoMudar();
            } catch (x) {
              setErro((x as Error).message);
            }
          }} />
        </label>
      )}
      {erro && <div className="mt-2"><Aviso>{erro}</Aviso></div>}

      <div className="mt-3 flex flex-wrap gap-2">
        {podeExecutar && aberta && !modo && (
          <>
            {a.status !== 'EM_ANDAMENTO' && <Botao tipo="secundario" onClick={() => mudar('EM_ANDAMENTO')}>Iniciar</Botao>}
            <Botao onClick={() => setModo('concluir')}>Concluir</Botao>
            <Botao tipo="secundario" onClick={() => setModo('impedir')}>Não consigo fazer</Botao>
          </>
        )}
        {children}
      </div>
      {modo === 'impedir' && (
        <div className="mt-3">
          <Formulario
            rotulo="Registrar impedimento"
            cancelar={() => setModo(null)}
            campos={[{ nome: 'motivo', rotulo: 'O que impediu?', tipo: 'area', obrigatorio: true }]}
            enviar={async (c) => {
              await api(`/atividades/${a.id}/status`, 'POST', { status: 'IMPEDIDA', motivo: c.motivo });
              setModo(null);
              await aoMudar();
            }}
          />
        </div>
      )}
      {modo === 'concluir' && (
        <div className="mt-3">
          <Formulario
            rotulo="Concluir serviço"
            cancelar={() => setModo(null)}
            inicial={{ data: hoje(), maquinaId: a.maquinaId }}
            campos={[
              ...camposHorario,
              { nome: 'maquinaId', rotulo: 'Máquina usada', tipo: 'selecao', opcoes: maquinas },
              ...camposUsoExtra,
              { nome: 'observacoes', rotulo: 'Observações e produtos usados', tipo: 'area' },
            ]}
            enviar={async (c) => {
              await api(`/atividades/${a.id}/concluir`, 'POST', c);
              setModo(null);
              await aoMudar();
            }}
          />
        </div>
      )}
    </li>
  );
}
