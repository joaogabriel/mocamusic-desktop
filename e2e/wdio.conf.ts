import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// Based on https://v2.tauri.app/develop/tests/webdriver/example/webdriverio/ (manual tauri-driver wiring).
const currentDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(currentDir, '..');
const executableSuffix = process.platform === 'win32' ? '.exe' : '';
const appBinaryPath = path.resolve(repoRoot, 'src-tauri', 'target', 'debug', `Moca Music${executableSuffix}`);
const tauriDriverPath = path.resolve(os.homedir(), '.cargo', 'bin', `tauri-driver${executableSuffix}`);
const SPEC_TIMEOUT_MS = 60_000;
const TAURI_DRIVER_PORT = 4444;

let tauriDriver: ChildProcess | undefined;
let isShuttingDown = false;

function closeTauriDriver(): void {
    isShuttingDown = true;
    tauriDriver?.kill();
}

function closeTauriDriverOnExit(): void {
    const cleanup = () => {
        try {
            closeTauriDriver();
        } finally {
            process.exit();
        }
    };
    process.on('exit', cleanup);
    process.on('SIGINT', cleanup);
    process.on('SIGTERM', cleanup);
    process.on('SIGHUP', cleanup);
    process.on('SIGBREAK', cleanup);
}

export const config: WebdriverIO.Config = {
    hostname: '127.0.0.1',
    port: TAURI_DRIVER_PORT,
    specs: ['./specs/**/*.e2e.ts'],
    maxInstances: 1,
    capabilities: [
        {
            maxInstances: 1,
            'tauri:options': { application: appBinaryPath },
        } as WebdriverIO.Capabilities,
    ],
    reporters: ['spec'],
    framework: 'mocha',
    mochaOpts: { ui: 'bdd', timeout: SPEC_TIMEOUT_MS },

    // The binary must exist before any session starts. CI builds it in a previous step and sets E2E_SKIP_BUILD=1.
    onPrepare: () => {
        if (process.env.E2E_SKIP_BUILD === '1') return;
        const build = spawnSync('pnpm', ['tauri', 'build', '--debug', '--no-bundle'], {
            cwd: repoRoot,
            stdio: 'inherit',
            shell: true,
        });
        if (build.status !== 0) throw new Error('tauri build failed; cannot run the E2E suite');
    },

    beforeSession: () => {
        tauriDriver = spawn(tauriDriverPath, [], { stdio: [null, process.stdout, process.stderr] });
        tauriDriver.on('error', (error) => {
            console.error('tauri-driver error:', error);
            process.exit(1);
        });
        tauriDriver.on('exit', (code) => {
            if (isShuttingDown) return;
            console.error('tauri-driver exited with code:', code);
            process.exit(1);
        });
    },

    afterSession: () => closeTauriDriver(),
};

closeTauriDriverOnExit();
