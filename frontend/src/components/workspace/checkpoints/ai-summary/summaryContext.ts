import { createContext } from 'react';

export interface SummaryActions {
  /** Opens a submitted file, at a page or slide when one is given (the page of a quoted sentence). */
  onOpenFile?: (file: { id: string; name: string }, page?: number) => void;
  /** Puts a passage into the comment box of the checkpoint. */
  onQuote?: (text: string) => void;
}

// Quotes appear deep inside the lists; the actions reach them through context instead of through every list.
export const SummaryActionsContext = createContext<SummaryActions>({});
