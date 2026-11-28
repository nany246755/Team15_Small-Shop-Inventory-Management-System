import { EventBridgeClient, PutEventsCommand } from "@aws-sdk/client-eventbridge";
import { pool } from "../../../shared/database/database.js";
import { publishPendingPricingEvents } from "./publisherService.js";

// Invoked by an EventBridge schedule (once per minute), NOT by the browser.
// Floci runs at EVENTBRIDGE_ENDPOINT during local emulation only. In real AWS
// omit it; the SDK signs the request using the Lambda execution role.
const client = new EventBridgeClient({
  region: process.env.AWS_REGION || "us-east-1",
  ...(process.env.EVENTBRIDGE_ENDPOINT
    ? { endpoint: process.env.EVENTBRIDGE_ENDPOINT }
    : {})
});

export async function handler() {
  return publishPendingPricingEvents({
    query: (sql, params) => pool.query(sql, params),
    putEvents: (entries) => client.send(new PutEventsCommand({ Entries: entries })),
    eventBusName: process.env.PRICING_EVENT_BUS_NAME
  });
}
