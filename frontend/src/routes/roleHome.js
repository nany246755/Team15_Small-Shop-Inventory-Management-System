const PRODUCT_PAGES = [
  '/products/catalogue',
  '/products/details',
  '/products/repricing',
];

// The first route for each role is its home page.
const ROLE_PATHS = {
  CASHIER: [
    '/dashboard',
    '/sales/availability',
    '/sales/checkout',
    '/sales/history',
    '/sales/returns',
  ],

  OWNER: [
    '/dashboard/owner',
    '/dashboard',
    '/dashboard/product-manager',
    ...PRODUCT_PAGES,
    '/owner/approvals',
    '/owner/settings',
    '/sales/reports',
    '/owner/returns',
  ],

  PRODUCT_MANAGER: [
    '/dashboard/product-manager',
    '/dashboard',
    ...PRODUCT_PAGES,
  ],
};

export const homeFor = (role) =>
  ROLE_PATHS[role]?.[0] ?? '/no-access';

// Only return a signed-in user to pages their role can open.
export const canOpen = (role, path) =>
  (ROLE_PATHS[role] ?? []).some(
    (page) => path === page || path.startsWith(`${page}?`)
  );