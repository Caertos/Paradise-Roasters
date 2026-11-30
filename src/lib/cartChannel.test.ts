import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeBroadcastChannel } from "../auth/testBroadcastChannel";
import { openCartChannel } from "./cartChannel";

afterEach(() => {
  FakeBroadcastChannel.reset();
  vi.unstubAllGlobals();
});

describe("openCartChannel", () => {
  beforeEach(() => {
    vi.stubGlobal("BroadcastChannel", FakeBroadcastChannel);
  });

  it("uses the paradise-cart channel", () => {
    openCartChannel(vi.fn());

    expect(FakeBroadcastChannel.open("paradise-cart")).toHaveLength(1);
  });

  it("tells other tabs the cart changed but not the sender", async () => {
    const senderSeen = vi.fn();
    const receiverSeen = vi.fn();
    const sender = openCartChannel(senderSeen);
    openCartChannel(receiverSeen);

    sender.post();

    await vi.waitFor(() => expect(receiverSeen).toHaveBeenCalledTimes(1));
    expect(senderSeen).not.toHaveBeenCalled();
  });

  it("ignores messages that are not cart messages", async () => {
    const seen = vi.fn();
    openCartChannel(seen);
    const foreign = new FakeBroadcastChannel("paradise-cart");

    foreign.postMessage({ type: "logout" });
    foreign.postMessage("changed");
    foreign.postMessage({ type: "changed" });

    await vi.waitFor(() => expect(seen).toHaveBeenCalledTimes(1));
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(seen).toHaveBeenCalledTimes(1);
  });

  it("stops delivering and posting after close", async () => {
    const seen = vi.fn();
    const channel = openCartChannel(seen);
    const other = openCartChannel(vi.fn());

    channel.close();
    channel.close();
    other.post();
    expect(() => channel.post()).not.toThrow();

    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(seen).not.toHaveBeenCalled();
    expect(FakeBroadcastChannel.open("paradise-cart")).toHaveLength(1);
  });

  it("is a no-op without BroadcastChannel", () => {
    vi.stubGlobal("BroadcastChannel", undefined);

    const channel = openCartChannel(vi.fn());

    expect(() => {
      channel.post();
      channel.close();
    }).not.toThrow();
  });
});
