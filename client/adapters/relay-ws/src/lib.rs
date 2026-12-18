//! Connects to the relay over WebSocket and speaks protocol frames.
//!
//! Keepalive: the sender says "ping" every 10 s (the relay answers "pong"),
//! and the receiver gives up after 30 s without hearing anything, so a dead
//! network shows up as a lost connection instead of silence.

use letsdubit_core::ports::{FrameReceiver, FrameSender, RelayConnector};
use letsdubit_protocol::{ClientFrame, RelayFrame, MAX_FRAME};
use futures_util::stream::{SplitSink, SplitStream};
use futures_util::{SinkExt, StreamExt};
use std::io;
use std::sync::Arc;
use std::time::Duration;
use tokio::net::TcpStream;
use tokio::sync::Mutex;
use tokio::task::JoinHandle;
use tokio_tungstenite::tungstenite::protocol::WebSocketConfig;
use tokio_tungstenite::tungstenite::Message;
use tokio_tungstenite::{connect_async_with_config, MaybeTlsStream, WebSocketStream};

pub const PING_EVERY: Duration = Duration::from_secs(10);
pub const SILENCE_LIMIT: Duration = Duration::from_secs(30);

type Ws = WebSocketStream<MaybeTlsStream<TcpStream>>;
type Sink = Arc<Mutex<SplitSink<Ws, Message>>>;

pub struct WsConnector;

pub struct WsSender {
    sink: Sink,
    pinger: JoinHandle<()>,
}

pub struct WsReceiver(SplitStream<Ws>);

impl RelayConnector for WsConnector {
    type Sender = WsSender;
    type Receiver = WsReceiver;

    async fn connect(&self, url: &str) -> io::Result<(WsSender, WsReceiver)> {
        let config = WebSocketConfig::default().max_message_size(Some(MAX_FRAME)).max_frame_size(Some(MAX_FRAME));
        let (ws, _) = connect_async_with_config(url, Some(config), false).await.map_err(io::Error::other)?;
        let (sink, stream) = ws.split();
        let sink: Sink = Arc::new(Mutex::new(sink));
        let pinger = tokio::spawn({
            let sink = sink.clone();
            async move {
                loop {
                    tokio::time::sleep(PING_EVERY).await;
                    if sink.lock().await.send(Message::text("ping")).await.is_err() {
                        return;
                    }
                }
            }
        });
        Ok((WsSender { sink, pinger }, WsReceiver(stream)))
    }
}

impl Drop for WsSender {
    fn drop(&mut self) {
        self.pinger.abort();
    }
}

impl FrameSender for WsSender {
    async fn send(&mut self, frame: ClientFrame) -> io::Result<()> {
        self.sink.lock().await.send(Message::binary(frame.encode())).await.map_err(io::Error::other)
    }

    async fn close(&mut self) {
        self.pinger.abort();
        let _ = self.sink.lock().await.close().await;
    }
}

impl FrameReceiver for WsReceiver {
    async fn recv(&mut self) -> Option<RelayFrame> {
        loop {
            let next = tokio::time::timeout(SILENCE_LIMIT, self.0.next()).await.ok()??;
            match next {
                Ok(Message::Binary(b)) => match RelayFrame::decode(&b) {
                    Ok(f) => return Some(f),
                    Err(_) => continue, // not for this protocol version: skip it
                },
                Ok(Message::Close(_)) | Err(_) => return None,
                Ok(_) => continue, // "pong" and other keepalive traffic
            }
        }
    }
}
