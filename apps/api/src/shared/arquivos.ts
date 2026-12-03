/**
 * Armazenamento de anexos e fotos. Com S3_BUCKET definido, usa um serviço compatível com S3;
 * sem ele, o disco local. `id` é sempre um UUID gerado ou já conferido pelo servidor.
 */
import { AwsClient } from 'aws4fetch';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { config } from './config';

interface Armazenamento {
  salvar: (id: string, conteudo: Buffer) => Promise<void>;
  ler: (id: string) => Promise<Buffer>;
  apagar: (id: string) => Promise<void>;
}

const disco = (pasta: string): Armazenamento => {
  const caminho = (id: string) => resolve(join(pasta, id));
  return {
    salvar: async (id, conteudo) => {
      await mkdir(pasta, { recursive: true });
      await writeFile(caminho(id), conteudo, { flag: 'wx' });
    },
    ler: (id) => readFile(caminho(id)),
    apagar: (id) => rm(caminho(id), { force: true }),
  };
};

export interface OpcoesS3 {
  endpoint: string;
  bucket: string;
  accessKey: string;
  secretKey: string;
  region: string;
}

export const s3 = (o: OpcoesS3): Armazenamento => {
  const cliente = new AwsClient({ accessKeyId: o.accessKey, secretAccessKey: o.secretKey, region: o.region, service: 's3' });
  const url = (id: string) => `${o.endpoint.replace(/\/$/, '')}/${o.bucket}/${encodeURIComponent(id)}`;
  async function pedir(id: string, init: RequestInit) {
    const r = await cliente.fetch(url(id), { ...init, signal: AbortSignal.timeout(30_000) });
    if (!r.ok) throw new Error(`Armazenamento respondeu ${r.status}`);
    return r;
  }
  return {
    salvar: async (id, conteudo) => void (await pedir(id, { method: 'PUT', body: new Uint8Array(conteudo) })),
    ler: async (id) => Buffer.from(await (await pedir(id, { method: 'GET' })).arrayBuffer()),
    apagar: async (id) => void (await pedir(id, { method: 'DELETE' })),
  };
};

const atual = config.s3 ? s3(config.s3) : disco(config.pastaAnexos);

export const salvarArquivo = atual.salvar;
export const lerArquivo = atual.ler;
export const apagarArquivo = atual.apagar;
