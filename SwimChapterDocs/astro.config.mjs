import starlight from "@astrojs/starlight";
import { defineConfig } from "astro/config";
import { fileURLToPath } from "node:url";
import { MOVED } from "./src/moved.mjs";
import { SECTIONS } from "./src/sections.mjs";

const group = ([label, directory]) => ({ label, items: [{ autogenerate: { directory } }] });

export default defineConfig({
  site: "https://docs.swimchapter.com",
  vite: {
    resolve: {
      alias: [{ find: /^@pagefind\/default-ui$/, replacement: fileURLToPath(new URL("./src/section-search.mjs", import.meta.url)) }],
    },
  },
  integrations: [
    starlight({
      title: "SwimChapter Guides",
      logo: { src: "./src/assets/logo.svg" },
      favicon: "/favicon.svg",
      head: [{ tag: "script", content: MOVED }],
      customCss: ["@fontsource-variable/geist", "./src/styles/swimsync.css"],
      sidebar: Object.values(SECTIONS).flatMap(({ groups, news }) => [
        ...(news ? [{ label: "What's new", link: news }] : []),
        ...Object.entries(groups).map(group),
      ]),
      routeMiddleware: "./src/section-route.ts",
      components: { Search: "./src/components/Search.astro" },
    }),
  ],
});
