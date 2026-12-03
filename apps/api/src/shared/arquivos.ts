/**
 * Armazenamento de anexos em disco. Para produção com mais de um servidor,
 * troque estas três funções por um armazenamento compatível com S3.
 * `id` é sempre um UUID gerado ou já conferido pelo servidor.
 */
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { config } from './config';

export const caminhoDoArquivo = (id: string) => resolve(join(config.pastaAnexos, id));

export async function salvarArquivo(id: string, conteudo: Buffer) {
  await mkdir(config.pastaAnexos, { recursive: true });
  await writeFile(caminhoDoArquivo(id), conteudo, { flag: 'wx' });
}

export const apagarArquivo = (id: string) => rm(caminhoDoArquivo(id), { force: true });
