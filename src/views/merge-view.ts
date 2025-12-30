/**
 * Merge View
 *
 * The main view for resolving Syncthing conflicts.
 * Supports three view modes:
 * - Simple: Side-by-side with accept/reject buttons (for non-technical users)
 * - Unified: Inline diff with per-conflict controls
 * - Three-Panel: Full 3-way merge view (for power users)
 */

import { ItemView, WorkspaceLeaf, Notice, setIcon, TFile } from 'obsidian';
import type SyncsidianPlugin from '../main';
import type { ConflictGroup, ViewMode, DiffResult, MergeResult } from '../types';
import {
  threeWayMerge,
  twoWayMerge,
  diffLines,
  resolveConflicts,
  hasConflictMarkers,
} from '../wasm/merge-engine';

export const MERGE_VIEW_TYPE = 'syncsidian-merge-view';

interface MergeViewState {
  originalPath?: string;
  [key: string]: unknown;
}

export class MergeView extends ItemView {
  private plugin: SyncsidianPlugin;
  private conflictGroup: ConflictGroup | null = null;
  private viewMode: ViewMode;
  private mergeResult: MergeResult | null = null;
  private editedContent: string = '';

  constructor(leaf: WorkspaceLeaf, plugin: SyncsidianPlugin) {
    super(leaf);
    this.plugin = plugin;
    this.viewMode = plugin.settings.defaultViewMode;
  }

  getViewType(): string {
    return MERGE_VIEW_TYPE;
  }

  getDisplayText(): string {
    if (this.conflictGroup) {
      const filename = this.conflictGroup.originalPath.split('/').pop();
      return `Merge: ${filename}`;
    }
    return 'Merge Conflicts';
  }

  getIcon(): string {
    return 'git-merge';
  }

  getState(): MergeViewState {
    return {
      originalPath: this.conflictGroup?.originalPath,
    };
  }

  async setState(state: MergeViewState, result: any): Promise<void> {
    if (state.originalPath) {
      const conflicts = this.plugin.getConflicts();
      const group = conflicts.get(state.originalPath);
      if (group) {
        await this.setConflictGroup(group);
      }
    }
    await super.setState(state, result);
  }

  async onOpen(): Promise<void> {
    await this.render();
  }

  async onClose(): Promise<void> {
    // Cleanup
  }

  /** Set the conflict group to display */
  async setConflictGroup(group: ConflictGroup): Promise<void> {
    this.conflictGroup = group;

    // Load conflict file content
    if (group.conflicts.length > 0) {
      const conflictPath = group.conflicts[0].conflictPath;
      const file = this.plugin.app.vault.getAbstractFileByPath(conflictPath);
      if (file instanceof TFile) {
        const conflictContent = await this.plugin.app.vault.read(file);

        // Perform merge
        if (group.baseContent) {
          this.mergeResult = threeWayMerge(
            group.baseContent,
            group.originalContent || '',
            conflictContent
          );
        } else {
          this.mergeResult = twoWayMerge(group.originalContent || '', conflictContent);
        }

        this.editedContent = this.mergeResult.mergedContent;
      }
    }

    await this.render();
  }

  /** Render the view based on current mode */
  private async render(): Promise<void> {
    const container = this.containerEl.children[1] as HTMLElement;
    container.empty();
    container.addClass('syncsidian-merge-view');

    if (!this.conflictGroup) {
      this.renderNoConflict(container);
      return;
    }

    // Toolbar
    this.renderToolbar(container);

    // Main content based on view mode
    const content = container.createDiv({ cls: 'syncsidian-merge-content' });

    switch (this.viewMode) {
      case 'simple':
        await this.renderSimpleView(content);
        break;
      case 'unified':
        await this.renderUnifiedView(content);
        break;
      case 'three-panel':
        await this.renderThreePanelView(content);
        break;
    }

    // Action buttons
    this.renderActionButtons(container);
  }

  /** Render toolbar with mode toggle and info */
  private renderToolbar(container: HTMLElement): void {
    const toolbar = container.createDiv({ cls: 'syncsidian-toolbar' });

    // File info
    const fileInfo = toolbar.createDiv({ cls: 'syncsidian-file-info' });
    const filename = this.conflictGroup!.originalPath.split('/').pop();
    fileInfo.createSpan({ cls: 'syncsidian-filename', text: filename });

    if (this.mergeResult?.isTwoWay) {
      fileInfo.createSpan({
        cls: 'syncsidian-merge-type',
        text: '2-way merge (no base found)',
      });
    }

    if (this.mergeResult?.hasConflicts) {
      fileInfo.createSpan({
        cls: 'syncsidian-conflict-count',
        text: `${this.mergeResult.conflictCount} conflict(s)`,
      });
    }

    // Mode toggle
    const modeToggle = toolbar.createDiv({ cls: 'syncsidian-mode-toggle' });

    const modes: { mode: ViewMode; label: string; icon: string }[] = [
      { mode: 'simple', label: 'Simple', icon: 'layout' },
      { mode: 'unified', label: 'Unified', icon: 'list' },
      { mode: 'three-panel', label: '3-Way', icon: 'columns' },
    ];

    for (const { mode, label, icon } of modes) {
      const btn = modeToggle.createEl('button', {
        cls: `syncsidian-mode-btn ${this.viewMode === mode ? 'active' : ''}`,
        attr: { 'aria-label': label },
      });
      setIcon(btn, icon);
      btn.createSpan({ text: label });
      btn.onclick = () => this.setViewMode(mode);
    }
  }

  /** Render simple view for non-technical users */
  private async renderSimpleView(container: HTMLElement): Promise<void> {
    const simpleView = container.createDiv({ cls: 'syncsidian-simple-view' });

    // Two-column layout
    const columns = simpleView.createDiv({ cls: 'syncsidian-columns' });

    // Local version column
    const localColumn = columns.createDiv({ cls: 'syncsidian-column syncsidian-local' });
    localColumn.createEl('h5', { text: 'Your Version' });
    localColumn.createEl('p', {
      cls: 'syncsidian-column-desc',
      text: 'The current file in your vault',
    });

    const localPreview = localColumn.createDiv({ cls: 'syncsidian-preview' });
    localPreview.createEl('pre', {
      text: this.conflictGroup?.originalContent || '(empty)',
      cls: 'syncsidian-code-preview',
    });

    const acceptLocalBtn = localColumn.createEl('button', {
      cls: 'syncsidian-accept-btn syncsidian-accept-local',
      text: 'Keep Your Version',
    });
    acceptLocalBtn.onclick = () => this.acceptLocal();

    // Remote version column
    const remoteColumn = columns.createDiv({ cls: 'syncsidian-column syncsidian-remote' });
    remoteColumn.createEl('h5', { text: 'Synced Version' });
    remoteColumn.createEl('p', {
      cls: 'syncsidian-column-desc',
      text: 'The conflicting version from another device',
    });

    // Load remote content
    let remoteContent = '';
    if (this.conflictGroup?.conflicts[0]) {
      const conflictPath = this.conflictGroup.conflicts[0].conflictPath;
      const file = this.plugin.app.vault.getAbstractFileByPath(conflictPath);
      if (file instanceof TFile) {
        remoteContent = await this.plugin.app.vault.read(file);
      }
    }

    const remotePreview = remoteColumn.createDiv({ cls: 'syncsidian-preview' });
    remotePreview.createEl('pre', {
      text: remoteContent || '(empty)',
      cls: 'syncsidian-code-preview',
    });

    const acceptRemoteBtn = remoteColumn.createEl('button', {
      cls: 'syncsidian-accept-btn syncsidian-accept-remote',
      text: 'Keep Synced Version',
    });
    acceptRemoteBtn.onclick = () => this.acceptRemote();

    // Divider with "or"
    const divider = simpleView.createDiv({ cls: 'syncsidian-divider' });
    divider.createSpan({ text: 'or' });

    // Edit manually option
    const editOption = simpleView.createDiv({ cls: 'syncsidian-edit-option' });
    const editBtn = editOption.createEl('button', {
      cls: 'syncsidian-edit-btn',
      text: 'Edit Manually',
    });
    editBtn.onclick = () => this.setViewMode('unified');
    editOption.createEl('p', {
      cls: 'syncsidian-edit-desc',
      text: 'Combine changes from both versions yourself',
    });
  }

  /** Render unified diff view */
  private async renderUnifiedView(container: HTMLElement): Promise<void> {
    const unifiedView = container.createDiv({ cls: 'syncsidian-unified-view' });

    // Get diff
    let remoteContent = '';
    if (this.conflictGroup?.conflicts[0]) {
      const conflictPath = this.conflictGroup.conflicts[0].conflictPath;
      const file = this.plugin.app.vault.getAbstractFileByPath(conflictPath);
      if (file instanceof TFile) {
        remoteContent = await this.plugin.app.vault.read(file);
      }
    }

    const localContent = this.conflictGroup?.originalContent || '';
    const diff = diffLines(localContent, remoteContent);

    // Diff view
    const diffContainer = unifiedView.createDiv({ cls: 'syncsidian-diff-container' });

    let lineNum = 1;
    for (const change of diff.changes) {
      const lineDiv = diffContainer.createDiv({
        cls: `syncsidian-diff-line syncsidian-diff-${change.tag}`,
      });

      // Line number
      const lineNumSpan = lineDiv.createSpan({ cls: 'syncsidian-line-num' });
      if (change.tag === 'equal' || change.tag === 'delete') {
        lineNumSpan.setText(String(lineNum++));
      } else {
        lineNumSpan.setText('+');
      }

      // Change indicator
      const indicator = lineDiv.createSpan({ cls: 'syncsidian-change-indicator' });
      if (change.tag === 'insert') {
        indicator.setText('+');
      } else if (change.tag === 'delete') {
        indicator.setText('-');
      } else {
        indicator.setText(' ');
      }

      // Content
      lineDiv.createSpan({
        cls: 'syncsidian-line-content',
        text: change.value.replace(/\n$/, ''),
      });
    }

    // Stats
    const stats = unifiedView.createDiv({ cls: 'syncsidian-diff-stats' });
    stats.createSpan({
      cls: 'syncsidian-insertions',
      text: `+${diff.insertions}`,
    });
    stats.createSpan({
      cls: 'syncsidian-deletions',
      text: `-${diff.deletions}`,
    });

    // Editor for result
    if (this.mergeResult?.hasConflicts) {
      const editorSection = unifiedView.createDiv({ cls: 'syncsidian-editor-section' });
      editorSection.createEl('h5', { text: 'Merged Result (edit to resolve conflicts)' });

      const editor = editorSection.createEl('textarea', {
        cls: 'syncsidian-merge-editor',
        attr: { rows: '15' },
      });
      editor.value = this.editedContent;
      editor.oninput = () => {
        this.editedContent = editor.value;
      };

      // Highlight conflict markers
      if (hasConflictMarkers(this.editedContent)) {
        editorSection.createDiv({
          cls: 'syncsidian-conflict-warning',
          text: 'Content still contains conflict markers. Please resolve all conflicts before saving.',
        });
      }
    }
  }

  /** Render three-panel view for power users */
  private async renderThreePanelView(container: HTMLElement): Promise<void> {
    const threePanelView = container.createDiv({ cls: 'syncsidian-three-panel-view' });

    // Load content
    let remoteContent = '';
    if (this.conflictGroup?.conflicts[0]) {
      const conflictPath = this.conflictGroup.conflicts[0].conflictPath;
      const file = this.plugin.app.vault.getAbstractFileByPath(conflictPath);
      if (file instanceof TFile) {
        remoteContent = await this.plugin.app.vault.read(file);
      }
    }

    const localContent = this.conflictGroup?.originalContent || '';
    const baseContent = this.conflictGroup?.baseContent || '';

    // Three panels row
    const panelsRow = threePanelView.createDiv({ cls: 'syncsidian-panels-row' });

    // Base panel
    const basePanel = panelsRow.createDiv({ cls: 'syncsidian-panel syncsidian-base-panel' });
    basePanel.createEl('h5', { text: 'Base (Common Ancestor)' });
    if (baseContent) {
      basePanel.createEl('pre', { cls: 'syncsidian-panel-content', text: baseContent });
    } else {
      basePanel.createDiv({
        cls: 'syncsidian-no-base',
        text: 'No base version available (.stversions not found)',
      });
    }

    // Local panel
    const localPanel = panelsRow.createDiv({ cls: 'syncsidian-panel syncsidian-local-panel' });
    localPanel.createEl('h5', { text: 'Local (Your Version)' });
    localPanel.createEl('pre', { cls: 'syncsidian-panel-content', text: localContent || '(empty)' });

    // Remote panel
    const remotePanel = panelsRow.createDiv({ cls: 'syncsidian-panel syncsidian-remote-panel' });
    remotePanel.createEl('h5', { text: 'Remote (Synced Version)' });
    remotePanel.createEl('pre', {
      cls: 'syncsidian-panel-content',
      text: remoteContent || '(empty)',
    });

    // Result section
    const resultSection = threePanelView.createDiv({ cls: 'syncsidian-result-section' });
    resultSection.createEl('h5', { text: 'Merged Result' });

    const editor = resultSection.createEl('textarea', {
      cls: 'syncsidian-merge-editor',
      attr: { rows: '15' },
    });
    editor.value = this.editedContent;
    editor.oninput = () => {
      this.editedContent = editor.value;
    };

    // Quick resolve buttons for conflicts
    if (this.mergeResult?.hasConflicts) {
      const quickResolve = resultSection.createDiv({ cls: 'syncsidian-quick-resolve' });

      const resolveLocalBtn = quickResolve.createEl('button', {
        cls: 'syncsidian-resolve-btn',
        text: 'Resolve All: Keep Local',
      });
      resolveLocalBtn.onclick = () => {
        this.editedContent = resolveConflicts(this.editedContent, 'local');
        editor.value = this.editedContent;
      };

      const resolveRemoteBtn = quickResolve.createEl('button', {
        cls: 'syncsidian-resolve-btn',
        text: 'Resolve All: Keep Remote',
      });
      resolveRemoteBtn.onclick = () => {
        this.editedContent = resolveConflicts(this.editedContent, 'remote');
        editor.value = this.editedContent;
      };
    }

    // Status
    if (hasConflictMarkers(this.editedContent)) {
      resultSection.createDiv({
        cls: 'syncsidian-conflict-warning',
        text: 'Unresolved conflict markers detected',
      });
    } else {
      resultSection.createDiv({
        cls: 'syncsidian-ready-to-save',
        text: 'Ready to save',
      });
    }
  }

  /** Render action buttons at the bottom */
  private renderActionButtons(container: HTMLElement): void {
    const actions = container.createDiv({ cls: 'syncsidian-actions' });

    const cancelBtn = actions.createEl('button', {
      cls: 'syncsidian-cancel-btn',
      text: 'Cancel',
    });
    cancelBtn.onclick = () => this.close();

    const saveBtn = actions.createEl('button', {
      cls: 'syncsidian-save-btn mod-cta',
      text: 'Save & Resolve',
    });
    saveBtn.onclick = () => this.saveAndResolve();
  }

  /** Render when no conflict is loaded */
  private renderNoConflict(container: HTMLElement): void {
    const empty = container.createDiv({ cls: 'syncsidian-no-conflict' });
    empty.createEl('p', { text: 'No conflict selected' });
    empty.createEl('p', {
      cls: 'syncsidian-hint',
      text: 'Select a conflict from the sidebar to resolve it',
    });
  }

  /** Change the view mode */
  private setViewMode(mode: ViewMode): void {
    this.viewMode = mode;
    this.render();
  }

  /** Accept local version */
  private async acceptLocal(): Promise<void> {
    if (!this.conflictGroup) return;

    // Delete conflict files
    for (const conflict of this.conflictGroup.conflicts) {
      const file = this.plugin.app.vault.getAbstractFileByPath(conflict.conflictPath);
      if (file) {
        await this.plugin.app.vault.delete(file);
      }
    }

    new Notice('Kept your version, deleted conflict files');
    this.leaf.detach();
  }

  /** Accept remote version */
  private async acceptRemote(): Promise<void> {
    if (!this.conflictGroup || this.conflictGroup.conflicts.length === 0) return;

    // Read remote content
    const conflictPath = this.conflictGroup.conflicts[0].conflictPath;
    const conflictFile = this.plugin.app.vault.getAbstractFileByPath(conflictPath);
    if (!(conflictFile instanceof TFile)) return;

    const remoteContent = await this.plugin.app.vault.read(conflictFile);

    // Write to original file
    const originalFile = this.plugin.app.vault.getAbstractFileByPath(
      this.conflictGroup.originalPath
    );
    if (originalFile instanceof TFile) {
      await this.plugin.app.vault.modify(originalFile, remoteContent);
    }

    // Delete all conflict files
    for (const conflict of this.conflictGroup.conflicts) {
      const file = this.plugin.app.vault.getAbstractFileByPath(conflict.conflictPath);
      if (file) {
        await this.plugin.app.vault.delete(file);
      }
    }

    new Notice('Replaced with synced version');
    this.leaf.detach();
  }

  /** Save merged content and delete conflict files */
  private async saveAndResolve(): Promise<void> {
    if (!this.conflictGroup) return;

    // Check for unresolved conflicts
    if (hasConflictMarkers(this.editedContent)) {
      new Notice('Please resolve all conflict markers before saving');
      return;
    }

    // Write merged content to original file
    const originalFile = this.plugin.app.vault.getAbstractFileByPath(
      this.conflictGroup.originalPath
    );
    if (originalFile instanceof TFile) {
      await this.plugin.app.vault.modify(originalFile, this.editedContent);
    }

    // Delete all conflict files
    for (const conflict of this.conflictGroup.conflicts) {
      const file = this.plugin.app.vault.getAbstractFileByPath(conflict.conflictPath);
      if (file) {
        await this.plugin.app.vault.delete(file);
      }
    }

    new Notice('Conflict resolved successfully');
    this.leaf.detach();
  }

  /** Close the view */
  private close(): void {
    this.leaf.detach();
  }
}
