//! The FFmpegs that are running, to end them with the app (DUB-217). On Windows the app's job does that (`job`); elsewhere
//! they went on for minutes after it closed.

use std::io;
use std::process::{Child, Command};
use std::sync::{Mutex, MutexGuard};

struct Running {
    pids: Vec<u32>,
    /// The app is closing: nothing starts any more.
    over: bool,
}

static RUNNING: Mutex<Running> = Mutex::new(Running { pids: Vec::new(), over: false });

fn running() -> MutexGuard<'static, Running> {
    RUNNING.lock().unwrap_or_else(|e| e.into_inner())
}

/// On the list for as long as it's kept.
pub struct Listed(u32);

impl Drop for Listed {
    fn drop(&mut self) {
        running().pids.retain(|p| *p != self.0);
    }
}

/// Starts `command`, unless the app is closing. Keep the second until the program has ended.
pub fn start(command: &mut Command) -> io::Result<(Child, Listed)> {
    let mut all = running();
    if all.over {
        return Err(io::ErrorKind::Interrupted.into());
    }
    let child = command.spawn()?;
    let pid = child.id();
    all.pids.push(pid);
    Ok((child, Listed(pid)))
}

/// Ends every one that runs, and lets no other start. For when the app closes.
pub fn stop_all() {
    let mut all = running();
    all.over = true;
    end(&all.pids);
}

#[cfg(unix)]
fn end(pids: &[u32]) {
    if !pids.is_empty() {
        let _ = Command::new("kill").arg("-KILL").args(pids.iter().map(u32::to_string)).status();
    }
}

#[cfg(not(unix))]
fn end(_: &[u32]) {}

#[cfg(all(test, unix))]
mod tests {
    use super::*;

    /// DUB-217 (B106): FFmpeg kept the computer busy for minutes after the app closed.
    #[test]
    fn what_runs_is_known_until_it_ends_and_can_be_ended() {
        let (mut child, listed) = start(Command::new("sleep").arg("60")).unwrap();
        assert!(running().pids.contains(&child.id()));
        end(&[child.id()]);
        assert!(!child.wait().unwrap().success());
        drop(listed);
        assert!(!running().pids.contains(&child.id()));
    }
}
