import { INVENTORY_API_URL } from "../../../services/inventoryApi.js";

// Transfer actions on the Inventory backend, sent with the signed-in user's Cognito token.
// The backend checks the token and allows only the Owner to create, approve,
// dispatch, receive and complete.

// What the Owner can do next at each step of a transfer.
const NEXT = {
  DRAFT: ["approve", "reject"],
  APPROVED: ["dispatch"],
  DISPATCHED: ["receive"],
  PARTIAL: ["receive"],
  RECEIVED: ["complete"],
};

export const nextActions = (status) => NEXT[status] ?? [];

// Receiving everything that was dispatched, with nothing lost on the way.
export const fullReceipt = (transfer) => ({
  items: transfer.items.map(({ productId, dispatchedQty }) => ({
    productId,
    totalReceivedQty: dispatchedQty,
    totalLostQty: 0,
  })),
});

// The products to send: only quantities above 0,
// and never more than the source has available.
export function transferItems(stock, quantities) {
  const items = [];

  for (const product of stock) {
    const quantity = Number(quantities[product.id] ?? 0);

    if (!Number.isInteger(quantity) || quantity <= 0) {
      continue;
    }

    if (quantity > product.available) {
      throw new Error(
        `Only ${product.available} of ${product.name} are available.`
      );
    }

    items.push({
      productId: product.id,
      quantity,
    });
  }

  if (items.length === 0) {
    throw new Error("Choose at least one product and a quantity.");
  }

  return items;
}

export function createTransferApi(
  getAccessToken,
  fetchImpl = (...args) => fetch(...args)
) {
  async function send(method, path, body) {
    const token = await getAccessToken();

    let response;

    try {
      response = await fetchImpl(`${INVENTORY_API_URL}${path}`, {
        method,
        headers: {
          ...(token && {
            Authorization: `Bearer ${token}`,
          }),
          ...(body !== undefined && {
            "Content-Type": "application/json",
          }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch {
      throw new Error(
        "The Inventory backend cannot be reached. Check the Inventory API connection."
      );
    }

    const data = await response.json().catch(() => null);

    if (!response.ok) {
      throw new Error(
        data?.error ?? `The request failed (HTTP ${response.status}).`
      );
    }

    return data;
  }

  const id = (value) => encodeURIComponent(value);

  return {
    stockAt: (code) =>
      send("GET", `/locations/${id(code)}/stock`),

    create: (input) =>
      send("POST", "/stock-transfers", input),

    approve: (transfer) =>
      send(
        "PATCH",
        `/stock-transfers/${id(transfer.id)}/review`,
        { action: "approve" }
      ),

    reject: (transfer) =>
      send(
        "PATCH",
        `/stock-transfers/${id(transfer.id)}/review`,
        { action: "reject" }
      ),

    dispatch: (transfer) =>
      send(
        "POST",
        `/stock-transfers/${id(transfer.id)}/dispatch`
      ),

    receive: (transfer) =>
      send(
        "POST",
        `/stock-transfers/${id(transfer.id)}/receive`,
        fullReceipt(transfer)
      ),

    complete: (transfer) =>
      send(
        "POST",
        `/stock-transfers/${id(transfer.id)}/complete`
      ),
  };
}