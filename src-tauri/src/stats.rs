//! Анонимная статистика для ProAnima Hub: запуск, обновление, «пульс» раз в 5 минут и длина
//! сеанса. Что уходит, очередь без сети и согласие (ProAnima Brand, `stat-*`) — в общем ядре
//! `client/`; здесь поток, который его будит, и файл `statistics.json` рядом с настройками.

use std::sync::{Arc, OnceLock};
use std::thread::Thread;

use proanima_client::Statistics;
use tauri::{AppHandle, Manager};

use crate::hub::{hub, Http};
use crate::settings::Store;

const FILE: &str = "statistics.json";

/// Пусто в отладочной сборке: иначе запуски разработчика попадали бы в статистику.
#[derive(Default)]
pub struct Stats(OnceLock<(Arc<Statistics>, Thread)>);

impl Stats {
    /// Человек ответил или переключил статистику: «да» уходит сразу, а не через пять минут,
    /// «нет» сразу стирает то, что ждало отправки.
    pub fn answered(&self, enabled: bool) {
        let Some((statistics, thread)) = self.0.get() else {
            return;
        };
        if enabled {
            thread.unpark();
        } else if let Err(e) = statistics.erase() {
            eprintln!("Очередь статистики не стёрта: {e}");
        }
    }
}

/// Что ждёт отправки — для выгрузки своих данных (`data.rs`).
pub fn waiting(app: &AppHandle) -> Option<serde_json::Value> {
    let file = app.path().app_config_dir().ok()?.join(FILE);
    serde_json::from_slice(&std::fs::read(file).ok()?).ok()
}

/// Программа закрывается: сеанс записан в очередь и уйдёт при следующем запуске. Сеть не трогаем.
pub fn finish(app: &AppHandle) {
    if let Some((statistics, _)) = app.state::<Stats>().0.get() {
        statistics.finish(&app.state::<Store>().get().consent());
    }
}

/// Установщик обновления не запустился, и программа работает дальше: статистика тоже.
pub fn resume(app: &AppHandle) {
    if let Some((statistics, _)) = app.state::<Stats>().0.get() {
        statistics.resume();
    }
}

/// Фоновый поток почти всё время спит.
pub fn start(app: &AppHandle) {
    if cfg!(debug_assertions) {
        return;
    }
    let Ok(folder) = app.path().app_config_dir() else {
        return eprintln!("Статистика выключена: нет папки настроек");
    };
    let version = app.package_info().version.to_string();
    let http = match Http::new(&version) {
        Ok(http) => Arc::new(http),
        Err(e) => return eprintln!("Статистика выключена: {e}"),
    };
    let statistics = Arc::new(Statistics::open(hub(&version), &folder.join(FILE)));
    let (worker_app, worker_statistics) = (app.clone(), statistics.clone());
    let worker = std::thread::spawn(move || loop {
        let (app, statistics, http) = (worker_app.clone(), worker_statistics.clone(), http.clone());
        // Запрос — задачей рантайма Tauri, поток лишь ждёт её (см. `Http`).
        let beat = tauri::async_runtime::spawn(async move {
            statistics
                .beat(&*http, || app.state::<Store>().get().consent())
                .await
        });
        let pause = tauri::async_runtime::block_on(beat).unwrap_or(proanima_client::BEAT);
        std::thread::park_timeout(pause);
    });
    let _ = app
        .state::<Stats>()
        .0
        .set((statistics, worker.thread().clone()));
}
