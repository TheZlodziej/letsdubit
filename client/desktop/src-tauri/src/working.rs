//! The projects something works on: being made, cut or having their lines found again. Each keeps the row it was last
//! told with, so a screen opened meanwhile shows the same (DUB-124).

use crate::dto::ProjectDto;
use std::sync::{Arc, Mutex, MutexGuard};

#[derive(Clone, Default)]
pub struct Working(Arc<Mutex<Vec<Work>>>, Arc<Mutex<Failures>>);

/// Why the last try failed, by the project's id.
type Failures = std::collections::HashMap<String, String>;

struct Work {
    row: ProjectDto,
    /// Stop was pressed.
    stop: bool,
}

impl Working {
    fn all(&self) -> MutexGuard<'_, Vec<Work>> {
        self.0.lock().unwrap_or_else(|e| e.into_inner())
    }

    fn failures(&self) -> MutexGuard<'_, Failures> {
        self.1.lock().unwrap_or_else(|e| e.into_inner())
    }

    /// Keeps why the work on a project failed, until it starts again.
    pub fn failed(&self, id: &str, why: &str) {
        self.failures().insert(id.into(), why.into());
    }

    pub fn why(&self, id: &str) -> Option<String> {
        self.failures().get(id).cloned()
    }

    /// The project of `row` is worked on from now on; false when it is already.
    pub fn start(&self, row: ProjectDto) -> bool {
        let mut all = self.all();
        let new = !all.iter().any(|w| w.row.id() == row.id());
        if new {
            self.failures().remove(row.id());
            all.push(Work { row, stop: false });
        }
        new
    }

    /// How far it is. Gives the row to tell the screens, which also says when it's stopping.
    pub fn at(&self, row: ProjectDto) -> ProjectDto {
        let mut all = self.all();
        let Some(w) = all.iter_mut().find(|w| w.row.id() == row.id()) else { return row };
        w.row = row.with_stopping(w.stop);
        w.row.clone()
    }

    /// Asks the work to stop; its row, saying so, unless nothing works on it.
    pub fn stop(&self, id: &str) -> Option<ProjectDto> {
        let mut all = self.all();
        let w = all.iter_mut().find(|w| w.row.id() == id)?;
        w.stop = true;
        w.row = w.row.clone().with_stopping(true);
        Some(w.row.clone())
    }

    /// Whether the work should go on.
    pub fn go_on(&self, id: &str) -> bool {
        !self.all().iter().any(|w| w.row.id() == id && w.stop)
    }

    pub fn end(&self, id: &str) {
        self.all().retain(|w| w.row.id() != id);
    }

    pub fn has(&self, id: &str) -> bool {
        self.row(id).is_some()
    }

    pub fn row(&self, id: &str) -> Option<ProjectDto> {
        self.all().iter().find(|w| w.row.id() == id).map(|w| w.row.clone())
    }

    pub fn ids(&self) -> Vec<String> {
        self.all().iter().map(|w| w.row.id().to_string()).collect()
    }

    pub fn is_empty(&self) -> bool {
        self.all().is_empty()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use letsdubit_core::project::{Project, ProjectState};

    fn row(state: ProjectState, percent: u8) -> ProjectDto {
        let p = Project { id: "a".into(), name: "Pilot".into(), source: "".into(), video: "".into(), length_ms: None, edited_ms: 1, state, link: None, clip: None, origin: None, muted: vec![], find: None };
        ProjectDto::new(&p, Some(percent))
    }
    fn shown(w: &Working) -> (String, u64, bool) {
        let v = serde_json::to_value(w.row("a").unwrap()).unwrap();
        (v["state"].as_str().unwrap().into(), v["percent"].as_u64().unwrap(), v["stopping"].as_bool().unwrap())
    }

    /// DUB-222 (U55): the reason was gone once another page had been open.
    #[test]
    fn why_it_failed_is_known_until_it_starts_again() {
        let w = Working::default();
        assert!(w.start(row(ProjectState::Copying, 0)));
        w.end("a");
        w.failed("a", "@disk_full");
        assert_eq!(w.why("a").as_deref(), Some("@disk_full"));
        assert!(w.start(row(ProjectState::Copying, 0)));
        assert_eq!(w.why("a"), None);
    }

    /// Findings 74 and 137: the percentage fell to 0%, "Stopping…" was gone, and one whose lines were found again
    /// read "Copying files…".
    #[test]
    fn a_screen_opened_later_gets_the_row_as_it_was_last_told() {
        let w = Working::default();
        assert!(w.start(row(ProjectState::Finding, 0)));
        assert!(!w.start(row(ProjectState::Copying, 0)), "one work at a time");
        w.at(row(ProjectState::Finding, 40));
        assert_eq!(shown(&w), ("finding".into(), 40, false));
        assert!(w.go_on("a"));
        assert!(w.stop("a").is_some());
        assert!(!w.go_on("a"));
        assert_eq!(shown(&w), ("finding".into(), 40, true));
        w.at(row(ProjectState::Finding, 41));
        assert_eq!(shown(&w), ("finding".into(), 41, true), "later news doesn't undo Stopping");
        w.end("a");
        assert!(w.row("a").is_none() && w.is_empty() && w.stop("a").is_none());
        assert!(w.start(row(ProjectState::Copying, 0)));
        assert!(w.go_on("a"), "a new try isn't stopped");
    }
}
