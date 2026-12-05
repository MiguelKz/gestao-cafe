'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { limparPacote } from '@/lib/campo';
import { esquecerPush } from '@/lib/push';
import { useDados } from '@/lib/useDados';
import { Formulario } from './Formulario';
import { Aviso, Botao, Cartao } from './ui';

/** Direitos do titular: levar os dados e excluir a conta. */
export function Privacidade({ demonstracao }: { demonstracao: boolean }) {
  const [excluindo, setExcluindo] = useState(false);
  const [erro, setErro] = useState('');
  const aviso = useDados<{ propriedadesQueSeraoApagadas: string[] }>('/eu/exclusao');
  const apagadas = aviso.dados?.propriedadesQueSeraoApagadas ?? [];

  return (
    <Cartao titulo="Meus dados e privacidade">
      <p className="mb-3 text-sm text-gray-600">
        Baixe um arquivo com os seus dados. Se você é proprietário, ele inclui os registros das propriedades (anexos e fotos são baixados pelas telas).
      </p>
      {erro && <Aviso>{erro}</Aviso>}
      <div className="flex flex-wrap gap-2">
        <Botao tipo="secundario" onClick={async () => {
          setErro('');
          try {
            await api('/eu');
            location.assign('/api/eu/exportar');
          } catch (e) {
            setErro((e as Error).message);
          }
        }}>
          Baixar meus dados
        </Botao>
        {!demonstracao && !excluindo && <Botao tipo="perigo" onClick={() => setExcluindo(true)}>Excluir minha conta</Botao>}
      </div>
      {excluindo && aviso.dados && (
        <div className="mt-4 space-y-3 border-t border-linha pt-4">
          <Aviso>
            A exclusão não tem volta. {apagadas.length
              ? `Serão apagadas, com tudo o que há nelas: ${apagadas.join(', ')}.`
              : 'Seus acessos são removidos; os registros que você fez em propriedades de outras pessoas ficam, sem o seu nome.'}
          </Aviso>
          <Formulario
            rotulo="Excluir definitivamente"
            cancelar={() => setExcluindo(false)}
            campos={[
              { nome: 'senha', rotulo: 'Sua senha', tipo: 'senha', obrigatorio: true, autoComplete: 'current-password' },
              { nome: 'confirmacao', rotulo: 'Digite EXCLUIR', obrigatorio: true },
              ...(apagadas.length ? [{ nome: 'excluirPropriedades', rotulo: 'Apagar também essas propriedades', tipo: 'marcar' as const }] : []),
            ]}
            enviar={async (c) => {
              await api('/eu/excluir', 'POST', c);
              await limparPacote().catch(() => {});
              await esquecerPush().catch(() => {});
              location.assign('/entrar');
            }}
          />
        </div>
      )}
    </Cartao>
  );
}
