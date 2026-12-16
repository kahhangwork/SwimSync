declare module "jsr:@std/assert@*" {
  export * from "deno-assert-shim";
}
declare module "https://deno.land/std*" {
  export * from "deno-assert-shim";
}
declare module "deno-assert-shim" {
  export function assert(value: unknown, message?: string): asserts value;
  export function assertFalse(value: unknown, message?: string): void;
  export function assertEquals(actual: unknown, expected: unknown, message?: string): void;
  export function assertNotEquals(actual: unknown, expected: unknown, message?: string): void;
  export function assertStringIncludes(actual: string, expected: string, message?: string): void;
  export function assertRejects(run: () => PromiseLike<unknown>, ...rest: unknown[]): Promise<Error>;
}
interface DenoTestContext {
  step(name: string, run: (t: DenoTestContext) => unknown): Promise<boolean>;
}
declare const Deno: {
  env: { get(name: string): string | undefined };
  exit(code?: number): never;
  serve(handler: (req: Request) => Response | Promise<Response>): void;
  test(name: string, run: (t: DenoTestContext) => unknown): void;
  readDir(path: string | URL): AsyncIterable<{ name: string; isFile: boolean; isDirectory: boolean }>;
  readDirSync(path: string | URL): Iterable<{ name: string; isFile: boolean; isDirectory: boolean }>;
  readTextFile(path: string | URL): Promise<string>;
  readTextFileSync(path: string | URL): string;
  writeTextFile(path: string | URL, text: string): Promise<void>;
};
