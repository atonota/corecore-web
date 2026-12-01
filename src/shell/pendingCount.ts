import { createContext, useContext } from 'react';

/**
 * Pending count of the menu badge (mock-up AJA-880, "Bekleyenler").
 * The home page reports the count after each load and decision. The shell keeps one number.
 * Outside the shell the report goes nowhere.
 */
export const PendingCountContext = createContext<(count: number) => void>(() => undefined);

export const useReportPendingCount = () => useContext(PendingCountContext);
