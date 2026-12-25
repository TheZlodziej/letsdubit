//! Long work (speech, voices) on its own thread, with progress and Stop.

use crate::ports::Progress;
use std::io;
use std::sync::atomic::{AtomicBool, AtomicU8, Ordering};
use std::sync::{mpsc, Arc};
use std::time::Duration;

/// What the work reads and writes while it runs.
#[derive(Clone, Default)]
pub struct Watch {
    percent: Arc<AtomicU8>,
    stop: Arc<AtomicBool>,
}

impl Watch {
    pub fn set(&self, percent: u8) {
        self.percent.store(percent.min(100), Ordering::Relaxed);
    }
    pub fn stopped(&self) -> bool {
        self.stop.load(Ordering::Relaxed)
    }
    /// The flag behind [`Watch::stopped`], for C code that polls a pointer.
    pub fn stop_flag(&self) -> &AtomicBool {
        &self.stop
    }
}

/// Runs `work` on its own thread and passes its percent to `progress` about
/// ten times a second, also while it's the same: Stop is asked with it (DUB-149).
/// When `progress` returns false, `work` sees
/// [`Watch::stopped`] and this returns `Interrupted` at once, without waiting
/// for work that can't stop halfway: that goes on until its process ends, so
/// the app runs its models in another one (DUB-153).
pub fn watched<T: Send + 'static>(work: impl FnOnce(Watch) -> io::Result<T> + Send + 'static, progress: Progress) -> io::Result<T> {
    let watch = Watch::default();
    let (tx, rx) = mpsc::channel();
    let w = watch.clone();
    std::thread::spawn(move || {
        let _ = tx.send(work(w));
    });
    loop {
        if !progress(watch.percent.load(Ordering::Relaxed)) {
            watch.stop.store(true, Ordering::Relaxed);
            return Err(io::ErrorKind::Interrupted.into());
        }
        match rx.recv_timeout(Duration::from_millis(100)) {
            Ok(done) => return done,
            Err(mpsc::RecvTimeoutError::Timeout) => {}
            Err(mpsc::RecvTimeoutError::Disconnected) => return Err(io::Error::other("the work ended without an answer")),
        }
    }
}

/// True for each value that isn't the one before it, so the same progress is told once.
pub fn news<T: PartialEq + Copy>() -> impl FnMut(T) -> bool {
    let mut last = None;
    move |now| last.replace(now) != Some(now)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_same_progress_is_told_once() {
        let mut new = news();
        assert_eq!([1, 1, 2, 2, 1].map(&mut new), [true, false, true, false, true]);
    }

    #[test]
    fn passes_progress_and_the_answer() {
        let mut seen = vec![];
        let got = watched(
            |w| {
                w.set(50);
                std::thread::sleep(Duration::from_millis(250));
                Ok(7)
            },
            &mut |n| {
                seen.push(n);
                true
            },
        );
        assert_eq!(got.unwrap(), 7);
        assert_eq!(seen.last(), Some(&50));
    }

    /// Finding 84: Stop was seen only once the percentage changed, which can take a minute.
    #[test]
    fn a_stop_is_seen_while_the_percentage_stands_still() {
        let start = std::time::Instant::now();
        let mut asked = 0;
        let got = watched(
            |w| {
                w.set(10);
                std::thread::sleep(Duration::from_secs(5));
                Ok(())
            },
            &mut |_| {
                asked += 1;
                asked < 4
            },
        );
        assert_eq!(got.unwrap_err().kind(), io::ErrorKind::Interrupted);
        assert!(start.elapsed() < Duration::from_secs(3), "{:?}", start.elapsed());
    }

    #[test]
    fn stop_tells_the_work_and_returns_at_once() {
        let (tx, rx) = mpsc::channel();
        let got = watched(
            move |w| {
                std::thread::sleep(Duration::from_millis(150));
                let _ = tx.send(w.stopped());
                Ok(())
            },
            &mut |_| false,
        );
        assert_eq!(got.unwrap_err().kind(), io::ErrorKind::Interrupted);
        assert_eq!(rx.recv().unwrap(), true);
    }
}
