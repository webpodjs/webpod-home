---
title: 进程与终端
description: 用 pod.exec 运行命令，用 pod.spawn 处理流式进程和 PTY，以及输出缓冲、信号和代理程序重启。
sidebar:
  order: 2
---

## 单次命令：`pod.exec`

`pod.exec` 运行一条命令直到结束，并以文本形式返回其输出：

```ts
const res = await pod.exec("node", ["-e", "console.log(process.version)"], {
  cwd: "/workspace",
  env: { NODE_ENV: "development" },
});

console.log(res.code, res.signal, res.stdout, res.stderr);
```

结果为 `{ code, signal, stdout, stderr }`：`code` 是退出码，进程被信号杀死时为 `null`（此时 `signal` 为例如 `"SIGKILL"`）。非零退出码不会导致 reject：请检查 `code`。

`exec` 每个流最多收集 `maxBuffer` 字节，默认 16 MiB。超过后进程会被杀死（SIGKILL），`exec` 以 `ENOBUFS` reject，与 node 的 `child_process.exec` 一致。`truncate: "tail"` 则保留最后 `maxBuffer` 字节并让进程继续运行；结果中的 `dropped` 说明丢弃了多少字节。

```js
const test = await pod.exec("npm", ["test"], { maxBuffer: 64 << 20 });
const build = await pod.exec("make", [], { maxBuffer: 1 << 20, truncate: "tail" }); // build.dropped?.stdout
```

除非传入 `stdin`（字符串、字节或 `ReadableStream`），否则标准输入为空：

```js
const { stdout } = await pod.exec("wc", ["-c"], { stdin: "hello" }); // "5\n"
```

## 流式进程：`pod.spawn`

`pod.spawn` 立即返回一个带字节流的 `PodProcess`：

```ts
const proc = pod.spawn("node", ["server.js"], { cwd: "/workspace", env: { PORT: "3000" } });

for await (const chunk of proc.stdout) console.log(new TextDecoder().decode(chunk));
const { code, signal } = await proc.exit;
```

| 成员 | |
|---|---|
| `pid` | `Promise<number>`：客户机中的 pid |
| `stdin` | `WritableStream<Uint8Array>`（除非由 `options.stdin` 提供） |
| `stdout`、`stderr` | `ReadableStream<Uint8Array>`；使用 PTY 时 `stderr` 为空 |
| `exit` | 进程退出时以 `{ code, signal, dropped? }` resolve；无法启动时 reject（`ENOENT`、`EACCES`、`SPAWN_FAILED`） |
| `kill(signal?)` | 发送信号（默认 `SIGTERM`） |
| `resize({ cols, rows })` | 调整其 PTY 的大小 |
| `dropped` | `{ stdout, stderr }`：目前为止丢弃的输出字节数（见下文） |
| `runner` | `"guest"`，宿主进程则为 `"host"` |

spawn 的选项（`exec` 同样接受）：`cwd`、`env`（合并到镜像的环境之上）、`pty`、`user`（`uid[:gid]` 或 `name[:group]`，默认为镜像的用户）、`stdin`、`outputBuffer`。

信号：`SIGHUP`、`SIGINT`、`SIGQUIT`、`SIGKILL`、`SIGUSR1`、`SIGUSR2`、`SIGTERM`、`SIGCONT`、`SIGSTOP`、`SIGTSTP`、`SIGWINCH`。

## 终端（PTY）

`pty: { cols, rows }`（或 `pty: true`，即 80×24）让进程运行在伪终端上：它看到的是一个 TTY，stderr 合并到 stdout，除非 `env` 另有设置，`TERM` 为 `xterm-256color`。

```ts
const shell = pod.spawn("sh", ["-l"], { cwd: "/workspace", pty: { cols: 80, rows: 24 } });

// xterm.js
shell.stdout.pipeTo(new WritableStream({ write: (bytes) => term.write(bytes) }));
const stdin = shell.stdin.getWriter();
term.onData((text) => stdin.write(new TextEncoder().encode(text)));
term.onResize(({ cols, rows }) => shell.resize({ cols, rows }));

await shell.kill("SIGINT");
```

在 React 中，`<PodTerminal>` 完成了这一切（[React](/zh-cn/docs/guides/react/)）。

## 输出缓冲

进程的 `stdout` 和 `stderr` 是字节流，pod 如何处理它们取决于是否有程序在读取：

- **当没有任何程序读取某个流时**（没有对它调用 `getReader()`、`for await`、`pipeTo` 或 `new Response(...)`，或者其读取器调用了 `releaseLock()`），它不会阻塞进程：pod 接收进程写入的内容，并保留最后 `outputBuffer` 字节，默认每个流 1 MiB。更早的字节会被丢弃，之后才开始读取的读取器从保留的字节开始读。
- **对于有程序在读取的流，不会丢弃任何内容**：当有 `outputBuffer` 字节未被读取时，进程会等待，就像管道的写端等待读端一样。因此，持有流却不读取的读取器会阻塞进程。
- 调用 `cancel()` 之后，其余输出被丢弃，进程继续运行。

`p.dropped` 统计目前为止丢弃的字节数；不为零时 `exit` 也会带上它（`{ code: 0, signal: null, dropped: { stdout: 2097152, stderr: 0 } }`），并且进程第一次丢弃输出时会记录一条警告。如果应用等到 `exit` 之后才读取输出，只能拿到最后 `outputBuffer` 字节：请使用会边运行边读取两个流的 `pod.exec`，或者增大 `outputBuffer`（`Infinity` 保留全部内容）。

```js
const dev = pod.spawn("npm", ["run", "dev"]); // 没人读取的日志：每个流保留最后 1 MiB
const big = pod.spawn("cat", ["/var/log/big.log"], { outputBuffer: Infinity });
```

`Pod.boot({ outputBuffer })` 为 pod 的所有进程设置默认值。客户机进程和宿主进程遵循相同的规则，在执行源中也一样。

## iOS 上的流

iOS Safari（18.6、26.0）不能对 `ReadableStream` 使用 `for await`。SDK 为它返回的流（`stdout`、`stderr`、`pod.console.readable`、`fs.createReadStream`、`net.connect` 的套接字）加上了异步迭代，所以 `for await (const c of p.stdout)` 在任何地方都可用。对于其他流，请使用 `for await (const c of iterate(stream))`（`iterate` 由 SDK 导出）。

`stdout`、`stderr` 和 `fs.createReadStream` 的数据块各自拥有独立的缓冲区（而不是某个更大缓冲区的视图），因此可以直接写入 `FileSystemWritableFileStream`。

## 客户机控制台

`pod.console` 是客户机的控制台（hvc0），以 `{ readable, writable }` 字节流的形式提供：内核和 init 的消息。`engine.onConsole`（或 `bootPod({ onConsole })`）从第一个字节开始接收它的输出，例如用于显示启动信息。

## 代理程序重启

进程由客户机代理程序启动。当代理程序被杀死或内存耗尽（pod-init 会在一秒后重新启动它），或者它的数据流中断时，它会开始一个新的会话，之前运行的进程都已结束：进程的 `exit` 以 `AGENT_RESTARTED` reject（其输出流也随之出错），等待它的 `pod.fs` 调用和其他请求同样如此。请重试需要的操作：pod 会在新会话中继续运行。共享的工作区（`/workspace`）不受影响。

```js
pod.on("agent-restart", ({ session, ended, final, reason }) => {
  // session：第一次重启时为 2；ended：随上一个会话结束的进程数。
  if (final) console.warn(`pod lost: ${reason}`); // 之后的每次调用都会以 AGENT_RESTARTED 失败：请重新启动它
});
```

当 pod 无法继续时，`final` 为 true：代理程序在一分钟内重启超过 `engine.agentRestarts` 次（默认 3；0 表示第一次重启就结束 pod）、以另一个代理程序的身份回来，或者版本早于 0.3。如果重启发生在磁盘快照的过程中，该快照会以 `AGENT_RESTARTED` 失败且不会保留。`Pod.boot` 运行期间发生重启会导致启动失败。

## 隐藏的页面

浏览器会限制隐藏页面。Chromium 和 Firefox 以大约 1 Hz 的频率运行隐藏页面主线程上的定时器，因此 SDK 在 Worker 中泵送控制台、代理程序和 QMP 的环形缓冲区（`engine.pumps`，默认 `"worker"`），客户机保持原有速度。Safari 会在大约 7 秒后完全冻结后台标签页的 JavaScript：pod、代理程序连接和待处理的命令都会停止，直到标签页再次可见。这是 WebKit 平台的行为，页面中的任何代码都无法让它继续运行。

命令和启动的超时只计算页面可见的时间，因此在后台标签页中使用的 pod 不会因为它从未获得的时间而失败。页面主线程繁忙的时间（应用的长任务，例如 IDE 的启动）也不计入，这类任务会推迟 SDK 一侧对代理程序和引擎的处理：繁忙的页面会让启动变慢，但不会让它失败（[执行源](/zh-cn/docs/guides/execution-origin/)中的“主线程繁忙”）。
