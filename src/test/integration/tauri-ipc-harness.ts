import { clearMocks, mockIPC } from '@tauri-apps/api/mocks';

export type IpcHandler = (args: Record<string, unknown>) => unknown | Promise<unknown>;
export type IpcHandlers = Record<string, IpcHandler>;

export interface IpcCall {
    command: string;
    args: Record<string, unknown>;
}

const DOWNLOAD_DIR = '/home/test/Downloads';
const NOOP_PLUGIN_PREFIX = 'plugin:event|';

const defaultHandlers: IpcHandlers = {
    take_pending_deep_link: () => null,
    'plugin:path|resolve_directory': () => DOWNLOAD_DIR,
    'plugin:deep-link|get_current': () => null,
    get_log_path: () => '/logs/download.log',
    show_in_folder: () => undefined,
    set_complete: () => undefined,
};

export const TEST_DOWNLOAD_DIR = DOWNLOAD_DIR;

// Replaces the Rust backend with scripted handlers; every call goes through the real `invoke` path.
export function installIpc(handlers: IpcHandlers = {}): IpcCall[] {
    const calls: IpcCall[] = [];
    const merged: IpcHandlers = { ...defaultHandlers, ...handlers };
    mockIPC(
        async (command, payload) => {
            if (command.startsWith(NOOP_PLUGIN_PREFIX)) return undefined;
            const args = (payload ?? {}) as Record<string, unknown>;
            calls.push({ command, args });
            const handler = merged[command];
            if (!handler) throw new Error(`Unmocked IPC command: ${command}`);
            return handler(args);
        },
        { shouldMockEvents: true },
    );
    return calls;
}

export function resetIpc(): void {
    clearMocks();
}

export function callsOf(calls: IpcCall[], command: string): IpcCall[] {
    return calls.filter((call) => call.command === command);
}
