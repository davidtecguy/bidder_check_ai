# Bidder Check - Job Applications Tracker

A web application for tracking and analyzing job applications with AI-powered duplicate detection and analysis.

## Features

- **Google Sheets Integration**: Sync job applications from Google Sheets
- **AI Analysis**: Analyze job postings with OpenAI to extract company, position, location, and work type
- **Duplicate Detection**: Multiple conditions to identify duplicate applications
- **Real-time Updates**: Live progress tracking during analysis
- **Bidder Statistics**: Per-bidder analytics and duplicate counts
- **Date Filtering**: Filter applications by specific dates

## Setup

### 1. Clone the repository
```bash
git clone <repository-url>
cd bidder-check
```

### 2. Install dependencies
```bash
# Install backend dependencies
cd backend
npm install

# Install frontend dependencies
cd ../frontend
npm install
```

### 3. Configure the application

Copy the example config file and update with your credentials:
```bash
cp config.example.js backend/config.js
```

Edit `backend/config.js` with your actual values:

```javascript
module.exports = {
  // Google Sheets configuration
  SPREADSHEET_ID: 'your-actual-spreadsheet-id',
  RANGE: 'Sheet1!A:I',
  SERVICE_ACCOUNT_KEY_FILE: 'your-service-account-key.json',
  SERVICE_ACCOUNT_EMAIL: 'your-service-account@project.iam.gserviceaccount.com',
  
  // OpenAI configuration
  OPENAI_API_KEY: 'your-actual-openai-api-key',
  
  // Server configuration
  PORT: 5000,
  CORS_ORIGIN: 'http://localhost:3000'
};
```

### 4. Google Sheets Setup

1. Create a Google Cloud Project
2. Enable Google Sheets API
3. Create a Service Account
4. Download the service account key JSON file
5. Share your Google Sheet with the service account email
6. Place the JSON file in the `backend/` directory

### 5. OpenAI Setup

1. Get an API key from [OpenAI Platform](https://platform.openai.com/account/api-keys)
2. Add it to your config file

## Running the Application

### Start the backend server
```bash
cd backend
npm start
```

### Start the frontend (in a new terminal)
```bash
cd frontend
npm start
```

The application will be available at:
- Frontend: http://localhost:3000
- Backend API: http://localhost:5000

## Usage

1. **Refresh Data**: Click the refresh button to sync data from Google Sheets
2. **AI Analysis**: Select applications and click "AI Analyze" to extract job details
3. **Check Duplicates**: Click "Check Application" to identify duplicate applications
4. **Date Filtering**: Use the date picker to filter applications by specific dates

## Duplicate Detection Conditions

The system checks for duplicates using these conditions:

1. **Company + Position + Bidder**: Same company, position, and bidder
2. **URL + Bidder**: Same URL and bidder
3. **Company + AI Position + Bidder**: Same company, AI-extracted position, and bidder
4. **AI Company + AI Position + Bidder**: Same AI-extracted company, position, and bidder
5. **Work Style + Bidder**: Same work type (onsite/hybrid) and bidder

## API Endpoints

- `GET /api/job-applications` - Get all job applications
- `POST /api/refresh` - Refresh data from Google Sheets
- `POST /api/analyze-jobs` - Analyze selected jobs with AI
- `POST /api/analyze-all-jobs-again` - Re-analyze all jobs
- `POST /api/scrape` - Scrape job posting metadata
- `GET /api/health` - Health check

## Environment Variables

You can also use environment variables instead of the config file:

```bash
export SPREADSHEET_ID="your-spreadsheet-id"
export OPENAI_API_KEY="your-openai-api-key"
export SERVICE_ACCOUNT_KEY_FILE="your-service-account-key.json"
export SERVICE_ACCOUNT_EMAIL="your-service-account@project.iam.gserviceaccount.com"
export PORT=5000
export CORS_ORIGIN="http://localhost:3000"
```

## Troubleshooting

### Common Issues

1. **"Incorrect API key provided"**: Check your OpenAI API key in the config
2. **"Failed to fetch data from Google Sheets"**: Verify your service account has access to the sheet
3. **"Connection refused"**: Make sure the backend server is running on port 5000

### Logs

Check the backend console for detailed error messages and processing logs.

## Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Test thoroughly
5. Submit a pull request

## License

This project is licensed under the MIT License.