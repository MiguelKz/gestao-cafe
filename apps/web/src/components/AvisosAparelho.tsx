'use client';
import { BellOff, BellRing } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Aviso, Botao } from '@/components/ui';
import { desligarPush, inscricaoAtual, ligarPush, podePush } from '@/lib/push';
import type { Usuario } from '@/lib/tipos';
import { useDados } from '@/lib/useDados';

type Estado = 'carregando' | 'sem-suporte' | 'iphone' | 'bloqueado' | 'desligado' | 'ligado' | 'so-aberto';

/** Liga e desliga os avisos de mensagem neste aparelho. */
export function AvisosAparelho() {
  const { dados: usuario } = useDados<Usuario>('/eu');
  const [estado, setEstado] = useState<Estado>('carregando');
  const [ocupado, setOcupado] = useState(false);
  const [falha, setFalha] = useState('');

  useEffect(() => {
    void (async () => {
      if (typeof Notification === 'undefined') {
        // No iPhone, só o aplicativo adicionado à tela de início recebe notificações.
        return setEstado(/iPhone|iPad/.test(navigator.userAgent) ? 'iphone' : 'sem-suporte');
      }
      if (Notification.permission === 'denied') return setEstado('bloqueado');
      if (Notification.permission === 'default') return setEstado('desligado');
      if (!podePush()) return setEstado('so-aberto');
      setEstado((await inscricaoAtual()) ? 'ligado' : 'desligado');
    })().catch(() => setEstado('desligado'));
  }, []);

  async function executar(acao: () => Promise<void>) {
    setOcupado(true);
    setFalha('');
    try {
      await acao();
    } catch (x) {
      setFalha((x as Error).message);
    } finally {
      setOcupado(false);
    }
  }

  const ligar = () =>
    executar(async () => {
      const permissao = await Notification.requestPermission();
      if (permissao !== 'granted') return setEstado(permissao === 'denied' ? 'bloqueado' : 'desligado');
      if (!podePush()) return setEstado('so-aberto');
      await ligarPush(usuario!.id);
      setEstado('ligado');
    });

  const desligar = () =>
    executar(async () => {
      await desligarPush();
      setEstado('desligado');
    });

  const explicacao: Partial<Record<Estado, string>> = {
    iphone: 'No iPhone, adicione o sistema à tela de início para receber avisos.',
    bloqueado: 'As notificações estão bloqueadas. Libere nas permissões do navegador.',
    ligado: 'Este aparelho avisa mesmo com o sistema fechado.',
    'so-aberto': 'Neste aparelho, o aviso aparece só com o sistema aberto.',
  };

  return (
    <div className="flex flex-col items-end gap-1">
      {estado === 'desligado' && (
        <Botao tipo="secundario" disabled={ocupado || !usuario} onClick={ligar}>
          <BellRing className="mr-2 inline size-4" aria-hidden="true" />
          {ocupado ? 'Ativando...' : 'Avisar neste aparelho'}
        </Botao>
      )}
      {estado === 'ligado' && (
        <Botao tipo="secundario" disabled={ocupado} onClick={desligar}>
          <BellOff className="mr-2 inline size-4" aria-hidden="true" />
          Desligar avisos
        </Botao>
      )}
      {explicacao[estado] && <p className="text-right text-xs text-gray-600">{explicacao[estado]}</p>}
      {falha && <Aviso>{falha}</Aviso>}
    </div>
  );
}
