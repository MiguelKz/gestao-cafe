// Recria o banco dos testes de ponta a ponta. Roda antes de a API subir.
import { execSync } from 'node:child_process';
import pg from 'pg';

const url = new URL(process.env.DATABASE_URL);
if (url.pathname !== '/cafe_e2e') throw new Error('Só o banco cafe_e2e pode ser recriado.');
const administracao = new URL(url);
administracao.pathname = '/postgres';
const cliente = new pg.Client({ connectionString: administracao.toString() });
await cliente.connect();
await cliente.query('DROP DATABASE IF EXISTS cafe_e2e WITH (FORCE)');
await cliente.query('CREATE DATABASE cafe_e2e');
await cliente.end();
execSync('npx prisma migrate deploy', { cwd: 'apps/api', stdio: 'pipe' });
