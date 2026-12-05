'use client';
import {
  apontamentoSchema, conclusaoSchema, formatarData, formatarNumero, STATUS_ATIVIDADE, statusSchema, TIPOS_ATIVIDADE,
} from '@cafe/shared';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { camposHorario, camposUsoExtra } from '@/components/campos-operacao';
import { Formulario } from '@/components/Formulario';
import { Aviso, Botao, Carregando, Vazio } from '@/components/ui';
import { ErroApi } from '@/lib/api';
import {
  baixarPacote, comprimirFoto, type Envio, guardarEnvio, lerFila, lerPacote, type Pacote, type PropriedadeCampo, removerEnvio, sincronizar,
} from '@/lib/campo';
import { hoje } from '@/lib/formatos';
import type { Atividade } from '@/lib/tipos-operacao';

type Registrar = (envio: Omit<Envio, 'id' | 'criadaEm' | 'estado' | 'usuarioId'>) => Promise<void>;

/** Valida no aparelho com as mesmas regras do servidor, para o erro aparecer mesmo sem internet. */
function validar(esquema: { safeParse: (v: unknown) => { success: boolean; error?: { issues: { path: PropertyKey[]; message: string }[] } } }, dados: object) {
  const r = esquema.safeParse(dados);
  if (r.success) return;
  const campos = Object.fromEntries(r.error!.issues.map((i) => [i.path.join('.'), i.message]));
  throw new ErroApi(400, 'Confira os campos destacados.', campos);
}

export default function Campo() {
  const [pacote, setPacote] = useState<Pacote | null>();
  const [fila, setFila] = useState<Envio[]>([]);
  const [conexao, setConexao] = useState<'ok' | 'sem-conexao' | 'sem-sessao'>('ok');
  const [sincronizando, setSincronizando] = useState(false);
  const [erro, setErro] = useState('');

  const atualizar = useCallback(async () => {
    setSincronizando(true);
    setErro('');
    try {
      let atual = await lerPacote();
      if (atual) {
        setPacote(atual);
        setFila(await lerFila(atual.usuario.id));
        await sincronizar(atual.usuario.id);
      }
      const baixado = await baixarPacote();
      if (baixado.pacote) {
        // Se outra pessoa entrou neste aparelho, a fila dela é a que vale agora.
        if (baixado.pacote.usuario.id !== atual?.usuario.id) await sincronizar(baixado.pacote.usuario.id);
        atual = baixado.pacote;
        setConexao('ok');
      } else {
        setConexao(baixado.semSessao ? 'sem-sessao' : 'sem-conexao');
      }
      setPacote(atual ?? null);
      if (atual) setFila(await lerFila(atual.usuario.id));
    } catch (e) {
      setErro((e as Error).message);
      setPacote((p) => p ?? null);
    } finally {
      setSincronizando(false);
    }
  }, []);

  useEffect(() => {
    if (process.env.NODE_ENV === 'production') void navigator.serviceWorker?.register('/sw.js');
    // Pede ao navegador para não descartar os registros quando faltar espaço.
    void navigator.storage?.persist?.();
    void atualizar();
    const aoVoltar = () => void atualizar();
    window.addEventListener('online', aoVoltar);
    const intervalo = setInterval(aoVoltar, 60_000);
    return () => {
      window.removeEventListener('online', aoVoltar);
      clearInterval(intervalo);
    };
  }, [atualizar]);

  if (pacote === undefined) return <Carregando />;

  const registrar: Registrar = async (envio) => {
    await guardarEnvio({ ...envio, id: crypto.randomUUID(), criadaEm: Date.now(), estado: 'pendente', usuarioId: pacote!.usuario.id });
    setFila(await lerFila(pacote!.usuario.id));
    void atualizar();
  };

  async function mexerNaFila(acao: () => Promise<unknown>) {
    await acao();
    await atualizar();
  }

  return (
    <main className="mx-auto max-w-xl space-y-4 p-4 text-lg">
      <header className="rounded-xl bg-mata-escura p-4 text-white">
        <p className="text-xl font-bold">Café Campo</p>
        {pacote && <p className="text-base">{pacote.usuario.nome}{pacote.usuario.demonstracao && ' · DEMONSTRAÇÃO (dados fictícios)'}</p>}
        <p role="status" className="mt-2 text-base">
          {conexao === 'ok' ? '● Conectado' : conexao === 'sem-conexao' ? '○ Sem conexão: seus registros ficam no aparelho' : '○ Sessão encerrada'}
          {fila.length > 0 && ` · ${fila.length} não enviado(s)`}
        </p>
        {pacote && <p className="text-sm text-green-100">Dados baixados em {new Date(pacote.geradoEm).toLocaleString('pt-BR')}</p>}
        <div className="mt-2 flex gap-2">
          <Botao tipo="secundario" disabled={sincronizando} onClick={() => atualizar()}>{sincronizando ? 'Sincronizando…' : 'Sincronizar agora'}</Botao>
          <Link href="/mensagens" className="inline-flex min-h-11 items-center px-2 text-base underline">Mensagens</Link>
          <Link href="/propriedades" className="inline-flex min-h-11 items-center px-2 text-base underline">Sistema completo</Link>
        </div>
      </header>

      {erro && <Aviso>{erro}</Aviso>}
      {conexao === 'sem-sessao' && (
        <Aviso tom="info">Entre de novo para enviar os registros. <Link className="underline" href="/entrar?voltar=/campo">Entrar</Link></Aviso>
      )}

      {fila.length > 0 && (
        <section className="rounded-xl border-2 border-amber-400 bg-amber-50 p-4">
          <h2 className="font-semibold">Ainda não enviado</h2>
          <ul className="mt-2 space-y-2 text-base">
            {fila.map((e) => (
              <li key={e.id}>
                {e.estado === 'recusada' ? '✕' : '◷'} {e.rotulo}
                {e.estado === 'recusada' && (
                  <div className="mt-1 space-y-2">
                    <p className="text-red-900">Recusado: {e.mensagem}</p>
                    <div className="flex gap-2">
                      <Botao tipo="secundario" onClick={() => mexerNaFila(() => guardarEnvio({ ...e, estado: 'pendente', mensagem: undefined }))}>Tentar de novo</Botao>
                      <Botao tipo="perigo" onClick={() => confirm('Descartar este registro? Ele não será enviado.') && mexerNaFila(() => removerEnvio(e.id))}>Descartar</Botao>
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {!pacote ? (
        <Vazio>
          Conecte-se e <Link className="underline" href="/entrar?voltar=/campo">entre na sua conta</Link> uma vez para baixar suas atividades.
        </Vazio>
      ) : pacote.propriedades.length === 0 ? (
        <Vazio>Sua conta ainda não está ligada a um funcionário. Fale com o administrador.</Vazio>
      ) : (
        pacote.propriedades.map((p) => <Propriedade key={p.id} propriedade={p} fila={fila} registrar={registrar} />)
      )}
    </main>
  );
}

function Propriedade({ propriedade: p, fila, registrar }: { propriedade: PropriedadeCampo; fila: Envio[]; registrar: Registrar }) {
  const [lancando, setLancando] = useState(false);
  const aceitos = fila.filter((e) => e.estado === 'pendente');
  // O que está na fila já aparece na tela como feito.
  const atividades = p.atividades.map((a) => ({
    ...a,
    status: aceitos.reduce((s, e) => (e.efeito?.atividadeId === a.id ? (e.efeito.status ?? s) : s), a.status),
  }));
  const abertas = atividades.filter((a) => a.status !== 'CONCLUIDA');
  const concluidas = atividades.filter((a) => a.status === 'CONCLUIDA').reverse().slice(0, 10);
  const naFila = (id: string) => fila.some((e) => e.efeito?.atividadeId === id);

  return (
    <section className="space-y-3">
      <h2 className="text-xl font-bold text-mata">{p.nome}</h2>
      {abertas.length === 0 && <Vazio>Nenhum serviço pendente.</Vazio>}
      {abertas.map((a) => <Servico key={a.id} atividade={a} propriedade={p} naFila={naFila(a.id)} registrar={registrar} />)}

      {p.safraId && (
        lancando ? (
          <div className="rounded-xl border border-linha bg-white p-4">
            <Formulario
              rotulo="Guardar horas"
              inicial={{ data: hoje() }}
              cancelar={() => setLancando(false)}
              campos={[...camposHorario, { nome: 'observacoes', rotulo: 'O que foi feito', tipo: 'area' }]}
              enviar={async (c) => {
                const corpo = { ...c, funcionarioId: p.funcionario.id };
                validar(apontamentoSchema, corpo);
                await registrar({ grupo: 'horas', url: `/safras/${p.safraId}/apontamentos`, rotulo: `Horas de ${formatarData(String(c.data))}, ${c.inicio} a ${c.fim}`, corpo });
                setLancando(false);
              }}
            />
          </div>
        ) : <Botao tipo="secundario" className="w-full" onClick={() => setLancando(true)}>Lançar horas sem atividade</Botao>
      )}

      {p.talhoes.length > 0 && (
        <details className="rounded-xl border border-linha bg-white p-4">
          <summary className="font-semibold">Meus talhões ({p.talhoes.length})</summary>
          <ul className="mt-2 text-base">
            {p.talhoes.map((t) => <li key={t.id}><strong>{t.codigo}</strong> — {t.nome} · {formatarNumero(t.area)} ha · {t.variedade}</li>)}
          </ul>
        </details>
      )}
      {concluidas.length > 0 && (
        <details className="rounded-xl border border-linha bg-white p-4">
          <summary className="font-semibold">Concluídos recentes ({concluidas.length})</summary>
          <div className="mt-2 space-y-3">
            {concluidas.map((a) => <Servico key={a.id} atividade={a} propriedade={p} naFila={naFila(a.id)} registrar={registrar} />)}
          </div>
        </details>
      )}
    </section>
  );
}

function Servico({ atividade: a, propriedade: p, naFila, registrar }: {
  atividade: Atividade; propriedade: PropriedadeCampo; naFila: boolean; registrar: Registrar;
}) {
  const [modo, setModo] = useState<'concluir' | 'impedir' | null>(null);
  const [erro, setErro] = useState('');
  const concluida = a.status === 'CONCLUIDA';
  const efeito = (status?: Atividade['status']) => ({ atividadeId: a.id, status });

  async function fotografar(arquivo: File) {
    setErro('');
    try {
      await registrar({ grupo: a.id, url: `/atividades/${a.id}/fotos`, rotulo: `Foto de “${a.nome}”`, arquivo: await comprimirFoto(arquivo), efeito: efeito() });
    } catch (e) {
      setErro((e as Error).message);
    }
  }

  return (
    <article className="rounded-xl border border-linha bg-white p-4">
      <p className="text-xl font-semibold text-mata">{a.nome}</p>
      <p className="text-base">{TIPOS_ATIVIDADE[a.tipo]}{a.talhao && ` · ${a.talhao.codigo} — ${a.talhao.nome}`}</p>
      <p className="text-base">
        {a.atrasada && !concluida && <strong className="text-red-800">⚠ Atrasada · </strong>}
        {formatarData(a.data)} · {STATUS_ATIVIDADE[a.status]}{naFila && ' · ◷ aguardando envio'}
      </p>
      {(a.descricao || a.observacoes) && <p className="mt-1 whitespace-pre-wrap text-base text-gray-700">{[a.descricao, a.observacoes].filter(Boolean).join('\n')}</p>}
      {a.produtos.map((x) => <p key={x.nome} className="text-base">Produto: {x.nome} {x.dose && `· dose ${x.dose}`} {x.reentradaHoras ? `· reentrada ${x.reentradaHoras} h` : ''}</p>)}
      {a.avisos.map((t) => <p key={t} className="mt-1 rounded bg-amber-100 p-2 text-base">⚠ {t}</p>)}
      {erro && <Aviso>{erro}</Aviso>}

      {!modo && (
        <div className="mt-3 grid grid-cols-2 gap-2">
          {!concluida && (
            <>
              <Botao className="col-span-2 min-h-14 text-xl" onClick={() => setModo('concluir')}>Concluir</Botao>
              <Botao tipo="secundario" disabled={a.status === 'EM_ANDAMENTO'} onClick={() => registrar({
                grupo: a.id, url: `/atividades/${a.id}/status`, rotulo: `Início de “${a.nome}”`, corpo: { status: 'EM_ANDAMENTO' }, efeito: efeito('EM_ANDAMENTO'),
              }).catch((e) => setErro(e.message))}>Iniciar</Botao>
              <Botao tipo="secundario" onClick={() => setModo('impedir')}>Não consigo</Botao>
            </>
          )}
          <label className="col-span-2 flex min-h-11 cursor-pointer items-center justify-center rounded-lg border border-linha font-medium text-mata focus-within:outline">
            📷 Tirar foto
            <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => {
              const arquivo = e.target.files?.[0];
              e.target.value = '';
              if (arquivo) void fotografar(arquivo);
            }} />
          </label>
        </div>
      )}
      {modo === 'impedir' && (
        <div className="mt-3">
          <Formulario
            rotulo="Guardar impedimento"
            cancelar={() => setModo(null)}
            campos={[{ nome: 'motivo', rotulo: 'O que impediu?', tipo: 'area', obrigatorio: true }]}
            enviar={async (c) => {
              const corpo = { status: 'IMPEDIDA', motivo: c.motivo };
              validar(statusSchema, corpo);
              await registrar({ grupo: a.id, url: `/atividades/${a.id}/status`, rotulo: `Impedimento em “${a.nome}”`, corpo, efeito: efeito('IMPEDIDA') });
              setModo(null);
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
              { nome: 'maquinaId', rotulo: 'Máquina usada', tipo: 'selecao', opcoes: p.maquinas.map((m) => [m.id, m.nome] as const) },
              ...camposUsoExtra,
              { nome: 'observacoes', rotulo: 'Observações e produtos usados', tipo: 'area' },
            ]}
            enviar={async (c) => {
              validar(conclusaoSchema, c);
              await registrar({ grupo: a.id, url: `/atividades/${a.id}/concluir`, rotulo: `Conclusão de “${a.nome}”`, corpo: c, efeito: efeito('CONCLUIDA') });
              setModo(null);
            }}
          />
        </div>
      )}
    </article>
  );
}
