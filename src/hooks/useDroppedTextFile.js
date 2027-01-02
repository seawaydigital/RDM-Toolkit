import { useEffect, useRef } from 'react';
import { getDroppedFiles, DROPPED_FILES_EVENT } from '../utils/droppedFile';
import { readTextFile } from '../utils/csvEncoding';

/**
 * Collects a file dropped anywhere on the page for a tool that has a text box
 * instead of a drop zone. Without it the file waits unseen, and the next tool
 * that does have a drop zone picks it up.
 */
export function useDroppedTextFile(onText) {
  const callback = useRef(onText);
  useEffect(() => { callback.current = onText; });
  useEffect(() => {
    function collect() {
      const file = getDroppedFiles()?.[0];
      if (!file) return;
      readTextFile(file)
        .then(text => callback.current(text, file))
        .catch(() => callback.current(null, file));
    }
    collect();
    window.addEventListener(DROPPED_FILES_EVENT, collect);
    return () => window.removeEventListener(DROPPED_FILES_EVENT, collect);
  }, []);
}
