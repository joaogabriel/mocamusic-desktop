"use client"

import { invoke } from '@tauri-apps/api/core';
import DownloadAudioRequest from "@/app/domain/model/DownloadAudioRequest";
import DownloadAudioResponse from "@/app/domain/model/DownloadAudioResponse";
import FileAlreadyExistsError from "@/app/domain/model/FileAlreadyExistsError";

const FILE_ALREADY_EXISTS_CODE = 'FILE_ALREADY_EXISTS:';

export default class DownloadAudio {

    public async execute(request: DownloadAudioRequest): Promise<DownloadAudioResponse> {
        const { videoUrl, outputPath, fileName } = request;
        const videoId = this.getYouTubeVideoId(videoUrl);
        try {
            const filePath = await invoke<string>('download_audio_as_mp3', { videoId, outputPath, fileName });
            console.log(filePath);
            return new DownloadAudioResponse(videoUrl, filePath);
        } catch (error) {
            const rawMessage = typeof error === 'string' ? error : (error instanceof Error ? error.message : String(error));
            console.error('Erro ao baixar o áudio:', rawMessage);
            if (rawMessage.startsWith(FILE_ALREADY_EXISTS_CODE)) {
                throw new FileAlreadyExistsError(rawMessage.slice(FILE_ALREADY_EXISTS_CODE.length));
            }
            throw new Error(rawMessage);
        }
    }

    private getYouTubeVideoId(url: string): string | null {
        const regex = /(?:https?:\/\/)?(?:www\.)?(?:youtube\.com\/(?:[^\/]+\/.+\/|(?:v|e(?:mbed)?)\/|.*[?&]v=)|youtu\.be\/)([^"&?\/ ]{11})/i;
        const matches = url.match(regex);
        return (matches && matches[1]) ? matches[1] : null;
    }

}
