//! In-app updates (DUB-37): the Tauri updater plugin, behind two commands. A release build knows its
//! release's latest.json and the updater's public key (scripts/updater.mjs); any other build has
//! neither, and never offers an update.

use std::fmt::Display;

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
}

/// What the check found, as the UI sees it: a failed check (no address, offline, the release being
/// replaced) offers nothing, and the next start asks again.
fn offer<E: Display>(found: Result<Option<(String, String)>, E>, page: Option<String>) -> Option<UpdateOffer> {
    match found {
        Ok(Some((version, current))) => Some(UpdateOffer { version, current, page }),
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
    let found = match app.updater() {
        Ok(updater) => updater.check().await.map(|u| u.map(|u| (u.version.clone(), u.current_version.clone()))),
        Err(e) => Err(e),
    };
    offer(found, page(&app))
}

/// Opens the release page in the browser.
#[tauri::command]
pub fn update_open_page(app: AppHandle) -> Result<(), String> {
    let url = page(&app).ok_or("This build has no release page")?;
    #[cfg(windows)]
    let opened = std::process::Command::new("explorer").arg(&url).spawn();
    #[cfg(target_os = "macos")]
    let opened = std::process::Command::new("open").arg(&url).spawn();
    #[cfg(all(unix, not(target_os = "macos")))]
    let opened = std::process::Command::new("xdg-open").arg(&url).spawn();
    opened.map(|_| ()).map_err(|e| format!("Can't open the browser: {e}"))
}

/// Downloads the update, checks its signature, installs it and restarts. Windows' installer closes
/// the app itself; the other platforms restart here.
#[tauri::command]
pub async fn update_install(app: AppHandle, progress: Channel<u8>) -> Result<(), String> {
    let update = app.updater().map_err(|e| e.to_string())?.check().await.map_err(|e| e.to_string())?
        .ok_or("There's no newer version any more")?;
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
        .map_err(|e| e.to_string())?;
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

    #[test]
    fn a_newer_version_is_offered_with_the_current_one() {
        assert_eq!(
            offer::<&str>(Ok(Some(("0.1.58".into(), "0.1.52".into()))), Some("https://github.com/o/r/releases/tag/desktop-dev".into())),
            Some(UpdateOffer { version: "0.1.58".into(), current: "0.1.52".into(), page: Some("https://github.com/o/r/releases/tag/desktop-dev".into()) })
        );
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
