/* The Fit Company by JBS — app settings.
     1) clientId: paste the OAuth Client ID from Google Cloud (PLAN.md, Part 3, step 3.6).
        It ends in .apps.googleusercontent.com. It is not a password; it is safe in a public repo.
     2) sheetUrl: the Google Sheet that stores everything. Leave as is unless you move to a new sheet. */
window.TFC_CONFIG = {
  clientId: '310670346845-b8l3qdqudq8dokqnmvchhc0ca6pf2ahf.apps.googleusercontent.com',
  sheetUrl: 'https://docs.google.com/spreadsheets/d/1HkG3aEoty22HjoCzOvJc0SZzA-pYtFCNlcsUqTI1DBs/edit'
};


/* Shared FitCo sign-in (auth.js). Same broker URL as the food tracker's config.js.
   broker: the FitCo sign-in Worker URL (Muse fills it in after deploying fitco-auth-worker).
   Leave it '' to fall back to the old Google pop-up sign-in. */
window.FITCO_AUTH = {
  broker: 'PASTE_WORKER_URL',
  clientId: window.TFC_CONFIG.clientId,
  scopes: 'https://www.googleapis.com/auth/spreadsheets https://www.googleapis.com/auth/drive.file'
};
if (/PASTE/.test(window.FITCO_AUTH.broker)) window.FITCO_AUTH.broker = '';
