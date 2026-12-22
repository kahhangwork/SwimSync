import { act, renderHook } from "@testing-library/react";
import { beforeEach, expect, it, type Mock, vi } from "vitest";
import type { PackageSize } from "./packageSizes";

let read: Mock;
vi.mock("./packageSizes.repo", () => ({ readPackageSizes: (...args: unknown[]) => read(...args) }));

import { usePackageSizes } from "./packageSizes.hook";

const named = (id: string) => [{ id }] as PackageSize[];
const open = (parents = ["p1"]) =>
  renderHook(({ parents, list }) => usePackageSizes(list, parents), { initialProps: { parents, list: 1 } });
const settle = () => act(async () => {});

beforeEach(() => { read = vi.fn().mockResolvedValue(named("first")); });

it("reads nothing when no family on the list holds a package", async () => {
  const { result, rerender } = open([]);
  rerender({ parents: [], list: 2 });
  await settle();
  expect(read).not.toHaveBeenCalled();
  expect(result.current).toEqual([]);
});

it("asks for each family on the list once", async () => {
  open(["p2", "p1", "p2"]);
  await settle();
  expect(read.mock.calls).toEqual([[["p1", "p2"]]]);
});

it("reads again with each new list, and only then", async () => {
  const { result, rerender } = open();
  await settle();
  rerender({ parents: ["p1"], list: 1 });
  expect(read).toHaveBeenCalledTimes(1);
  read.mockResolvedValue(named("second"));
  rerender({ parents: ["p1"], list: 2 });
  await settle();
  expect(result.current).toEqual(named("second"));
});

it("never lends the last list's sizes to a new one still loading", async () => {
  const { result, rerender } = open();
  await settle();
  expect(result.current).toEqual(named("first"));
  read.mockReturnValue(new Promise(() => {}));
  rerender({ parents: ["p1"], list: 2 });
  await settle();
  expect(result.current).toEqual([]);
});

it("ignores a stale reply", async () => {
  let finish!: (rows: PackageSize[]) => void;
  read.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; })).mockResolvedValue(named("second"));
  const { result, rerender } = open();
  rerender({ parents: ["p1"], list: 2 });
  await settle();
  await act(async () => finish(named("first")));
  expect(result.current).toEqual(named("second"));
});

it("has no packages after a failed read, and hands back none once unwanted", async () => {
  const { result, rerender } = open();
  await settle();
  rerender({ parents: [], list: 1 });
  expect(result.current).toEqual([]);
  read.mockRejectedValue(new Error("offline"));
  rerender({ parents: ["p1"], list: 2 });
  await settle();
  expect(result.current).toEqual([]);
});
