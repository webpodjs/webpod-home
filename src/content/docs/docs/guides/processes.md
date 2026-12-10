---
title: Processes and terminals
description: Run commands with pod.exec, stream processes and PTYs with pod.spawn, handle output buffering, signals and agent restarts.
sidebar:
  order: 2
---

## One-shot commands: `pod.exec`

`pod.exec` runs a command to completion and returns its output as text:

```ts
const res = await pod.exec("node", ["-e", "console.log(process.version)"], {
  cwd: "/workspace",
  env: { NODE_ENV: "development" },
});

console.log(res.code, res.signal, res.stdout, res.stderr);
```

The result is `{ code, signal, stdout, stderr }`: `code` is the exit code, or `null` when the process was killed by a signal (`signal`, e.g. `"SIGKILL"`). A non-zero exit does not reject: check `code`.

`exec` collects at most `maxBuffer` bytes of each stream, 16 MiB by default. Past it the process is killed (SIGKILL) and `exec` rejects with `ENOBUFS`, as node's `child_process.exec` does. `truncate: "tail"` keeps the last `maxBuffer` bytes instead and lets the process run on; the result's `dropped` says how many bytes went.

```js
const test = await pod.exec("npm", ["test"], { maxBuffer: 64 << 20 });
const build = await pod.exec("make", [], { maxBuffer: 1 << 20, truncate: "tail" }); // build.dropped?.stdout
```

stdin is empty unless you pass `stdin` (a string, bytes or a `ReadableStream`):

```js
const { stdout } = await pod.exec("wc", ["-c"], { stdin: "hello" }); // "5\n"
```

## Streaming processes: `pod.spawn`

`pod.spawn` returns a `PodProcess` at once, with byte streams:

```ts
const proc = pod.spawn("node", ["server.js"], { cwd: "/workspace", env: { PORT: "3000" } });

for await (const chunk of proc.stdout) console.log(new TextDecoder().decode(chunk));
const { code, signal } = await proc.exit;
```

| Member | |
|---|---|
| `pid` | `Promise<number>`: the guest pid |
| `stdin` | `WritableStream<Uint8Array>` (unless `options.stdin` supplies it) |
| `stdout`, `stderr` | `ReadableStream<Uint8Array>`; `stderr` is empty with a PTY |
| `exit` | resolves with `{ code, signal, dropped? }` when the process exits; rejects when it could not be started (`ENOENT`, `EACCES`, `SPAWN_FAILED`) |
| `kill(signal?)` | sends a signal (default `SIGTERM`) |
| `resize({ cols, rows })` | resizes its PTY |
| `dropped` | `{ stdout, stderr }`: bytes of output dropped so far (below) |
| `runner` | `"guest"`, or `"host"` for a host process |

Spawn options (`exec` takes them too): `cwd`, `env` (merged over the image's environment), `pty`, `user` (`uid[:gid]` or `name[:group]`, default the image's user), `stdin`, `outputBuffer`.

Signals: `SIGHUP`, `SIGINT`, `SIGQUIT`, `SIGKILL`, `SIGUSR1`, `SIGUSR2`, `SIGTERM`, `SIGCONT`, `SIGSTOP`, `SIGTSTP`, `SIGWINCH`.

## Terminals (PTY)

`pty: { cols, rows }` (or `pty: true` for 80×24) runs the process on a pseudo-terminal: it sees a TTY, stderr is merged into stdout, and `TERM` is `xterm-256color` unless `env` sets one.

```ts
const shell = pod.spawn("sh", ["-l"], { cwd: "/workspace", pty: { cols: 80, rows: 24 } });

// xterm.js
shell.stdout.pipeTo(new WritableStream({ write: (bytes) => term.write(bytes) }));
const stdin = shell.stdin.getWriter();
term.onData((text) => stdin.write(new TextEncoder().encode(text)));
term.onResize(({ cols, rows }) => shell.resize({ cols, rows }));

await shell.kill("SIGINT");
```

In React, `<PodTerminal>` does all of this ([React](/docs/guides/react/)).

## Output buffering

A process's `stdout` and `stderr` are byte streams, and how the pod treats them depends on whether something reads them:

- **While nothing reads a stream** (no `getReader()`, `for await`, `pipeTo` or `new Response(...)` on it, or after its reader's `releaseLock()`), it does not hold the process up: the pod takes what the process writes and keeps the last `outputBuffer` bytes of it, 1 MiB per stream by default. Older bytes are dropped, and a reader that comes later starts with those kept.
- **From a stream something reads, nothing is dropped**: the process waits while `outputBuffer` bytes of it are not read, as a pipe's writer waits for its reader. So a reader that holds the stream and does not read holds the process.
- After `cancel()` the rest goes nowhere and the process goes on.

`p.dropped` counts the bytes dropped so far; `exit` carries it when it is not zero (`{ code: 0, signal: null, dropped: { stdout: 2097152, stderr: 0 } }`), and a process's first drop logs a warning. An app that waits for `exit` before it reads the output gets the last `outputBuffer` bytes: use `pod.exec`, which reads both streams as they come, or a larger `outputBuffer` (`Infinity` keeps everything).

```js
const dev = pod.spawn("npm", ["run", "dev"]); // logs nobody reads: the last 1 MiB of each stream is kept
const big = pod.spawn("cat", ["/var/log/big.log"], { outputBuffer: Infinity });
```

`Pod.boot({ outputBuffer })` sets the default for a pod's processes. The same rules apply to guest and host processes, and in an execution origin.

## Streams on iOS

iOS Safari (18.6, 26.0) cannot `for await` a `ReadableStream`. The SDK adds async iteration to the streams it returns (`stdout`, `stderr`, `pod.console.readable`, `fs.createReadStream`, `net.connect` sockets), so `for await (const c of p.stdout)` works everywhere. For any other stream use `for await (const c of iterate(stream))` (`iterate` is exported by the SDK).

The chunks of `stdout`, `stderr` and `fs.createReadStream` are buffers of their own (not views of a larger one), so they can be written to a `FileSystemWritableFileStream` as they are.

## The guest console

`pod.console` is the guest's console (hvc0) as `{ readable, writable }` byte streams: the kernel's and init's messages. `engine.onConsole` (or `bootPod({ onConsole })`) gets its bytes from the first one, e.g. to show boot messages.

## Agent restarts

Processes are started by the guest agent. When the agent is killed or runs out of memory (pod-init starts it again a second later), or its stream breaks, it starts a new session, and what it ran has ended: a process's `exit` rejects with `AGENT_RESTARTED` (its output streams error with it), and so do the `pod.fs` calls and other requests that waited for it. Retry what you need: the pod goes on with the new session. The shared workspace (`/workspace`) is not affected.

```js
pod.on("agent-restart", ({ session, ended, final, reason }) => {
  // session: 2 at the first restart; ended: processes that ended with the last session.
  if (final) console.warn(`pod lost: ${reason}`); // every later call fails with AGENT_RESTARTED: boot it again
});
```

`final` is true when the pod does not go on: the agent restarted more than `engine.agentRestarts` times within a minute (default 3; 0 ends the pod at the first restart), came back as another agent, or is from before 0.3. A disk snapshot that a restart came in the middle of fails with `AGENT_RESTARTED` and is not kept. A restart while `Pod.boot` runs fails the boot.

## Hidden pages

Browsers throttle hidden pages. Chromium and Firefox run a hidden page's main-thread timers at about 1 Hz, so the SDK pumps the console, agent and QMP rings in a Worker (`engine.pumps`, default `"worker"`) and the guest keeps its speed. Safari freezes a background tab's JavaScript entirely after about 7 s: the pod, the agent connection and pending commands stop until the tab is visible again. That is WebKit platform behaviour; nothing in the page can keep it running.

Command and boot timeouts count visible time only, so a pod used in a background tab does not fail for time it never got. Nor do they count the time the page's main thread is busy (a long task of the app's: an IDE's startup), which holds back the SDK's side of the agent and of the engine: a busy page slows a boot down without failing it ([Execution origin](/docs/guides/execution-origin/), "A busy main thread").
