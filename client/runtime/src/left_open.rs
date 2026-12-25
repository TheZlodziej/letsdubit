//! A party a crash left open on the server, seen from the app started again (DUB-148).

use crate::{CLOSE_TIMEOUT, CONNECT_TIMEOUT};
use letsdubit_core::host::OpenParty;
use letsdubit_core::ports::{FrameReceiver, FrameSender, RelayConnector};
use letsdubit_protocol::{ClientFrame, Device, ErrorCode, RelayFrame};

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
    let join = ClientFrame::Join { code: party.code.clone(), name: party.host_name.clone(), device: Device::Desktop };
    let answer = ask(connector, &party.relay_url, join, |a| matches!(a, RelayFrame::Joined { .. }).then_some(ClientFrame::Leave)).await?;
    Some(matches!(answer, RelayFrame::Error(ErrorCode::NameTaken)))
}

/// Ends the party for everyone in it.
pub async fn close_party<C: RelayConnector>(connector: &C, party: &OpenParty) {
    let back = ClientFrame::ResumeHost { code: party.code.clone(), host_token: party.host_token.clone() };
    ask(connector, &party.relay_url, back, |a| matches!(a, RelayFrame::HostResumed { .. }).then_some(ClientFrame::Leave)).await;
}
