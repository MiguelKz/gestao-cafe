'use client';
import { formatarData, PERMISSOES_EXTRAS } from '@cafe/shared';
import { useState } from 'react';
import { Formulario } from '@/components/Formulario';
import { usePropriedade } from '@/components/propriedade';
import { Aviso, Botao, Carregando, Cartao, Tabela, Vazio } from '@/components/ui';
import { api } from '@/lib/api';
import { NOMES } from '@/lib/tipos';
import { useDados } from '@/lib/useDados';

const LIBERACOES = {
  EDITAR_LAVOURA: 'Editar talhões, safras e produção',
  EDITAR_OPERACAO: 'Distribuir atividades e gerir a equipe de campo',
  VER_FINANCEIRO: 'Ver o financeiro',
  EDITAR_FINANCEIRO: 'Lançar e editar o financeiro',
} as const;
type Perfil = keyof typeof NOMES.perfil;
interface Equipe {
  membros: { id: string; perfil: Perfil; permissoes: string[]; usuario: { nome: string; email: string } }[];
  convites: { id: string; email: string; perfil: Perfil; expiraEm: string }[];
}

export default function PaginaEquipe() {
  const { propriedade } = usePropriedade();
  const base = `/propriedades/${propriedade.id}`;
  const { dados, erro, recarregar } = useDados<Equipe>(`${base}/equipe`);
  const [mensagem, setMensagem] = useState<{ tom: 'ok' | 'erro'; texto: string } | null>(null);
  if (!dados) return <Carregando erro={erro} tentar={recarregar} />;

  async function executar(acao: () => Promise<unknown>) {
    setMensagem(null);
    try {
      await acao();
      await recarregar();
    } catch (e) {
      setMensagem({ tom: 'erro', texto: (e as Error).message });
    }
  }

  return (
    <>
      {mensagem && <Aviso tom={mensagem.tom}>{mensagem.texto}</Aviso>}
      <Cartao titulo="Equipe com acesso">
        <Tabela colunas={['Nome', 'Perfil', 'Liberações', '']}>
          {dados.membros.map((m) => (
            <tr key={m.id}>
              <td>{m.usuario.nome}<span className="block text-xs text-gray-500">{m.usuario.email}</span></td>
              <td>{NOMES.perfil[m.perfil]}</td>
              <td>
                {m.perfil === 'GERENTE' ? (
                  PERMISSOES_EXTRAS.map((p) => (
                    <label key={p} className="flex items-center gap-2 py-1">
                      <input
                        type="checkbox"
                        className="size-5"
                        checked={m.permissoes.includes(p)}
                        onChange={(e) => executar(() => api(`${base}/membros/${m.id}`, 'PUT', {
                          perfil: 'GERENTE',
                          permissoes: e.target.checked ? [...m.permissoes, p] : m.permissoes.filter((x) => x !== p),
                        }))}
                      />
                      {LIBERACOES[p]}
                    </label>
                  ))
                ) : m.perfil === 'PROPRIETARIO' ? 'Acesso completo' : '—'}
              </td>
              <td>
                {m.perfil !== 'PROPRIETARIO' && (
                  <Botao tipo="perigo" onClick={() => confirm(`Remover o acesso de ${m.usuario.nome}?`) && executar(() => api(`${base}/membros/${m.id}`, 'DELETE'))}>
                    Remover
                  </Botao>
                )}
              </td>
            </tr>
          ))}
        </Tabela>
      </Cartao>

      {propriedade.demonstracao ? <Aviso tom="info">A demonstração não envia convites.</Aviso> : (
        <Cartao titulo="Convidar pessoa">
          <Formulario
            limpar
            rotulo="Enviar convite"
            campos={[
              { nome: 'email', rotulo: 'E-mail', tipo: 'email', obrigatorio: true },
              { nome: 'perfil', rotulo: 'Perfil', tipo: 'selecao', obrigatorio: true, opcoes: [['OPERADOR', NOMES.perfil.OPERADOR], ['GERENTE', NOMES.perfil.GERENTE]] },
              ...PERMISSOES_EXTRAS.map((p) => ({ nome: p, rotulo: `Gerente: ${LIBERACOES[p].toLowerCase()}`, tipo: 'marcar' as const })),
            ]}
            enviar={async ({ email, perfil, ...marcadas }) => {
              const resposta = await api<{ enviado: boolean }>(`${base}/convites`, 'POST', {
                email, perfil, permissoes: perfil === 'GERENTE' ? PERMISSOES_EXTRAS.filter((p) => marcadas[p]) : [],
              });
              setMensagem(resposta.enviado
                ? { tom: 'ok', texto: 'Convite enviado por e-mail.' }
                : { tom: 'erro', texto: 'O convite foi criado, mas o e-mail não saiu. Verifique o servidor de e-mail e convide de novo.' });
              await recarregar();
            }}
          />
        </Cartao>
      )}

      <Cartao titulo="Convites pendentes">
        {dados.convites.length === 0 ? <Vazio>Nenhum convite pendente.</Vazio> : (
          <Tabela colunas={['E-mail', 'Perfil', 'Vale até', '']}>
            {dados.convites.map((c) => (
              <tr key={c.id}>
                <td>{c.email}</td>
                <td>{NOMES.perfil[c.perfil]}</td>
                <td>{formatarData(c.expiraEm)}</td>
                <td><Botao tipo="perigo" onClick={() => executar(() => api(`${base}/convites/${c.id}`, 'DELETE'))}>Cancelar</Botao></td>
              </tr>
            ))}
          </Tabela>
        )}
      </Cartao>
    </>
  );
}
