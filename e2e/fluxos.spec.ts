import { expect, type Page, test } from '@playwright/test';

const senha = 'senha-de-teste-1';
const unico = () => `${Date.now()}-${Math.floor(Math.random() * 1000)}`;

async function criarConta(page: Page, nome: string, email: string) {
  await page.goto('/cadastro');
  await page.getByLabel('Seu nome').fill(nome);
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill(senha);
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await page.waitForURL('**/propriedades');
}

/** Chamada à API com a sessão do navegador, para preparar dados que a tela não é o foco. */
async function api<T = any>(page: Page, url: string, metodo = 'GET', corpo?: object): Promise<T> {
  const r = await page.request.fetch(`/api${url}`, { method: metodo, data: corpo, headers: { 'x-requisicao': 'web' } });
  expect(r.ok(), `${metodo} ${url}: ${r.status()}`).toBeTruthy();
  return (r.status() === 204 ? undefined : await r.json()) as T;
}

test('do cadastro ao custo por saca, pelas telas', async ({ page }) => {
  await criarConta(page, 'Produtor', `produtor-${unico()}@exemplo.test`);

  await page.getByRole('button', { name: 'Nova propriedade' }).click();
  await page.getByLabel('Nome da propriedade').fill('Fazenda E2E');
  await page.getByLabel('Proprietário').fill('Produtor');
  await page.getByLabel('Município').fill('Varginha');
  await page.getByLabel('Estado').selectOption('MG');
  await page.getByLabel('Área total (ha)').fill('40');
  await page.getByLabel('Área de café (ha)').fill('30');
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByRole('heading', { name: 'Fazenda E2E' })).toBeVisible();

  await page.getByRole('link', { name: 'Talhões' }).click();
  await page.getByRole('button', { name: 'Novo talhão' }).click();
  await page.getByLabel('Código').fill('T01');
  await page.getByLabel('Nome do talhão').fill('Talhão 01');
  await page.getByLabel('Área (ha)').fill('30');
  await page.getByLabel('Variedade').fill('Catuaí');
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByRole('link', { name: 'Talhão 01' })).toBeVisible();

  await page.getByRole('link', { name: 'Safras' }).click();
  await page.getByRole('button', { name: 'Nova safra' }).click();
  await page.getByLabel('Safra').fill('2026/27');
  await page.getByLabel('Situação').selectOption('ABERTA');
  await page.locator('input[name=inicio]').fill('2026-09-01');
  await page.locator('input[name=fim]').fill('2027-08-31');
  await page.getByRole('button', { name: 'Salvar' }).click();
  await page.getByRole('link', { name: '2026/27' }).click();
  await page.getByLabel('Incluir talhão').selectOption({ label: 'T01 — Talhão 01' });
  await page.getByLabel('Estimativa (sacas').fill('1.200');
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByRole('cell', { name: 'T01 — Talhão 01' })).toBeVisible();

  await page.getByRole('link', { name: 'Despesas' }).click();
  await page.getByRole('button', { name: 'Nova despesa' }).click();
  await page.getByLabel('Descrição').fill('Custo da safra');
  await page.getByRole('combobox', { name: 'Categoria *' }).selectOption('FERTILIZANTES');
  await page.getByLabel('Valor total (R$)').fill('180.000,00');
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByText('R$ 180.000,00')).toBeVisible();

  await page.getByRole('link', { name: 'Produção' }).click();
  await page.getByRole('button', { name: 'Lançar colheita' }).click();
  await page.getByLabel('Quantidade colhida').fill('1.200');
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByRole('cell', { name: '1.200', exact: true }).first()).toBeVisible();
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'Concluir colheita' }).click();
  await expect(page.getByText('Colheita concluída')).toBeVisible();

  await page.getByRole('link', { name: 'Custo por saca' }).click();
  await expect(page.getByText('Custo real por saca', { exact: true })).toBeVisible();
  await expect(page.getByText('R$ 150,00').first()).toBeVisible();
  await expect(page.getByText('R$ 6.000,00').first()).toBeVisible();

  // O botão consulta o dólar sem recarregar a página; sem internet, avisa em vez de falhar.
  await page.getByRole('link', { name: 'Café e dólar' }).click();
  await page.getByRole('button', { name: 'Atualizar dólar' }).click();
  await expect(page.getByRole('status').filter({ hasText: /Consultado às|Não foi possível/ })).toBeVisible();});

test('operador conclui um serviço sem internet e o registro sincroniza uma vez', async ({ browser }) => {
  const dono = await browser.newContext();
  const painel = await dono.newPage();
  await criarConta(painel, 'Dono', `dono-${unico()}@exemplo.test`);
  const p = await api(painel, '/propriedades', 'POST', {
    nome: 'Sítio', nomeProprietario: 'Dono', municipio: 'X', uf: 'MG', areaTotal: '10', areaCafe: '5',
  });
  const s = await api(painel, `/propriedades/${p.id}/safras`, 'POST', { nome: '2026/27', inicio: '2026-09-01', fim: '2027-08-31', status: 'ABERTA' });
  const emailOperador = `operador-${unico()}@exemplo.test`;
  await api(painel, `/propriedades/${p.id}/convites`, 'POST', { email: emailOperador, perfil: 'OPERADOR' });

  const campo = await browser.newContext({ viewport: { width: 375, height: 812 } });
  const celular = await campo.newPage();
  await criarConta(celular, 'Operador', emailOperador);
  // O link do convite chega no Mailpit do ambiente local.
  const caixa = await (await fetch(`http://127.0.0.1:8035/api/v1/search?query=to:${emailOperador}+subject:Convite`)).json();
  const mensagem = await (await fetch(`http://127.0.0.1:8035/api/v1/message/${caixa.messages[0].ID}`)).json();
  const token = /token=([\w-]+)/.exec(mensagem.Text)![1];
  await api(celular, '/convites/aceitar', 'POST', { token });

  const contas = await api(painel, `/propriedades/${p.id}/contas`);
  const f = await api(painel, `/propriedades/${p.id}/funcionarios`, 'POST', { nome: 'Operador', funcao: 'Tratorista', contratacao: 'HORISTA', usuarioId: contas[0].id });
  await api(painel, `/safras/${s.id}/atividades`, 'POST', { nome: 'Roçar o talhão', tipo: 'ROCAGEM', data: '2026-12-01', responsavelId: f.id });

  await celular.goto('/campo');
  await expect(celular.getByText('Roçar o talhão')).toBeVisible();
  await celular.evaluate(() => navigator.serviceWorker.ready);

  await campo.setOffline(true);
  await celular.reload();
  await expect(celular.getByText('Roçar o talhão')).toBeVisible();
  await celular.getByRole('button', { name: 'Concluir', exact: true }).click();
  await celular.getByLabel('Início').fill('08:00');
  await celular.getByLabel('Fim').fill('10:30');
  await celular.getByRole('button', { name: 'Concluir serviço' }).click();
  await expect(celular.getByText('Conclusão de “Roçar o talhão”')).toBeVisible();
  expect((await api(painel, `/safras/${s.id}/atividades`))[0].status).toBe('PENDENTE');

  await campo.setOffline(false);
  await celular.getByRole('button', { name: /Sincroniz/ }).click();
  await expect(celular.getByText('Ainda não enviado')).toBeHidden();
  const [atividade] = await api(painel, `/safras/${s.id}/atividades`);
  expect(atividade).toMatchObject({ status: 'CONCLUIDA', horas: '2.5' });
  expect(await api(painel, `/safras/${s.id}/apontamentos`)).toHaveLength(1);
  await dono.close();
  await campo.close();
});

test('a pessoa baixa os próprios dados e exclui a conta pela tela', async ({ page }) => {
  const email = `saida-${unico()}@exemplo.test`;
  await criarConta(page, 'Quem Sai', email);
  await page.goto('/perfil');

  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Baixar meus dados' }).click()]);
  expect(download.suggestedFilename()).toBe('meus-dados.json');

  await page.getByRole('button', { name: 'Excluir minha conta' }).click();
  await page.locator('input[autocomplete=current-password]').last().fill(senha);
  await page.getByLabel('Digite EXCLUIR').fill('EXCLUIR');
  await page.getByRole('button', { name: 'Excluir definitivamente' }).click();
  await page.waitForURL('**/entrar**');

  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill(senha);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByText('E-mail ou senha incorretos.')).toBeVisible();
});

test('o dono manda uma mensagem, o funcionário é avisado e responde', async ({ browser }) => {
  const dono = await browser.newContext();
  const a = await dono.newPage();
  await criarConta(a, 'Dona Fazenda', `dona-${unico()}@exemplo.test`);
  const p = await api(a, '/propriedades', 'POST', { nome: 'Sítio', nomeProprietario: 'Dona', municipio: 'X', uf: 'MG', areaTotal: '10', areaCafe: '5' });
  const email = `peao-${unico()}@exemplo.test`;
  await api(a, `/propriedades/${p.id}/convites`, 'POST', { email, perfil: 'OPERADOR' });

  const celular = await browser.newContext({ viewport: { width: 375, height: 812 } });
  const b = await celular.newPage();
  await criarConta(b, 'Zé Tratorista', email);
  const caixa = await (await fetch(`http://127.0.0.1:8035/api/v1/search?query=to:${email}+subject:Convite`)).json();
  const convite = await (await fetch(`http://127.0.0.1:8035/api/v1/message/${caixa.messages[0].ID}`)).json();
  await api(b, '/convites/aceitar', 'POST', { token: /token=([\w-]+)/.exec(convite.Text)![1] });

  await a.goto('/mensagens');
  await a.getByRole('button', { name: /Zé Tratorista/ }).click();
  await a.getByLabel('Escreva a mensagem').fill('Roça o talhão 1 amanhã?');
  await a.getByRole('button', { name: 'Enviar' }).click();
  await expect(a.getByRole('log')).toContainText('Roça o talhão 1 amanhã?');

  await b.goto('/propriedades');
  await expect(b.getByLabel('1 mensagens novas')).toBeVisible();
  await b.getByRole('link', { name: /Mensagens/ }).first().click();
  await b.getByRole('button', { name: /Dona Fazenda/ }).click();
  await expect(b.getByRole('log')).toContainText('Roça o talhão 1 amanhã?');
  await b.getByLabel('Escreva a mensagem').fill('Pode deixar.');
  await b.getByLabel('Escreva a mensagem').press('Enter');

  // Sem recarregar: a resposta e a confirmação de leitura chegam sozinhas ao dono.
  await expect(a.getByRole('log')).toContainText('Pode deixar.');
  await expect(a.getByRole('log')).toContainText('lida');
  await expect(b.getByLabel(/mensagens novas/)).toHaveCount(0);
  expect(await b.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
  await dono.close();
  await celular.close();
});
