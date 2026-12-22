//! Обновления через ProAnima Hub (Tauri updater; запасной адрес — GitHub Releases).
//! Подпись каждого файла проверяется ключом из `tauri.conf.json`. Канал (`updates.channel`,
//! `stable` или `beta`) уходит в хаб параметром `channel` (ProAnima Brand, `upd-hub`).

use std::sync::Mutex;

use serde::Serialize;
use tauri::{AppHandle, Emitter, State, Url};
use tauri_plugin_updater::{Update, UpdaterExt};

use crate::settings::Store;

/// Найденное обновление ждёт, пока пользователь нажмёт «Обновить».
#[derive(Default)]
pub struct Pending(Mutex<Option<Update>>);

#[derive(Serialize)]
pub struct Found {
    version: String,
    notes: Option<String>,
}

#[derive(Clone, Serialize)]
struct Progress {
    received: u64,
    total: Option<u64>,
}

fn text(e: impl ToString) -> String {
    e.to_string()
}

const HUB: &str =
    "https://hub.proanima.net/v1/sketchover/update/{{target}}/{{arch}}/{{current_version}}";
/// В релизах GitHub только стабильные версии: запасной адрес годится для обоих каналов.
const GITHUB: &str = "https://github.com/ProAnima/Sketchover/releases/latest/download/latest.json";

/// Адреса проверки для канала; `{{…}}` подставляет плагин обновлений.
fn endpoints(channel: &str) -> Vec<Url> {
    [format!("{HUB}?channel={channel}"), GITHUB.into()]
        .iter()
        .filter_map(|u| Url::parse(u).ok())
        .collect()
}

#[tauri::command]
pub async fn check_update(
    app: AppHandle,
    store: State<'_, Store>,
    pending: State<'_, Pending>,
) -> Result<Option<Found>, String> {
    let settings = store.get();
    let closing = app.clone();
    let update = app
        .updater_builder()
        // На Windows установка завершает программу мимо `RunEvent::Exit`: сеанс дописываем здесь.
        // Свой обработчик заменяет стандартный, поэтому уборку Tauri зовём сами.
        .on_before_exit(move || {
            crate::stats::finish(&closing);
            closing.cleanup_before_exit();
        })
        .endpoints(endpoints(&settings.updates_channel))
        .map_err(text)?
        .header("X-Install-Id", settings.install_id)
        .map_err(text)?
        .build()
        .map_err(text)?
        .check()
        .await
        .map_err(text)?;
    let found = update.as_ref().map(|u| Found {
        version: u.version.clone(),
        notes: u.body.clone(),
    });
    *pending.0.lock().unwrap_or_else(|e| e.into_inner()) = update;
    Ok(found)
}

/// Скачивает, ставит и перезапускает приложение. Прогресс — событием `update:progress`.
#[tauri::command]
pub async fn install_update(app: AppHandle, pending: State<'_, Pending>) -> Result<(), String> {
    let update = pending
        .0
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .take()
        .ok_or("none")?;
    let mut received = 0u64;
    update
        .download_and_install(
            |chunk, total| {
                received += chunk as u64;
                let _ = app.emit("update:progress", Progress { received, total });
            },
            || {
                let _ = app.emit("update:installing", ());
            },
        )
        .await
        .map_err(|e| {
            crate::stats::resume(&app);
            text(e)
        })?;
    app.restart()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_channel_goes_to_the_hub() {
        let urls = endpoints("beta");
        assert_eq!(urls.len(), 2, "хаб и запасной GitHub");
        assert_eq!(urls[0].host_str(), Some("hub.proanima.net"));
        assert_eq!(urls[0].query(), Some("channel=beta"));
        assert!(
            urls[0].path().contains("%7B%7Bcurrent_version%7D%7D"),
            "подстановку делает плагин"
        );
        assert_eq!(urls[1].host_str(), Some("github.com"));
    }
}
