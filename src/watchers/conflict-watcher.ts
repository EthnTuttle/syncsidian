/**
 * Conflict Watcher
 *
 * Monitors the vault for Syncthing conflict files and maintains
 * a registry of all detected conflicts.
 */

import { TFile, TAbstractFile, Events } from 'obsidian';
import type SyncsidianPlugin from '../main';
import type { ConflictFileInfo, ConflictGroup } from '../types';
import { isConflictFile, parseConflictFile, groupConflictsByOriginal } from '../wasm/conflict-detector';

/** Events emitted by ConflictWatcher */
interface ConflictWatcherEvents {
  'conflict-added': [ConflictGroup];
  'conflict-removed': [{ originalPath: string; conflictPath: string }];
  'conflicts-updated': [Map<string, ConflictGroup>];
}

export class ConflictWatcher extends Events {
  private plugin: SyncsidianPlugin;
  private conflicts: Map<string, ConflictGroup> = new Map();
  private debounceTimer: number | null = null;
  private scanIntervalId: number | null = null;
  private initialized = false;

  constructor(plugin: SyncsidianPlugin) {
    super();
    this.plugin = plugin;
  }

  /** Initialize the watcher and perform initial scan */
  async initialize(): Promise<void> {
    if (this.initialized) return;

    // Initial scan
    await this.scanVault();

    // Register vault events
    this.registerEvents();

    // Set up periodic scanning if enabled
    if (this.plugin.settings.autoScan) {
      this.startPeriodicScan();
    }

    this.initialized = true;

    if (this.plugin.settings.debugMode) {
      console.log(`Syncsidian: Watcher initialized, found ${this.conflicts.size} conflicts`);
    }
  }

  /** Clean up resources */
  destroy(): void {
    if (this.scanIntervalId !== null) {
      window.clearInterval(this.scanIntervalId);
      this.scanIntervalId = null;
    }

    if (this.debounceTimer !== null) {
      window.clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
  }

  /** Register vault event handlers */
  private registerEvents(): void {
    // Watch for new files
    this.plugin.registerEvent(
      this.plugin.app.vault.on('create', (file) => {
        if (file instanceof TFile) {
          this.handleFileCreate(file);
        }
      })
    );

    // Watch for renamed files
    this.plugin.registerEvent(
      this.plugin.app.vault.on('rename', (file, oldPath) => {
        if (file instanceof TFile) {
          this.handleFileRename(file, oldPath);
        }
      })
    );

    // Watch for deleted files
    this.plugin.registerEvent(
      this.plugin.app.vault.on('delete', (file) => {
        this.handleFileDelete(file);
      })
    );
  }

  /** Start periodic scanning for conflicts */
  private startPeriodicScan(): void {
    if (this.scanIntervalId !== null) {
      window.clearInterval(this.scanIntervalId);
    }

    this.scanIntervalId = window.setInterval(() => {
      this.scanVault();
    }, this.plugin.settings.scanInterval);
  }

  /** Scan the entire vault for conflict files */
  async scanVault(): Promise<void> {
    const files = this.plugin.app.vault.getFiles();
    const allConflicts: ConflictFileInfo[] = [];

    for (const file of files) {
      // Skip ignored folders
      if (this.isIgnoredPath(file.path)) {
        continue;
      }

      // Check if it's a conflict file
      if (isConflictFile(file.path)) {
        const conflict = parseConflictFile(file.path);
        if (conflict) {
          allConflicts.push(conflict);
        }
      }
    }

    // Group conflicts by original file
    const grouped = groupConflictsByOriginal(allConflicts);

    // Build ConflictGroup objects with file content
    const newConflicts = new Map<string, ConflictGroup>();

    for (const [originalPath, conflictInfos] of grouped) {
      const group = await this.buildConflictGroup(originalPath, conflictInfos);
      newConflicts.set(originalPath, group);
    }

    // Detect added/removed conflicts
    const added: ConflictGroup[] = [];
    const removed: { originalPath: string; conflictPath: string }[] = [];

    for (const [path, group] of newConflicts) {
      if (!this.conflicts.has(path)) {
        added.push(group);
      }
    }

    for (const [path, group] of this.conflicts) {
      if (!newConflicts.has(path)) {
        for (const conflict of group.conflicts) {
          removed.push({ originalPath: path, conflictPath: conflict.conflictPath });
        }
      }
    }

    // Update internal state
    this.conflicts = newConflicts;

    // Emit events
    for (const group of added) {
      this.trigger('conflict-added', group);
    }

    for (const removal of removed) {
      this.trigger('conflict-removed', removal);
    }

    if (added.length > 0 || removed.length > 0) {
      this.trigger('conflicts-updated', this.conflicts);
    }
  }

  /** Build a ConflictGroup with file contents */
  private async buildConflictGroup(
    originalPath: string,
    conflicts: ConflictFileInfo[]
  ): Promise<ConflictGroup> {
    const group: ConflictGroup = {
      originalPath,
      conflicts,
    };

    // Try to read original file content
    const originalFile = this.plugin.app.vault.getAbstractFileByPath(originalPath);
    if (originalFile instanceof TFile) {
      try {
        group.originalContent = await this.plugin.app.vault.read(originalFile);
      } catch {
        // File might not exist
      }
    }

    // Try to find base version from .stversions
    const baseVersion = await this.findBaseVersion(originalPath, conflicts[0]?.timestamp || 0);
    if (baseVersion) {
      group.baseContent = baseVersion.content;
      group.baseSource = baseVersion.source;
    }

    return group;
  }

  /** Find a base version from .stversions folder */
  private async findBaseVersion(
    originalPath: string,
    conflictTimestamp: number
  ): Promise<{ content: string; source: 'stversions' | 'empty' } | null> {
    const stversionsPath = this.plugin.settings.stversionsPath;
    const filename = originalPath.split('/').pop();
    if (!filename) return null;

    const dir = originalPath.slice(0, originalPath.length - filename.length);
    const stversionsDir = `${stversionsPath}/${dir}`.replace(/\/+/g, '/');

    try {
      // List files in .stversions directory
      const listing = await this.plugin.app.vault.adapter.list(stversionsDir);

      // Syncthing version format: filename~YYYYMMDD-HHMMSS.ext
      const baseMatch = filename.match(/^(.+?)(\.[^.]+)?$/);
      if (!baseMatch) return null;

      const baseName = baseMatch[1];
      const ext = baseMatch[2] || '';

      // Find matching versions
      const versionPattern = new RegExp(
        `^${escapeRegex(baseName)}~(\\d{8})-(\\d{6})${escapeRegex(ext)}$`
      );

      const versions: { path: string; timestamp: number }[] = [];

      for (const file of listing.files) {
        const vFilename = file.split('/').pop();
        if (!vFilename) continue;

        const match = vFilename.match(versionPattern);
        if (match) {
          const timestamp = parseStversionsTimestamp(match[1], match[2]);
          if (timestamp < conflictTimestamp) {
            versions.push({ path: file, timestamp });
          }
        }
      }

      // Get most recent version before conflict
      versions.sort((a, b) => b.timestamp - a.timestamp);

      if (versions.length > 0) {
        const content = await this.plugin.app.vault.adapter.read(versions[0].path);
        return { content, source: 'stversions' };
      }
    } catch {
      // .stversions folder doesn't exist or error reading
    }

    return null;
  }

  /** Check if a path should be ignored */
  private isIgnoredPath(path: string): boolean {
    const ignoreFolders = this.plugin.settings.ignoreFolders;
    return ignoreFolders.some((folder: string) => path.startsWith(folder + '/') || path === folder);
  }

  /** Handle new file creation */
  private handleFileCreate(file: TFile): void {
    if (this.isIgnoredPath(file.path)) return;

    // Debounce to handle rapid file creation
    this.debounce(() => {
      if (isConflictFile(file.path)) {
        this.scanVault();
      }
    });
  }

  /** Handle file rename */
  private handleFileRename(file: TFile, oldPath: string): void {
    // Check if a conflict file was renamed (possibly resolved)
    const wasConflict = isConflictFile(oldPath);
    const isNowConflict = isConflictFile(file.path);

    if (wasConflict || isNowConflict) {
      this.debounce(() => this.scanVault());
    }
  }

  /** Handle file deletion */
  private handleFileDelete(file: TAbstractFile): void {
    if (isConflictFile(file.path)) {
      this.debounce(() => this.scanVault());
    }
  }

  /** Debounce function calls */
  private debounce(fn: () => void, delay = 500): void {
    if (this.debounceTimer !== null) {
      window.clearTimeout(this.debounceTimer);
    }
    this.debounceTimer = window.setTimeout(fn, delay);
  }

  /** Get all conflicts */
  getAllConflicts(): Map<string, ConflictGroup> {
    return new Map(this.conflicts);
  }

  /** Get conflicts for a specific file */
  getConflictsForFile(originalPath: string): ConflictGroup | undefined {
    return this.conflicts.get(originalPath);
  }

  /** Get the total number of files with conflicts */
  getConflictCount(): number {
    return this.conflicts.size;
  }

  /** Get the total number of conflict files */
  getTotalConflictFiles(): number {
    let count = 0;
    for (const group of this.conflicts.values()) {
      count += group.conflicts.length;
    }
    return count;
  }
}

// Helper functions

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function parseStversionsTimestamp(date: string, time: string): number {
  if (date.length !== 8 || time.length !== 6) {
    return 0;
  }

  const year = parseInt(date.slice(0, 4), 10);
  const month = parseInt(date.slice(4, 6), 10) - 1;
  const day = parseInt(date.slice(6, 8), 10);
  const hour = parseInt(time.slice(0, 2), 10);
  const minute = parseInt(time.slice(2, 4), 10);
  const second = parseInt(time.slice(4, 6), 10);

  return new Date(year, month, day, hour, minute, second).getTime();
}
