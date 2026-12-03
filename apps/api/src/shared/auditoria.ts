import type { Transacao } from './db';

interface Registro {
  propriedadeId: string;
  usuarioId: string;
  entidade: 'propriedade' | 'talhao' | 'safra' | 'safraTalhao' | 'membro' | 'convite' | 'despesa' | 'colheita' | 'venda' | 'anexo'
    | 'funcionario' | 'remuneracao' | 'atribuicao' | 'apontamento' | 'pagamento' | 'maquina' | 'uso' | 'atividade' | 'areaMapa' | 'cotacao';
  registroId: string;
  acao: 'criar' | 'editar' | 'arquivar' | 'restaurar' | 'excluir' | 'encerrar' | 'reabrir' | 'aceitar' | 'cancelar' | 'pagar' | 'receber';
  antes?: object | null;
  depois?: object | null;
  motivo?: string;
}

const paraJson = (valor: object | null | undefined) =>
  valor ? JSON.parse(JSON.stringify(valor, (chave, v) => (chave === 'tokenHash' ? undefined : v))) : undefined;

export function auditar(tx: Transacao, { antes, depois, ...resto }: Registro) {
  return tx.auditoria.create({ data: { ...resto, antes: paraJson(antes), depois: paraJson(depois) } });
}
