//! What WebKitGTK, the web view on Linux, leaves to the app: playing the app's own files, and the microphone (DUB-168).

use std::path::{Path, PathBuf};
use tauri::utils::config::BundleType;
use tauri::Url;
use webkit2gtk::glib::prelude::*;
use webkit2gtk::{DeviceInfoPermissionRequest, PermissionRequestExt, SettingsExt, UserMediaPermissionRequest, UserMediaPermissionRequestExt, WebViewExt};

/// Lets GStreamer, which plays WebKitGTK's videos and sounds, read asset:// addresses. The web view's own programs take
/// these variables over, so they are set before anything else starts.
pub fn play_own_files(product: Option<&str>) {
    let exe = std::env::current_exe().ok();
    let packaged = matches!(tauri::utils::platform::bundle_type(), Some(BundleType::Deb));
    // The AppImage sets its own path (its AppRun), and so does `tauri dev`.
    if let Some(dir) = exe.filter(|_| packaged).and_then(|exe| plugin_dir(&exe, product?)) {
        add("GST_PLUGIN_PATH", dir.as_os_str(), ":");
    }
    add("WEBKIT_GST_ALLOWED_URI_PROTOCOLS", "asset".as_ref(), ",");
}

/// Where the .deb puts the plugin that reads asset://, beside /usr/bin: no GStreamer looks there by itself.
fn plugin_dir(exe: &Path, product: &str) -> Option<PathBuf> {
    Some(exe.parent()?.parent()?.join("lib").join(product).join("gstreamer-1.0"))
}

/// Puts `value` first in the list a variable holds.
fn add(name: &str, value: &std::ffi::OsStr, between: &str) {
    let mut list = value.to_os_string();
    if let Some(had) = std::env::var_os(name).filter(|v| !v.is_empty()) {
        list.push(between);
        list.push(had);
    }
    // SAFETY: called first in main, while there is one thread.
    unsafe { std::env::set_var(name, list) };
}

/// Turns the microphone on in the web view and answers its questions, which nobody sees on Linux: yes to the app's own
/// pages, no to any other.
pub fn allow_microphone(window: &tauri::WebviewWindow, dev: Option<Url>) -> tauri::Result<()> {
    window.with_webview(move |view| {
        let view = view.inner();
        if let Some(settings) = WebViewExt::settings(&view) {
            settings.set_enable_media_stream(true);
        }
        view.connect_permission_request(move |view, request| {
            // The list of microphones is a question of its own.
            let microphone = request.is::<DeviceInfoPermissionRequest>()
                || request.downcast_ref::<UserMediaPermissionRequest>().is_some_and(|r| r.is_for_audio_device() && !r.is_for_video_device());
            if microphone && view.uri().is_some_and(|page| is_own(&page, dev.as_ref())) {
                request.allow();
            } else {
                request.deny();
            }
            true
        });
    })
}

/// A page of the app: tauri://localhost, or the dev server in `tauri dev`.
fn is_own(page: &str, dev: Option<&Url>) -> bool {
    let Ok(page) = Url::parse(page) else { return false };
    (page.scheme() == "tauri" && page.host_str() == Some("localhost")) || dev.is_some_and(|dev| page.origin() == dev.origin())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_apps_own_pages_get_the_microphone() {
        for own in ["tauri://localhost", "tauri://localhost/", "tauri://localhost/index.html?x#y"] {
            assert!(is_own(own, None), "{own}");
        }
        for other in ["https://example.com/", "http://localhost:1420/", "http://tauri.localhost/", "tauri://example.com/", "asset://localhost/x.html", "https://example.com/tauri://localhost", "about:blank", ""] {
            assert!(!is_own(other, None), "{other}");
        }
        let dev = Url::parse("http://localhost:1420").unwrap();
        assert!(is_own("http://localhost:1420/", Some(&dev)));
        assert!(!is_own("http://localhost:1421/", Some(&dev)));
        assert!(!is_own("about:blank", Some(&dev)));
    }

    #[test]
    fn the_plugin_is_where_the_deb_puts_it() {
        assert_eq!(plugin_dir(Path::new("/usr/bin/letsdubit-desktop"), "Let’s dub it!").unwrap(), Path::new("/usr/lib/Let’s dub it!/gstreamer-1.0"));
    }

    #[test]
    fn a_variable_keeps_what_it_held() {
        let name = format!("LETSDUBIT_TEST_{}", std::process::id());
        add(&name, "asset".as_ref(), ",");
        assert_eq!(std::env::var(&name).unwrap(), "asset");
        add(&name, "more".as_ref(), ",");
        assert_eq!(std::env::var(&name).unwrap(), "more,asset");
    }
}
