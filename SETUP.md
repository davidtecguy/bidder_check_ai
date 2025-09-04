# Quick Setup Guide

## 🚀 Get Started in 5 Minutes

### 1. Get Your Google Sheet ID
- Open your "Job applications" Google Sheet
- Copy the ID from the URL: `https://docs.google.com/spreadsheets/d/SPREADSHEET_ID/edit`
- Replace `YOUR_ACTUAL_SPREADSHEET_ID_HERE` in `backend/config.js`

### 2. Place Your Service Account Key
- Put `neural-orbit-470500-j4-99bdf27c1545.json` in the `backend/` folder
- Make sure the file name matches what's in `config.js`

### 3. Run the Application
```bash
# Option 1: Use the startup script
./start.sh

# Option 2: Manual start
cd backend && npm install && npm start
# In another terminal:
cd frontend && npm install && npm start
```

### 4. Access Your Dashboard
- Frontend: http://localhost:3000
- Backend API: http://localhost:5000
- Health Check: http://localhost:5000/api/health

## 🔧 Configuration

The main configuration is in `backend/config.js`:

```javascript
SPREADSHEET_ID: 'your_actual_spreadsheet_id_here',
RANGE: 'PDH(8/4 -!A:E', // Your tab name and columns
```

## 📊 Expected Data Structure

Your Google Sheet should have these columns:
- **A**: Date
- **B**: Company  
- **C**: Position
- **D**: Url
- **E**: Bidder

## 🆘 Troubleshooting

1. **Check the health endpoint**: http://localhost:5000/api/health
2. **Verify service account access** to your Google Sheet
3. **Check browser console** for frontend errors
4. **Check terminal** for backend errors

## 📝 Next Steps

- Customize the UI in `src/App.js`
- Add more features like filtering and sorting
- Deploy to production (Heroku, Vercel, etc.)
