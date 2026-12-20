use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet, VecDeque};
use std::fs;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::PathBuf;
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, AtomicU16, AtomicU32, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, RunEvent, State, Window, WindowEvent};
use tauri_plugin_opener::OpenerExt;
use raw_window_handle::{HasWindowHandle, RawWindowHandle};
use souvlaki::{
    MediaControlEvent, MediaControls, MediaMetadata, MediaPlayback, MediaPosition, PlatformConfig,
};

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
            minimize_to_tray_on_close: false,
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
    sidecar_pid: Arc<AtomicU32>,
    webview_browser_pid: Arc<AtomicU32>,
    is_quitting: Arc<AtomicBool>,
    is_window_hidden: Arc<AtomicBool>,
    is_window_focused: Arc<AtomicBool>,
    memory_trim_gen: Arc<AtomicU64>,
    unfocused_gen: Arc<AtomicU64>,
    last_maximized: Arc<AtomicBool>,
    pending_auth_callback: Arc<Mutex<Option<String>>>,
    vault_cache: Arc<Mutex<Option<HashMap<String, String>>>>,
    media_controls: Arc<Mutex<Option<MediaControls>>>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct NativeMediaSessionPayload {
    title: String,
    artist: String,
    album: String,
    cover_url: String,
    is_playing: bool,
    position_sec: f64,
    duration_sec: f64,
}

fn show_and_focus_main_window(app: &AppHandle) {
    exit_background_memory_mode(app);
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.unminimize();
        let _ = win.show();
        // Force WebView2 DirectComposition swapchain buffer re-allocation & paint on Windows
        if let Ok(sz) = win.inner_size() {
            if sz.width > 421 && sz.height > 541 {
                let _ = win.set_size(tauri::Size::Physical(tauri::PhysicalSize {
                    width: sz.width - 1,
                    height: sz.height,
                }));
                let _ = win.set_size(tauri::Size::Physical(sz));
            }
        }
        let _ = win.set_focus();
        let _ = app.emit("pmusic:window-restored", true);
        let _ = win.eval(
            "try{window.dispatchEvent(new Event('resize'));window.dispatchEvent(new CustomEvent('pmusic:window-restored'));document.documentElement.style.opacity='0.998';requestAnimationFrame(()=>{document.documentElement.style.opacity='';});}catch(e){}",
        );
    }
}

#[cfg(target_os = "windows")]
fn capture_webview_browser_pid(app: &AppHandle) {
    let Some(win) = app.get_webview_window("main") else {
        return;
    };
    let webview_pid_ref = Arc::clone(&app.state::<AppState>().webview_browser_pid);
    let _ = win.with_webview(move |wv| {
        let controller = wv.controller();
        if let Ok(core_webview) = unsafe { controller.CoreWebView2() } {
            let mut pid = 0u32;
            if unsafe { core_webview.BrowserProcessId(&mut pid) }.is_ok() && pid > 0 {
                webview_pid_ref.store(pid, Ordering::Relaxed);
            }
        }
    });
}

#[cfg(not(target_os = "windows"))]
fn capture_webview_browser_pid(_app: &AppHandle) {}

#[cfg(target_os = "windows")]
fn set_webview_visible(app: &AppHandle, visible: bool) {
    let Some(win) = app.get_webview_window("main") else {
        return;
    };
    let webview_pid_ref = Arc::clone(&app.state::<AppState>().webview_browser_pid);
    let _ = win.with_webview(move |wv| {
        let controller = wv.controller();
        if let Ok(core_webview) = unsafe { controller.CoreWebView2() } {
            let mut pid = 0u32;
            if unsafe { core_webview.BrowserProcessId(&mut pid) }.is_ok() && pid > 0 {
                webview_pid_ref.store(pid, Ordering::Relaxed);
            }
        }
        unsafe {
            let _ = controller.SetIsVisible(visible);
        }
    });
}

#[cfg(not(target_os = "windows"))]
fn set_webview_visible(_app: &AppHandle, _visible: bool) {}

#[cfg(target_os = "windows")]
fn set_webview_memory_target_low(app: &AppHandle, low: bool) {
    let Some(win) = app.get_webview_window("main") else {
        return;
    };
    let webview_pid_ref = Arc::clone(&app.state::<AppState>().webview_browser_pid);
    let _ = win.with_webview(move |wv| {
        use webview2_com::Microsoft::Web::WebView2::Win32::{
            ICoreWebView2_19, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW,
            COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL,
        };
        let controller = wv.controller();
        let Ok(core_webview) = (unsafe { controller.CoreWebView2() }) else {
            return;
        };
        let mut pid = 0u32;
        if unsafe { core_webview.BrowserProcessId(&mut pid) }.is_ok() && pid > 0 {
            webview_pid_ref.store(pid, Ordering::Relaxed);
        }
        if let Ok(webview19) = windows_core::Interface::cast::<ICoreWebView2_19>(&core_webview) {
            let level = if low {
                COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW
            } else {
                COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL
            };
            unsafe {
                let _ = webview19.SetMemoryUsageTargetLevel(level);
            }
        }
    });
}

#[cfg(not(target_os = "windows"))]
fn set_webview_memory_target_low(_app: &AppHandle, _low: bool) {}

#[cfg(target_os = "windows")]
fn collect_process_tree_pids(root_pids: &[u32]) -> HashSet<u32> {
    use windows::Win32::Foundation::CloseHandle;
    use windows::Win32::System::Diagnostics::ToolHelp::{
        CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W,
        TH32CS_SNAPPROCESS,
    };

    let roots: Vec<u32> = root_pids.iter().copied().filter(|&p| p > 0).collect();
    if roots.is_empty() {
        return HashSet::new();
    }

    let mut children_by_parent: HashMap<u32, Vec<u32>> = HashMap::new();
    if let Ok(snap) = unsafe { CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) } {
        let mut entry = PROCESSENTRY32W {
            dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32,
            ..Default::default()
        };
        if unsafe { Process32FirstW(snap, &mut entry) }.is_ok() {
            loop {
                children_by_parent
                    .entry(entry.th32ParentProcessID)
                    .or_default()
                    .push(entry.th32ProcessID);
                if unsafe { Process32NextW(snap, &mut entry) }.is_err() {
                    break;
                }
            }
        }
        unsafe {
            let _ = CloseHandle(snap);
        }
    }

    let mut visited = HashSet::new();
    let mut queue = VecDeque::new();
    for pid in roots {
        if visited.insert(pid) {
            queue.push_back(pid);
        }
    }
    while let Some(pid) = queue.pop_front() {
        if let Some(children) = children_by_parent.get(&pid) {
            for &child in children {
                if child > 0 && visited.insert(child) {
                    queue.push_back(child);
                }
            }
        }
    }
    visited
}

#[cfg(target_os = "windows")]
fn measure_process_tree_working_set_bytes(root_pids: &[u32]) -> u64 {
    use windows::Win32::Foundation::CloseHandle;
    use windows::Win32::System::ProcessStatus::{
        K32GetProcessMemoryInfo, PROCESS_MEMORY_COUNTERS, PROCESS_MEMORY_COUNTERS_EX,
    };
    use windows::Win32::System::Threading::{OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION};

    let visited = collect_process_tree_pids(root_pids);
    let mut total_bytes: u64 = 0;
    for pid in visited {
        if let Ok(handle) = unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) } {
            let mut counters = PROCESS_MEMORY_COUNTERS_EX::default();
            let size = std::mem::size_of::<PROCESS_MEMORY_COUNTERS_EX>() as u32;
            counters.cb = size;
            if unsafe {
                K32GetProcessMemoryInfo(
                    handle,
                    (&mut counters as *mut PROCESS_MEMORY_COUNTERS_EX)
                        .cast::<PROCESS_MEMORY_COUNTERS>(),
                    size,
                )
            }
            .as_bool()
            {
                total_bytes = total_bytes.saturating_add(counters.PrivateUsage as u64);
            }
            unsafe {
                let _ = CloseHandle(handle);
            }
        }
    }
    total_bytes
}

#[cfg(not(target_os = "windows"))]
fn measure_process_tree_working_set_bytes(_root_pids: &[u32]) -> u64 {
    0
}

#[cfg(target_os = "windows")]
fn trim_process_tree_working_set(root_pids: &[u32], hard_empty: bool) {
    use windows::Win32::Foundation::CloseHandle;
    use windows::Win32::System::ProcessStatus::K32EmptyWorkingSet;
    use windows::Win32::System::Threading::{
        OpenProcess, SetProcessWorkingSetSize, PROCESS_QUERY_LIMITED_INFORMATION, PROCESS_SET_QUOTA,
    };

    let visited = collect_process_tree_pids(root_pids);
    for pid in visited {
        if let Ok(handle) = unsafe {
            OpenProcess(
                PROCESS_SET_QUOTA | PROCESS_QUERY_LIMITED_INFORMATION,
                false,
                pid,
            )
        } {
            unsafe {
                if hard_empty {
                    let _ = K32EmptyWorkingSet(handle);
                }
                let _ = SetProcessWorkingSetSize(handle, usize::MAX, usize::MAX);
                let _ = CloseHandle(handle);
            }
        }
    }
}

#[cfg(not(target_os = "windows"))]
fn trim_process_tree_working_set(_root_pids: &[u32], _hard_empty: bool) {}

fn post_sidecar_trim_memory(port: u16) {
    if port == 0 {
        return;
    }
    let addr: std::net::SocketAddr = ([127, 0, 0, 1], port).into();
    if let Ok(mut stream) = TcpStream::connect_timeout(&addr, Duration::from_millis(200)) {
        let _ = stream.set_write_timeout(Some(Duration::from_millis(200)));
        let _ = stream.set_read_timeout(Some(Duration::from_millis(200)));
        let req = format!(
            "POST /api/internal/trim-memory HTTP/1.1\r\nHost: 127.0.0.1:{}\r\nContent-Length: 0\r\nConnection: close\r\n\r\n",
            port
        );
        let _ = stream.write_all(req.as_bytes());
    }
}

fn dispatch_window_visibility(app: &AppHandle, visible: bool) {
    if let Some(win) = app.get_webview_window("main") {
        let script = if visible {
            "try{window.dispatchEvent(new CustomEvent('pmusic:window-visibility',{detail:{visible:true}}));}catch(e){}"
        } else {
            "try{window.dispatchEvent(new CustomEvent('pmusic:window-visibility',{detail:{visible:false}}));}catch(e){}"
        };
        let _ = win.eval(script);
    }
}

fn dispatch_memory_event(app: &AppHandle, event_name: &str) {
    if let Some(win) = app.get_webview_window("main") {
        let script = format!("try{{window.dispatchEvent(new CustomEvent('{event_name}'));}}catch(e){{}}");
        let _ = win.eval(&script);
    }
}

fn enter_background_memory_mode(app: &AppHandle) {
    let state = app.state::<AppState>();
    state.is_window_hidden.store(true, Ordering::SeqCst);
    let gen_id = state.memory_trim_gen.fetch_add(1, Ordering::SeqCst) + 1;
    dispatch_window_visibility(app, false);

    let app_clone = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_millis(2800));
        let (wv_pid, sidecar_pid, api_port) = {
            let st = app_clone.state::<AppState>();
            if st.is_quitting.load(Ordering::SeqCst)
                || st.memory_trim_gen.load(Ordering::SeqCst) != gen_id
                || !st.is_window_hidden.load(Ordering::SeqCst)
            {
                return;
            }
            (
                st.webview_browser_pid.load(Ordering::Relaxed),
                st.sidecar_pid.load(Ordering::Relaxed),
                st.api_port.load(Ordering::Relaxed),
            )
        };
        set_webview_memory_target_low(&app_clone, true);
        set_webview_visible(&app_clone, false);
        post_sidecar_trim_memory(api_port);
        trim_process_tree_working_set(&[std::process::id(), wv_pid, sidecar_pid], true);

        // Gentle background check every 90s while minimized ("Modo Solo Música"):
        // only flushes/trims if working set actually crept back above 180 MB (avoids page-fault CPU spikes).
        const BG_RETRIM_THRESHOLD_BYTES: u64 = 180 * 1024 * 1024;
        loop {
            std::thread::sleep(Duration::from_secs(90));
            let st = app_clone.state::<AppState>();
            if st.is_quitting.load(Ordering::SeqCst)
                || st.memory_trim_gen.load(Ordering::SeqCst) != gen_id
                || !st.is_window_hidden.load(Ordering::SeqCst)
            {
                return;
            }
            let port_now = st.api_port.load(Ordering::Relaxed);
            let wv_now = st.webview_browser_pid.load(Ordering::Relaxed);
            let side_now = st.sidecar_pid.load(Ordering::Relaxed);
            let total_ws =
                measure_process_tree_working_set_bytes(&[std::process::id(), wv_now, side_now]);
            if total_ws > BG_RETRIM_THRESHOLD_BYTES {
                dispatch_memory_event(&app_clone, "pmusic:background-gc-tick");
                post_sidecar_trim_memory(port_now);
                trim_process_tree_working_set(&[std::process::id(), wv_now, side_now], false);
            }
        }
    });
}

fn exit_background_memory_mode(app: &AppHandle) {
    let state = app.state::<AppState>();
    state.is_window_hidden.store(false, Ordering::SeqCst);
    state.memory_trim_gen.fetch_add(1, Ordering::SeqCst);
    set_webview_visible(app, true);
    set_webview_memory_target_low(app, false);
    dispatch_window_visibility(app, true);
}

fn spawn_active_memory_watchdog(app: &AppHandle) {
    let app_clone = app.clone();
    std::thread::spawn(move || {
        const ACTIVE_FOCUSED_THRESHOLD_BYTES: u64 = 275 * 1024 * 1024;
        const ACTIVE_UNFOCUSED_THRESHOLD_BYTES: u64 = 255 * 1024 * 1024;
        const TRIM_COOLDOWN: Duration = Duration::from_secs(120);
        let mut last_trim_at: Option<Instant> = None;
        loop {
            std::thread::sleep(Duration::from_secs(45));
            let (quitting, hidden, focused, wv_pid, sidecar_pid, api_port) = {
                let st = app_clone.state::<AppState>();
                (
                    st.is_quitting.load(Ordering::SeqCst),
                    st.is_window_hidden.load(Ordering::SeqCst),
                    st.is_window_focused.load(Ordering::SeqCst),
                    st.webview_browser_pid.load(Ordering::Relaxed),
                    st.sidecar_pid.load(Ordering::Relaxed),
                    st.api_port.load(Ordering::Relaxed),
                )
            };
            if quitting {
                return;
            }
            if hidden {
                continue;
            }
            if let Some(prev) = last_trim_at {
                if prev.elapsed() < TRIM_COOLDOWN {
                    continue;
                }
            }
            if wv_pid == 0 {
                capture_webview_browser_pid(&app_clone);
            }
            let total_ws =
                measure_process_tree_working_set_bytes(&[std::process::id(), wv_pid, sidecar_pid]);
            let threshold = if focused {
                ACTIVE_FOCUSED_THRESHOLD_BYTES
            } else {
                ACTIVE_UNFOCUSED_THRESHOLD_BYTES
            };
            if total_ws > threshold {
                last_trim_at = Some(Instant::now());
                dispatch_memory_event(&app_clone, "pmusic:soft-memory-trim");
                post_sidecar_trim_memory(api_port);
                trim_process_tree_working_set(&[std::process::id(), wv_pid, sidecar_pid], false);
            }
        }
    });
}

fn app_data_file(app: &AppHandle, filename: &str) -> Option<PathBuf> {
    let dir = app.path().app_data_dir().ok()?;
    let _ = fs::create_dir_all(&dir);
    Some(dir.join(filename))
}

fn read_vault_map(app: &AppHandle) -> HashMap<String, String> {
    let state = app.state::<AppState>();
    if let Ok(mut cache) = state.vault_cache.lock() {
        if let Some(ref map) = *cache {
            return map.clone();
        }
        let loaded = app_data_file(app, "pmusic-vault.json")
            .and_then(|path| fs::read_to_string(path).ok())
            .and_then(|raw| serde_json::from_str::<HashMap<String, String>>(&raw).ok())
            .unwrap_or_default();
        *cache = Some(loaded.clone());
        return loaded;
    }
    HashMap::new()
}

fn write_vault_map(app: &AppHandle, map: &HashMap<String, String>) {
    {
        let state = app.state::<AppState>();
        let cache_res = state.vault_cache.lock();
        if let Ok(mut cache) = cache_res {
            *cache = Some(map.clone());
        }
    }
    let Some(path) = app_data_file(app, "pmusic-vault.json") else {
        return;
    };
    if let Ok(json) = serde_json::to_string(map) {
        let tmp_path = path.with_extension("json.tmp");
        if fs::write(&tmp_path, &json).is_ok() {
            let _ = fs::rename(&tmp_path, &path);
        } else {
            let _ = fs::write(&path, json);
        }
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

fn spawn_sidecar_instance(
    script_path: &PathBuf,
    node_bin: &str,
    port_ref: &Arc<AtomicU16>,
    sidecar_pid_ref: &Arc<AtomicU32>,
    sidecar_child_ref: &Arc<Mutex<Option<Child>>>,
) -> Option<std::thread::JoinHandle<()>> {
    let mut cmd = Command::new(node_bin);
    cmd.arg("--max-old-space-size=384")
        .arg("--expose-gc")
        .arg("--no-warnings")
        .arg(script_path)
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .stdin(Stdio::null());

    #[cfg(target_os = "windows")]
    {
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }

    let mut child = cmd.spawn().ok()?;
    sidecar_pid_ref.store(child.id(), Ordering::Relaxed);
    let stdout_handle = child.stdout.take().map(|stdout| {
        let port_clone = Arc::clone(port_ref);
        std::thread::spawn(move || {
            let reader = BufReader::new(stdout);
            for line in reader.lines().map_while(Result::ok) {
                if let Some(rest) = line.strip_prefix("PMUSIC_API_PORT=") {
                    if let Ok(parsed) = rest.trim().parse::<u16>() {
                        if parsed > 0 {
                            port_clone.store(parsed, Ordering::Relaxed);
                        }
                    }
                }
            }
        })
    });
    if let Ok(mut guard) = sidecar_child_ref.lock() {
        *guard = Some(child);
    }
    stdout_handle
}

fn spawn_api_sidecar(app: &AppHandle, state: &AppState) {
    let Some(script_path) = resolve_sidecar_script(app) else {
        return;
    };
    let node_bin = resolve_node_executable();
    let port_ref = Arc::clone(&state.api_port);
    let sidecar_pid_ref = Arc::clone(&state.sidecar_pid);
    let sidecar_child_ref = Arc::clone(&state.sidecar_child);
    let quitting_ref = Arc::clone(&state.is_quitting);

    // Run initial spawn synchronously so first invoke from WebView finds sidecar already booting
    let initial_stdout = spawn_sidecar_instance(
        &script_path,
        &node_bin,
        &port_ref,
        &sidecar_pid_ref,
        &sidecar_child_ref,
    );

    std::thread::spawn(move || {
        let mut pending_stdout = initial_stdout;
        let mut restart_timestamps: Vec<std::time::Instant> = Vec::new();
        loop {
            if let Some(h) = pending_stdout.take() {
                let _ = h.join();
            }
            // Wait for current child process to terminate before evaluating restart
            loop {
                if quitting_ref.load(Ordering::SeqCst) {
                    return;
                }
                let exited = {
                    if let Ok(mut guard) = sidecar_child_ref.lock() {
                        match guard.as_mut() {
                            Some(child) => match child.try_wait() {
                                Ok(Some(_status)) => {
                                    *guard = None;
                                    true
                                }
                                Ok(None) => false,
                                Err(_) => {
                                    *guard = None;
                                    true
                                }
                            },
                            None => true,
                        }
                    } else {
                        false
                    }
                };
                if exited {
                    break;
                }
                std::thread::sleep(Duration::from_millis(250));
            }

            sidecar_pid_ref.store(0, Ordering::Relaxed);
            if quitting_ref.load(Ordering::SeqCst) {
                return;
            }

            let now = std::time::Instant::now();
            restart_timestamps.retain(|ts| now.duration_since(*ts) < Duration::from_secs(60));
            if restart_timestamps.len() >= 5 {
                std::thread::sleep(Duration::from_secs(5));
                continue;
            }
            restart_timestamps.push(now);
            std::thread::sleep(Duration::from_millis(750));
            if quitting_ref.load(Ordering::SeqCst) {
                return;
            }
            pending_stdout = spawn_sidecar_instance(
                &script_path,
                &node_bin,
                &port_ref,
                &sidecar_pid_ref,
                &sidecar_child_ref,
            );
        }
    });
}

#[tauri::command]
fn get_api_base_url(state: State<'_, AppState>) -> String {
    let port = state.api_port.load(Ordering::Relaxed);
    format!("http://127.0.0.1:{}", if port > 0 { port } else { 47820 })
}

#[tauri::command]
fn window_minimize(window: Window) {
    let _ = window.minimize();
    enter_background_memory_mode(window.app_handle());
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
fn download_tauri_update(url: String, version: String) -> Result<String, String> {
    let trimmed_url = url.trim();
    if !trimmed_url.starts_with("https://") {
        return Err("URL de actualización inválida (solo HTTPS)".to_string());
    }
    let after_scheme = &trimmed_url["https://".len()..];
    let host = after_scheme
        .split('/')
        .next()
        .unwrap_or("")
        .split(':')
        .next()
        .unwrap_or("")
        .to_ascii_lowercase();
    let allowed_host = host == "github.com"
        || host.ends_with(".github.com")
        || host.ends_with(".githubusercontent.com");
    if !allowed_host {
        return Err("Origen de descarga no permitido".to_string());
    }

    let safe_ver: String = version
        .trim()
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '.' || *c == '_' || *c == '-')
        .take(32)
        .collect();
    let safe_ver = if safe_ver.is_empty() {
        "latest".to_string()
    } else {
        safe_ver
    };

    let dest_path = strip_verbatim_prefix(
        std::env::temp_dir().join(format!("pMusic-Setup-{safe_ver}.exe")),
    );
    let dest_str = dest_path.to_string_lossy().to_string();

    #[cfg(target_os = "windows")]
    {
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        let curl_ok = Command::new("curl.exe")
            .args([
                "-fSL",
                "--retry",
                "2",
                "--connect-timeout",
                "20",
                "--max-time",
                "180",
                "-o",
                &dest_str,
                trimmed_url,
            ])
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .creation_flags(CREATE_NO_WINDOW)
            .status()
            .map(|s| s.success())
            .unwrap_or(false);

        let size_after_curl = fs::metadata(&dest_path).map(|m| m.len()).unwrap_or(0);
        if !curl_ok || size_after_curl < 100_000 {
            let escaped_url = trimmed_url.replace('\'', "''");
            let escaped_dest = dest_str.replace('\'', "''");
            let ps_script = format!(
                "[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12; Invoke-WebRequest -UseBasicParsing -Uri '{escaped_url}' -OutFile '{escaped_dest}'"
            );
            let _ = Command::new("powershell.exe")
                .args([
                    "-NoProfile",
                    "-NonInteractive",
                    "-WindowStyle",
                    "Hidden",
                    "-Command",
                    &ps_script,
                ])
                .stdin(Stdio::null())
                .stdout(Stdio::null())
                .stderr(Stdio::null())
                .creation_flags(CREATE_NO_WINDOW)
                .status();
        }
    }

    #[cfg(not(target_os = "windows"))]
    {
        let _ = Command::new("curl")
            .args(["-fSL", "--max-time", "180", "-o", &dest_str, trimmed_url])
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status();
    }

    let final_size = fs::metadata(&dest_path).map(|m| m.len()).unwrap_or(0);
    if final_size < 100_000 {
        let _ = fs::remove_file(&dest_path);
        return Err("No se pudo descargar el instalador completo".to_string());
    }
    Ok(dest_str)
}

#[tauri::command]
fn launch_installer_and_exit(app: AppHandle, installer_path: String) -> Result<bool, String> {
    let raw_path = PathBuf::from(installer_path.trim());
    let canonical = fs::canonicalize(&raw_path).map_err(|e| format!("Instalador inválido: {}", e))?;
    let temp_dir = fs::canonicalize(std::env::temp_dir()).unwrap_or_else(|_| std::env::temp_dir());
    if !canonical.starts_with(&temp_dir) {
        return Err("Ruta de instalador fuera del directorio temporal".to_string());
    }
    let is_exe = canonical
        .extension()
        .and_then(|s| s.to_str())
        .map(|s| s.eq_ignore_ascii_case("exe"))
        .unwrap_or(false);
    if !is_exe || !canonical.exists() {
        return Err("El archivo de actualización .exe no existe".to_string());
    }

    let state = app.state::<AppState>();
    state.is_quitting.store(true, Ordering::SeqCst);
    state.sidecar_pid.store(0, Ordering::Relaxed);
    if let Ok(mut guard) = state.sidecar_child.lock() {
        if let Some(mut child) = guard.take() {
            let _ = child.kill();
        }
    }

    #[cfg(target_os = "windows")]
    {
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        let clean_installer = strip_verbatim_prefix(canonical.clone());
        let installer_escaped = clean_installer.to_string_lossy().replace('\'', "''");
        let relaunch_escaped = std::env::current_exe()
            .ok()
            .map(strip_verbatim_prefix)
            .map(|p| p.to_string_lossy().to_string())
            .unwrap_or_default()
            .replace('\'', "''");
        let current_pid = std::process::id();
        let ps_script = format!(
            "Wait-Process -Id {pid} -Timeout 15 -ErrorAction SilentlyContinue; Start-Sleep -Milliseconds 350; Start-Process -FilePath '{inst}' -ArgumentList '/S' -Wait -WindowStyle Hidden; $exe = '{relaunch}'; if (-not $exe -or -not (Test-Path $exe)) {{ $exe = Join-Path $env:LOCALAPPDATA 'pMusic\\pMusic.exe' }}; if (Test-Path $exe) {{ Start-Process -FilePath $exe }}",
            pid = current_pid,
            inst = installer_escaped,
            relaunch = relaunch_escaped
        );
        let mut cmd = Command::new("powershell.exe");
        cmd.args([
            "-NoProfile",
            "-NonInteractive",
            "-WindowStyle",
            "Hidden",
            "-Command",
            &ps_script,
        ])
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .creation_flags(CREATE_NO_WINDOW);
        cmd.spawn()
            .map_err(|e| format!("No se pudo iniciar la actualización silenciosa: {}", e))?;
    }

    #[cfg(not(target_os = "windows"))]
    {
        Command::new(&canonical)
            .spawn()
            .map_err(|e| format!("No se pudo iniciar el instalador: {}", e))?;
    }

    let app_handle = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_millis(120));
        app_handle.exit(0);
    });
    Ok(true)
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

fn percent_decode_utf8(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let Ok(hex) = std::str::from_utf8(&bytes[i + 1..i + 3]) {
                if let Ok(val) = u8::from_str_radix(hex, 16) {
                    out.push(val);
                    i += 3;
                    continue;
                }
            }
        } else if bytes[i] == b'+' {
            out.push(b' ');
            i += 1;
            continue;
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

fn extract_query_param(query: &str, key: &str) -> Option<String> {
    for pair in query.split('&') {
        let mut parts = pair.splitn(2, '=');
        let k = parts.next().unwrap_or("");
        if k == key {
            let v = parts.next().unwrap_or("");
            return Some(percent_decode_utf8(v));
        }
    }
    None
}

fn write_http_response(stream: &mut TcpStream, status: &str, content_type: &str, body: &str) {
    let header = format!(
        "HTTP/1.1 {}\r\nContent-Type: {}\r\nContent-Length: {}\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n",
        status,
        content_type,
        body.as_bytes().len()
    );
    let _ = stream.write_all(header.as_bytes());
    let _ = stream.write_all(body.as_bytes());
    let _ = stream.flush();
}

fn handle_oauth_callback_hit(app: &AppHandle, callback_url: String) {
    {
        let state = app.state::<AppState>();
        let guard_res = state.pending_auth_callback.lock();
        if let Ok(mut guard) = guard_res {
            *guard = Some(callback_url.clone());
        }
    }
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.unminimize();
        let _ = win.show();
        let _ = win.set_focus();
        if let Ok(json_url) = serde_json::to_string(&callback_url) {
            let script = format!(
                "if (typeof window.__pmusicHandleAuthCallback === 'function') {{ window.__pmusicHandleAuthCallback({}); }}",
                json_url
            );
            let _ = win.eval(&script);
        }
    }
}

#[tauri::command]
fn start_oauth_loopback(app: AppHandle) -> Result<String, String> {
    let listener = TcpListener::bind("127.0.0.1:0").map_err(|e| e.to_string())?;
    let port = listener.local_addr().map_err(|e| e.to_string())?.port();
    let _ = listener.set_nonblocking(true);
    let redirect_url = format!("http://127.0.0.1:{}/auth/callback", port);
    let app_handle = app.clone();

    std::thread::spawn(move || {
        let deadline = Instant::now() + Duration::from_secs(300);
        let mut handled = 0usize;
        let success_html = r#"<!doctype html><html lang="es"><head><meta charset="utf-8"><title>pMusic</title><style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#070709;color:#fff;font-family:system-ui,sans-serif}div{text-align:center;padding:32px}h1{font-size:22px;margin:0 0 8px}p{color:rgba(255,255,255,.65);font-size:14px;margin:0}</style></head><body><div><h1>¡Sesión iniciada correctamente!</h1><p>Ya puedes cerrar esta pestaña y volver a pMusic.</p></div></body></html>"#;
        let hash_bridge_html = r#"<!doctype html><html lang="es"><head><meta charset="utf-8"><title>pMusic</title><style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#070709;color:#fff;font-family:system-ui,sans-serif}div{text-align:center;padding:32px}p{color:rgba(255,255,255,.72);font-size:14px}</style></head><body><div><p id="msg">Completando acceso con pMusic…</p></div><script>(function(){var href=window.location.href;fetch('/auth/complete?url='+encodeURIComponent(href)).then(function(){document.getElementById('msg').textContent='¡Sesión iniciada correctamente! Ya puedes cerrar esta pestaña y volver a pMusic.';}).catch(function(){document.getElementById('msg').textContent='Vuelve a pMusic para completar el acceso.';});})();</script></body></html>"#;

        while Instant::now() < deadline && handled < 6 {
            match listener.accept() {
                Ok((mut stream, _)) => {
                    handled += 1;
                    let _ = stream.set_nonblocking(false);
                    let _ = stream.set_read_timeout(Some(Duration::from_secs(5)));
                    let mut buf = [0u8; 8192];
                    let n = stream.read(&mut buf).unwrap_or(0);
                    let req = String::from_utf8_lossy(&buf[..n]);
                    let first_line = req.lines().next().unwrap_or("");
                    let target = first_line.split_whitespace().nth(1).unwrap_or("/");
                    let (path, query) = match target.split_once('?') {
                        Some((p, q)) => (p, q),
                        None => (target, ""),
                    };

                    if path == "/favicon.ico" {
                        write_http_response(&mut stream, "204 No Content", "text/plain; charset=utf-8", "");
                        continue;
                    }
                    if path == "/auth/complete" {
                        if let Some(cb) = extract_query_param(query, "url") {
                            if cb.starts_with("http://127.0.0.1:") || cb.starts_with("pmusic://") {
                                handle_oauth_callback_hit(&app_handle, cb);
                            }
                        }
                        write_http_response(&mut stream, "200 OK", "text/plain; charset=utf-8", "ok");
                        break;
                    }
                    if path == "/auth/callback" {
                        let has_code_or_err = extract_query_param(query, "code").is_some()
                            || extract_query_param(query, "error").is_some()
                            || extract_query_param(query, "error_description").is_some();
                        if has_code_or_err {
                            let full_cb = format!("http://127.0.0.1:{}{}", port, target);
                            handle_oauth_callback_hit(&app_handle, full_cb);
                            write_http_response(
                                &mut stream,
                                "200 OK",
                                "text/html; charset=utf-8",
                                success_html,
                            );
                            break;
                        }
                        write_http_response(
                            &mut stream,
                            "200 OK",
                            "text/html; charset=utf-8",
                            hash_bridge_html,
                        );
                        continue;
                    }

                    write_http_response(&mut stream, "404 Not Found", "text/plain; charset=utf-8", "not found");
                }
                Err(ref e) if e.kind() == std::io::ErrorKind::WouldBlock => {
                    std::thread::sleep(Duration::from_millis(50));
                }
                Err(_) => break,
            }
        }
    });

    Ok(redirect_url)
}

#[tauri::command]
fn consume_pending_auth_callback(state: State<'_, AppState>) -> Option<String> {
    if let Ok(mut guard) = state.pending_auth_callback.lock() {
        return guard.take();
    }
    None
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

#[tauri::command]
fn update_media_session(state: State<'_, AppState>, payload: NativeMediaSessionPayload) {
    let Ok(mut guard) = state.media_controls.lock() else {
        return;
    };
    let Some(controls) = guard.as_mut() else {
        return;
    };

    if payload.title.trim().is_empty() {
        let _ = controls.set_playback(MediaPlayback::Stopped);
        return;
    }

    let artist_opt = if payload.artist.trim().is_empty() {
        None
    } else {
        Some(payload.artist.as_str())
    };
    let album_opt = if payload.album.trim().is_empty() {
        None
    } else {
        Some(payload.album.as_str())
    };
    let cover_opt = if payload.cover_url.trim().is_empty() {
        None
    } else {
        Some(payload.cover_url.as_str())
    };
    let duration_opt = if payload.duration_sec.is_finite() && payload.duration_sec > 0.0 {
        Some(Duration::from_secs_f64(payload.duration_sec))
    } else {
        None
    };

    let _ = controls.set_metadata(MediaMetadata {
        title: Some(payload.title.as_str()),
        artist: artist_opt,
        album: album_opt,
        cover_url: cover_opt,
        duration: duration_opt,
    });

    let progress = if payload.position_sec.is_finite() && payload.position_sec >= 0.0 {
        Some(MediaPosition(Duration::from_secs_f64(payload.position_sec)))
    } else {
        None
    };
    let playback = if payload.is_playing {
        MediaPlayback::Playing { progress }
    } else {
        MediaPlayback::Paused { progress }
    };
    let _ = controls.set_playback(playback);
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app_state = AppState {
        api_port: Arc::new(AtomicU16::new(47820)),
        sidecar_child: Arc::new(Mutex::new(None)),
        sidecar_pid: Arc::new(AtomicU32::new(0)),
        webview_browser_pid: Arc::new(AtomicU32::new(0)),
        is_quitting: Arc::new(AtomicBool::new(false)),
        is_window_hidden: Arc::new(AtomicBool::new(false)),
        is_window_focused: Arc::new(AtomicBool::new(true)),
        memory_trim_gen: Arc::new(AtomicU64::new(0)),
        unfocused_gen: Arc::new(AtomicU64::new(0)),
        last_maximized: Arc::new(AtomicBool::new(false)),
        pending_auth_callback: Arc::new(Mutex::new(None)),
        vault_cache: Arc::new(Mutex::new(None)),
        media_controls: Arc::new(Mutex::new(None)),
    };

    let sidecar_for_exit = Arc::clone(&app_state.sidecar_child);
    let quitting_for_tray = Arc::clone(&app_state.is_quitting);
    let quitting_for_exit = Arc::clone(&app_state.is_quitting);

    let app = tauri::Builder::default()
        .manage(app_state)
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            show_and_focus_main_window(app);
        }))
        .setup(move |app| {
            let handle = app.handle();
            let state = app.state::<AppState>();
            spawn_api_sidecar(handle, &state);
            show_and_focus_main_window(handle);
            capture_webview_browser_pid(handle);
            spawn_active_memory_watchdog(handle);

            #[cfg(target_os = "windows")]
            let hwnd = app.get_webview_window("main").and_then(|win| {
                win.window_handle().ok().and_then(|win_handle| match win_handle.as_raw() {
                    RawWindowHandle::Win32(h) => Some(h.hwnd.get() as *mut std::ffi::c_void),
                    _ => None,
                })
            });
            #[cfg(not(target_os = "windows"))]
            let hwnd = None;

            if let Ok(mut controls) = MediaControls::new(PlatformConfig {
                dbus_name: "es.pmusic.desktop",
                display_name: "pMusic",
                hwnd,
            }) {
                let app_handle_for_media = handle.clone();
                if controls
                    .attach(move |event: MediaControlEvent| {
                        let js_call = match event {
                            MediaControlEvent::Play => {
                                Some("window.__pmusicNativeMediaAction&&window.__pmusicNativeMediaAction('play')".to_string())
                            }
                            MediaControlEvent::Pause => {
                                Some("window.__pmusicNativeMediaAction&&window.__pmusicNativeMediaAction('pause')".to_string())
                            }
                            MediaControlEvent::Toggle => {
                                Some("window.__pmusicNativeMediaAction&&window.__pmusicNativeMediaAction('toggle')".to_string())
                            }
                            MediaControlEvent::Next => {
                                Some("window.__pmusicNativeMediaAction&&window.__pmusicNativeMediaAction('nexttrack')".to_string())
                            }
                            MediaControlEvent::Previous => {
                                Some("window.__pmusicNativeMediaAction&&window.__pmusicNativeMediaAction('previoustrack')".to_string())
                            }
                            MediaControlEvent::Stop => {
                                Some("window.__pmusicNativeMediaAction&&window.__pmusicNativeMediaAction('stop')".to_string())
                            }
                            MediaControlEvent::SetPosition(MediaPosition(pos)) => {
                                Some(format!(
                                    "window.__pmusicNativeMediaAction&&window.__pmusicNativeMediaAction('seekto',{:.3})",
                                    pos.as_secs_f64()
                                ))
                            }
                            _ => None,
                        };
                        if let Some(call) = js_call {
                            if let Some(win) = app_handle_for_media.get_webview_window("main") {
                                let _ = win.eval(&format!("try{{{call}}}catch(e){{}}"));
                            }
                        }
                    })
                    .is_ok()
                {
                    if let Ok(mut guard) = state.media_controls.lock() {
                        *guard = Some(controls);
                    }
                }
            }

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
                                        show_and_focus_main_window(app);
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
                                    show_and_focus_main_window(tray.app_handle());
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
                        enter_background_memory_mode(app);
                    }
                }
                WindowEvent::Resized(_) => {
                    let is_max = window.is_maximized().unwrap_or(false);
                    let prev = state.last_maximized.swap(is_max, Ordering::SeqCst);
                    if prev != is_max {
                        let _ = app.emit("pmusic:window-maximized", is_max);
                    }
                    let is_min = window.is_minimized().unwrap_or(false);
                    if is_min && !state.is_window_hidden.load(Ordering::SeqCst) {
                        enter_background_memory_mode(app);
                    } else if !is_min
                        && state.is_window_hidden.load(Ordering::SeqCst)
                        && window.is_visible().unwrap_or(true)
                    {
                        exit_background_memory_mode(app);
                    }
                }
                WindowEvent::Focused(true) => {
                    state.is_window_focused.store(true, Ordering::SeqCst);
                    state.unfocused_gen.fetch_add(1, Ordering::SeqCst);
                    if state.is_window_hidden.load(Ordering::SeqCst) {
                        exit_background_memory_mode(app);
                    } else {
                        set_webview_memory_target_low(app, false);
                    }
                }
                WindowEvent::Focused(false) => {
                    state.is_window_focused.store(false, Ordering::SeqCst);
                    let u_gen = state.unfocused_gen.fetch_add(1, Ordering::SeqCst) + 1;
                    let app_clone = app.clone();
                    std::thread::spawn(move || {
                        std::thread::sleep(Duration::from_secs(30));
                        let (wv_pid, sidecar_pid, api_port) = {
                            let st = app_clone.state::<AppState>();
                            if st.is_quitting.load(Ordering::SeqCst)
                                || st.is_window_focused.load(Ordering::SeqCst)
                                || st.unfocused_gen.load(Ordering::SeqCst) != u_gen
                            {
                                return;
                            }
                            (
                                st.webview_browser_pid.load(Ordering::Relaxed),
                                st.sidecar_pid.load(Ordering::Relaxed),
                                st.api_port.load(Ordering::Relaxed),
                            )
                        };
                        let total_ws = measure_process_tree_working_set_bytes(&[
                            std::process::id(),
                            wv_pid,
                            sidecar_pid,
                        ]);
                        if total_ws > 250 * 1024 * 1024 {
                            dispatch_memory_event(&app_clone, "pmusic:soft-memory-trim");
                            post_sidecar_trim_memory(api_port);
                            trim_process_tree_working_set(
                                &[std::process::id(), wv_pid, sidecar_pid],
                                false,
                            );
                        }
                    });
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
            start_oauth_loopback,
            consume_pending_auth_callback,
            vault_get,
            vault_set,
            vault_remove,
            read_prefs_file,
            write_prefs_file,
            clear_auth_state,
            get_desktop_tray_prefs,
            set_desktop_tray_prefs,
            update_media_session,
            download_tauri_update,
            launch_installer_and_exit,
        ])
        .build(tauri::generate_context!())
        .expect("error while building pMusic Tauri shell");

    app.run(move |_app_handle, event| {
        if let RunEvent::Exit = event {
            quitting_for_exit.store(true, Ordering::SeqCst);
            if let Ok(mut guard) = sidecar_for_exit.lock() {
                if let Some(mut child) = guard.take() {
                    let _ = child.kill();
                }
            }
        }
    });
}
