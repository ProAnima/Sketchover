//! ProAnima Hub: кто к нему обращается и чем. Что отправлять и когда — в общем ядре студии
//! (`client/`, копия из ProAnima Brand: не правится, `npm run check` её сверяет).

use proanima_client::{Hub, Reply, Request, Transport, Unreachable, MAX_REPLY_BYTES};

pub fn hub(version: &str) -> Hub {
    Hub::new("sketchover", version)
}

/// Запросы через тот же reqwest, что у плагина обновлений. Он работает только внутри рантайма
/// Tokio: в простом потоке запрос паникует («no reactor running»).
pub struct Http(reqwest::Client);

impl Http {
    pub fn new(version: &str) -> Result<Self, reqwest::Error> {
        // reqwest собран без своего криптопровайдера — ставим тот же, что плагин обновлений.
        if rustls::crypto::CryptoProvider::get_default().is_none() {
            let _ = rustls::crypto::ring::default_provider().install_default();
        }
        reqwest::Client::builder()
            .user_agent(format!("Sketchover/{version}"))
            .redirect(reqwest::redirect::Policy::none())
            .build()
            .map(Self)
    }
}

impl Transport for Http {
    async fn send(&self, request: Request) -> Result<Reply, Unreachable> {
        let unreachable = |e: reqwest::Error| {
            eprintln!("Хаб недоступен: {}", e.without_url());
            Unreachable
        };
        let method = request.method.parse().map_err(|_| Unreachable)?;
        let mut call = self
            .0
            .request(method, &request.url)
            .timeout(request.timeout)
            .body(request.body);
        for (name, value) in request.headers {
            call = call.header(name, value);
        }
        let mut reply = call.send().await.map_err(unreachable)?;
        let retry_after = reply
            .headers()
            .get("Retry-After")
            .and_then(|value| value.to_str().ok()?.parse().ok());
        let mut body = Vec::new();
        while let Some(part) = reply.chunk().await.map_err(unreachable)? {
            body.extend_from_slice(&part);
            if body.len() > MAX_REPLY_BYTES {
                return Err(Unreachable);
            }
        }
        Ok(Reply {
            status: reply.status().as_u16(),
            retry_after,
            body,
        })
    }
}

#[cfg(test)]
mod tests {
    use std::io::{Read, Write};
    use std::net::TcpListener;

    use proanima_client::feedback::{self, Form};

    use super::*;

    /// Хаб-заглушка: отвечает по порядку и отдаёт, что ей прислали.
    fn stand(answers: Vec<String>) -> (String, std::thread::JoinHandle<Vec<String>>) {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let base = format!("http://{}", listener.local_addr().unwrap());
        let worker = std::thread::spawn(move || {
            let serve = |answer: String| {
                let (mut stream, _) = listener.accept().unwrap();
                let mut seen = Vec::new();
                let mut buffer = [0; 4096];
                loop {
                    let text = String::from_utf8_lossy(&seen).to_lowercase();
                    let whole = text.split_once("\r\n\r\n").is_some_and(|(head, _)| {
                        let length = head
                            .lines()
                            .find_map(|line| line.strip_prefix("content-length: "))
                            .map_or(0, |length| length.parse().unwrap());
                        let start = seen.windows(4).position(|w| w == b"\r\n\r\n").unwrap() + 4;
                        seen.len() >= start + length
                    });
                    if whole {
                        break;
                    }
                    let read = stream.read(&mut buffer).unwrap();
                    assert!(read > 0, "запрос оборван");
                    seen.extend_from_slice(&buffer[..read]);
                }
                stream.write_all(answer.as_bytes()).unwrap();
                String::from_utf8_lossy(&seen).into_owned()
            };
            answers.into_iter().map(serve).collect()
        });
        (base, worker)
    }

    fn answer(status: &str, body: &str) -> String {
        format!(
            "HTTP/1.1 {status}\r\nContent-Length: {}\r\nConnection: close\r\nRetry-After: 30\r\n\r\n{body}",
            body.len()
        )
    }

    fn send(base: &str) -> Result<feedback::Accepted, feedback::Refused> {
        let hub = hub("1.2.3").local(base).unwrap();
        let form = Form {
            message: "Стрелка".into(),
            ..Form::default()
        };
        tauri::async_runtime::block_on(async {
            feedback::send(&hub, &form, &Http::new("1.2.3").unwrap()).await
        })
    }

    #[test]
    fn a_form_reaches_the_hub_and_its_number_comes_back() {
        let (base, worker) = stand(vec![
            answer("404 Not Found", ""),
            answer("202 Accepted", r#"{"id":"f-12"}"#),
        ]);
        assert_eq!(send(&base).unwrap().id.as_deref(), Some("f-12"));
        let seen = worker.join().unwrap();
        assert!(seen[0].starts_with("GET /v1/sketchover/challenge "));
        assert!(seen[1].starts_with("POST /v1/sketchover/feedback "));
        assert!(seen[1]
            .to_lowercase()
            .contains("user-agent: sketchover/1.2.3"));
        assert!(seen[1].contains("Стрелка"));
    }

    #[test]
    fn a_redirect_is_not_followed_and_a_pause_is_read() {
        let (base, worker) = stand(vec![
            answer("404 Not Found", ""),
            answer("302 Found\r\nLocation: http://127.0.0.1:9/", ""),
        ]);
        assert_eq!(send(&base), Err(feedback::Refused::Failed));
        worker.join().unwrap();
        let (base, worker) = stand(vec![
            answer("404 Not Found", ""),
            answer("429 Too Many Requests", ""),
        ]);
        assert_eq!(send(&base), Err(feedback::Refused::RateLimited(Some(30))));
        worker.join().unwrap();
    }
}
