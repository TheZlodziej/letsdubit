//! DUB-5 AC1, AC2, AC4, AC5: a host and players, each a core session on the
//! runtime, through the real relay over WebSockets.

use letsdubit_codec_json::JsonCodec;
use letsdubit_core::game::{Character, LineInfo, Part};
use letsdubit_core::host::{HostSession, LobbyView, Status};
use letsdubit_core::player::{EndReason, JoinError, PlayerSession, PlayerStatus, PlayerView};
use letsdubit_core::id::Id;
use letsdubit_core::ports::{FrameReceiver, FrameSender, RelayConnector};
use letsdubit_protocol::{ClientFrame, Device, RelayFrame};
use letsdubit_relay::adapters::{random::OsRandom, ws::WsListener};
use letsdubit_relay::limits::Limits;
use letsdubit_relay::rooms::{Held, Hub, HOST_AWAY_LIMIT};
use letsdubit_relay_ws::WsConnector;
use letsdubit_core::session::Effect;
use letsdubit_runtime::{channel, close_party, end_party, is_open, run, Handle};
use std::time::Duration;
use tokio::sync::watch;

async fn relay() -> String {
    let listener = WsListener::bind("127.0.0.1:0").await.unwrap();
    let url = format!("ws://{}", listener.local_addr());
    tokio::spawn(letsdubit_relay::serve(listener, Hub::new(OsRandom, HOST_AWAY_LIMIT)));
    url
}

fn host(url: &str) -> (Handle<HostSession<JsonCodec>>, watch::Receiver<LobbyView>) {
    host_with(url, |s| s.host())
}

fn host_with(url: &str, open: impl FnOnce(&mut HostSession<JsonCodec>) -> Vec<Effect> + Send + 'static) -> (Handle<HostSession<JsonCodec>>, watch::Receiver<LobbyView>) {
    let s = HostSession::new("dp-test".into(), url.into(), "Jakub".into(), JsonCodec);
    let (view_tx, view_rx) = watch::channel(s.view());
    let (h, cmds) = channel();
    tokio::spawn(run(WsConnector, s, cmds, move |s: &HostSession<JsonCodec>| {
        let _ = view_tx.send(s.view());
    }));
    h.act(open);
    (h, view_rx)
}

fn player(url: &str, code: &str, name: &str) -> (Handle<PlayerSession<JsonCodec>>, watch::Receiver<PlayerView>) {
    player_on(Device::Browser, url, code, name)
}

fn player_on(device: Device, url: &str, code: &str, name: &str) -> (Handle<PlayerSession<JsonCodec>>, watch::Receiver<PlayerView>) {
    let s = PlayerSession::new(url.into(), code.into(), name.into(), device, JsonCodec);
    let (view_tx, view_rx) = watch::channel(s.view());
    let (h, cmds) = channel();
    tokio::spawn(run(WsConnector, s, cmds, move |s: &PlayerSession<JsonCodec>| {
        let _ = view_tx.send(s.view());
    }));
    h.act(|s| s.join());
    (h, view_rx)
}

async fn until<T: Clone + std::fmt::Debug>(rx: &mut watch::Receiver<T>, ok: impl Fn(&T) -> bool) -> T {
    let got = tokio::time::timeout(Duration::from_secs(5), rx.wait_for(|v| ok(v))).await.map(|v| v.unwrap().clone());
    got.unwrap_or_else(|_| panic!("timed out; last view: {:?}", *rx.borrow()))
}

#[tokio::test]
async fn players_join_and_see_each_other() {
    let url = relay().await;
    let (_h, mut hv) = host(&url);
    let code = until(&mut hv, |v| v.status == Status::Open).await.code.unwrap();

    let (_ola, mut ov) = player(&url, &code, "Ola");
    until(&mut ov, |v| v.status == PlayerStatus::Joined).await;
    let (_marek, mut mv) = player(&url, &code.to_lowercase().replace('-', ""), "Marek");
    let seen = until(&mut mv, |v| v.people.len() == 2).await;
    assert_eq!(seen.host_name.as_deref(), Some("Jakub"));
    assert_eq!(seen.people.iter().map(|p| p.name.as_str()).collect::<Vec<_>>(), ["Ola", "Marek"]);
}

#[tokio::test]
async fn a_taken_name_or_a_wrong_code_is_refused() {
    let url = relay().await;
    let (_h, mut hv) = host(&url);
    let code = until(&mut hv, |v| v.status == Status::Open).await.code.unwrap();
    let (_ola, mut ov) = player(&url, &code, "Ola");
    until(&mut ov, |v| v.status == PlayerStatus::Joined).await;

    let (_copy, mut cv) = player(&url, &code, "OLA");
    until(&mut cv, |v| v.status == PlayerStatus::Refused(JoinError::NameTaken)).await;
    let (_lost, mut lv) = player(&url, "ZZZ-999", "Sam");
    until(&mut lv, |v| v.status == PlayerStatus::Refused(JoinError::NoSuchLobby)).await;
}

#[tokio::test]
async fn players_learn_the_party_ended_when_the_host_leaves() {
    let url = relay().await;
    let (h, mut hv) = host(&url);
    let code = until(&mut hv, |v| v.status == Status::Open).await.code.unwrap();
    let (_ola, mut ov) = player(&url, &code, "Ola");
    until(&mut ov, |v| v.status == PlayerStatus::Joined).await;
    h.leave(Duration::from_secs(2)).await;
    until(&mut ov, |v| v.status == PlayerStatus::Ended(EndReason::LobbyClosed)).await;
}

#[tokio::test]
async fn a_player_who_leaves_frees_the_name() {
    let url = relay().await;
    let (_h, mut hv) = host(&url);
    let code = until(&mut hv, |v| v.status == Status::Open).await.code.unwrap();
    let (ola, mut ov) = player(&url, &code, "Ola");
    until(&mut ov, |v| v.status == PlayerStatus::Joined).await;
    until(&mut hv, |v| v.players.len() == 1).await;
    ola.leave(Duration::from_secs(2)).await;
    until(&mut hv, |v| v.players.is_empty()).await;
    let (_again, mut av) = player(&url, &code, "Ola");
    until(&mut av, |v| v.status == PlayerStatus::Joined).await;
}

/// Finding 8 (DUB-169), from the app and from the browser.
#[tokio::test]
async fn a_player_who_leaves_a_recording_and_joins_again_plays_their_character() {
    for device in [Device::Desktop, Device::Browser] {
        let url = relay().await;
        let (h, mut hv) = host(&url);
        let code = until(&mut hv, |v| v.status == Status::Open).await.code.unwrap();
        let (ola, mut ov) = player_on(device, &url, &code, "Ola");
        until(&mut ov, |v| v.status == PlayerStatus::Joined).await;
        until(&mut hv, |v| v.players.len() == 1).await;
        h.act(|s| {
            s.set_lines(vec![LineInfo { id: Id::parse("22222222-2222-4222-8222-222222222222").unwrap(), character: vela(), start_ms: 0, end_ms: 1000, text: String::new() }]);
            s.set_cast(vec![Character { id: vela(), name: "Vela".into(), colour: "#A98BFF".into(), lines: 1 }]);
            let mut fx = s.assign(&vela(), Part::Player("Ola".into()));
            fx.extend(s.start_recording());
            fx
        });
        until(&mut ov, |v| v.recording).await;
        ola.leave(Duration::from_secs(2)).await;
        until(&mut hv, |v| v.players.is_empty() && v.cast[0].part == Part::Original).await;
        let (_again, mut av) = player_on(device, &url, &code, "Ola");
        until(&mut av, |v| v.recording && v.roles.iter().any(|r| r.played_by.as_deref() == Some("Ola"))).await;
    }
}

// DUB-121, finding 118: "If the host's network hangs while sending, Close lobby and giving characters do nothing."

/// A relay that opens a lobby, then takes nothing more: every send after the first hangs.
struct Hung;
struct HungSender(tokio::sync::mpsc::UnboundedSender<RelayFrame>);
struct HungReceiver(tokio::sync::mpsc::UnboundedReceiver<RelayFrame>);

impl RelayConnector for Hung {
    type Sender = HungSender;
    type Receiver = HungReceiver;
    async fn connect(&self, _url: &str) -> std::io::Result<(HungSender, HungReceiver)> {
        let (tx, rx) = tokio::sync::mpsc::unbounded_channel();
        Ok((HungSender(tx), HungReceiver(rx)))
    }
}

impl FrameSender for HungSender {
    async fn send(&mut self, frame: ClientFrame) -> std::io::Result<()> {
        if !matches!(frame, ClientFrame::CreateLobby { .. }) {
            return std::future::pending().await;
        }
        let _ = self.0.send(RelayFrame::LobbyCreated { code: "KXR428".into(), host_token: "t".into() });
        let _ = self.0.send(RelayFrame::PeerJoined { peer: 1, name: "Ola".into(), device: Device::Browser, rejoined: false });
        Ok(())
    }
    async fn close(&mut self) {
        std::future::pending().await
    }
}

impl FrameReceiver for HungReceiver {
    async fn recv(&mut self) -> Option<RelayFrame> {
        self.0.recv().await
    }
}

/// A host with Ola in the lobby, on a network that hangs.
async fn hung_host() -> (Handle<HostSession<JsonCodec>>, watch::Receiver<LobbyView>) {
    let mut s = HostSession::new("dp-test".into(), "ws://r".into(), "Jakub".into(), JsonCodec);
    s.set_cast(vec![Character { id: vela(), name: "Vela".into(), colour: "#A98BFF".into(), lines: 1 }]);
    let (view_tx, mut view_rx) = watch::channel(s.view());
    let (h, cmds) = channel();
    tokio::spawn(run(Hung, s, cmds, move |s: &HostSession<JsonCodec>| {
        let _ = view_tx.send(s.view());
    }));
    h.act(|s| s.host());
    until(&mut view_rx, |v| v.players.len() == 1).await;
    (h, view_rx)
}

fn vela() -> Id {
    Id::parse("00010203-0405-4607-8809-0a0b0c0d0e0f").unwrap()
}

#[tokio::test]
async fn characters_can_be_given_while_the_network_hangs() {
    let (h, mut v) = hung_host().await;
    h.act(|s| s.assign(&vela(), Part::Player("Ola".into())));
    until(&mut v, |v| v.cast[0].part == Part::Player("Ola".into())).await;
}

#[tokio::test]
async fn the_lobby_closes_while_the_network_hangs() {
    let (h, mut v) = hung_host().await;
    let asked = tokio::time::Instant::now();
    let leave = tokio::spawn(async move { h.leave(Duration::from_secs(4)).await; h });
    until(&mut v, |v| v.status == Status::Idle).await;
    assert!(asked.elapsed() < Duration::from_secs(1), "the screen doesn't wait for the relay");
    let h = leave.await.unwrap();
    assert!(asked.elapsed() < Duration::from_secs(4), "and it stops trying to tell it");
    h.act(|s| s.host());
    until(&mut v, |v| v.status == Status::Open).await;
}

#[tokio::test(start_paused = true)]
async fn a_frame_that_cant_be_sent_is_a_lost_connection() {
    let (_h, mut v) = hung_host().await;
    let got = tokio::time::timeout(Duration::from_secs(40), v.wait_for(|v| v.status == Status::Reconnecting)).await;
    assert!(got.is_ok());
}

/// Commands also work while a connection is being made, which can take 10 seconds.
#[tokio::test]
async fn a_party_can_be_left_while_it_connects() {
    struct Never;
    impl RelayConnector for Never {
        type Sender = HungSender;
        type Receiver = HungReceiver;
        async fn connect(&self, _url: &str) -> std::io::Result<(HungSender, HungReceiver)> {
            std::future::pending().await
        }
    }
    let s = HostSession::new("dp-test".into(), "ws://r".into(), "Jakub".into(), JsonCodec);
    let (view_tx, mut v) = watch::channel(s.view());
    let (h, cmds) = channel();
    tokio::spawn(run(Never, s, cmds, move |s: &HostSession<JsonCodec>| {
        let _ = view_tx.send(s.view());
    }));
    h.act(|s| s.host());
    until(&mut v, |v| v.status == Status::Connecting).await;
    h.leave(Duration::from_secs(4)).await;
    assert_eq!(v.borrow().status, Status::Idle);
}

/// Leave goes before the pieces that still wait.
#[tokio::test]
async fn closing_the_lobby_doesnt_wait_for_a_big_file() {
    let url = relay().await;
    let (h, mut hv) = host(&url);
    let code = until(&mut hv, |v| v.status == Status::Open).await.code.unwrap();
    let (_ola, mut ov) = player(&url, &code, "Ola");
    until(&mut hv, |v| v.players.len() == 1).await;
    h.act(|s| s.share_result(vec![1u8; 30 << 20], "x.zip".into(), String::new(), "WEBVTT\n".into()));
    h.leave(Duration::from_secs(4)).await;
    until(&mut ov, |v| v.status == PlayerStatus::Ended(EndReason::LobbyClosed)).await;
}

/// The host's way to the relay, which can be cut and made again.
async fn way_to(url: &str) -> (watch::Sender<bool>, String) {
    let (cut, cuts) = watch::channel(false);
    let way = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let hosts_url = format!("ws://{}", way.local_addr().unwrap());
    let to = url.trim_start_matches("ws://").to_string();
    tokio::spawn(async move {
        while let Ok((mut near, _)) = way.accept().await {
            let (to, mut cuts) = (to.clone(), cuts.clone());
            tokio::spawn(async move {
                if *cuts.borrow() {
                    return;
                }
                let mut far = tokio::net::TcpStream::connect(to).await.unwrap();
                tokio::select! {
                    _ = tokio::io::copy_bidirectional(&mut near, &mut far) => {}
                    _ = cuts.wait_for(|cut| *cut) => {}
                }
            });
        }
    });
    (cut, hosts_url)
}

/// DUB-216, B50: a host who left while offline kept the players waiting for 5 minutes.
#[tokio::test(flavor = "multi_thread")]
async fn a_party_left_while_offline_ends_once_the_server_can_be_told() {
    let url = relay().await;
    let (cut, hosts_url) = way_to(&url).await;
    let (h, mut hv) = host(&hosts_url);
    let code = until(&mut hv, |v| v.status == Status::Open).await.code.unwrap();
    let (_ola, mut ov) = player(&url, &code, "Ola");
    until(&mut hv, |v| v.players.len() == 1).await;
    cut.send(true).unwrap();
    until(&mut hv, |v| v.status == Status::Reconnecting).await;
    let end = tokio::spawn(async move { end_party(&WsConnector, &h, Duration::from_secs(60)).await; h });
    until(&mut hv, |v| v.status == Status::Idle).await;
    tokio::time::sleep(Duration::from_millis(200)).await;
    assert!(ov.borrow().host_away && ov.borrow().status == PlayerStatus::Joined);
    cut.send(false).unwrap();
    tokio::time::timeout(Duration::from_secs(15), ov.wait_for(|v| v.status == PlayerStatus::Ended(EndReason::LobbyClosed))).await.unwrap().unwrap();
    end.await.unwrap();
}

/// A host whose connection works needs no second one.
#[tokio::test]
async fn leaving_says_whether_the_server_heard_it() {
    let url = relay().await;
    let (cut, hosts_url) = way_to(&url).await;
    for offline in [false, true] {
        let (h, mut hv) = host(&hosts_url);
        until(&mut hv, |v| v.status == Status::Open).await;
        cut.send(offline).unwrap();
        if offline {
            until(&mut hv, |v| v.status == Status::Reconnecting).await;
        }
        assert_eq!(h.leave(Duration::from_secs(4)).await, !offline);
    }
}

/// Findings 116 and 117 over real connections: the host's network goes away and comes back while Ola keeps takes and
/// the host exports.
#[tokio::test]
async fn takes_and_the_result_arrive_after_the_hosts_network_was_gone() {
    let url = relay().await;
    let (cut, hosts_url) = way_to(&url).await;
    let (h, mut hv) = host(&hosts_url);
    let code = until(&mut hv, |v| v.status == Status::Open).await.code.unwrap();
    let (ola, mut ov) = player(&url, &code, "Ola");
    until(&mut hv, |v| v.players.len() == 1).await;
    let line = |n: u8| Id::parse(&format!("3f2b8c1e-9a4d-4e7f-b2c6-1d0e5a9f8b0{n}")).unwrap();
    h.act(move |s| {
        s.set_takes(Box::new(Keeps));
        s.set_lines((1..=3).map(|n| LineInfo { id: line(n), character: vela(), start_ms: 0, end_ms: 1000, text: String::new() }).collect());
        s.set_cast(vec![Character { id: vela(), name: "Vela".into(), colour: "#A98BFF".into(), lines: 3 }]);
        s.assign(&vela(), Part::Player("Ola".into()));
        s.start_recording()
    });
    until(&mut ov, |v| v.recording).await;
    ola.act(move |s| s.send_take(line(1), 0, vec![1; 1000], 1, true));
    until(&mut hv, |v| v.cast[0].kept == 1).await;

    cut.send(true).unwrap();
    until(&mut hv, |v| v.status == Status::Reconnecting).await;
    until(&mut ov, |v| v.host_away).await;
    for n in 2..=3 {
        ola.act(move |s| s.send_take(line(n), 0, vec![n; 300 << 10], 1, true));
    }
    h.act(|s| s.share_result(vec![5u8; 300 << 10], "x.zip".into(), String::new(), "WEBVTT\n".into()));
    cut.send(false).unwrap();
    until(&mut hv, |v| v.cast[0].kept == 3).await;
    until(&mut ov, |v| v.result == Some((2, 2))).await;
}

struct Keeps;
impl letsdubit_core::ports::TakeSink for Keeps {
    fn take(&self, _: &Id, _: u64, _: &[u8], _: bool) -> std::io::Result<()> {
        Ok(())
    }
}

/// DUB-148: after a crash the host couldn't get back into their party.
#[tokio::test]
async fn a_party_a_crash_left_open_is_found_and_gone_on_with_or_closed() {
    let url = relay().await;
    let crash = |h: Handle<HostSession<JsonCodec>>| async move {
        let (tx, rx) = tokio::sync::oneshot::channel();
        h.act(move |s| {
            let _ = tx.send(s.open_party().expect("open"));
            vec![]
        });
        // Its last handle goes, and the connection with it.
        rx.await.unwrap()
    };
    let (h, mut hv) = host(&url);
    let code = until(&mut hv, |v| v.status == Status::Open).await.code.unwrap();
    let (_ola, mut ov) = player(&url, &code, "Ola");
    until(&mut ov, |v| v.status == PlayerStatus::Joined).await;
    let left = crash(h).await;
    until(&mut ov, |v| v.host_away).await;

    assert_eq!(is_open(&WsConnector, &left).await, Some(true));
    // Nobody saw it being asked.
    assert!(ov.borrow().host_away);
    let (h, mut hv) = host_with(&url, { let left = left.clone(); move |s| s.reopen(left) });
    let v = until(&mut hv, |v| v.status == Status::Open).await;
    assert_eq!((v.code, v.players.len()), (Some(code), 1));
    until(&mut ov, |v| !v.host_away).await;

    let left = crash(h).await;
    until(&mut ov, |v| v.host_away).await;
    close_party(&WsConnector, &left).await;
    until(&mut ov, |v| v.status == PlayerStatus::Ended(EndReason::LobbyClosed)).await;
    assert_eq!(is_open(&WsConnector, &left).await, Some(false));
    // No server there: nobody knows.
    assert_eq!(is_open(&WsConnector, &letsdubit_core::host::OpenParty { relay_url: "ws://127.0.0.1:1".into(), ..left }).await, None);
}

/// DUB-151: a Local party's server ends with the host's app. Jakub, 25 Dec: "yes local and singleplayers should survive too."
#[test]
fn a_local_party_goes_on_when_its_server_starts_again() {
    // What crashes: the server and the host. The players are elsewhere.
    let app = || tokio::runtime::Builder::new_multi_thread().worker_threads(1).enable_all().build().unwrap();
    let one_lobby = |port: u16, held: Option<Held>| async move {
        let listener = WsListener::bind(("127.0.0.1", port)).await.unwrap();
        let port = listener.local_addr().port();
        let hub = Hub::one_lobby(OsRandom, HOST_AWAY_LIMIT);
        tokio::spawn(letsdubit_relay::serve(listener, match held {
            Some(held) => hub.holding(held, std::time::Instant::now()),
            None => hub,
        }));
        port
    };
    let first = app();
    let port = first.block_on(one_lobby(0, None));
    let url = format!("ws://127.0.0.1:{port}");
    let (h, mut hv) = first.block_on(async { host(&url) });
    let elsewhere = app();
    let (_ola, mut ov, left, code) = elsewhere.block_on(async {
        let code = until(&mut hv, |v| v.status == Status::Open).await.code;
        let (ola, mut ov) = player(&url, "", "Ola");
        until(&mut ov, |v| v.status == PlayerStatus::Joined).await;
        until(&mut hv, |v| v.players.len() == 1).await;
        let (tx, rx) = tokio::sync::oneshot::channel();
        h.act(move |s| {
            let _ = tx.send(s.open_party().expect("open"));
            vec![]
        });
        (ola, ov, rx.await.unwrap(), code)
    });
    first.shutdown_timeout(Duration::from_secs(1));
    elsewhere.block_on(async {
        until(&mut ov, |v| v.status != PlayerStatus::Joined).await;
        let held = Held { code: left.code.clone(), host_token: left.host_token.clone(), host_name: left.host_name.clone(), players: left.people.clone() };
        assert_eq!(one_lobby(port, Some(held)).await, port);
        let (_h, mut hv) = host_with(&url, move |s| s.reopen(left));
        let v = until(&mut hv, |v| v.status == Status::Open && v.players.iter().any(|p| p.connected)).await;
        assert_eq!((v.code, v.players.len()), (code, 1));
        until(&mut ov, |v| v.status == PlayerStatus::Joined && !v.host_away).await;
    });
}

/// DUB-164: the player reads why, not that the server can't be reached.
#[tokio::test]
async fn a_player_hears_that_a_local_server_cant_encrypt() {
    let url = relay().await.replace("ws://", "local://");
    let (_p, mut pv) = player(&url, "", "Ola");
    until(&mut pv, |v| v.status == PlayerStatus::NotEncrypted).await;
}

/// DUB-196: a lobby where no game starts closes by itself, and both apps know why.
#[tokio::test]
async fn an_idle_lobby_closes_and_both_apps_know_why() {
    let listener = WsListener::bind("127.0.0.1:0").await.unwrap();
    let url = format!("ws://{}", listener.local_addr());
    let limits = Limits { idle: Some(Duration::from_secs(1)), ..Limits::ONLINE };
    tokio::spawn(letsdubit_relay::serve_limited(listener, Hub::new(OsRandom, HOST_AWAY_LIMIT), limits));

    let (_h, mut hv) = host(&url);
    let code = until(&mut hv, |v| v.status == Status::Open).await.code.unwrap();
    let (_ola, mut ov) = player(&url, &code, "Ola");
    until(&mut ov, |v| v.status == PlayerStatus::Joined).await;

    let closed = until(&mut hv, |v| v.status == Status::Closed).await;
    assert_eq!(closed.closes_in, Some(0));
    let ended = until(&mut ov, |v| matches!(v.status, PlayerStatus::Ended(_))).await;
    assert_eq!(ended.closes_in, Some(0));
}
