'use client';
import { useState } from 'react';
import { Formulario } from '@/components/Formulario';
import { Privacidade } from '@/components/Privacidade';
import { Aviso, Carregando, Cartao } from '@/components/ui';
import { api } from '@/lib/api';
import type { Usuario } from '@/lib/tipos';
import { useDados } from '@/lib/useDados';

export default function Perfil() {
  const { dados: usuario, erro, recarregar } = useDados<Usuario>('/eu');
  const [mensagem, setMensagem] = useState('');
  if (!usuario) return <Carregando erro={erro} tentar={recarregar} />;

  return (
    <>
      <h1 className="text-2xl font-bold text-cafe">Minha conta</h1>
      {mensagem && <Aviso tom="ok">{mensagem}</Aviso>}
      <Cartao titulo="Dados do produtor">
        <p className="mb-3 text-sm text-gray-600">E-mail: {usuario.email}</p>
        <Formulario
          inicial={{ ...usuario }}
          campos={[{ nome: 'nome', rotulo: 'Nome', obrigatorio: true }, { nome: 'telefone', rotulo: 'Telefone' }, { nome: 'antecedenciaDias', rotulo: 'Avisar com quantos dias de antecedência', tipo: 'inteiro' }, { nome: 'avisosPorEmail', rotulo: 'Receber um resumo diário dos avisos por e-mail', tipo: 'marcar' }]}
          enviar={async (dados) => {
            await api('/eu', 'PUT', dados);
            setMensagem('Dados salvos.');
            await recarregar();
          }}
        />
      </Cartao>
      {!usuario.demonstracao && (
        <Cartao titulo="Trocar senha">
          <p className="mb-3 text-sm text-gray-600">
            Entrou com o Google e ainda não tem senha? Saia e use <strong>Esqueci a senha</strong> para criar uma.
          </p>
          <Formulario
            limpar
            rotulo="Trocar senha"
            campos={[
              { nome: 'senhaAtual', rotulo: 'Senha atual', tipo: 'senha', obrigatorio: true, autoComplete: 'current-password' },
              { nome: 'senha', rotulo: 'Nova senha', tipo: 'senha', obrigatorio: true, autoComplete: 'new-password' },
            ]}
            enviar={async (dados) => {
              await api('/eu/senha', 'POST', dados);
              setMensagem('Senha alterada. Os outros aparelhos foram desconectados.');
            }}
          />
        </Cartao>
      )}
      <Privacidade demonstracao={usuario.demonstracao} />
    </>
  );
}
