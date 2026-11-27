import {
  initialNetwork,
  requireNetwork,
  type NetworkId,
} from "../networks/catalog";
/** A request captures both network ID and epoch before any async derivation. */
export class NetworkSession {
  private id: NetworkId;
  private epoch = 0;
  constructor(id: NetworkId = initialNetwork().id) {
    this.id = requireNetwork(id).id;
  }
  select(id: unknown) {
    const n = requireNetwork(id);
    if (n.id !== this.id) {
      this.id = n.id;
      this.epoch++;
      return true;
    }
    return false;
  }
  guard(expected: NetworkId) {
    if (this.id !== expected)
      throw Error("Selected network does not match this action");
    const epoch = this.epoch;
    return () => {
      if (this.id !== expected || epoch !== this.epoch)
        throw Error("Network changed. Review this action again.");
    };
  }
}
