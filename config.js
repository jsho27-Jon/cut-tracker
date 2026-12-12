// FitCo. Food and Weight Tracker — configuration. Muse fills in the two PASTE_ values; nothing else needs changing.
window.CT_CONFIG = {
  // OAuth 2.0 Web client ID — the SAME client as the TFC workout app (project "TFC App",
  // tfc-app-517421). Same origin (https://jsho27-jon.github.io), so one client serves both apps.
  GOOGLE_CLIENT_ID: '310670346845-b8l3qdqudq8dokqnmvchhc0ca6pf2ahf.apps.googleusercontent.com',

  // Full URL (or just the ID) of the TFC workout app's Google Sheet. The tracker adds its own
  // tabs (all starting with TAB_PREFIX) and never reads or writes any other tab.
  SHEET_URL: 'https://docs.google.com/spreadsheets/d/1HkG3aEoty22HjoCzOvJc0SZzA-pYtFCNlcsUqTI1DBs',

  // Prefix for every tab this app owns, so it can never collide with TFC tabs.
  TAB_PREFIX: 'CT_',

  // Open Food Facts — registered user id, sent with every read. No password anywhere.
  OFF_USER_ID: 'jonathanshort',
  OFF_BASE: 'https://world.openfoodfacts.org',

  // Google Drive folder (created by the app on first progress-photo upload).
  // The app can only see Drive folders it created itself, so it keeps its own folder, separate from
  // the migration's "FitCo Progress Photos" (kept as a backup).
  DRIVE_FOLDER_NAME: 'FitCo Progress Photos (app)'
};

// Shared FitCo sign-in (auth.js). Same values in both apps' config.js.
// broker: the FitCo sign-in Worker URL (Muse fills it in after deploying fitco-auth-worker).
// Leave it '' to fall back to the old Google pop-up sign-in.
window.FITCO_AUTH = {
  broker: 'https://fitco-auth.jsho27.workers.dev',
  clientId: window.CT_CONFIG.GOOGLE_CLIENT_ID,
  scopes: 'https://www.googleapis.com/auth/spreadsheets https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/drive.readonly'
};
if (/PASTE/.test(window.FITCO_AUTH.broker)) window.FITCO_AUTH.broker = '';
