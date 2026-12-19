import {downloadDir} from '@tauri-apps/api/path';
import {
    DOWNLOAD_FOLDER_STORAGE_KEY,
    clearDownloadFolder,
    getDownloadFolder,
    getSavedDownloadFolder,
    saveDownloadFolder,
} from '@/lib/settings';

jest.mock('@tauri-apps/api/path', () => ({
    downloadDir: jest.fn(),
}));

const mockDownloadDir = downloadDir as jest.MockedFunction<typeof downloadDir>;
const DEFAULT_FOLDER = '/Users/test/Downloads';
const CUSTOM_FOLDER = '/Users/test/Music';

describe('settings', () => {
    beforeEach(() => {
        window.localStorage.clear();
        jest.restoreAllMocks();
        mockDownloadDir.mockReset();
        mockDownloadDir.mockResolvedValue(DEFAULT_FOLDER);
    });

    it('should return the default downloads folder when nothing is saved', async () => {
        const folder = await getDownloadFolder();

        expect(folder).toBe(DEFAULT_FOLDER);
        expect(getSavedDownloadFolder()).toBeNull();
    });

    it('should return the saved folder after saving', async () => {
        saveDownloadFolder(CUSTOM_FOLDER);

        const folder = await getDownloadFolder();

        expect(folder).toBe(CUSTOM_FOLDER);
        expect(window.localStorage.getItem(DOWNLOAD_FOLDER_STORAGE_KEY)).toBe(CUSTOM_FOLDER);
        expect(mockDownloadDir).not.toHaveBeenCalled();
    });

    it('should fall back to the default when the stored value is blank', async () => {
        window.localStorage.setItem(DOWNLOAD_FOLDER_STORAGE_KEY, '   ');

        const folder = await getDownloadFolder();

        expect(folder).toBe(DEFAULT_FOLDER);
    });

    it('should not store a blank folder', () => {
        saveDownloadFolder(CUSTOM_FOLDER);

        saveDownloadFolder('  ');

        expect(getSavedDownloadFolder()).toBeNull();
    });

    it('should restore the default after clearing the saved folder', async () => {
        saveDownloadFolder(CUSTOM_FOLDER);

        clearDownloadFolder();

        expect(getSavedDownloadFolder()).toBeNull();
        expect(await getDownloadFolder()).toBe(DEFAULT_FOLDER);
    });

    it('should fall back to the default when localStorage throws', async () => {
        jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
            throw new Error('storage unavailable');
        });

        const folder = await getDownloadFolder();

        expect(folder).toBe(DEFAULT_FOLDER);
    });
});
