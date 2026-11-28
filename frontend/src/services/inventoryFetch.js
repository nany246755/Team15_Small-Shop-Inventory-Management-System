// Inventory requests use the team's existing Cognito session and Vite proxy.
// For separate production hosting, VITE_INVENTORY_API_BASE_URL must be
// an externally reachable backend URL, never localhost on the viewer's PC.
const API_BASE = (import.meta.env.VITE_INVENTORY_API_BASE_URL || "").replace(/\/+$/, "");

export async function inventoryFetch(path, { getAccessToken, ...options }) {
  if (typeof getAccessToken !== "function") {
    throw new Error("A signed-in Inventory session is required.");
  }
  const accessToken = await getAccessToken();
  return fetch(`${API_BASE}/api/inventory${path}`, {
    ...options,
    headers: {
      ...options.headers,
      Authorization: `Bearer ${accessToken}`,
    },
  });
}
