/**
 * Type definitions for Syncsidian
 */

/** Information about a parsed Syncthing conflict file */
export interface ConflictFileInfo {
  /** Full path to the conflict file */
  conflictPath: string;
  /** Original filename (without conflict suffix) */
  originalFilename: string;
  /** Path to the original file (reconstructed) */
  originalPath: string;
  /** Date string in YYYYMMDD format */
  date: string;
  /** Time string in HHMMSS format */
  time: string;
  /** 7-character Syncthing device identifier */
  deviceId: string;
  /** File extension (including dot), if any */
  extension: string | null;
  /** Unix timestamp (milliseconds) of the conflict */
  timestamp: number;
}

/** A group of conflicts for the same original file */
export interface ConflictGroup {
  /** Path to the original file */
  originalPath: string;
  /** List of conflict files, sorted by timestamp (newest first) */
  conflicts: ConflictFileInfo[];
  /** Content of the original file (if it exists) */
  originalContent?: string;
  /** Content of the base version from .stversions (if available) */
  baseContent?: string;
  /** Source of the base version */
  baseSource?: 'stversions' | 'git' | 'empty';
}

/** Single change in a diff */
export interface DiffChange {
  /** Type of change: "equal", "insert", "delete" */
  tag: 'equal' | 'insert' | 'delete';
  /** The text content of this change */
  value: string;
  /** Line number in the old text (for delete/equal) */
  oldLine: number | null;
  /** Line number in the new text (for insert/equal) */
  newLine: number | null;
}

/** Result of a diff computation */
export interface DiffResult {
  /** List of changes */
  changes: DiffChange[];
  /** Number of lines added */
  insertions: number;
  /** Number of lines deleted */
  deletions: number;
  /** Whether the texts are identical */
  isIdentical: boolean;
}

/** A conflict region in a merge */
export interface ConflictRegion {
  /** Starting line number in the merged output */
  startLine: number;
  /** Ending line number in the merged output */
  endLine: number;
  /** Content from the base version */
  baseContent: string;
  /** Content from the local version (ours) */
  localContent: string;
  /** Content from the remote version (theirs) */
  remoteContent: string;
}

/** Result of a merge operation */
export interface MergeResult {
  /** The merged content (may contain conflict markers) */
  mergedContent: string;
  /** Whether there were any conflicts */
  hasConflicts: boolean;
  /** Number of conflicts found */
  conflictCount: number;
  /** Details of each conflict region */
  conflicts: ConflictRegion[];
  /** Whether this was a 2-way merge (no base available) */
  isTwoWay: boolean;
}

/** View mode for the merge interface */
export type ViewMode = 'simple' | 'unified' | 'three-panel';

/** Events emitted by the conflict watcher */
export interface ConflictWatcherEvents {
  /** New conflict detected */
  'conflict-added': ConflictGroup;
  /** Conflict resolved (file deleted) */
  'conflict-removed': { originalPath: string; conflictPath: string };
  /** All conflicts updated */
  'conflicts-updated': Map<string, ConflictGroup>;
}
