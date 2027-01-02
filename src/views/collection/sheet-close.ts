import { createContext, useContext } from 'react';

/** Closes the open bottom sheet; `after` runs once it is closed (CW-P83). */
const SheetClose = createContext<(after?: () => void) => void>((after) => after?.());
export const SheetCloseProvider = SheetClose.Provider;
export const useSheetClose = () => useContext(SheetClose);
