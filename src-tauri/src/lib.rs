use serde::Serialize;
use serde_json::{json, Value};
use std::borrow::Borrow;
use tauri::{
    plugin::{Builder as PluginBuilder, TauriPlugin},
    DragDropEvent, Manager, Runtime, Webview, WebviewEvent,
};
use tauri_plugin_deep_link::DeepLinkExt;

#[cfg(not(debug_assertions))]
const PRODUCTION_URL: &str = env!(
    "CANVAS_DESKTOP_URL",
    "release builds must be started through `npm run desktop:build` with CANVAS_DESKTOP_URL set"
);

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct NativeDropPayload {
    paths: Vec<String>,
    position: Option<DropPosition>,
}

#[derive(Serialize)]
struct DropPosition {
    x: f64,
    y: f64,
}

fn desktop_bridge<R: Runtime>() -> TauriPlugin<R> {
    PluginBuilder::new("canvas-desktop-bridge")
        .js_init_script(include_str!("../bridge.js"))
        .on_navigation(|_webview, url| navigation_is_allowed(url))
        .build()
}

fn navigation_is_allowed(url: &tauri::Url) -> bool {
    if matches!(url.scheme(), "tauri" | "https") && url.host_str() == Some("tauri.localhost") {
        return true;
    }

    #[cfg(debug_assertions)]
    {
        return url.scheme() == "http"
            && matches!(url.host_str(), Some("localhost" | "127.0.0.1"))
            && url.port_or_known_default() == Some(3000);
    }

    #[cfg(not(debug_assertions))]
    {
        let Ok(configured) = tauri::Url::parse(PRODUCTION_URL) else {
            return false;
        };

        url.scheme() == configured.scheme()
            && url.host_str() == configured.host_str()
            && url.port_or_known_default() == configured.port_or_known_default()
    }
}

fn dispatch_to_webview<R: Runtime>(webview: &Webview<R>, event: &str, detail: &Value) {
    let Ok(event) = serde_json::to_string(event) else {
        return;
    };
    let Ok(detail) = serde_json::to_string(detail) else {
        return;
    };

    let script = format!(
        "globalThis.__CANVAS_DESKTOP_BRIDGE__?.dispatch({event}, {detail});"
    );
    let _ = webview.eval(&script);
}

fn dispatch_to_main<R: Runtime>(app: &tauri::AppHandle<R>, event: &str, detail: &Value) {
    if let Some(window) = app.get_webview_window("main") {
        dispatch_to_webview(window.as_ref(), event, detail);
    }
}

fn handle_native_drop<R: Runtime>(webview: &Webview<R>, event: &DragDropEvent) {
    let (name, payload) = match event {
        DragDropEvent::Enter { paths, position } => (
            "file-enter",
            NativeDropPayload {
                paths: paths
                    .iter()
                    .map(|path| path.to_string_lossy().into_owned())
                    .collect(),
                position: Some(DropPosition {
                    x: position.x,
                    y: position.y,
                }),
            },
        ),
        DragDropEvent::Over { position } => (
            "file-over",
            NativeDropPayload {
                paths: Vec::new(),
                position: Some(DropPosition {
                    x: position.x,
                    y: position.y,
                }),
            },
        ),
        DragDropEvent::Drop { paths, position } => (
            "file-drop",
            NativeDropPayload {
                paths: paths
                    .iter()
                    .map(|path| path.to_string_lossy().into_owned())
                    .collect(),
                position: Some(DropPosition {
                    x: position.x,
                    y: position.y,
                }),
            },
        ),
        DragDropEvent::Leave => (
            "file-leave",
            NativeDropPayload {
                paths: Vec::new(),
                position: None,
            },
        ),
        _ => return,
    };

    if let Ok(payload) = serde_json::to_value(payload) {
        dispatch_to_webview(webview, name, &payload);
    }
}

fn is_supported_deep_link(url: &tauri::Url) -> bool {
    url.scheme() == "canvas"
        && matches!(url.host_str(), Some("workspace" | "open" | "add"))
        && url.username().is_empty()
        && url.password().is_none()
}

fn dispatch_deep_links<R: Runtime, I>(app: &tauri::AppHandle<R>, urls: I)
where
    I: IntoIterator,
    I::Item: Borrow<tauri::Url>,
{
    for url in urls {
        let url = url.borrow();
        if is_supported_deep_link(url) {
            dispatch_to_main(app, "deep-link", &json!({ "url": url.as_str() }));
        }
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default()
        // This must remain the first registered plugin so a second desktop
        // process can forward deep links to the existing instance.
        .plugin(tauri_plugin_single_instance::init(|app, _argv, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.show();
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }))
        .plugin(desktop_bridge())
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_persisted_scope::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .on_webview_event(|webview, event| {
            if let WebviewEvent::DragDrop(event) = event {
                handle_native_drop(webview, event);
            }
        })
        .setup(|app| {
            #[cfg(any(target_os = "linux", all(debug_assertions, windows)))]
            app.deep_link().register_all()?;

            let app_handle = app.handle().clone();
            app.deep_link().on_open_url(move |event| {
                dispatch_deep_links(&app_handle, event.urls());
            });

            if let Some(urls) = app.deep_link().get_current()? {
                dispatch_deep_links(app.handle(), urls.iter());
            }

            Ok(())
        });

    builder
        .run(tauri::generate_context!())
        .expect("failed to run the Scatterfield desktop application");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn deep_links_are_explicitly_scoped() {
        assert!(is_supported_deep_link(
            &tauri::Url::parse("canvas://workspace/example").unwrap()
        ));
        assert!(is_supported_deep_link(
            &tauri::Url::parse("canvas://add?workspace=example").unwrap()
        ));
        assert!(!is_supported_deep_link(
            &tauri::Url::parse("https://example.com/workspace/example").unwrap()
        ));
        assert!(!is_supported_deep_link(
            &tauri::Url::parse("canvas://settings").unwrap()
        ));
    }
}
