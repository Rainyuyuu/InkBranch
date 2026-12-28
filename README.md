# InkBranch (墨枝)

**InkBranch** is a visual long-form novel outliner, scene canvas, global inspiration box, and pure-JS multi-branch story diffing workbench built for Obsidian on both **desktop and mobile** (`isDesktopOnly: false`).

**墨枝 (InkBranch)** 是一款面向长篇小说创作者的 Obsidian 跨端大纲工作台，融合了场景画布、全局灵感库、角色关系图谱、世界观设定集、伏笔坑位追踪、分屏正文联动以及**纯 JS 跨端多分支剧情线演进系统**（桌面端与手机端通用，天然兼容坚果云 / Remotely Save / Obsidian Sync）。

---

## Key Features / 核心功能

- **Scene-Centric Matrix & Freeform Canvas (场景线与自由画布)**
  - Organize scenes on customizable axes (e.g., Volume / Arc × POV / Storyline / Location) or freely arrange and link scene cards on a zoomable, pannable canvas with grouping frames.
  - One-click **What-If Fork** from any scene to explore alternative story arcs without losing your main outline.
- **Chapter Assembly & Split-Pane Prose Writing (章节编排与分屏写正文)**
  - Compose chapters from scenes, track word targets, copy clean writing briefs, and click **分屏写正文 (Write in Split Pane)** to create or open the linked Markdown manuscript right beside your outline inside Obsidian.
- **Global Inspiration & Materials Library (跨作品灵感素材库)**
  - Capture quick inspiration snippets alongside structured reference materials (dedicated materials folder, external image URLs, drag-and-drop images & Obsidian Vault notes, orphan media cleanup, visual moodboards, and one-click adoption with image carry-over).
- **Characters, Relationships, Worldbuilding & Foreshadowing (角色、设定与伏笔追踪)**
  - Touch & pinch-zoom interactive character relationship graph, wiki-linkable worldbuilding codex (`[[Entry]]`), foreshadowing recovery rate tracking, and one-click Story Bible & Pre-Writing Checklist Markdown export.
- **Pure-JS Multi-Branch Story Versioning & Diffing (纯 JS 类 Git 剧情分支与语义对比)**
  - Visual commit DAG, instant branch switching, structured semantic diff across branches, side-by-side notes (备注), and lossless 3-way selective merge.
  - Stores immutable JSON snapshots under `<Vault>/InkBranch/<Book>/commits/<hash>.json` instead of a `.git/` directory—safe for mobile and third-party sync plugins (Nutstore Sync, Remotely Save, iCloud, Obsidian Sync).
- **Native Theme Harmony & Bilingual UI (自动适配主题与中英双语)**
  - Inherits your active Obsidian theme, fonts, radii, and light/dark mode automatically with strict CSS scoping (`.inkbranch-obsidian-root`), plus automatic/manual Chinese & English UI switching.

---

## Vault Storage & Privacy / 数据存储与隐私说明

All data is stored **100% locally inside your Obsidian Vault** as readable JSON and Markdown files:

```text
<Vault>/
├── InkBranch/
│   ├── inspirations/          # Global inspiration items & attached clips
│   ├── materials/             # Dedicated folder for reference material images (configurable)
│   └── <Book Title>/
│       ├── meta.json          # Branches, commit DAG metadata & notes
│       ├── working.json       # Current editable outline state
│       ├── commits/<hash>.json # Immutable commit snapshots (sync-friendly)
│       ├── assets/            # Book-scoped images
│       └── OUTLINE.md         # Human-readable exported Markdown outline
```

- **Zero telemetry, zero ads, zero external network requests.**
- **Zero Node.js or Electron runtime dependencies** (`isDesktopOnly: false`), ensuring full compatibility with Windows, macOS, Linux, iOS, and Android.

---

## Installation / 安装方式

### From Obsidian Community Plugins
1. Open **Settings → Community plugins → Browse**.
2. Search for **InkBranch** and click **Install**, then **Enable**.

### Via BRAT (Beta / Early Access)
1. Install the **BRAT** community plugin.
2. Add this GitHub repository URL in BRAT settings to install and receive automatic updates.

### Manual Installation
1. Download `manifest.json`, `main.js`, and `styles.css` from the latest GitHub Release.
2. Place them into `<Vault>/.obsidian/plugins/inkbranch/`.
3. Reload Obsidian and enable **InkBranch** under **Settings → Community plugins**.

---

## Development & Build / 本地开发与打包

```bash
npm install
npm test                  # Run unit tests (VaultMiniGit, semanticMerge, diff, backup)
npm run build:obsidian    # Build main.js, styles.css, manifest.json -> release/obsidian-inkbranch/
npm run check:obsidian    # Run Obsidian Community Plugin store compliance audit
```

## Credits

Built with [Google Antigravity](https://antigravity.google).

## License

Released under the [MIT License](LICENSE).
