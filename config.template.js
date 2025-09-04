// Copy this file to backend/config.js and update with your actual values
module.exports = {
  // Google Sheets configuration
  SPREADSHEET_ID: 'YOUR_ACTUAL_SPREADSHEET_ID_HERE', // Replace with your actual spreadsheet ID
  RANGE: 'PDH(8/4 -!A:E', // Tab name and columns A-E
  SERVICE_ACCOUNT_KEY_FILE: 'neural-orbit-470500-j4-99bdf27c1545.json',
  SERVICE_ACCOUNT_EMAIL: 'bidder-checker-app@neural-orbit-470500-j4.iam.gserviceaccount.com',
  
  // Server configuration
  PORT: 5000,
  
  // CORS configuration
  CORS_ORIGIN: 'http://localhost:3000'
};
