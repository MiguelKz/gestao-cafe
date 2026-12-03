/** Resumo diário dos avisos por e-mail, para quem pediu. É um `CanalDeAviso`. */
import { avisosDe, type Aviso } from '../modules/notificacoes';
import { config } from './config';
import { db } from './db';
import type { Enviar } from './email';

const FUSO = 'America/Sao_Paulo';
const partes = (agora: Date) => ({
  dia: new Intl.DateTimeFormat('en-CA', { timeZone: FUSO }).format(agora),
  hora: Number(new Intl.DateTimeFormat('en-GB', { timeZone: FUSO, hour: '2-digit' }).format(agora)),
});

/** Envia no máximo um resumo por pessoa por dia, a partir das 6 h. Devolve quantos saíram. */
export async function enviarResumos(enviar: Enviar, agora = new Date()): Promise<number> {
  const { dia, hora } = partes(agora);
  if (hora < 6) return 0;
  const hoje = new Date(dia);
  const pendentes = await db.usuario.findMany({
    where: {
      avisosPorEmail: true, demonstracao: false, excluidoEm: null, emailConfirmadoEm: { not: null },
      OR: [{ ultimoResumoEm: null }, { ultimoResumoEm: { lt: hoje } }],
    },
  });
  let enviados = 0;
  for (const usuario of pendentes) {
    // Reserva o dia antes de enviar: duas instâncias não mandam o mesmo resumo.
    const { count } = await db.usuario.updateMany({
      where: { id: usuario.id, OR: [{ ultimoResumoEm: null }, { ultimoResumoEm: { lt: hoje } }] },
      data: { ultimoResumoEm: hoje },
    });
    if (!count) continue;
    try {
      const [membros, lidas] = await Promise.all([
        db.membro.findMany({ where: { usuarioId: usuario.id, propriedade: { arquivadaEm: null } }, include: { propriedade: true } }),
        db.notificacaoLida.findMany({ where: { usuarioId: usuario.id } }),
      ]);
      const jaLidas = new Set(lidas.map((l) => l.chave));
      const blocos: string[] = [];
      for (const membro of membros) {
        const avisos: Aviso[] = (await avisosDe(membro, usuario.id, usuario.antecedenciaDias)).filter((a) => !jaLidas.has(a.chave));
        if (avisos.length) {
          blocos.push(`${membro.propriedade.nome}\n${avisos.map((a) => `${a.urgente ? '(urgente) ' : ''}${a.titulo} — ${a.detalhe}`).join('\n')}`);
        }
      }
      if (!blocos.length) continue;
      await enviar({
        para: usuario.email,
        assunto: 'Seus avisos de hoje',
        texto: `${blocos.join('\n\n')}\n\nVer no sistema: ${config.webUrl}/notificacoes\nPara parar de receber, desmarque a opção em Minha conta.`,
      });
      enviados++;
    } catch (erro) {
      console.error('Falha no resumo por e-mail:', (erro as Error).message);
    }
  }
  return enviados;
}
