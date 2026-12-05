'use client';
import Link from 'next/link';
import { Botao, Carregando, Cartao, Vazio } from '@/components/ui';
import { api } from '@/lib/api';
import { useDados } from '@/lib/useDados';

interface Aviso { chave: string; titulo: string; detalhe: string; urgente: boolean; propriedade: string; link: string; lida: boolean }

export default function Notificacoes() {
  const { dados, erro, recarregar } = useDados<Aviso[]>('/notificacoes');
  if (!dados) return <Carregando erro={erro} tentar={recarregar} />;
  const marcar = async (chaves: string[]) => {
    await api('/notificacoes/lidas', 'POST', { chaves });
    window.dispatchEvent(new Event('avisos-lidos'));
    await recarregar();
  };
  const novas = dados.filter((a) => !a.lida);

  return (
    <>
      <h1 className="text-2xl font-bold text-cafe">Avisos</h1>
      <Cartao titulo={`${novas.length} não lido(s)`} acoes={novas.length > 0 && <Botao tipo="secundario" onClick={() => marcar(novas.map((a) => a.chave))}>Marcar todos como lidos</Botao>}>
        {dados.length === 0 ? <Vazio>Nenhum aviso. Tudo em dia.</Vazio> : (
          <ul className="divide-y divide-linha">
            {dados.map((a) => (
              <li key={a.chave} className={`flex flex-wrap items-center justify-between gap-2 py-3 ${a.lida ? 'opacity-60' : ''}`}>
                <Link href={a.link} className="min-w-0">
                  <span className="font-medium">{a.urgente && '⚠ '}{a.titulo}</span>
                  <span className="block text-sm text-gray-600">{a.propriedade} · {a.detalhe}</span>
                </Link>
                {!a.lida && <Botao tipo="secundario" onClick={() => marcar([a.chave])}>Lido</Botao>}
              </li>
            ))}
          </ul>
        )}
      </Cartao>
      <p className="text-sm text-gray-600">Os avisos aparecem aqui no sistema. Envio por e-mail e WhatsApp ainda não está disponível. A antecedência é ajustada em Minha conta.</p>
    </>
  );
}
