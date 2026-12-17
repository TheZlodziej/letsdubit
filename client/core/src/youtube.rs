//! New project from a YouTube link (DUB-16): which links are taken, and which part.

/// The only form of link the app passes on: `https://www.youtube.com/watch?v=<id>`.
/// Takes youtube.com (www., m., music.) watch, shorts, live and embed links, and youtu.be links.
/// Anything else is `None`, so nothing else ever reaches the downloader.
pub fn parse_link(text: &str) -> Option<String> {
    let t = text.trim();
    let rest = t
        .strip_prefix("https://")
        .or_else(|| t.strip_prefix("http://"))
        .unwrap_or(t);
    let (host, path) = rest.split_once('/').unwrap_or((rest, ""));
    let host = host.to_ascii_lowercase();
    let (path, query) = path.split_once('?').unwrap_or((path, ""));
    let path = path.split('#').next().unwrap_or("");
    let id = match host.as_str() {
        "youtu.be" | "www.youtu.be" => path.split('/').next()?,
        "youtube.com" | "www.youtube.com" | "m.youtube.com" | "music.youtube.com" => {
            let mut parts = path.split('/');
            match parts.next()? {
                "watch" => query
                    .split('#')
                    .next()?
                    .split('&')
                    .find_map(|kv| kv.strip_prefix("v="))?,
                "shorts" | "live" | "embed" => parts.next()?,
                _ => return None,
            }
        }
        _ => return None,
    };
    let ok = id.len() == 11
        && id
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_');
    ok.then(|| format!("https://www.youtube.com/watch?v={id}"))
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PartError {
    /// From is at or past the end of the video.
    FromPastEnd,
    /// To is after the end of the video.
    ToPastEnd,
    /// To must be at least 1 s after From.
    TooShort,
}

/// The shortest part that can be kept.
pub const PART_MIN_MS: u64 = 1000;

/// From and To as typed (`None` = the start, the end). A part that is the whole video is `(None, None)`.
pub fn check_part(
    from: Option<u64>,
    to: Option<u64>,
    length_ms: u64,
) -> Result<(Option<u64>, Option<u64>), PartError> {
    let start = from.unwrap_or(0);
    let end = to.unwrap_or(length_ms);
    if start >= length_ms {
        return Err(PartError::FromPastEnd);
    }
    if end > length_ms {
        return Err(PartError::ToPastEnd);
    }
    if end < start + PART_MIN_MS {
        return Err(PartError::TooShort);
    }
    Ok((
        (start > 0).then_some(start),
        (end < length_ms).then_some(end),
    ))
}

#[cfg(test)]
mod tests {
    use super::*;

    const W: &str = "https://www.youtube.com/watch?v=dQw4w9WgXcQ";

    #[test]
    fn youtube_links_of_every_usual_shape_become_one_watch_link() {
        for l in [
            "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
            "  https://youtube.com/watch?feature=share&v=dQw4w9WgXcQ&t=42s  ",
            "http://m.youtube.com/watch?v=dQw4w9WgXcQ#t=10",
            "https://music.youtube.com/watch?v=dQw4w9WgXcQ&list=RD1",
            "https://youtu.be/dQw4w9WgXcQ?si=abc",
            "youtu.be/dQw4w9WgXcQ",
            "https://www.youtube.com/shorts/dQw4w9WgXcQ",
            "https://www.youtube.com/live/dQw4w9WgXcQ?feature=share",
            "https://www.youtube.com/embed/dQw4w9WgXcQ",
            "https://WWW.YouTube.com/watch?v=dQw4w9WgXcQ",
        ] {
            assert_eq!(parse_link(l).as_deref(), Some(W), "{l}");
        }
    }

    #[test]
    fn anything_else_is_refused() {
        for l in [
            "",
            "dQw4w9WgXcQ",
            "https://vimeo.com/12345",
            "https://www.youtube.com/watch?v=short",
            "https://www.youtube.com/watch?v=dQw4w9WgXcQ--",
            "https://www.youtube.com/@channel",
            "https://www.youtube.com/playlist?list=PL123",
            "https://evil.example/watch?v=dQw4w9WgXcQ",
            "https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ",
            "https://www.youtube.com/watch?v=dQw4w9WgX;rm",
            "--exec=calc https://youtu.be/dQw4w9WgXcQ",
            "file:///C:/videos/a.mp4",
        ] {
            assert_eq!(parse_link(l), None, "{l}");
        }
    }

    #[test]
    fn a_part_is_kept_inside_the_video_and_at_least_a_second_long() {
        assert_eq!(check_part(None, None, 60_000), Ok((None, None)));
        assert_eq!(check_part(Some(0), Some(60_000), 60_000), Ok((None, None)));
        assert_eq!(
            check_part(Some(10_000), None, 60_000),
            Ok((Some(10_000), None))
        );
        assert_eq!(
            check_part(None, Some(20_500), 60_000),
            Ok((None, Some(20_500)))
        );
        assert_eq!(
            check_part(Some(10_000), Some(11_000), 60_000),
            Ok((Some(10_000), Some(11_000)))
        );
        assert_eq!(
            check_part(Some(10_000), Some(10_999), 60_000),
            Err(PartError::TooShort)
        );
        assert_eq!(
            check_part(Some(20_000), Some(10_000), 60_000),
            Err(PartError::TooShort)
        );
        assert_eq!(
            check_part(Some(60_000), None, 60_000),
            Err(PartError::FromPastEnd)
        );
        assert_eq!(
            check_part(None, Some(60_001), 60_000),
            Err(PartError::ToPastEnd)
        );
    }
}
