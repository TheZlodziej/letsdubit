//! Headless Let's dub it! client for tests. Prints one line per change and runs
//! until stdin closes or Ctrl+C, then leaves.
//!
//!   bot host <relay> <name>                → "code KXR-428", "people Ola:browser:connected:mic …"
//!   bot join <relay> <code> <name> [--mic] → "status joined", "people …"

use letsdubit_codec_json::JsonCodec;
use letsdubit_core::game::Person;
use letsdubit_core::host::HostSession;
use letsdubit_core::player::PlayerSession;
use letsdubit_core::session::Session;
use letsdubit_protocol::Device;
use letsdubit_relay_ws::WsConnector;
use letsdubit_runtime::{channel, run, Handle};
use std::io::Write;
use std::sync::Mutex;
use std::time::Duration;
use tokio::io::AsyncReadExt;

fn people(list: &[Person]) -> String {
    let p: Vec<String> = list
        .iter()
        .map(|p| {
            let device = if p.device == Device::Browser { "browser" } else { "desktop" };
            let conn = if p.connected { "connected" } else { "away" };
            format!("{}:{device}:{conn}{}", p.name, if p.mic_ready { ":mic" } else { "" })
        })
        .collect();
    format!("people {}", p.join(" "))
}

/// Prints each line once, when it changes.
fn printer() -> impl Fn(Vec<String>) {
    let last = Mutex::new(Vec::<String>::new());
    move |lines| {
        let mut last = last.lock().unwrap();
        let mut out = std::io::stdout().lock();
        for l in &lines {
            if !last.contains(l) {
                let _ = writeln!(out, "{l}");
            }
        }
        let _ = out.flush();
        *last = lines;
    }
}

async fn until_stopped<S: Session + 'static>(handle: Handle<S>) {
    let stdin_closed = async {
        let mut buf = [0u8; 64];
        let mut stdin = tokio::io::stdin();
        while matches!(stdin.read(&mut buf).await, Ok(n) if n > 0) {}
    };
    tokio::select! {
        _ = stdin_closed => {}
        _ = tokio::signal::ctrl_c() => {}
    }
    handle.leave(Duration::from_secs(2)).await;
}

#[tokio::main]
async fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let print = printer();
    match args.iter().map(String::as_str).collect::<Vec<_>>()[..] {
        ["host", relay, name] => {
            let s = HostSession::new("dp-bot".into(), relay.into(), name.into(), JsonCodec);
            let (h, cmds) = channel();
            tokio::spawn(run(WsConnector, s, cmds, move |s: &HostSession<JsonCodec>| {
                let v = s.view();
                let mut lines = vec![format!("status {:?}", v.status).to_lowercase()];
                lines.extend(v.code.map(|c| format!("code {c}")));
                lines.push(people(&v.players));
                print(lines);
            }));
            h.act(|s| s.host());
            until_stopped(h).await;
        }
        ["join", relay, code, name, ref rest @ ..] => {
            let mic = rest.contains(&"--mic");
            let s = PlayerSession::new(relay.into(), code.into(), name.into(), Device::Desktop, JsonCodec);
            let (h, cmds) = channel();
            tokio::spawn(run(WsConnector, s, cmds, move |s: &PlayerSession<JsonCodec>| {
                let v = s.view();
                print(vec![format!("status {:?}", v.status).to_lowercase(), people(&v.people)]);
            }));
            h.act(move |s| {
                let mut fx = s.set_mic_ready(mic);
                fx.extend(s.join());
                fx
            });
            until_stopped(h).await;
        }
        _ => {
            eprintln!("usage: bot host <relay> <name> | bot join <relay> <code> <name> [--mic]");
            std::process::exit(2);
        }
    }
}
