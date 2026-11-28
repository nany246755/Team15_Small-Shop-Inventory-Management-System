import test from 'node:test';
import assert from 'node:assert/strict';
import { createAuthService, decodeToken, userFromTokens } from '../../frontend/src/services/authService.js';
import { createApiClient } from '../../frontend/src/services/apiClient.js';

const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
const token = (claims) => `${encode({ alg: 'RS256' })}.${encode(claims)}.signature`;
const exp = Math.floor(Date.now() / 1000) + 3600;
const tokens = (groups = ['CASHIER'], extra = {}) => ({
  AccessToken: token({ sub: 'u1', exp, 'cognito:groups': groups }),
  IdToken: token({ sub: 'u1', email: 'salma@team15.test', name: 'سلمى Adel', ...extra }),
  RefreshToken: 'refresh-1',
  ExpiresIn: 3600,
});

function fakeCognito(answers) {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url, target: options.headers['X-Amz-Target'], body: JSON.parse(options.body) });
    const [status, body] = answers.shift();
    if (status === 'offline') throw new TypeError('Failed to fetch');
    return { ok: status < 400, status, json: async () => body };
  };
  return { calls, service: createAuthService({ endpoint: '/cognito', clientId: 'client-1', fetchImpl }) };
}

test('signing in sends the client, flow and password, and keeps the session', async () => {
  const { calls, service } = fakeCognito([[200, { AuthenticationResult: tokens() }]]);
  const { session } = await service.signIn('salma@team15.test', 'Secret123');
  assert.equal(calls[0].url, '/cognito');
  assert.equal(calls[0].target, 'AWSCognitoIdentityProviderService.InitiateAuth');
  assert.deepEqual(calls[0].body, { ClientId: 'client-1', AuthFlow: 'USER_PASSWORD_AUTH', AuthParameters: { USERNAME: 'salma@team15.test', PASSWORD: 'Secret123' } });
  assert.deepEqual(session.user, { id: 'u1', email: 'salma@team15.test', name: 'سلمى Adel', role: 'CASHIER' });
  assert.equal(session.refreshToken, 'refresh-1');
  assert.equal(session.expiresAt, exp * 1000);
});

test('a temporary password leads to choosing a new one', async () => {
  const { calls, service } = fakeCognito([
    [200, { ChallengeName: 'NEW_PASSWORD_REQUIRED', Session: 'step-1' }],
    [200, { AuthenticationResult: tokens(['OWNER']) }],
  ]);
  const { challenge } = await service.signIn('owner@team15.test', 'Temp1234');
  assert.deepEqual(challenge, { email: 'owner@team15.test', session: 'step-1' });
  const { session } = await service.completeNewPassword(challenge, 'NewPass123');
  assert.deepEqual(calls[1].body, { ClientId: 'client-1', ChallengeName: 'NEW_PASSWORD_REQUIRED', Session: 'step-1', ChallengeResponses: { USERNAME: 'owner@team15.test', NEW_PASSWORD: 'NewPass123' } });
  assert.equal(session.user.role, 'OWNER');
});

test('errors become clear messages that never reveal which emails exist', async () => {
  const cases = [
    [[400, { __type: 'NotAuthorizedException', message: 'Incorrect username or password.' }], 'NotAuthorizedException', 'The email or password is wrong.'],
    [[400, { __type: 'com.amazonaws#UserNotFoundException', message: 'User does not exist.' }], 'UserNotFoundException', 'The email or password is wrong.'],
    [[400, { __type: 'TooManyRequestsException' }], 'TooManyRequestsException', 'Too many attempts. Wait a minute and try again.'],
    [[400, { __type: 'InvalidPasswordException', message: 'Password must have numbers' }], 'InvalidPasswordException', 'Password must have numbers'],
    [[500, {}], 'UNKNOWN', 'Sign-in failed. Try again.'],
    [['offline'], 'NETWORK', /cannot be reached/],
  ];
  for (const [answer, code, message] of cases) {
    const { service } = fakeCognito([answer]);
    await assert.rejects(service.signIn('a@b.c', 'x'), { code, message });
  }
  const { service } = fakeCognito([[200, { ChallengeName: 'SMS_MFA', Session: 's' }]]);
  await assert.rejects(service.signIn('a@b.c', 'x'), { code: 'UNSUPPORTED_CHALLENGE' });
});

test('a missing client ID is explained before any request', async () => {
  const service = createAuthService({ endpoint: '/cognito', clientId: '', fetchImpl: () => assert.fail('no request expected') });
  await assert.rejects(service.signIn('a@b.c', 'x'), { code: 'NOT_CONFIGURED' });
});

test('refresh keeps the old refresh token, and sign out never fails', async () => {
  const { calls, service } = fakeCognito([[200, { AuthenticationResult: { ...tokens(), RefreshToken: undefined } }], ['offline']]);
  const session = await service.refresh('refresh-old');
  assert.deepEqual(calls[0].body.AuthParameters, { REFRESH_TOKEN: 'refresh-old' });
  assert.equal(session.refreshToken, 'refresh-old');
  await service.signOut('refresh-old');
  assert.equal(calls[1].target, 'AWSCognitoIdentityProviderService.RevokeToken');
  await service.signOut(null);
});

test('the role needs exactly one known group', () => {
  const role = (groups) => userFromTokens(tokens().IdToken, token({ 'cognito:groups': groups })).role;
  assert.equal(role(['PRODUCT_MANAGER']), 'PRODUCT_MANAGER');
  assert.equal(role(['OWNER', 'admins']), 'OWNER');
  assert.equal(role(['OWNER', 'CASHIER']), null);
  assert.equal(role([]), null);
  assert.equal(role(undefined), null);
  assert.equal(role(['owner']), null);
});

test('a broken token is refused', () => {
  for (const value of ['', 'abc', 'a.b.c', 'a.!!!.c']) assert.throws(() => decodeToken(value), { code: 'INVALID_TOKEN' });
});

function fakeApi(responses) {
  const sent = [];
  const fetchImpl = async (url, options) => {
    sent.push({ url, auth: options.headers.Authorization, body: options.body, method: options.method });
    const next = responses.shift();
    if (next === 'offline') throw new TypeError('Failed to fetch');
    const [status, body] = next;
    return { ok: status < 400, status, json: async () => body };
  };
  const state = { signedOut: 0, refreshes: 0 };
  const api = createApiClient({
    getAccessToken: async () => 'old',
    refresh: async () => { state.refreshes += 1; return 'new'; },
    onSignedOut: () => { state.signedOut += 1; },
    fetchImpl,
  });
  return { api, sent, state };
}

test('the API client sends the token, JSON and clean query values', async () => {
  const { api, sent } = fakeApi([[200, { ok: true }], [201, { id: 1 }], [204, null]]);
  assert.deepEqual(await api.get('/sales', { limit: 20, search: '', cursor: undefined, shopId: null }), { ok: true });
  assert.deepEqual(sent[0], { url: '/api/sales?limit=20', auth: 'Bearer old', body: undefined, method: 'GET' });
  assert.deepEqual(await api.post('/sales/checkout', { a: 1 }), { id: 1 });
  assert.equal(sent[1].body, '{"a":1}');
  assert.equal(await api.delete('/sales/reservations/1'), null);
});

test('an ended token is renewed once and the request repeated', async () => {
  const { api, sent, state } = fakeApi([[401, {}], [200, { ok: true }]]);
  assert.deepEqual(await api.get('/me'), { ok: true });
  assert.deepEqual(sent.map((call) => call.auth), ['Bearer old', 'Bearer new']);
  assert.deepEqual(state, { signedOut: 0, refreshes: 1 });
});

test('a second refusal signs out instead of trying forever', async () => {
  const { api, sent, state } = fakeApi([[401, {}], [401, {}]]);
  await assert.rejects(api.get('/me'), { status: 401, code: 'UNAUTHENTICATED' });
  assert.equal(sent.length, 2);
  assert.deepEqual(state, { signedOut: 1, refreshes: 1 });
});

test('backend errors keep their code, message and request ID', async () => {
  const error = { code: 'INSUFFICIENT_STOCK', message: 'Only 1 left.', requestId: 'r1', details: { items: [] } };
  const { api } = fakeApi([[409, { error }], [500, null], 'offline']);
  await assert.rejects(api.post('/sales/reservations', {}), { status: 409, ...error });
  await assert.rejects(api.get('/x'), { status: 500, code: 'UNKNOWN', message: 'Something went wrong. Try again.' });
  await assert.rejects(api.get('/x'), { status: 0, code: 'NETWORK_ERROR' });
});

test('each role starts on its own page and returns only to its own pages', async () => {
  const { canOpen, homeFor } = await import('../../frontend/src/routes/roleHome.js');
  assert.deepEqual(['CASHIER', 'OWNER', 'PRODUCT_MANAGER', null].map(homeFor), ['/dashboard', '/dashboard/owner', '/dashboard/product-manager', '/no-access']);
  assert.equal(canOpen('CASHIER', '/sales/history'), true);
  assert.equal(canOpen('CASHIER', '/sales/availability'), true);
  assert.equal(canOpen('OWNER', '/sales/availability'), false);
  assert.equal(canOpen('OWNER', '/dashboard'), true);
  assert.equal(canOpen('OWNER', '/dashboard/product-manager'), false);
  assert.equal(canOpen('OWNER', '/dashboard/product-manager?location=all'), false);
  assert.equal(canOpen('CASHIER', '/dashboard/product-manager'), false);
  assert.equal(canOpen('PRODUCT_MANAGER', '/dashboard/product-manager'), true);
  assert.equal(canOpen('OWNER', '/products/catalogue'), true);
  assert.equal(canOpen('CASHIER', '/sales/returns?sale=1'), true);
  assert.equal(canOpen('OWNER', '/sales/history'), false);
  assert.equal(canOpen('CASHIER', '/sales/reports'), false);
  assert.equal(canOpen('OWNER', '/owner/returns'), true, 'the Owner decides returns');
  assert.equal(canOpen('CASHIER', '/owner/returns'), false, 'a cashier never approves a refund');
  assert.equal(canOpen('CASHIER', '/products/catalogue'), false);
  assert.equal(canOpen('OWNER', '/owner/approvals'), true);
  assert.equal(canOpen('PRODUCT_MANAGER', '/products/details?sku=HOU-001'), true);
  assert.equal(canOpen('PRODUCT_MANAGER', '/owner/approvals'), false);
  assert.equal(canOpen('PRODUCT_MANAGER', '/dashboard/owner'), false);
  assert.equal(canOpen('CASHIER', '/sales/checkout-evil'), false);
  assert.equal(canOpen(null, '/sales/checkout'), false);
});
