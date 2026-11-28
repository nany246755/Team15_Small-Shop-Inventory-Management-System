// The Sales pages talk to the real Sales Lambda through here, with the signed-in user's token.
// The backend's answers are turned into the shapes the pages already use, so the pages did not change.

const MAX_PAGE = 100; // The backend sends at most 100 rows per request.

// The backend names a line's price "unitPrice" and its ID "saleItemId"; the pages use "sellingPrice" and "id".
const toLine = ({ saleItemId, unitPrice, ...line }) => ({ ...line, id: saleItemId, sellingPrice: unitPrice });

export const toSale = (sale) => ({ ...sale, items: sale.items.map(toLine) });
export const toReturnRequest = (request) => ({ ...request, items: request.items.map(toLine) });
export const toProductRow = ({ productId, ...row }) => ({ ...row, id: productId });
// The backend already starts the file with the mark Excel needs; the page adds its own.
export const withoutBom = (csv) => csv.replace(/^﻿/, '');

export function createSalesApi(api) {
  // Reads pages one after another until "limit" sales are loaded, so "Show more" keeps working.
  async function listSales({ from, to, paymentMethod, search, limit = 20 }) {
    const filters = { from, to, paymentMethod, search };
    const sales = [];
    let cursor;
    let summary;
    do {
      const page = await api.get('/sales', { ...filters, cursor, limit: Math.min(MAX_PAGE, limit - sales.length) });
      summary ??= page.summary;
      sales.push(...page.sales.map(toSale));
      cursor = page.nextCursor;
    } while (cursor && sales.length < limit);
    return { sales, summary };
  }

  return {
    // Products with the selling price and the stock of the cashier's own shop.
    listProducts: async (search = '') => (await api.get('/sales/products', { search, limit: MAX_PAGE })).products,
    findByBarcode: (barcode) => api.get(`/sales/products/barcode/${encodeURIComponent(barcode)}`),

    // Checkout: hold the items for 10 minutes, then sell them. "prices" are the prices the customer saw.
    createReservation: (request) => api.post('/sales/reservations', request),
    releaseReservation: (id) => api.delete(`/sales/reservations/${encodeURIComponent(id)}`),
    checkout: async (request) => toSale(await api.post('/sales/checkout', request)),

    listSales,
    getSale: async (id) => toSale(await api.get(`/sales/${encodeURIComponent(id)}`)),

    async listReturns({ status } = {}) {
      const { returns, counts } = await api.get('/sales/returns', { status, limit: MAX_PAGE });
      return { returns: returns.map(toReturnRequest), counts };
    },
    createReturn: async (request) => toReturnRequest(await api.post('/sales/returns', request)),
    // Owner only. Approving processes the return and updates stock at once; rejecting needs a reason.
    approveReturn: async (id, decisionReason) =>
      toReturnRequest(await api.post(`/sales/returns/${encodeURIComponent(id)}/approve`, { decisionReason })),
    rejectReturn: async (id, decisionReason) =>
      toReturnRequest(await api.post(`/sales/returns/${encodeURIComponent(id)}/reject`, { decisionReason })),

    // Owner only: the backend refuses everyone else.
    getOverview: ({ month, shopId }) => api.get('/sales/reports/overview', { month, shopId }),
    getProducts: async ({ month, shopId }) =>
      (await api.get('/sales/reports/products', { month, shopId })).products.map(toProductRow),
    getTrends: async ({ endMonth, shopId, count = 6 }) =>
      (await api.get('/sales/reports/trends', { endMonth, shopId, count })).months,
    exportCsv: async ({ month, shopId }) => withoutBom(await api.getText('/sales/reports/export', { month, shopId })),
    // Real figures for the Owner dashboard: period is today, week or month.
    getOwnerDashboard: ({ period, shopId }) => api.get('/sales/reports/dashboard', { period, shopId }),
  };
}
