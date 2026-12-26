//! Texts for the screen, as codes the UI says in the user's language (DUB-181): "@disk_full", and with values
//! "@port_used", "port", "8080" between separators.

/// Between a code and its values, which can hold any other character.
const SPLIT: char = '\u{1f}';

/// The text `key`, with what goes into it. A value can be a code too, one without values.
pub fn coded(key: &str, values: &[(&str, &str)]) -> String {
    let mut said = format!("@{key}");
    for (name, value) in values {
        for part in [name, value] {
            said.push(SPLIT);
            said.push_str(part);
        }
    }
    said
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_code_goes_with_its_values() {
        assert_eq!(coded("disk_full", &[]), "@disk_full");
        assert_eq!(coded("port_used", &[("port", "8080")]), "@port_used\u{1f}port\u{1f}8080");
    }
}
