//! «О программе» (ProAnima Brand, `about-*`): ссылки, лицензии третьих сторон и сведения для
//! обращения. Адреса записаны здесь: интерфейс называет только вид ссылки, открыть чужой адрес
//! он не может.

use tauri::AppHandle;
use tauri_plugin_clipboard_manager::ClipboardExt;
use tauri_plugin_opener::OpenerExt;

/// Языки страниц продуктов на сайте студии (бренд, `cross_promo.link.langs`); остальным — английская.
const SITE_LANGS: [(&str, &str); 4] = [("en", "en"), ("ru", "ru"), ("es", "es"), ("zh-Hans", "zh")];
const SITE: &str = "https://proanima.net/{lang}/products/sketchover/";
/// Страницы о конфиденциальности и правовой информации (`about-links`) есть на всех языках
/// набора; папки сайта для `zh-Hans` и `pt-BR` — `zh` и `pt-br`.
const STUDIO_LANGS: [(&str, &str); 11] = [
    ("ru", "ru"),
    ("en", "en"),
    ("de", "de"),
    ("fr", "fr"),
    ("es", "es"),
    ("pt-BR", "pt-br"),
    ("zh-Hans", "zh"),
    ("ja", "ja"),
    ("ko", "ko"),
    ("hi", "hi"),
    ("ar", "ar"),
];
const PRIVACY: &str = "https://proanima.net/{lang}/privacy/";
/// Правовая информация студии (`name.legal` бренда живёт на сайте): условия и реквизиты.
const LEGAL: &str = "https://proanima.net/{lang}/terms/";
const CHANGES: &str = "https://github.com/ProAnima/Sketchover/releases";
/// Лицензии третьих сторон (`about-third`): список пишет `scripts/third-party.mjs` перед каждой
/// сборкой (`beforeBuildCommand` и `beforeDevCommand` в `tauri.conf.json`), он входит в файлы окна.
const LICENCES: &str = "generated/third-party-licences.txt";

/// Адрес страницы сайта на языке интерфейса; языка нет у сайта — английская.
fn localized(template: &str, langs: &[(&str, &str)], language: &str) -> String {
    let lang = langs
        .iter()
        .find(|(code, _)| *code == language)
        .map_or("en", |(_, site)| *site);
    template.replace("{lang}", lang)
}

/// Адрес ссылки по её виду (`site`, `changes`, `legal`, `privacy`) на языке интерфейса.
pub fn link(kind: &str, language: &str) -> Option<String> {
    match kind {
        "site" => Some(localized(SITE, &SITE_LANGS, language)),
        "privacy" => Some(localized(PRIVACY, &STUDIO_LANGS, language)),
        "legal" => Some(localized(LEGAL, &STUDIO_LANGS, language)),
        "changes" => Some(CHANGES.into()),
        _ => None,
    }
}

/// Текст лицензий третьих сторон из файлов окна. CSP окна не пускает `fetch` (`connect-src` —
/// только IPC), поэтому текст идёт командой. Сборка без списка (`cargo run` мимо Tauri CLI)
/// отвечает кодом, для которого у интерфейса есть строка.
pub fn licences(app: &AppHandle) -> Result<String, String> {
    let asset = app
        .asset_resolver()
        .get(LICENCES.into())
        .ok_or("about.licences_missing")?;
    String::from_utf8(asset.bytes).map_err(|e| e.to_string())
}

/// Сведения для обращения (`about-details`): версия, сборка, канал, система, архитектура, язык.
pub fn details(version: &str, build: &str, channel: &str, language: &str) -> String {
    let build = if build.is_empty() {
        String::new()
    } else {
        format!(" ({build})")
    };
    format!(
        "Sketchover {version}{build}, {channel}\n{} {}\n{language}",
        std::env::consts::OS,
        std::env::consts::ARCH
    )
}

pub fn open(app: &AppHandle, url: &str) -> Result<(), String> {
    app.opener()
        .open_url(url, None::<&str>)
        .map_err(|e| e.to_string())
}

pub fn copy(app: &AppHandle, text: String) -> Result<(), String> {
    app.clipboard().write_text(text).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn site_follows_the_interface_language() {
        assert_eq!(
            link("site", "ru").as_deref(),
            Some("https://proanima.net/ru/products/sketchover/")
        );
        assert_eq!(
            link("site", "zh-Hans").as_deref(),
            Some("https://proanima.net/zh/products/sketchover/")
        );
        assert_eq!(
            link("site", "de").as_deref(),
            Some("https://proanima.net/en/products/sketchover/"),
            "страницы на немецком нет — английская"
        );
        assert!(link("changes", "en").is_some());
        assert_eq!(
            link("privacy", "pt-BR").as_deref(),
            Some("https://proanima.net/pt-br/privacy/")
        );
        assert_eq!(
            link("privacy", "zh-Hans").as_deref(),
            Some("https://proanima.net/zh/privacy/")
        );
        assert_eq!(
            link("legal", "pt-BR").as_deref(),
            Some("https://proanima.net/pt-br/terms/")
        );
        assert_eq!(
            link("privacy", "xx").as_deref(),
            Some("https://proanima.net/en/privacy/"),
            "неизвестный язык — английская страница"
        );
        assert_eq!(
            link("https://example.com", "en"),
            None,
            "чужой адрес не открыть"
        );
    }

    #[test]
    fn studio_pages_exist_in_every_interface_language() {
        for language in crate::settings::LANGS {
            assert!(
                STUDIO_LANGS.iter().any(|(code, _)| *code == language),
                "нет страниц о конфиденциальности и правовой информации для {language}"
            );
        }
    }

    #[test]
    fn details_name_version_build_channel_and_language() {
        let text = details("1.2.3", "abc1234", "stable", "ar");
        assert!(text.starts_with("Sketchover 1.2.3 (abc1234), stable\n"));
        assert!(text.ends_with("\nar"));
        assert!(details("1.2.3", "", "beta", "ru").starts_with("Sketchover 1.2.3, beta\n"));
    }
}
