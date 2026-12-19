// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod observability;
mod splash;

use rusty_ytdl::{Video, VideoError};
use serde::Serialize;
use std::fmt;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::Mutex;
use tauri::{Emitter, Manager};
use tauri_plugin_deep_link::DeepLinkExt;
use tauri_plugin_shell::ShellExt;
use splash::{SetupState, SetupTask, SPLASH_MAX_WAIT, SPLASH_WINDOW_LABEL};

#[derive(Serialize)]
struct VideoInfo {
    title: String,
    author: String,
    message: String,
}

#[derive(Debug, Serialize)]
enum VideoInfoError {
    VideoNotFound,
    VideoPrivate,
    NetworkError,
    UnknownError(String),
}

impl fmt::Display for VideoInfoError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            VideoInfoError::VideoNotFound => write!(f, "Video not found"),
            VideoInfoError::VideoPrivate => write!(f, "Video is private"),
            VideoInfoError::NetworkError => write!(f, "Network error occurred"),
            VideoInfoError::UnknownError(msg) => write!(f, "An unknown error occurred: {}", msg),
        }
    }
}

impl std::error::Error for VideoInfoError {}

#[derive(Debug, Serialize)]
#[serde(transparent)]
struct DownloadError(String);

impl fmt::Display for DownloadError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}", self.0)
    }
}

impl std::error::Error for DownloadError {}

const MAX_LOG_SIZE_BYTES: u64 = 1024 * 1024;
const ROTATED_LOG_EXTENSION: &str = "log.old";
const GENERIC_DOWNLOAD_ERROR_MESSAGE: &str = "Não foi possível baixar o áudio. Consulte o log para mais detalhes.";
const MP3_EXTENSION: &str = ".mp3";
const STAGING_DIR_PREFIX: &str = ".mocamusic-";
const STAGING_FILE_STEM: &str = "download";
const FILE_ALREADY_EXISTS_CODE: &str = "FILE_ALREADY_EXISTS:";
const INVALID_CHAR_REPLACEMENT: char = '#';
const YOUTUBE_VIDEO_ID_LENGTH: usize = 11;
const WINDOWS_RESERVED_CHARS: &[char] = &['<', '>', ':', '"', '\\', '|', '?', '*'];

#[derive(Debug)]
enum DestinationError {
    AlreadyExists,
    Io(std::io::Error),
}

const DEEP_LINK_SCHEME_PREFIX: &str = "mocamusic://";
const DEEP_LINK_ACTION: &str = "download";
const DEEP_LINK_URL_PARAM: &str = "url";

fn decode_percent_encoded(input: &str) -> Option<String> {
    let bytes = input.as_bytes();
    let mut decoded = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        match bytes[i] {
            b'%' => {
                if i + 3 > bytes.len() {
                    return None;
                }
                let hex = std::str::from_utf8(&bytes[i + 1..i + 3]).ok()?;
                decoded.push(u8::from_str_radix(hex, 16).ok()?);
                i += 3;
            }
            b'+' => {
                decoded.push(b' ');
                i += 1;
            }
            byte => {
                decoded.push(byte);
                i += 1;
            }
        }
    }
    String::from_utf8(decoded).ok()
}

fn parse_deep_link_payload(uri: &str) -> Option<String> {
    let rest = uri.strip_prefix(DEEP_LINK_SCHEME_PREFIX)?;
    let (action, query) = rest.split_once('?').unwrap_or((rest, ""));
    if action != DEEP_LINK_ACTION {
        return None;
    }

    query.split('&').find_map(|pair| {
        let (key, value) = pair.split_once('=')?;
        if key != DEEP_LINK_URL_PARAM || value.is_empty() {
            return None;
        }
        decode_percent_encoded(value)
    })
}

const DEEP_LINK_DOWNLOAD_EVENT: &str = "deep-link://download";
const MAIN_WINDOW_LABEL: &str = "main";

struct DeepLinkState(Mutex<Option<String>>);

fn focus_main_window(app: &tauri::AppHandle) {
    if !is_setup_revealed(app) {
        if let Some(splash) = app.get_webview_window(SPLASH_WINDOW_LABEL) {
            let _ = splash.set_focus();
        }
        return;
    }
    let Some(window) = app.get_webview_window(MAIN_WINDOW_LABEL) else {
        return;
    };
    let _ = window.show();
    let _ = window.unminimize();
    let _ = window.set_focus();
}

fn store_pending_deep_link(app: &tauri::AppHandle, payload: String) {
    let Some(state) = app.try_state::<DeepLinkState>() else {
        return;
    };
    *state.0.lock().unwrap() = Some(payload);
}

fn parse_deep_link_or_log(app: &tauri::AppHandle, raw_url: &str) -> Option<String> {
    let payload = parse_deep_link_payload(raw_url);
    if payload.is_none() {
        append_to_log(app, &format!("[debug] deep link parse failed: {}", raw_url));
    }
    payload
}

#[derive(Debug)]
struct SetupError(String);

impl fmt::Display for SetupError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}", self.0)
    }
}

impl std::error::Error for SetupError {}

fn is_setup_revealed(app: &tauri::AppHandle) -> bool {
    let Some(state) = app.try_state::<SetupState>() else {
        return true;
    };
    state.flags.lock().unwrap().is_revealed()
}

fn reveal_main_window(app: &tauri::AppHandle) {
    let Some(state) = app.try_state::<SetupState>() else {
        return;
    };
    if !state.flags.lock().unwrap().claim_reveal() {
        return;
    }
    if let Some(splash) = app.get_webview_window(SPLASH_WINDOW_LABEL) {
        let _ = splash.close();
    }
    focus_main_window(app);
}

fn reveal_main_window_after(app: &tauri::AppHandle, delay: std::time::Duration) {
    let app = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(delay);
        reveal_main_window(&app);
    });
}

fn reveal_main_window_on_timeout(app: &tauri::AppHandle) {
    let app = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(SPLASH_MAX_WAIT);
        if is_setup_revealed(&app) {
            return;
        }
        let message = "setup timed out; showing main window anyway";
        append_to_log(&app, message);
        observability::capture_error(&SetupError(message.to_string()));
        reveal_main_window(&app);
    });
}

fn mark_setup_task_complete(app: &tauri::AppHandle, task: SetupTask) {
    let Some(state) = app.try_state::<SetupState>() else {
        return;
    };
    let ready = state.flags.lock().unwrap().complete(task);
    if ready {
        reveal_main_window_after(app, splash::remaining_min_display(state.started_at.elapsed()));
    }
}

#[tauri::command]
fn set_complete(app: tauri::AppHandle, task: String) -> Result<(), String> {
    let Some(parsed) = SetupTask::parse(&task) else {
        let message = format!("unknown setup task: {}", task);
        append_to_log(&app, &message);
        observability::capture_error(&SetupError(message.clone()));
        return Err(message);
    };
    mark_setup_task_complete(&app, parsed);
    Ok(())
}

#[tauri::command]
fn take_pending_deep_link(state: tauri::State<DeepLinkState>) -> Option<String> {
    state.0.lock().unwrap().take()
}

fn classify_video_error(error: &VideoError) -> VideoInfoError {
    match error {
        VideoError::VideoNotFound | VideoError::VideoSourceNotFound => VideoInfoError::VideoNotFound,
        VideoError::VideoIsPrivate => VideoInfoError::VideoPrivate,
        VideoError::Reqwest(_) | VideoError::ReqwestMiddleware(_) => VideoInfoError::NetworkError,
        other => VideoInfoError::UnknownError(other.to_string()),
    }
}

// Only unexpected failures go to Sentry; not-found, private and offline are expected conditions.
fn report_video_info_error(app: &tauri::AppHandle, error: VideoInfoError) -> VideoInfoError {
    append_to_log(app, &format!("fetch_video_info failed: {}", error));
    if matches!(error, VideoInfoError::UnknownError(_)) {
        observability::capture_error(&error);
    }
    error
}

#[tauri::command]
async fn fetch_video_info(app: tauri::AppHandle, video_url: String) -> Result<VideoInfo, VideoInfoError> {
    let video = Video::new(video_url)
        .map_err(|e| report_video_info_error(&app, classify_video_error(&e)))?;

    let video_info = video
        .get_info()
        .await
        .map_err(|e| report_video_info_error(&app, classify_video_error(&e)))?;

    let author = video_info
        .video_details
        .author
        .map(|a| a.name)
        .unwrap_or_default();

    Ok(VideoInfo {
        title: video_info.video_details.title,
        author,
        message: "".to_string(),
    })
}

fn build_youtube_url(video_id: &str) -> String {
    format!("https://www.youtube.com/watch?v={}", video_id)
}

fn validate_video_id(video_id: &str) -> Result<(), String> {
    let is_valid = video_id.len() == YOUTUBE_VIDEO_ID_LENGTH
        && video_id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_');
    if is_valid {
        Ok(())
    } else {
        Err("ID de vídeo inválido.".to_string())
    }
}

fn validate_output_path(output_path: &str) -> Result<(), String> {
    if Path::new(output_path).is_absolute() {
        Ok(())
    } else {
        Err("A pasta de destino deve ser um caminho absoluto.".to_string())
    }
}

fn build_output_file(output_path: &str, file_name: &str) -> PathBuf {
    PathBuf::from(output_path).join(file_name)
}

// yt-dlp used to sanitize the name itself; now that Rust names the final file, it has to.
fn normalize_file_name(file_name: &str, is_windows: bool) -> String {
    let mut name: String = file_name
        .chars()
        .map(|c| {
            let is_reserved = is_windows && (c.is_control() || WINDOWS_RESERVED_CHARS.contains(&c));
            if c == '/' || is_reserved {
                INVALID_CHAR_REPLACEMENT
            } else {
                c
            }
        })
        .collect();
    if !name.to_lowercase().ends_with(MP3_EXTENSION) {
        name.push_str(MP3_EXTENSION);
    }
    name
}

fn classify_yt_dlp_failure(stderr: &str) -> &'static str {
    let lowercase_stderr = stderr.to_lowercase();
    let contains_any = |needles: &[&str]| needles.iter().any(|needle| lowercase_stderr.contains(needle));
    if contains_any(&["private video", "video unavailable", "this video is not available", "members-only"]) {
        return "Este vídeo está indisponível ou é privado e não pode ser baixado.";
    }
    if contains_any(&["unable to download", "name or service not known", "timed out", "getaddrinfo", "network is unreachable", "failed to resolve"]) {
        return "Não foi possível baixar o áudio. Verifique sua conexão e tente novamente.";
    }
    GENERIC_DOWNLOAD_ERROR_MESSAGE
}

fn build_file_exists_message(output_file: &Path) -> String {
    let file_name = output_file.file_name().unwrap_or_default().to_string_lossy();
    format!(
        "{}Já existe um arquivo \"{}\" na pasta de destino. Escolha outro nome para a música.",
        FILE_ALREADY_EXISTS_CODE, file_name
    )
}

// The staging directory lives inside the output directory so the final move stays on one volume.
// It is removed on drop, together with any partial file left by a failed download.
fn create_staging_dir(output_file: &Path) -> Result<tempfile::TempDir, DestinationError> {
    if output_file.try_exists().map_err(DestinationError::Io)? {
        return Err(DestinationError::AlreadyExists);
    }
    let output_dir = output_file.parent().unwrap_or_else(|| Path::new("."));
    tempfile::Builder::new()
        .prefix(STAGING_DIR_PREFIX)
        .tempdir_in(output_dir)
        .map_err(DestinationError::Io)
}

fn publish_download(staging_dir: &Path, output_file: &Path) -> Result<(), DestinationError> {
    let staged_file = staging_dir.join(format!("{}{}", STAGING_FILE_STEM, MP3_EXTENSION));
    tempfile::TempPath::try_from_path(staged_file)
        .map_err(DestinationError::Io)?
        .persist_noclobber(output_file)
        .map_err(|e| match e.error.kind() {
            std::io::ErrorKind::AlreadyExists => DestinationError::AlreadyExists,
            _ => DestinationError::Io(e.error),
        })
}

// `-o` must stay relative: yt-dlp ignores `--paths` when the output template is absolute.
fn build_yt_dlp_args(staging_dir: &str, ffmpeg_dir: &str, youtube_url: &str) -> Vec<String> {
    [
        "--ignore-config",
        "-x",
        "--audio-format", "mp3",
        "--audio-quality", "0",
        "--ffmpeg-location", ffmpeg_dir,
        "--paths", staging_dir,
        "-o", &format!("{}.%(ext)s", STAGING_FILE_STEM),
        youtube_url,
    ]
    .iter()
    .map(|arg| arg.to_string())
    .collect()
}

// An existing file is a user mistake: it is logged but not reported to Sentry.
fn report_destination_error(app: &tauri::AppHandle, error: DestinationError, output_file: &Path) -> DownloadError {
    match error {
        DestinationError::AlreadyExists => {
            let err = DownloadError(build_file_exists_message(output_file));
            append_to_log(app, &err.to_string());
            err
        }
        DestinationError::Io(e) => {
            fail_download(app, "Não foi possível salvar o arquivo na pasta de destino.", &e.to_string())
        }
    }
}

// The user sees only `user_message`; the technical `detail` (paths, stderr) stays in the log and Sentry.
fn fail_download(app: &tauri::AppHandle, user_message: &str, detail: &str) -> DownloadError {
    append_to_log(app, &format!("{}: {}", user_message, detail));
    observability::capture_error(&DownloadError(detail.to_string()));
    DownloadError(user_message.to_string())
}

fn resolve_deno_path(sidecar_dir: &str) -> String {
    format!("{}/deno{}", sidecar_dir, std::env::consts::EXE_SUFFIX)
}

fn ensure_output_dir(output_dir: &PathBuf) -> Result<(), String> {
    if !output_dir.exists() {
        fs::create_dir_all(output_dir)
            .map_err(|e| format!("Falha ao criar diretório de saída: {}", e))?;
    }
    Ok(())
}

fn get_log_dir(app: &tauri::AppHandle) -> std::path::PathBuf {
    app.path()
        .app_log_dir()
        .unwrap_or_else(|_| std::env::temp_dir().join("mocamusic"))
}

fn get_log_file_path(app: &tauri::AppHandle) -> std::path::PathBuf {
    let log_dir = get_log_dir(app);
    if fs::create_dir_all(&log_dir).is_ok() {
        log_dir.join("download.log")
    } else {
        std::env::temp_dir().join("mocamusic-download.log")
    }
}

fn rotate_log_if_needed(log_path: &Path, max_bytes: u64) {
    let Ok(metadata) = fs::metadata(log_path) else {
        return;
    };
    if metadata.len() <= max_bytes {
        return;
    }
    let _ = fs::rename(log_path, log_path.with_extension(ROTATED_LOG_EXTENSION));
}

fn append_to_log(app: &tauri::AppHandle, message: &str) {
    use std::io::Write;
    use std::time::{SystemTime, UNIX_EPOCH};
    let log_path = get_log_file_path(app);
    rotate_log_if_needed(&log_path, MAX_LOG_SIZE_BYTES);
    let Ok(mut file) = fs::OpenOptions::new().create(true).append(true).open(&log_path) else {
        return;
    };
    let ts = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let _ = writeln!(file, "[{}] {}", ts, message);
}

#[tauri::command]
fn get_log_path(app: tauri::AppHandle) -> String {
    get_log_file_path(&app).to_string_lossy().into_owned()
}

fn resolve_sidecar_dir() -> Result<String, String> {
    let exe_path = std::env::current_exe()
        .map_err(|e| format!("Cannot resolve executable directory: {}", e))?;
    exe_path
        .parent()
        .ok_or_else(|| "Cannot get executable directory".to_string())
        .and_then(|p| {
            p.to_str()
                .ok_or_else(|| "Invalid executable directory encoding".to_string())
                .map(|s| s.to_string())
        })
}

#[tauri::command]
async fn download_audio_as_mp3(
    app: tauri::AppHandle,
    video_id: String,
    output_path: String,
    file_name: String,
) -> Result<String, DownloadError> {
    validate_video_id(&video_id)
        .and_then(|_| validate_output_path(&output_path))
        .map_err(|e| {
            let err = DownloadError(e);
            append_to_log(&app, &format!("invalid download request: {}", err));
            observability::capture_error(&err);
            err
        })?;

    let output_dir = PathBuf::from(&output_path);
    ensure_output_dir(&output_dir)
        .map_err(|e| fail_download(&app, "Não foi possível criar a pasta de destino.", &e))?;

    let file_name = normalize_file_name(&file_name, cfg!(windows));
    let output_file = build_output_file(&output_path, &file_name);
    let youtube_url = build_youtube_url(&video_id);

    let staging_dir = create_staging_dir(&output_file)
        .map_err(|e| report_destination_error(&app, e, &output_file))?;

    let staging_path_str = staging_dir
        .path()
        .to_str()
        .ok_or_else(|| fail_download(&app, "A pasta de destino contém caracteres não suportados.", "Invalid output path encoding"))?
        .to_string();

    let ffmpeg_dir = resolve_sidecar_dir()
        .map_err(|e| fail_download(&app, GENERIC_DOWNLOAD_ERROR_MESSAGE, &format!("Cannot resolve sidecar directory: {}", e)))?;

    let deno_path = resolve_deno_path(&ffmpeg_dir);
    let deno_found = PathBuf::from(&deno_path).exists();

    append_to_log(&app, &format!(
        "download started: video_id={} output_path={} file_name={} ffmpeg_dir={} deno_path={} deno_found={}",
        video_id, output_path, file_name, ffmpeg_dir, deno_path, deno_found
    ));

    let mut args = build_yt_dlp_args(&staging_path_str, &ffmpeg_dir, &youtube_url);
    if deno_found {
        args.push("--js-runtimes".to_string());
        args.push(format!("deno:{}", deno_path));
    }

    let output = app
        .shell()
        .sidecar("yt-dlp")
        .map_err(|e| fail_download(&app, GENERIC_DOWNLOAD_ERROR_MESSAGE, &format!("Failed to locate yt-dlp sidecar: {}", e)))?
        .args(args)
        .output()
        .await
        .map_err(|e| fail_download(&app, GENERIC_DOWNLOAD_ERROR_MESSAGE, &format!("Failed to execute yt-dlp: {}", e)))?;

    let stdout = String::from_utf8_lossy(&output.stdout).to_string();
    let stderr = String::from_utf8_lossy(&output.stderr).to_string();

    if output.status.success() {
        publish_download(staging_dir.path(), &output_file)
            .map_err(|e| report_destination_error(&app, e, &output_file))?;
        append_to_log(&app, &format!("download succeeded. stdout: {}", stdout));
        Ok(output_file.to_string_lossy().into_owned())
    } else {
        let detail = format!("yt-dlp failed. stderr: {} | stdout: {}", stderr, stdout);
        Err(fail_download(&app, classify_yt_dlp_failure(&stderr), &detail))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    // --- VideoInfoError Display ---

    #[test]
    fn video_not_found_display() {
        assert_eq!(VideoInfoError::VideoNotFound.to_string(), "Video not found");
    }

    #[test]
    fn network_error_display() {
        assert_eq!(VideoInfoError::NetworkError.to_string(), "Network error occurred");
    }

    #[test]
    fn unknown_error_display() {
        let err = VideoInfoError::UnknownError("timeout".to_string());
        assert_eq!(err.to_string(), "An unknown error occurred: timeout");
    }

    #[test]
    fn unknown_error_empty_msg() {
        let err = VideoInfoError::UnknownError(String::new());
        assert_eq!(err.to_string(), "An unknown error occurred: ");
    }

    // --- VideoInfoError Serialize ---

    #[test]
    fn video_info_error_serializes_to_json() {
        let err = VideoInfoError::UnknownError("bad request".to_string());
        let json = serde_json::to_string(&err).unwrap();
        assert!(json.contains("bad request"));
    }

    // --- VideoInfoError implements std::error::Error ---

    #[test]
    fn video_info_error_implements_std_error() {
        let err = VideoInfoError::VideoNotFound;
        let _: &dyn std::error::Error = &err;
    }

    // --- DownloadError ---

    #[test]
    fn download_error_display() {
        let err = DownloadError("yt-dlp falhou".to_string());
        assert_eq!(err.to_string(), "yt-dlp falhou");
    }

    #[test]
    fn download_error_serializes_as_string() {
        let err = DownloadError("some error".to_string());
        let json = serde_json::to_string(&err).unwrap();
        assert_eq!(json, "\"some error\"");
    }

    #[test]
    fn download_error_implements_std_error() {
        let err = DownloadError("test".to_string());
        let _: &dyn std::error::Error = &err;
    }

    // --- build_youtube_url ---

    #[test]
    fn youtube_url_contains_video_id() {
        let url = build_youtube_url("dQw4w9WgXcQ");
        assert_eq!(url, "https://www.youtube.com/watch?v=dQw4w9WgXcQ");
    }

    #[test]
    fn youtube_url_empty_id() {
        let url = build_youtube_url("");
        assert_eq!(url, "https://www.youtube.com/watch?v=");
    }

    // --- classify_yt_dlp_failure ---

    #[test]
    fn classify_yt_dlp_failure_detects_unavailable_video() {
        let stderr = "ERROR: [youtube] abc: Private video. Sign in if you've been granted access";
        assert_eq!(
            classify_yt_dlp_failure(stderr),
            "Este vídeo está indisponível ou é privado e não pode ser baixado."
        );
    }

    #[test]
    fn classify_yt_dlp_failure_detects_network_problem() {
        let stderr = "ERROR: Unable to download webpage: <urlopen error [Errno 8] nodename nor servname provided>";
        assert!(classify_yt_dlp_failure(stderr).contains("conexão"));
    }

    #[test]
    fn classify_yt_dlp_failure_falls_back_to_generic_message_without_leaking_stderr() {
        let stderr = "ERROR: something odd at /Users/someone/.cache/yt-dlp";
        let message = classify_yt_dlp_failure(stderr);
        assert_eq!(message, GENERIC_DOWNLOAD_ERROR_MESSAGE);
        assert!(!message.contains("/Users"));
    }

    // --- classify_video_error ---

    #[test]
    fn classify_video_error_maps_private_video() {
        assert!(matches!(classify_video_error(&VideoError::VideoIsPrivate), VideoInfoError::VideoPrivate));
    }

    #[test]
    fn classify_video_error_maps_not_found() {
        assert!(matches!(classify_video_error(&VideoError::VideoNotFound), VideoInfoError::VideoNotFound));
    }

    #[test]
    fn classify_video_error_maps_unexpected_errors_to_unknown() {
        let result = classify_video_error(&VideoError::BodyCannotParsed);
        assert!(matches!(result, VideoInfoError::UnknownError(msg) if msg == "Body cannot parsed"));
    }

    #[test]
    fn video_private_display_and_serialization() {
        assert_eq!(VideoInfoError::VideoPrivate.to_string(), "Video is private");
        assert_eq!(serde_json::to_string(&VideoInfoError::VideoPrivate).unwrap(), "\"VideoPrivate\"");
    }

    // --- validate_video_id / validate_output_path ---

    #[test]
    fn validate_video_id_accepts_youtube_ids() {
        assert!(validate_video_id("dQw4w9WgXcQ").is_ok());
        assert!(validate_video_id("a-b_c1234Zz").is_ok());
    }

    #[test]
    fn validate_video_id_rejects_wrong_length() {
        assert!(validate_video_id("").is_err());
        assert!(validate_video_id("short").is_err());
        assert!(validate_video_id("dQw4w9WgXcQ1").is_err());
    }

    #[test]
    fn validate_video_id_rejects_option_injection_and_separators() {
        assert!(validate_video_id("--exec=evil").is_err());
        assert!(validate_video_id("abc&v=1234x").is_err());
        assert!(validate_video_id("../../etc/x").is_err());
    }

    #[test]
    fn validate_video_id_rejects_non_ascii() {
        assert!(validate_video_id("ááááááááááá").is_err());
    }

    #[test]
    fn validate_output_path_accepts_absolute_path() {
        let absolute = std::env::temp_dir();
        assert!(validate_output_path(absolute.to_str().unwrap()).is_ok());
    }

    #[test]
    fn validate_output_path_rejects_relative_path() {
        assert!(validate_output_path("music/downloads").is_err());
        assert!(validate_output_path("../music").is_err());
        assert!(validate_output_path("").is_err());
    }

    // --- build_output_file ---

    #[test]
    fn output_file_joins_path_and_name() {
        let result = build_output_file("/tmp/music", "song.mp3");
        assert_eq!(result, PathBuf::from("/tmp/music/song.mp3"));
    }

    #[test]
    fn output_file_handles_trailing_slash() {
        let result = build_output_file("/tmp/music/", "track.mp3");
        assert_eq!(result, PathBuf::from("/tmp/music/track.mp3"));
    }

    // --- normalize_file_name ---

    #[test]
    fn normalize_file_name_keeps_mp3_name() {
        assert_eq!(normalize_file_name("Track.MP3", true), "Track.MP3");
    }

    #[test]
    fn normalize_file_name_appends_missing_extension() {
        assert_eq!(normalize_file_name("Track 2", false), "Track 2.mp3");
    }

    #[test]
    fn normalize_file_name_replaces_windows_reserved_chars() {
        let name = normalize_file_name("a<b>c:d\"e/f\\g|h?i*j.mp3", true);
        assert_eq!(name, "a#b#c#d#e#f#g#h#i#j.mp3");
    }

    #[test]
    fn normalize_file_name_only_replaces_separator_outside_windows() {
        assert_eq!(normalize_file_name("AC/DC: Why?.mp3", false), "AC#DC: Why?.mp3");
    }

    // --- create_staging_dir / publish_download ---

    fn write_staged_file(staging_dir: &Path, content: &str) {
        fs::write(staging_dir.join("download.mp3"), content).unwrap();
    }

    #[test]
    fn create_staging_dir_rejects_existing_file_without_touching_it() {
        let tmp = tempfile::tempdir().unwrap();
        let output_file = tmp.path().join("Track.mp3");
        fs::write(&output_file, "old").unwrap();

        let result = create_staging_dir(&output_file);

        assert!(matches!(result, Err(DestinationError::AlreadyExists)));
        assert_eq!(fs::read_to_string(&output_file).unwrap(), "old");
        assert_eq!(fs::read_dir(tmp.path()).unwrap().count(), 1);
    }

    #[test]
    fn publish_download_moves_staged_file_to_final_name() {
        let tmp = tempfile::tempdir().unwrap();
        let output_file = tmp.path().join("Track.mp3");
        let staging_dir = create_staging_dir(&output_file).unwrap();
        assert_eq!(staging_dir.path().parent(), Some(tmp.path()));
        write_staged_file(staging_dir.path(), "new");

        publish_download(staging_dir.path(), &output_file).unwrap();
        drop(staging_dir);

        assert_eq!(fs::read_to_string(&output_file).unwrap(), "new");
        assert_eq!(fs::read_dir(tmp.path()).unwrap().count(), 1);
    }

    #[test]
    fn publish_download_never_overwrites_a_file_created_meanwhile() {
        let tmp = tempfile::tempdir().unwrap();
        let output_file = tmp.path().join("Track.mp3");
        let staging_dir = create_staging_dir(&output_file).unwrap();
        write_staged_file(staging_dir.path(), "new");
        fs::write(&output_file, "old").unwrap();

        let result = publish_download(staging_dir.path(), &output_file);

        assert!(matches!(result, Err(DestinationError::AlreadyExists)));
        assert_eq!(fs::read_to_string(&output_file).unwrap(), "old");
    }

    #[test]
    fn partial_file_of_failed_download_does_not_block_retry() {
        let tmp = tempfile::tempdir().unwrap();
        let output_file = tmp.path().join("Track.mp3");
        let staging_dir = create_staging_dir(&output_file).unwrap();
        write_staged_file(staging_dir.path(), "partial");

        drop(staging_dir);

        assert!(!output_file.exists());
        assert_eq!(fs::read_dir(tmp.path()).unwrap().count(), 0);
        assert!(create_staging_dir(&output_file).is_ok());
    }

    #[test]
    fn publish_download_fails_when_yt_dlp_produced_nothing() {
        let tmp = tempfile::tempdir().unwrap();
        let output_file = tmp.path().join("Track.mp3");
        let staging_dir = create_staging_dir(&output_file).unwrap();

        let result = publish_download(staging_dir.path(), &output_file);

        assert!(matches!(result, Err(DestinationError::Io(_))));
        assert!(!output_file.exists());
    }

    // --- build_yt_dlp_args ---

    #[test]
    fn yt_dlp_args_write_to_staging_dir_with_relative_template() {
        let args = build_yt_dlp_args("/music/.mocamusic-1", "/bin", "https://youtu.be/x");

        assert!(args.windows(2).any(|w| w == ["--paths", "/music/.mocamusic-1"]));
        assert!(args.windows(2).any(|w| w == ["-o", "download.%(ext)s"]));
        assert!(!args.iter().any(|a| a == "--force-overwrites"));
        assert_eq!(args.first().unwrap(), "--ignore-config");
        assert_eq!(args.last().unwrap(), "https://youtu.be/x");
    }

    // --- rotate_log_if_needed ---

    #[test]
    fn rotate_log_moves_oversized_log_to_old_file() {
        let tmp = tempfile::tempdir().unwrap();
        let log_path = tmp.path().join("download.log");
        fs::write(&log_path, "0123456789").unwrap();

        rotate_log_if_needed(&log_path, 5);

        assert!(!log_path.exists());
        assert_eq!(fs::read_to_string(tmp.path().join("download.log.old")).unwrap(), "0123456789");
    }

    #[test]
    fn rotate_log_keeps_log_within_limit() {
        let tmp = tempfile::tempdir().unwrap();
        let log_path = tmp.path().join("download.log");
        fs::write(&log_path, "0123456789").unwrap();

        rotate_log_if_needed(&log_path, 10);

        assert!(log_path.exists());
        assert!(!tmp.path().join("download.log.old").exists());
    }

    #[test]
    fn rotate_log_ignores_missing_file() {
        let tmp = tempfile::tempdir().unwrap();

        rotate_log_if_needed(&tmp.path().join("download.log"), 5);

        assert_eq!(fs::read_dir(tmp.path()).unwrap().count(), 0);
    }

    // --- build_file_exists_message ---

    #[test]
    fn file_exists_message_has_code_and_file_name() {
        let message = build_file_exists_message(Path::new("/music/Track.mp3"));

        assert!(message.starts_with("FILE_ALREADY_EXISTS:"));
        assert!(message.contains("\"Track.mp3\""));
    }

    // --- resolve_deno_path ---

    #[test]
    fn deno_path_joins_dir_and_executable_name() {
        let result = resolve_deno_path("/tmp/sidecars");
        assert_eq!(result, format!("/tmp/sidecars/deno{}", std::env::consts::EXE_SUFFIX));
    }

    // --- ensure_output_dir ---

    #[test]
    fn ensure_output_dir_creates_nested_dirs() {
        let tmp = tempfile::tempdir().unwrap();
        let nested = tmp.path().join("a").join("b").join("c");
        assert!(!nested.exists());
        ensure_output_dir(&nested).unwrap();
        assert!(nested.exists());
    }

    #[test]
    fn ensure_output_dir_is_idempotent() {
        let tmp = tempfile::tempdir().unwrap();
        let dir = tmp.path().join("music");
        ensure_output_dir(&dir).unwrap();
        // chamar novamente não deve falhar
        ensure_output_dir(&dir).unwrap();
        assert!(dir.exists());
    }

    // --- VideoInfo Serialize ---

    #[test]
    fn video_info_serializes_correctly() {
        let info = VideoInfo {
            title: "My Song".to_string(),
            author: "Artist".to_string(),
            message: String::new(),
        };
        let json = serde_json::to_value(&info).unwrap();
        assert_eq!(json["title"], "My Song");
        assert_eq!(json["author"], "Artist");
        assert_eq!(json["message"], "");
    }

    // --- parse_deep_link_payload ---

    #[test]
    fn parse_deep_link_payload_decodes_encoded_url() {
        let payload =
            parse_deep_link_payload("mocamusic://download?url=https%3A%2F%2Fyoutu.be%2FdQw4w9WgXcQ");
        assert_eq!(payload, Some("https://youtu.be/dQw4w9WgXcQ".to_string()));
    }

    #[test]
    fn parse_deep_link_payload_accepts_non_encoded_url() {
        let payload = parse_deep_link_payload("mocamusic://download?url=https://youtu.be/dQw4w9WgXcQ");
        assert_eq!(payload, Some("https://youtu.be/dQw4w9WgXcQ".to_string()));
    }

    #[test]
    fn parse_deep_link_payload_returns_none_when_url_param_missing() {
        let payload = parse_deep_link_payload("mocamusic://download");
        assert_eq!(payload, None);
    }

    #[test]
    fn parse_deep_link_payload_returns_none_when_url_param_empty() {
        let payload = parse_deep_link_payload("mocamusic://download?url=");
        assert_eq!(payload, None);
    }

    #[test]
    fn parse_deep_link_payload_returns_none_for_unknown_action() {
        let payload = parse_deep_link_payload("mocamusic://upload?url=https%3A%2F%2Fyoutu.be%2Fabc");
        assert_eq!(payload, None);
    }

    #[test]
    fn parse_deep_link_payload_returns_none_for_wrong_scheme() {
        let payload =
            parse_deep_link_payload("wrongscheme://download?url=https%3A%2F%2Fyoutu.be%2Fabc");
        assert_eq!(payload, None);
    }

    #[test]
    fn parse_deep_link_payload_returns_none_for_empty_string() {
        let payload = parse_deep_link_payload("");
        assert_eq!(payload, None);
    }

    #[test]
    fn parse_deep_link_payload_returns_none_for_malformed_string() {
        let payload = parse_deep_link_payload("not a url");
        assert_eq!(payload, None);
    }

    // --- DeepLinkState ---

    #[test]
    fn deep_link_state_starts_empty() {
        let state = DeepLinkState(Mutex::new(None));
        assert_eq!(state.0.lock().unwrap().take(), None);
    }

    #[test]
    fn deep_link_state_take_drains_stored_payload() {
        let state = DeepLinkState(Mutex::new(Some("https://youtu.be/abc".to_string())));
        let payload = state.0.lock().unwrap().take();
        assert_eq!(payload, Some("https://youtu.be/abc".to_string()));
    }

    #[test]
    fn deep_link_state_second_take_returns_none() {
        let state = DeepLinkState(Mutex::new(Some("https://youtu.be/abc".to_string())));
        let _ = state.0.lock().unwrap().take();
        assert_eq!(state.0.lock().unwrap().take(), None);
    }

    #[test]
    fn deep_link_state_latest_write_replaces_previous_payload() {
        let state = DeepLinkState(Mutex::new(Some("https://youtu.be/first".to_string())));
        *state.0.lock().unwrap() = Some("https://youtu.be/second".to_string());
        assert_eq!(
            state.0.lock().unwrap().take(),
            Some("https://youtu.be/second".to_string())
        );
    }
}

#[tauri::command]
fn show_in_folder(app: tauri::AppHandle, path: String) -> Result<(), DownloadError> {
    #[cfg(target_os = "windows")]
    let spawned = Command::new("explorer")
        .args(["/select,", &path]) // The comma after select is not a typo
        .spawn();

    #[cfg(target_os = "macos")]
    let spawned = Command::new("open").args(["-R", &path]).spawn();

    #[cfg(not(any(target_os = "windows", target_os = "macos")))]
    let spawned: std::io::Result<std::process::Child> = {
        let _ = &path;
        Err(std::io::Error::new(std::io::ErrorKind::Unsupported, "unsupported platform"))
    };

    spawned.map(|_| ()).map_err(|e| {
        append_to_log(&app, &format!("show_in_folder failed: {}", e));
        let err = DownloadError("Não foi possível abrir a pasta.".to_string());
        observability::capture_error(&err);
        err
    })
}

fn main() {
    let _sentry = observability::init();

    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _argv, _cwd| {
            focus_main_window(app);
        }))
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_dialog::init())
        .manage(DeepLinkState(Mutex::new(None)))
        .manage(SetupState::new())
        .setup(|app| {
            let app_handle = app.handle().clone();
            app.deep_link().on_open_url(move |event| {
                let payload = event
                    .urls()
                    .iter()
                    .rev()
                    .find_map(|url| parse_deep_link_or_log(&app_handle, &url.to_string()));

                let Some(payload) = payload else {
                    return;
                };
                store_pending_deep_link(&app_handle, payload.clone());
                focus_main_window(&app_handle);
                let _ = app_handle.emit(DEEP_LINK_DOWNLOAD_EVENT, payload);
            });

            if let Ok(Some(urls)) = app.deep_link().get_current() {
                for url in urls {
                    if let Some(payload) = parse_deep_link_or_log(app.handle(), &url.to_string()) {
                        store_pending_deep_link(app.handle(), payload);
                    }
                }
            }

            append_to_log(app.handle(), "app started");
            mark_setup_task_complete(app.handle(), SetupTask::Backend);
            reveal_main_window_on_timeout(app.handle());

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            fetch_video_info,
            download_audio_as_mp3,
            show_in_folder,
            get_log_path,
            take_pending_deep_link,
            set_complete
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
