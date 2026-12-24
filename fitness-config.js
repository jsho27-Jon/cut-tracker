/* The Fit Company by JBS — app settings.
     1) clientId: paste the OAuth Client ID from Google Cloud (see README.md).
        It ends in .apps.googleusercontent.com. It is not a password; it is safe in a public repo.
     2) No Sheet link belongs in this file: the repo is public. Each phone keeps the link of its own Sheet. */
window.TFC_CONFIG = {
  clientId: '310670346845-b8l3qdqudq8dokqnmvchhc0ca6pf2ahf.apps.googleusercontent.com'
};


/* Sign-in (auth.js). Same values as config.js, which explains them. */
window.FITCO_AUTH = {
  broker: 'https://fitco-auth.jsho27.workers.dev',
  clientId: window.TFC_CONFIG.clientId,
  scopes: 'https://www.googleapis.com/auth/spreadsheets https://www.googleapis.com/auth/drive.file'
};
