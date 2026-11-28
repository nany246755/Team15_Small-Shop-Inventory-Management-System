import { parseDashboardQuery, parseMonthQuery, parseTrendsQuery } from '../models/report.js';

export const createReportController = (service) => ({
  async dashboard(req, res) {
    res.json(await service.dashboard(parseDashboardQuery(req.query)));
  },

  async overview(req, res) {
    res.json(await service.overview(parseMonthQuery(req.query)));
  },

  async products(req, res) {
    res.json({ products: await service.products(parseMonthQuery(req.query)) });
  },

  async trends(req, res) {
    res.json({ months: await service.trends(parseTrendsQuery(req.query)) });
  },

  async exportCsv(req, res) {
    const query = parseMonthQuery(req.query);
    const csv = await service.exportCsv(query);
    res.attachment(`gross-profit-${query.month}.csv`).type('text/csv; charset=utf-8').send(csv);
  },
});
