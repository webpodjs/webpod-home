---
title: React
description: 用 @webpodjs/react 构建 pod 界面：PodProvider、PodTerminal、PodPreview、PodFileTree 以及 usePod 和 useProcess 钩子。
sidebar:
  order: 8
---

`@webpodjs/react` 提供了现成的组件，用于 pod 的生命周期、终端、实时预览和文件树。

```sh
npm install @webpodjs/react @xterm/xterm
```

```jsx
import "@xterm/xterm/css/xterm.css";
import { useState } from "react";
import { bootPod, preview } from "virtual:webpod";
import { PodFileTree, PodPreview, PodProvider, PodTerminal } from "@webpodjs/react";

export function App() {
  const [file, setFile] = useState(null);
  return (
    <PodProvider boot={() => bootPod({ image: "node", id: "my-app" })} preview={preview} fallback={<p>Booting…</p>}>
      <PodFileTree root="/workspace" selected={file} onSelect={setFile} />
      <PodTerminal command="sh" cwd="/workspace" />
      <PodPreview port={3000} />
    </PodProvider>
  );
}
```

## `<PodProvider>`

每次挂载时用 `boot()` 启动一次 pod（例如 `virtual:webpod` 的 `bootPod`，或 `() => Pod.boot(...)`），卸载时释放它。pod 就绪后渲染子组件，在此之前渲染 `fallback`，启动失败时渲染 `error(err)`。`preview` 是 `<PodPreview>` 使用的 `pod.net.expose` 选项：传入 `virtual:webpod` 的 `preview` 即可。

```jsx
<PodProvider
  boot={async () => {
    const pod = await bootPod({ image: "node", id: "quickstart" });
    pod.spawn("node", ["server.js"], { cwd: "/workspace" });
    return pod;
  }}
  preview={preview}
  fallback={<Spinner />}
  error={(e) => <p>Could not boot: {e.message}</p>}
>
  …
</PodProvider>
```

## `usePod()`

在其下的任何组件中获取 provider 的状态：`{ pod, status: "booting" | "ready" | "error", error }`。

```jsx
function SaveButton() {
  const { pod } = usePod();
  return <button onClick={() => pod.fs.writeFile("/workspace/notes.txt", text)}>Save</button>;
}
```

## `<PodTerminal>`

在 PTY 上运行 `command`（默认 `sh`），并在 xterm.js 中显示，随容器自动调整大小（xterm 的 FitAddon）。请导入一次 `@xterm/xterm/css/xterm.css`，并给它一个有高度的容器。

```jsx
<div style={{ height: 320 }}>
  <PodTerminal command="sh" args={["-l"]} cwd="/workspace" env={{ PS1: "$ " }}
    options={{ fontSize: 13, theme: { background: "#1e1e1e" } }}
    onExit={({ code }) => console.log("shell exited", code)} />
</div>
```

## `<PodPreview>`

等待客户机端口开始接受连接（`timeout`，默认 120 秒），然后通过 `pod.net.expose` 在 iframe 中显示它。失败时会说明原因，并提供一个“重试”按钮重新等待。服务器正在启动时（端口首次响应后 20 秒内返回 502、503 或 504），预览会提示这一点并重新加载。

```jsx
<PodPreview port={5173} path="docs/" fallback={<p>Waiting for the dev server…</p>}
  reloadKey={version} onReady={(url) => console.log("preview at", url)} />
```

在预览源上（默认情况，或 Vite 插件的 `previewOrigin`），iframe 使用 `PREVIEW_SANDBOX` 进行沙箱隔离（允许脚本、同源、表单、模态框、弹窗和下载，但不允许顶层导航），因此客户机的页面无法让应用页面跳转。当预览运行在应用的源上（`relay: false`）时，iframe 中的页面拥有应用的权限：只应在那里预览你信任的代码（[预览](/zh-cn/docs/guides/previews/)）。

## `<PodFileTree>`

`root` 的延迟加载目录树，通过 `pod.fs.watch` 保持最新。`onSelect(path)` 以被点击文件的绝对路径调用，`selected` 会被高亮，`filter(entry, path)` 用于排除条目：

```jsx
<PodFileTree root="/workspace" filter={(e) => e.name !== "node_modules" && !e.name.startsWith(".")} onSelect={open} />
```

## `useProcess()`

在组件挂载期间运行一条命令，并提供它的输出和状态：

```jsx
function Tests() {
  const { output, running, exit, error, kill } = useProcess("npm", ["test"], { cwd: "/workspace" });
  return (
    <>
      <pre>{output}</pre>
      {running ? <button onClick={() => kill()}>Stop</button> : <p>exit code {exit?.code}</p>}
    </>
  );
}
```

`useProcess(command, args?, options?, deps?)`：`options` 为 `pod.spawn` 的选项，外加 `maxOutput`（保留的输出字符数，默认 100 000）；当 `command`、`args` 或 `deps` 变化时会重新运行，`command: null` 表示不运行任何命令。卸载时会向进程发送 `SIGTERM`，与 `kill()` 的默认行为相同。

## `waitForPort()`

`waitForPort(pod, port, { timeout?, interval?, signal? })` 在客户机端口开始接受 TCP 连接时 resolve（默认超时 120 秒，超时以 `ETIMEDOUT` reject；每 500 毫秒检查一次）。`<PodPreview>` 使用了它。

## 完整的应用

[webpod-examples](https://github.com/webpodjs/webpod-examples) 中的 `mini-ide`（文件树、编辑器、终端和实时预览，使用宿主进程）和 `agent-sandbox` 是基于这些组件构建的完整应用。所有属性见 [React 参考](/zh-cn/docs/reference/react/)。
