import { api } from "./api";

// Public ID of this site at Google. Normally it comes from the server when the page opens
// (VITE_GOOGLE_CLIENT_ID in the server's .env), so changing it needs a restart, not a new build.
const BUILT_IN_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID || "";
const NO_CLIENT_ID = "no-client-id";

async function loadGoogleClientId() {
  const { googleClientId } = await api.config();
  return googleClientId || BUILT_IN_CLIENT_ID || NO_CLIENT_ID;
}

// tokenResponse is the object from useGoogleLogin onSuccess — contains access_token
// Backend verifies the token with Google directly; we never trust client-supplied email
async function handleGoogleUser(tokenResponse) {
  return api.googleAuth(tokenResponse.access_token);
}

export { BUILT_IN_CLIENT_ID, NO_CLIENT_ID, loadGoogleClientId, handleGoogleUser };
