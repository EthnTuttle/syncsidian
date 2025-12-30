/**
 * WASM Module Loader
 *
 * Handles async loading of the Rust/WASM core module.
 * Uses a singleton pattern to ensure the module is only loaded once.
 */

// Type definitions for the WASM module
export interface WasmModule {
  // Version
  version(): string;

  // Conflict parsing
  ConflictFileInfo: {
    is_conflict_file(path: string): boolean;
    parse(path: string): ConflictFileInfoWasm | null;
  };
  parse_conflict_files(paths: string[]): ConflictFileInfoWasm[];
  group_conflicts_by_original(conflicts: ConflictFileInfoWasm[]): Record<string, ConflictFileInfoWasm[]>;

  // Diff functions
  diff_lines(oldText: string, newText: string): DiffResultWasm;
  diff_chars(oldText: string, newText: string): DiffResultWasm;
  diff_words(oldText: string, newText: string): DiffResultWasm;
  unified_diff(oldText: string, newText: string, contextLines: number): string;

  // Merge functions
  three_way_merge(base: string, local: string, remote: string): MergeResultWasm;
  two_way_merge(local: string, remote: string): MergeResultWasm;
  resolve_conflicts(content: string, keep: string): string;
  has_conflict_markers(content: string): boolean;
}

// WASM type definitions (matching Rust struct exports)
export interface ConflictFileInfoWasm {
  conflict_path: string;
  original_filename: string;
  original_path: string;
  date: string;
  time: string;
  device_id: string;
  extension: string | null;
  timestamp: number;
  formatted_date(): string;
}

export interface DiffChangeWasm {
  tag: string;
  value: string;
  old_line: number | null;
  new_line: number | null;
}

export interface DiffResultWasm {
  changes: DiffChangeWasm[];
  insertions: number;
  deletions: number;
  is_identical: boolean;
}

export interface ConflictRegionWasm {
  start_line: number;
  end_line: number;
  base_content: string;
  local_content: string;
  remote_content: string;
}

export interface MergeResultWasm {
  merged_content: string;
  has_conflicts: boolean;
  conflict_count: number;
  conflicts: ConflictRegionWasm[];
  is_two_way: boolean;
}

// Module state
let wasmModule: WasmModule | null = null;
let loadingPromise: Promise<WasmModule> | null = null;
let loadError: Error | null = null;

/**
 * Load the WASM module asynchronously.
 * Returns a cached module if already loaded.
 */
export async function loadWasmModule(): Promise<WasmModule> {
  // Return cached module
  if (wasmModule) {
    return wasmModule;
  }

  // Return existing load promise
  if (loadingPromise) {
    return loadingPromise;
  }

  // Return cached error
  if (loadError) {
    throw loadError;
  }

  // Start loading
  loadingPromise = (async () => {
    try {
      // Dynamic import of the WASM module
      // The module path will be resolved by esbuild
      // @ts-ignore - WASM module is generated at build time
      const module = await import('./pkg/syncsidian_core.js');

      // Initialize the WASM module (calls the start function)
      await module.default();

      wasmModule = module as unknown as WasmModule;
      return wasmModule;
    } catch (error) {
      loadError = error instanceof Error ? error : new Error(String(error));
      throw loadError;
    }
  })();

  return loadingPromise;
}

/**
 * Get the loaded WASM module synchronously.
 * Throws if the module hasn't been loaded yet.
 */
export function getWasmModule(): WasmModule {
  if (!wasmModule) {
    throw new Error('WASM module not loaded. Call loadWasmModule() first.');
  }
  return wasmModule;
}

/**
 * Check if the WASM module is loaded.
 */
export function isWasmLoaded(): boolean {
  return wasmModule !== null;
}

/**
 * Reset the module state (useful for testing).
 */
export function resetWasmModule(): void {
  wasmModule = null;
  loadingPromise = null;
  loadError = null;
}
