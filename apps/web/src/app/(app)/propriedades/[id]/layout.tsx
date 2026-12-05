'use client';
import { pode, type Acao } from '@cafe/shared';
import { Menu } from 'lucide-react';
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
  const [menuAberto, setMenuAberto] = useState(false);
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
    { grupo: 'Operação', href: `/mensagens?propriedade=${id}`, rotulo: 'Mensagens', acao: 'ver_propriedade' },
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

  const atual = visiveis.find((x) => ativa(x.href));

  return (
    <ContextoPropriedade.Provider value={{ propriedade, recarregar, permitido, safraId, escolherSafra }}>
      <div className="lg:grid lg:grid-cols-[12rem_minmax(0,1fr)] lg:items-start lg:gap-6">
        <div className="mb-4 lg:sticky lg:top-4 lg:mb-0">
          <button
            type="button"
            className="flex min-h-12 w-full items-center gap-2 rounded border border-gray-400 bg-white px-4 font-medium lg:hidden"
            aria-expanded={menuAberto}
            onClick={() => setMenuAberto(!menuAberto)}
          >
            <Menu className="size-5" aria-hidden="true" />
            Menu da fazenda
            {atual && <span className="ml-auto text-sm font-normal text-gray-600">{atual.rotulo}</span>}
          </button>
          <nav
            aria-label="Fazenda"
            className={`${menuAberto ? 'mt-2 block' : 'hidden'} rounded border border-linha bg-white py-2 lg:block lg:border-0 lg:border-r lg:bg-transparent lg:py-0 lg:max-h-[calc(100vh-2rem)] lg:overflow-y-auto`}
          >
            {grupos.map((grupo) => (
              <div key={grupo} className="mb-3 last:mb-0">
                <p className="px-3 pb-1 text-xs font-semibold text-gray-500">{grupo}</p>
                {visiveis.filter((x) => x.grupo === grupo).map(({ href, rotulo }) => (
                  <Link
                    key={href}
                    href={href}
                    onClick={() => setMenuAberto(false)}
                    aria-current={ativa(href) ? 'page' : undefined}
                    className="flex min-h-11 items-center border-l-[3px] border-transparent px-3 text-sm hover:bg-broto aria-[current=page]:border-mata aria-[current=page]:bg-broto aria-[current=page]:font-semibold lg:min-h-8"
                  >
                    {rotulo}
                  </Link>
                ))}
              </div>
            ))}
          </nav>
        </div>
        <div className="min-w-0 space-y-5">
          <div className="flex flex-wrap items-baseline gap-x-3">
            <h1 className="text-2xl font-bold">{propriedade.nome}</h1>
            <p className="text-sm text-gray-600">{propriedade.municipio} – {propriedade.uf}</p>
          </div>
          {propriedade.arquivadaEm && <Aviso tom="info">Propriedade arquivada: somente consulta.</Aviso>}
          {children}
        </div>
      </div>
    </ContextoPropriedade.Provider>
  );
}
