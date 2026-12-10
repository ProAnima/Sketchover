//! Анонимная статистика для ProAnima Hub: при запуске — `launch`, пока программа работает —
//! `heartbeat` раз в 5 минут (по нему хаб считает онлайн). Уходят только случайный
//! install_id, версия, система и архитектура. Только с согласия: до ответа на вопрос и после
//! отказа не уходит ничего (ProAnima Brand, `stat-consent`). Своей очереди нет — нечего и стирать
//! при выключении: событие без сети просто пропадает.

use std::sync::OnceLock;
use std::thread::Thread;
use std::time::Duration;

use serde_json::{json, Value};
use tauri::{AppHandle, Manager};

use crate::settings::{Settings, Store};

const ENDPOINT: &str = "https://hub.proanima.net/v1/sketchover/events";
const BEAT: Duration = Duration::from_secs(5 * 60);

/// Система в тех же словах, что `{{target}}` у обновлений: хаб сводит их в одну установку.
fn target() -> &'static str {
    match std::env::consts::OS {
        "macos" => "darwin",
        os => os,
    }
}

/// Тело запроса в хаб или `None`, если отправлять нельзя. Единственное место, где решается,
/// уходит ли событие, — поэтому его и проверяют тесты.
fn event(settings: &Settings, kind: &str, version: &str) -> Option<Value> {
    settings.statistics_on().then(|| {
        json!({
            "install_id": settings.install_id,
            "version": version,
            "os": target(),
            "arch": std::env::consts::ARCH,
            "events": [{ "kind": kind }],
        })
    })
}

/// Поток статистики: его будят, когда человек ответил «да» или включил статистику, —
/// чтобы `launch` ушёл сразу, а не через пять минут.
#[derive(Default)]
pub struct Stats(OnceLock<Thread>);

impl Stats {
    pub fn wake(&self) {
        if let Some(thread) = self.0.get() {
            thread.unpark();
        }
    }
}

/// Фоновый поток почти всё время спит. В отладочной сборке не шлём ничего —
/// иначе запуски разработчика попадали бы в статистику.
pub fn start(app: &AppHandle) {
    if cfg!(debug_assertions) {
        return;
    }
    let stats = app.clone();
    let app = app.clone();
    let worker = std::thread::spawn(move || {
        // reqwest собран без своего криптопровайдера — ставим тот же, что плагин обновлений.
        if rustls::crypto::CryptoProvider::get_default().is_none() {
            let _ = rustls::crypto::ring::default_provider().install_default();
        }
        let client = match reqwest::Client::builder()
            .timeout(Duration::from_secs(20))
            .build()
        {
            Ok(client) => client,
            Err(e) => return eprintln!("Статистика выключена: {e}"),
        };
        let version = app.package_info().version.to_string();
        // Номер установки, с которым ушёл `launch`. Выключил и снова включил статистику —
        // номер новый, и для хаба это новая установка: начинаем снова с `launch`.
        let mut launched: Option<String> = None;
        loop {
            let settings = app.state::<Store>().get();
            let kind = if launched.as_ref() == Some(&settings.install_id) {
                "heartbeat"
            } else {
                "launch"
            };
            if let Some(body) = event(&settings, kind, &version) {
                let request = client.post(ENDPOINT).json(&body);
                // reqwest работает только внутри рантайма Tokio: в простом потоке block_on
                // запроса паникует («no reactor running»). Запрос — задачей рантайма Tauri,
                // поток лишь ждёт её.
                let sent =
                    tauri::async_runtime::block_on(tauri::async_runtime::spawn(async move {
                        request.send().await?.error_for_status()
                    }));
                // Нет сети — не беда: следующий пульс через 5 минут.
                match sent {
                    Ok(Ok(_)) => {}
                    Ok(Err(e)) => eprintln!("Статистика не отправлена: {e}"),
                    Err(e) => eprintln!("Статистика не отправлена: {e}"),
                }
                launched = Some(settings.install_id);
            }
            std::thread::park_timeout(BEAT);
        }
    });
    let _ = stats.state::<Stats>().0.set(worker.thread().clone());
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Как при чтении файла: Store::load всегда проверяет настройки.
    fn settings(json: &str) -> Settings {
        serde_json::from_str::<Settings>(json).unwrap().sanitize()
    }

    #[test]
    fn nothing_goes_to_the_hub_before_an_answer() {
        assert!(event(&Settings::default(), "launch", "1.0.0").is_none());
        let s = Settings {
            statistics_enabled: true,
            ..Settings::default()
        };
        assert!(
            event(&s, "launch", "1.0.0").is_none(),
            "включено, но не спрошено"
        );
    }

    #[test]
    fn nothing_goes_to_the_hub_after_a_refusal() {
        let mut s = Settings::default();
        s.set_statistics(false);
        assert!(event(&s, "launch", "1.0.0").is_none());
        assert!(event(&s, "heartbeat", "1.0.0").is_none());
        let old_refusal = settings(r#"{"shareStats":false}"#);
        assert!(event(&old_refusal, "launch", "1.0.0").is_none());
    }

    #[test]
    fn events_go_after_consent_without_content() {
        let mut s = Settings {
            install_id: "3b241101-e2bb-4255-8caf-4136c566a962".into(),
            ..Settings::default()
        };
        s.set_statistics(true);
        let body = event(&s, "launch", "1.2.3").unwrap();
        assert_eq!(body["install_id"], "3b241101-e2bb-4255-8caf-4136c566a962");
        assert_eq!(body["version"], "1.2.3");
        assert_eq!(body["events"][0]["kind"], "launch");
        let mut keys: Vec<_> = body.as_object().unwrap().keys().cloned().collect();
        keys.sort();
        assert_eq!(keys, ["arch", "events", "install_id", "os", "version"]);
        let fresh = settings(r#"{"shareStats":true}"#);
        assert!(
            event(&fresh, "launch", "1.2.3").is_none(),
            "старое «да» — не согласие"
        );
    }
}
