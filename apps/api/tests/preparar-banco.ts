import { execSync } from 'node:child_process';
import pg from 'pg';

export default async function () {
  const url = new URL(process.env.DATABASE_URL!);
  if (url.pathname !== '/cafe_teste') throw new Error('Os testes só rodam no banco cafe_teste.');
  const administracao = new URL(url);
  administracao.pathname = '/postgres';
  const cliente = new pg.Client({ connectionString: administracao.toString() });
  await cliente.connect();
  await cliente.query('DROP DATABASE IF EXISTS cafe_teste WITH (FORCE)');
  await cliente.query('CREATE DATABASE cafe_teste');
  await cliente.end();
  execSync('npx prisma migrate deploy', { stdio: 'pipe', env: process.env });
}
