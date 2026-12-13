//! Connects to the relay over WebSocket and speaks protocol frames.

use dubparty_core::ports::{FrameReceiver, FrameSender, RelayConnector};
use dubparty_protocol::{ClientFrame, RelayFrame, MAX_FRAME};
use futures_util::stream::{SplitSink, SplitStream};
use futures_util::{SinkExt, StreamExt};
use std::io;
use tokio::net::TcpStream;
use tokio_tungstenite::tungstenite::protocol::WebSocketConfig;
use tokio_tungstenite::tungstenite::Message;
use tokio_tungstenite::{connect_async_with_config, MaybeTlsStream, WebSocketStream};

type Ws = WebSocketStream<MaybeTlsStream<TcpStream>>;

pub struct WsConnector;

pub struct WsSender(SplitSink<Ws, Message>);
pub struct WsReceiver(SplitStream<Ws>);

impl RelayConnector for WsConnector {
    type Sender = WsSender;
    type Receiver = WsReceiver;

    async fn connect(&self, url: &str) -> io::Result<(WsSender, WsReceiver)> {
        let config = WebSocketConfig::default().max_message_size(Some(MAX_FRAME)).max_frame_size(Some(MAX_FRAME));
        let (ws, _) = connect_async_with_config(url, Some(config), false).await.map_err(io::Error::other)?;
        let (sink, stream) = ws.split();
        Ok((WsSender(sink), WsReceiver(stream)))
    }
}

impl FrameSender for WsSender {
    async fn send(&mut self, frame: ClientFrame) -> io::Result<()> {
        self.0.send(Message::binary(frame.encode())).await.map_err(io::Error::other)
    }

    async fn close(&mut self) {
        let _ = self.0.close().await;
    }
}

impl FrameReceiver for WsReceiver {
    async fn recv(&mut self) -> Option<RelayFrame> {
        loop {
            match self.0.next().await? {
                Ok(Message::Binary(b)) => match RelayFrame::decode(&b) {
                    Ok(f) => return Some(f),
                    Err(_) => continue, // not for this protocol version: skip it
                },
                Ok(Message::Close(_)) | Err(_) => return None,
                Ok(_) => continue,
            }
        }
    }
}
