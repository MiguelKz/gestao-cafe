import type { ErrorRequestHandler } from 'express';
import { ZodError } from 'zod';
import { JaAplicada } from './operacoes';

export class ErroApp extends Error {
  constructor(readonly status: number, mensagem: string) {
    super(mensagem);
  }
}

export const naoEncontrado = () => new ErroApp(404, 'Registro não encontrado.');

export const tratarErros: ErrorRequestHandler = (erro, _req, res, _next) => {
  if (erro instanceof JaAplicada) {
    res.status(204).end();
    return;
  }
  if (erro instanceof ZodError) {
    const campos: Record<string, string> = {};
    for (const problema of erro.issues) campos[problema.path.join('.')] ??= problema.message;
    res.status(400).json({ erro: 'Confira os campos destacados.', campos });
    return;
  }
  if (erro instanceof ErroApp) {
    res.status(erro.status).json({ erro: erro.message });
    return;
  }
  if (erro?.code === 'P2002') {
    res.status(409).json({ erro: 'Já existe um registro com esse nome, código ou e-mail.' });
    return;
  }
  if (erro?.type === 'entity.too.large') {
    res.status(413).json({ erro: 'O envio é grande demais. Arquivos podem ter até 10 MB.' });
    return;
  }
  if (erro?.type === 'entity.parse.failed') {
    res.status(400).json({ erro: 'Requisição inválida.' });
    return;
  }
  console.error(erro);
  res.status(500).json({ erro: 'Algo deu errado do nosso lado. Tente de novo em instantes.' });
};
