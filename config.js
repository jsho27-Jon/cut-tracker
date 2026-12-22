// FitCo. Food and Weight Tracker — configuration. Muse fills in the two PASTE_ values; nothing else
window.CT_CONFIG={
// OAuth 2.0 Web client ID — the SAME client as the TFC workout app (project "TFC App",
// tfc-app-517421). Same origin (https://jsho27-jon.github.io), so one client serves both apps.
GOOGLE_CLIENT_ID:'310670346845-b8l3qdqudq8dokqnmvchhc0ca6pf2ahf.apps.googleusercontent.com',
// No Sheet link belongs in this file: the repo is public. Each phone keeps the link of its own Sheet, and a new
// phone gets it back with "Restore my data". The tracker's tabs all start with TAB_PREFIX.
// Prefix for every tab this app owns, so it can never collide with TFC tabs.
TAB_PREFIX:'CT_',
// Open Food Facts — registered user id, sent with every read. No password anywhere.
OFF_USER_ID:'jonathanshort',
OFF_BASE:'https://world.openfoodfacts.org',
// Google Drive folder (created by the app on first progress-photo upload).
// The app can only see Drive folders it created itself, so it keeps its own folder, separate from
// the migration's "FitCo Progress Photos" (kept as a backup).
DRIVE_FOLDER_NAME:'FitCo Progress Photos (app)',
// Daily calorie limits, set by Jonathan on 2026-12-22. Have a dietitian confirm them. Not medical advice.
// MIN_KCAL: the lowest target anyone can save. WARN_KCAL: the app never suggests a cut below this, and warns
// before saving a target under it.
MIN_KCAL:1200,
WARN_KCAL:1500
};
// Shared FitCo sign-in (auth.js). Same values in both apps' config.js.
// broker: the FitCo sign-in Worker URL (Muse fills it in after deploying fitco-auth-worker).
// Leave it as is to keep the one-hour Google pop-up sign-in. Steps: HANDOFF.md, AUTH-01.
window.FITCO_AUTH={
broker:'PASTE_WORKER_URL',
clientId:window.CT_CONFIG.GOOGLE_CLIENT_ID,
scopes:'https://www.googleapis.com/auth/spreadsheets https://www.googleapis.com/auth/drive.file'
};
if (/PASTE/.test(window.FITCO_AUTH.broker)) window.FITCO_AUTH.broker = '';
window.CT_CONFIG.PUSH_URL = 'https://fitco-push.jsho27.workers.dev';
