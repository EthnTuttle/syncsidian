//! Parser for Syncthing conflict filenames
//!
//! Syncthing creates conflict files with the pattern:
//! `<filename>.sync-conflict-<YYYYMMDD>-<HHMMSS>-<DeviceID>.<ext>`
//!
//! Example: `notes.sync-conflict-20251229-143052-ABCDEFG.md`

use lazy_static::lazy_static;
use regex::Regex;
use serde::{Deserialize, Serialize};
use wasm_bindgen::prelude::*;

lazy_static! {
    /// Regex pattern for Syncthing conflict files
    /// Captures: (1) base filename, (2) date YYYYMMDD, (3) time HHMMSS, (4) device ID, (5) extension
    static ref CONFLICT_PATTERN: Regex = Regex::new(
        r"^(.+)\.sync-conflict-(\d{8})-(\d{6})-([A-Z0-9]{7})(\.[^.]+)?$"
    ).expect("Invalid regex pattern");
}

/// Parsed information from a Syncthing conflict filename
#[derive(Debug, Clone, Serialize, Deserialize)]
#[wasm_bindgen(getter_with_clone)]
pub struct ConflictFileInfo {
    /// Full path to the conflict file
    pub conflict_path: String,
    /// Original filename (without conflict suffix)
    pub original_filename: String,
    /// Path to the original file (reconstructed)
    pub original_path: String,
    /// Date string in YYYYMMDD format
    pub date: String,
    /// Time string in HHMMSS format
    pub time: String,
    /// 7-character Syncthing device identifier
    pub device_id: String,
    /// File extension (including dot), if any
    pub extension: Option<String>,
    /// Unix timestamp (milliseconds) of the conflict
    pub timestamp: f64,
}

#[wasm_bindgen]
impl ConflictFileInfo {
    /// Check if a path looks like a Syncthing conflict file
    #[wasm_bindgen]
    pub fn is_conflict_file(path: &str) -> bool {
        let filename = path.rsplit('/').next().unwrap_or(path);
        CONFLICT_PATTERN.is_match(filename)
    }

    /// Parse a conflict file path into structured information
    /// Returns None if the path is not a valid conflict file
    #[wasm_bindgen]
    pub fn parse(path: &str) -> Option<ConflictFileInfo> {
        let filename = path.rsplit('/').next()?;
        let dir = if path.len() > filename.len() {
            &path[..path.len() - filename.len()]
        } else {
            ""
        };

        let caps = CONFLICT_PATTERN.captures(filename)?;

        let base_name = caps.get(1)?.as_str();
        let date = caps.get(2)?.as_str().to_string();
        let time = caps.get(3)?.as_str().to_string();
        let device_id = caps.get(4)?.as_str().to_string();
        let extension = caps.get(5).map(|m| m.as_str().to_string());

        // Reconstruct original filename
        let original_filename = if let Some(ref ext) = extension {
            format!("{}{}", base_name, ext)
        } else {
            base_name.to_string()
        };

        let original_path = format!("{}{}", dir, original_filename);

        // Parse timestamp from date and time strings
        let timestamp = parse_timestamp(&date, &time);

        Some(ConflictFileInfo {
            conflict_path: path.to_string(),
            original_filename,
            original_path,
            date,
            time,
            device_id,
            extension,
            timestamp,
        })
    }

    /// Get a human-readable description of when this conflict occurred
    #[wasm_bindgen]
    pub fn formatted_date(&self) -> String {
        // Parse date components
        if self.date.len() != 8 || self.time.len() != 6 {
            return "Unknown date".to_string();
        }

        let year = &self.date[0..4];
        let month = &self.date[4..6];
        let day = &self.date[6..8];
        let hour = &self.time[0..2];
        let minute = &self.time[2..4];

        format!("{}-{}-{} {}:{}", year, month, day, hour, minute)
    }
}

/// Parse Syncthing date/time strings into a Unix timestamp (milliseconds)
fn parse_timestamp(date: &str, time: &str) -> f64 {
    if date.len() != 8 || time.len() != 6 {
        return 0.0;
    }

    let year: i32 = date[0..4].parse().unwrap_or(2000);
    let month: u32 = date[4..6].parse().unwrap_or(1);
    let day: u32 = date[6..8].parse().unwrap_or(1);
    let hour: u32 = time[0..2].parse().unwrap_or(0);
    let minute: u32 = time[2..4].parse().unwrap_or(0);
    let second: u32 = time[4..6].parse().unwrap_or(0);

    // Simple timestamp calculation (not accounting for timezones)
    // This is approximate but sufficient for sorting conflicts
    let days_since_epoch = days_since_unix_epoch(year, month, day);
    let seconds = (days_since_epoch as f64) * 86400.0
        + (hour as f64) * 3600.0
        + (minute as f64) * 60.0
        + (second as f64);

    seconds * 1000.0 // Return milliseconds
}

/// Calculate days since Unix epoch (Jan 1, 1970)
fn days_since_unix_epoch(year: i32, month: u32, day: u32) -> i64 {
    // Simplified calculation
    let mut days: i64 = 0;

    // Add days for years
    for y in 1970..year {
        days += if is_leap_year(y) { 366 } else { 365 };
    }

    // Add days for months in current year
    let days_in_months = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    for m in 1..month {
        days += days_in_months[(m - 1) as usize] as i64;
        if m == 2 && is_leap_year(year) {
            days += 1;
        }
    }

    // Add remaining days
    days += (day - 1) as i64;

    days
}

fn is_leap_year(year: i32) -> bool {
    (year % 4 == 0 && year % 100 != 0) || (year % 400 == 0)
}

/// Batch parse multiple paths and return only the conflict files
#[wasm_bindgen]
pub fn parse_conflict_files(paths: Vec<String>) -> Vec<ConflictFileInfo> {
    paths
        .into_iter()
        .filter_map(|path| ConflictFileInfo::parse(&path))
        .collect()
}

/// Group conflicts by their original file path
#[wasm_bindgen]
pub fn group_conflicts_by_original(conflicts: Vec<ConflictFileInfo>) -> JsValue {
    use std::collections::HashMap;

    let mut groups: HashMap<String, Vec<ConflictFileInfo>> = HashMap::new();

    for conflict in conflicts {
        groups
            .entry(conflict.original_path.clone())
            .or_default()
            .push(conflict);
    }

    // Sort each group by timestamp (newest first)
    for conflicts in groups.values_mut() {
        conflicts.sort_by(|a, b| b.timestamp.partial_cmp(&a.timestamp).unwrap());
    }

    serde_wasm_bindgen::to_value(&groups).unwrap_or(JsValue::NULL)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_is_conflict_file() {
        assert!(ConflictFileInfo::is_conflict_file(
            "notes.sync-conflict-20251229-143052-ABCDEFG.md"
        ));
        assert!(ConflictFileInfo::is_conflict_file(
            "path/to/file.sync-conflict-20251229-143052-ABCDEFG.md"
        ));
        assert!(!ConflictFileInfo::is_conflict_file("normal-file.md"));
        assert!(!ConflictFileInfo::is_conflict_file(
            "file.sync-conflict.md"
        ));
    }

    #[test]
    fn test_parse_conflict_file() {
        let info = ConflictFileInfo::parse("notes.sync-conflict-20251229-143052-ABCDEFG.md")
            .expect("Should parse");

        assert_eq!(info.original_filename, "notes.md");
        assert_eq!(info.original_path, "notes.md");
        assert_eq!(info.date, "20251229");
        assert_eq!(info.time, "143052");
        assert_eq!(info.device_id, "ABCDEFG");
        assert_eq!(info.extension, Some(".md".to_string()));
    }

    #[test]
    fn test_parse_with_path() {
        let info =
            ConflictFileInfo::parse("folder/subfolder/doc.sync-conflict-20251229-143052-ABCDEFG.md")
                .expect("Should parse");

        assert_eq!(info.original_filename, "doc.md");
        assert_eq!(info.original_path, "folder/subfolder/doc.md");
    }

    #[test]
    fn test_parse_no_extension() {
        let info =
            ConflictFileInfo::parse("README.sync-conflict-20251229-143052-ABCDEFG").expect("Should parse");

        assert_eq!(info.original_filename, "README");
        assert_eq!(info.extension, None);
    }
}
