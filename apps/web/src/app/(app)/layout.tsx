'use client';
import { Bell, LogOut, MessageCircle, Sprout, UserRound } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { type ReactNode, useEffect, useState } from 'react';
import { Marca } from '@/components/Marca';
import { Botao, Carregando } from '@/components/ui';
import { api } from '@/lib/api';
import { limparPacote } from '@/lib/campo';
import { useConversas } from '@/lib/mensagens';
import { esquecerPush, retomarPush } from '@/lib/push';
import type { Usuario } from '@/lib/tipos';
import { useDados } from '@/lib/useDados';

// O menu cresce a cada fase; só entra o que já funciona.
const MENU = [
  { href: '/propriedades', rotulo: 'Propriedades', icone: Sprout },
  { href: '/mensagens', rotulo: 'Mensagens', icone: MessageCircle },
  { href: '/notificacoes', rotulo: 'Avisos', icone: Bell },
  { href: '/perfil', rotulo: 'Minha conta', icone: UserRound },
];

function ConfirmeEmail({ email, aoConferir }: { email: string; aoConferir: () => Promise<void> }) {
  const [mensagem, setMensagem] = useState('');
  return (
    <div className="space-y-3 rounded-xl border border-linha bg-white p-5">
      <h1 className="text-xl font-semibold text-mata">Confirme o seu e-mail</h1>
      <p>Enviamos um link para <strong>{email}</strong>. Abra-o para liberar o sistema.</p>
      {mensagem && <p role="status" className="text-sm">{mensagem}</p>}
      <div className="flex flex-wrap gap-2">
        <Botao onClick={() => aoConferir()}>Já confirmei</Botao>
        <Botao tipo="secundario" onClick={() => api('/eu/reenviar-confirmacao', 'POST').then(() => setMensagem('Enviamos um novo link.')).catch((e) => setMensagem(e.message))}>
          Reenviar link
        </Botao>
      </div>
    </div>
  );
}

export default function Aplicacao({ children }: { children: ReactNode }) {
  const caminho = usePathname();
  const rota = useRouter();
  const { dados: usuario, erro, recarregar } = useDados<Usuario>('/eu');
  const avisos = useDados<{ lida: boolean }[]>('/notificacoes');
  const novos = avisos.dados?.filter((a) => !a.lida).length ?? 0;
  const atualizarAvisos = avisos.recarregar;
  const conversas = useConversas(15);
  const atualizarConversas = conversas.recarregar;
  useEffect(() => {
    void atualizarConversas();
    const ouvir = () => {
      void atualizarConversas();
      void atualizarAvisos();
    };
    window.addEventListener('mensagens-lidas', ouvir);
    return () => window.removeEventListener('mensagens-lidas', ouvir);
  }, [caminho, atualizarConversas, atualizarAvisos]);
  // Os avisos também são conferidos quando chega mensagem.
  useEffect(() => {
    void atualizarAvisos();
  }, [conversas.novas, atualizarAvisos]);
  // Confere de novo ao trocar de tela e quando algo é marcado como lido.
  useEffect(() => {
    void atualizarAvisos();
    const ouvir = () => void atualizarAvisos();
    window.addEventListener('avisos-lidos', ouvir);
    return () => window.removeEventListener('avisos-lidos', ouvir);
  }, [caminho, atualizarAvisos]);
  const usuarioId = usuario?.id;
  useEffect(() => {
    if (usuarioId) void retomarPush(usuarioId).catch(() => {});
  }, [usuarioId]);
  if (!usuario) return <div className="p-4"><Carregando erro={erro} tentar={recarregar} /></div>;

  return (
    <div className="min-h-screen">
      <header className="bg-mata-escura text-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
          <Link href="/propriedades"><Marca /></Link>
          <nav aria-label="Principal" className="order-last w-full sm:order-none sm:w-auto">
            <ul className="grid grid-cols-4 gap-1 sm:flex">
              {MENU.map(({ href, rotulo, icone: Icone }) => (
                <li key={href}>
                  <Link
                    href={href}
                    aria-current={caminho.startsWith(href) ? 'page' : undefined}
                    className="relative flex min-h-12 flex-col items-center justify-center gap-0.5 whitespace-nowrap rounded-xl px-1 text-xs font-medium hover:bg-white/10 aria-[current=page]:bg-white/15 sm:min-h-11 sm:flex-row sm:gap-2 sm:px-3 sm:text-sm"
                  >
                    <Icone className="size-4" aria-hidden="true" />
                    {rotulo}
                    {href === '/mensagens' && conversas.novas > 0 && (
                      <span className="absolute right-2 top-0 rounded-full bg-ouro px-1.5 text-xs font-bold text-torra sm:static sm:px-2" aria-label={`${conversas.novas} mensagens novas`}>{conversas.novas}</span>
                    )}
                    {href === '/notificacoes' && novos > 0 && (
                      <span className="absolute right-2 top-0 rounded-full bg-ouro px-1.5 text-xs font-bold text-torra sm:static sm:px-2" aria-label={`${novos} não lidos`}>{novos}</span>
                    )}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <div className="ml-auto flex items-center gap-3">
            <span className="hidden text-sm text-green-100 md:block">{usuario.nome}</span>
            <button
              type="button"
              className="flex min-h-11 items-center gap-2 rounded-xl border border-white/30 px-3 text-sm font-medium hover:bg-white/10"
              onClick={async () => {
                await api('/auth/sair', 'POST');
                await limparPacote().catch(() => {});
                await esquecerPush().catch(() => {});
                rota.replace('/entrar');
              }}
            >
              <LogOut className="size-4" aria-hidden="true" /> Sair
            </button>
          </div>
        </div>
      </header>
      {usuario.demonstracao && (
        <p className="bg-ouro px-4 py-1.5 text-center text-sm font-bold text-torra">
          DEMONSTRAÇÃO — todos os dados são fictícios
        </p>
      )}
      <main className="mx-auto max-w-7xl space-y-5 p-4 md:p-6">
        {/* Sem confirmar, só a própria conta fica acessível. */}
        {usuario.precisaConfirmarEmail && caminho !== '/perfil' ? <ConfirmeEmail email={usuario.email} aoConferir={recarregar} /> : children}
      </main>
    </div>
  );
}
