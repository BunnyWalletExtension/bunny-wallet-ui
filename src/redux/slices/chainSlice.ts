import { createSlice, type PayloadAction } from "@reduxjs/toolkit";
import { initialNetwork, NETWORKS } from "../../networks/catalog";
const initial = initialNetwork();
const chainSlice = createSlice({
  name: "chain",
  initialState: {
    curr: initial.name,
    rpc: initial.rpc,
    locks: {} as Record<string, true>,
  },
  reducers: {
    selectNetwork(state, action: PayloadAction<string>) {
      if (Object.keys(state.locks).length) return;
      const n = NETWORKS.find((n) => n.id === action.payload && n.enabled);
      if (n) {
        state.curr = n.name;
        state.rpc = n.rpc;
      }
    },
    changeCurrentChain(state, action: PayloadAction<string>) {
      if (Object.keys(state.locks).length) return;
      const n = NETWORKS.find((n) => n.name === action.payload && n.enabled);
      if (n) {
        state.curr = n.name;
        state.rpc = n.rpc;
      }
    },
    changeRpc(state, action: PayloadAction<string>) {
      const n = NETWORKS.find((n) => n.name === state.curr && n.enabled);
      if (n?.rpc === action.payload) state.rpc = n.rpc;
    },
    lockNetwork(state, action: PayloadAction<string>) {
      state.locks[action.payload] = true;
    },
    unlockNetwork(state, action: PayloadAction<string>) {
      delete state.locks[action.payload];
    },
  },
});
export const {
  selectNetwork,
  changeCurrentChain,
  changeRpc,
  lockNetwork,
  unlockNetwork,
} = chainSlice.actions;
export default chainSlice.reducer;
