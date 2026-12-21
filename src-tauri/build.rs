use std::process::Command;

/// Одна строка вывода `git` или ничего, если нет git или репозитория (сборка из архива).
fn git(arguments: &[&str]) -> Option<String> {
    let output = Command::new("git").args(arguments).output().ok()?;
    let text = String::from_utf8(output.stdout).ok()?;
    let line = text.trim();
    (output.status.success() && !line.is_empty()).then(|| line.to_owned())
}

fn main() {
    // Номер сборки рядом с версией (ProAnima Brand, `about-version`): короткий хэш коммита.
    // Журнал HEAD растёт с каждым коммитом и переключением, по нему номер и обновляется.
    if let Some(dir) = git(&["rev-parse", "--absolute-git-dir"]) {
        println!("cargo:rerun-if-changed={dir}/logs/HEAD");
    }
    let build: String = git(&["rev-parse", "HEAD"])
        .unwrap_or_default()
        .chars()
        .filter(char::is_ascii_hexdigit)
        .take(7)
        .collect();
    println!("cargo:rustc-env=SKETCHOVER_BUILD={build}");
    tauri_build::build()
}
