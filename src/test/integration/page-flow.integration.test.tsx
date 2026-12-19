import '@testing-library/jest-dom';
import React from 'react';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { emit } from '@tauri-apps/api/event';
import Page from '@/app/page';
import { installIpc, resetIpc, callsOf, TEST_DOWNLOAD_DIR, type IpcCall } from './tauri-ipc-harness';

// Only Sentry/toast surfaces are faked; use cases, hooks and Tauri JS API run for real over mockIPC.
jest.mock('@/components/internal/observability-provider', () => ({
    captureError: jest.fn(),
    logInfo: jest.fn(),
    countMetric: jest.fn(),
}));

jest.mock('sonner', () => ({
    toast: { success: jest.fn(), error: jest.fn() },
    Toaster: () => null,
}));

const { toast } = jest.requireMock('sonner') as { toast: { success: jest.Mock; error: jest.Mock } };
const { captureError } = jest.requireMock('@/components/internal/observability-provider') as { captureError: jest.Mock };

const VALID_URL = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';
const VIDEO_ID = 'dQw4w9WgXcQ';
const URL_PLACEHOLDER = 'https://youtube.com/watch?v=...';
const NAME_PLACEHOLDER = 'Nome da música';
const SUGGESTED_FILE_NAME = 'Never Gonna Give You Up.mp3';
const DEEP_LINK_EVENT = 'deep-link://download';
const SAVED_PATH = `${TEST_DOWNLOAD_DIR}/${SUGGESTED_FILE_NAME}`;

const videoInfoHandler = () => ({ title: 'Never Gonna Give You Up', author: 'Rick Astley', message: '' });

function typeUrlAndAnalyze(url: string) {
    fireEvent.change(screen.getByPlaceholderText(URL_PLACEHOLDER), { target: { value: url } });
    fireEvent.click(screen.getByText('Analisar vídeo'));
}

async function analyzeVideo(url: string) {
    typeUrlAndAnalyze(url);
    await screen.findByPlaceholderText(NAME_PLACEHOLDER);
}

beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    jest.spyOn(console, 'log').mockImplementation(() => undefined);
});

afterEach(() => {
    resetIpc();
    jest.restoreAllMocks();
});

describe('Page integration – paste, analyze, confirm and download', () => {
    it('should ask the backend for the video info with the pasted URL', async () => {
        const calls = installIpc({ fetch_video_info: videoInfoHandler });
        render(<Page />);

        await analyzeVideo(VALID_URL);

        expect(callsOf(calls, 'fetch_video_info')).toEqual([
            { command: 'fetch_video_info', args: { videoUrl: VALID_URL } },
        ]);
    });

    it('should suggest a sanitized file name from the backend title', async () => {
        installIpc({ fetch_video_info: () => ({ title: 'rick astley - never gonna (official)!', author: 'x', message: '' }) });
        render(<Page />);

        await analyzeVideo(VALID_URL);

        expect(screen.getByPlaceholderText(NAME_PLACEHOLDER)).toHaveValue('Rick Astley Never Gonna Official.mp3');
    });

    it('should download with the video id, the download dir and the confirmed name', async () => {
        const calls = installIpc({
            fetch_video_info: videoInfoHandler,
            download_audio_as_mp3: () => SAVED_PATH,
        });
        render(<Page />);
        await analyzeVideo(VALID_URL);

        fireEvent.click(screen.getByRole('button', { name: 'Baixar música' }));

        await waitFor(() => expect(toast.success).toHaveBeenCalled());
        expect(callsOf(calls, 'download_audio_as_mp3')).toEqual([
            {
                command: 'download_audio_as_mp3',
                args: { videoId: VIDEO_ID, outputPath: TEST_DOWNLOAD_DIR, fileName: SUGGESTED_FILE_NAME },
            },
        ]);
    });

    it('should use the name edited by the user', async () => {
        const calls = installIpc({ fetch_video_info: videoInfoHandler, download_audio_as_mp3: () => SAVED_PATH });
        render(<Page />);
        await analyzeVideo(VALID_URL);

        fireEvent.change(screen.getByPlaceholderText(NAME_PLACEHOLDER), { target: { value: 'Minha Musica.mp3' } });
        fireEvent.click(screen.getByRole('button', { name: 'Baixar música' }));

        await waitFor(() => expect(toast.success).toHaveBeenCalled());
        expect(callsOf(calls, 'download_audio_as_mp3')[0].args).toMatchObject({ fileName: 'Minha Musica.mp3' });
    });

    it('should show the success toast and reset the form after the download', async () => {
        installIpc({ fetch_video_info: videoInfoHandler, download_audio_as_mp3: () => SAVED_PATH });
        render(<Page />);
        await analyzeVideo(VALID_URL);

        fireEvent.click(screen.getByRole('button', { name: 'Baixar música' }));

        await waitFor(() => {
            expect(toast.success).toHaveBeenCalledWith(
                'Download concluído!',
                expect.objectContaining({ description: `${SUGGESTED_FILE_NAME} foi salvo com sucesso.` }),
            );
        });
        expect(screen.queryByPlaceholderText(NAME_PLACEHOLDER)).not.toBeInTheDocument();
        expect(screen.getByPlaceholderText(URL_PLACEHOLDER)).toHaveValue('');
    });

    it('should open the folder through show_in_folder when the toast action is clicked', async () => {
        const calls = installIpc({ fetch_video_info: videoInfoHandler, download_audio_as_mp3: () => SAVED_PATH });
        render(<Page />);
        await analyzeVideo(VALID_URL);
        fireEvent.click(screen.getByRole('button', { name: 'Baixar música' }));
        await waitFor(() => expect(toast.success).toHaveBeenCalled());

        const options = toast.success.mock.calls[0][1] as { action: { onClick: () => Promise<void> } };
        await act(async () => options.action.onClick());

        expect(callsOf(calls, 'show_in_folder')).toEqual([{ command: 'show_in_folder', args: { path: SAVED_PATH } }]);
    });
});

describe('Page integration – validation without touching the backend', () => {
    it('should reject a non-YouTube URL and never call fetch_video_info', async () => {
        const calls = installIpc({ fetch_video_info: videoInfoHandler });
        render(<Page />);

        typeUrlAndAnalyze('https://www.google.com');

        expect(await screen.findByText('A URL não é do YouTube. Verifique se o senhor copiou corretamente.')).toBeInTheDocument();
        expect(callsOf(calls, 'fetch_video_info')).toHaveLength(0);
    });

    it('should block a too short music name without calling download_audio_as_mp3', async () => {
        const calls = installIpc({ fetch_video_info: videoInfoHandler, download_audio_as_mp3: () => SAVED_PATH });
        render(<Page />);
        await analyzeVideo(VALID_URL);

        fireEvent.change(screen.getByPlaceholderText(NAME_PLACEHOLDER), { target: { value: 'ab' } });
        fireEvent.click(screen.getByRole('button', { name: 'Baixar música' }));

        expect(await screen.findByText('O nome da música deve ter pelo menos 5 caracteres.')).toBeInTheDocument();
        expect(callsOf(calls, 'download_audio_as_mp3')).toHaveLength(0);
    });
});

describe('Page integration – backend errors', () => {
    it.each([
        ['VideoNotFound', 'Vídeo não encontrado. Verifique se o link está correto.'],
        ['NetworkError', 'Erro de rede. Verifique sua conexão e tente novamente.'],
        [{ UnknownError: 'boom' }, 'Não foi possível obter informações do vídeo. Ele pode ser privado ou restrito.'],
    ])('should translate the fetch_video_info error %j into a user message', async (backendError, message) => {
        installIpc({ fetch_video_info: () => Promise.reject(backendError) });
        render(<Page />);

        typeUrlAndAnalyze(VALID_URL);

        await waitFor(() => expect(toast.error).toHaveBeenCalledWith(message));
        expect(screen.queryByPlaceholderText(NAME_PLACEHOLDER)).not.toBeInTheDocument();
    });

    it('should report a failed download with the log path and keep the form', async () => {
        const calls = installIpc({
            fetch_video_info: videoInfoHandler,
            download_audio_as_mp3: () => Promise.reject('yt-dlp failed: HTTP 403'),
        });
        render(<Page />);
        await analyzeVideo(VALID_URL);

        fireEvent.click(screen.getByRole('button', { name: 'Baixar música' }));

        await waitFor(() => {
            expect(toast.error).toHaveBeenCalledWith(
                'yt-dlp failed: HTTP 403',
                expect.objectContaining({ description: 'Log salvo em: /logs/download.log' }),
            );
        });
        expect(callsOf(calls, 'get_log_path')).toHaveLength(1);
        expect(captureError).toHaveBeenCalledTimes(1);
        expect(screen.getByPlaceholderText(NAME_PLACEHOLDER)).toHaveValue(SUGGESTED_FILE_NAME);
    });

    it('should show the existing-file message without log path nor Sentry report', async () => {
        const calls = installIpc({
            fetch_video_info: videoInfoHandler,
            download_audio_as_mp3: () => Promise.reject('FILE_ALREADY_EXISTS:Já existe um arquivo "x.mp3".'),
        });
        render(<Page />);
        await analyzeVideo(VALID_URL);

        fireEvent.click(screen.getByRole('button', { name: 'Baixar música' }));

        await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Já existe um arquivo "x.mp3".'));
        expect(callsOf(calls, 'get_log_path')).toHaveLength(0);
        expect(captureError).not.toHaveBeenCalled();
        expect(screen.getByPlaceholderText(NAME_PLACEHOLDER)).toBeInTheDocument();
    });

    it('should allow retrying with another name after the file already exists', async () => {
        let attempt = 0;
        const calls = installIpc({
            fetch_video_info: videoInfoHandler,
            download_audio_as_mp3: () => {
                attempt += 1;
                return attempt === 1 ? Promise.reject('FILE_ALREADY_EXISTS:duplicado') : SAVED_PATH;
            },
        });
        render(<Page />);
        await analyzeVideo(VALID_URL);
        fireEvent.click(screen.getByRole('button', { name: 'Baixar música' }));
        await waitFor(() => expect(toast.error).toHaveBeenCalledWith('duplicado'));

        fireEvent.change(screen.getByPlaceholderText(NAME_PLACEHOLDER), { target: { value: 'Outro Nome.mp3' } });
        fireEvent.click(screen.getByRole('button', { name: 'Baixar música' }));

        await waitFor(() => expect(toast.success).toHaveBeenCalled());
        expect(callsOf(calls, 'download_audio_as_mp3').map((call) => call.args.fileName)).toEqual([
            SUGGESTED_FILE_NAME,
            'Outro Nome.mp3',
        ]);
    });
});

describe('Page integration – deep link', () => {
    function downloadCalls(calls: IpcCall[]) {
        return callsOf(calls, 'download_audio_as_mp3');
    }

    it('should download automatically when the app was opened by a deep link (cold start)', async () => {
        const calls = installIpc({
            take_pending_deep_link: () => VALID_URL,
            fetch_video_info: videoInfoHandler,
            download_audio_as_mp3: () => SAVED_PATH,
        });

        render(<Page />);

        await waitFor(() => expect(toast.success).toHaveBeenCalled());
        expect(downloadCalls(calls)).toEqual([
            {
                command: 'download_audio_as_mp3',
                args: { videoId: VIDEO_ID, outputPath: TEST_DOWNLOAD_DIR, fileName: SUGGESTED_FILE_NAME },
            },
        ]);
    });

    it('should drain the pending deep link exactly once on mount', async () => {
        const calls = installIpc({
            take_pending_deep_link: () => null,
        });

        render(<Page />);

        await waitFor(() => expect(callsOf(calls, 'take_pending_deep_link')).toHaveLength(1));
    });

    it('should download automatically when a deep link event arrives while the app is open', async () => {
        const calls = installIpc({ fetch_video_info: videoInfoHandler, download_audio_as_mp3: () => SAVED_PATH });
        render(<Page />);
        await waitFor(() => expect(callsOf(calls, 'take_pending_deep_link')).toHaveLength(1));

        await act(async () => { await emit(DEEP_LINK_EVENT, VALID_URL); });

        await waitFor(() => expect(toast.success).toHaveBeenCalled());
        expect(downloadCalls(calls)).toHaveLength(1);
        expect(callsOf(calls, 'fetch_video_info')[0].args).toEqual({ videoUrl: VALID_URL });
    });

    it('should show a toast and skip the backend when the deep link is not a YouTube URL', async () => {
        const calls = installIpc({ fetch_video_info: videoInfoHandler });
        render(<Page />);
        await waitFor(() => expect(callsOf(calls, 'take_pending_deep_link')).toHaveLength(1));

        await act(async () => { await emit(DEEP_LINK_EVENT, 'https://example.com/x'); });

        await waitFor(() => expect(toast.error).toHaveBeenCalledWith('O link recebido não é um vídeo do YouTube válido.'));
        expect(callsOf(calls, 'fetch_video_info')).toHaveLength(0);
    });

    it('should report a backend error from an automatic download and keep the app usable', async () => {
        installIpc({
            take_pending_deep_link: () => VALID_URL,
            fetch_video_info: () => Promise.reject('VideoNotFound'),
        });

        render(<Page />);

        await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Vídeo não encontrado. Verifique se o link está correto.'));
        expect(screen.getByText('Analisar vídeo')).toBeEnabled();
    });
});
