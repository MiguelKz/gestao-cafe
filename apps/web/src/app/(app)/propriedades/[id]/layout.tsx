'use client';
import { pode, type Acao } from '@cafe/shared';
import Link from 'next/link';
import { useParams, usePathname } from 'next/navigation';
import { type ReactNode, useState } from 'react';
import { ContextoPropriedade } from '@/components/propriedade';
import { Aviso, Carregando } from '@/components/ui';
import type { Propriedade } from '@/lib/tipos';
import { useDados } from '@/lib/useDados';

export default function LayoutPropriedade({ children }: { children: ReactNode }) {
  const { id } = useParams<{ id: string }>();
  const caminho = usePathname();
  const [safraId, escolherSafra] = useState('');
  const { dados: propriedade, erro, recarregar } = useDados<Propriedade>(`/propriedades/${id}`);
  if (!propriedade) return <Carregando erro={erro} tentar={recarregar} />;

  // Esconder o botão é só conforto: quem decide a permissão é o backend.
  const permitido = (acao: Acao) =>
    pode(propriedade.perfil, propriedade.permissoes, acao) &&
    !(propriedade.arquivadaEm && ['editar_lavoura', 'encerrar_safra', 'editar_financeiro'].includes(acao));

  const base = `/propriedades/${id}`;
  const abas = [
    { href: base, rotulo: 'Visão geral', acao: 'ver_propriedade' },
    { href: `${base}/painel`, rotulo: 'Custo por saca', acao: 'ver_financeiro' },
    { href: `${base}/despesas`, rotulo: 'Despesas', acao: 'ver_financeiro' },
    { href: `${base}/producao`, rotulo: 'Produção', acao: 'ver_lavoura' },
    { href: `${base}/vendas`, rotulo: 'Vendas', acao: 'ver_financeiro' },
    { href: `${base}/caixa`, rotulo: 'Caixa', acao: 'ver_financeiro' },
    { href: `${base}/talhoes`, rotulo: 'Talhões', acao: 'ver_lavoura' },
    { href: `${base}/safras`, rotulo: 'Safras', acao: 'ver_lavoura' },
    { href: `${base}/equipe`, rotulo: 'Equipe', acao: 'gerir_equipe' },
    { href: `${base}/historico`, rotulo: 'Histórico', acao: 'ver_historico' },
  ] as const;
  const ativa = (href: string) => (href === base ? caminho === base : caminho.startsWith(href));

  return (
    <ContextoPropriedade.Provider value={{ propriedade, recarregar, permitido, safraId, escolherSafra }}>
      <div>
        <h1 className="text-2xl font-bold text-mata">{propriedade.nome}</h1>
        <p className="text-sm text-gray-600">{propriedade.municipio} – {propriedade.uf}</p>
      </div>
      <nav className="flex gap-1 overflow-x-auto border-b border-linha">
        {abas.filter((a) => pode(propriedade.perfil, propriedade.permissoes, a.acao)).map((aba) => (
          <Link
            key={aba.href}
            href={aba.href}
            aria-current={ativa(aba.href) ? 'page' : undefined}
            className="whitespace-nowrap border-b-4 border-transparent px-3 py-2 aria-[current=page]:border-folha aria-[current=page]:font-semibold"
          >
            {aba.rotulo}
          </Link>
        ))}
      </nav>
      {propriedade.arquivadaEm && <Aviso tom="info">Propriedade arquivada: somente consulta.</Aviso>}
      {children}
    </ContextoPropriedade.Provider>
  );
}
