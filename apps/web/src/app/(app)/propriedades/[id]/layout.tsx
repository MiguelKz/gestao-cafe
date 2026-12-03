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
    !(propriedade.arquivadaEm && ['editar_lavoura', 'encerrar_safra', 'editar_financeiro', 'editar_operacao'].includes(acao));

  const base = `/propriedades/${id}`;
  const abas = [
    { grupo: 'Fazenda', href: base, rotulo: 'Visão geral', acao: 'ver_propriedade' },
    { grupo: 'Fazenda', href: `${base}/mapa`, rotulo: 'Mapa', acao: 'ver_propriedade' },
    { grupo: 'Fazenda', href: `${base}/talhoes`, rotulo: 'Talhões', acao: 'ver_lavoura' },
    { grupo: 'Fazenda', href: `${base}/safras`, rotulo: 'Safras', acao: 'ver_lavoura' },
    { grupo: 'Fazenda', href: `${base}/producao`, rotulo: 'Produção', acao: 'ver_lavoura' },
    { grupo: 'Operação', href: `${base}/minhas`, rotulo: 'Minhas atividades', acao: 'campo' },
    { grupo: 'Operação', href: `${base}/atividades`, rotulo: 'Calendário', acao: 'ver_operacao' },
    { grupo: 'Operação', href: `${base}/funcionarios`, rotulo: 'Funcionários', acao: 'ver_operacao' },
    { grupo: 'Operação', href: `${base}/horas`, rotulo: 'Horas', acao: 'ver_operacao' },
    { grupo: 'Operação', href: `${base}/maquinas`, rotulo: 'Máquinas', acao: 'ver_operacao' },
    { grupo: 'Financeiro', href: `${base}/painel`, rotulo: 'Custo por saca', acao: 'ver_financeiro' },
    { grupo: 'Financeiro', href: `${base}/despesas`, rotulo: 'Despesas', acao: 'ver_financeiro' },
    { grupo: 'Financeiro', href: `${base}/vendas`, rotulo: 'Vendas', acao: 'ver_financeiro' },
    { grupo: 'Financeiro', href: `${base}/caixa`, rotulo: 'Caixa', acao: 'ver_financeiro' },
    { grupo: 'Análise', href: `${base}/mercado`, rotulo: 'Café e dólar', acao: 'ver_lavoura' },
    { grupo: 'Análise', href: `${base}/simuladores`, rotulo: 'Simuladores', acao: 'ver_financeiro' },
    { grupo: 'Análise', href: `${base}/relatorios`, rotulo: 'Relatórios', acao: 'ver_lavoura' },
    { grupo: 'Conta', href: `${base}/equipe`, rotulo: 'Acessos', acao: 'gerir_equipe' },
    { grupo: 'Conta', href: `${base}/historico`, rotulo: 'Histórico', acao: 'ver_historico' },
  ] as const;
  // "Minhas atividades" é a área de quem executa; o proprietário usa o calendário.
  const visiveis = abas.filter(
    (a) => pode(propriedade.perfil, propriedade.permissoes, a.acao) && !(a.acao === 'campo' && propriedade.perfil === 'PROPRIETARIO'),
  );
  const grupos = [...new Set(visiveis.map((a) => a.grupo))];
  const ativa = (href: string) => (href === base ? caminho === base : caminho.startsWith(href));

  return (
    <ContextoPropriedade.Provider value={{ propriedade, recarregar, permitido, safraId, escolherSafra }}>
      <div>
        <h1 className="text-2xl font-bold text-mata">{propriedade.nome}</h1>
        <p className="text-sm text-gray-600">{propriedade.municipio} – {propriedade.uf}</p>
      </div>
      <nav className="space-y-1 border-b border-linha pb-2">
        {grupos.map((grupo) => (
          <div key={grupo} className="flex items-center gap-1 overflow-x-auto">
            <span className="w-20 shrink-0 text-xs font-semibold uppercase text-terra">{grupo}</span>
            {visiveis.filter((a) => a.grupo === grupo).map((aba) => (
              <Link
                key={aba.href}
                href={aba.href}
                aria-current={ativa(aba.href) ? 'page' : undefined}
                className="whitespace-nowrap rounded-lg px-3 py-2 text-sm hover:bg-white aria-[current=page]:bg-mata aria-[current=page]:text-white"
              >
                {aba.rotulo}
              </Link>
            ))}
          </div>
        ))}
      </nav>
      {propriedade.arquivadaEm && <Aviso tom="info">Propriedade arquivada: somente consulta.</Aviso>}
      {children}
    </ContextoPropriedade.Provider>
  );
}
