//! A project's script: its characters and their timed lines (DUB-8).
//! Lines come from the host by hand now and from line detection later (DUB-7).

use crate::ports::{Clock, ProjectStore};
use crate::project::ProjectState;
use std::io;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Character {
    pub id: String,
    pub name: String,
    /// `#RRGGBB`.
    pub colour: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Line {
    pub id: String,
    /// A character's id; `None` while nobody says it.
    pub character: Option<String>,
    pub start_ms: u64,
    pub end_ms: u64,
    pub text: String,
}

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Script {
    pub characters: Vec<Character>,
    pub lines: Vec<Line>,
}

pub const CHARACTER_NAME_MAX: usize = 40;
pub const CHARACTERS_MAX: usize = 40;
pub const LINE_TEXT_MAX: usize = 500;
pub const LINE_MIN_MS: u64 = 200;

/// Character colours in the order Add hands them out: the canvas's inks first
/// (between their light and dark values, so they read on both), then four more.
pub const PALETTE: [&str; 8] = [
    "#9270ED", "#E6579F", "#2FBAA4", "#EC8443", "#4F8EF7", "#3FB950", "#D29922", "#E5534B",
];

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ScriptError {
    TooManyCharacters,
    /// The character at this index has no name.
    NameEmpty(usize),
    NameTooLong(usize),
    NameControl(usize),
    /// Two characters share this name (ignoring case); the index is the second.
    NameTaken(usize),
    Colour(usize),
    /// Two characters or two lines share an id.
    SameId,
    /// The line at this index names a character that isn't in the script.
    UnknownCharacter(usize),
    /// In is not before Out, or the line is shorter than 0.2 s.
    TooShort(usize),
    /// The line ends after the video does.
    PastEnd(usize),
    TextTooLong(usize),
}

fn is_colour(c: &str) -> bool {
    c.len() == 7 && c.starts_with('#') && c[1..].chars().all(|h| h.is_ascii_hexdigit())
}

/// Checks a script against the video's length and returns it tidied:
/// names and text trimmed, lines sorted by In.
pub fn check_script(script: &Script, length_ms: u64) -> Result<Script, ScriptError> {
    let mut s = script.clone();
    if s.characters.len() > CHARACTERS_MAX {
        return Err(ScriptError::TooManyCharacters);
    }
    let mut seen_names: Vec<String> = vec![];
    let mut seen_ids: Vec<&str> = vec![];
    for (i, c) in s.characters.iter_mut().enumerate() {
        c.name = c.name.trim().to_string();
        if c.name.is_empty() {
            return Err(ScriptError::NameEmpty(i));
        }
        if c.name.chars().count() > CHARACTER_NAME_MAX {
            return Err(ScriptError::NameTooLong(i));
        }
        if c.name.chars().any(char::is_control) {
            return Err(ScriptError::NameControl(i));
        }
        let lower = c.name.to_lowercase();
        if seen_names.contains(&lower) {
            return Err(ScriptError::NameTaken(i));
        }
        seen_names.push(lower);
        if !is_colour(&c.colour) {
            return Err(ScriptError::Colour(i));
        }
        c.colour = c.colour.to_uppercase();
    }
    for c in &s.characters {
        if seen_ids.contains(&c.id.as_str()) {
            return Err(ScriptError::SameId);
        }
        seen_ids.push(&c.id);
    }
    let character_ids: Vec<&str> = s.characters.iter().map(|c| c.id.as_str()).collect();
    let mut line_ids: Vec<&str> = vec![];
    for (i, l) in s.lines.iter().enumerate() {
        if line_ids.contains(&l.id.as_str()) {
            return Err(ScriptError::SameId);
        }
        line_ids.push(&l.id);
        if l.character
            .as_deref()
            .is_some_and(|c| !character_ids.contains(&c))
        {
            return Err(ScriptError::UnknownCharacter(i));
        }
        if l.end_ms < l.start_ms + LINE_MIN_MS {
            return Err(ScriptError::TooShort(i));
        }
        if l.end_ms > length_ms {
            return Err(ScriptError::PastEnd(i));
        }
        if l.text.trim().chars().count() > LINE_TEXT_MAX {
            return Err(ScriptError::TextTooLong(i));
        }
    }
    for l in &mut s.lines {
        l.text = l.text.trim().to_string();
    }
    s.lines.sort_by_key(|l| (l.start_ms, l.end_ms));
    Ok(s)
}

/// The next character Add makes: "Character N" (the first free N) with the
/// first palette colour not in use (cycling once all are taken).
pub fn next_character(script: &Script, id: String) -> Character {
    let taken = |n: &str| {
        script
            .characters
            .iter()
            .any(|c| c.name.eq_ignore_ascii_case(n))
    };
    let name = (1..)
        .map(|n| format!("Character {n}"))
        .find(|n| !taken(n))
        .unwrap_or_default();
    let used = |p: &&str| {
        script
            .characters
            .iter()
            .any(|c| c.colour.eq_ignore_ascii_case(p))
    };
    let colour = PALETTE
        .iter()
        .find(|p| !used(p))
        .unwrap_or(&PALETTE[script.characters.len() % PALETTE.len()]);
    Character {
        id,
        name,
        colour: colour.to_string(),
    }
}

#[derive(Debug)]
pub enum SaveScriptError {
    Script(ScriptError),
    /// The project was deleted.
    Gone,
    /// The project has no playback copy yet, so there is no length to check against.
    NotReady,
    Io(io::Error),
}

/// Checks and saves the script, and marks the project edited.
pub fn save_script(
    store: &impl ProjectStore,
    clock: &impl Clock,
    id: &str,
    script: &Script,
) -> Result<Script, SaveScriptError> {
    let mut p = store
        .list()
        .map_err(SaveScriptError::Io)?
        .into_iter()
        .find(|p| p.id == id)
        .ok_or(SaveScriptError::Gone)?;
    let length = match (p.state, p.length_ms) {
        (ProjectState::Ready, Some(l)) => l,
        _ => return Err(SaveScriptError::NotReady),
    };
    let s = check_script(script, length).map_err(SaveScriptError::Script)?;
    store.save_script(id, &s).map_err(SaveScriptError::Io)?;
    p.edited_ms = clock.now_ms();
    store.save(&p).map_err(SaveScriptError::Io)?;
    Ok(s)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ch(id: &str, name: &str) -> Character {
        Character {
            id: id.into(),
            name: name.into(),
            colour: "#4f8ef7".into(),
        }
    }
    fn line(id: &str, who: Option<&str>, a: u64, b: u64) -> Line {
        Line {
            id: id.into(),
            character: who.map(Into::into),
            start_ms: a,
            end_ms: b,
            text: " Hi ".into(),
        }
    }

    #[test]
    fn a_good_script_is_tidied_and_sorted() {
        let s = Script {
            characters: vec![ch("a", " Captain ")],
            lines: vec![
                line("2", Some("a"), 5000, 7000),
                line("1", None, 1000, 2000),
            ],
        };
        let out = check_script(&s, 10_000).unwrap();
        assert_eq!(out.characters[0].name, "Captain");
        assert_eq!(out.characters[0].colour, "#4F8EF7");
        assert_eq!(
            out.lines.iter().map(|l| l.id.as_str()).collect::<Vec<_>>(),
            ["1", "2"]
        );
        assert_eq!(out.lines[0].text, "Hi");
    }

    #[test]
    fn bad_scripts_say_what_is_wrong() {
        let ok = |c: Vec<Character>, l: Vec<Line>| {
            check_script(
                &Script {
                    characters: c,
                    lines: l,
                },
                10_000,
            )
        };
        assert_eq!(
            ok(vec![ch("a", "  ")], vec![]),
            Err(ScriptError::NameEmpty(0))
        );
        assert_eq!(
            ok(vec![ch("a", &"x".repeat(41))], vec![]),
            Err(ScriptError::NameTooLong(0))
        );
        assert_eq!(
            ok(vec![ch("a", "A\tB")], vec![]),
            Err(ScriptError::NameControl(0))
        );
        assert_eq!(
            ok(vec![ch("a", "Cap"), ch("b", "cap")], vec![]),
            Err(ScriptError::NameTaken(1))
        );
        assert_eq!(
            ok(
                vec![Character {
                    colour: "red".into(),
                    ..ch("a", "A")
                }],
                vec![]
            ),
            Err(ScriptError::Colour(0))
        );
        assert_eq!(
            ok(vec![ch("a", "A"), ch("a", "B")], vec![]),
            Err(ScriptError::SameId)
        );
        assert_eq!(
            ok(vec![], vec![line("1", Some("x"), 0, 1000)]),
            Err(ScriptError::UnknownCharacter(0))
        );
        assert_eq!(
            ok(vec![], vec![line("1", None, 1000, 1000)]),
            Err(ScriptError::TooShort(0))
        );
        assert_eq!(
            ok(vec![], vec![line("1", None, 1000, 1199)]),
            Err(ScriptError::TooShort(0))
        );
        assert_eq!(
            ok(vec![], vec![line("1", None, 9000, 10_001)]),
            Err(ScriptError::PastEnd(0))
        );
        assert_eq!(
            ok(
                vec![],
                vec![Line {
                    text: "x".repeat(501),
                    ..line("1", None, 0, 1000)
                }]
            ),
            Err(ScriptError::TextTooLong(0))
        );
        assert_eq!(
            ok(
                vec![],
                vec![line("1", None, 0, 1000), line("1", None, 0, 1000)]
            ),
            Err(ScriptError::SameId)
        );
        assert!(
            ok(
                vec![],
                vec![line("1", None, 0, 1000), line("2", None, 500, 1500)]
            )
            .is_ok(),
            "lines may overlap"
        );
        let many = (0..41)
            .map(|i| ch(&i.to_string(), &format!("C{i}")))
            .collect();
        assert_eq!(ok(many, vec![]), Err(ScriptError::TooManyCharacters));
    }

    #[test]
    fn add_character_picks_a_free_name_and_colour() {
        let mut s = Script::default();
        let a = next_character(&s, "a".into());
        assert_eq!(
            (a.name.as_str(), a.colour.as_str()),
            ("Character 1", PALETTE[0])
        );
        s.characters.push(a);
        s.characters.push(Character {
            id: "b".into(),
            name: "character 3".into(),
            colour: PALETTE[2].to_lowercase(),
        });
        let c = next_character(&s, "c".into());
        assert_eq!(
            (c.name.as_str(), c.colour.as_str()),
            ("Character 2", PALETTE[1])
        );
    }
}
