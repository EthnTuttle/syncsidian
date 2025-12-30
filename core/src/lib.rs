//! Syncsidian Core - WASM module for conflict detection and resolution
//!
//! This crate provides the core algorithms for:
//! - Parsing Syncthing conflict filenames
//! - Computing line and character diffs
//! - Performing 3-way merges

pub mod conflict;
pub mod diff;
pub mod merge;

use wasm_bindgen::prelude::*;

/// Initialize the WASM module with better panic messages in debug mode
#[wasm_bindgen(start)]
pub fn init() {
    #[cfg(feature = "console_error_panic_hook")]
    console_error_panic_hook::set_once();
}

/// Get the version of the core library
#[wasm_bindgen]
pub fn version() -> String {
    env!("CARGO_PKG_VERSION").to_string()
}
