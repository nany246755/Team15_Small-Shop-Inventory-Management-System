import { Router } from 'express';
import { requireOwner } from '../../../shared/auth/authenticate.js';

export function reportRoutes(controller) {
  const router = Router();
  router.use(requireOwner);
  router.get('/dashboard', controller.dashboard);
  router.get('/overview', controller.overview);
  router.get('/products', controller.products);
  router.get('/trends', controller.trends);
  router.get('/export', controller.exportCsv);
  return router;
}
