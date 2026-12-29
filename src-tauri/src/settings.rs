//! Настройки пользователя: JSON в каталоге конфигурации приложения.

use std::collections::BTreeMap;
use std::fs;
use std::path::PathBuf;
use std::sync::{Mutex, MutexGuard};

use proanima_client::Consent;
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager};

use crate::hotkey;
use crate::keys::Modifier;

/// Две клавиши, слева сверху, рядом с Esc (на русской раскладке — Ё).
pub const DEFAULT_HOTKEY: &str = "Alt+Backquote";
/// Прежнее значение по умолчанию — переводим на новое, пользователь его не выбирал.
const LEGACY_HOTKEY: &str = "CommandOrControl+Alt+D";
/// Языки интерфейса — набор ProAnima Brand (`standard.languages`), коды BCP 47, как в `src/i18n`.
pub const LANGS: [&str; 11] = [
    "ru", "en", "de", "fr", "es", "pt-BR", "zh-Hans", "ja", "ko", "hi", "ar",
];
/// Настройка языка: `system` — язык системы (ProAnima Brand, `l10n-choice`).
pub const SYSTEM_LANGUAGE: &str = "system";

/// Допустимое значение настройки `language`.
pub fn valid_language(language: &str) -> bool {
    language == SYSTEM_LANGUAGE || LANGS.contains(&language)
}

/// Каналы обновлений (`upd-channels`); первый — по умолчанию.
pub const CHANNELS: [&str; 2] = ["stable", "beta"];

/// Выбор из прежнего поля `lang` (до 0.6): коды `pt` и `zh` стали `pt-BR` и `zh-Hans`.
fn migrate_lang(old: &str) -> &str {
    match old {
        "pt" => "pt-BR",
        "zh" => "zh-Hans",
        other => other,
    }
}
/// Переназначенных клавиш холста не больше — действий в интерфейсе меньше.
const MAX_KEYS: usize = 64;
/// Сочетаний у одного действия не больше.
const MAX_COMBOS: usize = 4;
const MODIFIERS: [&str; 4] = ["Mod", "Ctrl", "Alt", "Shift"];

/// Сочетание из `src/core/keymap.js`: «Mod+Shift+KeyC» — модификаторы без повторов и
/// физическая клавиша (`e.code`).
fn valid_combo(combo: &str) -> bool {
    let mut parts: Vec<&str> = combo.split('+').collect();
    let Some(code) = parts.pop() else {
        return false;
    };
    let code_ok = (1..=24).contains(&code.len()) && code.bytes().all(|b| b.is_ascii_alphanumeric());
    let mut seen = Vec::new();
    let mods_ok = parts.iter().all(|m| {
        let fresh = MODIFIERS.contains(m) && !seen.contains(m);
        seen.push(*m);
        fresh
    });
    code_ok && mods_ok
}

/// Действие (`undo`, `tool.pen`, `color.3`) и его сочетания через запятую; «» — без клавиши.
/// Какие действия есть, знает интерфейс; здесь — только форма, чтобы в файл не попал мусор.
pub fn valid_key(action: &str, combos: &str) -> bool {
    let action_ok = (1..=32).contains(&action.len())
        && action
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'.');
    let list: Vec<&str> = combos.split(',').filter(|c| !c.is_empty()).collect();
    action_ok && list.len() <= MAX_COMBOS && list.iter().all(|c| valid_combo(c))
}

pub fn valid_keys(keys: &BTreeMap<String, String>) -> bool {
    keys.len() <= MAX_KEYS && keys.iter().all(|(a, c)| valid_key(a, c))
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Settings {
    /// `system` или код из `LANGS`. Ключ общий для продуктов студии (ProAnima Brand, `set-keys`).
    pub language: String,
    /// Прежнее поле выбора языка (до 0.6, `None` — язык системы) — только читаем, чтобы перенести.
    #[serde(skip_serializing)]
    pub lang: Option<String>,
    /// Главный глобальный хоткей: показать холст / переключить режим.
    pub hotkey: String,
    /// Необязательные глобальные хоткеи: «» — без клавиши.
    pub hotkey_mode: String,
    pub hotkey_hide: String,
    /// Проверять обновления при запуске. Общий ключ бренда; до 0.6 назывался `autoUpdate`.
    #[serde(rename = "updates.auto", alias = "autoUpdate")]
    pub updates_auto: bool,
    /// `stable` или `beta`.
    #[serde(rename = "updates.channel")]
    pub updates_channel: String,
    /// Анонимная статистика в хаб (`stats.rs`): только с согласия. Ключи — общие для продуктов
    /// студии (ProAnima Brand, `set-keys`), поэтому с точкой, а не в camelCase.
    #[serde(rename = "statistics.enabled")]
    pub statistics_enabled: bool,
    /// Человек ответил на вопрос о статистике; до ответа не уходит ничего.
    #[serde(rename = "statistics.asked")]
    pub statistics_asked: bool,
    /// Прежний выключатель (до 0.6) — только читаем, чтобы перенести отказ (`sanitize`).
    #[serde(skip_serializing)]
    pub share_stats: Option<bool>,
    /// Случайный id установки для статистики и поэтапной раскатки обновлений в хабе;
    /// ничего личного. Выключил статистику — новый id (`renew_install_id`).
    pub install_id: String,
    /// Автозапуск по умолчанию уже включали. Дальше решает пользователь: выключил — не включаем снова.
    pub autostart_default_applied: bool,
    /// Переназначенные клавиши холста — только отличия от значений по умолчанию.
    pub keys: BTreeMap<String, String>,
    /// Клавиши удержания и двойного тапа — `keys::Modifier` по имени (`off`, `alt`, `ctrl`, `shift`, `cmd`).
    pub hold_key: String,
    pub tap_key: String,
    /// Обучение пройдено или пропущено. Нет поля в файле — значит, программа стояла до
    /// обучения: им показывать его не навязываем, а новой установке (файла нет) — показываем.
    #[serde(default = "already_onboarded")]
    pub onboarded: bool,
    /// `written_at` выбора из установщика (язык, ответ о статистике), который уже взят
    /// (`setup_choice.rs`, ProAnima Brand `inst-handoff`). Ключ общий для продуктов студии.
    #[serde(rename = "setup.handoff", skip_serializing_if = "Option::is_none")]
    pub setup_handoff: Option<u64>,
}

fn already_onboarded() -> bool {
    true
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            language: SYSTEM_LANGUAGE.into(),
            lang: None,
            hotkey: DEFAULT_HOTKEY.into(),
            hotkey_mode: String::new(),
            hotkey_hide: String::new(),
            updates_auto: true,
            updates_channel: CHANNELS[0].into(),
            statistics_enabled: false,
            statistics_asked: false,
            share_stats: None,
            install_id: String::new(),
            autostart_default_applied: false,
            keys: BTreeMap::new(),
            hold_key: Modifier::HOLD_DEFAULT.name().into(),
            tap_key: Modifier::TAP_DEFAULT.name().into(),
            onboarded: false,
            setup_handoff: None,
        }
    }
}

impl Settings {
    /// Битые или чужие значения заменяем значениями по умолчанию, а не падаем.
    pub(crate) fn sanitize(mut self) -> Self {
        if let Some(old) = self.lang.take() {
            if self.language == SYSTEM_LANGUAGE {
                self.language = migrate_lang(&old).into();
            }
        }
        if !valid_language(&self.language) {
            self.language = SYSTEM_LANGUAGE.into();
        }
        if !CHANNELS.contains(&self.updates_channel.as_str()) {
            self.updates_channel = CHANNELS[0].into();
        }
        if self.hotkey.trim().is_empty() || self.hotkey == LEGACY_HOTKEY {
            self.hotkey = DEFAULT_HOTKEY.into();
        }
        if !proanima_client::is_install_id(&self.install_id) {
            self.install_id = proanima_client::new_install_id();
        }
        // Прежний выключатель: «да» стояло по умолчанию без вопроса и согласием не считается —
        // спросим. Отказ остаётся отказом, второй раз не спрашиваем.
        if self.share_stats.take() == Some(false) && !self.statistics_asked {
            self.statistics_asked = true;
        }
        if !self.statistics_asked {
            self.statistics_enabled = false;
        }
        if Modifier::parse(&self.tap_key).is_none() {
            self.tap_key = Modifier::TAP_DEFAULT.name().into();
        }
        if Modifier::parse(&self.hold_key).is_none() {
            self.hold_key = Modifier::HOLD_DEFAULT.name().into();
        }
        for optional in [&mut self.hotkey_mode, &mut self.hotkey_hide] {
            if !optional.is_empty() && hotkey::parse(optional).is_err() {
                optional.clear();
            }
        }
        if !valid_keys(&self.keys) {
            self.keys.retain(|a, c| valid_key(a, c));
            if self.keys.len() > MAX_KEYS {
                self.keys.clear();
            }
        }
        self
    }

    /// Ответ о статистике для общего ядра (`client/`): оно решает, что и когда отправлять.
    pub fn consent(&self) -> Consent {
        Consent {
            enabled: self.statistics_enabled,
            asked: self.statistics_asked,
            install_id: self.install_id.clone(),
            channel: self.updates_channel.clone(),
        }
    }

    /// Ответ на вопрос о статистике или выключатель в настройках. Выключение даёт новый
    /// install_id: прежние события хаб больше не свяжет с этой установкой. Возвращает прежний
    /// номер, если он сменился.
    pub fn set_statistics(&mut self, enabled: bool) -> Option<String> {
        self.change_consent(|consent| consent.answer(enabled))
    }

    /// Ответ из окна установщика (`inst-statistics`): «да» засчитывается, если здесь ещё не
    /// отвечали, снятая галочка выключает. Возвращает прежний номер, если статистика была
    /// включена и выключилась.
    pub fn take_setup_statistics(&mut self, statistics: Option<bool>) -> Option<String> {
        self.change_consent(|consent| {
            consent.take_setup(statistics);
        })
    }

    fn change_consent(&mut self, change: impl FnOnce(&mut Consent)) -> Option<String> {
        let mut consent = self.consent();
        change(&mut consent);
        self.statistics_enabled = consent.enabled;
        self.statistics_asked = consent.asked;
        let previous = std::mem::replace(&mut self.install_id, consent.install_id);
        (previous != self.install_id && proanima_client::is_install_id(&previous))
            .then_some(previous)
    }

    /// «Сбросить настройки» (`set-data`): всё по умолчанию, кроме данных и ответов человека —
    /// номера установки, ответа о статистике, пройденного обучения, решения об автозапуске и уже
    /// взятого выбора из установщика.
    pub fn reset(&self) -> Settings {
        Settings {
            install_id: self.install_id.clone(),
            statistics_enabled: self.statistics_enabled,
            statistics_asked: self.statistics_asked,
            onboarded: self.onboarded,
            autostart_default_applied: self.autostart_default_applied,
            setup_handoff: self.setup_handoff,
            ..Settings::default()
        }
    }

    /// «Удалить мои данные» (`set-data`): как при первом запуске, с новым номером установки.
    /// Остаются две отметки, это не данные человека: без первой автозапуск включился бы снова,
    /// без второй язык и ответ о статистике ещё раз взялись бы из установщика.
    pub fn erased(&self) -> Settings {
        Settings {
            autostart_default_applied: self.autostart_default_applied,
            setup_handoff: self.setup_handoff,
            ..Settings::default()
        }
        .sanitize()
    }
}

pub struct Store {
    path: Option<PathBuf>,
    data: Mutex<Settings>,
    /// Прежние номера установки, последний в конце: каждый ждёт, пока человек не закроет сообщение
    /// о нём (`stat-number-old`). Только в памяти: в `Settings` они попали бы в файл и в выгрузку.
    previous_ids: Mutex<Vec<String>>,
}

impl Store {
    pub fn load(app: &AppHandle) -> Self {
        let path = app
            .path()
            .app_config_dir()
            .ok()
            .map(|d| d.join("settings.json"));
        let loaded = path
            .as_ref()
            .and_then(|p| fs::read_to_string(p).ok())
            .and_then(|text| serde_json::from_str::<Settings>(&text).ok());
        let settings = loaded.clone().unwrap_or_default().sanitize();
        // Сохраняем и новый файл, и исправленный при чтении: иначе, например, сгенерированный
        // install_id менялся бы на каждом запуске, и хаб считал бы каждый запуск новой установкой.
        let changed = loaded.as_ref() != Some(&settings);
        let store = Self {
            path,
            data: Mutex::new(settings),
            previous_ids: Mutex::default(),
        };
        if changed {
            store.save();
        }
        store
    }

    /// Хранилище без файла — для тестов.
    #[cfg(test)]
    pub fn in_memory() -> Self {
        Self {
            path: None,
            data: Mutex::new(Settings::default()),
            previous_ids: Mutex::default(),
        }
    }

    pub fn get(&self) -> Settings {
        self.data.lock().unwrap_or_else(|e| e.into_inner()).clone()
    }

    pub fn update(&self, change: impl FnOnce(&mut Settings)) {
        change(&mut self.data.lock().unwrap_or_else(|e| e.into_inner()));
        self.save();
    }

    /// Изменение с ответом о статистике: оно возвращает прежний номер установки, если тот
    /// сменился, и номер остаётся для сообщения. `true` — сменился.
    pub fn answer(&self, change: impl FnOnce(&mut Settings) -> Option<String>) -> bool {
        let mut previous = None;
        self.update(|s| previous = change(s));
        let changed = previous.is_some();
        self.previous_ids().extend(previous);
        changed
    }

    /// Прежний номер для сообщения: последний, о котором его ещё не закрыли.
    pub fn previous_id(&self) -> Option<String> {
        self.previous_ids().last().cloned()
    }

    /// Сообщение закрыли: следующим показывается номер, который был до него, если он есть.
    pub fn forget_previous_id(&self) {
        self.previous_ids().pop();
    }

    fn previous_ids(&self) -> MutexGuard<'_, Vec<String>> {
        self.previous_ids.lock().unwrap_or_else(|e| e.into_inner())
    }

    fn save(&self) {
        let Some(path) = &self.path else { return };
        let json = serde_json::to_string_pretty(&self.get()).unwrap_or_default();
        let written = path
            .parent()
            .map_or(Ok(()), fs::create_dir_all)
            .and_then(|()| fs::write(path, json));
        if let Err(e) = written {
            eprintln!("Не удалось сохранить настройки: {e}");
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn missing_or_broken_values_get_defaults() {
        let s: Settings = serde_json::from_str(r#"{"language":"xx","hotkey":"  "}"#).unwrap();
        let s = s.sanitize();
        assert_eq!(s.language, SYSTEM_LANGUAGE);
        assert_eq!(s.hotkey, DEFAULT_HOTKEY);
        assert!(proanima_client::is_install_id(&s.install_id));
        assert!(s.updates_auto);
        assert_eq!(s.updates_channel, "stable");
        assert!(
            !s.consent().is_on(),
            "статистика выключена, пока не спросили"
        );
        assert!(!s.autostart_default_applied);
        assert!(s.keys.is_empty());
        assert_eq!(s.tap_key, Modifier::TAP_DEFAULT.name());
        assert_eq!(s.hold_key, "alt");
        assert!(s.hotkey_mode.is_empty() && s.hotkey_hide.is_empty());
    }

    #[test]
    fn old_language_choice_is_migrated() {
        assert_eq!(load(r#"{"lang":"pt"}"#).language, "pt-BR");
        assert_eq!(load(r#"{"lang":"zh"}"#).language, "zh-Hans");
        assert_eq!(load(r#"{"lang":"de"}"#).language, "de");
        assert_eq!(load(r#"{"lang":null}"#).language, SYSTEM_LANGUAGE);
        assert_eq!(load(r#"{"lang":"xx"}"#).language, SYSTEM_LANGUAGE);
        assert_eq!(load(r#"{}"#).language, SYSTEM_LANGUAGE);
        let migrated = load(r#"{"lang":"zh"}"#);
        let saved = serde_json::to_string(&migrated).unwrap();
        assert!(!saved.contains(r#""lang""#), "старое поле не пишется");
        assert_eq!(load(&saved), migrated, "после переноса файл стабилен");
        assert!(valid_language("ar") && valid_language("system"));
        assert!(!valid_language("pt") && !valid_language("zh"));
    }

    #[test]
    fn shared_update_keys_replace_the_old_ones() {
        let old = load(r#"{"autoUpdate":false}"#);
        assert!(!old.updates_auto, "прежний выключатель сохраняется");
        let saved = serde_json::to_string(&old).unwrap();
        assert!(saved.contains(r#""updates.auto":false"#) && !saved.contains("autoUpdate"));
        assert_eq!(load(&saved), old);
        assert_eq!(
            load(r#"{"updates.channel":"beta"}"#).updates_channel,
            "beta"
        );
        assert_eq!(
            load(r#"{"updates.channel":"nightly"}"#).updates_channel,
            "stable"
        );
    }

    #[test]
    fn reset_keeps_data_and_answers() {
        let mut s = load(
            r#"{"language":"de","hotkeyHide":"Alt+KeyH","updates.auto":false,"setup.handoff":7}"#,
        );
        s.set_statistics(true);
        s.onboarded = true;
        s.keys.insert("shot".into(), "KeyP".into());
        let r = s.reset();
        assert_eq!(r.language, SYSTEM_LANGUAGE);
        assert!(r.updates_auto && r.keys.is_empty() && r.hotkey_hide.is_empty());
        assert_eq!(r.install_id, s.install_id);
        assert!(r.consent().is_on() && r.onboarded);
        assert_eq!(
            r.setup_handoff,
            Some(7),
            "язык из установщика второй раз не берётся"
        );
    }

    #[test]
    fn erasing_leaves_nothing_of_the_person() {
        let mut s = load(
            r#"{"language":"de","keys":{"shot":"KeyP"},"autostartDefaultApplied":true,"setup.handoff":7}"#,
        );
        s.set_statistics(true);
        s.onboarded = true;
        let e = s.erased();
        assert_ne!(e.install_id, s.install_id, "номер установки новый");
        assert!(proanima_client::is_install_id(&e.install_id));
        assert!(!e.statistics_asked && !e.consent().is_on());
        assert!(e.keys.is_empty() && !e.onboarded);
        assert_eq!(e.language, SYSTEM_LANGUAGE);
        assert!(e.autostart_default_applied, "автозапуск сам не включится");
        assert_eq!(e.setup_handoff, Some(7));
    }

    #[test]
    fn broken_optional_hotkeys_and_modifiers_fall_back() {
        let s: Settings = serde_json::from_str(
            r#"{"hotkeyMode":"NoSuchKey","hotkeyHide":"Alt+KeyQ","holdKey":"hyper"}"#,
        )
        .unwrap();
        let s = s.sanitize();
        assert_eq!(s.hotkey_mode, "", "битое — без клавиши");
        assert_eq!(s.hold_key, "alt");
        let ok: Settings =
            serde_json::from_str(r#"{"hotkeyHide":"CommandOrControl+Shift+H"}"#).unwrap();
        assert_eq!(ok.sanitize().hotkey_hide, "CommandOrControl+Shift+H");
    }

    #[test]
    fn onboarding_is_for_new_installs_only() {
        assert!(!Settings::default().onboarded, "новая установка — обучение");
        let old: Settings = serde_json::from_str(r#"{"hotkey":"Alt+Backquote"}"#).unwrap();
        assert!(old.onboarded, "настройки до обучения — не навязываем");
    }

    fn load(json: &str) -> Settings {
        serde_json::from_str::<Settings>(json).unwrap().sanitize()
    }

    #[test]
    fn statistics_wait_for_an_answer() {
        let fresh = Settings::default().sanitize();
        assert!(!fresh.statistics_asked && !fresh.consent().is_on());
        let forged = load(r#"{"statistics.enabled":true}"#);
        assert!(!forged.consent().is_on(), "без ответа «да» не считается");
        let yes = load(r#"{"statistics.enabled":true,"statistics.asked":true}"#);
        assert!(yes.consent().is_on());
        let no = load(r#"{"statistics.enabled":false,"statistics.asked":true}"#);
        assert!(!no.consent().is_on());
    }

    #[test]
    fn old_share_stats_is_migrated() {
        let old_default = load(r#"{"shareStats":true}"#);
        assert!(
            !old_default.statistics_asked && !old_default.consent().is_on(),
            "прежнее «да» по умолчанию — не согласие: спросим один раз"
        );
        let missing = load(r#"{"hotkey":"Alt+Backquote"}"#);
        assert!(!missing.statistics_asked && !missing.consent().is_on());
        let refused = load(r#"{"shareStats":false}"#);
        assert!(
            refused.statistics_asked && !refused.consent().is_on(),
            "отказ остаётся отказом"
        );
        let saved = serde_json::to_string(&refused).unwrap();
        assert!(!saved.contains("shareStats"), "старое поле не пишется");
        assert!(saved.contains(r#""statistics.asked":true"#));
        assert_eq!(load(&saved), refused, "после переноса файл стабилен");
    }

    #[test]
    fn turning_statistics_off_renews_the_install_id() {
        let mut s = Settings::default().sanitize();
        let first = s.install_id.clone();
        s.set_statistics(true);
        assert!(s.consent().is_on());
        assert_eq!(s.install_id, first, "согласие id не меняет");
        s.set_statistics(false);
        assert!(s.statistics_asked && !s.consent().is_on());
        assert_ne!(s.install_id, first, "выключил — новый номер установки");
        assert!(proanima_client::is_install_id(&s.install_id));
        let second = s.install_id.clone();
        s.set_statistics(true);
        assert_eq!(s.install_id, second);
    }

    #[test]
    fn the_previous_number_is_told_only_when_it_was_replaced() {
        let mut s = Settings::default().sanitize();
        assert_eq!(
            s.set_statistics(false),
            None,
            "первое «нет» номер не меняет"
        );
        assert_eq!(s.set_statistics(true), None);
        let first = s.install_id.clone();
        assert_eq!(s.set_statistics(false), Some(first));
        assert_eq!(s.set_statistics(false), None, "второе «нет» — тоже");

        let mut numberless = Settings::default();
        assert_eq!(
            numberless.set_statistics(false),
            None,
            "номера не было — показывать нечего"
        );
        assert!(proanima_client::is_install_id(&numberless.install_id));
    }

    #[test]
    fn the_previous_number_waits_in_memory_and_not_in_the_file() {
        let folder =
            std::env::temp_dir().join(format!("sketchover-previous-id-{}", std::process::id()));
        let file = folder.join("settings.json");
        let store = Store {
            path: Some(file.clone()),
            ..Store::in_memory()
        };
        store.update(|s| *s = Settings::default().sanitize());
        store.answer(|s| s.set_statistics(true));
        assert_eq!(store.previous_id(), None);

        let first = store.get().install_id;
        assert!(fs::read_to_string(&file).unwrap().contains(&first));
        assert!(store.answer(|s| s.set_statistics(false)));
        assert_eq!(store.previous_id().as_ref(), Some(&first));
        let saved = fs::read_to_string(&file).unwrap();
        assert!(!saved.contains(&first), "прежний номер в файл не попадает");
        assert!(saved.contains(&store.get().install_id));

        // Включили снова или сбросили настройки: сообщение ждёт, пока его не закроют.
        assert!(!store.answer(|s| s.set_statistics(true)));
        store.update(|s| *s = s.reset());
        assert_eq!(store.previous_id().as_ref(), Some(&first));

        // Выключили ещё раз, не закрыв сообщение: первый номер не теряется, он покажется вторым.
        store.answer(|s| s.set_statistics(true));
        let second = store.get().install_id;
        assert!(store.answer(|s| s.set_statistics(false)));
        assert_eq!(store.previous_id(), Some(second));
        store.forget_previous_id();
        assert_eq!(store.previous_id(), Some(first));
        store.forget_previous_id();
        assert_eq!(store.previous_id(), None);
        let _ = fs::remove_dir_all(folder);
    }

    #[test]
    fn canvas_keys_keep_only_valid_entries() {
        assert!(valid_key("redo", "Mod+KeyY,Mod+Shift+KeyZ"));
        assert!(valid_key("tool.pen", "Digit2"));
        assert!(valid_key("delete", ""), "без клавиши");
        assert!(!valid_key("Undo", "Mod+KeyZ"), "имя действия — строчными");
        assert!(!valid_key("undo", "Mod+Mod+KeyZ"), "модификатор дважды");
        assert!(!valid_key("undo", "Hyper+KeyZ"));
        assert!(!valid_key("undo", "Mod+"));
        assert!(!valid_key("undo", "Mod+Key Z"));
        assert!(!valid_key("undo", "A,B,C,D,E"), "больше четырёх сочетаний");
        let s: Settings = serde_json::from_str(
            r#"{"keys":{"shot":"KeyP","bad action":"KeyQ","undo":"<script>"}}"#,
        )
        .unwrap();
        let s = s.sanitize();
        assert_eq!(s.keys.len(), 1);
        assert_eq!(s.keys["shot"], "KeyP");
    }

    #[test]
    fn legacy_default_hotkey_is_migrated_but_custom_kept() {
        let legacy = Settings {
            hotkey: LEGACY_HOTKEY.into(),
            ..Settings::default()
        }
        .sanitize();
        assert_eq!(legacy.hotkey, DEFAULT_HOTKEY);
        let custom = Settings {
            hotkey: "Control+Shift+K".into(),
            ..Settings::default()
        }
        .sanitize();
        assert_eq!(custom.hotkey, "Control+Shift+K");
    }

    #[test]
    fn valid_settings_stay_unchanged() {
        let s = Settings::default().sanitize();
        assert_eq!(
            s.clone().sanitize(),
            s,
            "повторная проверка ничего не меняет — файл не перезаписывается зря"
        );
    }
}
