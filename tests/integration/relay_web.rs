//! DUB-31 (Jakub, 17 Dec 16:55, "do self-signed https"): a local server can also serve the web app, over
//! self-signed https on its own port, while desktop apps keep joining over plain ws://.

use futures_util::{SinkExt, StreamExt};
use letsdubit_relay::adapters::web::{self_signed, Site};
use letsdubit_relay::adapters::{random::OsRandom, ws::WsListener};
use letsdubit_relay::rooms::{Hub, HOST_AWAY_LIMIT};
use letsdubit_relay::serve;
use rustls::client::danger::{HandshakeSignatureValid, ServerCertVerified, ServerCertVerifier};
use rustls::pki_types::{CertificateDer, ServerName, UnixTime};
use rustls::{DigitallySignedStruct, SignatureScheme};
use std::net::SocketAddr;
use std::path::PathBuf;
use std::sync::Arc;
use std::time::Duration;
use tokio::io::{AsyncRead, AsyncReadExt, AsyncWrite, AsyncWriteExt};
use tokio::net::TcpStream;
use tokio_tungstenite::{client_async, connect_async, tungstenite::Message};

fn web_dir() -> PathBuf {
    let root = std::env::temp_dir().join(format!("letsdubit-web-{}-{:?}", std::process::id(), std::thread::current().id()));
    let dir = root.join("dist");
    std::fs::create_dir_all(dir.join("assets")).unwrap();
    std::fs::write(dir.join("index.html"), "<!doctype html><title>Let's dub it!</title>").unwrap();
    std::fs::write(dir.join("assets").join("app.js"), "console.log(1)").unwrap();
    std::fs::write(dir.join("assets").join("core.wasm"), b"\0asm").unwrap();
    std::fs::write(root.join("secret.txt"), "not yours").unwrap();
    dir
}

async fn start() -> SocketAddr {
    let (cert_pem, key_pem) = self_signed(vec!["localhost".into(), "127.0.0.1".into()]).expect("certificate");
    let listener = WsListener::bind_site("127.0.0.1:0", Site { dir: web_dir(), cert_pem, key_pem }).await.expect("bind");
    let addr = listener.local_addr();
    tokio::spawn(serve(listener, Hub::one_lobby(OsRandom, HOST_AWAY_LIMIT)));
    addr
}

/// Trusts any certificate, as a player does once they click through the warning.
#[derive(Debug)]
struct AnyCert;
impl ServerCertVerifier for AnyCert {
    fn verify_server_cert(&self, _: &CertificateDer<'_>, _: &[CertificateDer<'_>], _: &ServerName<'_>, _: &[u8], _: UnixTime) -> Result<ServerCertVerified, rustls::Error> {
        Ok(ServerCertVerified::assertion())
    }
    fn verify_tls12_signature(&self, _: &[u8], _: &CertificateDer<'_>, _: &DigitallySignedStruct) -> Result<HandshakeSignatureValid, rustls::Error> {
        Ok(HandshakeSignatureValid::assertion())
    }
    fn verify_tls13_signature(&self, _: &[u8], _: &CertificateDer<'_>, _: &DigitallySignedStruct) -> Result<HandshakeSignatureValid, rustls::Error> {
        Ok(HandshakeSignatureValid::assertion())
    }
    fn supported_verify_schemes(&self) -> Vec<SignatureScheme> {
        ring().signature_verification_algorithms.supported_schemes()
    }
}

/// The same provider the server uses (no post-quantum key exchange; fine for a test).
#[allow(deprecated)]
fn ring() -> rustls::crypto::CryptoProvider {
    rustls::crypto::ring::default_provider()
}

async fn tls(addr: SocketAddr) -> tokio_rustls::client::TlsStream<TcpStream> {
    let config = rustls::ClientConfig::builder_with_provider(Arc::new(ring()))
        .with_safe_default_protocol_versions()
        .unwrap()
        .dangerous()
        .with_custom_certificate_verifier(Arc::new(AnyCert))
        .with_no_client_auth();
    let tcp = TcpStream::connect(addr).await.unwrap();
    tokio_rustls::TlsConnector::from(Arc::new(config)).connect(ServerName::try_from("localhost").unwrap(), tcp).await.expect("TLS handshake")
}

async fn ask(mut io: impl AsyncRead + AsyncWrite + Unpin, path: &str) -> String {
    io.write_all(format!("GET {path} HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n").as_bytes()).await.unwrap();
    let mut out = Vec::new();
    let _ = tokio::time::timeout(Duration::from_secs(5), io.read_to_end(&mut out)).await.expect("answer within 5 s");
    String::from_utf8_lossy(&out).into_owned()
}

#[tokio::test]
async fn https_serves_the_web_app() {
    let addr = start().await;
    let page = ask(tls(addr).await, "/").await;
    assert!(page.starts_with("HTTP/1.1 200"), "{page}");
    assert!(page.to_lowercase().contains("content-type: text/html"), "{page}");
    assert!(page.ends_with("<!doctype html><title>Let's dub it!</title>"), "{page}");
}

#[tokio::test]
async fn any_other_page_is_the_app_and_files_have_their_types() {
    let addr = start().await;
    assert!(ask(tls(addr).await, "/j/KXR-428?x=1").await.ends_with("<title>Let's dub it!</title>"));
    assert!(ask(tls(addr).await, "/?server=wss://127.0.0.1:1").await.ends_with("<title>Let's dub it!</title>"));
    assert!(ask(tls(addr).await, "/assets/app.js").await.to_lowercase().contains("content-type: text/javascript"));
    assert!(ask(tls(addr).await, "/assets/core.wasm").await.to_lowercase().contains("content-type: application/wasm"));
}

#[tokio::test]
async fn nothing_outside_the_app_folder_is_served() {
    let addr = start().await;
    let answer = ask(tls(addr).await, "/../secret.txt").await;
    assert!(answer.starts_with("HTTP/1.1 404"), "{answer}");
    assert!(!answer.contains("not yours"));
    let answer = ask(tls(addr).await, "/%2e%2e/secret.txt").await;
    assert!(!answer.contains("not yours"), "{answer}");
}

#[tokio::test]
async fn plain_http_is_sent_to_https() {
    let addr = start().await;
    let answer = ask(TcpStream::connect(addr).await.unwrap(), "/?code=null").await;
    assert!(answer.starts_with("HTTP/1.1 301"), "{answer}");
    assert!(answer.contains("Location: https://localhost/?code=null"), "{answer}");
}

#[tokio::test]
async fn desktop_apps_still_join_over_plain_ws() {
    let addr = start().await;
    let (mut ws, _) = connect_async(format!("ws://{addr}")).await.expect("connect");
    ws.send(Message::text("ping")).await.unwrap();
    assert_eq!(ws.next().await.unwrap().unwrap(), Message::text("pong"));
}

#[tokio::test]
async fn the_web_app_joins_over_wss_on_the_same_port() {
    let addr = start().await;
    let (mut ws, _) = client_async("wss://localhost/relay", tls(addr).await).await.expect("wss handshake");
    ws.send(Message::text("ping")).await.unwrap();
    assert_eq!(ws.next().await.unwrap().unwrap(), Message::text("pong"));
}
