//! In-app updates (DUB-36): the Tauri updater plugin, behind two commands. A release build knows its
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
}

/// What the check found, as the UI sees it: a failed check (no address, offline, the release being
/// replaced) offers nothing, and the next start asks again.
fn offer<E: Display>(found: Result<Option<(String, String)>, E>) -> Option<UpdateOffer> {
    match found {
        Ok(Some((version, current))) => Some(UpdateOffer { version, current }),
        Ok(None) => None,
        Err(e) => {
            eprintln!("Update check: {e}");
            None
        }
    }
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
    offer(found)
}

/// Downloads the update, checks its signature, installs it and restarts. Windows' installer closes
/// the app itself; the other platforms restart here.
#[tauri::command]
pub async fn update_install(app: AppHandle, progress: Channel<u8>) -> Result<(), String> {
    let update = app.updater().map_err(|e| e.to_string())?.check().await.map_err(|e| e.to_string())?
        .ok_or("There's no newer version any more")?;
    let (mut downloaded, mut shown) = (0u64, None);
    update
        .download_and_install(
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
    app.restart()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_failed_check_offers_nothing() {
        assert_eq!(offer::<&str>(Err("EmptyEndpoints")), None);
    }

    #[test]
    fn no_newer_version_offers_nothing() {
        assert_eq!(offer::<&str>(Ok(None)), None);
    }

    #[test]
    fn a_newer_version_is_offered_with_the_current_one() {
        assert_eq!(
            offer::<&str>(Ok(Some(("0.1.58".into(), "0.1.52".into())))),
            Some(UpdateOffer { version: "0.1.58".into(), current: "0.1.52".into() })
        );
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
