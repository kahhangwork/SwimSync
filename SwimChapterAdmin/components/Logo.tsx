import { cn } from "@/lib/utils";

const STANDARD = [
  "M0 297V231C0 201 48 197 89 178C131 159 151 117 196 90C224 73 251 62 282 62C326 62 363 90 363 120Q363 126 361 131Q358 136 356 130C351 113 330 102 305 102C273 102 249 125 249 151C249 173 266 189 294 193Q301 194 294 196C225 201 161 238 161 284Q161 295 166 306Q169 313 162 309C120 279 57 275 4 300Q0 302 0 297Z",
  "M187 317C205 256 270 209 337 209C363 209 384 215 384 231V297Q384 302 380 300C315 273 242 280 192 321Q185 326 187 317Z",
];
const SMALL = [
  "M0 295V229C0 199 48 195 89 176C133 156 153 115 196 88C224 71 252 61 282 61C329 61 366 90 366 121Q366 134 361 140Q357 144 354 136C348 119 328 105 302 105C269 105 246 124 246 147C246 166 258 178 276 182Q288 185 276 189C202 199 143 236 143 281Q143 293 148 303Q152 313 142 308C102 284 50 280 7 301Q0 304 0 295Z",
  "M198 312C220 257 276 218 339 218C366 218 384 224 384 242V295Q384 304 377 301C319 277 255 285 207 322Q192 332 198 312Z",
];

export function LogoMark({ className, size = "sm" }: { className?: string; size?: "sm" | "lg" }) {
  return (
    <svg viewBox="0 0 384 384" className={cn("h-full w-full", className)} fill="currentColor" aria-hidden="true" focusable="false">
      {(size === "lg" ? STANDARD : SMALL).map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}

export function Logo({
  size = "sm",
  className,
}: {
  size?: "sm" | "lg";
  className?: string;
}) {
  const box = size === "lg" ? "h-14 w-14 rounded-2xl" : "h-9 w-9 rounded-xl";
  const inner = size === "lg" ? "h-10 w-10" : "h-6 w-6";

  return (
    <div
      className={cn(
        "flex shrink-0 items-center justify-center bg-primary",
        box,
        className
      )}
    >
      <LogoMark size={size} className={cn(inner, "text-white")} />
    </div>
  );
}
