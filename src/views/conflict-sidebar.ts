/**
 * Conflict Sidebar View
 *
 * Displays a list of all detected Syncthing conflicts
 * in the right sidebar panel.
 */

import { ItemView, WorkspaceLeaf, setIcon } from 'obsidian';
import type SyncsidianPlugin from '../main';
import type { ConflictGroup } from '../types';
import { formatConflictDate } from '../wasm/conflict-detector';

export const CONFLICT_SIDEBAR_VIEW_TYPE = 'syncsidian-conflict-sidebar';

export class ConflictSidebar extends ItemView {
  private plugin: SyncsidianPlugin;

  constructor(leaf: WorkspaceLeaf, plugin: SyncsidianPlugin) {
    super(leaf);
    this.plugin = plugin;
  }

  getViewType(): string {
    return CONFLICT_SIDEBAR_VIEW_TYPE;
  }

  getDisplayText(): string {
    return 'Syncthing Conflicts';
  }

  getIcon(): string {
    return 'alert-triangle';
  }

  async onOpen(): Promise<void> {
    await this.render();
  }

  async onClose(): Promise<void> {
    // Cleanup if needed
  }

  /** Refresh the sidebar contents */
  refresh(): void {
    this.render();
  }

  /** Render the sidebar contents */
  private async render(): Promise<void> {
    const container = this.containerEl.children[1];
    container.empty();
    container.addClass('syncsidian-sidebar');

    // Header
    const header = container.createDiv({ cls: 'syncsidian-sidebar-header' });
    const headerRow = header.createDiv({ cls: 'syncsidian-header-row' });

    const titleEl = headerRow.createEl('h4', { text: 'Syncthing Conflicts' });

    // Refresh button
    const refreshBtn = headerRow.createEl('button', {
      cls: 'syncsidian-refresh-btn clickable-icon',
      attr: { 'aria-label': 'Refresh' },
    });
    setIcon(refreshBtn, 'refresh-cw');
    refreshBtn.onclick = () => {
      this.plugin.scanForConflicts();
    };

    // Get conflicts
    const conflicts = this.plugin.getConflicts();

    // Count badge
    if (conflicts.size > 0) {
      titleEl.createSpan({
        cls: 'syncsidian-count-badge',
        text: String(conflicts.size),
      });
    }

    // Conflict list
    const listContainer = container.createDiv({ cls: 'syncsidian-conflict-list' });

    if (conflicts.size === 0) {
      this.renderEmptyState(listContainer);
    } else {
      for (const [, group] of conflicts) {
        this.renderConflictItem(listContainer, group);
      }
    }
  }

  /** Render empty state when no conflicts */
  private renderEmptyState(container: HTMLElement): void {
    const emptyState = container.createDiv({ cls: 'syncsidian-empty-state' });

    const iconDiv = emptyState.createDiv({ cls: 'syncsidian-empty-icon' });
    setIcon(iconDiv, 'check-circle');

    emptyState.createEl('p', {
      text: 'No conflicts detected',
      cls: 'syncsidian-empty-text',
    });

    emptyState.createEl('p', {
      text: 'Your vault is in sync!',
      cls: 'syncsidian-empty-subtext',
    });
  }

  /** Render a single conflict group item */
  private renderConflictItem(container: HTMLElement, group: ConflictGroup): void {
    const item = container.createDiv({ cls: 'syncsidian-conflict-item' });

    // File info row
    const fileInfo = item.createDiv({ cls: 'syncsidian-file-info' });

    // File icon
    const iconSpan = fileInfo.createSpan({ cls: 'syncsidian-file-icon' });
    setIcon(iconSpan, 'file-text');

    // File name
    const fileName = group.originalPath.split('/').pop() || group.originalPath;
    fileInfo.createSpan({
      cls: 'syncsidian-file-name',
      text: fileName,
    });

    // Conflict count badge (if multiple)
    if (group.conflicts.length > 1) {
      fileInfo.createSpan({
        cls: 'syncsidian-conflict-badge',
        text: String(group.conflicts.length),
        attr: { 'aria-label': `${group.conflicts.length} conflicts` },
      });
    }

    // File path (if in subfolder)
    const pathParts = group.originalPath.split('/');
    if (pathParts.length > 1) {
      const pathWithoutFile = pathParts.slice(0, -1).join('/');
      item.createDiv({
        cls: 'syncsidian-file-path',
        text: pathWithoutFile,
      });
    }

    // Conflict details
    const details = item.createDiv({ cls: 'syncsidian-conflict-details' });

    // Show timestamps for each conflict version
    for (const conflict of group.conflicts.slice(0, 3)) {
      const timestamp = details.createDiv({ cls: 'syncsidian-timestamp' });

      const deviceSpan = timestamp.createSpan({
        cls: 'syncsidian-device-id',
        text: conflict.deviceId,
      });
      deviceSpan.setAttribute('title', `Device: ${conflict.deviceId}`);

      timestamp.createSpan({
        cls: 'syncsidian-date',
        text: formatConflictDate(conflict),
      });
    }

    // Show "and X more" if there are more than 3 conflicts
    if (group.conflicts.length > 3) {
      details.createDiv({
        cls: 'syncsidian-more-conflicts',
        text: `+${group.conflicts.length - 3} more`,
      });
    }

    // Actions row
    const actions = item.createDiv({ cls: 'syncsidian-item-actions' });

    // Resolve button
    const resolveBtn = actions.createEl('button', {
      cls: 'syncsidian-action-btn syncsidian-resolve-btn',
      text: 'Resolve',
    });
    resolveBtn.onclick = (e) => {
      e.stopPropagation();
      this.plugin.openMergeView(group);
    };

    // Quick actions
    const quickActions = actions.createDiv({ cls: 'syncsidian-quick-actions' });

    // Accept local (keep current)
    const acceptLocalBtn = quickActions.createEl('button', {
      cls: 'syncsidian-quick-btn clickable-icon',
      attr: { 'aria-label': 'Keep current version (discard conflicts)' },
    });
    setIcon(acceptLocalBtn, 'check');
    acceptLocalBtn.onclick = (e) => {
      e.stopPropagation();
      this.acceptLocal(group);
    };

    // View conflict files
    const viewBtn = quickActions.createEl('button', {
      cls: 'syncsidian-quick-btn clickable-icon',
      attr: { 'aria-label': 'View conflict file' },
    });
    setIcon(viewBtn, 'eye');
    viewBtn.onclick = (e) => {
      e.stopPropagation();
      this.viewConflictFile(group);
    };

    // Click on item to open merge view
    item.onclick = () => {
      this.plugin.openMergeView(group);
    };
  }

  /** Accept local version and delete conflict files */
  private async acceptLocal(group: ConflictGroup): Promise<void> {
    const { vault } = this.plugin.app;

    // Delete all conflict files
    for (const conflict of group.conflicts) {
      const file = vault.getAbstractFileByPath(conflict.conflictPath);
      if (file) {
        await vault.delete(file);
      }
    }

    // Refresh sidebar
    this.refresh();
  }

  /** Open the first conflict file in the editor */
  private async viewConflictFile(group: ConflictGroup): Promise<void> {
    if (group.conflicts.length === 0) return;

    const conflictPath = group.conflicts[0].conflictPath;
    const file = this.plugin.app.vault.getAbstractFileByPath(conflictPath);

    if (file) {
      await this.plugin.app.workspace.getLeaf('tab').openFile(file as any);
    }
  }
}
