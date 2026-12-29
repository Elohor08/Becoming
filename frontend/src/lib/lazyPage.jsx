import { lazy } from "react";

/**
 * Pages download when they're first opened, not all at once (Step 37), so
 * the app starts with a much smaller file.
 *
 * After a new version goes live, an open tab may ask for a page file that no
 * longer exists. Then the page reloads once to pick up the new version; if it
 * still fails (say, offline and never opened before), the error shows.
 */
const RELOADED = "becoming_chunk_reload";

export function lazyPage(loader, name = "default") {
  let promise = null;
  const load = () => {
    promise ??= loader()
      .then((module) => {
        sessionStorage.removeItem(RELOADED);
        return { default: module[name] };
      })
      .catch((error) => {
        promise = null;
        if (navigator.onLine !== false && !sessionStorage.getItem(RELOADED)) {
          sessionStorage.setItem(RELOADED, "1");
          window.location.reload();
          return new Promise(() => {}); // Wait for the reload.
        }
        throw error;
      });
    return promise;
  };
  const Page = lazy(load);
  Page.preload = load;
  return Page;
}

/** Shown for the moment a page's file is downloading. */
export function PageLoading() {
  return (
    <div role="status" aria-label="Loading" className="flex min-h-[40vh] items-center justify-center">
      <span className="h-7 w-7 animate-spin rounded-full border-[3px] border-[#F1E6DA] border-t-coral" aria-hidden="true" />
    </div>
  );
}
