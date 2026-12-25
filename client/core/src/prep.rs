//! One progress bar for everything a new project goes through (DUB-65).
//!
//! Jakub, 21 Dec: "divide those stages with rough prediction of how much of the bar each part is going to take so we
//! only go from 0 to 100 once."

/// The stages of preparing a new project, in the order they run.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub enum Stage {
    Download,
    Copy,
    Sound,
    Words,
    Voices,
    Group,
    Split,
    Takes,
}

impl Stage {
    /// Roughly how much of a typical preparation the stage takes, out of 100.
    pub fn share(self) -> u32 {
        match self {
            Stage::Download => 15,
            Stage::Copy => 10,
            Stage::Sound => 3,
            Stage::Words => 35,
            Stage::Voices => 10,
            Stage::Group => 1,
            Stage::Split => 13,
            Stage::Takes => 13,
        }
    }
}

impl From<crate::speech::Step> for Stage {
    fn from(s: crate::speech::Step) -> Self {
        match s {
            crate::speech::Step::Sound => Stage::Sound,
            crate::speech::Step::Words => Stage::Words,
            crate::speech::Step::Voices => Stage::Voices,
            crate::speech::Step::Group => Stage::Group,
        }
    }
}

impl From<crate::original::Stage> for Stage {
    fn from(s: crate::original::Stage) -> Self {
        match s {
            crate::original::Stage::Split => Stage::Split,
            crate::original::Stage::Takes => Stage::Takes,
        }
    }
}

/// The stages one project runs; their shares are scaled to fill the bar.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Prep {
    stages: Vec<Stage>,
}

impl Prep {
    pub fn new(mut stages: Vec<Stage>) -> Self {
        stages.sort();
        stages.dedup();
        Prep { stages }
    }

    /// A new project: `download` for a link not downloaded yet, `find` unless finding lines is skipped,
    /// `split` when the voice split model is there too.
    pub fn import(download: bool, find: bool, split: bool) -> Self {
        let mut stages = vec![Stage::Copy];
        if download {
            stages.push(Stage::Download);
        }
        if find {
            stages.extend([Stage::Sound, Stage::Words, Stage::Voices, Stage::Group]);
            if split {
                stages.extend([Stage::Split, Stage::Takes]);
            }
        }
        Prep::new(stages)
    }

    /// A ready project's lines found again, and its voices made after them when `voices` (DUB-102).
    pub fn again(voices: bool) -> Self {
        let mut stages = vec![Stage::Sound, Stage::Words, Stage::Voices, Stage::Group];
        if voices {
            stages.extend([Stage::Split, Stage::Takes]);
        }
        Prep::new(stages)
    }

    /// Where the whole bar is when `stage` is `n` percent done. A stage the project doesn't run takes no room.
    pub fn percent(&self, stage: Stage, n: u8) -> u8 {
        let total: u32 = self.stages.iter().map(|s| s.share()).sum();
        if total == 0 {
            return n.min(100);
        }
        let before: u32 = self.stages.iter().filter(|s| **s < stage).map(|s| s.share()).sum();
        let own = if self.stages.contains(&stage) { stage.share() } else { 0 };
        let at = before * 100 + own * u32::from(n.min(100));
        (at / total).min(100) as u8
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const ALL: [Stage; 8] = [Stage::Download, Stage::Copy, Stage::Sound, Stage::Words, Stage::Voices, Stage::Group, Stage::Split, Stage::Takes];

    fn walk(p: &Prep) -> Vec<u8> {
        ALL.iter().flat_map(|s| (0..=100).map(move |n| p.percent(*s, n))).collect()
    }

    /// Jakub, 21 Dec: the bar went from 0 to 100 once per stage.
    #[test]
    fn a_link_project_goes_from_0_to_100_once() {
        let p = Prep::import(true, true, true);
        assert_eq!(p.percent(Stage::Download, 0), 0);
        assert_eq!(p.percent(Stage::Takes, 100), 100);
        assert!(p.percent(Stage::Download, 100) < 50);
        assert!(p.percent(Stage::Words, 0) > p.percent(Stage::Copy, 0));
    }

    #[test]
    fn it_never_goes_back() {
        for p in [Prep::import(true, true, true), Prep::import(false, true, false), Prep::import(false, false, false), Prep::import(true, false, true), Prep::again(true), Prep::again(false)] {
            let seen = walk(&p);
            assert!(seen.windows(2).all(|w| w[0] <= w[1]), "{p:?} went back");
            assert_eq!(seen.first(), Some(&0));
            assert_eq!(seen.last(), Some(&100));
        }
    }

    #[test]
    fn a_file_project_starts_at_its_copy_and_a_skipped_one_ends_there() {
        assert_eq!(Prep::import(false, true, true).percent(Stage::Copy, 0), 0);
        let skipped = Prep::import(false, false, false);
        assert_eq!(skipped.percent(Stage::Copy, 50), 50);
        assert_eq!(skipped.percent(Stage::Copy, 100), 100);
    }

    #[test]
    fn without_the_split_model_finding_lines_ends_the_bar() {
        assert_eq!(Prep::import(false, true, false).percent(Stage::Group, 100), 100);
    }

    #[test]
    fn words_take_the_most_room() {
        assert!(ALL.iter().all(|s| s.share() <= Stage::Words.share()));
    }
}
