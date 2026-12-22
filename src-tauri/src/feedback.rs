//! Обращение в ProAnima Hub (ProAnima Brand, `fb-*`): текст, необязательный адрес для ответа,
//! по галочке — картинка холста. Вместе с ними уходят версия, система, архитектура, язык и экран
//! (`fb-meta`). Не зависит от согласия на статистику и уходит только по кнопке «Отправить».
//! Пределы, проверка «отправляет человек» и коды ошибок — в общем ядре `client/`.

use proanima_client::feedback::{self, About, Form};

use crate::hub::{hub, Http};

/// Форма открывается из «О программе».
const SCREEN: &str = "about";

fn form(message: String, email: String, image: Option<Vec<u8>>, language: String) -> Form {
    Form {
        message,
        email,
        about: Some(About {
            lang: language,
            screen: SCREEN.into(),
            mode: None,
        }),
        pictures: image.into_iter().collect(),
        logs: Vec::new(),
    }
}

/// Отправить; ответ — номер обращения (`-`, если хаб принял письмо, а номер не прочитался)
/// или код ошибки.
pub async fn send(
    message: String,
    email: String,
    image: Option<Vec<u8>>,
    language: String,
    version: &str,
) -> Result<String, String> {
    let form = form(message, email, image, language);
    let http = Http::new(version).map_err(|e| {
        eprintln!("Обращение не ушло: {e}");
        "feedback.failed"
    })?;
    feedback::send(&hub(version), &form, &http)
        .await
        .map(|accepted| accepted.id.unwrap_or_else(|| "-".into()))
        .map_err(|refused| refused.code().into())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_form_carries_what_its_note_lists() {
        let png = b"\x89PNG\r\n\x1a\nrest".to_vec();
        let form = form("ok".into(), "".into(), Some(png), "ru".into());
        assert_eq!(feedback::check(&form), Ok(()));
        let about = form.about.unwrap();
        assert_eq!(
            (about.lang.as_str(), about.screen.as_str()),
            ("ru", "about")
        );
        assert!(about.mode.is_none() && form.logs.is_empty());
        assert_eq!(form.pictures.len(), 1);
    }
}
