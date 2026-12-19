const YOUTUBE_VIDEO_ID_PATTERN = /^[A-Za-z0-9_-]{11}$/;
const YOUTUBE_HOSTS = ['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com'];
const SHORT_LINK_HOST = 'youtu.be';
const VIDEO_PATH_PREFIXES = ['shorts', 'embed', 'live', 'v'];
const SCHEME_PATTERN = /^[a-z][a-z0-9+.-]*:\/\//i;
const ALLOWED_PROTOCOLS = ['http:', 'https:'];

function parseUrl(rawUrl: string): URL | null {
    const trimmedUrl = rawUrl.trim();
    const urlWithScheme = SCHEME_PATTERN.test(trimmedUrl) ? trimmedUrl : `https://${trimmedUrl}`;
    try {
        return new URL(urlWithScheme);
    } catch {
        return null;
    }
}

function findVideoIdCandidate(url: URL): string | null {
    const [firstSegment, secondSegment] = url.pathname.split('/').filter(segment => segment.length > 0);
    if (url.hostname === SHORT_LINK_HOST) return firstSegment ?? null;
    if (!YOUTUBE_HOSTS.includes(url.hostname)) return null;
    if (firstSegment === 'watch') return url.searchParams.get('v');
    if (VIDEO_PATH_PREFIXES.includes(firstSegment)) return secondSegment ?? null;
    return null;
}

export function extractYouTubeVideoId(rawUrl: string): string | null {
    const url = parseUrl(rawUrl);
    if (!url || !ALLOWED_PROTOCOLS.includes(url.protocol)) return null;
    const candidate = findVideoIdCandidate(url);
    if (!candidate || !YOUTUBE_VIDEO_ID_PATTERN.test(candidate)) return null;
    return candidate;
}

export function isYouTubeUrl(rawUrl: string): boolean {
    return extractYouTubeVideoId(rawUrl) !== null;
}

export function buildCanonicalYouTubeUrl(videoId: string): string {
    return `https://www.youtube.com/watch?v=${videoId}`;
}
