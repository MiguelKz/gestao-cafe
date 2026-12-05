'use client';
import { ArrowLeft, BellRing, Check, CheckCheck, Send } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { type FormEvent, Suspense, useEffect, useRef, useState } from 'react';
import { Aviso, Botao, Carregando, Vazio } from '@/components/ui';
import { api } from '@/lib/api';
import { type Conversa, useAtualizacao, useConversas } from '@/lib/mensagens';
import { useDados } from '@/lib/useDados';

interface Mensagem { id: string; texto: string; criadaEm: string; lidaEm: string | null; autor: string; minha: boolean }

const quando = (iso: string) => {
  const d = new Date(iso);
  const hoje = d.toDateString() === new Date().toDateString();
  return d.toLocaleString('pt-BR', hoje ? { hour: '2-digit', minute: '2-digit' } : { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
};

export default function Pagina() {
  return <Suspense><Mensagens /></Suspense>;
}

function Mensagens() {
  const rota = useRouter();
  const parametros = useSearchParams();
  const { dados: conversas, erro, recarregar } = useConversas(5);
  const propriedade = parametros.get('propriedade');
  const com = parametros.get('com');
  const aberta = conversas?.find((c) => c.propriedadeId === propriedade && c.integranteId === com);
  const [permissao, setPermissao] = useState<string>('indisponivel');
  useEffect(() => {
    if (typeof Notification !== 'undefined') setPermissao(Notification.permission);
  }, []);

  if (!conversas) return <Carregando erro={erro} tentar={recarregar} />;
  // Vindo do menu de uma fazenda, mostra as conversas dela primeiro.
  const lista = [...conversas].sort((a, b) => Number(b.propriedadeId === propriedade) - Number(a.propriedadeId === propriedade));
  const abrir = (c: Conversa) => rota.replace(`/mensagens?propriedade=${c.propriedadeId}&com=${c.integranteId}`);

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-3xl font-bold text-mata">Mensagens</h1>
        {permissao === 'default' && (
          <Botao tipo="secundario" onClick={async () => setPermissao(await Notification.requestPermission())}>
            <BellRing className="mr-2 inline size-4" aria-hidden="true" />
            Avisar neste aparelho
          </Botao>
        )}
      </div>

      {conversas.length === 0 ? (
        <Vazio>
          Ainda não há com quem conversar. O proprietário convida a equipe em “Acessos”, dentro da fazenda; cada pessoa precisa criar a própria conta.
        </Vazio>
      ) : (
        <div className="grid gap-4 md:grid-cols-[18rem_minmax(0,1fr)]">
          <ul aria-label="Conversas" className={`${aberta ? 'hidden md:block' : ''} space-y-2`}>
            {lista.map((c) => (
              <li key={`${c.propriedadeId}-${c.integranteId}`}>
                <button
                  type="button"
                  onClick={() => abrir(c)}
                  aria-current={aberta === c ? 'true' : undefined}
                  className="w-full rounded-2xl border border-linha bg-white p-3 text-left shadow-sm hover:border-folha aria-[current=true]:border-mata aria-[current=true]:bg-broto"
                >
                  <span className="flex items-center justify-between gap-2">
                    <strong className="truncate text-mata">{c.nome}</strong>
                    {c.naoLidas > 0 && <span className="rounded-full bg-cereja px-2 text-xs font-bold text-white" aria-label={`${c.naoLidas} novas`}>{c.naoLidas}</span>}
                  </span>
                  <span className="block truncate text-xs text-gray-600">{c.detalhe} · {c.propriedade}</span>
                  <span className={`mt-1 block truncate text-sm ${c.naoLidas ? 'font-semibold' : 'text-gray-600'}`}>
                    {c.ultima ? `${c.ultima.minha ? 'Você: ' : ''}${c.ultima.texto}` : 'Nenhuma mensagem ainda'}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <div className={aberta ? '' : 'hidden md:block'}>
            {aberta ? (
              <Thread key={`${aberta.propriedadeId}-${aberta.integranteId}`} conversa={aberta} aoMudar={recarregar} voltar={() => rota.replace('/mensagens')} />
            ) : (
              <Vazio>Escolha uma conversa.</Vazio>
            )}
          </div>
        </div>
      )}
    </>
  );
}

function Thread({ conversa: c, aoMudar, voltar }: { conversa: Conversa; aoMudar: () => Promise<unknown>; voltar: () => void }) {
  const url = `/propriedades/${c.propriedadeId}/conversas/${c.integranteId}`;
  const { dados, erro, recarregar } = useDados<Mensagem[]>(url);
  const [texto, setTexto] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [falha, setFalha] = useState('');
  const fim = useRef<HTMLDivElement>(null);
  useAtualizacao(recarregar, 4);

  // Mensagem nova conhecida pela lista: busca na hora.
  useEffect(() => {
    void recarregar();
  }, [c.ultima?.id, recarregar]);

  const ultimaId = dados?.at(-1)?.id;
  const temNova = dados?.some((m) => !m.minha && !m.lidaEm);
  useEffect(() => {
    fim.current?.scrollIntoView({ block: 'nearest' });
  }, [ultimaId]);
  useEffect(() => {
    if (!temNova || document.visibilityState !== 'visible') return;
    void api(`${url}/lidas`, 'POST').then(async () => {
      await Promise.all([recarregar(), aoMudar()]);
      window.dispatchEvent(new Event('mensagens-lidas'));
    }).catch(() => {});
  }, [temNova, url, recarregar, aoMudar]);

  async function enviar(e?: FormEvent) {
    e?.preventDefault();
    if (!texto.trim() || enviando) return;
    setEnviando(true);
    setFalha('');
    try {
      await api(url, 'POST', { texto });
      setTexto('');
      await Promise.all([recarregar(), aoMudar()]);
    } catch (x) {
      // O texto continua na caixa para tentar de novo.
      setFalha((x as Error).message);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <section aria-label={`Conversa com ${c.nome}`} className="flex flex-col overflow-hidden rounded-2xl border border-linha bg-white shadow-sm">
      <header className="flex items-center gap-2 border-b border-linha p-3">
        <button type="button" onClick={voltar} aria-label="Voltar para as conversas" className="min-h-11 rounded-xl px-2 md:hidden">
          <ArrowLeft className="size-5" aria-hidden="true" />
        </button>
        <div>
          <h2 className="font-bold text-mata">{c.nome}</h2>
          <p className="text-xs text-gray-600">{c.detalhe} · {c.propriedade}</p>
        </div>
      </header>
      <div role="log" className="h-[50vh] min-h-64 space-y-2 overflow-y-auto bg-areia/50 p-3">
        {!dados ? <Carregando erro={erro} tentar={recarregar} /> : dados.length === 0 ? (
          <p className="p-4 text-center text-gray-600">Escreva a primeira mensagem.</p>
        ) : (
          dados.map((m) => (
            <div key={m.id} className={`flex ${m.minha ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-[85%] rounded-2xl px-4 py-2 ${m.minha ? 'rounded-br-sm bg-mata text-white' : 'rounded-bl-sm border border-linha bg-white'}`}>
                {!m.minha && <p className="text-xs font-semibold text-terra">{m.autor}</p>}
                <p className="whitespace-pre-wrap break-words">{m.texto}</p>
                <p className={`mt-1 flex items-center justify-end gap-1 text-[0.7rem] ${m.minha ? 'text-green-100' : 'text-gray-500'}`}>
                  {quando(m.criadaEm)}
                  {m.minha && (m.lidaEm
                    ? <><CheckCheck className="size-3.5" aria-hidden="true" /> lida</>
                    : <><Check className="size-3.5" aria-hidden="true" /> enviada</>)}
                </p>
              </div>
            </div>
          ))
        )}
        <div ref={fim} />
      </div>
      {falha && <div className="p-3"><Aviso>{falha}</Aviso></div>}
      <form onSubmit={enviar} className="flex items-end gap-2 border-t border-linha p-3">
        <textarea
          aria-label="Escreva a mensagem"
          placeholder="Escreva a mensagem"
          rows={2}
          maxLength={2000}
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          onKeyDown={(e) => {
            // Enter envia; Shift+Enter quebra a linha.
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void enviar();
            }
          }}
          className="min-h-12 flex-1 resize-none rounded-xl border border-linha px-3 py-2"
        />
        <Botao type="submit" disabled={enviando || !texto.trim()} className="min-h-12">
          <Send className="mr-2 inline size-4" aria-hidden="true" />
          Enviar
        </Botao>
      </form>
    </section>
  );
}
