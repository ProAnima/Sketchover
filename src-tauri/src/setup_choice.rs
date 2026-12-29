//! Выбор из окна установщика (ProAnima Brand, `inst-handoff`, `inst-statistics`). ProAnima Setup
//! кладёт `setup-choice.json` рядом с программой: язык, если человек его сменил, и ответ о
//! статистике. Каждый файл берём один раз, по его `written_at`, и запоминаем в `setup.handoff`;
//! дальше всё меняется только в настройках. Читает и проверяет файл общее ядро (`client/`).

use std::path::Path;

use proanima_client::SetupChoice;

use crate::settings::{Store, LANGS};

/// Берёт новый выбор из папки `dir`. Язык, который человек потом сменил в настройках, остаётся,
/// как и «нет» статистике, сказанное в программе. `true` — статистика была включена, а галочку в
/// установщике сняли: очередь пора стереть, а прежний номер установки ждёт в `store`, чтобы окно
/// его показало.
pub fn take(store: &Store, dir: &Path) -> bool {
    let Some(choice) = SetupChoice::read(dir, store.get().setup_handoff) else {
        return false;
    };
    store.answer(|s| {
        s.setup_handoff = Some(choice.written_at);
        if let Some(language) = choice.language.filter(|l| LANGS.contains(&l.as_str())) {
            s.language = language;
        }
        s.take_setup_statistics(choice.statistics)
    })
}

/// Выбор из папки, где лежит программа: туда его кладёт установщик.
pub fn take_beside_exe(store: &Store) -> bool {
    std::env::current_exe()
        .ok()
        .and_then(|exe| exe.parent().map(|dir| take(store, dir)))
        .unwrap_or(false)
}

#[cfg(test)]
mod tests {
    use std::fs;
    use std::path::PathBuf;

    use super::*;

    const FILE: &str = "setup-choice.json";

    fn folder(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "sketchover-setup-choice-{name}-{}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    /// Включена ли статистика и отвечал ли человек: пока `asked` ложно, программа спрашивает.
    fn answer(store: &Store) -> (bool, bool) {
        let s = store.get();
        (s.consent().is_on(), s.statistics_asked)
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
    fn a_tick_left_on_is_the_yes_and_nothing_is_asked() {
        let app = folder("yes");
        let store = Store::in_memory();
        // Язык не меняли: в файле только ответ.
        fs::write(
            app.join(FILE),
            r#"{"statistics": true, "written_at": 1798500000}"#,
        )
        .unwrap();
        assert!(!take(&store, &app));
        assert_eq!(answer(&store), (true, true));
        assert_eq!(store.get().language, "system");

        // Выключили в настройках: тот же файл при следующем запуске не включает снова.
        store.answer(|s| s.set_statistics(false));
        assert!(!take(&store, &app));
        assert_eq!(answer(&store), (false, true));
        let _ = fs::remove_dir_all(app);
    }

    #[test]
    fn a_tick_taken_off_sends_nothing_and_the_question_stays() {
        let app = folder("off");
        let store = Store::in_memory();
        fs::write(
            app.join(FILE),
            r#"{"statistics": false, "written_at": 1798500000}"#,
        )
        .unwrap();
        assert!(!take(&store, &app));
        assert_eq!(answer(&store), (false, false), "программа спросит сама");
        assert_eq!(store.previous_id(), None, "номер не менялся");

        // Раньше сказали «да», новая установка — без галочки: выключить, стереть очередь и
        // показать прежний номер.
        let agreed = Store::in_memory();
        agreed.answer(|s| s.set_statistics(true));
        let id = agreed.get().install_id;
        assert!(take(&agreed, &app));
        assert_eq!(answer(&agreed), (false, true));
        assert_ne!(agreed.get().install_id, id, "новый номер установки");
        assert_eq!(agreed.previous_id(), Some(id));
        assert!(!take(&agreed, &app), "второй раз файл не берётся");
        let _ = fs::remove_dir_all(app);
    }

    #[test]
    fn an_earlier_no_stays_a_no() {
        let app = folder("no");
        let store = Store::in_memory();
        store.answer(|s| s.set_statistics(false));
        fs::write(
            app.join(FILE),
            r#"{"statistics": true, "written_at": 1798500000}"#,
        )
        .unwrap();
        assert!(!take(&store, &app));
        assert_eq!(answer(&store), (false, true));
        assert_eq!(store.previous_id(), None);
        let _ = fs::remove_dir_all(app);
    }

    #[test]
    fn without_an_answer_the_app_asks_as_before() {
        let app = folder("silent");
        let store = Store::in_memory();
        fs::write(
            app.join(FILE),
            r#"{"language": "fr", "written_at": 1798500000}"#,
        )
        .unwrap();
        take(&store, &app);
        assert_eq!(store.get().language, "fr");
        assert_eq!(answer(&store), (false, false));
        let _ = fs::remove_dir_all(app);
    }

    #[test]
    fn anything_else_is_ignored() {
        let app = folder("junk");
        let store = Store::in_memory();
        for text in [
            r#"{"language":"ru"}"#.to_owned(),
            r#"{"statistics":true}"#.to_owned(),
            "not json".to_owned(),
            format!(
                r#"{{"language":"ru","statistics":true,"written_at":1,"pad":"{}"}}"#,
                "x".repeat(5000)
            ),
        ] {
            fs::write(app.join(FILE), text).unwrap();
            take(&store, &app);
        }
        assert_eq!(store.get().setup_handoff, None);
        // Незнакомый язык не берём, но остальное в файле — от установщика.
        for (language, written_at) in [("xx", 1), ("system", 2)] {
            let text = format!(r#"{{"language":"{language}","written_at":{written_at}}}"#);
            fs::write(app.join(FILE), text).unwrap();
            take(&store, &app);
            assert_eq!(store.get().setup_handoff, Some(written_at));
        }
        assert_eq!(store.get().language, "system");
        assert_eq!(answer(&store), (false, false));
        let _ = fs::remove_dir_all(app);
    }
}
