//! What Record plays of a line, each part on its own (DUB-202, DUB-207): each in a `uuid` box, for a player after the
//! clip's MP4, where players that don't know it skip it. `client/ui/src/features/record/clipSounds.ts` reads them.

/// Which boxes are ours, before the byte that says which sound it is.
const OURS: [u8; 16] = *b"letsdubit-sounds";

/// The voice of the line's character, the other voices, and the background. 0 was the last two together (DUB-202).
pub const SOUNDS: [u8; 3] = [1, 2, 3];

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
        add(&mut clip, SOUNDS[0], b"abc");
        assert_eq!(clip, b"clip\0\0\0\x1cuuidletsdubit-sounds\x01abc");
    }
}
