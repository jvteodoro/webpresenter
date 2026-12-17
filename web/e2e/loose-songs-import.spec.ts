import { expect, test } from '@playwright/test';
import { join } from 'node:path';
import { api, uploadMedia } from './fake-player';
import { FIXTURES_DIR, login } from './fixtures';

test.describe('Músicas avulsas: importar e enviar', () => {
  test('técnico vê importação do YouTube e área de envio, como nas outras categorias', async ({ page }) => {
    await login(page, 'tecnico', '/biblioteca/avulsas');
    await expect(page.getByRole('button', { name: 'Importar do YouTube' })).toBeVisible();
    await expect(page.locator('app-media-upload')).toBeVisible();
    await page.getByRole('button', { name: 'Importar do YouTube' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    const lyrics = dialog.getByRole('checkbox', { name: /Ler também a letra/ });
    await expect(lyrics).toBeVisible();
    await lyrics.check();
    await expect(dialog.locator('mat-button-toggle', { hasText: 'Vídeo' })).toHaveClass(/mat-button-toggle-checked/);
    await dialog.getByRole('button', { name: 'Cancelar' }).click();
  });

  test('um arquivo enviado vira música avulsa, com a gravação cantada', async ({}, testInfo) => {
    const title = `E2E música avulsa ${testInfo.project.name} ${Date.now()}`;
    const mediaId = await uploadMedia(join(FIXTURES_DIR, 'song.m4a'), title, 'audio/mp4', 'SONG_AUDIO');
    const song = await api('POST', '/api/songs/from-recording', { mediaId, title }, 'tecnico');
    expect(song.title).toBe(title);
    expect(song.recordings.some((r: { media: { id: string }; kind: string }) => r.media.id === mediaId && r.kind === 'SUNG')).toBe(true);
    const page = await api('GET', `/api/songs?q=${encodeURIComponent(title)}&loose=true`, undefined, 'tecnico');
    expect(page.songs.some((x: { id: string }) => x.id === song.id)).toBe(true);
  });

  test('técnico exclui uma música avulsa, depois de confirmar', async ({ page }, testInfo) => {
    const title = `E2E excluir música ${testInfo.project.name} ${Date.now()}`;
    const mediaId = await uploadMedia(join(FIXTURES_DIR, 'song.m4a'), title, 'audio/mp4', 'SONG_AUDIO');
    await api('POST', '/api/songs/from-recording', { mediaId, title }, 'tecnico');
    await login(page, 'tecnico', '/biblioteca/avulsas');
    await page.getByLabel('Buscar por título ou letra').fill(title);
    await page.getByRole('link', { name: title }).click();

    const remove = page.getByRole('button', { name: 'Excluir música' });
    const dialog = page.getByRole('dialog');
    await remove.click();
    await dialog.getByRole('button', { name: 'Cancelar' }).click();
    await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();

    await remove.click();
    await dialog.getByRole('button', { name: 'Excluir' }).click();
    await expect(page).toHaveURL(/\/biblioteca\/avulsas$/);
    const found = await api('GET', `/api/songs?q=${encodeURIComponent(title)}&loose=true`, undefined, 'tecnico');
    expect(found.songs).toHaveLength(0);
  });
});
