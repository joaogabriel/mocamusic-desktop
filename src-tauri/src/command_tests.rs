// Integration tests: real #[tauri::command] handlers invoked through Tauri's mock runtime
// (https://v2.tauri.app/develop/tests/ -> `tauri::test`). Nothing here touches the network or a real yt-dlp.
use super::*;
use serde_json::{json, Value};
use tauri::test::{get_ipc_response, mock_context, noop_assets, MockRuntime, INVOKE_KEY};
use tauri::webview::InvokeRequest;
use tauri::utils::config::AppDirectoriesOverride;
use tauri::{ipc::{CallbackFn, InvokeBody}, WebviewWindow, WebviewWindowBuilder};

// Local-origin URL of the app's own frontend; remote origins are rejected by the IPC ACL.
#[cfg(windows)]
const FAKE_URL: &str = "http://tauri.localhost";
#[cfg(not(windows))]
const FAKE_URL: &str = "tauri://localhost";
const VIDEO_ID: &str = "dQw4w9WgXcQ";

// Keeps the mock app and the temp log root alive for the duration of a test.
struct TestApp {
    window: WebviewWindow<MockRuntime>,
    _app: tauri::App<MockRuntime>,
    _log_root: tempfile::TempDir,
}

// App directories (and therefore download.log) are redirected to a temp dir so tests never write to the real log.
fn build_test_window(deep_link_payload: Option<&str>) -> TestApp {
    let log_root = tempfile::tempdir().unwrap();
    let mut context = mock_context(noop_assets());
    context.config_mut().app.app_directories_override = Some(AppDirectoriesOverride::Root(log_root.path().to_path_buf()));
    let app = tauri::test::mock_builder()
        .plugin(tauri_plugin_shell::init())
        .manage(DeepLinkState(Mutex::new(deep_link_payload.map(str::to_string))))
        .invoke_handler(tauri::generate_handler![
            take_pending_deep_link,
            get_log_path,
            download_audio_as_mp3
        ])
        .build(context)
        .expect("mock app should build");
    let window = WebviewWindowBuilder::new(&app, MAIN_WINDOW_LABEL, Default::default())
        .build()
        .expect("mock window should build");
    TestApp { window, _app: app, _log_root: log_root }
}

fn invoke_command(window: &WebviewWindow<MockRuntime>, command: &str, payload: Value) -> Result<Value, Value> {
    let request = InvokeRequest {
        cmd: command.into(),
        callback: CallbackFn(0),
        error: CallbackFn(1),
        url: FAKE_URL.parse().unwrap(),
        body: InvokeBody::Json(payload),
        headers: Default::default(),
        invoke_key: INVOKE_KEY.to_string(),
    };
    get_ipc_response(window, request).map(|body| body.deserialize::<Value>().unwrap())
}

fn download_payload(output_dir: &Path, file_name: &str) -> Value {
    json!({
        "videoId": VIDEO_ID,
        "outputPath": output_dir.to_string_lossy(),
        "fileName": file_name,
    })
}

fn list_dir(dir: &Path) -> Vec<String> {
    let mut names: Vec<String> = fs::read_dir(dir)
        .unwrap()
        .map(|entry| entry.unwrap().file_name().to_string_lossy().into_owned())
        .collect();
    names.sort();
    names
}

// --- take_pending_deep_link ---

#[test]
fn take_pending_deep_link_returns_buffered_payload_through_ipc() {
    let app = build_test_window(Some("https://youtu.be/abcdefghijk"));

    let response = invoke_command(&app.window, "take_pending_deep_link", json!({}));

    assert_eq!(response, Ok(json!("https://youtu.be/abcdefghijk")));
}

#[test]
fn take_pending_deep_link_drains_the_buffer_on_first_call() {
    let app = build_test_window(Some("https://youtu.be/abcdefghijk"));
    invoke_command(&app.window, "take_pending_deep_link", json!({})).unwrap();

    let second = invoke_command(&app.window, "take_pending_deep_link", json!({}));

    assert_eq!(second, Ok(Value::Null));
}

#[test]
fn take_pending_deep_link_returns_null_when_nothing_is_buffered() {
    let app = build_test_window(None);

    let response = invoke_command(&app.window, "take_pending_deep_link", json!({}));

    assert_eq!(response, Ok(Value::Null));
}

// --- get_log_path ---

#[test]
fn get_log_path_returns_a_download_log_file_path() {
    let app = build_test_window(None);

    let response = invoke_command(&app.window, "get_log_path", json!({})).unwrap();

    let path = PathBuf::from(response.as_str().expect("log path should be a string"));
    assert!(path.is_absolute());
    assert!(path.file_name().unwrap().to_string_lossy().ends_with("download.log"));
}

// --- download_audio_as_mp3 (up to the sidecar boundary) ---

#[test]
fn download_returns_file_already_exists_code_without_touching_the_file() {
    let output_dir = tempfile::tempdir().unwrap();
    fs::write(output_dir.path().join("song.mp3"), "original").unwrap();
    let app = build_test_window(None);

    let response = invoke_command(&app.window, "download_audio_as_mp3", download_payload(output_dir.path(), "song.mp3"));

    let message = response.unwrap_err().as_str().unwrap().to_string();
    assert!(message.starts_with(FILE_ALREADY_EXISTS_CODE));
    assert!(message.contains("song.mp3"));
    assert_eq!(fs::read_to_string(output_dir.path().join("song.mp3")).unwrap(), "original");
    assert_eq!(list_dir(output_dir.path()), vec!["song.mp3"]);
}

#[test]
fn download_detects_existing_file_when_the_name_has_no_extension() {
    let output_dir = tempfile::tempdir().unwrap();
    fs::write(output_dir.path().join("song.mp3"), "original").unwrap();
    let app = build_test_window(None);

    let response = invoke_command(&app.window, "download_audio_as_mp3", download_payload(output_dir.path(), "song"));

    assert!(response.unwrap_err().as_str().unwrap().starts_with(FILE_ALREADY_EXISTS_CODE));
}

#[test]
fn download_fails_before_the_sidecar_when_the_output_path_is_a_file() {
    let root = tempfile::tempdir().unwrap();
    let blocking_file = root.path().join("not-a-dir");
    fs::write(&blocking_file, "x").unwrap();
    let app = build_test_window(None);

    let response = invoke_command(&app.window, "download_audio_as_mp3", download_payload(&blocking_file.join("music"), "song.mp3"));

    let message = response.unwrap_err().as_str().unwrap().to_string();
    assert!(message.starts_with("Não foi possível criar a pasta de destino."), "unexpected message: {message}");
    assert_eq!(list_dir(root.path()), vec!["not-a-dir"]);
}

// Not covered here on purpose: any request that gets past staging would execute the real `yt-dlp` sidecar
// (resolved by tauri-plugin-shell next to the target dir, not injectable), i.e. real network access.
