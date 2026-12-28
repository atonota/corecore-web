import { createContext, useContext, useEffect } from 'react';

interface UploadWait {
  /** Counts one running upload. The returned function ends it. */
  track: () => () => void;
  /** Grows when the draft is thrown away. An upload of an earlier round no longer counts. */
  round: number;
}

const UploadWaitContext = createContext<UploadWait | undefined>(undefined);

export const UploadWaitProvider = UploadWaitContext.Provider;

export const useUploadRound = (): number => useContext(UploadWaitContext)?.round ?? 0;

/**
 * Makes the form wait while a file is uploaded. The wait ends with the upload, and also when the
 * field leaves the page.
 */
export function useUploadWait(uploading: boolean): void {
  const track = useContext(UploadWaitContext)?.track;
  useEffect(() => (uploading ? track?.() : undefined), [track, uploading]);
}
