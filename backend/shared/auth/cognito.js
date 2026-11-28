
import { CognitoJwtVerifier, JwtRsaVerifier } from 'aws-jwt-verify';
import { SimpleJwksCache } from 'aws-jwt-verify/jwk';

// Verify Cognito access tokens from either AWS or local Floci.
export function createTokenVerifier({ userPoolId, clientId, endpoint, jwksEndpoint }) {
  if (!userPoolId || !clientId) {
    throw new Error('COGNITO_USER_POOL_ID or COGNITO_CLIENT_ID is missing.');
  }

  const verifier = endpoint
    ? flociVerifier({
        issuer: `${endpoint.replace(/\/+$/, '')}/${userPoolId}`,
        jwksUri: `${(jwksEndpoint || endpoint).replace(/\/+$/, '')}/${userPoolId}/.well-known/jwks.json`,
        clientId,
      })
    : CognitoJwtVerifier.create({
        userPoolId,
        clientId,
        tokenUse: 'access',
      });

  return (token) => verifier.verify(token);
}

// Floci uses HTTP for its local JWKS endpoint.
const httpFetcher = {
  async fetch(uri) {
    const response = await fetch(uri, {
      signal: AbortSignal.timeout(5000),
    });

    if (!response.ok) {
      throw new Error(`${uri} answered ${response.status}.`);
    }

    return response.arrayBuffer();
  },
};

function flociVerifier({ issuer, jwksUri, clientId }) {
  return JwtRsaVerifier.create(
    {
      issuer,
      jwksUri,
      audience: null,
      customJwtCheck: ({ payload }) => {
        if (payload.token_use !== 'access') {
          throw new Error('Not an access token.');
        }

        if (payload.client_id !== clientId) {
          throw new Error('Token is for another app client.');
        }
      },
    },
    {
      jwksCache: new SimpleJwksCache({ fetcher: httpFetcher }),
    },
  );
}
