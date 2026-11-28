const base = (import.meta.env?.VITE_INVENTORY_API_BASE_URL ?? "").trim().replace(/\/+$/, "");

export const INVENTORY_API_URL = `${base}/api/inventory`;

async function inventoryRequest(path, getAccessToken, { headers, ...options } = {}) {
  const token = await getAccessToken();
  if (!token) throw new Error("Sign in to use Inventory.");

  const response = await fetch(`${INVENTORY_API_URL}${path}`, {
    ...options,
    headers: { ...headers, Authorization: `Bearer ${token}` },
  });

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(data?.error ?? `Inventory request failed (HTTP ${response.status}).`);
  }

  return data;
}

export async function fetchProductManagerInventory(getAccessToken, signal) {
  const summary = await inventoryRequest("/dashboard/product-manager", getAccessToken, { signal });
  if (![summary?.lowStockCount, summary?.outOfStockCount, summary?.incomingOrders]
    .every((count) => Number.isSafeInteger(count) && count >= 0)) {
    throw new Error("Inventory returned an invalid dashboard summary.");
  }

  return summary;
}

export async function reviewPurchaseOrder(getAccessToken, orderId, action, reason) {
  const result = await inventoryRequest(`/purchase-orders/${encodeURIComponent(orderId)}/status`, getAccessToken, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, ...(reason && { reason }) }),
  });

  if (result?.id !== orderId || !["APPROVED", "REJECTED"].includes(result.status)) {
    throw new Error("Inventory returned an invalid purchase order decision.");
  }
  return result;
}
