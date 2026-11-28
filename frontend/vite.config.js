
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig(({ mode }) => {
  const env = {
    ...loadEnv(mode, process.cwd(), ""),
    ...process.env,
  };

  // =====================================
  // PRODUCTS BACKEND
  // =====================================
  const productsTarget =
    env.PRODUCTS_API_PROXY_TARGET ||
    "http://127.0.0.1:3001";

  // =====================================
  // SALES BACKEND
  // =====================================
  const salesTarget =
    env.API_PROXY_TARGET ||
    "http://127.0.0.1:4001";

  // =====================================
  // INVENTORY BACKEND
  // Screens 4, 5, 6, 7 and 8
  // =====================================
  const inventoryTarget =
    env.INVENTORY_API_PROXY_TARGET ||
    "http://127.0.0.1:4002";

  // =====================================
  // COGNITO / FLOCI
  // =====================================
  const cognitoTarget =
    env.COGNITO_PROXY_TARGET ||
    "http://127.0.0.1:4566";

  return {
    plugins: [
      react(),
      tailwindcss(),
    ],

    server: {
      proxy: {
        // =====================================
        // PRODUCTS LAMBDA
        // Port 3001
        // =====================================

        "/api/products": {
          target: productsTarget,
          changeOrigin: true,
        },

        "/api/pricing": {
          target: productsTarget,
          changeOrigin: true,
        },

        "/api/repricing": {
          target: productsTarget,
          changeOrigin: true,
        },

        "/api/dashboard/products": {
          target: productsTarget,
          changeOrigin: true,
        },

        "/api/owner": {
          target: productsTarget,
          changeOrigin: true,
        },

        // =====================================
        // INVENTORY LAMBDA
        // Port 4002
        // =====================================

        "/api/inventory": {
          target: inventoryTarget,
          changeOrigin: true,
        },

        // =====================================
        // SALES BACKEND
        // Port 4001
        // =====================================

        // Keep the general /api fallback
        // AFTER Products and Inventory routes.

        "/api": {
          target: salesTarget,
          changeOrigin: true,
        },

        // =====================================
        // SHARED COGNITO / FLOCI
        // Port 4566
        // =====================================

        "/cognito": {
          target: cognitoTarget,
          changeOrigin: true,
          rewrite: () => "/",
        },
      },
    },
  };
});
