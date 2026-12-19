import '@testing-library/jest-dom';
import {render, screen, fireEvent, waitFor} from '@testing-library/react';
import {open} from '@tauri-apps/plugin-dialog';
import SettingsDialog from '@/components/internal/settings-dialog';
import {DOWNLOAD_FOLDER_STORAGE_KEY} from '@/lib/settings';
import {captureError} from '@/components/internal/observability-provider';

jest.mock('@tauri-apps/plugin-dialog', () => ({
    open: jest.fn(),
}));

jest.mock('@tauri-apps/api/path', () => ({
    downloadDir: jest.fn().mockResolvedValue('/Users/test/Downloads'),
}));

jest.mock('@/components/internal/observability-provider', () => ({
    captureError: jest.fn(),
}));

jest.mock('sonner', () => ({
    toast: {error: jest.fn()},
}));

const mockOpen = open as jest.MockedFunction<typeof open>;
const {toast} = jest.requireMock('sonner') as {toast: {error: jest.Mock}};
const DEFAULT_FOLDER = '/Users/test/Downloads';
const CUSTOM_FOLDER = '/Users/test/Music';

async function openDialog() {
    fireEvent.click(screen.getByLabelText('Configurações'));
    await screen.findByText('Pasta de destino');
}

describe('SettingsDialog', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        window.localStorage.clear();
    });

    it('should render only the trigger while closed', () => {
        render(<SettingsDialog />);

        expect(screen.getByLabelText('Configurações')).toBeInTheDocument();
        expect(screen.queryByText('Pasta de destino')).not.toBeInTheDocument();
    });

    it('should show the default downloads folder when nothing is saved', async () => {
        render(<SettingsDialog />);

        await openDialog();

        await waitFor(() => expect(screen.getByTestId('download-folder')).toHaveTextContent(DEFAULT_FOLDER));
        expect(screen.getByText('Restaurar padrão')).toBeDisabled();
    });

    it('should show the saved folder when one exists', async () => {
        window.localStorage.setItem(DOWNLOAD_FOLDER_STORAGE_KEY, CUSTOM_FOLDER);
        render(<SettingsDialog />);

        await openDialog();

        await waitFor(() => expect(screen.getByTestId('download-folder')).toHaveTextContent(CUSTOM_FOLDER));
        expect(screen.getByText('Restaurar padrão')).toBeEnabled();
    });

    it('should save the folder chosen in the native picker', async () => {
        mockOpen.mockResolvedValue(CUSTOM_FOLDER);
        render(<SettingsDialog />);
        await openDialog();

        fireEvent.click(screen.getByText('Escolher pasta'));

        await waitFor(() => expect(screen.getByTestId('download-folder')).toHaveTextContent(CUSTOM_FOLDER));
        expect(mockOpen).toHaveBeenCalledWith(expect.objectContaining({directory: true}));
        expect(window.localStorage.getItem(DOWNLOAD_FOLDER_STORAGE_KEY)).toBe(CUSTOM_FOLDER);
    });

    it('should keep the current folder when the picker is cancelled', async () => {
        mockOpen.mockResolvedValue(null);
        render(<SettingsDialog />);
        await openDialog();

        fireEvent.click(screen.getByText('Escolher pasta'));

        await waitFor(() => expect(mockOpen).toHaveBeenCalled());
        expect(window.localStorage.getItem(DOWNLOAD_FOLDER_STORAGE_KEY)).toBeNull();
    });

    it('should restore the default folder', async () => {
        window.localStorage.setItem(DOWNLOAD_FOLDER_STORAGE_KEY, CUSTOM_FOLDER);
        render(<SettingsDialog />);
        await openDialog();
        await waitFor(() => expect(screen.getByText('Restaurar padrão')).toBeEnabled());

        fireEvent.click(screen.getByText('Restaurar padrão'));

        await waitFor(() => expect(screen.getByTestId('download-folder')).toHaveTextContent(DEFAULT_FOLDER));
        expect(window.localStorage.getItem(DOWNLOAD_FOLDER_STORAGE_KEY)).toBeNull();
    });

    it('should report an error when the picker fails', async () => {
        const error = new Error('dialog failed');
        mockOpen.mockRejectedValue(error);
        jest.spyOn(console, 'error').mockImplementation(() => {});
        render(<SettingsDialog />);
        await openDialog();

        fireEvent.click(screen.getByText('Escolher pasta'));

        await waitFor(() => expect(toast.error).toHaveBeenCalled());
        expect(captureError).toHaveBeenCalledWith(error);
    });
});
