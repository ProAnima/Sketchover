//! Язык, выбранный в установщике (ProAnima Brand, `inst-handoff`). ProAnima Setup кладёт
//! `setup-choice.json` рядом с программой, только если человек сменил язык в окне установки.
//! Каждый выбор берём один раз, по его `written_at`, и запоминаем в `setup.handoff`; дальше язык
//! меняется только в настройках.

use std::fs;
use std::path::Path;

use serde::Deserialize;

use crate::settings::{Store, LANGS};

const FILE: &str = "setup-choice.json";
/// В файле два коротких поля; файл больше этого — не от установщика.
const MAX_BYTES: u64 = 4096;

#[derive(Deserialize)]
struct Choice {
    language: String,
    written_at: u64,
}

fn read(dir: &Path) -> Option<Choice> {
    let path = dir.join(FILE);
    let meta = fs::symlink_metadata(&path).ok()?;
    if !meta.is_file() || meta.len() > MAX_BYTES {
        return None;
    }
    let choice: Choice = serde_json::from_slice(&fs::read(path).ok()?).ok()?;
    LANGS.contains(&choice.language.as_str()).then_some(choice)
}

/// Берёт новый выбор из папки `dir` в настройку `language`. Уже взятый выбор не трогает:
/// язык, который человек потом сменил в настройках, остаётся.
pub fn take(store: &Store, dir: &Path) {
    let Some(choice) = read(dir) else { return };
    if store.get().setup_handoff == Some(choice.written_at) {
        return;
    }
    store.update(|s| {
        s.setup_handoff = Some(choice.written_at);
        s.language = choice.language;
    });
}

/// Выбор из папки, где лежит программа: туда его кладёт установщик.
pub fn take_beside_exe(store: &Store) {
    let dir = std::env::current_exe()
        .ok()
        .and_then(|exe| exe.parent().map(Path::to_path_buf));
    if let Some(dir) = dir {
        take(store, &dir);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn folder(name: &str) -> std::path::PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "sketchover-setup-choice-{name}-{}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn a_choice_is_taken_once_and_a_new_one_again() {
        let app = folder("once");
        let store = Store::in_memory();
        take(&store, &app);
        assert_eq!(
            store.get().language,
            "system",
            "нет файла — ничего не меняется"
        );

        fs::write(
            app.join(FILE),
            r#"{"language":"pt-BR","written_at":1766200000}"#,
        )
        .unwrap();
        take(&store, &app);
        assert_eq!(store.get().language, "pt-BR");
        assert_eq!(store.get().setup_handoff, Some(1_766_200_000));

        store.update(|s| s.language = "de".into());
        take(&store, &app);
        assert_eq!(
            store.get().language,
            "de",
            "взятый выбор второй раз не применяется"
        );

        fs::write(
            app.join(FILE),
            r#"{"language":"ar","written_at":1766300000}"#,
        )
        .unwrap();
        take(&store, &app);
        assert_eq!(store.get().language, "ar", "новая установка — новый выбор");
        let _ = fs::remove_dir_all(app);
    }

    #[test]
    fn anything_else_is_ignored() {
        let app = folder("junk");
        let store = Store::in_memory();
        for text in [
            r#"{"language":"xx","written_at":1}"#.to_owned(),
            r#"{"language":"system","written_at":1}"#.to_owned(),
            r#"{"language":"ru"}"#.to_owned(),
            "not json".to_owned(),
            format!(
                r#"{{"language":"ru","written_at":1,"pad":"{}"}}"#,
                "x".repeat(5000)
            ),
        ] {
            fs::write(app.join(FILE), text).unwrap();
            take(&store, &app);
        }
        assert_eq!(store.get().language, "system");
        assert_eq!(store.get().setup_handoff, None);
        let _ = fs::remove_dir_all(app);
    }
}
