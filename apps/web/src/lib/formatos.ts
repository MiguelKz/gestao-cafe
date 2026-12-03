export const reais = (valor: string | number | null | undefined) =>
  valor === null || valor === undefined || valor === ''
    ? 'sem dados'
    : Number(valor).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export const mes = (valor: string) => `${valor.slice(5, 7)}/${valor.slice(0, 4)}`;

/** Data de hoje no relógio do aparelho, no formato dos campos de data. */
export const hoje = () => new Date().toLocaleDateString('en-CA');
