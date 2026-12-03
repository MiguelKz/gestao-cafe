import { CONTRATACOES, MODALIDADES, PRIORIDADES, TIPOS_ATIVIDADE, TIPOS_MAQUINA } from '@cafe/shared';
import type { Campo } from './Formulario';

export type Opcoes = [string, string][];
const opcoes = <T extends Record<string, string>>(o: T) => Object.entries(o) as Opcoes;

export const camposFuncionario = (contas: Opcoes): Campo[] => [
  { nome: 'nome', rotulo: 'Nome', obrigatorio: true },
  { nome: 'funcao', rotulo: 'Função', obrigatorio: true },
  { nome: 'contratacao', rotulo: 'Contratação', tipo: 'selecao', obrigatorio: true, opcoes: opcoes(CONTRATACOES) },
  { nome: 'dataContratacao', rotulo: 'Data de contratação', tipo: 'data' },
  { nome: 'usuarioId', rotulo: 'Conta de acesso (opcional)', tipo: 'selecao', opcoes: contas, ajuda: 'Convide a pessoa em “Acessos” e escolha aqui' },
  { nome: 'observacoes', rotulo: 'Observações', tipo: 'area' },
];

export const camposRemuneracao = (maquinas: Opcoes): Campo[] => [
  { nome: 'modalidade', rotulo: 'Modalidade', tipo: 'selecao', obrigatorio: true, opcoes: opcoes(MODALIDADES) },
  { nome: 'valor', rotulo: 'Valor (R$)', tipo: 'decimal', obrigatorio: true },
  { nome: 'vigenteDe', rotulo: 'Vale a partir de', tipo: 'data', obrigatorio: true },
  { nome: 'maquinaId', rotulo: 'Só nesta máquina', tipo: 'selecao', opcoes: maquinas },
  { nome: 'tipoServico', rotulo: 'Só neste serviço', tipo: 'selecao', opcoes: opcoes(TIPOS_ATIVIDADE) },
];

export const camposMaquina = (comCustos: boolean): Campo[] => [
  { nome: 'nome', rotulo: 'Nome ou identificação', obrigatorio: true },
  { nome: 'tipo', rotulo: 'Tipo', tipo: 'selecao', obrigatorio: true, opcoes: opcoes(TIPOS_MAQUINA) },
  { nome: 'marca', rotulo: 'Marca' },
  { nome: 'modelo', rotulo: 'Modelo' },
  { nome: 'ano', rotulo: 'Ano', tipo: 'inteiro' },
  { nome: 'horimetro', rotulo: 'Horímetro atual', tipo: 'decimal' },
  { nome: 'consumoMedio', rotulo: 'Consumo médio (L/h)', tipo: 'decimal' },
  { nome: 'vidaUtilHoras', rotulo: 'Vida útil estimada (horas)', tipo: 'inteiro' },
  ...(comCustos
    ? ([
        { nome: 'valorAquisicao', rotulo: 'Valor de aquisição (R$)', tipo: 'decimal' },
        { nome: 'valorResidual', rotulo: 'Valor residual (R$)', tipo: 'decimal' },
        { nome: 'precoCombustivel', rotulo: 'Preço do combustível (R$/L)', tipo: 'decimal' },
        { nome: 'manutencaoHora', rotulo: 'Manutenção estimada por hora (R$)', tipo: 'decimal' },
        { nome: 'lubrificanteHora', rotulo: 'Lubrificantes por hora (R$)', tipo: 'decimal' },
        { nome: 'pecasHora', rotulo: 'Desgaste de peças por hora (R$)', tipo: 'decimal' },
      ] satisfies Campo[])
    : []),
  { nome: 'ultimaManutencao', rotulo: 'Última manutenção', tipo: 'data' },
  { nome: 'intervaloManutencaoHoras', rotulo: 'Revisar a cada (horas)', tipo: 'inteiro' },
  { nome: 'intervaloManutencaoDias', rotulo: 'Revisar a cada (dias)', tipo: 'inteiro' },
];

export const camposAtividade = (o: { talhoes: Opcoes; funcionarios: Opcoes; maquinas: Opcoes; comCustos: boolean }): Campo[] => [
  { nome: 'nome', rotulo: 'Nome do serviço', obrigatorio: true },
  { nome: 'tipo', rotulo: 'Tipo de serviço *', tipo: 'selecao', opcoes: opcoes(TIPOS_ATIVIDADE) },
  { nome: 'talhaoId', rotulo: 'Talhão', tipo: 'selecao', opcoes: o.talhoes },
  { nome: 'responsavelId', rotulo: 'Responsável', tipo: 'selecao', opcoes: o.funcionarios },
  { nome: 'data', rotulo: 'Data programada', tipo: 'data', obrigatorio: true },
  { nome: 'horario', rotulo: 'Horário', ajuda: 'Formato 07:30' },
  { nome: 'prazo', rotulo: 'Prazo de conclusão', tipo: 'data', ajuda: 'Vazio: a própria data' },
  { nome: 'prioridade', rotulo: 'Prioridade', tipo: 'selecao', obrigatorio: true, opcoes: opcoes(PRIORIDADES) },
  { nome: 'maquinaId', rotulo: 'Máquina', tipo: 'selecao', opcoes: o.maquinas },
  ...(o.comCustos ? [{ nome: 'custoPrevisto', rotulo: 'Custo previsto (R$)', tipo: 'decimal' } as Campo] : []),
  { nome: 'descricao', rotulo: 'Descrição', tipo: 'area' },
  { nome: 'observacoes', rotulo: 'Observações', tipo: 'area' },
];

export const camposHorario: Campo[] = [
  { nome: 'data', rotulo: 'Data', tipo: 'data', obrigatorio: true },
  { nome: 'inicio', rotulo: 'Início', obrigatorio: true, ajuda: 'Formato 07:30' },
  { nome: 'fim', rotulo: 'Fim', obrigatorio: true, ajuda: 'Antes do início: virou a noite' },
];

export const camposUsoExtra: Campo[] = [
  { nome: 'horimetroInicial', rotulo: 'Horímetro inicial', tipo: 'decimal' },
  { nome: 'horimetroFinal', rotulo: 'Horímetro final', tipo: 'decimal' },
  { nome: 'area', rotulo: 'Hectares trabalhados', tipo: 'decimal' },
  { nome: 'combustivel', rotulo: 'Combustível (litros)', tipo: 'decimal' },
];
