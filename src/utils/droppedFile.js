let _droppedFiles = null;
let _droppedFor = null;

/**
 * Fired on `window` when files are dropped onto a tool that is already open.
 * The hash does not change in that case, so nothing remounts to pick the files
 * up — the mounted DropZone listens for this instead.
 */
export const DROPPED_FILES_EVENT = 'rdm:files-dropped';

export function setDroppedFiles(files, toolId = null) {
  _droppedFiles = files;
  _droppedFor = toolId;
}

/**
 * Forget files that were dropped for some other tool. App calls this on every
 * route change, so a file nothing collected cannot turn up in a tool the person
 * opens later.
 */
export function discardDroppedFilesUnlessFor(toolId) {
  if (_droppedFor !== toolId) _droppedFiles = null;
}

/** True while files are waiting for a DropZone to collect them. */
export function hasPendingDroppedFiles() {
  return _droppedFiles !== null && _droppedFiles.length > 0;
}

export function getDroppedFiles() {
  const f = _droppedFiles;
  _droppedFiles = null;
  return f;
}
