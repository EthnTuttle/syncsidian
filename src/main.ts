/**
 * Syncsidian - Obsidian plugin for Syncthing conflict resolution
 *
 * Detects Syncthing conflict files and provides git-style merge visualization
 * with three view modes: Simple, Unified, and 3-Way.
 */

import { Notice, Plugin, WorkspaceLeaf } from 'obsidian';
import { DEFAULT_SETTINGS, SyncsidianSettingTab, SyncsidianSettings } from './settings';
import type { ConflictGroup } from './types';
import { ConflictWatcher } from './watchers/conflict-watcher';
import { ConflictSidebar, CONFLICT_SIDEBAR_VIEW_TYPE } from './views/conflict-sidebar';
import { MergeView, MERGE_VIEW_TYPE } from './views/merge-view';
import { loadWasmModule, isWasmLoaded } from './wasm/loader';

export default class SyncsidianPlugin extends Plugin {
  settings: SyncsidianSettings = DEFAULT_SETTINGS;
  conflictWatcher: ConflictWatcher | null = null;
  private wasmLoaded = false;

  async onload(): Promise<void> {
    console.log('Loading Syncsidian plugin');

    // Load settings
    await this.loadSettings();

    // Initialize WASM module
    try {
      await loadWasmModule();
      this.wasmLoaded = true;
      if (this.settings.debugMode) {
        console.log('Syncsidian: WASM module loaded');
      }
    } catch (error) {
      console.error('Syncsidian: Failed to load WASM module', error);
      new Notice('Syncsidian: Failed to load core module. Some features may not work.');
    }

    // Register views
    this.registerView(CONFLICT_SIDEBAR_VIEW_TYPE, (leaf) => new ConflictSidebar(leaf, this));

    this.registerView(MERGE_VIEW_TYPE, (leaf) => new MergeView(leaf, this) as any);

    // Initialize conflict watcher
    this.conflictWatcher = new ConflictWatcher(this);

    // Add ribbon icon
    this.addRibbonIcon('git-merge', 'Syncsidian: Show conflicts', () => {
      this.activateSidebar();
    });

    // Add commands
    this.addCommand({
      id: 'show-conflicts',
      name: 'Show all conflicts',
      callback: () => this.activateSidebar(),
    });

    this.addCommand({
      id: 'scan-conflicts',
      name: 'Scan for conflicts now',
      callback: () => this.scanForConflicts(),
    });

    this.addCommand({
      id: 'resolve-current-file',
      name: 'Resolve conflict for current file',
      checkCallback: (checking) => {
        const activeFile = this.app.workspace.getActiveFile();
        if (!activeFile) return false;

        // Check if current file has conflicts
        const conflicts = this.conflictWatcher?.getConflictsForFile(activeFile.path);
        if (!conflicts || conflicts.conflicts.length === 0) return false;

        if (!checking) {
          this.openMergeView(conflicts);
        }
        return true;
      },
    });

    // Add settings tab
    this.addSettingTab(new SyncsidianSettingTab(this.app, this));

    // Initialize when layout is ready
    this.app.workspace.onLayoutReady(async () => {
      // Start conflict watcher
      await this.conflictWatcher?.initialize();

      // Show sidebar if configured
      if (this.settings.showSidebarOnStartup) {
        this.activateSidebar();
      }

      // Subscribe to conflict events
      this.conflictWatcher?.on('conflict-added', (group: ConflictGroup) => {
        if (this.settings.notifyOnNewConflict) {
          new Notice(`Syncsidian: New conflict detected for ${group.originalPath}`);
        }
        this.updateSidebar();
      });

      this.conflictWatcher?.on('conflict-removed', () => {
        this.updateSidebar();
      });
    });

    if (this.settings.debugMode) {
      console.log('Syncsidian plugin loaded');
    }
  }

  onunload(): void {
    console.log('Unloading Syncsidian plugin');
    this.conflictWatcher?.destroy();
  }

  async loadSettings(): Promise<void> {
    this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
  }

  /** Activate or focus the conflict sidebar */
  async activateSidebar(): Promise<void> {
    const { workspace } = this.app;

    let leaf = workspace.getLeavesOfType(CONFLICT_SIDEBAR_VIEW_TYPE)[0];

    if (!leaf) {
      const rightLeaf = workspace.getRightLeaf(false);
      if (rightLeaf) {
        leaf = rightLeaf;
        await leaf.setViewState({
          type: CONFLICT_SIDEBAR_VIEW_TYPE,
          active: true,
        });
      }
    }

    if (leaf) {
      workspace.revealLeaf(leaf);
    }
  }

  /** Update the conflict sidebar view */
  updateSidebar(): void {
    const leaves = this.app.workspace.getLeavesOfType(CONFLICT_SIDEBAR_VIEW_TYPE);
    for (const leaf of leaves) {
      const view = leaf.view as ConflictSidebar;
      view.refresh();
    }
  }

  /** Scan the vault for conflicts */
  async scanForConflicts(): Promise<void> {
    if (!this.conflictWatcher) return;

    new Notice('Syncsidian: Scanning for conflicts...');
    await this.conflictWatcher.scanVault();
    const count = this.conflictWatcher.getConflictCount();
    new Notice(`Syncsidian: Found ${count} file(s) with conflicts`);
  }

  /** Open the merge view for a conflict group */
  async openMergeView(conflictGroup: ConflictGroup): Promise<void> {
    const { workspace } = this.app;

    // Create a new leaf in the main area
    const leaf = workspace.getLeaf('tab');

    await leaf.setViewState({
      type: MERGE_VIEW_TYPE,
      active: true,
      state: {
        originalPath: conflictGroup.originalPath,
      },
    });

    // Get the view and set the conflict group
    const view = leaf.view as unknown as MergeView;
    await view.setConflictGroup(conflictGroup);

    workspace.revealLeaf(leaf);
  }

  /** Check if WASM module is loaded */
  isWasmReady(): boolean {
    return this.wasmLoaded && isWasmLoaded();
  }

  /** Get all current conflicts */
  getConflicts(): Map<string, ConflictGroup> {
    return this.conflictWatcher?.getAllConflicts() ?? new Map();
  }
}
