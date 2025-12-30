/**
 * TypeScript wrapper for WASM conflict detection functions
 */

import { getWasmModule, isWasmLoaded } from './loader';
import type { ConflictFileInfo } from '../types';

/**
 * Check if a file path looks like a Syncthing conflict file.
 * Falls back to regex if WASM is not loaded.
 */
export function isConflictFile(path: string): boolean {
  if (isWasmLoaded()) {
    const wasm = getWasmModule();
    return wasm.ConflictFileInfo.is_conflict_file(path);
  }

  // Fallback: JavaScript regex implementation
  const filename = path.split('/').pop() || path;
  const pattern = /^.+\.sync-conflict-\d{8}-\d{6}-[A-Z0-9]{7}(\.[^.]+)?$/;
  return pattern.test(filename);
}

/**
 * Parse a conflict file path into structured information.
 * Returns null if the path is not a valid conflict file.
 */
export function parseConflictFile(path: string): ConflictFileInfo | null {
  if (isWasmLoaded()) {
    const wasm = getWasmModule();
    const result = wasm.ConflictFileInfo.parse(path);
    if (!result) return null;

    return {
      conflictPath: result.conflict_path,
      originalFilename: result.original_filename,
      originalPath: result.original_path,
      date: result.date,
      time: result.time,
      deviceId: result.device_id,
      extension: result.extension,
      timestamp: result.timestamp,
    };
  }

  // Fallback: JavaScript implementation
  return parseConflictFileJS(path);
}

/**
 * Parse multiple paths and return only the conflict files.
 */
export function parseConflictFiles(paths: string[]): ConflictFileInfo[] {
  if (isWasmLoaded()) {
    const wasm = getWasmModule();
    const results = wasm.parse_conflict_files(paths);
    return results.map((r) => ({
      conflictPath: r.conflict_path,
      originalFilename: r.original_filename,
      originalPath: r.original_path,
      date: r.date,
      time: r.time,
      deviceId: r.device_id,
      extension: r.extension,
      timestamp: r.timestamp,
    }));
  }

  // Fallback
  return paths.map((p) => parseConflictFileJS(p)).filter((r): r is ConflictFileInfo => r !== null);
}

/**
 * Group conflicts by their original file path.
 */
export function groupConflictsByOriginal(
  conflicts: ConflictFileInfo[]
): Map<string, ConflictFileInfo[]> {
  const groups = new Map<string, ConflictFileInfo[]>();

  for (const conflict of conflicts) {
    const existing = groups.get(conflict.originalPath) || [];
    existing.push(conflict);
    groups.set(conflict.originalPath, existing);
  }

  // Sort each group by timestamp (newest first)
  for (const [, conflictList] of groups) {
    conflictList.sort((a, b) => b.timestamp - a.timestamp);
  }

  return groups;
}

/**
 * Format a conflict's date for display.
 */
export function formatConflictDate(conflict: ConflictFileInfo): string {
  if (conflict.date.length !== 8 || conflict.time.length !== 6) {
    return 'Unknown date';
  }

  const year = conflict.date.slice(0, 4);
  const month = conflict.date.slice(4, 6);
  const day = conflict.date.slice(6, 8);
  const hour = conflict.time.slice(0, 2);
  const minute = conflict.time.slice(2, 4);

  return `${year}-${month}-${day} ${hour}:${minute}`;
}

/**
 * JavaScript fallback for parsing conflict files.
 */
function parseConflictFileJS(path: string): ConflictFileInfo | null {
  const filename = path.split('/').pop() || path;
  const dir = path.slice(0, path.length - filename.length);

  const pattern = /^(.+)\.sync-conflict-(\d{8})-(\d{6})-([A-Z0-9]{7})(\.[^.]+)?$/;
  const match = filename.match(pattern);

  if (!match) return null;

  const baseName = match[1];
  const date = match[2];
  const time = match[3];
  const deviceId = match[4];
  const extension = match[5] || null;

  const originalFilename = extension ? `${baseName}${extension}` : baseName;
  const originalPath = `${dir}${originalFilename}`;

  // Parse timestamp
  const timestamp = parseTimestamp(date, time);

  return {
    conflictPath: path,
    originalFilename,
    originalPath,
    date,
    time,
    deviceId,
    extension,
    timestamp,
  };
}

/**
 * Parse date/time strings into Unix timestamp (milliseconds).
 */
function parseTimestamp(date: string, time: string): number {
  if (date.length !== 8 || time.length !== 6) {
    return 0;
  }

  const year = parseInt(date.slice(0, 4), 10);
  const month = parseInt(date.slice(4, 6), 10) - 1; // JS months are 0-indexed
  const day = parseInt(date.slice(6, 8), 10);
  const hour = parseInt(time.slice(0, 2), 10);
  const minute = parseInt(time.slice(2, 4), 10);
  const second = parseInt(time.slice(4, 6), 10);

  return new Date(year, month, day, hour, minute, second).getTime();
}
