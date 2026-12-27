export default class DownloadAudioResponse {
    readonly videoUrl: string;
    readonly filePath: string;

    constructor(videoUrl: string, filePath: string) {
        this.videoUrl = videoUrl;
        this.filePath = filePath;
    }

}
