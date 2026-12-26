//! Who this computer is: the host's or player's name, the relay to use,
//! the theme and its colours, and a random computer ID made on first launch.

use crate::ports::{ProfileStore, Random};
use crate::script::is_colour;
use letsdubit_protocol::{display_code, validate_name, NameError};
use std::io;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Theme {
    System,
    Light,
    Dark,
}

/// One theme's own colours, each as #RRGGBB; `None` keeps the theme's (DUB-81).
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Colours {
    pub accent: Option<String>,
    pub background: Option<String>,
    pub panels: Option<String>,
    pub text: Option<String>,
}

impl Colours {
    /// In capitals; one that isn't #RRGGBB goes back to the theme's.
    fn checked(self) -> Self {
        let ok = |c: Option<String>| c.filter(|c| is_colour(c)).map(|c| c.to_uppercase());
        Self { accent: ok(self.accent), background: ok(self.background), panels: ok(self.panels), text: ok(self.text) }
    }
}

/// The own colours of Light and Dark.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct ThemeColours {
    pub light: Colours,
    pub dark: Colours,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Profile {
    pub name: String,
    pub relay_url: String,
    /// Copy browser link's base, where browser players open the join page
    /// ("" = the relay's server, when it ends in /relay).
    pub web_url: String,
    pub theme: Theme,
    pub colours: ThemeColours,
    /// A random UUID, made on first launch (Settings can make a new one).
    pub install_id: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RelayError {
    Empty,
    /// Not ws:// or wss://.
    Scheme,
    NoHost,
    /// An IPv6 address without its square brackets, or with one missing.
    Ipv6Brackets,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum WebError {
    /// Not http:// or https://.
    Scheme,
    NoHost,
}

/// Every field that is wrong, so the UI can mark them all at once.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ProfileError {
    pub name: Option<NameError>,
    pub relay: Option<RelayError>,
    pub web: Option<WebError>,
}

/// The name as it will be shown.
pub fn check_name(raw: &str) -> Result<String, NameError> {
    validate_name(raw)
}

fn split_scheme(url: &str) -> Option<(bool, &str)> {
    let lower = url.get(..6).unwrap_or(url).to_ascii_lowercase();
    if lower.starts_with("wss://") {
        Some((true, &url[6..]))
    } else if lower.starts_with("ws://") {
        Some((false, &url[5..]))
    } else {
        None
    }
}

/// `[v6]`, `[v6]:port`, or a host with at most one colon (`name:port`).
fn ipv6_bracketed_right(host: &str) -> bool {
    match host.strip_prefix('[') {
        Some(rest) => match rest.split_once(']') {
            Some((_, after)) => after.is_empty() || after.starts_with(':'),
            None => false,
        },
        None => !host.contains(']') && host.matches(':').count() <= 1,
    }
}

/// The relay address, trimmed, if it is a ws:// or wss:// URL with a host.
pub fn check_relay(raw: &str) -> Result<String, RelayError> {
    let url = raw.trim();
    if url.is_empty() {
        return Err(RelayError::Empty);
    }
    let (_, rest) = split_scheme(url).ok_or(RelayError::Scheme)?;
    let host = rest.split('/').next().unwrap_or("");
    if host.is_empty() || host.chars().any(char::is_whitespace) {
        return Err(RelayError::NoHost);
    }
    if !ipv6_bracketed_right(host) {
        return Err(RelayError::Ipv6Brackets);
    }
    Ok(url.to_string())
}

/// How a player's app reaches a Local party's server: encrypted, never over ws:// (Jakub, 26 Dec: "I think you can force
/// encrypted one because its safer"). One typed with wss:// and a name has a certificate that can be checked, so it stays.
pub fn local_server(relay: &str) -> String {
    match split_scheme(relay) {
        Some((secure, rest)) if !secure || is_ip(rest) => format!("local://{rest}"),
        _ => relay.to_string(),
    }
}

/// Whether "192.168.1.20:6767/…" or "[fd00::20]:6767" names a computer by its address.
fn is_ip(at: &str) -> bool {
    let host = at.split('/').next().unwrap_or(at);
    host.parse::<std::net::SocketAddr>().is_ok() || host.trim_matches(['[', ']']).parse::<std::net::IpAddr>().is_ok()
}

/// The browser link base, trimmed and without a trailing slash; "" is allowed.
pub fn check_web(raw: &str) -> Result<String, WebError> {
    let url = raw.trim();
    if url.is_empty() {
        return Ok(String::new());
    }
    let lower = url.get(..8).unwrap_or(url).to_ascii_lowercase();
    let rest = if lower.starts_with("https://") {
        &url[8..]
    } else if lower.starts_with("http://") {
        &url[7..]
    } else {
        return Err(WebError::Scheme);
    };
    let host = rest.split('/').next().unwrap_or("");
    if host.is_empty() || host.chars().any(char::is_whitespace) {
        return Err(WebError::NoHost);
    }
    Ok(url.trim_end_matches('/').to_string())
}

/// The link browser players open to join, if there is a web client to open:
/// the browser link base when one is set, else the relay's own server when the
/// relay sits under `/relay` (the HTTPS setup serves both from one domain).
/// A bare relay (ws://host:7777) has no web client, so there is no link.
pub fn join_link(relay_url: &str, web_url: &str, code: &str) -> Option<String> {
    let code = display_code(code);
    let web = web_url.trim().trim_end_matches('/');
    if !web.is_empty() {
        return Some(format!("{web}/j/{code}"));
    }
    let url = relay_url.trim();
    let (secure, rest) = split_scheme(url).unwrap_or((true, url));
    let (host, path) = rest.split_once('/').map(|(h, p)| (h, format!("/{p}"))).unwrap_or((rest, String::new()));
    let path = path.trim_end_matches('/').strip_suffix("/relay")?;
    let scheme = if secure { "https" } else { "http" };
    Some(format!("{scheme}://{host}{path}/j/{code}"))
}

/// A fresh computer ID: a random (version 4) UUID.
pub fn new_install_id(random: &mut impl Random) -> String {
    crate::id::Id::new(random).to_string()
}

impl Profile {
    pub fn new(name: &str, relay_url: &str, web_url: &str, theme: Theme, install_id: String) -> Result<Self, ProfileError> {
        // No relay yet is fine (the setup wizard doesn't ask); one typed in must be right.
        let relay = if relay_url.trim().is_empty() { Ok(String::new()) } else { check_relay(relay_url) };
        match (check_name(name), relay, check_web(web_url)) {
            (Ok(name), Ok(relay_url), Ok(web_url)) => Ok(Self { name, relay_url, web_url, theme, colours: ThemeColours::default(), install_id }),
            (n, r, w) => Err(ProfileError { name: n.err(), relay: r.err(), web: w.err() }),
        }
    }

    /// The same profile with these colours.
    pub fn with_colours(self, colours: ThemeColours) -> Self {
        Self { colours: ThemeColours { light: colours.light.checked(), dark: colours.dark.checked() }, ..self }
    }
}

#[derive(Debug)]
pub enum SaveError {
    Invalid(ProfileError),
    Io(io::Error),
}

/// Checks and saves the profile, keeping the computer ID or making one on first save.
pub fn save_profile(
    store: &impl ProfileStore,
    random: &mut impl Random,
    name: &str,
    relay_url: &str,
    web_url: &str,
    theme: Theme,
    colours: ThemeColours,
) -> Result<Profile, SaveError> {
    let install_id = match store.load().map_err(SaveError::Io)? {
        Some(p) => p.install_id,
        None => new_install_id(random),
    };
    let profile = Profile::new(name, relay_url, web_url, theme, install_id).map_err(SaveError::Invalid)?.with_colours(colours);
    store.save(&profile).map_err(SaveError::Io)?;
    Ok(profile)
}

/// Gives this computer a fresh ID (Settings, Regenerate); the rest stays.
pub fn new_computer_id(store: &impl ProfileStore, random: &mut impl Random) -> Result<Profile, SaveError> {
    let mut profile = store
        .load()
        .map_err(SaveError::Io)?
        .ok_or_else(|| SaveError::Io(io::Error::new(io::ErrorKind::NotFound, "no profile yet")))?;
    profile.install_id = new_install_id(random);
    store.save(&profile).map_err(SaveError::Io)?;
    Ok(profile)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::RefCell;

    struct Memory(RefCell<Option<Profile>>);
    impl ProfileStore for Memory {
        fn load(&self) -> io::Result<Option<Profile>> {
            Ok(self.0.borrow().clone())
        }
        fn save(&self, p: &Profile) -> io::Result<()> {
            *self.0.borrow_mut() = Some(p.clone());
            Ok(())
        }
    }

    struct Fixed(u8);
    impl Random for Fixed {
        fn fill(&mut self, buf: &mut [u8]) {
            buf.fill(self.0);
        }
    }

    #[test]
    fn first_save_makes_a_computer_id_and_later_saves_keep_it() {
        let store = Memory(RefCell::new(None));
        let p = save_profile(&store, &mut Fixed(0xab), "Jakub", "ws://localhost:7777", "", Theme::System, ThemeColours::default()).unwrap();
        assert_eq!(p.install_id, "abababab-abab-4bab-abab-abababababab");
        let p = save_profile(&store, &mut Fixed(0x01), "Kuba", "ws://localhost:7777", "", Theme::Dark, ThemeColours::default()).unwrap();
        assert_eq!((p.name.as_str(), p.install_id.as_str()), ("Kuba", "abababab-abab-4bab-abab-abababababab"));
    }

    #[test]
    fn regenerate_gives_a_new_computer_id_and_keeps_the_rest() {
        let store = Memory(RefCell::new(None));
        save_profile(&store, &mut Fixed(0xab), "Jakub", "ws://localhost:7777", "", Theme::Dark, ThemeColours::default()).unwrap();
        let p = new_computer_id(&store, &mut Fixed(0x12)).unwrap();
        assert_eq!((p.name.as_str(), p.install_id.as_str(), p.theme), ("Jakub", "12121212-1212-4212-9212-121212121212", Theme::Dark));
        assert_eq!(store.load().unwrap(), Some(p));
    }

    #[test]
    fn colours_are_saved_in_capitals_and_a_wrong_one_is_the_themes_own() {
        let store = Memory(RefCell::new(None));
        let dark = Colours { accent: Some("#f08a32".into()), background: Some("navy".into()), ..Default::default() };
        let p = save_profile(&store, &mut Fixed(1), "Jakub", "", "", Theme::Dark, ThemeColours { dark, ..Default::default() }).unwrap();
        assert_eq!(p.colours.dark, Colours { accent: Some("#F08A32".into()), ..Default::default() });
        assert_eq!(p.colours.light, Colours::default());
        // A new computer ID keeps them.
        assert_eq!(new_computer_id(&store, &mut Fixed(2)).unwrap().colours, p.colours);
    }

    #[test]
    fn an_invalid_profile_is_not_saved() {
        let store = Memory(RefCell::new(None));
        assert!(matches!(save_profile(&store, &mut Fixed(1), "", "ws://x", "", Theme::System, ThemeColours::default()), Err(SaveError::Invalid(_))));
        assert_eq!(store.load().unwrap(), None);
    }
}
