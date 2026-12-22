import {
  generateRegistrationOptions,
  verifyRegistrationResponse,
  generateAuthenticationOptions,
  verifyAuthenticationResponse
} from '@simplewebauthn/server';

const rpID = 'veltrixwallet.net';
const origin = 'https://veltrixwallet.net';
const androidOrigin = 'android:apk-key-hash:42I4SvEMKICiYs1fO2Xnh1YSuNRZIi5bJnviIchLVY0';

export async function passkeyOptions(user, credentials) {
  return generateRegistrationOptions({
    rpName: 'VELTRIX WALLET',
    rpID,
    userName: user.email,
    userID: new TextEncoder().encode(user.id),
    userDisplayName: user.name || user.email,
    timeout: 60000,
    attestationType: 'none',
    excludeCredentials: credentials.map(c => ({
      id: c.credential_id
    })),
    authenticatorSelection: {
      authenticatorAttachment: 'platform',
      residentKey: 'required',
      userVerification: 'required'
    }
  });
}

export async function verifyPasskey(response, challenge) {
  return verifyRegistrationResponse({
    response,
    expectedChallenge: challenge,
    expectedOrigin: [origin, androidOrigin],
    expectedRPID: rpID,
    requireUserVerification: true
  });
}

export async function loginOptions(credentials) {
  return generateAuthenticationOptions({
    rpID,
    timeout: 60000,
    userVerification: 'required',
    allowCredentials: credentials.map(c => ({
      id: c.credential_id
    }))
  });
}

export async function verifyPasskeyLogin(
  response, challenge, credential
) {
  return verifyAuthenticationResponse({
    response,
    expectedChallenge: challenge,
    expectedOrigin: [origin, androidOrigin],
    expectedRPID: rpID,
    credential: {
      id: credential.credential_id,
      publicKey: Uint8Array.from(
        atob(credential.public_key),
        c => c.charCodeAt(0)
      ),
      counter: Number(credential.counter)
    },
    requireUserVerification: true
  });
}
