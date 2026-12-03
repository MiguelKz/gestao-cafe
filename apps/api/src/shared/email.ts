import nodemailer from 'nodemailer';
import { config } from './config';

export interface Mensagem {
  para: string;
  assunto: string;
  texto: string;
}
export type Enviar = (mensagem: Mensagem) => Promise<void>;

export function criarEnvioSmtp(): Enviar {
  const transporte = nodemailer.createTransport(config.smtpUrl);
  return async ({ para, assunto, texto }) => {
    await transporte.sendMail({ from: config.remetente, to: para, subject: assunto, text: texto });
  };
}
