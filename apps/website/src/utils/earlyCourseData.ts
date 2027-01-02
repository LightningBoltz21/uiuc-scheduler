export type EarlyCourseData = Record<string, Promise<Response | null>>;

type WindowWithEarlyData = Window & { earlyCourseData?: EarlyCourseData };

/**
 * Picks up a download that `index.html` started before the main script
 * finished loading (see `scripts/slimCourseData.js`), if there is one for
 * `url`. Each download can only be used once.
 */
export default async function takeEarlyResponse(
  url: string
): Promise<Response | null> {
  const pending = (window as WindowWithEarlyData).earlyCourseData;
  if (!pending) return null;

  let target: string;
  try {
    target = new URL(url, document.baseURI).href;
  } catch {
    return null;
  }
  const entry = Object.entries(pending).find(([file]) => {
    try {
      return new URL(file, document.baseURI).href === target;
    } catch {
      return false;
    }
  });
  if (!entry) return null;

  delete pending[entry[0]];
  try {
    const response = await entry[1];
    return response?.ok ? response : null;
  } catch {
    return null;
  }
}
