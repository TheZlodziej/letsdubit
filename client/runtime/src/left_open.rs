//! A party a crash left open on the server, seen from the app started again (DUB-148).

use crate::{Handle, CLOSE_TIMEOUT, CONNECT_TIMEOUT};
use letsdubit_core::host::{HostSession, OpenParty};
use letsdubit_core::ports::{Codec, FrameReceiver, FrameSender, RelayConnector};
use letsdubit_protocol::{ClientFrame, Device, ErrorCode, RelayFrame};
use std::time::Duration;
use tokio::sync::oneshot;

/// How long the connection of a host who leaves may take to tell the server, before another one is made.
const LEAVE_TIMEOUT: Duration = Duration::from_secs(4);
/// Between two tries to end a party the server wasn't told about.
const AGAIN: Duration = Duration::from_secs(5);

/// Asks the server something over a connection of its own; `None` without an answer in time. `after` goes out once the
/// answer is there.
async fn ask<C: RelayConnector>(connector: &C, url: &str, frame: ClientFrame, after: impl FnOnce(&RelayFrame) -> Option<ClientFrame>) -> Option<RelayFrame> {
    let asked = async {
        let (mut tx, mut rx) = connector.connect(url).await.ok()?;
        tx.send(frame).await.ok()?;
        let answer = rx.recv().await?;
        if let Some(next) = after(&answer) {
            tx.send(next).await.ok()?;
        }
        tx.close().await;
        // Read until the server hangs up too, so it gets what was sent last.
        let _ = tokio::time::timeout(CLOSE_TIMEOUT, async { while rx.recv().await.is_some() {} }).await;
        Some(answer)
    };
    tokio::time::timeout(CONNECT_TIMEOUT, asked).await.ok()?
}

/// Whether the server still has the party; `None` when it doesn't answer. Asked by joining under the host's name, which is
/// taken for as long as it does: nobody in the party notices.
pub async fn is_open<C: RelayConnector>(connector: &C, party: &OpenParty) -> Option<bool> {
    let join = ClientFrame::Join { code: party.code.clone(), name: party.host_name.clone(), device: Device::Desktop, key: String::new(), last: String::new() };
    let answer = ask(connector, &party.relay_url, join, |a| matches!(a, RelayFrame::Joined { .. }).then_some(ClientFrame::Leave)).await?;
    Some(matches!(answer, RelayFrame::Error(ErrorCode::NameTaken)))
}

/// Ends the party for everyone in it. Answers whether the server said it is over; one that doesn't know it has none.
pub async fn close_party<C: RelayConnector>(connector: &C, party: &OpenParty) -> bool {
    let back = ClientFrame::ResumeHost { code: party.code.clone(), host_token: party.host_token.clone() };
    ask(connector, &party.relay_url, back, |a| matches!(a, RelayFrame::HostResumed { .. }).then_some(ClientFrame::Leave)).await.is_some()
}

/// The host leaves. When their connection doesn't take it, because it's lost or full of a video on its way, the server is
/// told over a new one, again and again for `keep_trying`: otherwise the players wait for the host for 5 minutes
/// (DUB-216).
pub async fn end_party<C: RelayConnector, K: Codec + Send + 'static>(connector: &C, host: &Handle<HostSession<K>>, keep_trying: Duration) {
    let (tx, party) = oneshot::channel();
    host.act(move |s| {
        let _ = tx.send(s.open_party());
        vec![]
    });
    if host.leave(LEAVE_TIMEOUT).await {
        return;
    }
    let Ok(Some(party)) = party.await else { return };
    close_for_sure(connector, &party, keep_trying).await;
}

/// Ends a party, asking the server again and again for `keep_trying`.
pub async fn close_for_sure<C: RelayConnector>(connector: &C, party: &OpenParty, keep_trying: Duration) {
    let _ = tokio::time::timeout(keep_trying, async {
        while !close_party(connector, party).await {
            tokio::time::sleep(AGAIN).await;
        }
    })
    .await;
}
