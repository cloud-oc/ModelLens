# ModelLens

基于 **Tauri 2 + Rust + React 19 + Tailwind CSS v4** 构建，体积极致轻量、原生跨平台（Windows / macOS / Linux），支持桌面运行与 Web 部署，并提供 CivitAI 与 HuggingFace 模型探索下载功能。

**ModelLens** 是一款现代化、极简风格的生成式 AI 模型（Stable Diffusion、Flux、LoRA 等）桌面管理与浏览工具。

[下载最新版本](https://github.com/cloud-oc/ModelLens/releases/latest)

## 核心特性

- **多数据源管理**：同时支持本地文件系统与 WebDAV 远程模型库，支持连接测试与只读保护模式。
- **极简现代化界面**：左侧数据源与目录树、顶部快捷搜索（`Ctrl+K`）与多维筛选（模型类型、基础模型）、卡片/列表双视图切换、右侧滑出式详情与编辑抽屉。
- **元数据浏览与编辑**：自动关联同名预览图（支持同级目录及 `preview`/`images`/`covers` 等常见子目录）与 `.json` 元数据文件；非只读数据源支持在线编辑并写回。
- **一键复制触发词**：卡片悬停、列表行与详情抽屉均支持一键复制触发词。
- **Civitai 信息同步**：基于本地文件流式 SHA-256 哈希自动查询 Civitai API，支持单模型同步及目录级批量同步（带实时进度、暂停/继续/取消）。
- **生成图片参数读取**：在工具箱中读取 Stable Diffusion PNG 内嵌的提示词、负向提示词与生成设置，并查看其他文本元数据。
- **Safetensors 模型信息**：详情面板展示模型架构、训练维度、高频标签，并可展开查看文件中的原始元数据。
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

### 跨平台构建与发布
- 推送 `v*` 标签会自动构建 **Windows (`.msi`/`.exe`)**、**macOS Apple Silicon & Intel (`.dmg`)** 与 **Linux (`.deb`/`.AppImage`)** 安装包，并将各平台产物附加到 GitHub Release。
- 也可以在 GitHub Actions 手动运行 `Cross-Platform Build`；填写已有的 `v*` 标签可构建并发布该 Release，留空则只构建产物。
- Web Docker 镜像在 `main` 与 `v*` 标签构建后推送至 `ghcr.io/cloud-oc/modellens`。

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

### Web 部署

ModelLens 可在浏览器中作为无桌面运行时的 Web 服务部署。Web 模式使用服务器本地文件系统、WebDAV 和已配置的数据源，不支持浏览器直接读取本机任意目录之外的文件。

```bash
# 开发模式：终端 1
MODEL_LENS_PORT=1421 pnpm web:server

# 开发模式：终端 2
pnpm dev
```

打开 `http://localhost:1420`。生产容器：

```bash
docker build -t modellens .
docker run -d --name modellens \
  -p 1420:1420 \
  -v modellens-data:/app/data \
  modellens
```

配置目录：容器内为 `/app/data`，可通过环境变量 `MODEL_LENS_DATA_DIR` 修改。可用环境变量：

- `MODEL_LENS_HOST`：监听地址，默认 `0.0.0.0`
- `MODEL_LENS_PORT`：监听端口，默认 `1420`
- `MODEL_LENS_DATA_DIR`：配置与缓存目录
- `MODEL_LENS_DIST_DIR`：前端静态资源目录

## 许可

[MIT License](LICENSE)

## 致谢

- [ModelNest](https://github.com/Runarry/ModelNest)
- [StabilityMatrix](https://github.com/LykosAI/StabilityMatrix)
