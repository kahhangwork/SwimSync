export const SECTIONS = {
  parent: { title: "SwimChapter for parents", groups: { "Parent guides": "parent" } },
  coach: { title: "SwimChapter for coaches", groups: { "Coach guides": "coach" } },
  admin: {
    title: "SwimChapter for admins",
    news: "/admin/whats-new/",
    groups: { "Set up": "admin/set-up", Children: "admin/children", Lessons: "admin/lessons", Money: "admin/money" },
  },
};

export const sectionOf = (path) => {
  const first = path.split("/").find(Boolean);
  return Object.hasOwn(SECTIONS, first ?? "") ? first : undefined;
};

const belongs = (item, section) =>
  item.type === "group" ? item.entries.some((entry) => belongs(entry, section)) : sectionOf(item.href) === section;

export const menuFor = (sidebar, section) => sidebar.filter((item) => belongs(item, section));

export const neighbours = ({ prev, next }, section) => ({
  prev: prev && belongs(prev, section) ? prev : undefined,
  next: next && belongs(next, section) ? next : undefined,
});
