import { useCallback, useState, type ReactNode } from "react";
import { useAuth } from "../auth/useAuth";
import { CartContext } from "./cartContext";
import {
  useApplyGuestQuote,
  useCartActions,
  useCartChannel,
  useCartLoader,
  useGuestItems,
  useRequestOrder,
  useScopeSignal,
} from "./cartHooks";
import { readGuestCart } from "./guestCartStorage";
import {
  isUserScope,
  requestKeyOf,
  scopeOf,
  viewOf,
  type Settled,
  type WriteError,
} from "./cartView";

/**
 * Cart state for guests (localStorage + `/cart/quote`) and users (server
 * cart). Must sit inside `AuthProvider`: it waits for auth to settle, merges
 * the guest cart once on login and shows the empty guest cart after logout.
 */
export function CartProvider({ children }: { children: ReactNode }) {
  const { status: authStatus, user } = useAuth();
  const scope = scopeOf(authStatus, user?.email);

  const [nonce, setNonce] = useState(0);
  const [settled, setSettled] = useState<Settled | null>(null);
  const [writeError, setWriteError] = useState<WriteError | null>(null);
  const { guestItems, commitGuestItems, skipKeyRef } = useGuestItems();
  const { issue, tryApply } = useRequestOrder();
  const scopeRef = useScopeSignal(scope);
  const refetch = useCallback(() => setNonce((n) => n + 1), []);
  const channelRef = useCartChannel(isUserScope(scope), refetch);
  const applyGuestQuote = useApplyGuestQuote(commitGuestItems, setSettled);
  const requestKey = requestKeyOf(scope, guestItems, nonce);

  useCartLoader({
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
  });

  const { add, setQuantity, remove, clear } = useCartActions({
    scope,
    nonce,
    scopeRef,
    channelRef,
    issue,
    tryApply,
    setSettled,
    setWriteError,
    commitGuestItems,
    applyGuestQuote,
  });

  const reload = useCallback(() => {
    setWriteError(null);
    commitGuestItems(readGuestCart(), null);
    refetch();
  }, [commitGuestItems, refetch]);

  const { cart, status, error } = viewOf(
    scope,
    requestKey,
    settled,
    writeError,
  );

  return (
    <CartContext.Provider
      value={{
        cart,
        status,
        error,
        units: cart?.summary.units ?? 0,
        add,
        setQuantity,
        remove,
        clear,
        reload,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}
