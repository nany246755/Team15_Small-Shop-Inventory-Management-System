import { EventBridgeClient, PutEventsCommand } from '@aws-sdk/client-eventbridge';
import { createPool } from '../../../shared/database/pool.js';
import { publishSalesEvents } from './publisherService.js';

// The Lambda "team15-sales-publisher". An EventBridge schedule runs it once a minute; the browser never calls it.
// EVENTBRIDGE_ENDPOINT is only for Floci. On real AWS leave it empty.
const pool = createPool(process.env.DATABASE_URL);
const client = new EventBridgeClient({
  region: process.env.AWS_REGION || 'us-east-1',
  ...(process.env.EVENTBRIDGE_ENDPOINT && { endpoint: process.env.EVENTBRIDGE_ENDPOINT }),
});

export async function handler() {
  const result = await publishSalesEvents({
    query: (sql, values) => pool.query(sql, values),
    putEvents: (entries) => client.send(new PutEventsCommand({ Entries: entries })),
    eventBusName: process.env.SALES_EVENT_BUS_NAME,
  });
  console.log(JSON.stringify({ message: 'Sales events published', ...result }));
  return result;
}
