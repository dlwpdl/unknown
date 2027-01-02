// Build-time copy (scripts/finish-public-web.mjs, prerender-public-posts.mjs) ships outside the app root.
// Moving that node into an empty element React renders keeps it visible in the page layout after hydration;
// React never renders children into the slot, so it leaves the adopted node alone.
export function adoptStatic(id: string) {
  return (slot: HTMLElement | null) => {
    const node = slot && globalThis.document?.getElementById?.(id);
    if (node && node.parentNode !== slot) slot.appendChild(node);
  };
}

// For a slot the build fills itself (fillStaticSlot in scripts/finish-public-web.mjs), so nothing on screen moves later.
// React keeps what it finds there only while this is the same object on every render.
export const BUILD_FILLED = { __html: '' };
