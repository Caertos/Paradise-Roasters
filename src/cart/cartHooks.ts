/**
 * The building blocks of `CartProvider`: guest items mirrored from storage,
 * request ordering, per-scope cancellation, cross-tab sync, the load effect
 * and the write actions.
 */
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from "react";
import {
  addCartItem,
  clearCart,
  EMPTY_CART,
  getCart,
  isAbortError,
  mergeCart,
  quoteCart,
  removeCartItem,
  setCartItemQuantity,
  toApiError,
  type Cart,
  type CartItemInput,
} from "../lib/cartApi";
import { openCartChannel, type CartChannel } from "../lib/cartChannel";
import type { Product } from "../lib/catalogApi";
import {
  guestRejection,
  guestRequestKey,
  isUserScope,
  keptCart,
  notReadyError,
  userRequestKey,
  type Scope,
  type Settled,
  type WriteError,
} from "./cartView";
import {
  addGuestItem,
  clearGuestCart,
  correctGuestItems,
  GUEST_CART_KEY,
  guestItemsKey,
  readGuestCart,
  removeGuestItem,
  setGuestItemQuantity,
  writeGuestCart,
  type GuestCartResult,
} from "./guestCartStorage";

type SetSettled = Dispatch<SetStateAction<Settled | null>>;
type SetWriteError = Dispatch<SetStateAction<WriteError | null>>;
export type CommitGuestItems = (
  next: CartItemInput[],
  skipNonce: number | null,
) => void;
export type ApplyGuestQuote = (
  items: CartItemInput[],
  cart: Cart,
  atNonce: number,
) => void;

interface ScopeEntry {
  scope: Scope;
  controller: AbortController;
}

// --- Guest items -------------------------------------------------------------

/**
 * The stored guest items as state, kept in sync with other tabs through the
 * storage event. `commitGuestItems(next, nonce)` marks `next` as already
 * quoted (under that nonce) so the load effect skips it.
 */
export function useGuestItems() {
  const [guestItems, setGuestItems] = useState<CartItemInput[]>(readGuestCart);
  const guestKey = guestItemsKey(guestItems);
  const guestKeyRef = useRef<string | null>(null);
  const skipKeyRef = useRef<string | null>(null);

  useEffect(() => {
    guestKeyRef.current = guestKey;
  }, [guestKey]);

  const commitGuestItems = useCallback<CommitGuestItems>((next, skipNonce) => {
    const key = guestItemsKey(next);
    if (key === guestKeyRef.current) return;
    guestKeyRef.current = key;
    skipKeyRef.current =
      skipNonce === null || next.length === 0
        ? null
        : guestRequestKey(skipNonce, key);
    setGuestItems(next);
  }, []);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== null && event.key !== GUEST_CART_KEY) return;
      commitGuestItems(readGuestCart(), null);
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [commitGuestItems]);

  return { guestItems, commitGuestItems, skipKeyRef };
}

/** Shows a quote and writes its clamped quantities back to storage. */
export function useApplyGuestQuote(
  commitGuestItems: CommitGuestItems,
  setSettled: SetSettled,
): ApplyGuestQuote {
  return useCallback<ApplyGuestQuote>(
    (items, cart, atNonce) => {
      const corrected = correctGuestItems(items, cart);
      const stored = corrected === items ? items : writeGuestCart(corrected);
      commitGuestItems(stored, atNonce);
      setSettled({
        scope: "guest",
        key: guestRequestKey(atNonce, guestItemsKey(stored)),
        cart,
        status: "success",
        error: null,
      });
    },
    [commitGuestItems, setSettled],
  );
}

// --- Ordering, cancellation, cross-tab ----------------------------------------

/** Numbers requests; a response applies only if no later one already did. */
export function useRequestOrder() {
  const issuedRef = useRef(0);
  const appliedRef = useRef(0);
  const issue = useCallback(() => ++issuedRef.current, []);
  const tryApply = useCallback((seq: number) => {
    if (seq <= appliedRef.current) return false;
    appliedRef.current = seq;
    return true;
  }, []);
  return { issue, tryApply };
}

/**
 * One AbortController per scope: actions use its signal, and a mode change
 * or unmount cancels whatever they still have in flight.
 */
export function useScopeSignal(scope: Scope): RefObject<ScopeEntry | null> {
  const scopeRef = useRef<ScopeEntry | null>(null);
  useEffect(() => {
    const entry: ScopeEntry = { scope, controller: new AbortController() };
    scopeRef.current = entry;
    return () => {
      entry.controller.abort();
      if (scopeRef.current === entry) scopeRef.current = null;
    };
  }, [scope]);
  return scopeRef;
}

/** Logged-in tabs call `onChange` when another tab changes the server cart. */
export function useCartChannel(
  enabled: boolean,
  onChange: () => void,
): RefObject<CartChannel | null> {
  const channelRef = useRef<CartChannel | null>(null);
  useEffect(() => {
    if (!enabled) return;
    const channel = openCartChannel(onChange);
    channelRef.current = channel;
    return () => {
      channel.close();
      if (channelRef.current === channel) channelRef.current = null;
    };
  }, [enabled, onChange]);
  return channelRef;
}

// --- Loading -----------------------------------------------------------------

/**
 * Loads the user's cart, merging any guest items first. On a successful
 * merge the guest cart is cleared; on failure it stays so nothing is lost.
 */
function loadUserCart(
  signal: AbortSignal,
  commitGuestItems: CommitGuestItems,
  channelRef: RefObject<CartChannel | null>,
): Promise<Cart> {
  const pending = readGuestCart();
  if (pending.length === 0) return getCart(signal);
  return mergeCart(pending, signal).then((cart) => {
    if (!signal.aborted) {
      clearGuestCart();
      commitGuestItems([], null);
      channelRef.current?.post();
    }
    return cart;
  });
}

interface LoaderOptions {
  scope: Scope;
  requestKey: string | null;
  nonce: number;
  skipKeyRef: RefObject<string | null>;
  channelRef: RefObject<CartChannel | null>;
  issue: () => number;
  tryApply: (seq: number) => boolean;
  commitGuestItems: CommitGuestItems;
  applyGuestQuote: ApplyGuestQuote;
  setSettled: SetSettled;
}

/** Fetches whatever `requestKey` describes: a quote or the user's cart. */
export function useCartLoader({
  scope,
  requestKey,
  nonce,
  skipKeyRef,
  channelRef,
  issue,
  tryApply,
  commitGuestItems,
  applyGuestQuote,
  setSettled,
}: LoaderOptions): void {
  useEffect(() => {
    if (requestKey === null) return;
    const skip = skipKeyRef.current === requestKey;
    skipKeyRef.current = null;
    if (skip) return;

    const controller = new AbortController();
    const { signal } = controller;
    const seq = issue();
    const current = () => !signal.aborted && tryApply(seq);
    const fail = (error: unknown) => {
      if (isAbortError(error) || !current()) return;
      const apiError = toApiError(error);
      setSettled((previous) => ({
        scope,
        key: requestKey,
        cart: keptCart(previous, scope),
        status: "error",
        error: apiError,
      }));
    };

    if (scope === "guest") {
      const items = readGuestCart();
      quoteCart(items, signal).then((cart) => {
        if (current()) applyGuestQuote(items, cart, nonce);
      }, fail);
    } else {
      loadUserCart(signal, commitGuestItems, channelRef).then((cart) => {
        if (current()) {
          setSettled({
            scope,
            key: requestKey,
            cart,
            status: "success",
            error: null,
          });
        }
      }, fail);
    }

    return () => controller.abort();
  }, [
    scope,
    requestKey,
    nonce,
    skipKeyRef,
    channelRef,
    issue,
    tryApply,
    commitGuestItems,
    applyGuestQuote,
    setSettled,
  ]);
}

// --- Writes ------------------------------------------------------------------

interface WriterOptions {
  scope: Scope;
  nonce: number;
  scopeRef: RefObject<ScopeEntry | null>;
  channelRef: RefObject<CartChannel | null>;
  issue: () => number;
  tryApply: (seq: number) => boolean;
  setSettled: SetSettled;
  setWriteError: SetWriteError;
}

/** The current scope's signal, or `null` when `matches` is false or the scope changed. */
function signalFor(
  scopeRef: RefObject<ScopeEntry | null>,
  scope: Scope,
  matches: boolean,
): AbortSignal | null {
  const entry = scopeRef.current;
  if (!matches || !entry || entry.scope !== scope) return null;
  return entry.controller.signal;
}

/** Runs a user write and replaces the cart with its response. */
function useUserWrite({
  scope,
  nonce,
  scopeRef,
  channelRef,
  issue,
  tryApply,
  setSettled,
  setWriteError,
}: WriterOptions) {
  return useCallback(
    (request: (signal: AbortSignal) => Promise<Cart>): Promise<Cart> => {
      const signal = signalFor(scopeRef, scope, isUserScope(scope));
      if (!signal) return Promise.reject(notReadyError());
      const seq = issue();
      const key = userRequestKey(scope, nonce);
      setWriteError(null);
      return request(signal).then(
        (cart) => {
          if (signal.aborted) return cart;
          channelRef.current?.post();
          if (tryApply(seq)) {
            setSettled({ scope, key, cart, status: "success", error: null });
          }
          return cart;
        },
        (error: unknown) => {
          const apiError = toApiError(error);
          if (!signal.aborted && !isAbortError(error)) {
            setWriteError({ scope, error: apiError });
          }
          throw apiError;
        },
      );
    },
    [
      scope,
      nonce,
      scopeRef,
      channelRef,
      issue,
      tryApply,
      setSettled,
      setWriteError,
    ],
  );
}

interface GuestWriterOptions extends WriterOptions {
  commitGuestItems: CommitGuestItems;
  applyGuestQuote: ApplyGuestQuote;
}

/**
 * Runs a guest write: stores the new items, quotes them and shows the
 * quote. When `touched` could not take its quantity (stock, visibility),
 * the previous items are restored and the write rejects like the API's 422.
 */
function useGuestWrite({
  scope,
  nonce,
  scopeRef,
  issue,
  tryApply,
  setWriteError,
  commitGuestItems,
  applyGuestQuote,
}: GuestWriterOptions) {
  return useCallback(
    (
      update: (items: CartItemInput[]) => GuestCartResult,
      touched: number | null,
    ): Promise<Cart> => {
      const signal = signalFor(scopeRef, scope, scope === "guest");
      if (!signal) return Promise.reject(notReadyError());
      const previous = readGuestCart();
      const result = update(previous);
      if (!result.ok) {
        setWriteError({ scope, error: result.error });
        return Promise.reject(result.error);
      }
      setWriteError(null);

      const stored = writeGuestCart(result.items);
      const seq = issue();
      if (stored.length === 0) {
        tryApply(seq);
        commitGuestItems(stored, null);
        return Promise.resolve(EMPTY_CART);
      }
      commitGuestItems(stored, nonce);

      const storedKey = guestItemsKey(stored);
      const fail = (
        error: ReturnType<typeof toApiError>,
        restore: CartItemInput[],
      ) => {
        // Restore only if no newer write replaced what this one stored.
        if (guestItemsKey(readGuestCart()) === storedKey) {
          commitGuestItems(writeGuestCart(restore), null);
        }
        setWriteError({ scope, error });
        throw error;
      };

      return quoteCart(stored, signal).then(
        (cart) => {
          if (signal.aborted) return cart;
          const rejection =
            touched === null ? null : guestRejection(cart, touched);
          if (rejection) fail(rejection, correctGuestItems(previous, cart));
          if (tryApply(seq)) applyGuestQuote(stored, cart, nonce);
          return cart;
        },
        (error: unknown) => {
          const apiError = toApiError(error);
          if (signal.aborted || isAbortError(error)) throw apiError;
          return fail(apiError, previous);
        },
      );
    },
    [
      scope,
      nonce,
      scopeRef,
      issue,
      tryApply,
      setWriteError,
      commitGuestItems,
      applyGuestQuote,
    ],
  );
}

/** `add`, `setQuantity`, `remove` and `clear` for the current scope. */
export function useCartActions(options: GuestWriterOptions) {
  const runUser = useUserWrite(options);
  const runGuest = useGuestWrite(options);
  const isGuest = options.scope === "guest";

  const add = useCallback(
    (product: Product, quantity = 1) =>
      isGuest
        ? runGuest(
            (items) => addGuestItem(items, product.id, quantity),
            product.id,
          )
        : runUser((signal) => addCartItem(product.id, quantity, signal)),
    [isGuest, runGuest, runUser],
  );

  const setQuantity = useCallback(
    (productId: number, quantity: number) =>
      isGuest
        ? runGuest(
            (items) => setGuestItemQuantity(items, productId, quantity),
            quantity > 0 ? productId : null,
          )
        : runUser((signal) => setCartItemQuantity(productId, quantity, signal)),
    [isGuest, runGuest, runUser],
  );

  const remove = useCallback(
    (productId: number) =>
      isGuest
        ? runGuest(
            (items) => ({ ok: true, items: removeGuestItem(items, productId) }),
            null,
          )
        : runUser((signal) => removeCartItem(productId, signal)),
    [isGuest, runGuest, runUser],
  );

  const clear = useCallback(
    () =>
      isGuest
        ? runGuest(() => ({ ok: true, items: [] }), null)
        : runUser((signal) => clearCart(signal)),
    [isGuest, runGuest, runUser],
  );

  return { add, setQuantity, remove, clear };
}
