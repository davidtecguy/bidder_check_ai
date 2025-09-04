module.exports = {
  // Google Sheets configuration
  SPREADSHEET_ID: process.env.SPREADSHEET_ID || 'your-spreadsheet-id-here',
  RANGE: process.env.RANGE || 'Sheet1!A:I', // Adjust range as needed
  SERVICE_ACCOUNT_KEY_FILE: process.env.SERVICE_ACCOUNT_KEY_FILE || 'your-service-account-key.json',
  SERVICE_ACCOUNT_EMAIL: process.env.SERVICE_ACCOUNT_EMAIL || 'your-service-account@project.iam.gserviceaccount.com',
  
  // OpenAI configuration
  OPENAI_API_KEY: process.env.OPENAI_API_KEY || 'your-openai-api-key-here',
  
  // Server configuration
  PORT: process.env.PORT || 5000,
  
  // CORS configuration
  CORS_ORIGIN: process.env.CORS_ORIGIN || 'http://localhost:3000'
};
