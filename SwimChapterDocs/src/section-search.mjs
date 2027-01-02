import { PagefindUI as Search } from "@pagefind/default-ui/npm_dist/mjs/ui-core.mjs";
import { sectionOf } from "./sections.mjs";

export class PagefindUI extends Search {
  constructor(options) {
    super(options);
    this.triggerFilters({ section: sectionOf(location.pathname) });
  }
}
