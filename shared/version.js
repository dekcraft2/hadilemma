// Single source of truth for the app version. The server sends it with every state update;
// a browser tab still running an older build sees the mismatch and reloads itself.
export const APP_VERSION = '10';
