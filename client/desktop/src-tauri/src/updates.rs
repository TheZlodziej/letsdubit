//! In-app updates (DUB-37): the Tauri updater plugin, behind two commands. A release build knows its
//! release's latest.json and the updater's public key (scripts/updater.mjs); any other build has
//! neither, and never offers an update.

use std::fmt::Display;
use std::time::Duration;

use serde::Serialize;
use tauri::{ipc::Channel, AppHandle};
use tauri_plugin_updater::UpdaterExt;

/// A newer version on this build's release, and the version running now.
#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
pub struct UpdateOffer {
    pub version: String,
    pub current: String,
    /// The release's page, to download it by hand (Jakub, 19 Dec: "install it from *this* link").
    #[serde(skip_serializing_if = "Option::is_none")]
    pub page: Option<String>,
    /// What's new in it, as written on GitHub (DUB-146). The UI shows it as plain text.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub news: Option<String>,
}

/// A newer version, as latest.json has it.
struct Found {
    version: String,
    current: String,
    notes: Option<String>,
}

/// What the check found, as the UI sees it: a failed check (no address, offline, the release being
/// replaced) offers nothing, and the next start asks again.
fn offer<E: Display>(found: Result<Option<Found>, E>, page: Option<String>) -> Option<UpdateOffer> {
    match found {
        Ok(Some(Found { version, current, notes })) => {
            Some(UpdateOffer { version, current, page, news: notes.as_deref().and_then(whats_new) })
        }
        Ok(None) => None,
        Err(e) => {
            eprintln!("Update check: {e}");
            None
        }
    }
}

/// The GitHub release page of a release's latest.json: `…/releases/download/<tag>/latest.json` →
/// `…/releases/tag/<tag>`. Only GitHub addresses, so the browser never opens anything else.
fn release_page(endpoint: &str) -> Option<String> {
    let rest = endpoint.strip_prefix("https://github.com/")?;
    let (repo, file) = rest.split_once("/releases/download/")?;
    let tag = file.strip_suffix("/latest.json")?;
    let plain = |s: &str| !s.is_empty() && s.chars().all(|c| c.is_ascii_alphanumeric() || "-_.".contains(c));
    let (owner, name) = repo.split_once('/')?;
    (plain(owner) && plain(name) && plain(tag)).then(|| format!("https://github.com/{owner}/{name}/releases/tag/{tag}"))
}

/// Where GitHub gives a release page's description: `…/releases/tag/<tag>` → `api…/releases/tags/<tag>`.
fn description_address(page: &str) -> Option<String> {
    let (repo, tag) = page.strip_prefix("https://github.com/")?.split_once("/releases/tag/")?;
    Some(format!("https://api.github.com/repos/{repo}/releases/tags/{tag}"))
}

/// The description in GitHub's answer; an empty one is an answer too.
fn description(answer: &str) -> Option<String> {
    let release: serde_json::Value = serde_json::from_str(answer).ok()?;
    Some(release.get("body")?.as_str().unwrap_or_default().to_owned())
}

/// What's new: a description down to the release job's own "Version …, built from …" and the line above that.
fn whats_new(description: &str) -> Option<String> {
    let own: Vec<&str> =
        description.lines().take_while(|l| !(l.starts_with("Version ") && l.contains(", built from "))).collect();
    let text = own.join("\n");
    let text = text.trim_end();
    let text = text.strip_suffix("\n---").unwrap_or(text).trim();
    (!text.is_empty() && text != "---").then(|| text.to_owned())
}

/// The release's description as it is now, so Jakub can change it after the release. None without an answer.
async fn description_now(page: &str) -> Option<String> {
    let url = description_address(page)?;
    let answer = tauri::async_runtime::spawn_blocking(move || letsdubit_http_download::text(&url, Duration::from_secs(3)));
    match answer.await.ok()? {
        Ok(answer) => description(&answer),
        Err(e) => {
            eprintln!("What's new: {e}");
            None
        }
    }
}

/// This build's release page, from the update address its release config set.
fn page(app: &AppHandle) -> Option<String> {
    let endpoint = app.config().plugins.0.get("updater")?.get("endpoints")?.get(0)?.as_str()?.to_owned();
    release_page(&endpoint)
}

/// Downloaded bytes as a whole percent of the file; none while its size is unknown.
fn percent(downloaded: u64, total: Option<u64>) -> Option<u8> {
    match total {
        Some(t) if t > 0 => Some((downloaded.saturating_mul(100) / t).min(100) as u8),
        _ => None,
    }
}

#[tauri::command]
pub async fn update_check(app: AppHandle) -> Option<UpdateOffer> {
    // Host party waits for the answer (DUB-206).
    let found = match app.updater_builder().timeout(Duration::from_secs(5)).build() {
        Ok(updater) => updater.check().await.map(|u| {
            u.map(|u| Found { version: u.version, current: u.current_version, notes: u.body })
        }),
        Err(e) => Err(e),
    };
    let mut offer = offer(found, page(&app))?;
    if let Some(page) = &offer.page {
        if let Some(now) = description_now(page).await {
            offer.news = whats_new(&now);
        }
    }
    Some(offer)
}

/// Opens the release page in the browser.
#[tauri::command]
pub fn update_open_page(app: AppHandle) -> Result<(), String> {
    let url = page(&app).ok_or("@no_release_page")?;
    #[cfg(windows)]
    let opened = std::process::Command::new("explorer").arg(&url).spawn();
    #[cfg(target_os = "macos")]
    let opened = std::process::Command::new("open").arg(&url).spawn();
    #[cfg(all(unix, not(target_os = "macos")))]
    let opened = std::process::Command::new("xdg-open").arg(&url).spawn();
    opened.map(|_| ()).map_err(|_| "@no_browser".into())
}

/// Why the update can't be looked for or downloaded, as the UI's code for it.
fn failed(e: tauri_plugin_updater::Error) -> String {
    use tauri_plugin_updater::Error;
    match e {
        Error::Reqwest(_) | Error::Network(_) => "@no_server".into(),
        Error::Io(e) => letsdubit_core::reason::why(e),
        e => e.to_string(),
    }
}

/// Downloads the update, checks its signature, installs it and restarts. Windows' installer closes
/// the app itself; the other platforms restart here.
#[tauri::command]
pub async fn update_install(app: AppHandle, progress: Channel<u8>) -> Result<(), String> {
    let update = app.updater().map_err(failed)?.check().await.map_err(failed)?
        .ok_or("@no_update")?;
    let (mut downloaded, mut shown) = (0u64, None);
    let bytes = update
        .download(
            |chunk, total| {
                downloaded += chunk as u64;
                let p = percent(downloaded, total);
                if p.is_some() && p != shown {
                    shown = p;
                    let _ = progress.send(p.unwrap_or_default());
                }
            },
            || {},
        )
        .await
        .map_err(failed)?;
    // Windows: install starts the installer and closes the app, which must not end the installer.
    letsdubit_ffmpeg::let_new_programs_outlive_app(true).map_err(|e| e.to_string())?;
    if let Err(e) = update.install(bytes) {
        let _ = letsdubit_ffmpeg::let_new_programs_outlive_app(false);
        return Err(e.to_string());
    }
    app.restart()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_failed_check_offers_nothing() {
        assert_eq!(offer::<&str>(Err("EmptyEndpoints"), None), None);
    }

    #[test]
    fn no_newer_version_offers_nothing() {
        assert_eq!(offer::<&str>(Ok(None), None), None);
    }

    fn found(notes: Option<&str>) -> Result<Option<Found>, &'static str> {
        Ok(Some(Found { version: "0.1.58".into(), current: "0.1.52".into(), notes: notes.map(Into::into) }))
    }

    #[test]
    fn a_newer_version_is_offered_with_the_current_one() {
        assert_eq!(
            offer(found(None), Some("https://github.com/o/r/releases/tag/desktop-dev".into())),
            Some(UpdateOffer {
                version: "0.1.58".into(),
                current: "0.1.52".into(),
                page: Some("https://github.com/o/r/releases/tag/desktop-dev".into()),
                news: None,
            })
        );
    }

    // DUB-146
    const DETAILS: &str = "Version 0.1.58, built from abc on main. Online server: wss://play.letsdubit.pl/relay.";

    #[test]
    fn without_github_the_offer_has_the_text_the_release_was_made_with() {
        assert_eq!(offer(found(Some("- Beeps")), None).unwrap().news.as_deref(), Some("- Beeps"));
        assert_eq!(offer(found(Some("")), None).unwrap().news, None);
    }

    #[test]
    fn the_description_is_asked_from_the_release_page_s_own_repository() {
        assert_eq!(
            description_address("https://github.com/o/r/releases/tag/desktop-latest").as_deref(),
            Some("https://api.github.com/repos/o/r/releases/tags/desktop-latest")
        );
        assert_eq!(description_address("https://example.net/o/r/releases/tag/desktop-latest"), None);
    }

    #[test]
    fn an_empty_description_is_an_answer_and_an_error_is_not() {
        assert_eq!(description(r#"{"tag_name":"desktop-dev","body":"Hi"}"#).as_deref(), Some("Hi"));
        assert_eq!(description(r#"{"body":null}"#).as_deref(), Some(""));
        assert_eq!(description(r#"{"message":"API rate limit exceeded"}"#), None);
        assert_eq!(description("<html>"), None);
    }

    #[test]
    fn what_s_new_is_the_description_above_the_build_s_details() {
        assert_eq!(whats_new(&format!("- Beeps\n- Voices\n\n---\n\n{DETAILS}")).as_deref(), Some("- Beeps\n- Voices"));
        // As GitHub's own editor saves it.
        assert_eq!(whats_new(&format!("Hello!\r\n\r\nBye\r\n\r\n---\r\n\r\n{DETAILS}")).as_deref(), Some("Hello!\n\nBye"));
        // The line above the details deleted, or everything replaced.
        assert_eq!(whats_new(&format!("Hello!\n{DETAILS}")).as_deref(), Some("Hello!"));
        assert_eq!(whats_new("Hello!").as_deref(), Some("Hello!"));
    }

    #[test]
    fn a_description_of_only_details_says_nothing_is_new() {
        assert_eq!(whats_new(DETAILS), None);
        assert_eq!(whats_new(&format!("---\n\n{DETAILS}")), None);
        assert_eq!(whats_new(" \r\n"), None);
    }

    #[test]
    fn the_release_page_comes_from_the_update_address() {
        assert_eq!(
            release_page("https://github.com/thezlodziej/letsdubit/releases/download/desktop-latest/latest.json").as_deref(),
            Some("https://github.com/thezlodziej/letsdubit/releases/tag/desktop-latest")
        );
        assert_eq!(
            release_page("https://github.com/thezlodziej/letsdubit/releases/download/desktop-dev/latest.json").as_deref(),
            Some("https://github.com/thezlodziej/letsdubit/releases/tag/desktop-dev")
        );
    }

    #[test]
    fn only_github_release_addresses_give_a_page() {
        assert_eq!(release_page("https://example.net/o/r/releases/download/desktop-dev/latest.json"), None);
        assert_eq!(release_page("https://github.com/o/r/releases/download/desktop-dev/other.json"), None);
        assert_eq!(release_page("https://github.com/o/r/releases/download/a b&c/latest.json"), None);
        assert_eq!(release_page("https://github.com/o/r/x/releases/download/desktop-dev/latest.json"), None);
        assert_eq!(release_page(""), None);
    }

    #[test]
    fn progress_is_a_whole_percent_capped_at_100() {
        assert_eq!(percent(0, Some(200)), Some(0));
        assert_eq!(percent(85, Some(200)), Some(42));
        assert_eq!(percent(200, Some(200)), Some(100));
        assert_eq!(percent(250, Some(200)), Some(100));
    }

    #[test]
    fn progress_is_unknown_without_a_size() {
        assert_eq!(percent(1000, None), None);
        assert_eq!(percent(1000, Some(0)), None);
    }
}
