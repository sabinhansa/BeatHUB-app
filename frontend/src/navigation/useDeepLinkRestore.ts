import { usePathname, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";

/**
 * Keeps a cold deep link alive through a role shell's loading gate (lane E). The shell renders a
 * loading state instead of its navigator while the session and local data load; when the navigator
 * finally mounts it starts on its initial route (Home or Studio) and the requested nested route,
 * such as /artist/shop, is lost. This remembers the first pathname the shell saw and, once the
 * navigator is mounted (`ready`), replaces to it if navigation landed somewhere else. It runs once
 * per shell mount, and never for the shell's own root paths.
 */
export function useDeepLinkRestore(ready: boolean, roots: readonly string[]): void {
  const router = useRouter();
  const pathname = usePathname();
  const [requested] = useState(pathname);
  const latest = useRef(pathname);
  latest.current = pathname;
  const done = useRef(false);

  useEffect(() => {
    if (!ready || done.current) return;
    done.current = true;
    if (!requested || roots.includes(requested)) return;
    // Let the navigator settle on its initial route first, then compare.
    const timer = setTimeout(() => {
      if (latest.current !== requested) router.replace(requested as never);
    }, 0);
    return () => clearTimeout(timer);
  }, [ready, requested, roots, router]);
}
