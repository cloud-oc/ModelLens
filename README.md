# ModelLens

> **ModelLens** 是原 Electron 项目 [ModelNest](https://github.com/Runarry/ModelNest) 的正式继任者（Successor）。基于 **Tauri 2 + Rust + React 19 + Tailwind CSS v4** 全新重构，体积极致轻量、原生跨平台（Windows / macOS / Linux），并新增纯净版 CivitAI 与 HuggingFace 模型探索下载功能。

**ModelLens** 是一款现代化、极简风格的生成式 AI 模型（Stable Diffusion、Flux、LoRA 等）桌面管理与浏览工具。

## 核心特性

- **多数据源管理**：同时支持本地文件系统与 WebDAV 远程模型库，支持连接测试与只读保护模式。
- **极简现代化界面**：左侧数据源与目录树、顶部快捷搜索（`Ctrl+K`）与多维筛选（模型类型、基础模型）、卡片/列表双视图切换、右侧滑出式详情与编辑抽屉。
- **元数据浏览与编辑**：自动关联同名预览图（支持同级目录及 `preview`/`images`/`covers` 等常见子目录）与 `.json` 元数据文件；非只读数据源支持在线编辑并写回。
- **一键复制触发词**：卡片悬停、列表行与详情抽屉均支持一键复制触发词。
- **Civitai 信息同步**：基于本地文件流式 SHA-256 哈希自动查询 Civitai API，支持单模型同步及目录级批量同步（带实时进度、暂停/继续/取消）。
- **高性能缓存**：Rust 原生 SQLite 元数据缓存 + 磁盘/内存图片缓存。
- **主题与多语言**：支持浅色 / 深色 / 跟随系统主题，以及简体中文 / English 界面切换。

## 开发与构建

### 环境要求
- Node.js >= 20 & pnpm
- Rust & Cargo (stable)
- **Windows**：Microsoft C++ Build Tools & WebView2（Windows 10/11 默认内置）
- **macOS**：Xcode Command Line Tools（`xcode-select --install`）
- **Linux (Ubuntu/Debian)**：
  ```bash
  sudo apt update
  sudo apt install -y libwebkit2gtk-4.1-dev build-essential curl wget file libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev
  ```

### 跨平台打包
- 项目已配置 GitHub Actions 跨平台构建工作流（[build.yml](.github/workflows/build.yml)），推送 `v*` 标签或手动触发即可自动构建 **Windows (`.msi`/`.exe`)**、**macOS Apple Silicon & Intel (`.dmg`)** 与 **Linux (`.deb`/`.AppImage`)** 安装包。

### 常用命令

```bash
# 安装前端依赖
pnpm install

# 启动 Tauri 2 开发模式
pnpm tauri:dev

# 仅构建前端
pnpm build

# 打包桌面发行版
pnpm tauri:build
```

## 许可

[MIT License](LICENSE)
