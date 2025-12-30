/**
 * Plugin settings management
 */

import { App, PluginSettingTab, Setting } from 'obsidian';
import type SyncsidianPlugin from './main';
import type { ViewMode } from './types';

/** Plugin settings interface */
export interface SyncsidianSettings {
  // Detection settings
  /** Automatically scan for conflicts on startup */
  autoScan: boolean;
  /** Interval between conflict scans (milliseconds) */
  scanInterval: number;
  /** Folders to exclude from scanning */
  ignoreFolders: string[];

  // Merge settings
  /** Default view mode for merge interface */
  defaultViewMode: ViewMode;
  /** Automatically resolve whitespace-only changes */
  autoMergeWhitespace: boolean;
  /** Use conflict markers in git style */
  conflictMarkerStyle: 'git' | 'simple';

  // Integration settings
  /** Path to Syncthing's .stversions folder */
  stversionsPath: string;
  /** Try to use git history for base version */
  useGitHistory: boolean;

  // UI settings
  /** Show conflict sidebar on startup */
  showSidebarOnStartup: boolean;
  /** Show notification when new conflict detected */
  notifyOnNewConflict: boolean;

  // Advanced settings
  /** Enable debug mode for extra logging */
  debugMode: boolean;
}

/** Default settings */
export const DEFAULT_SETTINGS: SyncsidianSettings = {
  autoScan: true,
  scanInterval: 30000, // 30 seconds
  ignoreFolders: ['.obsidian', '.git', '.stversions', '.trash'],

  defaultViewMode: 'simple',
  autoMergeWhitespace: true,
  conflictMarkerStyle: 'git',

  stversionsPath: '.stversions',
  useGitHistory: false,

  showSidebarOnStartup: true,
  notifyOnNewConflict: true,

  debugMode: false,
};

/** Settings tab for the plugin */
export class SyncsidianSettingTab extends PluginSettingTab {
  plugin: SyncsidianPlugin;

  constructor(app: App, plugin: SyncsidianPlugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();

    containerEl.createEl('h2', { text: 'Syncsidian Settings' });

    // User Experience Section
    containerEl.createEl('h3', { text: 'User Experience' });

    new Setting(containerEl)
      .setName('Default view mode')
      .setDesc('Choose the default merge view for your experience level')
      .addDropdown((dropdown) =>
        dropdown
          .addOption('simple', 'Simple (recommended for most users)')
          .addOption('unified', 'Unified (inline diff view)')
          .addOption('three-panel', '3-Way (power users)')
          .setValue(this.plugin.settings.defaultViewMode)
          .onChange(async (value) => {
            this.plugin.settings.defaultViewMode = value as ViewMode;
            await this.plugin.saveSettings();
          })
      );

    new Setting(containerEl)
      .setName('Show sidebar on startup')
      .setDesc('Automatically show the conflict sidebar when Obsidian starts')
      .addToggle((toggle) =>
        toggle.setValue(this.plugin.settings.showSidebarOnStartup).onChange(async (value) => {
          this.plugin.settings.showSidebarOnStartup = value;
          await this.plugin.saveSettings();
        })
      );

    new Setting(containerEl)
      .setName('Notify on new conflicts')
      .setDesc('Show a notification when a new Syncthing conflict is detected')
      .addToggle((toggle) =>
        toggle.setValue(this.plugin.settings.notifyOnNewConflict).onChange(async (value) => {
          this.plugin.settings.notifyOnNewConflict = value;
          await this.plugin.saveSettings();
        })
      );

    // Detection Section
    containerEl.createEl('h3', { text: 'Conflict Detection' });

    new Setting(containerEl)
      .setName('Auto scan')
      .setDesc('Automatically scan for conflicts periodically')
      .addToggle((toggle) =>
        toggle.setValue(this.plugin.settings.autoScan).onChange(async (value) => {
          this.plugin.settings.autoScan = value;
          await this.plugin.saveSettings();
        })
      );

    new Setting(containerEl)
      .setName('Scan interval')
      .setDesc('How often to scan for new conflicts (in seconds)')
      .addSlider((slider) =>
        slider
          .setLimits(10, 300, 10)
          .setValue(this.plugin.settings.scanInterval / 1000)
          .setDynamicTooltip()
          .onChange(async (value) => {
            this.plugin.settings.scanInterval = value * 1000;
            await this.plugin.saveSettings();
          })
      );

    new Setting(containerEl)
      .setName('Ignored folders')
      .setDesc('Folders to exclude from conflict scanning (comma-separated)')
      .addText((text) =>
        text
          .setPlaceholder('.obsidian, .git, .stversions')
          .setValue(this.plugin.settings.ignoreFolders.join(', '))
          .onChange(async (value) => {
            this.plugin.settings.ignoreFolders = value
              .split(',')
              .map((s) => s.trim())
              .filter((s) => s.length > 0);
            await this.plugin.saveSettings();
          })
      );

    // Integration Section
    containerEl.createEl('h3', { text: 'Integration' });

    new Setting(containerEl)
      .setName('.stversions path')
      .setDesc("Path to Syncthing's version history folder (relative to vault)")
      .addText((text) =>
        text
          .setPlaceholder('.stversions')
          .setValue(this.plugin.settings.stversionsPath)
          .onChange(async (value) => {
            this.plugin.settings.stversionsPath = value || '.stversions';
            await this.plugin.saveSettings();
          })
      );

    new Setting(containerEl)
      .setName('Use Git history')
      .setDesc('Try to find base version from Git history (experimental)')
      .addToggle((toggle) =>
        toggle.setValue(this.plugin.settings.useGitHistory).onChange(async (value) => {
          this.plugin.settings.useGitHistory = value;
          await this.plugin.saveSettings();
        })
      );

    // Merge Settings Section
    containerEl.createEl('h3', { text: 'Merge Behavior' });

    new Setting(containerEl)
      .setName('Auto-merge whitespace')
      .setDesc('Automatically resolve conflicts that only involve whitespace changes')
      .addToggle((toggle) =>
        toggle.setValue(this.plugin.settings.autoMergeWhitespace).onChange(async (value) => {
          this.plugin.settings.autoMergeWhitespace = value;
          await this.plugin.saveSettings();
        })
      );

    // Advanced Section
    containerEl.createEl('h3', { text: 'Advanced' });

    new Setting(containerEl)
      .setName('Debug mode')
      .setDesc('Enable extra logging for troubleshooting')
      .addToggle((toggle) =>
        toggle.setValue(this.plugin.settings.debugMode).onChange(async (value) => {
          this.plugin.settings.debugMode = value;
          await this.plugin.saveSettings();
        })
      );
  }
}
