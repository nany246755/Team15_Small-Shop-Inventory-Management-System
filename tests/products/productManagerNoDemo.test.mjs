import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

test("authenticated Product Manager dashboard never renders sample Inventory or purchasing fixtures", () => {
  const source = readFileSync(new URL("../../frontend/src/pages/dashboards/ProductManagerDashboard/ProductManagerDashboard.jsx", import.meta.url), "utf8");
  assert.doesNotMatch(source, /DEMO_MANAGER_|getProductManagerSnapshot|sample stock alerts|sample orders in progress/);
  assert.match(source, /products\.inventory/);
  assert.match(source, /inventory\.lowStockCount \+ inventory\.outOfStockCount/);
  assert.match(source, /inventory\?\.incomingOrders/);
  assert.match(source, /useProductDashboard\(\)/);
});

test("Products infrastructure declares an API Gateway integration, limited IAM and EventBridge publication resources", () => {
  const source = readFileSync(new URL("../../infrastructure/products/cloudformation.yaml", import.meta.url), "utf8");
  assert.match(source, /AWS::ApiGatewayV2::Api/);
  assert.match(source, /AWS::Lambda::Function/);
  assert.match(source, /AWS::Events::EventBus/);
  assert.match(source, /AWS::Events::Rule/);
  assert.match(source, /events:PutEvents/);
  assert.match(source, /AWS::Logs::LogGroup/);
  assert.match(source, /EnableAwsGatewayJwt/);
  assert.match(source, /CognitoUserPoolId/);
  assert.match(source, /PRODUCT_PRICE_CHANGED/);
});
