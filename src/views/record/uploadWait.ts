import { createContext, useContext, useEffect } from 'react';

/** Counts one running upload. The returned function ends it. */
type TrackUpload = () => () => void;

const UploadWaitContext = createContext<TrackUpload | undefined>(undefined);

export const UploadWaitProvider = UploadWaitContext.Provider;

/**
 * Makes the form wait while a file is uploaded. The wait ends with the upload, and also when the
 * field leaves the page.
 */
export function useUploadWait(uploading: boolean): void {
  const track = useContext(UploadWaitContext);
  useEffect(() => (uploading ? track?.() : undefined), [track, uploading]);
}
