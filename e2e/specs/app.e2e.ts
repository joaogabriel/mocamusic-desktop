import { $, expect } from '@wdio/globals';

// These specs run against the compiled app and must not need the network: every URL used below
// is rejected either by the form validation or by the Rust backend before any HTTP request.
const INVALID_HOST_URL = 'https://www.google.com';
const YOUTUBE_URL_WITHOUT_VIDEO_ID = 'https://www.youtube.com/watch?v=x';
const NOT_YOUTUBE_MESSAGE = 'A URL não é do YouTube. Verifique se o senhor copiou corretamente.';
const VIDEO_NOT_FOUND_MESSAGE = 'Vídeo não encontrado. Verifique se o link está correto.';
const ELEMENT_TIMEOUT_MS = 15_000;

async function resetApp(): Promise<void> {
    await browser.refresh();
    await $('#url').waitForDisplayed({ timeout: ELEMENT_TIMEOUT_MS });
}

async function submitUrl(url: string): Promise<void> {
    const urlInput = await $('#url');
    await urlInput.setValue(url);
    await $('button=Analisar vídeo').click();
}

describe('Moca Music – main screen', () => {
    beforeEach(async () => {
        await resetApp();
    });

    it('should show the heading, the URL field and the analyze button on startup', async () => {
        await expect($('h2=Baixar música')).toBeDisplayed();
        await expect($('#url')).toBeDisplayed();
        await expect($('button=Analisar vídeo')).toBeDisplayed();
    });

    it('should not show the music name field before analyzing a video', async () => {
        await expect($('#musicName')).not.toBeExisting();
    });

    it('should reject a non-YouTube URL with the validation message', async () => {
        await submitUrl(INVALID_HOST_URL);

        await expect($(`p=${NOT_YOUTUBE_MESSAGE}`)).toBeDisplayed({ wait: ELEMENT_TIMEOUT_MS });
        await expect($('#musicName')).not.toBeExisting();
    });

    it('should show the video-not-found error when the backend cannot parse the video id', async () => {
        await submitUrl(YOUTUBE_URL_WITHOUT_VIDEO_ID);

        await expect($(`*=${VIDEO_NOT_FOUND_MESSAGE}`)).toBeDisplayed({ wait: ELEMENT_TIMEOUT_MS });
        await expect($('#musicName')).not.toBeExisting();
    });

    it('should clear the URL field when "Começar de novo" is clicked', async () => {
        await $('#url').setValue(INVALID_HOST_URL);

        await $('button=Começar de novo').click();

        await expect($('#url')).toHaveValue('');
    });

    it('should open the bookmarklet dialog from the trigger', async () => {
        await $('button=Instalar bookmarklet').click();

        await expect($('[role="dialog"]')).toBeDisplayed({ wait: ELEMENT_TIMEOUT_MS });
    });
});
