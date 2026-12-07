---
title: React
description: Build pod UIs with @webpodjs/react, PodProvider, PodTerminal, PodPreview, PodFileTree and the usePod and useProcess hooks.
sidebar:
  order: 8
---

`@webpodjs/react` has ready-made components for a pod's lifecycle, a terminal, a live preview and a file tree.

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

Boots the pod once per mount with `boot()` (for example `bootPod` from `virtual:webpod`, or `() => Pod.boot(...)`) and disposes of it on unmount. Its children render once the pod is ready, `fallback` until then, and `error(err)` if the boot fails. `preview` is the `pod.net.expose` options that `<PodPreview>` uses: pass `preview` from `virtual:webpod`.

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

The provider's state, in any component below it: `{ pod, status: "booting" | "ready" | "error", error }`.

```jsx
function SaveButton() {
  const { pod } = usePod();
  return <button onClick={() => pod.fs.writeFile("/workspace/notes.txt", text)}>Save</button>;
}
```

## `<PodTerminal>`

Runs `command` (default `sh`) on a PTY and shows it in xterm.js, resized with its container (xterm's FitAddon). Import `@xterm/xterm/css/xterm.css` once. Give it a container with a height.

```jsx
<div style={{ height: 320 }}>
  <PodTerminal command="sh" args={["-l"]} cwd="/workspace" env={{ PS1: "$ " }}
    options={{ fontSize: 13, theme: { background: "#1e1e1e" } }}
    onExit={({ code }) => console.log("shell exited", code)} />
</div>
```

## `<PodPreview>`

Waits until the guest port accepts connections (`timeout`, default 120 s), then shows it in an iframe through `pod.net.expose`. A failure says why, with a Retry button that waits again. While its server is starting (502, 503 or 504 in its port's first 20 s) the preview says so and loads again.

```jsx
<PodPreview port={5173} path="docs/" fallback={<p>Waiting for the dev server…</p>}
  reloadKey={version} onReady={(url) => console.log("preview at", url)} />
```

On a preview origin (the default, or the Vite plugin's `previewOrigin`) the iframe is sandboxed with `PREVIEW_SANDBOX` (scripts, same origin, forms, modals, popups and downloads, but no top-level navigation), so a guest's page cannot navigate the app away. With previews on the app's origin (`relay: false`), the page in the iframe runs with the app's privileges: only preview code you trust there ([Previews](/docs/guides/previews/)).

## `<PodFileTree>`

A lazily loaded directory tree of `root`, kept current with `pod.fs.watch`. `onSelect(path)` is called with the absolute path of a clicked file, `selected` is highlighted, and `filter(entry, path)` leaves entries out:

```jsx
<PodFileTree root="/workspace" filter={(e) => e.name !== "node_modules" && !e.name.startsWith(".")} onSelect={open} />
```

## `useProcess()`

Runs a command while the component is mounted, and gives its output and state:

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

`useProcess(command, args?, options?, deps?)`: `options` are `pod.spawn`'s plus `maxOutput` (the characters of output kept, default 100 000); it runs again when `command`, `args` or `deps` change, and `command: null` runs nothing. Unmounting sends the process `SIGTERM`, as `kill()` does by default.

## `waitForPort()`

`waitForPort(pod, port, { timeout?, interval?, signal? })` resolves once the guest port accepts TCP connections (default timeout 120 s, rejecting with `ETIMEDOUT`; checks every 500 ms). `<PodPreview>` uses it.

## Complete apps

[webpod-examples](https://github.com/webpodjs/webpod-examples)' `mini-ide` (file tree, editor, terminal and live preview, with host processes) and `agent-sandbox` are complete applications built on these components. Every prop is listed in the [React reference](/docs/reference/react/).
