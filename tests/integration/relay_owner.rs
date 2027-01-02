//! DUB-22 AC6, AC7: the local server's owner sees who is connected, can disconnect
//! them, and gets a log of what happened.

use letsdubit_protocol::{coded, ClientFrame, Device, RelayFrame, Route};
use letsdubit_relay::adapters::{random::OsRandom, ws::WsListener};
use letsdubit_relay::rooms::{Hub, HOST_AWAY_LIMIT};
use letsdubit_relay::{serve_owned, Control, Role};
use futures_util::{SinkExt, StreamExt};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tokio::net::TcpStream;
use tokio_tungstenite::{connect_async, tungstenite::Message, MaybeTlsStream, WebSocketStream};

type Ws = WebSocketStream<MaybeTlsStream<TcpStream>>;

async fn start() -> (String, Control, Arc<Mutex<Vec<String>>>) {
    let listener = WsListener::bind("127.0.0.1:0").await.expect("bind");
    let addr = listener.local_addr();
    let lines = Arc::new(Mutex::new(Vec::new()));
    let sink = lines.clone();
    let (server, control) = serve_owned(listener, Hub::new(OsRandom, HOST_AWAY_LIMIT), move |line| sink.lock().unwrap().push(line));
    tokio::spawn(server);
    (format!("ws://{addr}"), control, lines)
}

async fn connect(url: &str) -> Ws {
    connect_async(url).await.expect("connect").0
}

async fn send(ws: &mut Ws, f: ClientFrame) {
    ws.send(Message::binary(f.encode())).await.expect("send");
}

/// The next relay frame, or None once the connection is closed.
async fn recv(ws: &mut Ws) -> Option<RelayFrame> {
    loop {
        match tokio::time::timeout(Duration::from_secs(5), ws.next()).await.expect("within 5 s") {
            Some(Ok(Message::Binary(b))) => return Some(RelayFrame::decode(&b).expect("relay frame")),
            Some(Ok(Message::Close(_))) | None | Some(Err(_)) => return None,
            Some(Ok(_)) => {}
        }
    }
}

async fn eventually(mut ok: impl FnMut() -> bool) {
    for _ in 0..50 {
        if ok() {
            return;
        }
        tokio::time::sleep(Duration::from_millis(20)).await;
    }
    assert!(ok(), "never happened");
}

#[tokio::test]
async fn lists_who_is_connected_with_name_device_and_address() {
    let (url, control, _) = start().await;
    let mut host = connect(&url).await;
    send(&mut host, ClientFrame::CreateLobby { install_id: "i".into(), host_name: "Jakub".into() }).await;
    let Some(RelayFrame::LobbyCreated { code, .. }) = recv(&mut host).await else { panic!("no lobby") };
    let mut player = connect(&url).await;
    send(&mut player, ClientFrame::Join { code, name: "Ola".into(), device: Device::Browser, key: String::new(), last: String::new() }).await;
    assert!(matches!(recv(&mut player).await, Some(RelayFrame::Joined { .. })));
    let _idle = connect(&url).await;

    let mut people = control.people().await;
    for _ in 0..50 {
        if people.len() == 3 {
            break;
        }
        tokio::time::sleep(Duration::from_millis(20)).await;
        people = control.people().await;
    }
    assert_eq!(people.len(), 3, "{people:?}");
    assert_eq!(people[0].role, Role::Host { name: "Jakub".into() });
    assert_eq!(people[1].role, Role::Player { name: "Ola".into(), device: Device::Browser });
    assert_eq!(people[2].role, Role::Connecting);
    assert!(people.iter().all(|p| p.address.map(|a| a.ip().is_loopback()).unwrap_or(false)), "{people:?}");
}

#[tokio::test]
async fn disconnecting_a_player_removes_them_and_closes_their_connection() {
    let (url, control, _) = start().await;
    let mut host = connect(&url).await;
    send(&mut host, ClientFrame::CreateLobby { install_id: "i".into(), host_name: "Jakub".into() }).await;
    let Some(RelayFrame::LobbyCreated { code, .. }) = recv(&mut host).await else { panic!("no lobby") };
    let mut player = connect(&url).await;
    send(&mut player, ClientFrame::Join { code, name: "Ola".into(), device: Device::Desktop, key: String::new(), last: String::new() }).await;
    assert!(matches!(recv(&mut player).await, Some(RelayFrame::Joined { .. })));
    assert!(matches!(recv(&mut host).await, Some(RelayFrame::PeerJoined { .. })));

    let ola = control.people().await.into_iter().find(|p| matches!(&p.role, Role::Player { .. })).expect("Ola listed").id;
    control.disconnect(ola);
    assert_eq!(recv(&mut player).await, Some(RelayFrame::Kicked));
    assert_eq!(recv(&mut player).await, None, "closed after Kicked");
    assert!(matches!(recv(&mut host).await, Some(RelayFrame::PeerLeft { .. })));
    eventually(|| true).await;
    assert_eq!(control.people().await.len(), 1);
}

#[tokio::test]
async fn logs_connections_lobbies_joins_and_disconnects() {
    let (url, control, lines) = start().await;
    let mut host = connect(&url).await;
    send(&mut host, ClientFrame::CreateLobby { install_id: "i".into(), host_name: "Jakub".into() }).await;
    let Some(RelayFrame::LobbyCreated { code, .. }) = recv(&mut host).await else { panic!("no lobby") };
    let mut player = connect(&url).await;
    send(&mut player, ClientFrame::Join { code: code.clone(), name: "Ola".into(), device: Device::Browser, key: String::new(), last: String::new() }).await;
    recv(&mut player).await;
    let ola = control.people().await.into_iter().find(|p| matches!(&p.role, Role::Player { .. })).unwrap().id;
    control.disconnect(ola);
    drop(player);
    // Coded, for the app to say in its language (DUB-181).
    let gone = coded("disconnected_by_you", &[("who", "Ola"), ("address", "127.0.0.1")]);
    let has = |s: &str| lines.lock().unwrap().iter().any(|l| l.contains(s));
    eventually(|| has(&gone)).await;
    let all = lines.lock().unwrap().join("\n");
    for want in [coded("connected", &[("who", "127.0.0.1")]), coded("made", &[("name", "Jakub"), ("code", &code)]), coded("joined", &[("name", "Ola"), ("code", &code)]), gone] {
        assert!(all.contains(&want), "missing {want:?} in\n{all}");
    }
}

#[tokio::test]
async fn stopping_closes_the_lobbies_and_the_connections() {
    let (url, control, lines) = start().await;
    let mut host = connect(&url).await;
    send(&mut host, ClientFrame::CreateLobby { install_id: "i".into(), host_name: "Jakub".into() }).await;
    assert!(matches!(recv(&mut host).await, Some(RelayFrame::LobbyCreated { .. })));
    control.stop();
    assert_eq!(recv(&mut host).await, Some(RelayFrame::LobbyClosed));
    assert_eq!(recv(&mut host).await, None);
    assert!(lines.lock().unwrap().iter().any(|l| l == "@stopped"));
}

/// Found on a MacBook: a player still getting the finished video read "The connection was lost. Reconnecting…" when the
/// host closed a Local party. Each piece they got made them tell the host so, which the stopped server hung up on.
#[tokio::test]
async fn a_player_still_getting_a_video_hears_that_the_party_closed() {
    const PIECES: usize = 32;
    let (url, control, _) = start().await;
    let mut host = connect(&url).await;
    send(&mut host, ClientFrame::CreateLobby { install_id: "i".into(), host_name: "Jakub".into() }).await;
    let Some(RelayFrame::LobbyCreated { code, .. }) = recv(&mut host).await else { panic!("no lobby") };
    let mut player = connect(&url).await;
    send(&mut player, ClientFrame::Join { code, name: "Ola".into(), device: Device::Browser, key: String::new(), last: String::new() }).await;
    assert!(matches!(recv(&mut player).await, Some(RelayFrame::Joined { .. })));
    for _ in 0..PIECES {
        send(&mut host, ClientFrame::Send { to: Route::AllPlayers, payload: vec![0; 250_000] }).await;
    }
    send(&mut host, ClientFrame::Leave).await;
    while recv(&mut host).await.is_some_and(|f| f != RelayFrame::LobbyClosed) {}
    control.stop();

    let mut pieces = 0;
    let last = loop {
        // A slow connection.
        tokio::time::sleep(Duration::from_millis(20)).await;
        match recv(&mut player).await {
            Some(RelayFrame::Deliver { .. }) => pieces += 1,
            other => break other,
        }
        let _ = player.send(Message::binary(ClientFrame::Send { to: Route::Host, payload: b"got it".to_vec() }.encode())).await;
    };
    assert_eq!((pieces, last), (PIECES, Some(RelayFrame::LobbyClosed)));
}

/// Found checking in the app: someone connected who hasn't sent anything yet
/// stayed connected after Disconnect until the 30 s silence limit.
#[tokio::test]
async fn disconnecting_someone_who_has_not_spoken_closes_them_at_once() {
    let (url, control, _) = start().await;
    let mut quiet = connect(&url).await;
    let mut people = control.people().await;
    for _ in 0..50 {
        if !people.is_empty() {
            break;
        }
        tokio::time::sleep(Duration::from_millis(20)).await;
        people = control.people().await;
    }
    control.disconnect(people[0].id);
    assert_eq!(recv(&mut quiet).await, None, "closed");
}
