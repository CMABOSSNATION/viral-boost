import { createContext, useContext } from 'react';

/** Where music links point: '' on the main site, '/m' inside the Viral Boost Music app, so the app never wanders out of its own pages. */
const BaseCtx = createContext('');
export const BaseProvider = BaseCtx.Provider;
export const useBase = () => useContext(BaseCtx);
