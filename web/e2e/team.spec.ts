import { Browser, Page, expect, test } from '@playwright/test';
import { api } from './fake-player';

/** Signs in on the Keycloak page; with a temporary password, sets a new one (and the e-mail, if asked). */
async function signIn(page: Page, user: string, password: string, newPassword?: string): Promise<void> {
  await page.goto('/');
  await page.locator('#username').fill(user);
  await page.locator('#password').fill(password);
  await page.locator('#kc-login').click();
  if (newPassword) {
    await page.locator('#password-new').fill(newPassword);
    await page.locator('#password-confirm').fill(newPassword);
    await page.locator('input[type=submit], button[type=submit]').first().click();
    // No e-mail given: Keycloak asks for it.
    const email = page.locator('#email');
    if (await email.isVisible({ timeout: 3000 }).catch(() => false)) {
      await email.fill(`${user}@example.org`);
      await page.locator('input[type=submit], button[type=submit]').first().click();
    }
  }
}

async function asPerson(browser: Browser, user: string, password: string, newPassword?: string) {
  const context = await browser.newContext({ locale: 'pt-BR' });
  const page = await context.newPage();
  await signIn(page, user, password, newPassword);
  return { page, close: () => context.close() };
}

async function removeLeftovers(prefix: string): Promise<void> {
  const members: { id: string; username: string }[] = await api('GET', '/api/team/members', undefined, 'admin');
  for (const m of members.filter((x) => x.username.startsWith(prefix))) {
    await api('DELETE', `/api/team/members/${m.id}`, undefined, 'admin');
  }
}

test.describe('Equipe: pessoas e papéis', () => {
  test.afterAll(async () => removeLeftovers('e2e.'));

  test('administrador cria uma pessoa, que só vê o que o papel permite', async ({ page, browser }, testInfo) => {
    const username = `e2e.${testInfo.project.name}.${Date.now()}`;
    await signIn(page, 'admin', 'admin');
    await page.getByRole('radio', { name: 'Modo administrativo' }).click();
    await page.getByRole('navigation').first().getByRole('link', { name: 'Equipe' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Equipe' })).toBeVisible();
    await expect(page.getByText('(você)')).toBeVisible();

    await page.getByRole('button', { name: 'Nova pessoa' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Nome', { exact: true }).fill('Pessoa');
    await dialog.getByLabel('Sobrenome').fill('de Teste');
    await dialog.getByLabel('Usuário').fill(username);
    await dialog.getByRole('radio', { name: /^Músico/ }).check();
    await dialog.getByLabel('Senha do primeiro acesso').fill('primeiro-acesso');
    await dialog.getByRole('button', { name: 'Adicionar' }).click();
    await expect(dialog).toBeHidden();
    const row = page.getByRole('listitem').filter({ hasText: username });
    await expect(row).toContainText('Pessoa de Teste');
    await expect(row).toContainText('Músico');

    // Same username again: Keycloak refuses, the dialog says why and stays open.
    await page.getByRole('button', { name: 'Nova pessoa' }).click();
    await dialog.getByLabel('Nome', { exact: true }).fill('Outra');
    await dialog.getByLabel('Sobrenome').fill('Pessoa');
    await dialog.getByLabel('Usuário').fill(username);
    await dialog.getByLabel('Senha do primeiro acesso').fill('outra-senha-1');
    await dialog.getByRole('button', { name: 'Adicionar' }).click();
    await expect(dialog.getByRole('alert')).toHaveText('Já existe uma pessoa com esse usuário.');
    await dialog.getByRole('button', { name: 'Cancelar' }).click();

    // The musician changes the temporary password at the first sign-in and sees only their sections.
    const musician = await asPerson(browser, username, 'primeiro-acesso', 'minha-senha-1');
    const nav = musician.page.getByRole('navigation').first();
    await expect(nav.getByRole('link', { name: 'Ao vivo' })).toBeVisible();
    await musician.page.getByRole('radio', { name: 'Modo administrativo' }).click();
    await expect(nav.getByRole('link', { name: 'Calendário' })).toBeVisible();
    for (const hidden of ['Biblioteca', 'Liturgia', 'Fila', 'Dispositivos', 'Configurações', 'Equipe']) {
      await expect(nav.getByRole('link', { name: hidden })).toHaveCount(0);
    }
    await musician.page.goto('/biblioteca/midia');
    await expect(musician.page).toHaveURL(/\/eventos$/);
    await musician.page.goto('/equipe');
    await expect(musician.page).toHaveURL(/\/eventos$/);
    await musician.close();

    // Now an AV technician: the library opens, the team still does not.
    await row.getByRole('button', { name: /^Editar/ }).click();
    await dialog.getByRole('radio', { name: /^Técnico de áudio e vídeo/ }).check();
    await dialog.getByRole('button', { name: 'Salvar' }).click();
    await expect(row).toContainText('Técnico de áudio e vídeo');
    const technician = await asPerson(browser, username, 'minha-senha-1');
    await technician.page.goto('/biblioteca/midia');
    await expect(technician.page.getByRole('heading', { level: 1, name: 'Biblioteca' })).toBeVisible();
    await expect(technician.page.getByRole('navigation').first().getByRole('link', { name: 'Equipe' })).toHaveCount(0);
    await technician.close();

    // Blocked: Keycloak no longer lets the person in.
    await row.getByRole('button', { name: /^Mais ações/ }).click();
    await page.getByRole('menuitem', { name: 'Bloquear acesso' }).click();
    await expect(row).toContainText('Acesso bloqueado');
    const blocked = await asPerson(browser, username, 'minha-senha-1');
    await expect(blocked.page.locator('#input-error, .kc-feedback-text, [role=alert]').first()).toBeVisible();
    await expect(blocked.page.getByRole('heading', { level: 1, name: 'Eventos' })).toHaveCount(0);
    await blocked.close();

    // Deleted, after confirming.
    await row.getByRole('button', { name: /^Mais ações/ }).click();
    await page.getByRole('menuitem', { name: 'Excluir' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Excluir' }).click();
    await expect(row).toHaveCount(0);
  });

  test('administrador não pode tirar o próprio acesso', async ({ page }) => {
    await signIn(page, 'admin', 'admin');
    await page.goto('/equipe');
    const me = page.getByRole('listitem').filter({ hasText: '(você)' });
    await me.getByRole('button', { name: /^Mais ações/ }).click();
    await expect(page.getByRole('menuitem', { name: 'Definir nova senha' })).toBeVisible();
    await expect(page.getByRole('menuitem', { name: 'Excluir' })).toHaveCount(0);
    await expect(page.getByRole('menuitem', { name: 'Bloquear acesso' })).toHaveCount(0);
    await page.keyboard.press('Escape');
    await me.getByRole('button', { name: /^Editar/ }).click();
    await expect(page.getByRole('dialog').getByRole('radio', { name: /^Músico/ })).toBeDisabled();
  });

  test('técnico não vê a equipe', async ({ page }) => {
    await signIn(page, 'tecnico', 'tecnico');
    await expect(page.getByRole('heading', { level: 1, name: 'Eventos' })).toBeVisible();
    await expect(page.getByRole('navigation').first().getByRole('link', { name: 'Equipe' })).toHaveCount(0);
    await page.goto('/equipe');
    await expect(page).toHaveURL(/\/eventos$/);
  });
});
