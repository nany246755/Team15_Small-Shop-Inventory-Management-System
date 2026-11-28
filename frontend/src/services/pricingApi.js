// Pricing endpoints are protected by verified Cognito access tokens. The
// teammate's session function is called per request, so refreshed tokens work.
const BASE = (import.meta.env?.VITE_PRODUCTS_API_BASE_URL ?? "").replace(/\/+$/, "");

export async function pricingRequest(path, getAccessToken, { method = "GET", body, signal, service = "Pricing" } = {}) {
  if (typeof getAccessToken !== "function") {
    throw new Error("Cognito authentication is not connected.");
  }
  const token = await getAccessToken();
  if (typeof token !== "string" || !token.trim()) {
    throw new Error(`Sign in with Cognito to use ${service} services.`);
  }
  let response;
  try {
    response = await fetch(`${BASE}${path}`, {
      method,
      signal,
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${token}`,
        ...(body === undefined ? {} : { "Content-Type": "application/json" })
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) })
    });
  } catch (error) {
    if (error.name === "AbortError") throw error;
    throw new Error(`Could not reach the ${service} backend. Check port 3001 and the Vite API proxy.`);
  }
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const errors = Array.isArray(payload?.errors)
      ? payload.errors.map((issue) => issue.reason ?? issue.message).filter(Boolean).join(" ")
      : payload?.errors && typeof payload.errors === "object"
        ? Object.values(payload.errors).join(" ")
        : "";
    const message = errors || payload?.message || `${service} request failed (HTTP ${response.status}).`;
    const failure = new Error(message);
    failure.status = response.status;
    failure.code = payload?.code;
    throw failure;
  }
  return payload;
}

export function makePricingApi(getAccessToken) {
  const get = (path, signal) => pricingRequest(path, getAccessToken, { signal });
  const write = (method, path, body) => pricingRequest(path, getAccessToken, { method, body });
  const pid = (id) => encodeURIComponent(id);
  return {
    productDetails: (id, signal) => get(`/api/products/${pid(id)}/pricing`, signal),
    priceHistory: (id, signal) => get(`/api/products/${pid(id)}/price-history`, signal),
    rules: (signal) => get("/api/pricing/rules", signal),
    setRule: (category, values) => write("PUT", `/api/pricing/rules/${pid(category)}`, values),
    preview: (selection) => write("POST", "/api/repricing/preview", selection),
    createIndividual: (id, values) => write("PATCH", `/api/products/${pid(id)}/pricing`, values),
    createBatch: (values) => write("POST", "/api/repricing/batches", values),
    listBatches: (signal) => get("/api/repricing/batches", signal),
    batchDetails: (id, signal) => get(`/api/repricing/batches/${pid(id)}`, signal),
    submit: (id) => write("PATCH", `/api/repricing/batches/${pid(id)}/submit`),
    approve: (id) => write("PATCH", `/api/repricing/batches/${pid(id)}/approve`),
    reject: (id, reason) => write("PATCH", `/api/repricing/batches/${pid(id)}/reject`, { review_reason: reason }),
    apply: (id) => write("PATCH", `/api/repricing/batches/${pid(id)}/apply`)
  };
}
