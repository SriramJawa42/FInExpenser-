// Split groups no longer sync through Google Drive; sharing now happens through WhatsApp (see src/split/whatsapp.js).
// This empty hook stays only because components/Layout.jsx, a frozen file, still calls it. It does nothing.
export function useGroupSync() {}
