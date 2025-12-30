# Syncsidian

An Obsidian plugin for resolving Syncthing conflicts with git-style merge visualization.

## Overview

Syncsidian automatically detects Syncthing conflict files in your Obsidian vault and provides an intuitive interface to resolve them. Instead of manually comparing conflicted files, you get a visual merge interface with three different view modes to suit your experience level.

## Features

### 🔍 **Automatic Conflict Detection**
- Scans your vault for Syncthing conflict files (`.sync-conflict-*`)
- Real-time monitoring with configurable scan intervals
- Smart filtering to ignore system folders (`.obsidian`, `.git`, etc.)

### 🎯 **Multiple View Modes**
- **Simple**: Side-by-side comparison for easy visual merging
- **Unified**: Inline diff view showing changes in context
- **3-Way**: Advanced merge view with base, local, and remote versions

### ⚡ **Intelligent Merging**
- Powered by a Rust/WASM core for fast diff and merge algorithms
- Auto-merge whitespace-only conflicts
- Git-style conflict markers for manual resolution
- Integration with Syncthing's `.stversions` folder for base versions

### 🎨 **Seamless Integration**
- Dedicated sidebar showing all conflicts at a glance
- Ribbon icon for quick access
- Command palette integration
- Configurable notifications for new conflicts

## Installation

### From Obsidian Community Plugins
1. Open Obsidian Settings
2. Go to Community Plugins and disable Safe Mode
3. Browse and search for "Syncsidian"
4. Install and enable the plugin

### Manual Installation
1. Download the latest release from GitHub
2. Extract to your vault's `.obsidian/plugins/syncsidian/` folder
3. Enable the plugin in Obsidian settings

## Quick Start

1. **Enable the plugin** - Syncsidian will automatically start scanning for conflicts
2. **View conflicts** - Click the merge icon in the ribbon or use `Ctrl+P` → "Syncsidian: Show all conflicts"
3. **Resolve conflicts** - Click on any conflict in the sidebar to open the merge view
4. **Choose your resolution** - Use the visual interface to select which changes to keep
5. **Save and clean up** - Apply your merge and delete the conflict files

## Usage

### Conflict Detection

Syncsidian automatically detects files with Syncthing's conflict naming pattern:
```
filename.sync-conflict-20241229-143022-ABCDEFG.md
```

These appear in the sidebar grouped by their original file, showing:
- Number of conflicts per file
- Timestamp of each conflict
- Device ID that created the conflict

### Merge Views

#### Simple View (Recommended)
Perfect for most users - shows a clean side-by-side comparison where you can:
- See exactly what changed between versions
- Click to accept changes from either side
- Edit the result directly

#### Unified View
Shows changes inline with context, similar to GitHub's diff view:
- Green lines for additions
- Red lines for deletions
- Unchanged lines for context

#### 3-Way View (Advanced)
For complex conflicts, shows three panels:
- **Base**: Original version (from `.stversions` or git)
- **Local**: Your current version
- **Remote**: The conflicting version

### Commands

| Command | Description |
|---------|-------------|
| `Syncsidian: Show all conflicts` | Open the conflict sidebar |
| `Syncsidian: Scan for conflicts now` | Manually trigger a vault scan |
| `Syncsidian: Resolve conflict for current file` | Open merge view for the active file |

## Configuration

Access settings via `Settings → Community Plugins → Syncsidian`

### User Experience
- **Default view mode**: Choose your preferred merge interface
- **Show sidebar on startup**: Auto-open conflicts when Obsidian starts
- **Notify on new conflicts**: Get notified when conflicts are detected

### Conflict Detection
- **Auto scan**: Enable periodic scanning (recommended)
- **Scan interval**: How often to check for new conflicts (10-300 seconds)
- **Ignored folders**: Folders to exclude from scanning

### Integration
- **.stversions path**: Location of Syncthing's version history
- **Use Git history**: Experimental git integration for base versions

### Advanced
- **Auto-merge whitespace**: Automatically resolve whitespace-only conflicts
- **Debug mode**: Enable extra logging for troubleshooting

## How It Works

1. **Detection**: Syncsidian scans your vault for files matching Syncthing's conflict pattern
2. **Parsing**: The Rust core extracts metadata (timestamp, device ID) from filenames
3. **Analysis**: Files are grouped by their original name and analyzed for differences
4. **Visualization**: The merge interface shows conflicts using CodeMirror's merge view
5. **Resolution**: You choose which changes to keep and save the resolved version

## Technical Details

### Architecture
- **Frontend**: TypeScript plugin for Obsidian using CodeMirror 6
- **Core**: Rust/WASM module for high-performance diff and merge algorithms
- **Build**: ESBuild for TypeScript, wasm-pack for Rust compilation

### Dependencies
- `@codemirror/merge`: Advanced merge view components
- `similar`: Rust crate for text diffing algorithms
- `diffy`: Additional diff utilities

### Performance
The Rust core ensures fast processing even for large files:
- Efficient line-based diffing
- Minimal memory allocation
- WebAssembly for near-native performance

## Troubleshooting

### Plugin Won't Load
- Check that you have the latest Obsidian version (1.4.0+)
- Verify the plugin files are in the correct folder
- Enable debug mode in settings for detailed logs

### Conflicts Not Detected
- Ensure auto-scan is enabled in settings
- Check that conflict files follow Syncthing's naming pattern
- Verify folders aren't in the ignored list

### Merge View Issues
- Try refreshing the view or restarting Obsidian
- Check browser console for WASM loading errors
- Disable other plugins that might conflict with CodeMirror

## Contributing

We welcome contributions! Please see our [contributing guidelines](CONTRIBUTING.md) for details.

### Development Setup
```bash
# Clone the repository
git clone https://github.com/your-username/syncsidian.git
cd syncsidian

# Install dependencies
npm install

# Build WASM core
npm run build:wasm

# Start development
npm run dev
```

## License

MIT License - see [LICENSE](LICENSE) for details.

## Acknowledgments

- [Syncthing](https://syncthing.net/) for the excellent file synchronization
- [Obsidian](https://obsidian.md/) for the extensible note-taking platform
- [CodeMirror](https://codemirror.net/) for the powerful editor components