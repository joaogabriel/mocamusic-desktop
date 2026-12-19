"use client"

import {useState} from "react";
import {toast} from "sonner";
import {Folder, Settings} from "lucide-react";
import {open} from "@tauri-apps/plugin-dialog";
import {Button} from "@/components/ui/button";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from "@/components/ui/dialog";
import {captureError} from "@/components/internal/observability-provider";
import {clearDownloadFolder, getDownloadFolder, getSavedDownloadFolder, saveDownloadFolder} from "@/lib/settings";

const PICK_FOLDER_ERROR_MESSAGE = 'Não foi possível escolher a pasta. Tente novamente.';
const LOAD_FOLDER_ERROR_MESSAGE = 'Não foi possível carregar a pasta de destino.';

export default function SettingsDialog() {

    const [isOpen, setIsOpen] = useState(false);
    const [folder, setFolder] = useState('');
    const [isDefault, setIsDefault] = useState(true);

    async function loadFolder() {
        try {
            setIsDefault(getSavedDownloadFolder() === null);
            setFolder(await getDownloadFolder());
        } catch (error) {
            console.error('Falha ao carregar a pasta de destino:', error);
            if (error instanceof Error) captureError(error);
            toast.error(LOAD_FOLDER_ERROR_MESSAGE);
        }
    }

    async function handleOpenChange(nextOpen: boolean) {
        setIsOpen(nextOpen);
        if (nextOpen) await loadFolder();
    }

    async function pickFolder() {
        try {
            const selected = await open({directory: true, multiple: false, defaultPath: folder || undefined});
            if (typeof selected !== 'string') return;
            saveDownloadFolder(selected);
            setFolder(selected);
            setIsDefault(false);
        } catch (error) {
            console.error('Falha ao escolher a pasta:', error);
            if (error instanceof Error) captureError(error);
            toast.error(PICK_FOLDER_ERROR_MESSAGE);
        }
    }

    async function restoreDefault() {
        clearDownloadFolder();
        await loadFolder();
    }

    return (
        <Dialog open={isOpen} onOpenChange={handleOpenChange}>
            <DialogTrigger asChild>
                <button
                    aria-label="Configurações"
                    className="fixed right-4 top-4 rounded-full p-2 text-[#606060] transition-colors hover:bg-[#e5e5e5] hover:text-[#0f0f0f]"
                >
                    <Settings className="h-5 w-5" />
                </button>
            </DialogTrigger>
            <DialogContent className="max-w-md">
                <DialogHeader>
                    <DialogTitle>Configurações</DialogTitle>
                    <DialogDescription>
                        Escolha onde as músicas baixadas serão salvas.
                    </DialogDescription>
                </DialogHeader>

                <div className="space-y-2">
                    <p className="text-sm font-medium text-[#0f0f0f]">Pasta de destino</p>
                    <div className="flex items-center gap-2 rounded-md border border-[#e5e5e5] bg-[#f9f9f9] p-3">
                        <Folder className="h-4 w-4 shrink-0 text-[#606060]" />
                        <code data-testid="download-folder" className="flex-1 overflow-x-auto whitespace-nowrap text-xs text-[#0f0f0f]">
                            {folder}
                        </code>
                    </div>
                    {isDefault && <p className="text-xs text-[#606060]">Usando a pasta Downloads padrão.</p>}
                </div>

                <div className="flex gap-2">
                    <Button
                        type="button"
                        className="flex-1 border-0 bg-[#ff0000] text-white hover:bg-[#cc0000]"
                        onClick={pickFolder}
                    >
                        Escolher pasta
                    </Button>
                    <Button type="button" variant="outline" onClick={restoreDefault} disabled={isDefault}>
                        Restaurar padrão
                    </Button>
                </div>
            </DialogContent>
        </Dialog>
    );
}
