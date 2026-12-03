'use client';
import type { Atividade } from '@/lib/tipos-operacao';

export type Visao = 'dia' | 'semana' | 'mes';
const DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

// Datas sem hora, tratadas em UTC para não "voltar um dia" pelo fuso.
const data = (texto: string) => new Date(`${texto}T00:00:00Z`);
const texto = (d: Date) => d.toISOString().slice(0, 10);
const somar = (d: Date, dias: number) => new Date(d.getTime() + dias * 86_400_000);

export function periodo(visao: Visao, referencia: string) {
  const d = data(referencia);
  if (visao === 'dia') return { de: referencia, ate: referencia };
  if (visao === 'semana') {
    const domingo = somar(d, -d.getUTCDay());
    return { de: texto(domingo), ate: texto(somar(domingo, 6)) };
  }
  return {
    de: texto(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1))),
    ate: texto(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0))),
  };
}

export function deslocar(visao: Visao, referencia: string, sentido: 1 | -1) {
  const d = data(referencia);
  if (visao === 'mes') return texto(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + sentido, 1)));
  return texto(somar(d, sentido * (visao === 'semana' ? 7 : 1)));
}

export function titulo(visao: Visao, referencia: string) {
  const { de, ate } = periodo(visao, referencia);
  const br = (t: string) => data(t).toLocaleDateString('pt-BR', { timeZone: 'UTC' });
  if (visao === 'dia') return br(de);
  if (visao === 'semana') return `${br(de)} a ${br(ate)}`;
  return data(de).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

/** Grade de semana ou mês. Tocar em um dia abre a visão diária. */
export function Calendario({ visao, referencia, atividades, abrirDia }: {
  visao: 'semana' | 'mes'; referencia: string; atividades: Atividade[]; abrirDia: (dia: string) => void;
}) {
  const { de, ate } = periodo(visao, referencia);
  const dias: string[] = [];
  for (let d = data(de); texto(d) <= ate; d = somar(d, 1)) dias.push(texto(d));
  const vazios = visao === 'mes' ? data(de).getUTCDay() : 0;

  return (
    <div className="grid grid-cols-7 gap-px overflow-hidden rounded-lg border border-linha bg-linha text-sm">
      {DIAS.map((d) => <div key={d} className="bg-areia py-1 text-center font-medium">{d}</div>)}
      {Array.from({ length: vazios }, (_, i) => <div key={i} className="bg-areia" />)}
      {dias.map((dia) => {
        const doDia = atividades.filter((a) => a.data.slice(0, 10) === dia);
        const atrasadas = doDia.filter((a) => a.atrasada).length;
        return (
          <button
            key={dia}
            type="button"
            onClick={() => abrirDia(dia)}
            aria-label={`${dia.split('-').reverse().join('/')}: ${doDia.length} atividades, ${atrasadas} atrasadas`}
            className={`min-h-16 min-w-0 bg-white p-1 text-left align-top hover:bg-green-50 ${visao === 'semana' ? 'min-h-32' : 'sm:min-h-24'}`}
          >
            <span className="text-gray-500">{Number(dia.slice(8))}</span>
            {doDia.length > 0 && (
              <>
                <span className="block text-center text-xs font-semibold text-mata sm:hidden">
                  {doDia.length}{atrasadas > 0 && ' ⚠'}
                </span>
                {doDia.slice(0, visao === 'semana' ? 8 : 3).map((a) => (
                  <span key={a.id} className={`mt-1 hidden truncate rounded px-1 text-xs sm:block ${a.atrasada ? 'bg-red-100 text-red-900' : a.status === 'CONCLUIDA' ? 'bg-green-100 text-green-900' : 'bg-areia'}`}>
                    {a.atrasada && '⚠ '}{a.status === 'CONCLUIDA' && '✓ '}{a.nome}
                  </span>
                ))}
                {doDia.length > (visao === 'semana' ? 8 : 3) && <span className="hidden text-xs sm:block">+{doDia.length - (visao === 'semana' ? 8 : 3)}</span>}
              </>
            )}
          </button>
        );
      })}
    </div>
  );
}
