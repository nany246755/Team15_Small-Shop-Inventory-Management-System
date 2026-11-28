import {
  BarChart3,
  Boxes,
  ClipboardCheck,
  ClipboardList,
  LayoutDashboard,
  Package,
  PackageSearch,
  ReceiptText,
  RotateCcw,
  Settings,
  ShieldCheck,
  ShoppingCart,
  Store,
  Tags,
  Truck,
  Warehouse,
} from "lucide-react";


export const NAV_GROUPS = [
  {
    title: "WORKSPACE",
    items: [
      { label: "Dashboard", path: "/dashboard/owner", section: "Overview", icon: LayoutDashboard, enabled: true, roles: ["OWNER"] },
      { label: "Dashboard", path: "/dashboard/product-manager", section: "Overview", icon: LayoutDashboard, enabled: true, roles: ["PRODUCT_MANAGER"] },
      { label: "Dashboard", path: "/dashboard", section: "Overview", icon: LayoutDashboard, enabled: true, roles: ["CASHIER"] },
      {
        label: "Products",
        icon: Boxes,
        items: [
          { label: "Product Catalogue", path: "/products/catalogue", section: "Products", icon: Package, enabled: true, roles: ["OWNER", "PRODUCT_MANAGER"] },
          { label: "Product Details & Pricing", path: "/products/details", section: "Products", icon: PackageSearch, enabled: true, roles: ["OWNER", "PRODUCT_MANAGER"] },
          { label: "Bulk Repricing", path: "/products/repricing", section: "Products", icon: Tags, enabled: true, roles: ["OWNER", "PRODUCT_MANAGER"] },
        ],
      },
      {
        label: "Inventory",
        icon: Warehouse,
        items: [
          { label: "Inventory & Reorder", path: "/inventory/warehouse", section: "Inventory", icon: Warehouse, enabled: true, roles: ["OWNER", "PRODUCT_MANAGER"] },
          { label: "Shop Inventory & Requests", path: "/inventory/shops", section: "Inventory", icon: Store, enabled: true, roles: ["OWNER", "PRODUCT_MANAGER", "CASHIER"] },
          { label: "Purchase Orders", path: "/inventory/purchase-orders", section: "Inventory", icon: ClipboardList, enabled: true, roles: ["OWNER", "PRODUCT_MANAGER"] },
          { label: "Stock Transfers", path: "/inventory/transfers", section: "Inventory", icon: Truck, enabled: true, roles: ["OWNER", "PRODUCT_MANAGER", "CASHIER"] },
          { label: "Stock Counts & Audit", path: "/inventory/counts", section: "Inventory", icon: ClipboardCheck, enabled: true, roles: ["OWNER", "PRODUCT_MANAGER", "CASHIER"] },
        ],
      },
      { label: "Product Availability", path: "/sales/availability", section: "Sales", icon: PackageSearch, enabled: true, roles: ["CASHIER"] },
      { label: "Checkout", path: "/sales/checkout", section: "Sales", icon: ShoppingCart, enabled: true, roles: ["CASHIER"] },
      { label: "Sales History", path: "/sales/history", section: "Sales", icon: ReceiptText, enabled: true, roles: ["CASHIER"] },
      { label: "Returns", path: "/sales/returns", section: "Sales", icon: RotateCcw, enabled: true, roles: ["CASHIER"] },
      { label: "Profit Reports", path: "/sales/reports", section: "Sales", icon: BarChart3, enabled: true, roles: ["OWNER"] },
    ],
  },
  {
    title: "ACCOUNT",
    items: [
      { label: "Approvals Center", path: "/owner/approvals", section: "Management", icon: ShieldCheck, enabled: true, roles: ["OWNER"] },
      { label: "Return Approvals", path: "/owner/returns", section: "Management", icon: RotateCcw, enabled: true, roles: ["OWNER"] },
      { label: "Settings & User Management", path: "/owner/settings", section: "Management", icon: Settings, enabled: true, roles: ["OWNER"] },
    ],
  },
];

export const ALL_NAV_ITEMS = NAV_GROUPS.flatMap((group) => group.items.flatMap((item) => item.items ?? [item]));
