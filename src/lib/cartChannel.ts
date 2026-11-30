/**
 * Cross-tab cart notifications over `BroadcastChannel("paradise-cart")`.
 *
 * A logged-in tab tells the others that the server cart changed so they
 * refetch it. Guest tabs do not need this: they follow each other through the
 * `storage` event on the guest cart key. Without `BroadcastChannel` every
 * call is a no-op.
 */

export type CartMessage = { type: "changed" };

export interface CartChannel {
  /** Tells every other tab the cart changed; never delivered to this one. */
  post(): void;
  close(): void;
}

const CHANNEL_NAME = "paradise-cart";
const CHANGED: CartMessage = { type: "changed" };

function isCartMessage(data: unknown): data is CartMessage {
  if (!data || typeof data !== "object") return false;
  return (data as { type?: unknown }).type === "changed";
}

const noopChannel: CartChannel = {
  post() {},
  close() {},
};

export function openCartChannel(onChange: () => void): CartChannel {
  if (typeof BroadcastChannel === "undefined") return noopChannel;

  const channel = new BroadcastChannel(CHANNEL_NAME);
  let closed = false;
  channel.onmessage = (event: MessageEvent) => {
    if (!closed && isCartMessage(event.data)) onChange();
  };

  return {
    post() {
      if (!closed) channel.postMessage(CHANGED);
    },
    close() {
      if (closed) return;
      closed = true;
      channel.onmessage = null;
      channel.close();
    },
  };
}
