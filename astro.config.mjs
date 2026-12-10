// @ts-check
import { defineConfig } from "astro/config";
import starlight from "@astrojs/starlight";
import starlightLinksValidator from "starlight-links-validator";

export default defineConfig({
  site: "https://webpodjs.com",
  trailingSlash: "ignore",
  integrations: [
    starlight({
      title: "WebPod",
      description: "Open-source Linux containers in the browser, built with Rust and TypeScript.",
      logo: { src: "./src/assets/logo.svg", replacesTitle: false },
      favicon: "/favicon.svg",
      defaultLocale: "root",
      locales: {
        root: { label: "English", lang: "en" },
        "zh-cn": { label: "简体中文", lang: "zh-CN" },
      },
      social: [
        { icon: "github", label: "GitHub", href: "https://github.com/webpodjs/webpod" },
      ],
      editLink: {
        baseUrl: "https://github.com/webpodjs/webpod-home/edit/main/",
      },
      customCss: ["./src/styles/theme.css"],
      // npm run build fails on a broken internal link (a page, or a heading's anchor).
      plugins: [starlightLinksValidator()],
      sidebar: [
        { label: "Overview", translations: { "zh-CN": "概览" }, link: "/docs/" },
        {
          label: "Getting Started",
          translations: { "zh-CN": "快速开始" },
          items: [{ autogenerate: { directory: "docs/start" } }],
        },
        {
          label: "Guides",
          translations: { "zh-CN": "指南" },
          items: [{ autogenerate: { directory: "docs/guides" } }],
        },
        {
          label: "Reference",
          translations: { "zh-CN": "参考" },
          items: [{ autogenerate: { directory: "docs/reference" } }],
        },
        {
          label: "Resources",
          translations: { "zh-CN": "资源" },
          items: [{ autogenerate: { directory: "docs/resources" } }],
        },
        {
          label: "Release Notes",
          translations: { "zh-CN": "发布日志" },
          collapsed: true,
          items: [{ autogenerate: { directory: "docs/release-notes" } }],
        },
      ],
    }),
  ],
});
