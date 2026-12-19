import { sanitizeMusicName } from '@/lib/sanitize';

describe('sanitizeMusicName', () => {
    it('returns the fallback name for empty input', () => {
        expect(sanitizeMusicName('')).toBe('Moca Music.mp3');
    });

    it('appends .mp3 extension', () => {
        expect(sanitizeMusicName('song')).toBe('song.mp3');
    });

    it('keeps the original casing', () => {
        expect(sanitizeMusicName('AC DC Back In Black')).toBe('AC DC Back In Black.mp3');
    });

    it('keeps numbers in the title', () => {
        expect(sanitizeMusicName('99 Luftballons')).toBe('99 Luftballons.mp3');
    });

    it('preserves accented characters', () => {
        expect(sanitizeMusicName('música brasileira')).toBe('música brasileira.mp3');
    });

    it('preserves Japanese titles', () => {
        expect(sanitizeMusicName('残酷な天使のテーゼ')).toBe('残酷な天使のテーゼ.mp3');
    });

    it('preserves Cyrillic titles', () => {
        expect(sanitizeMusicName('Группа крови')).toBe('Группа крови.mp3');
    });

    it('replaces characters invalid in file names with spaces', () => {
        expect(sanitizeMusicName('AC/DC: Why? <live> "x" | y*')).toBe('AC DC Why live x y.mp3');
    });

    it('removes control characters', () => {
        expect(sanitizeMusicName('a\u0000b\nc')).toBe('a b c.mp3');
    });

    it('collapses multiple consecutive spaces', () => {
        expect(sanitizeMusicName('hello   world')).toBe('hello world.mp3');
    });

    it('removes leading dots so the file is not hidden or a relative path', () => {
        expect(sanitizeMusicName('../..song')).toBe('song.mp3');
    });

    it('removes trailing dots and spaces', () => {
        expect(sanitizeMusicName('song... ')).toBe('song.mp3');
    });

    it('limits the name length before the extension', () => {
        const result = sanitizeMusicName('a'.repeat(300));
        expect(result).toBe(`${'a'.repeat(100)}.mp3`);
    });

    it('does not split surrogate pairs when truncating', () => {
        const result = sanitizeMusicName('😀'.repeat(150));
        expect(result).toBe(`${'😀'.repeat(100)}.mp3`);
    });

    it('returns the fallback name when only invalid characters remain', () => {
        expect(sanitizeMusicName('???///')).toBe('Moca Music.mp3');
    });
});
