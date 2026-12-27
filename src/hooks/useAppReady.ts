'use client';

import { useEffect } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { captureError } from '@/components/internal/observability-provider';

const SET_COMPLETE_COMMAND = 'set_complete';
const FRONTEND_TASK = 'frontend';

export function useAppReady(): void {
    useEffect(() => {
        const signalFrontendReady = async () => {
            try {
                await invoke(SET_COMPLETE_COMMAND, { task: FRONTEND_TASK });
            } catch (error) {
                const failure = error instanceof Error ? error : new Error(String(error));
                console.error('Failed to signal frontend ready', { error: failure.message });
                captureError(failure);
            }
        };
        void signalFrontendReady();
    }, []);
}
