import { configureStore } from '@reduxjs/toolkit';
import pageReducer from './slices/pageSlice';
import sessionSlice from './slices/sessionSlice';
import walletsSlice from './slices/walletsSlice';
import chainSlice from './slices/chainSlice';

export const store = configureStore({
    reducer: {
        page: pageReducer,
        session: sessionSlice,
        wallets: walletsSlice,
        chain: chainSlice,
    },
});
