import { defineRouteMiddleware } from "@astrojs/starlight/route-data";
import { SECTIONS, menuFor, neighbours, sectionOf } from "./sections.mjs";

export const onRequest = defineRouteMiddleware((context) => {
  const section = sectionOf(context.url.pathname);
  if (!section) return;
  const route = context.locals.starlightRoute;
  route.sidebar = menuFor(route.sidebar, section);
  route.pagination = neighbours(route.pagination, section);
  route.siteTitle = SECTIONS[section].title;
  route.siteTitleHref = `/${section}/`;
  route.head.push({ tag: "meta", attrs: { "data-pagefind-filter": "section[content]", content: section }, content: "" });
});
