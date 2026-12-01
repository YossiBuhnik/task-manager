// firebase-config.js
// ─────────────────────────────────────────────────────────────────────────────
// PASTE YOUR FIREBASE CONFIG HERE.
// While these placeholders remain, the app runs in offline / local-only mode
// (data saved in this browser's localStorage). Once you replace them with real
// values from your Firebase project, the app switches to live cloud sync.
//
// See SETUP.md for the step-by-step (3 minutes).
// ─────────────────────────────────────────────────────────────────────────────

window.FIREBASE_CONFIG = {
  apiKey:            "AIzaSyC9yVP32SdMpGIPAFkR56GnauHrrnl1rHY",
  authDomain:        "task-manager-51cd0.firebaseapp.com",
  projectId:         "task-manager-51cd0",
  storageBucket:     "task-manager-51cd0.firebasestorage.app",
  messagingSenderId: "65028802293",
  appId:             "1:65028802293:web:9a130c686c17275cfa27bc",
};

// The Firestore document where the shared team data lives.
// Default: /teams/main — one shared doc, simple for small teams.
window.FIREBASE_TEAM_DOC = { collection: "teams", id: "main" };
// Areas, clients, and projects stay on the team doc. Tasks are read and
// written only at teams/main/tasks/{id}. The legacy state blob stays in
// Firestore and is not deleted. Rollback = set this back to true.
window.TM_FLAGS = { readLegacyBlob: false };

// Dev preview: when served from this computer (localhost, or its address on the
// local Wi-Fi so a phone can preview too), never touch the real team data —
// run in local mode with sample data and a stand-in user instead.
window.IS_DEV = ["localhost", "127.0.0.1"].includes(location.hostname)
  || /^(192\.168\.\d+|10\.\d+\.\d+)\.\d+$/.test(location.hostname);
window.DEV_USER = { email: "dev@localhost", name: "מצב פיתוח" };

// Helper for the rest of the app — true when real values are present.
window.isFirebaseConfigured = function () {
  const c = window.FIREBASE_CONFIG || {};
  return c.apiKey && !c.apiKey.startsWith("REPLACE")
      && c.projectId && !c.projectId.startsWith("REPLACE");
};

// Apps Script bridge /exec URL (TSK Tasks Bridge → Deploy → Manage deployments).
// Used only to send corrections of bot tasks in review with Yossi's ID token.
// Empty: such edits stay blocked with a message. Changes on a new deployment ID only.
window.BRIDGE_URL = window.BRIDGE_URL || "https://script.google.com/macros/s/AKfycbxFB8VqWFDM0thyOq3VWqNWjE3nwvnJOo0vzezocBXPf_ZWLV_el619J5qY1l5JK7Sh/exec";
