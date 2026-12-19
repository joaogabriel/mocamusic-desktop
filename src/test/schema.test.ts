import { downloadVideoSchema } from '@/lib/schema';
import { extractYouTubeVideoId, isYouTubeUrl } from '@/lib/youtube';

describe('extractYouTubeVideoId', () => {
    const VIDEO_ID = 'dQw4w9WgXcQ';

    it.each([
        ['watch url', `https://www.youtube.com/watch?v=${VIDEO_ID}`],
        ['watch url with extra params', `https://www.youtube.com/watch?list=abc&v=${VIDEO_ID}&t=10`],
        ['youtu.be short url', `https://youtu.be/${VIDEO_ID}`],
        ['url without scheme', `www.youtube.com/watch?v=${VIDEO_ID}`],
        ['music.youtube.com', `https://music.youtube.com/watch?v=${VIDEO_ID}`],
        ['m.youtube.com', `https://m.youtube.com/watch?v=${VIDEO_ID}`],
        ['youtube.com without www', `https://youtube.com/watch?v=${VIDEO_ID}`],
        ['shorts', `https://www.youtube.com/shorts/${VIDEO_ID}`],
        ['embed', `https://www.youtube.com/embed/${VIDEO_ID}`],
        ['live', `https://www.youtube.com/live/${VIDEO_ID}`],
    ])('extracts the id from %s', (_label, url) => {
        expect(extractYouTubeVideoId(url)).toBe(VIDEO_ID);
    });

    it.each([
        ['google.com', 'https://www.google.com'],
        ['random string', 'not a url'],
        ['lookalike host', `https://youtube.com.evil.com/watch?v=${VIDEO_ID}`],
        ['host as subdomain of another site', `https://evil.com/youtube.com/watch?v=${VIDEO_ID}`],
        ['non-http scheme', `ftp://www.youtube.com/watch?v=${VIDEO_ID}`],
        ['id with wrong length', 'https://www.youtube.com/watch?v=short'],
        ['id with invalid characters', 'https://www.youtube.com/watch?v=dQw4w9WgX;Q'],
        ['channel page', 'https://www.youtube.com/@channel'],
        ['empty string', ''],
    ])('returns null for %s', (_label, url) => {
        expect(extractYouTubeVideoId(url)).toBeNull();
    });

    it('isYouTubeUrl mirrors extractYouTubeVideoId', () => {
        expect(isYouTubeUrl(`https://youtu.be/${VIDEO_ID}`)).toBe(true);
        expect(isYouTubeUrl('https://www.google.com')).toBe(false);
    });
});

describe('downloadVideoSchema', () => {
    it('accepts valid YouTube URL', () => {
        const result = downloadVideoSchema.safeParse({
            url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
            musicName: '',
        });
        expect(result.success).toBe(true);
    });

    it('accepts youtu.be short URL', () => {
        const result = downloadVideoSchema.safeParse({
            url: 'https://youtu.be/dQw4w9WgXcQ',
            musicName: '',
        });
        expect(result.success).toBe(true);
    });

    it('rejects non-YouTube URL', () => {
        const result = downloadVideoSchema.safeParse({
            url: 'https://www.google.com',
            musicName: '',
        });
        expect(result.success).toBe(false);
        if (!result.success) {
            const messages = result.error.issues.map(i => i.message).join(' ');
            expect(messages).toMatch(/YouTube/);
        }
    });

    it('rejects invalid URL format', () => {
        const result = downloadVideoSchema.safeParse({
            url: 'not-a-valid-url',
            musicName: '',
        });
        expect(result.success).toBe(false);
    });

    it('rejects string shorter than 3 characters', () => {
        const result = downloadVideoSchema.safeParse({
            url: 'ab',
            musicName: '',
        });
        expect(result.success).toBe(false);
        if (!result.success) {
            const messages = result.error.issues.map(i => i.message).join(' ');
            expect(messages).toMatch(/pequena/);
        }
    });

    it('accepts any musicName string', () => {
        const result = downloadVideoSchema.safeParse({
            url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
            musicName: 'Never Gonna Give You Up',
        });
        expect(result.success).toBe(true);
    });
});

describe('downloadVideoSchema – extra hosts', () => {
    it.each([
        'https://music.youtube.com/watch?v=dQw4w9WgXcQ',
        'https://m.youtube.com/watch?v=dQw4w9WgXcQ',
        'https://www.youtube.com/shorts/dQw4w9WgXcQ',
    ])('accepts %s', (url) => {
        expect(downloadVideoSchema.safeParse({ url, musicName: '' }).success).toBe(true);
    });
});
