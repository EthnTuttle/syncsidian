/**
 * TypeScript wrapper for WASM merge functions
 */

import { getWasmModule, isWasmLoaded } from './loader';
import type { MergeResult, DiffResult, DiffChange } from '../types';

/**
 * Perform a three-way merge.
 *
 * @param base - The common ancestor content
 * @param local - The local version (ours)
 * @param remote - The remote version (theirs)
 * @returns MergeResult with merged content and any conflicts
 */
export function threeWayMerge(base: string, local: string, remote: string): MergeResult {
  if (isWasmLoaded()) {
    const wasm = getWasmModule();
    const result = wasm.three_way_merge(base, local, remote);
    return {
      mergedContent: result.merged_content,
      hasConflicts: result.has_conflicts,
      conflictCount: result.conflict_count,
      conflicts: result.conflicts.map((c) => ({
        startLine: c.start_line,
        endLine: c.end_line,
        baseContent: c.base_content,
        localContent: c.local_content,
        remoteContent: c.remote_content,
      })),
      isTwoWay: result.is_two_way,
    };
  }

  // Fallback: simple line-based merge
  return simpleMerge(base, local, remote);
}

/**
 * Perform a two-way merge (when no base is available).
 *
 * @param local - The local version
 * @param remote - The remote version
 * @returns MergeResult with merged content and any conflicts
 */
export function twoWayMerge(local: string, remote: string): MergeResult {
  if (isWasmLoaded()) {
    const wasm = getWasmModule();
    const result = wasm.two_way_merge(local, remote);
    return {
      mergedContent: result.merged_content,
      hasConflicts: result.has_conflicts,
      conflictCount: result.conflict_count,
      conflicts: result.conflicts.map((c) => ({
        startLine: c.start_line,
        endLine: c.end_line,
        baseContent: c.base_content,
        localContent: c.local_content,
        remoteContent: c.remote_content,
      })),
      isTwoWay: result.is_two_way,
    };
  }

  // Fallback
  return simpleMerge('', local, remote);
}

/**
 * Resolve all conflicts in merged content by keeping one version.
 *
 * @param content - Content with conflict markers
 * @param keep - Which version to keep: 'local' or 'remote'
 * @returns Content with conflicts resolved
 */
export function resolveConflicts(content: string, keep: 'local' | 'remote'): string {
  if (isWasmLoaded()) {
    const wasm = getWasmModule();
    return wasm.resolve_conflicts(content, keep);
  }

  // Fallback: JavaScript implementation
  return resolveConflictsJS(content, keep);
}

/**
 * Check if content contains conflict markers.
 */
export function hasConflictMarkers(content: string): boolean {
  if (isWasmLoaded()) {
    const wasm = getWasmModule();
    return wasm.has_conflict_markers(content);
  }

  return content.includes('<<<<<<<') && content.includes('=======') && content.includes('>>>>>>>');
}

/**
 * Compute a line-level diff between two texts.
 */
export function diffLines(oldText: string, newText: string): DiffResult {
  if (isWasmLoaded()) {
    const wasm = getWasmModule();
    const result = wasm.diff_lines(oldText, newText);
    return {
      changes: result.changes.map((c) => ({
        tag: c.tag as 'equal' | 'insert' | 'delete',
        value: c.value,
        oldLine: c.old_line,
        newLine: c.new_line,
      })),
      insertions: result.insertions,
      deletions: result.deletions,
      isIdentical: result.is_identical,
    };
  }

  // Fallback: simple diff
  return simpleDiff(oldText, newText);
}

/**
 * Compute a character-level diff between two texts.
 */
export function diffChars(oldText: string, newText: string): DiffResult {
  if (isWasmLoaded()) {
    const wasm = getWasmModule();
    const result = wasm.diff_chars(oldText, newText);
    return {
      changes: result.changes.map((c) => ({
        tag: c.tag as 'equal' | 'insert' | 'delete',
        value: c.value,
        oldLine: c.old_line,
        newLine: c.new_line,
      })),
      insertions: result.insertions,
      deletions: result.deletions,
      isIdentical: result.is_identical,
    };
  }

  // Fallback
  return simpleDiff(oldText, newText);
}

/**
 * Get a unified diff string (like git diff output).
 */
export function unifiedDiff(oldText: string, newText: string, contextLines = 3): string {
  if (isWasmLoaded()) {
    const wasm = getWasmModule();
    return wasm.unified_diff(oldText, newText, contextLines);
  }

  // Fallback: simple comparison
  if (oldText === newText) {
    return '';
  }

  const oldLines = oldText.split('\n');
  const newLines = newText.split('\n');

  let diff = '--- local\n+++ remote\n';
  for (let i = 0; i < Math.max(oldLines.length, newLines.length); i++) {
    if (i < oldLines.length && i < newLines.length) {
      if (oldLines[i] !== newLines[i]) {
        diff += `-${oldLines[i]}\n`;
        diff += `+${newLines[i]}\n`;
      } else {
        diff += ` ${oldLines[i]}\n`;
      }
    } else if (i < oldLines.length) {
      diff += `-${oldLines[i]}\n`;
    } else {
      diff += `+${newLines[i]}\n`;
    }
  }

  return diff;
}

// JavaScript fallback implementations

function simpleMerge(base: string, local: string, remote: string): MergeResult {
  // If both are the same, no conflict
  if (local === remote) {
    return {
      mergedContent: local,
      hasConflicts: false,
      conflictCount: 0,
      conflicts: [],
      isTwoWay: base === '',
    };
  }

  // If one is unchanged from base, use the other
  if (local === base) {
    return {
      mergedContent: remote,
      hasConflicts: false,
      conflictCount: 0,
      conflicts: [],
      isTwoWay: base === '',
    };
  }

  if (remote === base) {
    return {
      mergedContent: local,
      hasConflicts: false,
      conflictCount: 0,
      conflicts: [],
      isTwoWay: base === '',
    };
  }

  // Otherwise, create a conflict
  const mergedContent = `<<<<<<< LOCAL\n${local}\n=======\n${remote}\n>>>>>>> REMOTE`;

  return {
    mergedContent,
    hasConflicts: true,
    conflictCount: 1,
    conflicts: [
      {
        startLine: 1,
        endLine: mergedContent.split('\n').length,
        baseContent: base,
        localContent: local,
        remoteContent: remote,
      },
    ],
    isTwoWay: base === '',
  };
}

function resolveConflictsJS(content: string, keep: 'local' | 'remote'): string {
  const keepLocal = keep === 'local';
  const lines = content.split('\n');
  const result: string[] = [];
  let i = 0;

  while (i < lines.length) {
    if (lines[i].startsWith('<<<<<<<')) {
      i++; // Skip opening marker

      if (keepLocal) {
        // Collect local content
        while (i < lines.length && !lines[i].startsWith('|||||||') && !lines[i].startsWith('=======')) {
          result.push(lines[i]);
          i++;
        }
        // Skip to end marker
        while (i < lines.length && !lines[i].startsWith('>>>>>>>')) {
          i++;
        }
      } else {
        // Skip local content
        while (i < lines.length && !lines[i].startsWith('|||||||') && !lines[i].startsWith('=======')) {
          i++;
        }
        // Skip base if present
        if (i < lines.length && lines[i].startsWith('|||||||')) {
          i++;
          while (i < lines.length && !lines[i].startsWith('=======')) {
            i++;
          }
        }
        // Skip separator
        if (i < lines.length && lines[i].startsWith('=======')) {
          i++;
        }
        // Collect remote content
        while (i < lines.length && !lines[i].startsWith('>>>>>>>')) {
          result.push(lines[i]);
          i++;
        }
      }
      // Skip closing marker
      i++;
    } else {
      result.push(lines[i]);
      i++;
    }
  }

  return result.join('\n');
}

function simpleDiff(oldText: string, newText: string): DiffResult {
  const oldLines = oldText.split('\n');
  const newLines = newText.split('\n');
  const changes: DiffChange[] = [];
  let insertions = 0;
  let deletions = 0;

  // Very simple diff - just compare line by line
  const maxLen = Math.max(oldLines.length, newLines.length);

  for (let i = 0; i < maxLen; i++) {
    if (i >= oldLines.length) {
      // Insertion
      changes.push({
        tag: 'insert',
        value: newLines[i] + '\n',
        oldLine: null,
        newLine: i + 1,
      });
      insertions++;
    } else if (i >= newLines.length) {
      // Deletion
      changes.push({
        tag: 'delete',
        value: oldLines[i] + '\n',
        oldLine: i + 1,
        newLine: null,
      });
      deletions++;
    } else if (oldLines[i] === newLines[i]) {
      // Equal
      changes.push({
        tag: 'equal',
        value: oldLines[i] + '\n',
        oldLine: i + 1,
        newLine: i + 1,
      });
    } else {
      // Changed - treat as delete + insert
      changes.push({
        tag: 'delete',
        value: oldLines[i] + '\n',
        oldLine: i + 1,
        newLine: null,
      });
      changes.push({
        tag: 'insert',
        value: newLines[i] + '\n',
        oldLine: null,
        newLine: i + 1,
      });
      insertions++;
      deletions++;
    }
  }

  return {
    changes,
    insertions,
    deletions,
    isIdentical: insertions === 0 && deletions === 0,
  };
}
