// In development, @openuidev/react-lang 1.3.1 mounts the OpenUI inspector as
// soon as it loads, and the inspector fetches its code from cdn.jsdelivr.net.
// The package skips the mount when this flag is already set, so Daykeel sets
// it first and keeps every request on this device.
(globalThis as Record<symbol, unknown>)[
  Symbol.for("openui.devtools.autoMount")
] = true;
