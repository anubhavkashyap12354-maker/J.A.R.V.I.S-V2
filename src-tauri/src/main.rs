#![windows_subsystem = "windows"]

mod host;

use host::Host;
use serde_json::Value;
use tauri::{
    ipc::Channel,
    menu::{Menu, MenuItem},
    tray::TrayIconBuilder,
    AppHandle, Manager, State,
};

fn show(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

#[tauri::command]
fn connected(owner: State<'_, Host>) -> bool {
    owner.ready()
}

#[tauri::command]
fn reconnect(app: AppHandle, owner: State<'_, Host>) -> Result<(), ()> {
    owner.start(&app)
}

#[tauri::command]
fn request(
    owner: State<'_, Host>,
    id: String,
    kind: String,
    data: Value,
    events: Channel<Value>,
) -> Result<(), ()> {
    owner.send(id, kind, data, events)
}

#[tauri::command]
fn hide_to_tray(window: tauri::WebviewWindow) -> Result<(), ()> {
    window.hide().map_err(|_| ())
}

fn main() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| show(app)))
        .manage(Host::default())
        .invoke_handler(tauri::generate_handler![
            connected, reconnect, request, hide_to_tray
        ])
        .setup(|app| {
            let open = MenuItem::with_id(app, "show", "Show J.A.R.V.I.S. V2", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&open, &quit])?;
            TrayIconBuilder::new()
                .icon(app.default_window_icon().unwrap().clone())
                .tooltip("J.A.R.V.I.S. V2")
                .menu(&menu)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "show" => show(app),
                    "quit" => app.exit(0),
                    _ => {}
                })
                .build(app)?;
            // Keep the UI available for an explicit retry after startup failure.
            let _ = app.state::<Host>().start(app.handle());
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("Desktop initialization failed");

    app.run(|app, event| {
        if matches!(event, tauri::RunEvent::Exit) {
            app.state::<Host>().shutdown();
        }
    });
}
