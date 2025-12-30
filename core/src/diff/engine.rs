//! Diff engine using the `similar` crate
//!
//! Provides line-level and character-level diff computation

use serde::{Deserialize, Serialize};
use similar::{ChangeTag, TextDiff};
use wasm_bindgen::prelude::*;

/// Represents a single change in a diff
#[derive(Debug, Clone, Serialize, Deserialize)]
#[wasm_bindgen(getter_with_clone)]
pub struct DiffChange {
    /// Type of change: "equal", "insert", "delete"
    pub tag: String,
    /// The text content of this change
    pub value: String,
    /// Line number in the old text (for delete/equal)
    pub old_line: Option<u32>,
    /// Line number in the new text (for insert/equal)
    pub new_line: Option<u32>,
}

/// Result of a diff computation
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DiffResult {
    /// List of changes
    pub changes: Vec<DiffChange>,
    /// Number of lines added
    pub insertions: u32,
    /// Number of lines deleted
    pub deletions: u32,
    /// Whether the texts are identical
    pub is_identical: bool,
}

/// Compute a line-level diff between two texts
#[wasm_bindgen]
pub fn diff_lines(old_text: &str, new_text: &str) -> JsValue {
    let diff = TextDiff::from_lines(old_text, new_text);
    let mut changes = Vec::new();
    let mut insertions = 0u32;
    let mut deletions = 0u32;

    let mut old_line = 1u32;
    let mut new_line = 1u32;

    for change in diff.iter_all_changes() {
        let tag = match change.tag() {
            ChangeTag::Equal => {
                let c = DiffChange {
                    tag: "equal".to_string(),
                    value: change.value().to_string(),
                    old_line: Some(old_line),
                    new_line: Some(new_line),
                };
                old_line += 1;
                new_line += 1;
                c
            }
            ChangeTag::Insert => {
                insertions += 1;
                let c = DiffChange {
                    tag: "insert".to_string(),
                    value: change.value().to_string(),
                    old_line: None,
                    new_line: Some(new_line),
                };
                new_line += 1;
                c
            }
            ChangeTag::Delete => {
                deletions += 1;
                let c = DiffChange {
                    tag: "delete".to_string(),
                    value: change.value().to_string(),
                    old_line: Some(old_line),
                    new_line: None,
                };
                old_line += 1;
                c
            }
        };
        changes.push(tag);
    }

    let result = DiffResult {
        is_identical: insertions == 0 && deletions == 0,
        changes,
        insertions,
        deletions,
    };

    serde_wasm_bindgen::to_value(&result).unwrap_or(JsValue::NULL)
}

/// Compute a character-level diff between two texts
/// Useful for showing inline changes within a line
#[wasm_bindgen]
pub fn diff_chars(old_text: &str, new_text: &str) -> JsValue {
    let diff = TextDiff::from_chars(old_text, new_text);
    let mut changes = Vec::new();
    let mut insertions = 0u32;
    let mut deletions = 0u32;

    for change in diff.iter_all_changes() {
        let tag = match change.tag() {
            ChangeTag::Equal => "equal",
            ChangeTag::Insert => {
                insertions += 1;
                "insert"
            }
            ChangeTag::Delete => {
                deletions += 1;
                "delete"
            }
        };

        changes.push(DiffChange {
            tag: tag.to_string(),
            value: change.value().to_string(),
            old_line: None,
            new_line: None,
        });
    }

    let result = DiffResult {
        is_identical: insertions == 0 && deletions == 0,
        changes,
        insertions,
        deletions,
    };

    serde_wasm_bindgen::to_value(&result).unwrap_or(JsValue::NULL)
}

/// Compute a word-level diff between two texts
#[wasm_bindgen]
pub fn diff_words(old_text: &str, new_text: &str) -> JsValue {
    let diff = TextDiff::from_words(old_text, new_text);
    let mut changes = Vec::new();
    let mut insertions = 0u32;
    let mut deletions = 0u32;

    for change in diff.iter_all_changes() {
        let tag = match change.tag() {
            ChangeTag::Equal => "equal",
            ChangeTag::Insert => {
                insertions += 1;
                "insert"
            }
            ChangeTag::Delete => {
                deletions += 1;
                "delete"
            }
        };

        changes.push(DiffChange {
            tag: tag.to_string(),
            value: change.value().to_string(),
            old_line: None,
            new_line: None,
        });
    }

    let result = DiffResult {
        is_identical: insertions == 0 && deletions == 0,
        changes,
        insertions,
        deletions,
    };

    serde_wasm_bindgen::to_value(&result).unwrap_or(JsValue::NULL)
}

/// Get a unified diff string (like `git diff` output)
#[wasm_bindgen]
pub fn unified_diff(old_text: &str, new_text: &str, context_lines: usize) -> String {
    let diff = TextDiff::from_lines(old_text, new_text);
    diff.unified_diff()
        .context_radius(context_lines)
        .to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_unified_diff() {
        let old = "line 1\nline 2\nline 3\n";
        let new = "line 1\nmodified line 2\nline 3\n";
        let diff = unified_diff(old, new, 3);
        assert!(diff.contains("-line 2"));
        assert!(diff.contains("+modified line 2"));
    }
}
