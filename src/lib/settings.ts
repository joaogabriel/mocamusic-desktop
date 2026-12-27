import {downloadDir} from '@tauri-apps/api/path';

export const DOWNLOAD_FOLDER_STORAGE_KEY = 'mocamusic.settings.downloadFolder';

export function getSavedDownloadFolder(): string | null {
    try {
        const savedFolder = window.localStorage.getItem(DOWNLOAD_FOLDER_STORAGE_KEY);
        if (typeof savedFolder !== 'string') return null;
        return savedFolder.trim() === '' ? null : savedFolder;
    } catch {
        return null;
    }
}

export function saveDownloadFolder(folder: string): void {
    if (folder.trim() === '') {
        clearDownloadFolder();
        return;
    }
    window.localStorage.setItem(DOWNLOAD_FOLDER_STORAGE_KEY, folder);
}

export function clearDownloadFolder(): void {
    window.localStorage.removeItem(DOWNLOAD_FOLDER_STORAGE_KEY);
}

export async function getDefaultDownloadFolder(): Promise<string> {
    return downloadDir();
}

export async function getDownloadFolder(): Promise<string> {
    return getSavedDownloadFolder() ?? getDefaultDownloadFolder();
}
