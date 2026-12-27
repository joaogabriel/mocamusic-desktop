import '@testing-library/jest-dom';
import {render, screen, fireEvent, waitFor} from '@testing-library/react';
import {invoke} from '@tauri-apps/api/core';
import Page from '@/app/page';
import GetVideoInfo from '@/app/usecase/GetVideoInfo';
import DownloadAudio from '@/app/usecase/DownloadAudio';
import VideoInfoResponse from '@/app/domain/model/VideoInfoResponse';
import DownloadAudioResponse from '@/app/domain/model/DownloadAudioResponse';
import {DOWNLOAD_FOLDER_STORAGE_KEY} from '@/lib/settings';

jest.mock('@tauri-apps/api/core', () => ({invoke: jest.fn()}));
jest.mock('@tauri-apps/api/path', () => ({downloadDir: jest.fn().mockResolvedValue('/Users/test/Downloads')}));
jest.mock('@tauri-apps/api/app', () => ({getVersion: jest.fn().mockResolvedValue('0.1.0')}));
jest.mock('@tauri-apps/api/event', () => ({listen: jest.fn().mockResolvedValue(jest.fn())}));
jest.mock('@tauri-apps/plugin-deep-link', () => ({onOpenUrl: jest.fn().mockResolvedValue(jest.fn())}));
jest.mock('@tauri-apps/plugin-clipboard-manager', () => ({writeText: jest.fn()}));
jest.mock('@tauri-apps/plugin-dialog', () => ({open: jest.fn()}));
jest.mock('@/components/internal/observability-provider', () => ({
    captureError: jest.fn(),
    logInfo: jest.fn(),
    countMetric: jest.fn(),
}));
jest.mock('@/app/usecase/GetVideoInfo');
jest.mock('@/app/usecase/DownloadAudio');
jest.mock('sonner', () => ({
    toast: {success: jest.fn(), error: jest.fn()},
    Toaster: () => null,
}));

const MockedGetVideoInfo = GetVideoInfo as jest.MockedClass<typeof GetVideoInfo>;
const MockedDownloadAudio = DownloadAudio as jest.MockedClass<typeof DownloadAudio>;
const mockInvoke = invoke as jest.MockedFunction<typeof invoke>;
const VALID_URL = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';
const CUSTOM_FOLDER = '/Users/test/Music';

async function runDownload() {
    fireEvent.change(screen.getByPlaceholderText('https://youtube.com/watch?v=...'), {target: {value: VALID_URL}});
    fireEvent.click(screen.getByText('Analisar vídeo'));
    await waitFor(() => expect(screen.getByRole('button', {name: 'Baixar música'})).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', {name: 'Baixar música'}));
}

describe('Page – download folder', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        window.localStorage.clear();
        mockInvoke.mockResolvedValue(null);
        MockedGetVideoInfo.prototype.execute = jest.fn().mockResolvedValue(new VideoInfoResponse('Some Song', 'Artist'));
        MockedDownloadAudio.prototype.execute = jest.fn().mockResolvedValue(new DownloadAudioResponse(VALID_URL, '/x/song.mp3'));
    });

    it('should download to the saved folder when one is configured', async () => {
        window.localStorage.setItem(DOWNLOAD_FOLDER_STORAGE_KEY, CUSTOM_FOLDER);
        render(<Page />);

        await runDownload();

        await waitFor(() => {
            expect(MockedDownloadAudio.prototype.execute).toHaveBeenCalledWith(
                expect.objectContaining({outputPath: CUSTOM_FOLDER})
            );
        });
    });

    it('should download to the default Downloads folder when nothing is saved', async () => {
        render(<Page />);

        await runDownload();

        await waitFor(() => {
            expect(MockedDownloadAudio.prototype.execute).toHaveBeenCalledWith(
                expect.objectContaining({outputPath: '/Users/test/Downloads'})
            );
        });
    });

    it('should show the settings button on the main screen', () => {
        render(<Page />);

        expect(screen.getByLabelText('Configurações')).toBeInTheDocument();
    });
});
