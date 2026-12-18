//! Random bytes from the operating system (getrandom).

use crate::ports::Random;

pub struct OsRandom;

impl Random for OsRandom {
    fn fill(&mut self, buf: &mut [u8]) {
        getrandom::fill(buf).expect("the OS random source works");
    }
}
