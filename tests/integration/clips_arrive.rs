//! Every clip reaches its player, whatever happens while clips are made and sent (DUB-148, finding 32: "Clips sometimes
//! stop at 50% or 75% after a friend rejoins or changes their name twice"). The host, the relay's rooms, the players and
//! the clip maker run here in one thread, one step at a time, in an order that a seed picks.

use letsdubit_codec_json::JsonCodec;
use letsdubit_core::game::{Character, LineInfo, Part};
use letsdubit_core::host::{HostSession, Wanted};
use letsdubit_core::id::Id;
use letsdubit_core::player::{PlayerSession, PlayerStatus};
use letsdubit_core::ports::ClipStore;
use letsdubit_core::session::{Effect, Session};
use letsdubit_protocol::{ClientFrame, Device, RelayFrame};
use letsdubit_relay::ports::Random;
use letsdubit_relay::rooms::{Hub, Out, HOST_AWAY_LIMIT};
use std::collections::VecDeque;
use std::time::Instant;

/// Seeded, so a run that fails can be run again.
#[derive(Clone)]
struct Dice(u64);
impl Dice {
    fn below(&mut self, n: usize) -> usize {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        (self.0 >> 20) as usize % n
    }
}
impl Random for Dice {
    fn fill(&mut self, buf: &mut [u8]) {
        buf.iter_mut().for_each(|b| *b = self.below(256) as u8);
    }
}

struct Kept;
impl ClipStore for Kept {
    fn save(&self, _: &LineInfo, _: &str, _: u64, _: &[u8], _: &[u8]) -> std::io::Result<()> {
        Ok(())
    }
    fn remove(&self, _: &Id) -> std::io::Result<()> {
        Ok(())
    }
}

/// A session with its connection: what it sends and hears waits in line.
struct Seat<S> {
    s: S,
    conn: Option<u64>,
    up: VecDeque<ClientFrame>,
    down: VecDeque<RelayFrame>,
    retry: bool,
}

impl<S: Session> Seat<S> {
    fn new(s: S) -> Self {
        Self { s, conn: None, up: VecDeque::new(), down: VecDeque::new(), retry: false }
    }

    fn carry_out(&mut self, effects: Vec<Effect>, conns: &mut u64, gone: &mut Vec<u64>) {
        for e in effects {
            match e {
                Effect::Send(f) if self.conn.is_some() => self.up.push_back(f),
                Effect::Send(_) => {}
                Effect::RetryAfter(_) => self.retry = true,
                Effect::Disconnect => gone.extend(self.hang_up()),
                Effect::Connect(_) => {
                    *conns += 1;
                    self.conn = Some(*conns);
                    let fx = self.s.connected();
                    self.carry_out(fx, conns, gone);
                }
            }
        }
    }

    fn hang_up(&mut self) -> Option<u64> {
        self.up.clear();
        self.down.clear();
        self.conn.take()
    }
}

type Host = HostSession<JsonCodec>;
type Player = PlayerSession<JsonCodec>;

/// The desktop's `clip_maker`, one clip at a time: a clip is made once for each player, line and round.
#[derive(Default)]
struct Maker {
    lists: VecDeque<Vec<Wanted>>,
    list: VecDeque<Wanted>,
    made: Vec<(String, Id, u32)>,
}

impl Maker {
    fn next(&mut self) -> Option<Wanted> {
        let key = |w: &Wanted| (w.player.clone(), w.line.id, w.round);
        loop {
            if self.list.is_empty() {
                let newest = self.lists.drain(..).next_back()?;
                self.made.retain(|k| newest.iter().any(|w| key(w) == *k));
                self.list = newest.into();
            }
            while let Some(w) = self.list.pop_front() {
                if !self.made.contains(&key(&w)) {
                    self.made.push(key(&w));
                    return Some(w);
                }
            }
        }
    }
}

struct World {
    hub: Hub<Dice>,
    host: Seat<Host>,
    players: Vec<Seat<Player>>,
    maker: Maker,
    conns: u64,
    now: Instant,
}

const CHARACTERS: usize = 3;
const LINES: usize = 4;

fn id(n: usize) -> Id {
    Id::parse(&format!("00000000-0000-4000-8000-{n:012}")).unwrap()
}

impl World {
    fn new(seed: u64) -> Self {
        let mut w = Self {
            hub: Hub::new(Dice(seed), HOST_AWAY_LIMIT),
            host: Seat::new(HostSession::new("i".into(), "ws://r".into(), "Jakub".into(), JsonCodec)),
            players: vec![],
            maker: Maker::default(),
            conns: 0,
            now: Instant::now(),
        };
        let lines = (0..CHARACTERS * LINES).map(|n| LineInfo { id: id(100 + n), character: id(n / LINES), start_ms: n as u64 * 1000, end_ms: n as u64 * 1000 + 500, text: String::new() }).collect();
        w.host.s.set_lines(lines);
        w.host.s.set_cast((0..CHARACTERS).map(|n| Character { id: id(n), name: format!("C{n}"), colour: "#fff".into(), lines: LINES as u32 }).collect());
        w.host_does(|s| s.host());
        w.settle();
        let code = w.host.s.view().code.expect("open");
        for name in ["Ola", "Ben"] {
            w.players.push(Seat::new(PlayerSession::new("ws://r".into(), code.clone(), name.into(), Device::Browser, JsonCodec).with_clips(Box::new(Kept))));
            w.player_does(w.players.len() - 1, |s| s.join());
        }
        w.settle();
        w
    }

    fn host_does(&mut self, f: impl FnOnce(&mut Host) -> Vec<Effect>) {
        let fx = f(&mut self.host.s);
        let mut gone = vec![];
        self.host.carry_out(fx, &mut self.conns, &mut gone);
        self.wanted();
        self.hung_up(gone);
    }

    fn player_does(&mut self, i: usize, f: impl FnOnce(&mut Player) -> Vec<Effect>) {
        let fx = f(&mut self.players[i].s);
        let mut gone = vec![];
        self.players[i].carry_out(fx, &mut self.conns, &mut gone);
        self.hung_up(gone);
    }

    /// As the desktop does after every change in the session.
    fn wanted(&mut self) {
        let list = self.host.s.wanted();
        if !list.is_empty() {
            self.maker.lists.push_back(list);
        }
    }

    fn hung_up(&mut self, gone: Vec<u64>) {
        for c in gone {
            let out = self.hub.on_disconnect(c, self.now);
            self.deliver(out);
        }
    }

    fn deliver(&mut self, out: Vec<Out>) {
        for o in out {
            if let Out::Send(c, f) = o {
                if self.host.conn == Some(c) {
                    self.host.down.push_back(f);
                } else if let Some(p) = self.players.iter_mut().find(|p| p.conn == Some(c)) {
                    p.down.push_back(f);
                }
            }
        }
    }

    /// One thing that waits happens; false when nothing does.
    fn step(&mut self, dice: &mut Dice) -> bool {
        let kinds = 3 + 3 * self.players.len();
        let first = dice.below(kinds + 1);
        (0..=kinds).any(|k| self.try_step((first + k) % (kinds + 1)))
    }

    fn try_step(&mut self, k: usize) -> bool {
        match k {
            0 => {
                let Some(f) = self.host.up.pop_front() else { return false };
                let out = self.hub.on_frame(self.host.conn.unwrap(), &f.encode(), self.now);
                self.deliver(out);
            }
            1 => {
                let Some(f) = self.host.down.pop_front() else { return false };
                self.host_does(|s| s.frame(f));
            }
            2 => {
                if !std::mem::take(&mut self.host.retry) {
                    return false;
                }
                self.host_does(|s| s.retry_due());
            }
            3 => {
                let Some(w) = self.maker.next() else { return false };
                self.host_does(|s| s.send_clip(&w, 0, vec![], vec![1; 10]));
            }
            _ => {
                let (i, what) = ((k - 4) / 3, (k - 4) % 3);
                let Some(p) = self.players.get_mut(i) else { return false };
                match what {
                    0 => {
                        let Some(f) = p.up.pop_front() else { return false };
                        let out = self.hub.on_frame(p.conn.unwrap(), &f.encode(), self.now);
                        self.deliver(out);
                    }
                    1 => {
                        let Some(f) = p.down.pop_front() else { return false };
                        self.player_does(i, |s| s.frame(f));
                    }
                    _ => {
                        if !std::mem::take(&mut p.retry) {
                            return false;
                        }
                        self.player_does(i, |s| s.retry_due());
                    }
                }
            }
        }
        true
    }

    fn settle(&mut self) {
        let mut dice = Dice(7);
        // A player whose name went to someone else while they were away asks for it again and again: that isn't waited for.
        for _ in 0..5_000 {
            if !self.step(&mut dice) {
                return;
            }
        }
    }

    /// A friend, or the host, does something.
    fn something(&mut self, dice: &mut Dice) {
        let i = dice.below(self.players.len());
        match dice.below(8) {
            0 | 1 => {
                let name = ["Ola", "Ben", "Olga", "Benek"][dice.below(4)];
                self.player_does(i, |s| s.rename(name));
            }
            2 | 3 => {
                if let Some(c) = self.players[i].hang_up() {
                    self.hung_up(vec![c]);
                    self.player_does(i, |s| s.connection_lost());
                }
            }
            4 => {
                if let Some(c) = self.host.hang_up() {
                    self.hung_up(vec![c]);
                    self.host_does(|s| s.connection_lost());
                }
            }
            5 => {
                // Leaves and joins again, as a new person.
                self.player_does(i, |s| s.leave());
                self.player_does(i, |s| s.join());
            }
            _ => {
                let names: Vec<String> = self.host.s.view().players.iter().map(|p| p.name.clone()).collect();
                let part = match dice.below(3) {
                    0 => Part::Host,
                    _ if names.is_empty() => Part::Original,
                    _ => Part::Player(names[dice.below(names.len())].clone()),
                };
                let c = id(dice.below(CHARACTERS));
                self.host_does(|s| s.assign(&c, part));
            }
        }
    }
}

#[test]
fn every_clip_arrives_whatever_the_friends_do() {
    let mut bad = vec![];
    for seed in 1..=800u64 {
        let mut dice = Dice(seed.wrapping_mul(0x9E37_79B9_7F4A_7C15));
        let mut w = World::new(seed);
        for _ in 0..200 {
            if dice.below(6) == 0 {
                w.something(&mut dice);
            } else {
                w.step(&mut dice);
            }
        }
        w.settle();
        let v = w.host.s.view();
        for c in &v.cast {
            let Part::Player(name) = &c.part else { continue };
            let Some(p) = w.players.iter().find(|p| p.s.view().status == PlayerStatus::Joined && p.s.view().name == *name) else { continue };
            if c.clips.sent != c.clips.total {
                bad.push(format!("seed {seed}: the host sent {name} {}/{} of {}", c.clips.sent, c.clips.total, c.character.name));
            }
            let have = p.s.view().clips.iter().find(|(n, _)| *n == c.character.name).map_or(0, |(_, n)| *n);
            if have != c.clips.total {
                bad.push(format!("seed {seed}: {name} has {have}/{} of {}", c.clips.total, c.character.name));
            }
        }
    }
    assert!(bad.is_empty(), "{} go wrong:\n{}", bad.len(), bad[..bad.len().min(12)].join("\n"));
}
