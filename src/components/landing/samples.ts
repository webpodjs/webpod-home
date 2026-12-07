export const install =
  "npm install @webpodjs/sdk @webpodjs/vite-plugin @webpodjs/react @webpodjs/fs-worker @webpodjs/net-worker @xterm/xterm";

export const react = `import "@xterm/xterm/css/xterm.css";
import { bootPod, preview } from "virtual:webpod";
import { PodPreview, PodProvider, PodTerminal } from "@webpodjs/react";

const server = \`require("http")
  .createServer((req, res) => res.end("Hello from webpod!"))
  .listen(3000);\`;

export default function App() {
  return (
    <PodProvider
      boot={async () => {
        const pod = await bootPod({ image: "node", id: "quickstart" });
        await pod.fs.writeFile("/workspace/server.js", server);
        pod.spawn("node", ["/workspace/server.js"]);
        return pod;
      }}
      preview={preview}
      fallback={<p>Booting pod…</p>}
    >
      <PodTerminal />
      <PodPreview port={3000} />
    </PodProvider>
  );
}`;

export const sdk = `import { bootPod, preview } from "virtual:webpod";

const pod = await bootPod({ image: "node" });
const { stdout } = await pod.exec("node", ["-e", "console.log(6 * 7)"]);
console.log(stdout); // "42\\n"

await pod.fs.writeFile("/workspace/hello.txt", "Hello, webpod!");
const previewUrl = await pod.net.expose(3000, preview);`;

export const vite = `import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import webpod from "@webpodjs/vite-plugin";

export default defineConfig({
  plugins: [
    react(),
    webpod({
      engine: "/path/to/engine-dist",
      images: { node: "/path/to/images/node" },
    }),
  ],
});`;
