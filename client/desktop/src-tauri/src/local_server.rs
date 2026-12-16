//! The local server (DUB-22): the relay, run inside the app on a port the host picks,
//! with who is connected, disconnecting them, and a log.

use letsdubit_protocol::Device;
use letsdubit_relay::adapters::addresses::{share_urls, this_computer};
use letsdubit_relay::adapters::{random::OsRandom, ws::WsListener};
use letsdubit_relay::rooms::{Hub, HOST_AWAY_LIMIT};
use letsdubit_relay::{serve_owned, Control, Role};
use serde::Serialize;
use std::net::IpAddr;
use std::sync::{Arc, Mutex};
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::async_runtime::JoinHandle;
use tauri::State;

/// Log lines kept; older ones go.
const LOG_LINES: usize = 2000;

struct Running {
    port: u16,
    /// None: every interface.
    iface: Option<IpAddr>,
    ipv6_off: bool,
    control: Control,
    task: JoinHandle<()>,
}

#[derive(Default)]
pub struct LocalServer {
    running: tokio::sync::Mutex<Option<Running>>,
    log: Arc<Mutex<Vec<LogLineDto>>>,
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
    /// "*" or the IP address it listens on (DUB-25).
    iface: String,
    ipv6_off: bool,
    addresses: Vec<String>,
    people: Vec<PersonDto>,
}

fn ms(t: SystemTime) -> u64 {
    t.duration_since(UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
}

async fn status_of(r: &Option<Running>) -> StatusDto {
    let Some(r) = r else {
        return StatusDto { running: false, port: 7777, iface: "*".into(), ipv6_off: false, addresses: vec![], people: vec![] };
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
    let (iface, addresses) = match r.iface {
        None => ("*".to_string(), share_urls(&this_computer(), r.port)),
        Some(ip) => (ip.to_string(), share_urls(&[ip], r.port)),
    };
    StatusDto { running: true, port: r.port, iface, ipv6_off: r.ipv6_off, addresses, people }
}

#[tauri::command]
pub async fn server_status(state: State<'_, LocalServer>) -> Result<StatusDto, String> {
    Ok(status_of(&*state.running.lock().await).await)
}

/// "*" (or nothing) is every interface; otherwise an IP address, brackets allowed (DUB-25).
fn parse_iface(raw: &str) -> Result<Option<IpAddr>, String> {
    let v = raw.trim();
    let v = v.strip_prefix('[').and_then(|v| v.strip_suffix(']')).unwrap_or(v);
    if v.is_empty() || v == "*" {
        return Ok(None);
    }
    v.parse::<IpAddr>().map(Some).map_err(|_| "Use * or an IP address, like 192.168.1.20".into())
}

#[tauri::command]
pub async fn server_start(state: State<'_, LocalServer>, port: u16, iface: Option<String>) -> Result<StatusDto, String> {
    if port < 1024 {
        return Err("Use a port from 1024 to 65535".into());
    }
    let ip = parse_iface(iface.as_deref().unwrap_or("*"))?;
    let mut running = state.running.lock().await;
    if running.is_none() {
        let bound = match ip {
            None => WsListener::bind(("::", port)).await,
            Some(ip) => WsListener::bind((ip, port)).await,
        };
        let listener = bound.map_err(|e| match e.kind() {
            std::io::ErrorKind::AddrInUse => format!("Port {port} is in use, pick another"),
            std::io::ErrorKind::AddrNotAvailable => format!("{} isn't an address of this computer", ip.map(|i| i.to_string()).unwrap_or_default()),
            _ => format!("Couldn't start the server: {e}"),
        })?;
        let ipv6_off = listener.ipv6_off();
        let log = state.log.clone();
        let line = move |text: String| {
            let mut l = log.lock().unwrap();
            l.push(LogLineDto { at: ms(SystemTime::now()), text });
            let extra = l.len().saturating_sub(LOG_LINES);
            l.drain(..extra);
        };
        line(match ip {
            None => format!("Server started on port {port}, every interface"),
            Some(ip) => format!("Server started on {ip}, port {port}"),
        });
        if ipv6_off {
            line("IPv6 is off on this computer, listening on IPv4 only".into());
        }
        let (server, control) = serve_owned(listener, Hub::new(OsRandom, HOST_AWAY_LIMIT), line);
        *running = Some(Running { port, iface: ip, ipv6_off, control, task: tauri::async_runtime::spawn(server) });
    }
    Ok(status_of(&running).await)
}

#[tauri::command]
pub async fn server_stop(state: State<'_, LocalServer>) -> Result<(), String> {
    if let Some(r) = state.running.lock().await.take() {
        r.control.stop();
        r.task.abort();
    }
    Ok(())
}

#[tauri::command]
pub async fn server_disconnect(state: State<'_, LocalServer>, id: u64) -> Result<(), String> {
    if let Some(r) = &*state.running.lock().await {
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
/// `{ "relayUrl": "wss://…" }`. Empty when there is none.
#[tauri::command]
pub fn defaults_relay() -> String {
    #[derive(serde::Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct Defaults {
        relay_url: Option<String>,
    }
    let path = std::env::current_exe().ok().and_then(|exe| Some(exe.parent()?.join("defaults.json")));
    path.and_then(|p| std::fs::read_to_string(p).ok())
        .and_then(|text| serde_json::from_str::<Defaults>(&text).ok())
        .and_then(|d| d.relay_url)
        .unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn star_or_nothing_is_every_interface() {
        assert_eq!(parse_iface("*"), Ok(None));
        assert_eq!(parse_iface(" "), Ok(None));
    }

    #[test]
    fn an_ip_address_with_or_without_brackets() {
        assert_eq!(parse_iface("192.168.1.20"), Ok(Some("192.168.1.20".parse().unwrap())));
        assert_eq!(parse_iface("[fd00::20]"), Ok(Some("fd00::20".parse().unwrap())));
    }

    #[test]
    fn anything_else_says_why() {
        assert_eq!(parse_iface("my laptop"), Err("Use * or an IP address, like 192.168.1.20".into()));
    }
}
