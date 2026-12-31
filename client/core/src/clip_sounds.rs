//! A clip's two more sounds, for a player's Record (DUB-202): each in a `uuid` box after the clip's MP4, which players
//! that don't know it skip. `client/ui/src/features/record/clipSounds.ts` reads them.

/// Which boxes are ours, before the byte that says which sound it is.
const OURS: [u8; 16] = *b"letsdubit-sounds";

/// The scene without the line's character.
pub const WITHOUT: u8 = 0;
/// The line's own voice.
pub const VOICE: u8 = 1;

/// Puts `sound` (an audio file) at the end of `mp4`. One too big for a box is left out.
pub fn add(mp4: &mut Vec<u8>, which: u8, sound: &[u8]) {
    let Ok(size) = u32::try_from(8 + OURS.len() + 1 + sound.len()) else { return };
    mp4.extend(size.to_be_bytes());
    mp4.extend(b"uuid");
    mp4.extend(OURS);
    mp4.push(which);
    mp4.extend(sound);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_sound_is_a_box_after_the_clip() {
        let mut clip = b"clip".to_vec();
        add(&mut clip, VOICE, b"abc");
        assert_eq!(clip, b"clip\0\0\0\x1cuuidletsdubit-sounds\x01abc");
    }
}
