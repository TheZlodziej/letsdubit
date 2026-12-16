//! This computer's network addresses, for players to type (DUB-22).

use std::net::{IpAddr, SocketAddr, UdpSocket};

/// The addresses this computer uses to reach other networks, IPv4 then IPv6.
/// "Connecting" a UDP socket only picks a route: nothing is sent.
pub fn this_computer() -> Vec<IpAddr> {
    let route = |bind: &str, to: &str| -> Option<IpAddr> {
        let s = UdpSocket::bind(bind).ok()?;
        s.connect(to).ok()?;
        Some(s.local_addr().ok()?.ip())
    };
    [route("0.0.0.0:0", "192.0.2.1:9"), route("[::]:0", "[2001:db8::1]:9")].into_iter().flatten().collect()
}

/// `ws://` addresses to share; loopback, unspecified and link-local ones are left out
/// (a link-local IPv6 address needs a zone that browsers refuse).
pub fn share_urls(ips: &[IpAddr], port: u16) -> Vec<String> {
    ips.iter()
        .filter(|ip| !ip.is_loopback() && !ip.is_unspecified())
        .filter(|ip| !matches!(ip, IpAddr::V6(v6) if (v6.segments()[0] & 0xffc0) == 0xfe80))
        .map(|ip| format!("ws://{}", SocketAddr::new(*ip, port)))
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn shares_ipv4_and_bracketed_ipv6_and_skips_local_only_ones() {
        let ips: Vec<IpAddr> = ["192.168.1.20", "fd00::20", "127.0.0.1", "::1", "fe80::1", "0.0.0.0"].iter().map(|s| s.parse().unwrap()).collect();
        assert_eq!(share_urls(&ips, 7777), vec!["ws://192.168.1.20:7777", "ws://[fd00::20]:7777"]);
    }
}
