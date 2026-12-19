import { renderHook, waitFor } from '@testing-library/react';
import { invoke } from '@tauri-apps/api/core';
import { useAppReady } from '@/hooks/useAppReady';
import { captureError } from '@/components/internal/observability-provider';

jest.mock('@tauri-apps/api/core', () => ({
    invoke: jest.fn(),
}));

jest.mock('@/components/internal/observability-provider', () => ({
    captureError: jest.fn(),
}));

const mockInvoke = invoke as jest.MockedFunction<typeof invoke>;
const mockCaptureError = captureError as jest.MockedFunction<typeof captureError>;

describe('useAppReady', () => {
    let consoleErrorSpy: jest.SpyInstance;

    beforeEach(() => {
        jest.clearAllMocks();
        consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    });

    afterEach(() => {
        consoleErrorSpy.mockRestore();
    });

    it('should signal the frontend task as complete on mount', async () => {
        mockInvoke.mockResolvedValue(undefined);

        renderHook(() => useAppReady());

        await waitFor(() => expect(mockInvoke).toHaveBeenCalledTimes(1));
        expect(mockInvoke).toHaveBeenCalledWith('set_complete', { task: 'frontend' });
        expect(mockCaptureError).not.toHaveBeenCalled();
    });

    it('should not signal again when the component re-renders', async () => {
        mockInvoke.mockResolvedValue(undefined);

        const { rerender } = renderHook(() => useAppReady());
        rerender();

        await waitFor(() => expect(mockInvoke).toHaveBeenCalledTimes(1));
    });

    it('should capture and log the error when invoke rejects with an Error', async () => {
        const failure = new Error('no tauri runtime');
        mockInvoke.mockRejectedValue(failure);

        renderHook(() => useAppReady());

        await waitFor(() => expect(mockCaptureError).toHaveBeenCalledWith(failure));
        expect(consoleErrorSpy).toHaveBeenCalledWith('Failed to signal frontend ready', {
            error: 'no tauri runtime',
        });
    });

    it('should wrap non-Error rejections before capturing them', async () => {
        mockInvoke.mockRejectedValue('unknown setup task: x');

        renderHook(() => useAppReady());

        await waitFor(() => expect(mockCaptureError).toHaveBeenCalledTimes(1));
        const captured = mockCaptureError.mock.calls[0][0];
        expect(captured).toBeInstanceOf(Error);
        expect(captured.message).toBe('unknown setup task: x');
    });
});
