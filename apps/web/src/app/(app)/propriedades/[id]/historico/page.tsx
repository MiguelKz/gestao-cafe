'use client';
import { useState } from 'react';
import { usePropriedade } from '@/components/propriedade';
import { Botao, Carregando, Cartao, Vazio } from '@/components/ui';
import { useDados } from '@/lib/useDados';

interface Item {
  id: string; entidade: string; acao: string; motivo: string | null; criadaEm: string; usuario: { nome: string };
  antes: Record<string, unknown> | null; depois: Record<string, unknown> | null;
}

const ENTIDADES: Record<string, string> = {
  propriedade: 'Propriedade', talhao: 'Talhão', safra: 'Safra', safraTalhao: 'Talhão da safra', membro: 'Membro', convite: 'Convite', despesa: 'Despesa', colheita: 'Colheita', venda: 'Venda', anexo: 'Anexo', funcionario: 'Funcionário', remuneracao: 'Remuneração', atribuicao: 'Responsabilidade', apontamento: 'Horas', pagamento: 'Pagamento', maquina: 'Máquina', uso: 'Uso de máquina', atividade: 'Atividade', areaMapa: 'Desenho no mapa', cotacao: 'Cotação',
};
const ACOES: Record<string, string> = {
  criar: 'criação', editar: 'edição', arquivar: 'arquivamento', restaurar: 'restauração', excluir: 'retirada',
  encerrar: 'encerramento', reabrir: 'reabertura', aceitar: 'aceite', cancelar: 'cancelamento', pagar: 'pagamento', receber: 'recebimento',
};

const mudancas = ({ antes, depois, acao }: Item) =>
  acao === 'editar' && antes && depois
    ? Object.keys(depois)
        .filter((k) => JSON.stringify(antes[k]) !== JSON.stringify(depois[k]))
        .map((k) => `${k}: ${JSON.stringify(antes[k])} → ${JSON.stringify(depois[k])}`)
    : [];

export default function Historico() {
  const { propriedade } = usePropriedade();
  const [pagina, setPagina] = useState(1);
  const { dados, erro, recarregar } = useDados<{ itens: Item[]; temMais: boolean }>(
    `/propriedades/${propriedade.id}/historico?pagina=${pagina}`,
  );

  return (
    <Cartao titulo="Histórico de alterações">
      {!dados ? <Carregando erro={erro} tentar={recarregar} /> : dados.itens.length === 0 ? <Vazio>Sem alterações.</Vazio> : (
        <ul className="divide-y divide-linha">
          {dados.itens.map((item) => (
            <li key={item.id} className="py-3">
              <p>
                <strong>{ENTIDADES[item.entidade] ?? item.entidade}</strong>: {ACOES[item.acao] ?? item.acao} por {item.usuario.nome}
                <span className="block text-xs text-gray-500">
                  {new Date(item.criadaEm).toLocaleString('pt-BR', { timeZone: propriedade.fuso })}
                </span>
              </p>
              {item.motivo && <p className="text-sm">Motivo: {item.motivo}</p>}
              {mudancas(item).map((m) => <p key={m} className="break-all text-sm text-gray-600">{m}</p>)}
            </li>
          ))}
        </ul>
      )}
      <div className="mt-3 flex gap-2">
        {pagina > 1 && <Botao tipo="secundario" onClick={() => setPagina(pagina - 1)}>Mais recentes</Botao>}
        {dados?.temMais && <Botao tipo="secundario" onClick={() => setPagina(pagina + 1)}>Mais antigas</Botao>}
      </div>
    </Cartao>
  );
}
