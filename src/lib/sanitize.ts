const DEFAULT_MUSIC_EXTENSION = '.mp3';
const FALLBACK_MUSIC_NAME = 'Moca Music';
const MAX_MUSIC_NAME_LENGTH = 100;
const INVALID_FILE_NAME_CHARS = /[<>:"/\\|?*\u0000-\u001f\u007f]/g;
const LEADING_DOTS_OR_SPACES = /^[.\s]+/;
const TRAILING_DOTS_OR_SPACES = /[.\s]+$/;
const WHITESPACE_RUNS = /\s+/g;

export function sanitizeMusicName(musicName: string): string {
    const cleanName = Array.from(
        musicName
            .replace(INVALID_FILE_NAME_CHARS, ' ')
            .replace(WHITESPACE_RUNS, ' ')
            .replace(LEADING_DOTS_OR_SPACES, '')
    )
        .slice(0, MAX_MUSIC_NAME_LENGTH)
        .join('')
        .replace(TRAILING_DOTS_OR_SPACES, '');
    return `${cleanName || FALLBACK_MUSIC_NAME}${DEFAULT_MUSIC_EXTENSION}`;
}
