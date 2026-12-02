use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::io::{BufRead, BufReader};
use std::path::PathBuf;
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, AtomicU16, Ordering};
use std::sync::{Arc, Mutex};
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, RunEvent, State, Window, WindowEvent};
use tauri_plugin_opener::OpenerExt;

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
struct DesktopTrayPrefs {
    minimize_to_tray_on_close: bool,
    notify_on_track_change: bool,
}

impl Default for DesktopTrayPrefs {
    fn default() -> Self {
        Self {
            minimize_to_tray_on_close: true,
            notify_on_track_change: false,
        }
    }
}

#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase")]
struct DesktopTrayPrefsPatch {
    minimize_to_tray_on_close: Option<bool>,
    notify_on_track_change: Option<bool>,
}

struct AppState {
    api_port: Arc<AtomicU16>,
    sidecar_child: Arc<Mutex<Option<Child>>>,
    is_quitting: Arc<AtomicBool>,
    last_maximized: Arc<AtomicBool>,
}

fn app_data_file(app: &AppHandle, filename: &str) -> Option<PathBuf> {
    let dir = app.path().app_data_dir().ok()?;
    let _ = fs::create_dir_all(&dir);
    Some(dir.join(filename))
}

fn read_vault_map(app: &AppHandle) -> HashMap<String, String> {
    let Some(path) = app_data_file(app, "pmusic-vault.json") else {
        return HashMap::new();
    };
    let Ok(raw) = fs::read_to_string(path) else {
        return HashMap::new();
    };
    serde_json::from_str::<HashMap<String, String>>(&raw).unwrap_or_default()
}

fn write_vault_map(app: &AppHandle, map: &HashMap<String, String>) {
    let Some(path) = app_data_file(app, "pmusic-vault.json") else {
        return;
    };
    if let Ok(json) = serde_json::to_string(map) {
        let _ = fs::write(path, json);
    }
}

fn read_tray_prefs(app: &AppHandle) -> DesktopTrayPrefs {
    let Some(path) = app_data_file(app, "desktop-tray.json") else {
        return DesktopTrayPrefs::default();
    };
    let Ok(raw) = fs::read_to_string(path) else {
        return DesktopTrayPrefs::default();
    };
    serde_json::from_str::<DesktopTrayPrefs>(&raw).unwrap_or_default()
}

fn write_tray_prefs(app: &AppHandle, patch: DesktopTrayPrefsPatch) -> DesktopTrayPrefs {
    let mut current = read_tray_prefs(app);
    if let Some(v) = patch.minimize_to_tray_on_close {
        current.minimize_to_tray_on_close = v;
    }
    if let Some(v) = patch.notify_on_track_change {
        current.notify_on_track_change = v;
    }
    if let Some(path) = app_data_file(app, "desktop-tray.json") {
        if let Ok(json) = serde_json::to_string_pretty(&current) {
            let _ = fs::write(path, json);
        }
    }
    current
}

fn strip_verbatim_prefix(p: PathBuf) -> PathBuf {
    let s = p.to_string_lossy();
    if let Some(stripped) = s.strip_prefix(r"\\?\") {
        PathBuf::from(stripped)
    } else {
        p
    }
}

fn resolve_sidecar_script(app: &AppHandle) -> Option<PathBuf> {
    if let Ok(exe_path) = std::env::current_exe() {
        if let Some(exe_dir) = exe_path.parent() {
            for cand in [
                exe_dir.join("resources").join("pmusic-api-server.cjs"),
                exe_dir.join("pmusic-api-server.cjs"),
            ] {
                if cand.exists() {
                    return Some(strip_verbatim_prefix(cand));
                }
            }
        }
    }
    if let Ok(res_dir) = app.path().resource_dir() {
        for cand in [
            res_dir.join("resources").join("pmusic-api-server.cjs"),
            res_dir.join("pmusic-api-server.cjs"),
        ] {
            if cand.exists() {
                return Some(strip_verbatim_prefix(cand));
            }
        }
    }
    let dev_path = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("resources")
        .join("pmusic-api-server.cjs");
    if dev_path.exists() {
        return Some(strip_verbatim_prefix(dev_path));
    }
    None
}

fn resolve_node_executable() -> String {
    #[cfg(target_os = "windows")]
    {
        for candidate in [
            r"C:\Program Files\nodejs\node.exe",
            r"C:\Program Files (x86)\nodejs\node.exe",
        ] {
            if std::path::Path::new(candidate).exists() {
                return candidate.to_string();
            }
        }
    }
    "node".to_string()
}

fn spawn_api_sidecar(app: &AppHandle, state: &AppState) {
    let Some(script_path) = resolve_sidecar_script(app) else {
        return;
    };
    let node_bin = resolve_node_executable();
    let mut cmd = Command::new(node_bin);
    cmd.arg(script_path)
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .stdin(Stdio::null());

    #[cfg(target_os = "windows")]
    {
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }

    if let Ok(mut child) = cmd.spawn() {
        if let Some(stdout) = child.stdout.take() {
            let port_ref = Arc::clone(&state.api_port);
            std::thread::spawn(move || {
                let reader = BufReader::new(stdout);
                for line in reader.lines().map_while(Result::ok) {
                    if let Some(rest) = line.strip_prefix("PMUSIC_API_PORT=") {
                        if let Ok(parsed) = rest.trim().parse::<u16>() {
                            if parsed > 0 {
                                port_ref.store(parsed, Ordering::Relaxed);
                            }
                        }
                    }
                }
            });
        }
        if let Ok(mut guard) = state.sidecar_child.lock() {
            *guard = Some(child);
        }
    }
}

#[tauri::command]
fn get_api_base_url(state: State<'_, AppState>) -> String {
    let port = state.api_port.load(Ordering::Relaxed);
    format!("http://127.0.0.1:{}", if port > 0 { port } else { 47820 })
}

#[tauri::command]
fn window_minimize(window: Window) {
    let _ = window.minimize();
}

#[tauri::command]
fn window_toggle_maximize(window: Window) -> bool {
    let is_max = window.is_maximized().unwrap_or(false);
    if is_max {
        let _ = window.unmaximize();
        false
    } else {
        let _ = window.maximize();
        true
    }
}

#[tauri::command]
fn window_close(window: Window) {
    let _ = window.close();
}

#[tauri::command]
fn window_is_maximized(window: Window) -> bool {
    window.is_maximized().unwrap_or(false)
}

#[tauri::command]
fn window_start_dragging(window: Window) {
    let _ = window.start_dragging();
}

#[tauri::command]
fn toggle_fullscreen(window: Window) -> bool {
    let is_fs = window.is_fullscreen().unwrap_or(false);
    let next = !is_fs;
    let _ = window.set_fullscreen(next);
    next
}

#[tauri::command]
fn get_fullscreen(window: Window) -> bool {
    window.is_fullscreen().unwrap_or(false)
}

#[tauri::command]
fn open_external_url(app: AppHandle, url: String) -> Result<(), String> {
    if !url.starts_with("http://") && !url.starts_with("https://") {
        return Err("Unsupported URL scheme".into());
    }
    app.opener()
        .open_url(url, None::<&str>)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn vault_get(app: AppHandle, key: String) -> Option<String> {
    if key.is_empty() {
        return None;
    }
    read_vault_map(&app).get(&key).cloned()
}

#[tauri::command]
fn vault_set(app: AppHandle, key: String, value: String) {
    if key.is_empty() {
        return;
    }
    let mut map = read_vault_map(&app);
    map.insert(key, value);
    write_vault_map(&app, &map);
}

#[tauri::command]
fn vault_remove(app: AppHandle, key: String) {
    if key.is_empty() {
        return;
    }
    let mut map = read_vault_map(&app);
    if map.remove(&key).is_some() {
        write_vault_map(&app, &map);
    }
}

#[tauri::command]
fn read_prefs_file(app: AppHandle) -> Option<String> {
    read_vault_map(&app).get("__pmusic_prefs_json__").cloned()
}

#[tauri::command]
fn write_prefs_file(app: AppHandle, json_text: String) {
    let mut map = read_vault_map(&app);
    map.insert("__pmusic_prefs_json__".to_string(), json_text);
    write_vault_map(&app, &map);
}

#[tauri::command]
fn clear_auth_state(app: AppHandle) {
    let mut map = read_vault_map(&app);
    map.remove("pmusic.auth");
    write_vault_map(&app, &map);
}

#[tauri::command]
fn get_desktop_tray_prefs(app: AppHandle) -> DesktopTrayPrefs {
    read_tray_prefs(&app)
}

#[tauri::command]
fn set_desktop_tray_prefs(app: AppHandle, patch: DesktopTrayPrefsPatch) -> DesktopTrayPrefs {
    write_tray_prefs(&app, patch)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app_state = AppState {
        api_port: Arc::new(AtomicU16::new(47820)),
        sidecar_child: Arc::new(Mutex::new(None)),
        is_quitting: Arc::new(AtomicBool::new(false)),
        last_maximized: Arc::new(AtomicBool::new(false)),
    };

    let sidecar_for_exit = Arc::clone(&app_state.sidecar_child);
    let quitting_for_tray = Arc::clone(&app_state.is_quitting);

    let app = tauri::Builder::default()
        .manage(app_state)
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(win) = app.get_webview_window("main") {
                let _ = win.unminimize();
                let _ = win.show();
                let _ = win.set_focus();
            }
        }))
        .setup(move |app| {
            let handle = app.handle();
            let state = app.state::<AppState>();
            spawn_api_sidecar(handle, &state);

            if let Ok(open_item) = MenuItem::with_id(app, "open", "Abrir pMusic", true, None::<&str>) {
                if let Ok(quit_item) =
                    MenuItem::with_id(app, "quit", "Salir de pMusic", true, None::<&str>)
                {
                    if let Ok(menu) = Menu::with_items(app, &[&open_item, &quit_item]) {
                        let mut tray_builder = TrayIconBuilder::new()
                            .menu(&menu)
                            .tooltip("pMusic")
                            .show_menu_on_left_click(false)
                            .on_menu_event({
                                let quit_flag = Arc::clone(&quitting_for_tray);
                                move |app, event| match event.id.as_ref() {
                                    "open" => {
                                        if let Some(win) = app.get_webview_window("main") {
                                            let _ = win.unminimize();
                                            let _ = win.show();
                                            let _ = win.set_focus();
                                        }
                                    }
                                    "quit" => {
                                        quit_flag.store(true, Ordering::SeqCst);
                                        app.exit(0);
                                    }
                                    _ => {}
                                }
                            })
                            .on_tray_icon_event(|tray, event| {
                                if let TrayIconEvent::Click {
                                    button: MouseButton::Left,
                                    button_state: MouseButtonState::Up,
                                    ..
                                } = event
                                {
                                    if let Some(win) = tray.app_handle().get_webview_window("main") {
                                        let _ = win.unminimize();
                                        let _ = win.show();
                                        let _ = win.set_focus();
                                    }
                                }
                            });
                        if let Some(icon) = app.default_window_icon() {
                            tray_builder = tray_builder.icon(icon.clone());
                        }
                        let _ = tray_builder.build(app);
                    }
                }
            }

            Ok(())
        })
        .on_window_event(|window, event| {
            let app = window.app_handle();
            let state = app.state::<AppState>();
            match event {
                WindowEvent::CloseRequested { api, .. } => {
                    if !state.is_quitting.load(Ordering::SeqCst)
                        && read_tray_prefs(app).minimize_to_tray_on_close
                    {
                        api.prevent_close();
                        let _ = window.hide();
                    }
                }
                WindowEvent::Resized(_) => {
                    let is_max = window.is_maximized().unwrap_or(false);
                    let prev = state.last_maximized.swap(is_max, Ordering::SeqCst);
                    if prev != is_max {
                        let _ = app.emit("pmusic:window-maximized", is_max);
                    }
                }
                _ => {}
            }
        })
        .invoke_handler(tauri::generate_handler![
            get_api_base_url,
            window_minimize,
            window_toggle_maximize,
            window_close,
            window_is_maximized,
            window_start_dragging,
            toggle_fullscreen,
            get_fullscreen,
            open_external_url,
            vault_get,
            vault_set,
            vault_remove,
            read_prefs_file,
            write_prefs_file,
            clear_auth_state,
            get_desktop_tray_prefs,
            set_desktop_tray_prefs,
        ])
        .build(tauri::generate_context!())
        .expect("error while building pMusic Tauri shell");

    app.run(move |_app_handle, event| {
        if let RunEvent::Exit = event {
            if let Ok(mut guard) = sidecar_for_exit.lock() {
                if let Some(mut child) = guard.take() {
                    let _ = child.kill();
                }
            }
        }
    });
}
