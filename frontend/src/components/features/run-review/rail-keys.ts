import type { KeyboardEvent } from "react";

/**
 * Arrow keys on the rail follow what is on screen (design.md §9): left and right on the
 * horizontal rail, mirrored in Arabic; up and down on the vertical one (below `lg`). Home and
 * End jump to the ends. Stations are the `[data-station]` buttons; the arrows do not wrap.
 */
export function moveAlongRail(event: KeyboardEvent<HTMLElement>) {
  if (event.altKey || event.ctrlKey || event.metaKey) return;
  const rail = event.currentTarget;
  const stations = [...rail.querySelectorAll<HTMLElement>("[data-station]")];
  const at = stations.indexOf(event.target as HTMLElement);
  if (at < 0) return;
  const horizontal = window.matchMedia("(min-width: 64rem)").matches;
  const rtl = rail.closest("[dir]")?.getAttribute("dir") === "rtl";
  const [back, forward] = !horizontal
    ? ["ArrowUp", "ArrowDown"]
    : rtl
      ? ["ArrowRight", "ArrowLeft"]
      : ["ArrowLeft", "ArrowRight"];
  const to = {
    [back]: at - 1,
    [forward]: at + 1,
    Home: 0,
    End: stations.length - 1,
  }[event.key];
  if (to === undefined) return;
  event.preventDefault();
  stations[to]?.focus();
}
