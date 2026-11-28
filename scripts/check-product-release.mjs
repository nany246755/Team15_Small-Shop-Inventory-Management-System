// Run from the project root: node scripts/check-product-release.mjs
// Safe preflight: reads configuration, runs tests, builds the frontend.
// It does NOT contact Neon or AWS, change shared data, or deploy anything.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const project = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (relative) => readFileSync(path.join(project, relative), "utf8");
const files = (relative) => readdirSync(path.join(project, relative))
  .filter((file) => file.endsWith(".test.mjs"))
  .sort()
  .map((file) => path.join(relative, file));

const stack = read("infrastructure/products/cloudformation.yaml");
const cognito = read("infrastructure/cognito/aws-user-pool.yaml");
const expected = [
  ["IAM", "Type: AWS::IAM::Role"],
  ["Lambda", "Type: AWS::Lambda::Function"],
  ["API Gateway", "Type: AWS::ApiGatewayV2::Api"],
  ["EventBridge", "Type: AWS::Events::EventBus"],
  ["EventBridge schedule", "ScheduleExpression: rate(1 minute)"],
  ["API JWT authorizer", "Type: AWS::ApiGatewayV2::Authorizer"],
];
for (const [label, fragment] of expected) {
  assert.ok(stack.includes(fragment), `Missing Products infrastructure: ${label}`);
  process.stdout.write(`  OK  ${label} declared in Products template\n`);
}
for (const fragment of ["AWS::Cognito::UserPool", "AWS::Cognito::UserPoolClient", "AWS::Cognito::UserPoolGroup"]) {
  assert.ok(cognito.includes(fragment), `Missing shared Cognito resource: ${fragment}`);
}
process.stdout.write("  OK  Shared Cognito pool, browser client, and groups declared\n");

function run(command, args) {
  process.stdout.write(`\nRunning ${command} ${args.join(" ")}\n`);
  const execution = spawnSync(command, args, {
    cwd: project,
    stdio: "inherit",
    // Use a shell only for Windows .cmd launchers. Node's executable path may
    // contain spaces (for example C:\Program Files\nodejs\node.exe).
    shell: process.platform === "win32" && command.toLowerCase().endsWith(".cmd"),
    env: process.env,
  });
  if (execution.error) throw execution.error;
  assert.equal(execution.status, 0, `${command} failed with exit status ${execution.status}`);
}

run(process.execPath, ["--test", ...files("tests/products"), ...files("tests/dashboards"), ...files("tests/auth")]);
run(process.platform === "win32" ? "npm.cmd" : "npm", ["--prefix", "frontend", "run", "build"]);

process.stdout.write("\nLOCAL CHECK PASSED: Product tests and frontend build completed.\n");
process.stdout.write("NOT VERIFIED: Actual AWS/Floci provisioning, IAM enforcement, Neon integration, Inventory receipts, Sales, EventBridge delivery, or frontend hosting.\n");
