//! What the server takes from one address, and in all (DUB-196). Standard library only; the time comes in.

use std::collections::HashMap;
use std::net::{IpAddr, Ipv6Addr};
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::{Duration, Instant};

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Limits {
    pub lobbies_per_address: usize,
    pub lobbies: usize,
    /// How long a lobby waits for a game before it closes; None: for ever.
    pub idle: Option<Duration>,
    pub connections_per_address: usize,
    pub connections: usize,
    /// New connections of one address.
    pub arrivals: Rate,
    /// Bytes read from one address.
    pub bytes: Rate,
}

/// This many at once, then this many a second.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Rate {
    pub burst: f64,
    pub per_second: f64,
}

const MB: f64 = 1024.0 * 1024.0;

impl Limits {
    /// A server on the internet.
    pub const ONLINE: Self = Self {
        lobbies_per_address: 4,
        lobbies: 200,
        idle: Some(Duration::from_secs(15 * 60)),
        // Four full parties, so friends who share one address all fit.
        connections_per_address: 32,
        connections: 1000,
        arrivals: Rate { burst: 60.0, per_second: 1.0 },
        bytes: Rate { burst: 64.0 * MB, per_second: 4.0 * MB },
    };
    /// The server of a Local party, on its host's own computer.
    pub const NONE: Self = Self {
        lobbies_per_address: usize::MAX,
        lobbies: usize::MAX,
        idle: None,
        connections_per_address: usize::MAX,
        connections: usize::MAX,
        arrivals: Rate { burst: f64::INFINITY, per_second: 0.0 },
        bytes: Rate { burst: f64::INFINITY, per_second: 0.0 },
    };
}

/// The least a message counts as, so many small ones are slowed down too.
const MESSAGE_BYTES: usize = 1024;

/// How often addresses that are gone are forgotten.
const FORGET_EVERY: Duration = Duration::from_secs(60);

/// What one home shares: an IPv4 address, or the first half of an IPv6 one.
pub fn home(ip: IpAddr) -> IpAddr {
    match ip.to_canonical() {
        IpAddr::V6(v6) => Ipv6Addr::from_bits(v6.to_bits() & !u128::from(u64::MAX)).into(),
        v4 => v4,
    }
}

/// Whose connection it is: `peer`, or behind a proxy the last address in the header the proxy adds. Only a private peer
/// can be our proxy; anyone else could write any address there. None when nobody says.
pub fn origin(peer: IpAddr, forwarded: Option<&str>) -> Option<IpAddr> {
    let peer = peer.to_canonical();
    if !private(peer) {
        return Some(peer);
    }
    forwarded?.rsplit(',').next()?.trim().parse::<IpAddr>().ok().map(|ip| ip.to_canonical()).filter(|ip| !private(*ip))
}

fn private(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v4) => v4.is_loopback() || v4.is_private() || v4.is_link_local() || v4.is_unspecified(),
        IpAddr::V6(v6) => v6.is_loopback() || v6.is_unique_local() || v6.is_unicast_link_local() || v6.is_unspecified(),
    }
}

/// How much of a `Rate` is left. It can be overdrawn, and then has to fill up first.
struct Left {
    amount: f64,
    at: Instant,
}

impl Left {
    fn refill(&mut self, rate: Rate, now: Instant) -> f64 {
        self.amount = (self.amount + now.duration_since(self.at).as_secs_f64() * rate.per_second).min(rate.burst);
        self.at = now;
        self.amount
    }
}

struct Address {
    connections: usize,
    arrivals: Left,
    bytes: Left,
}

struct Counts {
    connections: usize,
    addresses: HashMap<IpAddr, Address>,
    forgot: Instant,
}

/// Lets connections in while there is room for them.
pub struct Gate {
    limits: Limits,
    counts: Mutex<Counts>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Refused {
    /// The address has as many connections as it can.
    TooMany,
    /// They come too fast: not worth an answer.
    TooFast,
}

impl Gate {
    pub fn new(limits: Limits, now: Instant) -> Arc<Self> {
        Arc::new(Self { limits, counts: Mutex::new(Counts { connections: 0, addresses: HashMap::new(), forgot: now }) })
    }

    fn counts(&self) -> MutexGuard<'_, Counts> {
        self.counts.lock().unwrap_or_else(|e| e.into_inner())
    }

    /// Room for one more connection, whoever it is; None when the server is full.
    pub fn arrive(self: &Arc<Self>) -> Option<Pass> {
        let mut c = self.counts();
        if c.connections >= self.limits.connections {
            return None;
        }
        c.connections += 1;
        Some(Pass { gate: self.clone(), home: None })
    }
}

/// One connection's room, given back when it's dropped.
pub struct Pass {
    gate: Arc<Gate>,
    home: Option<IpAddr>,
}

impl Pass {
    /// Whose connection it is, once that is known.
    pub fn belongs_to(&mut self, ip: IpAddr, now: Instant) -> Result<(), Refused> {
        let limits = self.gate.limits;
        let mut c = self.gate.counts();
        if now.duration_since(c.forgot) >= FORGET_EVERY {
            c.forgot = now;
            c.addresses.retain(|_, a| a.connections > 0 || a.arrivals.refill(limits.arrivals, now) < limits.arrivals.burst || a.bytes.refill(limits.bytes, now) < limits.bytes.burst);
        }
        let home = home(ip);
        let full = |rate: Rate| Left { amount: rate.burst, at: now };
        let a = c.addresses.entry(home).or_insert_with(|| Address { connections: 0, arrivals: full(limits.arrivals), bytes: full(limits.bytes) });
        if a.arrivals.refill(limits.arrivals, now) < 1.0 {
            return Err(Refused::TooFast);
        }
        a.arrivals.amount -= 1.0;
        if a.connections >= limits.connections_per_address {
            return Err(Refused::TooMany);
        }
        a.connections += 1;
        drop(c);
        self.home = Some(home);
        Ok(())
    }

    /// A message of `bytes` was read: how long to wait before the next one.
    pub fn read(&self, bytes: usize, now: Instant) -> Duration {
        let rate = self.gate.limits.bytes;
        let mut c = self.gate.counts();
        let Some(a) = self.home.and_then(|h| c.addresses.get_mut(&h)) else { return Duration::ZERO };
        a.bytes.refill(rate, now);
        a.bytes.amount -= bytes.max(MESSAGE_BYTES) as f64;
        if a.bytes.amount >= 0.0 { Duration::ZERO } else { Duration::from_secs_f64(-a.bytes.amount / rate.per_second) }
    }
}

impl Drop for Pass {
    fn drop(&mut self) {
        let mut c = self.gate.counts();
        c.connections -= 1;
        if let Some(a) = self.home.and_then(|h| c.addresses.get_mut(&h)) {
            a.connections -= 1;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ip(s: &str) -> IpAddr {
        s.parse().unwrap()
    }

    const FEW: Limits = Limits { connections_per_address: 2, connections: 5, arrivals: Rate { burst: 3.0, per_second: 1.0 }, bytes: Rate { burst: 4096.0, per_second: 1024.0 }, ..Limits::NONE };

    #[test]
    fn one_address_has_only_so_many_connections() {
        let now = Instant::now();
        let gate = Gate::new(FEW, now);
        let enter = |from: &str| {
            let mut p = gate.arrive().unwrap();
            p.belongs_to(ip(from), now).map(|()| p)
        };
        let first = enter("203.0.113.7").ok().unwrap();
        let _second = enter("203.0.113.7").ok().unwrap();
        assert_eq!(enter("203.0.113.7").err(), Some(Refused::TooMany));
        // Someone else isn't held up by them, nor is one more once one left.
        let _other = enter("203.0.113.8").ok().unwrap();
        drop(first);
        let later = now + Duration::from_secs(1);
        assert_eq!(gate.arrive().unwrap().belongs_to(ip("203.0.113.7"), later), Ok(()));
    }

    #[test]
    fn connections_that_come_too_fast_are_refused_until_a_moment_later() {
        let now = Instant::now();
        let gate = Gate::new(FEW, now);
        let hello = |at: Instant| gate.arrive().unwrap().belongs_to(ip("203.0.113.7"), at);
        assert_eq!([hello(now), hello(now), hello(now), hello(now)], [Ok(()), Ok(()), Ok(()), Err(Refused::TooFast)]);
        assert_eq!(hello(now + Duration::from_secs(1)), Ok(()));
        // An address nobody comes from any more is forgotten.
        assert_eq!(gate.arrive().unwrap().belongs_to(ip("203.0.113.8"), now + Duration::from_secs(120)), Ok(()));
        assert_eq!(gate.counts().addresses.len(), 1);
    }

    #[test]
    fn the_server_has_only_so_many_connections() {
        let gate = Gate::new(FEW, Instant::now());
        let mut all: Vec<Pass> = (0..5).map(|_| gate.arrive().unwrap()).collect();
        assert!(gate.arrive().is_none());
        all.pop();
        assert!(gate.arrive().is_some());
    }

    #[test]
    fn one_address_is_read_slower_once_it_sent_a_lot() {
        let now = Instant::now();
        let gate = Gate::new(FEW, now);
        let mut p = gate.arrive().unwrap();
        // Before it's known whose it is, only the limits for everyone apply.
        assert_eq!(p.read(1 << 20, now), Duration::ZERO);
        p.belongs_to(ip("203.0.113.7"), now).unwrap();
        assert_eq!(p.read(4096, now), Duration::ZERO);
        assert_eq!(p.read(2048, now), Duration::from_secs(2));
        // A small message counts as 1 KB.
        assert_eq!(p.read(1, now + Duration::from_secs(2)), Duration::from_secs(1));
    }

    #[test]
    fn a_local_partys_server_has_no_limits() {
        let now = Instant::now();
        let gate = Gate::new(Limits::NONE, now);
        let all: Vec<Pass> = (0..2000)
            .map(|_| {
                let mut p = gate.arrive().unwrap();
                p.belongs_to(ip("203.0.113.7"), now).unwrap();
                p
            })
            .collect();
        assert_eq!(all[0].read(usize::MAX, now), Duration::ZERO);
        assert_eq!(all[0].read(usize::MAX, now + Duration::from_secs(1)), Duration::ZERO);
    }

    #[test]
    fn a_home_is_an_ipv4_address_or_an_ipv6_64() {
        assert_eq!(home(ip("2001:db8:1:2:3:4:5:6")), home(ip("2001:db8:1:2::9")));
        assert_ne!(home(ip("2001:db8:1:2::9")), home(ip("2001:db8:1:3::9")));
        assert_eq!(home(ip("::ffff:203.0.113.7")), ip("203.0.113.7"));
    }

    #[test]
    fn only_our_proxy_says_whose_connection_it_is() {
        let (proxy, stranger) = (ip("172.18.0.3"), ip("203.0.113.7"));
        assert_eq!(origin(proxy, Some("198.51.100.4")), Some(ip("198.51.100.4")));
        // What a client wrote there itself comes first; the proxy adds to the end.
        assert_eq!(origin(proxy, Some("1.1.1.1, 198.51.100.4")), Some(ip("198.51.100.4")));
        assert_eq!(origin(proxy, Some("2001:db8::7")), Some(ip("2001:db8::7")));
        assert_eq!(origin(stranger, Some("198.51.100.4")), Some(stranger));
        // Unknown: another proxy's own address, nothing, or nonsense.
        for said in [Some("172.18.0.1"), Some("me"), Some(""), None] {
            assert_eq!(origin(proxy, said), None, "{said:?}");
        }
        assert_eq!(origin(ip("::ffff:172.18.0.3"), Some("198.51.100.4")), Some(ip("198.51.100.4")));
    }
}
