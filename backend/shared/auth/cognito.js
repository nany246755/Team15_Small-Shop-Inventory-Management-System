import { CognitoJwtVerifier, JwtRsaVerifier } from 'aws-jwt-verify';
import { SimpleJwksCache } from 'aws-jwt-verify/jwk';

// One token check for every Lambda. It returns a function that checks a Cognito access token
// and gives back its content, or throws.
//
// - Real AWS: leave COGNITO_ENDPOINT empty.
// - Floci (local): set COGNITO_ENDPOINT=http://localhost:4566. Floci signs its tokens with its own
//   key and issuer (http://localhost:4566/<poolId>), so they are checked against Floci, not AWS.
//   Never set COGNITO_ENDPOINT in production.
export function createTokenVerifier({ userPoolId, clientId, endpoint, jwksEndpoint }) {
  if (!userPoolId || !clientId) throw new Error('COGNITO_USER_POOL_ID or COGNITO_CLIENT_ID is missing.');
  const verifier = endpoint
    ? flociVerifier({
      issuer: `${endpoint.replace(/\/+$/, '')}/${userPoolId}`,
      jwksUri: `${(jwksEndpoint || endpoint).replace(/\/+$/, '')}/${userPoolId}/.well-known/jwks.json`,
      clientId,
    })
    : CognitoJwtVerifier.create({ userPoolId, clientId, tokenUse: 'access' });
  return (token) => verifier.verify(token);
}

// The library downloads keys over https only, and Floci is http. This downloader works for both.
const httpFetcher = {
  async fetch(uri) {
    const response = await fetch(uri, { signal: AbortSignal.timeout(5000) });
    if (!response.ok) throw new Error(`${uri} answered ${response.status}.`);
    return response.arrayBuffer();
  },
};

// The same rules AWS applies: Floci's signature, issuer and expiry, an access token, and our app client.
function flociVerifier({ issuer, clientId, jwksUri }) {
  return JwtRsaVerifier.create(
    {
      issuer,
      jwksUri,
      audience: null, // Access tokens have no audience. The app client is checked below, as AWS does.
      customJwtCheck: ({ payload }) => {
        if (payload.token_use !== 'access') throw new Error('Not an access token.');
        if (payload.client_id !== clientId) throw new Error('Token is for another app client.');
      },
    },
    { jwksCache: new SimpleJwksCache({ fetcher: httpFetcher }) },
  );
}
