import { createContext, useContext } from "react";

const Entrances = createContext(true);

/**
 * Turns off the staggered entrances inside it. A page that slides in arrives complete: details that
 * also faded in would leave it looking empty while it moves.
 */
export const EntranceProvider = Entrances.Provider;

export const useEntrances = () => useContext(Entrances);
