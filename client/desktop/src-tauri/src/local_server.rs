//! The local server (DUB-22): the relay, run inside the app on a port the host picks,
//! with who is connected, disconnecting them, and a log.

use crate::firewall::{allow_players, blocks_players, Blocks};
use letsdubit_core::reason::{reason, why};
use letsdubit_protocol::Device;
use letsdubit_relay::adapters::addresses::{share_urls, this_computer};
use letsdubit_relay::adapters::web::{self_signed, usable, Site};
use letsdubit_relay::adapters::{random::OsRandom, ws::WsListener};
use std::path::{Path, PathBuf};
use letsdubit_relay::rooms::{Held, Hub, HOST_AWAY_LIMIT};
use letsdubit_relay::{serve_owned, Control, Role};
use letsdubit_versioned_json::write_whole;
use serde::Serialize;
use std::sync::atomic::{AtomicU16, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tauri::async_runtime::JoinHandle;
use tauri::{Manager, State};

/// Log lines kept; older ones go.
const LOG_LINES: usize = 2000;
/// How long the firewall's answer is used before it is asked again.
const FIREWALL_AGAIN: Duration = Duration::from_secs(5);

struct Running {
    port: u16,
    web: bool,
    control: Control,
    task: JoinHandle<()>,
}

pub type Port = Arc<AtomicU16>;

pub struct LocalServer {
    running: tokio::sync::Mutex<Option<Running>>,
    /// The port it runs on, 0 when it doesn't.
    port: Port,
    log: Arc<Mutex<Vec<LogLineDto>>>,
    /// The app's data folder, for the certificate.
    data: PathBuf,
    /// The web app's built files, when this build has them (DUB-31).
    web_dir: Option<PathBuf>,
    /// What the firewall said last, and when.
    firewall: tokio::sync::Mutex<Option<(Instant, Option<Blocks>)>>,
}

impl LocalServer {
    pub fn new(data: PathBuf, web_dir: Option<PathBuf>, port: Port) -> Self {
        Self { running: Default::default(), port, log: Default::default(), data, web_dir, firewall: Default::default() }
    }
}

/// The web app's built files: bundled beside the app as `web`, else (a development build) client/web/dist.
pub fn web_dir(app: &tauri::App) -> Option<PathBuf> {
    let bundled = app.path().resource_dir().ok().map(|d| d.join("web"));
    #[cfg(debug_assertions)]
    let bundled = bundled.filter(|d| d.join("index.html").is_file()).or_else(|| Some(Path::new(env!("CARGO_MANIFEST_DIR")).join("../../web/dist")));
    bundled.filter(|d| d.join("index.html").is_file())
}

#[derive(Clone, Serialize)]
pub struct LogLineDto {
    /// Milliseconds since 1970.
    at: u64,
    text: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PersonDto {
    id: u64,
    name: String,
    role: &'static str,
    device: &'static str,
    address: String,
    since: u64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StatusDto {
    running: bool,
    port: u16,
    /// This computer's address players type before the port (DUB-25).
    here: String,
    people: Vec<PersonDto>,
    /// Also serving the web app over https (DUB-31).
    web: bool,
    /// The Mac's firewall refuses players on other devices (DUB-192).
    blocked: Option<Blocks>,
}

fn ms(t: SystemTime) -> u64 {
    t.duration_since(UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
}

async fn status_of(r: &Option<Running>, blocked: Option<Blocks>) -> StatusDto {
    let Some(r) = r else {
        return StatusDto { running: false, port: 6767, here: here(), people: vec![], web: false, blocked: None };
    };
    let people = r
        .control
        .people()
        .await
        .into_iter()
        .map(|p| {
            let device = |d: Device| if d == Device::Browser { "browser" } else { "desktop" };
            let (name, role, dev) = match p.role {
                Role::Host { name } => (name, "host", "desktop"),
                Role::Player { name, device: d } => (name, "player", device(d)),
                Role::Connecting => (String::new(), "connecting", "desktop"),
            };
            PersonDto { id: p.id, name, role, device: dev, address: p.address.map(|a| a.ip().to_string()).unwrap_or_default(), since: ms(p.since) }
        })
        .collect();
    StatusDto { running: true, port: r.port, here: here(), people, web: r.web, blocked }
}

#[tauri::command]
pub async fn server_status(state: State<'_, LocalServer>) -> Result<StatusDto, String> {
    let blocked = state.blocked().await;
    Ok(status_of(&*state.running.lock().await, blocked).await)
}

/// The first address players can type ("192.168.1.20" or "[fd00::20]"), or this computer's own.
fn here() -> String {
    host_of(share_urls(&this_computer(), 1).first().map(String::as_str))
}

fn host_of(url: Option<&str>) -> String {
    url.and_then(|u| u.strip_prefix("ws://")).and_then(|h| h.rsplit_once(':')).map(|(h, _)| h.to_string()).unwrap_or_else(|| "127.0.0.1".into())
}

#[tauri::command]
pub async fn server_start(state: State<'_, LocalServer>, port: u16, web: Option<bool>) -> Result<StatusDto, String> {
    state.start(port, web.unwrap_or(false), None).await
}

impl LocalServer {
    /// Whether the firewall refuses its players. The lobby asks every moment, the firewall is asked now and then, so the
    /// warning goes soon after the host allows the app.
    async fn blocked(&self) -> Option<Blocks> {
        if self.port.load(Ordering::Relaxed) == 0 {
            return None;
        }
        let mut asked = self.firewall.lock().await;
        match *asked {
            Some((at, blocked)) if at.elapsed() < FIREWALL_AGAIN => blocked,
            _ => {
                let blocked = blocks_players().await;
                *asked = Some((Instant::now(), blocked));
                blocked
            }
        }
    }

    /// `held`: the party its last run had, which it goes on with (DUB-151).
    pub async fn start(&self, port: u16, web: bool, held: Option<Held>) -> Result<StatusDto, String> {
        if port < 1024 {
            return Err("@port_range".into());
        }
        let mut running = self.running.lock().await;
        if running.is_none() {
            let site = if web {
                let dir = self.web_dir.clone().ok_or("@no_web")?;
                let mut names: Vec<String> = this_computer().iter().map(|ip| ip.to_string()).collect();
                names.extend(["localhost".to_string(), "127.0.0.1".to_string()]);
                let (cert_pem, key_pem) = certificate(&self.data, names).map_err(why)?;
                Some(Site { dir, cert_pem, key_pem })
            } else {
                None
            };
            let bound = match site {
                Some(site) => WsListener::bind_site(("::", port), site).await,
                None => WsListener::bind(("::", port)).await,
            };
            let listener = bound.map_err(|e| {
                if e.kind() == std::io::ErrorKind::AddrInUse {
                    // One that goes on keeps the address its players have.
                    reason(if held.is_some() { "port_taken" } else { "port_used" }, &[("port", &port.to_string())])
                } else {
                    why(e)
                }
            })?;
            let log = self.log.clone();
            let line = move |text: String| {
                let mut l = log.lock().unwrap();
                l.push(LogLineDto { at: ms(SystemTime::now()), text });
                let extra = l.len().saturating_sub(LOG_LINES);
                l.drain(..extra);
            };
            line(reason("started", &[("port", &port.to_string())]));
            if web {
                line(reason("web", &[("port", &port.to_string())]));
            }
            if listener.ipv6_off() {
                line(reason("ipv4_only", &[]));
            }
            let hub = Hub::one_lobby(OsRandom, HOST_AWAY_LIMIT);
            let hub = match held {
                Some(held) => hub.holding(held, Instant::now()),
                None => hub,
            };
            let (server, control) = serve_owned(listener, hub, line);
            self.port.store(port, Ordering::Relaxed);
            *self.firewall.lock().await = None;
            *running = Some(Running { port, web, control, task: tauri::async_runtime::spawn(server) });
        }
        Ok(status_of(&running, self.blocked().await).await)
    }
}

/// Has macOS ask for a password to let players through its firewall (DUB-192). The answer is in the status: still blocked
/// when they said no.
#[tauri::command]
pub async fn server_allow(state: State<'_, LocalServer>, prompt: String) -> Result<StatusDto, String> {
    allow_players(&prompt).await.map_err(why)?;
    *state.firewall.lock().await = None;
    let blocked = state.blocked().await;
    Ok(status_of(&*state.running.lock().await, blocked).await)
}

#[tauri::command]
pub async fn server_stop(state: State<'_, LocalServer>) -> Result<(), String> {
    if let Some(r) = state.running.lock().await.take() {
        state.port.store(0, Ordering::Relaxed);
        r.control.stop();
        r.task.abort();
    }
    Ok(())
}

#[tauri::command]
pub async fn server_disconnect(state: State<'_, LocalServer>, app: State<'_, crate::AppState>, id: u64) -> Result<(), String> {
    if let Some(r) = &*state.running.lock().await {
        // Told first, so the party hears that they were removed, not that they left (DUB-193).
        if let Some(name) = r.control.people().await.into_iter().find(|p| p.id == id).and_then(|p| if let Role::Player { name, .. } = p.role { Some(name) } else { None }) {
            app.host.act(move |s| s.server_removes(&name));
        }
        r.control.disconnect(id);
    }
    Ok(())
}

#[tauri::command]
pub fn server_logs(state: State<'_, LocalServer>) -> Vec<LogLineDto> {
    state.log.lock().unwrap().clone()
}

#[tauri::command]
pub fn server_clear_logs(state: State<'_, LocalServer>) {
    state.log.lock().unwrap().clear();
}

/// The Online relay a deployment ships with: `defaults.json` beside the app,
/// `{ "relayUrl": "wss://…" }`, else the build's (LETSDUBIT_RELAY_URL; build.rs sets it per branch).
/// Empty when there is none.
#[tauri::command]
pub fn defaults_relay() -> String {
    let path = std::env::current_exe().ok().and_then(|exe| Some(exe.parent()?.join("defaults.json")));
    online_relay(path.and_then(|p| std::fs::read_to_string(p).ok()).as_deref(), option_env!("LETSDUBIT_RELAY_URL"))
}

/// `defaults.json`'s relay when it names one, else the build's.
fn online_relay(defaults_json: Option<&str>, built: Option<&str>) -> String {
    #[derive(serde::Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct Defaults {
        relay_url: Option<String>,
    }
    defaults_json
        .and_then(|text| serde_json::from_str::<Defaults>(text).ok())
        .and_then(|d| d.relay_url)
        .filter(|u| !u.trim().is_empty())
        .or_else(|| built.map(str::to_string))
        .map(|u| u.trim().to_string())
        .unwrap_or_default()
}

/// The local server's self-signed certificate and key (PEM), kept in the app's data folder so players
/// click through the browser's warning once, not on every start (DUB-31). Damaged ones are made again (DUB-145).
fn certificate(data: &Path, names: Vec<String>) -> std::io::Result<(String, String)> {
    let (cert, key) = (data.join("local-server-cert.pem"), data.join("local-server-key.pem"));
    if let (Ok(c), Ok(k)) = (std::fs::read_to_string(&cert), std::fs::read_to_string(&key)) {
        if usable(&c, &k) {
            return Ok((c, k));
        }
    }
    let (c, k) = self_signed(names)?;
    write_whole(&cert, c.as_bytes())?;
    write_whole(&key, k.as_bytes())?;
    Ok((c, k))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn online_relay_is_the_builds_without_defaults_json() {
        assert_eq!(online_relay(None, Some("wss://play.letsdubit.pl/relay")), "wss://play.letsdubit.pl/relay");
        assert_eq!(online_relay(Some("{}"), Some("wss://dev.letsdubit.pl/relay")), "wss://dev.letsdubit.pl/relay");
        assert_eq!(online_relay(Some(r#"{"relayUrl":""}"#), Some("wss://dev.letsdubit.pl/relay")), "wss://dev.letsdubit.pl/relay");
        assert_eq!(online_relay(None, None), "");
    }

    #[test]
    fn online_relay_prefers_defaults_json() {
        let json = r#"{"relayUrl":"wss://party.example/relay"}"#;
        assert_eq!(online_relay(Some(json), Some("wss://play.letsdubit.pl/relay")), "wss://party.example/relay");
        assert_eq!(online_relay(Some("not json"), Some("wss://play.letsdubit.pl/relay")), "wss://play.letsdubit.pl/relay");
    }

    #[test]
    fn the_certificate_is_made_once_and_kept() {
        let data = std::env::temp_dir().join(format!("letsdubit-cert-{}", ms(SystemTime::now())));
        std::fs::create_dir_all(&data).unwrap();
        let first = certificate(&data, vec!["localhost".into()]).unwrap();
        assert!(first.0.contains("BEGIN CERTIFICATE") && first.1.contains("PRIVATE KEY"));
        assert_eq!(certificate(&data, vec!["localhost".into()]).unwrap(), first);
    }

    /// DUB-145: a damaged one stopped Local parties for good.
    #[test]
    fn a_damaged_certificate_or_key_is_made_again() {
        let data = std::env::temp_dir().join(format!("letsdubit-cert-damaged-{}", std::process::id()));
        std::fs::create_dir_all(&data).unwrap();
        let get = || certificate(&data, vec!["localhost".into()]).unwrap();
        let mut last = get();
        let half = |s: &str| s.as_bytes()[..s.len() / 2].to_vec();
        for file in ["local-server-cert.pem", "local-server-key.pem"] {
            let whole = std::fs::read_to_string(data.join(file)).unwrap();
            let other = self_signed(vec!["localhost".into()]).unwrap();
            let other = if file.contains("cert") { other.0 } else { other.1 };
            for damaged in [vec![], vec![0; 300], vec![0xff; 300], half(&whole), whole.replacen("MI", "AA", 1).into_bytes(), other.into_bytes()] {
                std::fs::write(data.join(file), damaged).unwrap();
                let now = get();
                assert!(usable(&now.0, &now.1) && now != last, "{file}");
                assert_eq!(get(), now, "and kept");
                last = now;
            }
        }
        let _ = std::fs::remove_dir_all(&data);
    }

    #[test]
    fn here_is_the_host_part_of_the_first_address() {
        assert_eq!(host_of(Some("ws://192.168.1.20:1")), "192.168.1.20");
        assert_eq!(host_of(Some("ws://[fd00::20]:1")), "[fd00::20]");
    }

    #[test]
    fn here_without_a_network_is_this_computer() {
        assert_eq!(host_of(None), "127.0.0.1");
    }
}
