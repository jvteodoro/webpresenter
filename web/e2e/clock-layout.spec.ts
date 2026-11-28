import { expect, test } from '@playwright/test';
import { join } from 'node:path';
import { api, uploadMedia } from './fake-player';
import { FIXTURES_DIR, login } from './fixtures';

test.describe('Posição do relógio por imagem de fundo', () => {
  test('arrasta o relógio sobre a imagem e a posição fica guardada para ela', async ({ page }, testInfo) => {
    const tag = `E2E relógio ${testInfo.project.name} ${Date.now()}`;
    const imageId = await uploadMedia(join(FIXTURES_DIR, 'slide.png'), `${tag} fundo`, 'image/png', 'GENERAL');
    const event = (await api('POST', '/api/events', { title: `${tag} culto` })).id;
    const item = await api('POST', `/api/events/${event}/items`, { type: 'CLOCK', label: 'Relógio do culto' });
    const clockId = item.items.at(-1).id;
    await api('PUT', `/api/events/${event}/items/${clockId}/style`, { backgroundMediaId: imageId, textColor: null, textScale: null });

    await login(page, 'tecnico', '/eventos');
    await page.getByRole('link', { name: new RegExp(`${tag} culto`) }).click();
    await page.getByRole('button', { name: 'Posição e aparência do relógio' }).click();

    const dialog = page.getByRole('dialog');
    const clock = dialog.locator('.clock');
    await expect(clock).toBeVisible();
    const box = await clock.boundingBox();
    const stage = await dialog.locator('.stage').boundingBox();
    expect(box && stage).toBeTruthy();
    await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
    await page.mouse.down();
    await page.mouse.move(box!.x + box!.width / 2 - 60, box!.y + box!.height / 2 + 40, { steps: 8 });
    await page.mouse.up();

    await dialog.getByRole('button', { name: 'Salvar posição' }).click();
    await expect(dialog).toBeHidden();

    const saved = await api('GET', `/api/clock-layouts/${imageId}`);
    expect(saved.saved).toBe(true);
    expect(saved.x).toBeLessThan(0.1);
    expect(saved.y).toBeGreaterThan(0.4);
  });
});
