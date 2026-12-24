import starlight from "@astrojs/starlight";
import { defineConfig } from "astro/config";

const group = (label, directory, collapsed = false) => ({ label, collapsed, items: [{ autogenerate: { directory } }] });

export default defineConfig({
  site: "https://docs.swimsync.sg",
  integrations: [
    starlight({
      title: "SwimSync Guides",
      logo: { src: "./src/assets/logo.svg" },
      favicon: "/favicon.svg",
      customCss: ["@fontsource-variable/geist", "./src/styles/swimsync.css"],
      sidebar: [
        group("Parents", "parent"),
        group("Coaches", "coach"),
        group("Admins: set up", "admin/set-up"),
        group("Admins: children", "admin/children"),
        group("Admins: lessons", "admin/lessons"),
        group("Admins: money", "admin/money"),
      ],
    }),
  ],
});
