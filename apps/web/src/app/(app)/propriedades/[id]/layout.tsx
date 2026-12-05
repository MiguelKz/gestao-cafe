'use client';
import { pode, type Acao } from '@cafe/shared';
import {
  Calculator, CalendarDays, CalendarRange, Clock, FileText, Grid2x2, HandCoins, History, House, KeyRound, ListChecks,
  Map as MapIcon, MapPin, Menu, MessageCircle, Receipt, SlidersHorizontal, Tractor, TrendingUp, Users, Wallet, Wheat,
} from 'lucide-react';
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
    { grupo: 'Fazenda', href: base, rotulo: 'Visão geral', icone: House, acao: 'ver_propriedade' },
    { grupo: 'Fazenda', href: `${base}/mapa`, rotulo: 'Mapa', icone: MapIcon, acao: 'ver_propriedade' },
    { grupo: 'Fazenda', href: `${base}/talhoes`, rotulo: 'Talhões', icone: Grid2x2, acao: 'ver_lavoura' },
    { grupo: 'Fazenda', href: `${base}/safras`, rotulo: 'Safras', icone: CalendarRange, acao: 'ver_lavoura' },
    { grupo: 'Fazenda', href: `${base}/producao`, rotulo: 'Produção', icone: Wheat, acao: 'ver_lavoura' },
    { grupo: 'Operação', href: `${base}/minhas`, rotulo: 'Minhas atividades', icone: ListChecks, acao: 'campo' },
    { grupo: 'Operação', href: `/mensagens?propriedade=${id}`, rotulo: 'Mensagens', icone: MessageCircle, acao: 'ver_propriedade' },
    { grupo: 'Operação', href: `${base}/atividades`, rotulo: 'Calendário', icone: CalendarDays, acao: 'ver_operacao' },
    { grupo: 'Operação', href: `${base}/funcionarios`, rotulo: 'Funcionários', icone: Users, acao: 'ver_operacao' },
    { grupo: 'Operação', href: `${base}/horas`, rotulo: 'Horas', icone: Clock, acao: 'ver_operacao' },
    { grupo: 'Operação', href: `${base}/maquinas`, rotulo: 'Máquinas', icone: Tractor, acao: 'ver_operacao' },
    { grupo: 'Financeiro', href: `${base}/painel`, rotulo: 'Custo por saca', icone: Calculator, acao: 'ver_financeiro' },
    { grupo: 'Financeiro', href: `${base}/despesas`, rotulo: 'Despesas', icone: Receipt, acao: 'ver_financeiro' },
    { grupo: 'Financeiro', href: `${base}/vendas`, rotulo: 'Vendas', icone: HandCoins, acao: 'ver_financeiro' },
    { grupo: 'Financeiro', href: `${base}/caixa`, rotulo: 'Caixa', icone: Wallet, acao: 'ver_financeiro' },
    { grupo: 'Análise', href: `${base}/mercado`, rotulo: 'Café e dólar', icone: TrendingUp, acao: 'ver_lavoura' },
    { grupo: 'Análise', href: `${base}/simuladores`, rotulo: 'Simuladores', icone: SlidersHorizontal, acao: 'ver_financeiro' },
    { grupo: 'Análise', href: `${base}/relatorios`, rotulo: 'Relatórios', icone: FileText, acao: 'ver_lavoura' },
    { grupo: 'Conta', href: `${base}/equipe`, rotulo: 'Acessos', icone: KeyRound, acao: 'gerir_equipe' },
    { grupo: 'Conta', href: `${base}/historico`, rotulo: 'Histórico', icone: History, acao: 'ver_historico' },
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
      <div className="lg:grid lg:grid-cols-[14rem_minmax(0,1fr)] lg:items-start lg:gap-6">
        <div className="mb-4 lg:sticky lg:top-4 lg:mb-0">
          <button
            type="button"
            className="flex min-h-12 w-full items-center gap-2 rounded-xl border border-linha bg-white px-4 font-semibold text-mata lg:hidden"
            aria-expanded={menuAberto}
            onClick={() => setMenuAberto(!menuAberto)}
          >
            <Menu className="size-5" aria-hidden="true" />
            Menu da fazenda
            {atual && <span className="ml-auto text-sm font-normal text-gray-600">{atual.rotulo}</span>}
          </button>
          <nav
            aria-label="Fazenda"
            className={`${menuAberto ? 'mt-2 block' : 'hidden'} rounded-2xl border border-linha bg-white p-3 shadow-sm shadow-torra/5 lg:block lg:max-h-[calc(100vh-2rem)] lg:overflow-y-auto`}
          >
            {grupos.map((grupo) => (
              <div key={grupo} className="mb-3 last:mb-0">
                <p className="px-3 pb-1 text-xs font-bold uppercase tracking-wider text-terra">{grupo}</p>
                {visiveis.filter((x) => x.grupo === grupo).map(({ href, rotulo, icone: Icone }) => (
                  <Link
                    key={href}
                    href={href}
                    onClick={() => setMenuAberto(false)}
                    aria-current={ativa(href) ? 'page' : undefined}
                    className="flex min-h-11 items-center gap-3 rounded-xl px-3 text-[0.95rem] hover:bg-broto aria-[current=page]:bg-mata aria-[current=page]:font-semibold aria-[current=page]:text-white lg:min-h-9"
                  >
                    <Icone className="size-[1.15rem] shrink-0" aria-hidden="true" />
                    {rotulo}
                  </Link>
                ))}
              </div>
            ))}
          </nav>
        </div>
        <div className="min-w-0 space-y-5">
          <div>
            <h1 className="text-3xl font-bold text-mata">{propriedade.nome}</h1>
            <p className="flex items-center gap-1 text-gray-600">
              <MapPin className="size-4" aria-hidden="true" />{propriedade.municipio} – {propriedade.uf}
            </p>
          </div>
          {propriedade.arquivadaEm && <Aviso tom="info">Propriedade arquivada: somente consulta.</Aviso>}
          {children}
        </div>
      </div>
    </ContextoPropriedade.Provider>
  );
}
