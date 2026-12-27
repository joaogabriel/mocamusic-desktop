'use client';

import { useEffect, useRef } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { onOpenUrl } from '@tauri-apps/plugin-deep-link';
import { parseDeepLink } from '@/lib/deep-link';
import { captureError, logInfo } from '@/components/internal/observability-provider';

const TAKE_PENDING_DEEP_LINK_COMMAND = 'take_pending_deep_link';
const DEEP_LINK_DOWNLOAD_EVENT = 'deep-link://download';
// One OS delivery reaches the app through two channels almost at once; a later repeat is a new request.
const DUPLICATE_DELIVERY_WINDOW_MS = 2000;

interface ProcessedDeepLink {
    url: string;
    processedAt: number;
}

export interface UseDeepLinkParams {
    onDownloadRequested: (url: string) => void;
}

function reportDeepLinkError(context: string, error: unknown): void {
    console.error(`Deep link: ${context}`, error);
    if (error instanceof Error) captureError(error);
}

export function useDeepLink({ onDownloadRequested }: UseDeepLinkParams): void {
    const lastProcessedRef = useRef<ProcessedDeepLink | null>(null);

    useEffect(() => {
        const processUrl = (url: string) => {
            const processedAt = Date.now();
            const last = lastProcessedRef.current;
            if (last?.url === url && processedAt - last.processedAt < DUPLICATE_DELIVERY_WINDOW_MS) return;
            lastProcessedRef.current = { url, processedAt };
            logInfo('deep_link_received', { url });
            onDownloadRequested(url);
        };

        invoke<string | null>(TAKE_PENDING_DEEP_LINK_COMMAND).then((pendingUrl) => {
            if (pendingUrl) processUrl(pendingUrl);
        }).catch((error) => reportDeepLinkError('failed to read pending link', error));

        const unlistenEventPromise = listen<string>(DEEP_LINK_DOWNLOAD_EVENT, (event) => {
            processUrl(event.payload);
        });

        // The plugin's own `onOpenUrl` channel fires in parallel to the custom Rust event
        // (both stem from the same OS delivery); dedupe above collapses the duplicate.
        // Mitigates the "onOpenUrl re-disparar em remount" risk listed in techspec.md.
        const unlistenOpenUrlPromise = onOpenUrl((urls) => {
            urls.forEach((rawUrl) => {
                const payload = parseDeepLink(rawUrl);
                if (payload) processUrl(payload.url);
            });
        });

        return () => {
            unlistenEventPromise
                .then((unlisten) => unlisten())
                .catch((error) => reportDeepLinkError('failed to remove event listener', error));
            unlistenOpenUrlPromise
                .then((unlisten) => unlisten())
                .catch((error) => reportDeepLinkError('failed to remove open url listener', error));
        };
    }, [onDownloadRequested]);
}
