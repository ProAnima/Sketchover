//! Свои данные человека (ProAnima Brand, `set-data`): выгрузка в JSON и удаление. Всё хранится
//! только на этом компьютере: настройки с номером установки и статистика, которая ждёт отправки.

use std::fs;

use serde::Serialize;
use serde_json::Value;
use tauri::{AppHandle, State};

use crate::files;
use crate::settings::{Settings, Store};
use crate::{apply_settings, overlay, stats};

const EXPORT_NAME: &str = "Sketchover-data.json";

#[derive(Serialize)]
struct Export {
    product: &'static str,
    version: String,
    settings: Settings,
    /// `null` — статистика выключена или всё уже отправлено.
    statistics: Option<Value>,
}

/// Имя сохранённого файла или `None`, если диалог закрыли.
#[tauri::command]
pub async fn export_data(
    app: AppHandle,
    store: State<'_, Store>,
) -> Result<Option<String>, String> {
    let export = Export {
        product: "Sketchover",
        version: app.package_info().version.to_string(),
        settings: store.get(),
        statistics: stats::waiting(&app),
    };
    let json = serde_json::to_vec_pretty(&export).map_err(|e| e.to_string())?;
    let dialog = files::dialog_over_canvas(&app)
        .add_filter("JSON", &["json"])
        .set_file_name(EXPORT_NAME);
    // Блокирующий диалог — в асинхронной команде, то есть не в главном потоке.
    let Some(path) = dialog.blocking_save_file() else {
        return Ok(None);
    };
    let path = path.into_path().map_err(|e| e.to_string())?;
    fs::write(&path, json).map_err(|e| e.to_string())?;
    Ok(path.file_name().map(|n| n.to_string_lossy().into_owned()))
}

/// Стирает данные: дальше всё как при первом запуске, номер установки новый. Сначала настройки,
/// потом очередь: с прежним согласием в неё могло бы попасть новое событие.
#[tauri::command]
pub fn delete_data(
    app: AppHandle,
    store: State<Store>,
    clicks: State<overlay::ClickThrough>,
    stats: State<stats::Stats>,
) {
    apply_settings(&app, &store, &clicks, store.get().erased());
    stats.answered(false);
}
