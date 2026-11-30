import { createContext, useContext } from 'react';

/** Per-application icon weight; explicit icon props still take precedence. */
export const DEFAULT_ICON_STROKE_WIDTH = 1.5;
export const IconStrokeContext = createContext(DEFAULT_ICON_STROKE_WIDTH);
export const useIconStroke = () => useContext(IconStrokeContext);
