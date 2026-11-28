import { useEffect, useState } from "react";
import { usePricingAccess } from "../context/PricingAccessContext.jsx";
import { fetchProductManagerInventory } from "../services/inventoryApi.js";
import { makeProductDashboardApi } from "../services/productDashboardApi.js";
import { deriveProductDashboardView } from "../pages/dashboards/shared/productDashboardView.js";

const initialState = { loading: true, data: null, error: null, updatedAt: null };

export function useProductDashboard() {
  const { authenticated, role, getAccessToken } = usePricingAccess();
  const [state, setState] = useState(initialState);
  const [inventory, setInventory] = useState(initialState);
  const [refreshRequest, setRefreshRequest] = useState(null);
  const owner = role === "OWNER";

  useEffect(() => {
    if (!authenticated) {
      setState(initialState);
      return;
    }
    const controller = new AbortController();
    setState(initialState);
    const api = makeProductDashboardApi(getAccessToken);
    const request = owner ? api.ownerApprovals : api.summary;
    request(controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setState({ loading: false, data, error: null, updatedAt: Date.now() });
      })
      .catch((error) => {
        if (!controller.signal.aborted) setState({ ...initialState, loading: false, error: error.message });
      });
    return () => controller.abort();
  }, [authenticated, getAccessToken, owner, refreshRequest]);

  useEffect(() => {
    if (!authenticated || role !== "PRODUCT_MANAGER") return;

    const controller = new AbortController();
    setInventory(initialState);
    fetchProductManagerInventory(getAccessToken, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setInventory({ loading: false, data, error: null, updatedAt: Date.now() });
      })
      .catch((error) => {
        if (!controller.signal.aborted) setInventory({ ...initialState, loading: false, error: error.message });
      });
    return () => controller.abort();
  }, [authenticated, getAccessToken, role, refreshRequest]);

  const view = deriveProductDashboardView({ authenticated, owner, ...state });
  return {
    ...view,
    authenticated, role, inventory,
    updatedAt: view.status === "live" ? state.updatedAt : null,
    lastRefreshAt: refreshRequest?.requestedAt ?? null,
    refresh: () => {
      setState(initialState);
      setInventory(initialState);
      setRefreshRequest({ requestedAt: Date.now() });
    }
  };
}
