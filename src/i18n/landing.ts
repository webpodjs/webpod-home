export type Lang = "en" | "zh-cn";

const gh = "https://github.com/webpodjs";

export const links = {
  github: `${gh}/webpod`,
  releases: `${gh}/webpod/releases`,
  examples: `${gh}/webpod-examples`,
  images: `${gh}/webpod-images`,
  tools: `${gh}/webpod-tools`,
  exec: `${gh}/webpod-exec`,
  sandbox: `${gh}/webpod-sandbox`,
  npm: "https://www.npmjs.com/org/webpodjs",
  demo: "https://webpod.top",
};

export const packages = [
  "@webpodjs/sdk",
  "@webpodjs/react",
  "@webpodjs/vite-plugin",
  "@webpodjs/fs-worker",
  "@webpodjs/net-worker",
  "@webpodjs/abi",
];

const en = {
  lang: "en",
  htmlLang: "en",
  base: "/",
  docs: "/docs/",
  title: "WebPod — Linux containers in the browser",
  description:
    "WebPod runs unmodified x86-64 Linux container images inside a browser tab: processes, networking, persistent storage and live previews. Open source, built with Rust and TypeScript.",
  nav: { docs: "Docs", quickstart: "Quick Start", examples: "Examples", releases: "Releases" },
  switchLang: { label: "中文", href: "/zh-cn/", title: "切换到简体中文" },
  theme: { toLight: "Switch to light theme", toDark: "Switch to dark theme" },
  menu: "Menu",
  hero: {
    badge: "WebPod 0.8 · Open source · Apache-2.0",
    title: ["Linux containers,", "right in your browser"],
    lead:
      "WebPod boots unmodified x86-64 Linux container images in the browser, with real processes, a TCP/IP stack, persistent storage and live previews. Your server only serves static files.",
    primary: "Get started",
    secondary: "Star on GitHub",
    copy: "Copy",
    copied: "Copied",
  },
  terminal: { title: "pod — node-fast", hostNote: "host mode" },
  stats: [
    { value: "x86-64", label: "unmodified Linux images, Alpine to Python" },
    { value: "4–8 s", label: "154-package npm install with host execution" },
    { value: "A few s", label: "warm boot from a release image's snapshot" },
    { value: "3", label: "browser engines: Chromium, Firefox, WebKit" },
  ],
  features: {
    eyebrow: "Features",
    title: "A complete Linux environment, built for the web platform",
    lead: "Everything a developer tool, a tutorial or an AI agent sandbox needs, inside one tab.",
    items: [
      {
        icon: "box",
        title: "Real Linux containers",
        text: "Boot Alpine, Node.js, Python or your own OCI images converted with webpod-build. An in-guest Rust agent gives full process, PTY, signal and filesystem semantics.",
      },
      {
        icon: "bolt",
        title: "Fast Node.js on the host",
        text: "hostExec runs node, npm, pnpm and yarn on the browser's own JavaScript engine, sharing the pod's files, network and ports: npm install takes seconds, not minutes, and a debugger stops in them where they run. A host-only pod skips Linux altogether, with a terminal and a shell of its own, and attaches it when a command needs it.",
      },
      {
        icon: "terminal",
        title: "WebAssembly CLI tools",
        text: "wpm installs git, ripgrep, jq, sqlite3, Python (CPython and Pyodide), PostgreSQL, Valkey, PHP, DuckDB and pandoc as npm packages, kept once for every pod of the origin, and puts them on PATH.",
      },
      {
        icon: "disk",
        title: "Persistent, fast storage",
        text: "Lazy EROFS root images over HTTP Range requests, chunked OPFS / IndexedDB data disks, a live shared /workspace across tabs, and boot and memory snapshots.",
      },
      {
        icon: "globe",
        title: "Browser networking",
        text: "A Rust smoltcp TCP/IP stack in a Web Worker: HTTP(S) through fetch(), WebSockets, a per-pod CA, and an optional CORS proxy and L4 relay, self-hosted or on Cloudflare.",
      },
      {
        icon: "window",
        title: "Live previews",
        text: "pod.net.expose() serves a port of the pod to an isolated iframe on a preview origin, so a dev server in the pod shows up in your app instantly. pod.fetch and pod.net.webSocket reach its servers with their cookies, as a tab would, and pod.share() lets an editor in another page drive the same pod.",
      },
    ],
  },
  code: {
    eyebrow: "Developer experience",
    title: "A pod in a few lines of code",
    lead:
      "The Vite plugin sets the cross-origin isolation headers and serves the engine and images. The SDK and React components do the rest.",
    tabs: ["React", "SDK", "vite.config.js"],
    points: [
      { title: "@webpodjs/sdk", text: "bootPod, spawn with a PTY, exec, fs, net, snapshots, share." },
      { title: "@webpodjs/react", text: "PodProvider, PodTerminal, PodPreview, PodFileTree." },
      { title: "@webpodjs/vite-plugin", text: "COOP / COEP headers, engine and image assets." },
    ],
    more: "Read the quick start",
  },
  arch: {
    eyebrow: "How it works",
    title: "Rust and WebAssembly, from the CPU up",
    lead:
      "A pluggable WebAssembly CPU emulation engine runs the guest; a Rust host runtime in Web Workers provides its disks and network; host execution runs Node.js and WASI tools next to it.",
    app: { title: "Your web app", text: "@webpodjs/sdk · @webpodjs/react · @webpodjs/vite-plugin" },
    workers: [
      { title: "Engine", text: "QEMU-Wasm x86-64 emulation (GPL-2.0, distributed separately)" },
      { title: "FS Worker", text: "OPFS / IndexedDB, lazy EROFS images, 9P /workspace, snapshots" },
      { title: "Net Worker", text: "smoltcp TCP/IP, DNS, TLS interception, fetch & WebSocket egress" },
      { title: "Host processes", text: "node, npm, pnpm, yarn and WASI tools on the browser's engine, with terminals, a shell and an inspector" },
    ],
    guest: { title: "Guest Linux", text: "Your container image + webpod-agent (Rust), over a framed control protocol" },
    edge: { title: "Optional edge", text: "CORS proxy · L4 relay (Cloudflare Workers) · preview origins" },
    boundary: "Browser tab",
  },
  browsers: {
    eyebrow: "Browser support",
    title: "Runs where your users are",
    items: [
      { name: "Chromium", sub: "Chrome · Edge", status: "Full support", text: "OPFS sync access handles, JSPI, host execution." },
      { name: "Firefox", sub: "Desktop", status: "Full support", text: "OPFS, JSPI from Firefox 153, workspace packs by default." },
      { name: "Safari", sub: "macOS · iOS", status: "Supported", text: "Emulation runs slower on WebKit: use host execution (node-fast) for Node.js." },
    ],
    note: "Requires cross-origin isolation for SharedArrayBuffer: COOP / COEP, or in Chromium the execution origin's own Document-Isolation-Policy.",
  },
  eco: {
    eyebrow: "Ecosystem",
    title: "Packages and companion projects",
    pkgTitle: "npm packages",
    repoTitle: "Repositories",
    repos: [
      { name: "webpod-images", text: "Built-in images: base, node, node-fast, python" },
      { name: "webpod-examples", text: "mini-ide, agent-sandbox and the webpod.top demo" },
      { name: "webpod-tools", text: "Build recipes of the @webpodjs/tool-* packages" },
      { name: "webpod-exec", text: "webpodexec.top, the shared execution origin" },
      { name: "webpod-sandbox", text: "*.webpodsandbox.top, the preview origins" },
    ],
  },
  cta: {
    title: "Start building with WebPod",
    text: "Boot your first pod in a Vite app, then explore the guides for storage, networking, host execution and deployment.",
    primary: "Read the docs",
    secondary: "Try the demo",
  },
  footer: {
    tagline: "Open-source Linux containers in the browser, built with Rust and TypeScript.",
    license: "Host runtime, packages and docs: Apache-2.0. QEMU-Wasm engine: GPL-2.0.",
    cols: [
      { title: "Product", links: [["Docs", "/docs/"], ["Quick Start", "/docs/start/quickstart/"], ["Release notes", "/docs/release-notes/"]] },
      { title: "Project", links: [["GitHub", links.github], ["Releases", links.releases], ["npm", links.npm]] },
      { title: "Explore", links: [["Examples", links.examples], ["Demo", links.demo], ["Images", links.images]] },
    ],
  },
};

export type Strings = typeof en;

const zh: Strings = {
  lang: "zh-cn",
  htmlLang: "zh-CN",
  base: "/zh-cn/",
  docs: "/zh-cn/docs/",
  title: "WebPod — 浏览器中的 Linux 容器",
  description:
    "WebPod 在浏览器标签页中直接运行未经修改的 x86-64 Linux 容器镜像：进程、网络、持久化存储与实时预览。开源，使用 Rust 和 TypeScript 构建。",
  nav: { docs: "文档", quickstart: "快速开始", examples: "示例", releases: "版本发布" },
  switchLang: { label: "English", href: "/", title: "Switch to English" },
  theme: { toLight: "切换到亮色主题", toDark: "切换到暗色主题" },
  menu: "菜单",
  hero: {
    badge: "WebPod 0.8 · 开源 · Apache-2.0",
    title: ["Linux 容器，", "就在浏览器标签页里"],
    lead:
      "WebPod 在浏览器中启动未经修改的 x86-64 Linux 容器镜像，提供真实的进程、TCP/IP 协议栈、持久化存储和实时预览。服务器只需提供静态文件。",
    primary: "开始使用",
    secondary: "在 GitHub 上关注",
    copy: "复制",
    copied: "已复制",
  },
  terminal: { title: "pod — node-fast", hostNote: "主机模式" },
  stats: [
    { value: "x86-64", label: "未经修改的 Linux 镜像，从 Alpine 到 Python" },
    { value: "4–8 秒", label: "主机执行下完成 154 个包的 npm install" },
    { value: "数秒", label: "从发布镜像的快照热启动" },
    { value: "3", label: "种浏览器引擎：Chromium、Firefox、WebKit" },
  ],
  features: {
    eyebrow: "特性",
    title: "完整的 Linux 环境，为 Web 平台而生",
    lead: "开发者工具、交互式教程或 AI Agent 沙盒所需的一切，都在一个标签页中。",
    items: [
      {
        icon: "box",
        title: "真实的 Linux 容器",
        text: "启动 Alpine、Node.js、Python，或用 webpod-build 转换的自定义 OCI 镜像。客户机内的 Rust agent 提供完整的进程、PTY、信号和文件系统语义。",
      },
      {
        icon: "bolt",
        title: "主机上的快速 Node.js",
        text: "hostExec 在浏览器自身的 JavaScript 引擎上运行 node、npm、pnpm 和 yarn，并与 pod 共享文件、网络和端口：npm install 只需数秒而非数分钟，调试器也在它们运行的地方停下。纯宿主 pod 完全不需要 Linux，自带终端和 shell，等有命令需要时再挂上 Linux。",
      },
      {
        icon: "terminal",
        title: "WebAssembly 命令行工具",
        text: "wpm 以 npm 包的形式安装 git、ripgrep、jq、sqlite3、Python（CPython 与 Pyodide）、PostgreSQL、Valkey、PHP、DuckDB 和 pandoc，在同一个源中为所有 pod 只保存一份，并将它们加入 PATH。",
      },
      {
        icon: "disk",
        title: "持久且快速的存储",
        text: "基于 HTTP Range 请求懒加载的 EROFS 根镜像、分块的 OPFS / IndexedDB 数据盘、跨标签页实时共享的 /workspace，以及启动与内存快照。",
      },
      {
        icon: "globe",
        title: "浏览器网络",
        text: "运行在 Web Worker 中的 Rust smoltcp TCP/IP 协议栈：经由 fetch() 的 HTTP(S)、WebSocket、每个 pod 独立的 CA，以及可选的 CORS 代理和 L4 中继（自托管或 Cloudflare）。",
      },
      {
        icon: "window",
        title: "实时预览",
        text: "pod.net.expose() 把 pod 的端口提供给预览源上隔离的 iframe，pod 里的开发服务器立即呈现在你的应用中。pod.fetch 和 pod.net.webSocket 像标签页一样带着 Cookie 访问其中的服务器，pod.share() 还能让另一个页面里的编辑器驱动同一个 pod。",
      },
    ],
  },
  code: {
    eyebrow: "开发体验",
    title: "几行代码启动一个 pod",
    lead: "Vite 插件设置跨源隔离响应头，并提供引擎与镜像资源；其余的交给 SDK 和 React 组件。",
    tabs: ["React", "SDK", "vite.config.js"],
    points: [
      { title: "@webpodjs/sdk", text: "bootPod、带 PTY 的 spawn、exec、fs、net、快照、共享。" },
      { title: "@webpodjs/react", text: "PodProvider、PodTerminal、PodPreview、PodFileTree。" },
      { title: "@webpodjs/vite-plugin", text: "COOP / COEP 响应头，引擎与镜像资源。" },
    ],
    more: "阅读快速上手",
  },
  arch: {
    eyebrow: "工作原理",
    title: "从 CPU 开始，Rust 与 WebAssembly 构建",
    lead:
      "可插拔的 WebAssembly CPU 仿真引擎运行客户机；Web Worker 中的 Rust 主机运行时为其提供磁盘和网络；主机执行在旁边运行 Node.js 和 WASI 工具。",
    app: { title: "你的 Web 应用", text: "@webpodjs/sdk · @webpodjs/react · @webpodjs/vite-plugin" },
    workers: [
      { title: "引擎", text: "QEMU-Wasm x86-64 仿真（GPL-2.0，单独分发）" },
      { title: "FS Worker", text: "OPFS / IndexedDB、懒加载 EROFS 镜像、9P /workspace、快照" },
      { title: "Net Worker", text: "smoltcp TCP/IP、DNS、TLS 拦截、fetch 与 WebSocket 出站" },
      { title: "主机进程", text: "在浏览器引擎上运行的 node、npm、pnpm、yarn 与 WASI 工具，带终端、shell 和 inspector" },
    ],
    guest: { title: "客户机 Linux", text: "你的容器镜像 + webpod-agent（Rust），通过分帧控制协议通信" },
    edge: { title: "可选的边缘服务", text: "CORS 代理 · L4 中继（Cloudflare Workers）· 预览源" },
    boundary: "浏览器标签页",
  },
  browsers: {
    eyebrow: "浏览器支持",
    title: "在用户所在之处运行",
    items: [
      { name: "Chromium", sub: "Chrome · Edge", status: "完整支持", text: "OPFS 同步访问句柄、JSPI、主机执行。" },
      { name: "Firefox", sub: "桌面版", status: "完整支持", text: "OPFS；JSPI 自 Firefox 153 起；默认启用 workspace packs。" },
      { name: "Safari", sub: "macOS · iOS", status: "支持", text: "WebKit 上仿真较慢：Node.js 负载请使用主机执行（node-fast）。" },
    ],
    note: "需要跨源隔离以使用 SharedArrayBuffer：COOP / COEP，或在 Chromium 中由执行源自己的 Document-Isolation-Policy 隔离。",
  },
  eco: {
    eyebrow: "生态",
    title: "软件包与配套项目",
    pkgTitle: "npm 包",
    repoTitle: "代码仓库",
    repos: [
      { name: "webpod-images", text: "内置镜像：base、node、node-fast、python" },
      { name: "webpod-examples", text: "mini-ide、agent-sandbox 和 webpod.top 演示" },
      { name: "webpod-tools", text: "@webpodjs/tool-* 工具包的构建配方" },
      { name: "webpod-exec", text: "webpodexec.top，共享执行源" },
      { name: "webpod-sandbox", text: "*.webpodsandbox.top，预览源" },
    ],
  },
  cta: {
    title: "开始使用 WebPod 构建",
    text: "在 Vite 应用中启动你的第一个 pod，然后阅读存储、网络、主机执行和部署等指南。",
    primary: "阅读文档",
    secondary: "体验演示",
  },
  footer: {
    tagline: "开源的浏览器 Linux 容器，使用 Rust 和 TypeScript 构建。",
    license: "主机运行时、软件包与文档：Apache-2.0。QEMU-Wasm 引擎：GPL-2.0。",
    cols: [
      { title: "产品", links: [["文档", "/zh-cn/docs/"], ["快速开始", "/zh-cn/docs/start/quickstart/"], ["发布日志", "/zh-cn/docs/release-notes/"]] },
      { title: "项目", links: [["GitHub", links.github], ["版本发布", links.releases], ["npm", links.npm]] },
      { title: "探索", links: [["示例", links.examples], ["演示", links.demo], ["镜像", links.images]] },
    ],
  },
};

export const strings: Record<Lang, Strings> = { en, "zh-cn": zh };
