import { newAddressFor } from "./lib/movedAddress";

const moved = typeof window !== "undefined" && window.location ? newAddressFor(window.location) : null;

if (moved) window.location.replace(moved);
else require("expo-router/entry");
