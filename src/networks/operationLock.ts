import { store } from "../redux/store";
import { lockNetwork, unlockNetwork } from "../redux/slices/chainSlice";
export function acquireNetworkLock() {
  const id = crypto.randomUUID();
  store.dispatch(lockNetwork(id));
  let released = false;
  return () => {
    if (!released) {
      released = true;
      store.dispatch(unlockNetwork(id));
    }
  };
}
