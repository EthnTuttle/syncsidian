//! Three-way merge implementation using the `diffy` crate
//!
//! Implements the diff3 algorithm for merging two versions of a file
//! given a common ancestor (base version).

use diffy::{merge as diffy_merge, ConflictStyle, MergeOptions};
use serde::{Deserialize, Serialize};
use wasm_bindgen::prelude::*;

/// Represents a conflict region in a merge
#[derive(Debug, Clone, Serialize, Deserialize)]
#[wasm_bindgen(getter_with_clone)]
pub struct ConflictRegion {
    /// Starting line number in the merged output
    pub start_line: u32,
    /// Ending line number in the merged output
    pub end_line: u32,
    /// Content from the base version
    pub base_content: String,
    /// Content from the local version (ours)
    pub local_content: String,
    /// Content from the remote version (theirs)
    pub remote_content: String,
}

/// Result of a three-way merge operation
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MergeResult {
    /// The merged content (may contain conflict markers)
    pub merged_content: String,
    /// Whether there were any conflicts
    pub has_conflicts: bool,
    /// Number of conflicts found
    pub conflict_count: u32,
    /// Details of each conflict region
    pub conflicts: Vec<ConflictRegion>,
    /// Whether this was a 2-way merge (no base available)
    pub is_two_way: bool,
}

/// Perform a three-way merge
///
/// # Arguments
/// * `base` - The common ancestor content
/// * `local` - The local version (ours)
/// * `remote` - The remote version (theirs)
///
/// # Returns
/// A MergeResult with the merged content and any conflicts
#[wasm_bindgen]
pub fn three_way_merge(base: &str, local: &str, remote: &str) -> JsValue {
    let _options = MergeOptions::new()
        .set_conflict_style(ConflictStyle::Merge)
        .set_conflict_marker_length(7);

    let merge_result = diffy_merge(base, local, remote);

    match merge_result {
        Ok(merged) => {
            // Clean merge - no conflicts
            let result = MergeResult {
                merged_content: merged,
                has_conflicts: false,
                conflict_count: 0,
                conflicts: vec![],
                is_two_way: false,
            };
            serde_wasm_bindgen::to_value(&result).unwrap_or(JsValue::NULL)
        }
        Err(conflict_content) => {
            // Merge has conflicts
            let (conflict_count, conflicts) = parse_conflicts(&conflict_content);
            let result = MergeResult {
                merged_content: conflict_content,
                has_conflicts: true,
                conflict_count,
                conflicts,
                is_two_way: false,
            };
            serde_wasm_bindgen::to_value(&result).unwrap_or(JsValue::NULL)
        }
    }
}

/// Perform a two-way merge (when no base is available)
///
/// This is less accurate than 3-way merge but works when
/// the common ancestor is not available.
#[wasm_bindgen]
pub fn two_way_merge(local: &str, remote: &str) -> JsValue {
    // Use empty string as base for 2-way merge
    let merge_result = diffy_merge("", local, remote);

    match merge_result {
        Ok(merged) => {
            let result = MergeResult {
                merged_content: merged,
                has_conflicts: false,
                conflict_count: 0,
                conflicts: vec![],
                is_two_way: true,
            };
            serde_wasm_bindgen::to_value(&result).unwrap_or(JsValue::NULL)
        }
        Err(conflict_content) => {
            let (conflict_count, conflicts) = parse_conflicts(&conflict_content);
            let result = MergeResult {
                merged_content: conflict_content,
                has_conflicts: true,
                conflict_count,
                conflicts,
                is_two_way: true,
            };
            serde_wasm_bindgen::to_value(&result).unwrap_or(JsValue::NULL)
        }
    }
}

/// Parse conflict markers from merged content
fn parse_conflicts(content: &str) -> (u32, Vec<ConflictRegion>) {
    let mut conflicts = Vec::new();
    let mut conflict_count = 0u32;

    let lines: Vec<&str> = content.lines().collect();
    let mut i = 0;
    let mut line_num = 1u32;

    while i < lines.len() {
        if lines[i].starts_with("<<<<<<<") {
            conflict_count += 1;
            let start_line = line_num;

            // Find the different sections
            let mut local_lines = Vec::new();
            let mut base_lines = Vec::new();
            let mut remote_lines = Vec::new();

            i += 1;
            line_num += 1;

            // Collect local content
            while i < lines.len() && !lines[i].starts_with("|||||||") && !lines[i].starts_with("=======")
            {
                local_lines.push(lines[i]);
                i += 1;
                line_num += 1;
            }

            // Check for base content (diff3 style)
            if i < lines.len() && lines[i].starts_with("|||||||") {
                i += 1;
                line_num += 1;
                while i < lines.len() && !lines[i].starts_with("=======") {
                    base_lines.push(lines[i]);
                    i += 1;
                    line_num += 1;
                }
            }

            // Skip separator
            if i < lines.len() && lines[i].starts_with("=======") {
                i += 1;
                line_num += 1;
            }

            // Collect remote content
            while i < lines.len() && !lines[i].starts_with(">>>>>>>") {
                remote_lines.push(lines[i]);
                i += 1;
                line_num += 1;
            }

            // Skip closing marker
            if i < lines.len() {
                i += 1;
                line_num += 1;
            }

            conflicts.push(ConflictRegion {
                start_line,
                end_line: line_num - 1,
                base_content: base_lines.join("\n"),
                local_content: local_lines.join("\n"),
                remote_content: remote_lines.join("\n"),
            });
        } else {
            i += 1;
            line_num += 1;
        }
    }

    (conflict_count, conflicts)
}

/// Remove conflict markers and keep only one version
#[wasm_bindgen]
pub fn resolve_conflicts(content: &str, keep: &str) -> String {
    let keep_local = keep == "local" || keep == "ours";
    let mut result = Vec::new();
    let lines: Vec<&str> = content.lines().collect();
    let mut i = 0;

    while i < lines.len() {
        if lines[i].starts_with("<<<<<<<") {
            // Skip opening marker
            i += 1;

            if keep_local {
                // Collect local content
                while i < lines.len()
                    && !lines[i].starts_with("|||||||")
                    && !lines[i].starts_with("=======")
                {
                    result.push(lines[i]);
                    i += 1;
                }
                // Skip to end marker
                while i < lines.len() && !lines[i].starts_with(">>>>>>>") {
                    i += 1;
                }
            } else {
                // Skip local content
                while i < lines.len()
                    && !lines[i].starts_with("|||||||")
                    && !lines[i].starts_with("=======")
                {
                    i += 1;
                }
                // Skip base content if present
                if i < lines.len() && lines[i].starts_with("|||||||") {
                    i += 1;
                    while i < lines.len() && !lines[i].starts_with("=======") {
                        i += 1;
                    }
                }
                // Skip separator
                if i < lines.len() && lines[i].starts_with("=======") {
                    i += 1;
                }
                // Collect remote content
                while i < lines.len() && !lines[i].starts_with(">>>>>>>") {
                    result.push(lines[i]);
                    i += 1;
                }
            }
            // Skip closing marker
            if i < lines.len() {
                i += 1;
            }
        } else {
            result.push(lines[i]);
            i += 1;
        }
    }

    result.join("\n")
}

/// Check if content contains conflict markers
#[wasm_bindgen]
pub fn has_conflict_markers(content: &str) -> bool {
    content.contains("<<<<<<<") && content.contains("=======") && content.contains(">>>>>>>")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_resolve_conflicts_local() {
        let content = "before\n<<<<<<< LOCAL\nlocal content\n=======\nremote content\n>>>>>>> REMOTE\nafter";
        let resolved = resolve_conflicts(content, "local");
        assert!(resolved.contains("local content"));
        assert!(!resolved.contains("remote content"));
        assert!(!resolved.contains("<<<<<<<"));
    }

    #[test]
    fn test_has_conflict_markers() {
        assert!(has_conflict_markers(
            "<<<<<<< LOCAL\nfoo\n=======\nbar\n>>>>>>> REMOTE"
        ));
        assert!(!has_conflict_markers("no conflicts here"));
    }
}
