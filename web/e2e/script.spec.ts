import { Page, expect, test } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { FakePlayer, api, approveDevice, deleteDevice, deleteTestData, uploadMedia } from './fake-player';
import { FIXTURES_DIR, login } from './fixtures';

/** Screenshots for a human look, when SHOTS names a folder. */
async function shot(page: Page, name: string): Promise<void> {
  if (process.env['SHOTS']) {
    await page.screenshot({ path: join(process.env['SHOTS'], `${name}.png`) });
  }
}

async function signIn(page: Page, user: string, path: string): Promise<void> {
  await page.goto(path);
  await page.locator('#username').fill(user);
  await page.locator('#password').fill(user);
  await page.locator('#kc-login').click();
}

const text = (t: string) => ({ type: 'paragraph', content: [{ type: 'text', text: t }] });
const cue = (id: string, kind: string, title: string, more = {}) => ({ type: 'cue', attrs: { id, kind, title, ...more } });

test.describe('Roteiro', () => {
  test('quem dirige escreve o roteiro; o evento se monta sozinho; exporta e imprime', async ({ page }, testInfo) => {
    test.setTimeout(120_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const tag = `E2E roteiro ${testInfo.project.name} ${Date.now()}`;
    const song = `${tag} Noite de paz`;
    const recording = await uploadMedia(join(FIXTURES_DIR, 'song.m4a'), song, 'audio/mp4', 'SONG_AUDIO');
    const { id: songId } = await api('POST', '/api/songs/from-recording', { mediaId: recording, title: song }, 'tecnico');
    await uploadMedia(join(FIXTURES_DIR, 'clip.mp4'), `${tag} abertura`, 'video/mp4');
    try {
      await login(page, 'lider', '/eventos');
      await page.getByRole('button', { name: 'Novo roteiro' }).click();
      await page.getByRole('dialog').getByLabel('Título').fill(`${tag} cantata`);
      await page.getByRole('dialog').getByRole('button', { name: 'Salvar' }).click();
      await expect(page).toHaveURL(/\/eventos\/[\w-]+\/roteiro$/);
      const eventId = page.url().split('/').at(-2)!;
      const doc = page.getByRole('textbox', { name: 'Roteiro' });
      await expect(doc).toBeVisible();

      const insert = page.getByRole('toolbar', { name: 'Inserir no evento' });
      await doc.press('Control+End');
      await insert.getByRole('button', { name: 'Cena' }).click();
      await page.getByLabel('Nome da cena').fill('A anunciação');
      await page.getByRole('dialog').getByRole('button', { name: 'Salvar' }).click();
      await expect(page.getByRole('dialog')).toHaveCount(0);

      await page.keyboard.type('Naqueles dias, um anjo foi enviado a Nazaré.');
      await page.keyboard.press('Enter');
      await page.getByRole('button', { name: 'Negrito' }).click();
      await page.keyboard.type('Não temas, Maria!');
      await insert.getByRole('button', { name: 'Música' }).click();
      await page.getByRole('dialog').getByRole('textbox').first().fill(song);
      await page.getByRole('dialog').getByText(song).first().click();
      await page.getByRole('dialog').getByRole('button', { name: /Adicionar|Escolher|Salvar/ }).click();
      await expect(page.getByRole('dialog')).toHaveCount(0);

      await page.keyboard.type('E o povo que andava em trevas viu uma grande luz.');
      await insert.getByRole('button', { name: 'Mídia' }).click();
      await page.getByLabel('Buscar na biblioteca').fill(`${tag} abertura`);
      await page.getByRole('checkbox', { name: new RegExp(`${tag} abertura`) }).check();
      await page.getByRole('dialog').getByRole('button', { name: /Adicionar/ }).click();
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await page.keyboard.type('Luzes apagadas até o coro entrar.');
      await insert.getByRole('button', { name: 'Nota para a equipe' }).click();

      await expect(page.getByRole('status').filter({ hasText: 'Salvo' })).toBeVisible();
      const outline = page.getByRole('complementary', { name: 'O que o evento terá' });
      await expect(outline).toContainText('A anunciação');
      await shot(page, `editor-${testInfo.project.name}`);
      const detail = await api('GET', `/api/events/${eventId}`);
      expect(detail.items.map((i: { type: string }) => i.type)).toEqual(['SCENE', 'NARRATION', 'SONG', 'NARRATION', 'MEDIA']);
      expect(detail.items[2].song.songId ?? detail.items[2].song.id).toBe(songId);

      // Every format comes out with the narration and the cues.
      const save = async (item: string) => {
        await page.getByRole('button', { name: 'Exportar' }).click();
        const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: item }).click()]);
        const path = testInfo.outputPath(file.suggestedFilename());
        await file.saveAs(path);
        return path;
      };
      const pdf = await save('PDF');
      const pdfText = execFileSync('pdftotext', ['-layout', pdf, '-']).toString();
      for (const words of ['A anunciação', 'Naqueles dias', 'Não temas, Maria!', 'Noite de paz', 'Nota para a equipe']) {
        expect(pdfText).toContain(words);
      }
      const docx = execFileSync('unzip', ['-p', await save('Word'), 'word/document.xml']).toString();
      expect(docx).toContain('Naqueles dias');
      expect(docx).toContain('A anunciação');
      expect(readFileSync(await save('Página da web'), 'utf8')).toContain('<strong>Não temas, Maria!</strong>');
      expect(readFileSync(await save('Markdown'), 'utf8')).toContain('**Não temas, Maria!**');
      expect(readFileSync(await save('Texto'), 'utf8')).toContain('=== CENA: A anunciação ===');

      // Printing opens the PDF in another window.
      const [print] = await Promise.all([page.waitForEvent('popup'), page.getByRole('button', { name: 'Imprimir' }).click()]);
      await expect(page.getByRole('button', { name: 'Exportar' })).toBeEnabled();
      await expect(page.getByText('Não foi possível exportar')).toHaveCount(0);
      await print.close().catch(() => undefined);

      // The text survives a reload, and the event page protects what comes from the script.
      await page.reload();
      await expect(doc).toContainText('Naqueles dias, um anjo');
      await page.getByRole('link', { name: 'Voltar ao evento' }).click();
      await expect(page.getByRole('note')).toContainText('segue o roteiro');
      await expect(page.getByRole('button', { name: 'Remover item' })).toHaveCount(0);
      await shot(page, `evento-${testInfo.project.name}`);
      expect(errors).toEqual([]);
    } finally {
      await deleteTestData(tag);
      await api('DELETE', `/api/songs/${songId}`, undefined, 'tecnico').catch(() => null);
    }
  });

  test('barra de ferramentas, marcadores no meio do texto e saída sem perder o que foi digitado', async ({ page }, testInfo) => {
    const tag = `E2E barra ${testInfo.project.name} ${Date.now()}`;
    const event = await api('POST', '/api/events', { title: tag });
    const effect = `${tag} trovão`;
    await uploadMedia(join(FIXTURES_DIR, 'song.m4a'), effect, 'audio/mp4', 'SOUND_EFFECT');
    const saved = async () => {
      await expect(page.getByRole('status').filter({ hasText: 'Salvo' })).toBeVisible();
      return api('GET', `/api/events/${event.id}/script`);
    };
    try {
      await api('PUT', `/api/events/${event.id}/script`, { version: null, content: { type: 'doc', content: [text('Antes do trovão depois dele.')] } });
      await signIn(page, 'lider', `/eventos/${event.id}/roteiro`);
      const doc = page.getByRole('textbox', { name: 'Roteiro' });
      const format = page.getByRole('toolbar', { name: 'Formatação' });
      const insert = page.getByRole('toolbar', { name: 'Inserir no evento' });
      const dialog = page.getByRole('dialog');
      await expect(doc).toContainText('Antes do trovão');

      // A sound between two words splits the narration there.
      await doc.press('Control+Home');
      for (let i = 0; i < 'Antes do trovão'.length; i++) {
        await page.keyboard.press('ArrowRight');
      }
      await insert.getByRole('button', { name: 'Efeito sonoro' }).click();
      await dialog.getByRole('checkbox', { name: new RegExp(effect) }).check();
      await dialog.getByRole('button', { name: /Adicionar/ }).click();
      await expect(dialog).toHaveCount(0);
      await page.waitForTimeout(1500);
      const types = async () => (await saved()).segments.map((s: { type: string; title: string }) => `${s.type} ${s.title}`);
      expect(await types()).toEqual(['NARRATION Antes do trovão', `MEDIA ${effect}`, 'NARRATION depois dele.']);

      // Background music (silence) and a text slide; then the slide is edited and the sound removed.
      await doc.press('Control+End');
      await insert.getByRole('button', { name: 'Fundo musical' }).click();
      await dialog.getByText('Silêncio').first().click();
      await dialog.getByRole('button', { name: /Salvar|Usar|Escolher|Aplicar|OK/ }).click();
      await expect(dialog).toHaveCount(0);
      await page.keyboard.type('Em silêncio.');
      await insert.getByRole('button', { name: 'Slide de texto' }).click();
      await dialog.getByRole('textbox').first().fill('Lucas 2');
      await dialog.getByRole('button', { name: 'Salvar' }).click();
      await expect(dialog).toHaveCount(0);
      await page.getByRole('button', { name: 'Editar marcador: Lucas 2' }).click();
      await dialog.getByRole('textbox').first().fill('Lucas 2:14');
      await dialog.getByRole('button', { name: 'Salvar' }).click();
      await expect(page.locator('.cue-slide')).toContainText('Lucas 2:14');
      await page.getByRole('button', { name: `Remover marcador: ${effect}` }).click();
      await expect(page.locator('.cue-effect')).toHaveCount(0);

      // Formatting of a new paragraph.
      await doc.press('Control+End');
      await page.keyboard.type('Grande final');
      await page.keyboard.press('Shift+Home');
      await format.getByLabel('Estilo do parágrafo').selectOption({ label: 'Título 2' });
      await format.getByLabel('Fonte', { exact: true }).selectOption({ label: 'Times New Roman' });
      await format.getByLabel('Tamanho da fonte').selectOption('28');
      await format.getByRole('button', { name: 'Cor do texto' }).click();
      await page.getByRole('button', { name: 'Cor #b3261e' }).click();
      await page.keyboard.press('Escape');
      await format.getByRole('button', { name: 'Alinhamento' }).click();
      await page.getByRole('menuitem', { name: 'Centralizado' }).click();
      await format.getByRole('button', { name: 'Espaçamento entre linhas' }).click();
      await page.getByRole('menuitem', { name: 'Duplo' }).click();
      await expect(format.getByLabel('Tamanho da fonte')).toHaveValue('28');
      // The keyboard goes back to the text by itself when a menu closes.
      await expect(page.getByRole('menu')).toHaveCount(0);
      await page.keyboard.press('End');
      await page.keyboard.press('Enter');
      await format.getByRole('button', { name: 'Tabela' }).click();
      await page.getByRole('menuitem', { name: 'Inserir tabela 3 × 3' }).click();
      await page.keyboard.type('Elenco');

      // Leaving right away: nothing is lost, and the event already has the new items.
      await page.getByRole('link', { name: 'Voltar ao evento' }).click();
      await expect(page.getByRole('note')).toContainText('segue o roteiro');
      await expect(page.getByText('Lucas 2:14')).toBeVisible();
      await expect(page.getByText(effect)).toHaveCount(0);
      const content = (await api('GET', `/api/events/${event.id}/script`)).content.content;
      const title = content.find((n: { type: string }) => n.type === 'heading');
      expect(title.attrs).toMatchObject({ level: 2, textAlign: 'center', lineHeight: '2' });
      expect(title.content[0].marks[0].attrs).toMatchObject({ color: '#b3261e', fontSize: '28pt' });
      expect(JSON.stringify(content.find((n: { type: string }) => n.type === 'table'))).toContain('Elenco');
    } finally {
      await deleteTestData(tag);
    }
  });

  test('um documento todo formatado exporta em PDF e Word sem perder nada', async ({ page }, testInfo) => {
    test.setTimeout(120_000);
    const tag = `E2E formatos ${testInfo.project.name} ${Date.now()}`;
    const event = await api('POST', '/api/events', { title: tag });
    const picture = `data:image/png;base64,${readFileSync(join(FIXTURES_DIR, 'slide.png')).toString('base64')}`;
    const styled = (t: string, ...marks: object[]) => ({ type: 'text', text: t, marks });
    const style = (attrs: object) => ({ type: 'textStyle', attrs });
    const item = (t: string, ...more: object[]) => ({ type: 'listItem', content: [text(t), ...more] });
    const cell = (t: string, attrs = {}) => ({ type: 'tableCell', attrs, content: [text(t)] });
    const header = (t: string, attrs = {}) => ({ type: 'tableHeader', attrs, content: [text(t)] });
    try {
      await api('PUT', `/api/events/${event.id}/script`, {
        version: null,
        content: {
          type: 'doc',
          content: [
            { type: 'heading', attrs: { level: 1, textAlign: 'center' }, content: [{ type: 'text', text: 'Cantata de Natal' }] },
            { type: 'paragraph', content: [
              styled('negrito ', { type: 'bold' }), styled('itálico ', { type: 'italic' }), styled('sublinhado ', { type: 'underline' }),
              styled('riscado ', { type: 'strike' }), styled('vermelho ', style({ color: '#b3261e' })), styled('marcado ', { type: 'highlight', attrs: { color: '#fff59d' } }),
              styled('Arial ', style({ fontFamily: 'Arial, Helvetica, sans-serif' })), styled('Times ção ', style({ fontFamily: '"Times New Roman", Times, serif', fontSize: '18pt' }), { type: 'bold' }),
              styled('Courier ', style({ fontFamily: '"Courier New", Courier, monospace' })), styled('link', { type: 'link', attrs: { href: 'https://example.com' } }),
              { type: 'hardBreak' }, { type: 'text', text: 'outra linha “com aspas” — e travessão…' },
            ] },
            { type: 'bulletList', content: [item('Maria'), item('José', { type: 'bulletList', content: [item('Jumento')] })] },
            { type: 'orderedList', attrs: { start: 3 }, content: [item('Terceiro'), item('Quarto')] },
            { type: 'taskList', content: [
              { type: 'taskItem', attrs: { checked: true }, content: [text('Microfones')] },
              { type: 'taskItem', attrs: { checked: false }, content: [text('Figurino')] },
            ] },
            { type: 'blockquote', content: [text('Glória a Deus nas alturas')] },
            { type: 'table', content: [
              { type: 'tableRow', content: [header('Elenco', { colspan: 2, rowspan: 1 }), header('Cena')] },
              { type: 'tableRow', content: [cell('Anjos', { colspan: 1, rowspan: 2 }), cell('Gabriel'), cell('1')] },
              { type: 'tableRow', content: [cell('Coro'), cell('2')] },
            ] },
            { type: 'image', attrs: { src: picture } },
            { type: 'horizontalRule' },
            { type: 'note', content: [text('Luz azul no palco.')] },
            { type: 'pageBreak' },
            cue(crypto.randomUUID(), 'SCENE', 'Os pastores', { starts: '19:30', ends: '19:45' }),
            cue(crypto.randomUUID(), 'BACKGROUND', 'Silêncio', { background: { type: 'SILENCE', ref: null } }),
            { type: 'paragraph', attrs: { textAlign: 'justify', lineHeight: '2' }, content: [{ type: 'text', text: 'Havia pastores no campo, que guardavam o seu rebanho. '.repeat(10) }] },
            cue(crypto.randomUUID(), 'SLIDE', 'Lucas 2:14', { body: 'Glória a Deus' }),
            cue(crypto.randomUUID(), 'MEDIA', 'Arquivo que sumiu', { mediaId: crypto.randomUUID(), mediaKind: 'VIDEO' }),
            text('Fim.'),
          ],
        },
      });
      await page.setViewportSize({ width: 1280, height: 2300 });
      await signIn(page, 'lider', `/eventos/${event.id}/roteiro`);
      await expect(page.getByRole('textbox', { name: 'Roteiro' })).toContainText('Gabriel');
      await expect(page.getByText('1 marcador aponta para algo que saiu da biblioteca')).toBeVisible();
      await shot(page, `formatado-${testInfo.project.name}`);
      const save = async (name: string) => {
        await page.getByRole('button', { name: 'Exportar' }).click();
        const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name }).click()]);
        await file.saveAs(testInfo.outputPath(file.suggestedFilename()));
        return testInfo.outputPath(file.suggestedFilename());
      };
      const pdf = await save('PDF');
      const words = ['Jumento', 'Terceiro', 'Microfones', 'Glória a Deus nas alturas', 'Gabriel', 'Luz azul', 'Os pastores', 'Silêncio', 'Lucas 2:14', 'outra linha “com aspas” — e travessão…', 'Fim.'];
      const pdfText = execFileSync('pdftotext', ['-layout', pdf, '-']).toString();
      words.forEach((w) => expect(pdfText).toContain(w));
      // The page break: the second scene opens a page.
      const pages = pdfText.split('\f').filter((p) => p.trim());
      expect(pages).toHaveLength(2);
      expect(pages.at(-1)).toContain('Os pastores');
      expect(pages.at(-1)).not.toContain('Luz azul');
      const docx = await save('Word');
      const xml = execFileSync('unzip', ['-p', docx, 'word/document.xml']).toString();
      words.forEach((w) => expect(xml).toContain(w));
      expect(execFileSync('unzip', ['-l', docx]).toString()).toContain('word/media/');

      // The same document on a phone, and for reading backstage with the dark theme.
      await page.setViewportSize({ width: 390, height: 844 });
      await shot(page, `editor-celular-${testInfo.project.name}`);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
      await page.setViewportSize({ width: 1280, height: 1800 });
      await page.emulateMedia({ colorScheme: 'dark' });
      await page.getByRole('link', { name: 'Acompanhar ao vivo' }).click();
      await expect(page.getByText('Gabriel')).toBeVisible();
      await shot(page, `leitura-escuro-${testInfo.project.name}`);
    } finally {
      await deleteTestData(tag);
    }
  });

  test('duas pessoas no mesmo roteiro: a segunda é avisada e escolhe a versão', async ({ page }, testInfo) => {
    const tag = `E2E conflito ${testInfo.project.name} ${Date.now()}`;
    const event = await api('POST', '/api/events', { title: tag });
    try {
      const first = await api('PUT', `/api/events/${event.id}/script`, { content: { type: 'doc', content: [text('Primeira versão.')] }, version: null });
      await signIn(page, 'lider', `/eventos/${event.id}/roteiro`);
      const doc = page.getByRole('textbox', { name: 'Roteiro' });
      await expect(doc).toContainText('Primeira versão.');
      await api('PUT', `/api/events/${event.id}/script`, { content: { type: 'doc', content: [text('Versão de outra pessoa.')] }, version: first.version }, 'tecnico');
      await doc.press('Control+End');
      await page.keyboard.type(' E a minha.');
      const alert = page.getByRole('alert').filter({ hasText: 'Outra pessoa alterou' });
      await expect(alert).toBeVisible();
      await alert.getByRole('button', { name: 'Manter a minha' }).click();
      await expect(alert).toHaveCount(0);
      await expect(page.getByRole('status').filter({ hasText: 'Salvo' })).toBeVisible();
      const saved = await api('GET', `/api/events/${event.id}/script`);
      expect(JSON.stringify(saved.content)).toContain('Primeira versão. E a minha.');
    } finally {
      await deleteTestData(tag);
    }
  });

  test('no evento, o documento marca o que foi feito e onde estamos', async ({ browser }, testInfo) => {
    test.setTimeout(120_000);
    const tag = `E2E seguir ${testInfo.project.name} ${Date.now()}`;
    const video = await uploadMedia(join(FIXTURES_DIR, 'clip.mp4'), `${tag} vídeo`, 'video/mp4');
    const event = await api('POST', '/api/events', { title: `${tag} cantata` });
    const id = () => crypto.randomUUID();
    const long = 'Havia pastores no campo, que guardavam durante as vigílias da noite o seu rebanho. '.repeat(12);
    const script = await api('PUT', `/api/events/${event.id}/script`, {
      version: null,
      content: {
        type: 'doc',
        content: [
          { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Cantata de Natal' }] },
          cue(id(), 'SCENE', 'A anunciação'), text('Um anjo foi enviado a Nazaré.'), text(long),
          cue(id(), 'MEDIA', `${tag} vídeo`, { mediaId: video, mediaKind: 'VIDEO', durationMs: 3000 }),
          text('E deu à luz o seu filho primogênito.'), text(long),
          cue(id(), 'SCENE', 'Os pastores'), text('Glória a Deus nas alturas.'), text(long),
        ],
      },
    });
    const mediaItem = script.segments.find((s: { type: string }) => s.type === 'MEDIA').itemId;
    const player = await FakePlayer.connect(`e2e-script-${testInfo.project.name}-${Date.now()}`);
    const leader = await browser.newContext({ locale: 'pt-BR' });
    const singer = await browser.newContext({ locale: 'pt-BR', viewport: { width: 390, height: 844 } });
    try {
      await player.next('PAIRING_PENDING');
      await approveDevice(player.deviceId, `${tag} telão`);
      const page = await leader.newPage();
      await signIn(page, 'lider', `/eventos/${event.id}/roteiro/ao-vivo`);
      await page.getByRole('button', { name: 'Preparar nos players' }).click();
      const phone = await singer.newPage();
      await signIn(phone, 'musico', `/eventos/${event.id}/roteiro/ao-vivo`);

      const now = page.getByRole('status', { name: 'Agora' });
      const next = page.getByRole('button', { name: 'Próximo' });
      await expect(now).toContainText('Ainda não começou');
      await next.click();
      await expect(now).toContainText('narração');
      await expect(page.locator('p.seg-current').first()).toContainText('Um anjo foi enviado');
      await expect(page.locator('.cue.seg-scene')).toContainText('A anunciação');
      await expect(phone.locator('p.seg-current').first()).toContainText('Um anjo foi enviado');
      await expect(phone.getByRole('button', { name: 'Próximo' })).toHaveCount(0);
      await shot(page, `ao-vivo-narracao-${testInfo.project.name}`);

      await page.keyboard.press('PageDown');
      await expect(page.locator('.cue.seg-current')).toContainText(`${tag} vídeo`);
      await expect(page.locator('p.seg-done').first()).toContainText('Um anjo foi enviado');
      player.send('PLAYBACK_STATE', { itemId: mediaItem, status: 'PLAYING', positionMs: 1000, durationMs: 3000, detail: null });
      await expect(page.getByLabel('Tempo restante')).toContainText(/0:0[0-2]/);

      // The video ends: the narration that follows starts by itself, and comes into view.
      player.send('PLAYBACK_STATE', { itemId: mediaItem, status: 'ENDED', positionMs: 3000, durationMs: 3000, detail: null });
      const current = page.locator('p.seg-current').first();
      await expect(current).toContainText('E deu à luz');
      await expect(current).toBeInViewport();
      await expect(page.locator('.cue.seg-done')).toContainText(`${tag} vídeo`);
      await expect(phone.locator('p.seg-current').first()).toBeInViewport();
      await page.waitForTimeout(1700); // the guard against a double "next", and the smooth scroll
      await shot(page, `ao-vivo-depois-${testInfo.project.name}`);
      await shot(phone, `ao-vivo-celular-${testInfo.project.name}`);
      await next.click();
      await expect(page.locator('.cue.seg-scene')).toContainText('Os pastores');
      await expect(page.locator('.cue.seg-done')).toHaveCount(2);

      // A correction to the text during the event arrives without losing the place.
      const doc = script.content;
      doc.content.at(-2).content[0].text = 'Glória a Deus nas alturas, e paz na terra.';
      await api('PUT', `/api/events/${event.id}/script`, { content: doc, version: script.version });
      await expect(page.locator('p.seg-current').first()).toContainText('paz na terra', { timeout: 20_000 });
    } finally {
      await leader.close();
      await singer.close();
      player.close();
      await deleteDevice(player.deviceId);
      await api('DELETE', '/api/events/current').catch(() => null);
      await deleteTestData(tag);
    }
  });
});
