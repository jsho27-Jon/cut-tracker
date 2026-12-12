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
  DRIVE_FOLDER_NAME: 'FitCo Progress Photos'
};
