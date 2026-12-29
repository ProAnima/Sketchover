//! Процесс ОС: окно-оверлей, трей, глобальный хоткей, настройки, файлы холста, обновления,
//! анонимная статистика.
//! О рисовании здесь ничего не знают — это целиком интерфейс в `src/`.

mod about;
mod capture;
mod data;
mod feedback;
mod files;
mod hotkey;
mod hub;
mod keys;
mod overlay;
mod settings;
mod setup_choice;
mod stats;
mod tray;
mod updates;

use std::collections::BTreeMap;

use serde::Serialize;
use tauri::{AppHandle, Manager, State, WebviewWindow};
use tauri_plugin_autostart::{MacosLauncher, ManagerExt};

use settings::{Settings, Store, LANGS};

/// Номер сборки из `build.rs`.
const BUILD: &str = env!("SKETCHOVER_BUILD");

/// Аргумент автозапуска вместе с системой: тогда стартуем тихо в трее.
/// Запуск вручную (меню «Пуск», ярлык, Launchpad) сразу открывает холст — иначе после
/// установки кажется, что ничего не произошло.
const HIDDEN_ARG: &str = "--hidden";

/// Глобальный хоткей для настроек: сочетание («» — нет) и встало ли оно.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct GlobalKey {
    accelerator: String,
    ok: bool,
}

/// Номер установки для «Конфиденциальности» (`stat-number`).
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct InstallIds {
    install_id: String,
    /// Номер до выключения статистики, пока человек не закрыл сообщение о нём.
    previous_install_id: Option<String>,
}

impl InstallIds {
    fn of(store: &Store) -> Self {
        Self {
            install_id: store.get().install_id,
            previous_install_id: store.previous_id(),
        }
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct AppInfo {
    version: String,
    /// Номер сборки — короткий хэш коммита (`about-version`); «» у сборки без git.
    build: &'static str,
    /// Строка копирайта из `tauri.conf.json` (`name.copyright` бренда) — для «О программе».
    copyright: String,
    os: &'static str,
    /// `system` или код языка из набора бренда.
    language: String,
    /// Главный глобальный хоткей — его показывают памятка, обучение и подсказки.
    hotkey: String,
    hotkey_ok: bool,
    /// Все глобальные хоткеи по действиям: `show`, `mode`, `hide`.
    globals: BTreeMap<&'static str, GlobalKey>,
    autostart: bool,
    updates_auto: bool,
    updates_channel: String,
    statistics_enabled: bool,
    /// Ответил ли человек на вопрос о статистике: нет — интерфейс спросит.
    statistics_asked: bool,
    #[serde(flatten)]
    install_ids: InstallIds,
    keys: BTreeMap<String, String>,
    hold_key: String,
    tap_key: String,
    onboarded: bool,
    /// Работают ли удержание и двойной тап на этой системе (опрос клавиш).
    hold_supported: bool,
    /// Холст уже показан: при ручном запуске окно появляется раньше, чем интерфейс
    /// подписался на `overlay:show`, — и интерфейс встречает показ сам.
    visible: bool,
}

#[tauri::command]
fn get_settings(app: AppHandle, store: State<Store>, hotkeys: State<hotkey::Hotkeys>) -> AppInfo {
    let s = store.get();
    let globals: BTreeMap<_, _> = hotkey::ACTIONS
        .into_iter()
        .map(|a| {
            let (accelerator, ok) = hotkeys.status(a);
            (a.name(), GlobalKey { accelerator, ok })
        })
        .collect();
    let (hotkey, hotkey_ok) = hotkeys.status(hotkey::Action::Show);
    AppInfo {
        version: app.package_info().version.to_string(),
        build: BUILD,
        copyright: app.config().bundle.copyright.clone().unwrap_or_default(),
        os: std::env::consts::OS,
        language: s.language,
        hotkey,
        hotkey_ok,
        globals,
        autostart: app.autolaunch().is_enabled().unwrap_or(false),
        updates_auto: s.updates_auto,
        updates_channel: s.updates_channel,
        statistics_enabled: s.statistics_enabled,
        statistics_asked: s.statistics_asked,
        install_ids: InstallIds::of(&store),
        keys: s.keys,
        hold_key: s.hold_key,
        tap_key: s.tap_key,
        onboarded: s.onboarded,
        hold_supported: keys::poll(keys::Modifier::Off, keys::Modifier::Off).is_some(),
        visible: app
            .get_webview_window(overlay::LABEL)
            .and_then(|w| w.is_visible().ok())
            .unwrap_or(false),
    }
}

#[tauri::command]
fn set_language(
    store: State<Store>,
    tray: State<tray::Tray>,
    language: String,
    labels: tray::Labels,
) -> Result<(), String> {
    if !settings::valid_language(&language) {
        return Err("invalid".into());
    }
    store.update(|s| s.language = language);
    tray.set_labels(&labels);
    Ok(())
}

/// Глобальный хоткей действия (`show`, `mode`, `hide`); «» — убрать (кроме `show`).
/// Ошибка — код для `settings.hotkey.<код>`: `invalid`, `used`, `taken`.
#[tauri::command]
fn set_global_hotkey(
    app: AppHandle,
    store: State<Store>,
    action: String,
    accelerator: String,
) -> Result<(), String> {
    let action = hotkey::Action::parse(&action).ok_or("invalid")?;
    hotkey::set(&app, action, &accelerator)?;
    store.update(|s| match action {
        hotkey::Action::Show => s.hotkey = accelerator,
        hotkey::Action::Mode => s.hotkey_mode = accelerator,
        hotkey::Action::Hide => s.hotkey_hide = accelerator,
    });
    Ok(())
}

#[tauri::command]
fn set_autostart(app: AppHandle, enabled: bool) -> Result<(), String> {
    let launcher = app.autolaunch();
    let result = if enabled {
        launcher.enable()
    } else {
        launcher.disable()
    };
    result.map_err(|e| e.to_string())
}

#[tauri::command]
fn set_auto_update(store: State<Store>, enabled: bool) {
    store.update(|s| s.updates_auto = enabled);
}

/// Канал обновлений: `stable` или `beta`.
#[tauri::command]
fn set_update_channel(store: State<Store>, channel: String) -> Result<(), String> {
    if !settings::CHANNELS.contains(&channel.as_str()) {
        return Err("invalid".into());
    }
    store.update(|s| s.updates_channel = channel);
    Ok(())
}

/// Обращение в ProAnima Hub. Картинка холста — PNG строкой base64, если человек отметил галочку.
/// Ответ — номер обращения, ошибка — код (`feedback.failed`, `feedback.rate_limited`…).
#[tauri::command]
async fn send_feedback(
    app: AppHandle,
    message: String,
    email: String,
    image: Option<String>,
    language: String,
) -> Result<String, String> {
    use base64::Engine;
    if !LANGS.contains(&language.as_str()) {
        return Err("feedback.invalid".into());
    }
    let image = match image {
        Some(text) => Some(
            base64::engine::general_purpose::STANDARD
                .decode(text)
                .map_err(|_| "feedback.file_type")?,
        ),
        None => None,
    };
    let version = app.package_info().version.to_string();
    feedback::send(message, email, image, language, &version).await
}

/// Ссылка «О программе» по виду (`site`, `changes`, `legal`, `privacy`) на языке интерфейса.
#[tauri::command]
fn open_link(app: AppHandle, kind: String, language: String) -> Result<(), String> {
    if !LANGS.contains(&language.as_str()) {
        return Err("invalid".into());
    }
    let url = about::link(&kind, &language).ok_or("invalid")?;
    about::open(&app, &url)
}

/// «Лицензии третьих сторон»: текст списка, собранного при сборке.
#[tauri::command]
fn about_licences(app: AppHandle) -> Result<String, String> {
    about::licences(&app)
}

/// «Скопировать сведения»: версия, сборка, канал, система и язык интерфейса — в буфер обмена.
#[tauri::command]
fn copy_details(app: AppHandle, store: State<Store>, language: String) -> Result<(), String> {
    if !LANGS.contains(&language.as_str()) {
        return Err("invalid".into());
    }
    let version = app.package_info().version.to_string();
    let text = about::details(&version, BUILD, &store.get().updates_channel, &language);
    about::copy(&app, text)
}

/// Настройки целиком взамен прежних, с клавишами по умолчанию: глобальные хоткеи и клавиши
/// удержания встают сразу. Интерфейс после этого перечитывает настройки.
fn apply_settings(app: &AppHandle, store: &Store, clicks: &overlay::ClickThrough, fresh: Settings) {
    // Сначала необязательные: на них может стоять сочетание главного по умолчанию.
    for (action, accelerator) in [
        (hotkey::Action::Mode, &fresh.hotkey_mode),
        (hotkey::Action::Hide, &fresh.hotkey_hide),
        (hotkey::Action::Show, &fresh.hotkey),
    ] {
        if let Err(code) = hotkey::set(app, action, accelerator) {
            eprintln!("Сброс: хоткей {} не встал ({code})", action.name());
        }
    }
    clicks.set_hold(keys::Modifier::HOLD_DEFAULT);
    clicks.set_tap(keys::Modifier::TAP_DEFAULT);
    store.update(|s| *s = fresh);
}

/// «Сбросить настройки»: данные и ответы человека остаются (`Settings::reset`).
#[tauri::command]
fn reset_settings(app: AppHandle, store: State<Store>, clicks: State<overlay::ClickThrough>) {
    apply_settings(&app, &store, &clicks, store.get().reset());
}

/// Ответ на вопрос о статистике и выключатель в настройках — действует сразу. После выключения
/// номер установки другой, прежний окно показывает.
#[tauri::command]
fn set_statistics(store: State<Store>, stats: State<stats::Stats>, enabled: bool) -> InstallIds {
    store.answer(|s| s.set_statistics(enabled));
    stats.answered(enabled);
    InstallIds::of(&store)
}

/// Номер установки — в буфер обмена: нынешний или прежний, из сообщения.
#[tauri::command]
fn copy_install_id(app: AppHandle, store: State<Store>, previous: bool) -> Result<(), String> {
    let ids = InstallIds::of(&store);
    let id = if previous {
        ids.previous_install_id.ok_or("invalid")?
    } else {
        ids.install_id
    };
    about::copy(&app, id)
}

/// Сообщение о прежнем номере закрыли: больше он нигде не хранится. В ответе может быть номер,
/// который был ещё раньше и чьё сообщение не закрывали.
#[tauri::command]
fn forget_previous_install_id(store: State<Store>) -> InstallIds {
    store.forget_previous_id();
    InstallIds::of(&store)
}

/// Переназначенные клавиши холста целиком; интерфейсу не доверяем — проверяем форму.
#[tauri::command]
fn set_keys(store: State<Store>, keys: BTreeMap<String, String>) -> Result<(), String> {
    if !settings::valid_keys(&keys) {
        return Err("invalid".into());
    }
    store.update(|s| s.keys = keys);
    Ok(())
}

#[tauri::command]
fn set_onboarded(store: State<Store>, done: bool) {
    store.update(|s| s.onboarded = done);
}

#[tauri::command]
fn set_tap_key(
    store: State<Store>,
    clicks: State<overlay::ClickThrough>,
    key: String,
) -> Result<(), String> {
    let tap = keys::Modifier::parse(&key).ok_or("invalid")?;
    clicks.set_tap(tap);
    store.update(|s| s.tap_key = key);
    Ok(())
}

#[tauri::command]
fn set_hold_key(
    store: State<Store>,
    clicks: State<overlay::ClickThrough>,
    key: String,
) -> Result<(), String> {
    let hold = keys::Modifier::parse(&key).ok_or("invalid")?;
    clicks.set_hold(hold);
    store.update(|s| s.hold_key = key);
    Ok(())
}

#[tauri::command]
fn set_pass_through(
    app: AppHandle,
    clicks: State<overlay::ClickThrough>,
    enabled: bool,
    panel: overlay::Rect,
) -> Result<(), String> {
    if !panel.is_valid() {
        return Err("invalid".into());
    }
    clicks.set_pass(&app, enabled, panel);
    Ok(())
}

#[tauri::command]
fn focus_window(win: WebviewWindow) {
    overlay::focus(&win);
}

#[tauri::command]
fn hide_overlay(app: AppHandle) {
    overlay::hide(&app);
}

#[tauri::command]
fn quit(app: AppHandle) {
    app.exit(0);
}

/// Программа нужна во время созвона — значит, должна уже ждать в трее. Поэтому автозапуск
/// включаем сами, один раз; выключил в настройках — больше не трогаем. В отладочной сборке —
/// нет, иначе в автозагрузку попал бы exe из target/debug.
fn enable_autostart_once(app: &AppHandle) {
    let store = app.state::<Store>();
    if cfg!(debug_assertions) || store.get().autostart_default_applied {
        return;
    }
    match app.autolaunch().enable() {
        Ok(()) => store.update(|s| s.autostart_default_applied = true),
        Err(e) => eprintln!("Не удалось включить автозапуск: {e}"),
    }
}

pub fn run() {
    tauri::Builder::default()
        // Повторный запуск не плодит копии, а показывает холст.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            overlay::show(app)
        }))
        .plugin(hotkey::plugin())
        .plugin(tauri_plugin_autostart::init(
            MacosLauncher::LaunchAgent,
            Some(vec![HIDDEN_ARG]),
        ))
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_opener::init())
        .manage(overlay::ClickThrough::default())
        .manage(hotkey::Hotkeys::default())
        .manage(updates::Pending::default())
        .manage(stats::Stats::default())
        .setup(|app| {
            // macOS: приложение трея — без иконки в Dock и без меню приложения.
            #[cfg(target_os = "macos")]
            app.set_activation_policy(tauri::ActivationPolicy::Accessory);
            let handle = app.handle();
            let store = Store::load(handle);
            // До первого экрана и до первого события статистики.
            let statistics_off = setup_choice::take_beside_exe(&store);
            let saved = store.get();
            let clicks = app.state::<overlay::ClickThrough>();
            clicks.set_hold(
                keys::Modifier::parse(&saved.hold_key).unwrap_or(keys::Modifier::HOLD_DEFAULT),
            );
            clicks.set_tap(
                keys::Modifier::parse(&saved.tap_key).unwrap_or(keys::Modifier::TAP_DEFAULT),
            );
            app.manage(store);
            overlay::create(handle)?;
            app.manage(tray::create(handle)?);
            // Занятый хоткей не мешает запуску, но без него холст не открыть ничем, кроме трея —
            // поэтому тогда показываем холст и при автозапуске: интерфейс скажет, что делать.
            let hotkey_ok = hotkey::init(
                handle,
                [&saved.hotkey, &saved.hotkey_mode, &saved.hotkey_hide],
            );
            enable_autostart_once(handle);
            stats::start(handle);
            if statistics_off {
                app.state::<stats::Stats>().answered(false);
            }
            if !hotkey_ok || !std::env::args().any(|a| a == HIDDEN_ARG) {
                overlay::show(handle);
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_settings,
            set_language,
            set_global_hotkey,
            set_autostart,
            set_auto_update,
            set_update_channel,
            open_link,
            send_feedback,
            copy_details,
            about_licences,
            reset_settings,
            data::export_data,
            data::delete_data,
            set_statistics,
            copy_install_id,
            forget_previous_install_id,
            set_keys,
            set_tap_key,
            set_hold_key,
            set_onboarded,
            set_pass_through,
            focus_window,
            hide_overlay,
            quit,
            updates::check_update,
            updates::install_update,
            capture::capture_screen,
            files::copy_image,
            files::save_png,
            files::open_png,
        ])
        .build(tauri::generate_context!())
        .expect("не удалось запустить Sketchover")
        .run(|app, event| {
            if let tauri::RunEvent::Exit = event {
                stats::finish(app);
            }
        });
}
