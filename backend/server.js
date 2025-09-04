const express = require('express');
const cors = require('cors');
const { google } = require('googleapis');
const path = require('path');
const config = require('./config.example');
const fs = require('fs');
const axios = require('axios');
const cheerio = require('cheerio');
const OpenAI = require('openai');
const GlassdoorScraper = require('./glassdoorScraper');
// Simple concurrency limiter to avoid external ESM/CJS issues
async function runWithConcurrencyLimit(items, limit, taskFn) {
  const results = new Array(items.length);
  let nextIndex = 0;

  async function worker() {
    while (true) {
      const current = nextIndex++;
      if (current >= items.length) return;
      try {
        results[current] = await taskFn(items[current], current);
      } catch (e) {
        results[current] = e;
      }
    }
  }

  const workers = Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, () => worker());
  await Promise.all(workers);
  return results;
}

// Retry logic with exponential backoff
const retryWithBackoff = async (fn, maxRetries = 3, baseDelay = 1000) => {
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (error) {
      if (attempt === maxRetries) throw error;
      
      // Don't retry on certain status codes
      if (error.response?.status === 404 || error.response?.status === 410) {
        throw error;
      }
      
      // Add random delay to avoid detection
      const delay = baseDelay * Math.pow(2, attempt - 1) + Math.random() * 1000;
      console.log(`Attempt ${attempt} failed, retrying in ${Math.round(delay)}ms...`);
      await new Promise(resolve => setTimeout(resolve, delay));
    }
  }
};

const app = express();
const PORT = config.PORT;

// Initialize OpenAI
const openai = new OpenAI({
  apiKey: config.OPENAI_API_KEY,
});

// Add rotating user agents to bypass anti-bot detection
const userAgents = [
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:109.0) Gecko/20100101 Firefox/121.0',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.1 Safari/605.1.15',
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
];

const getRandomUserAgent = () => userAgents[Math.floor(Math.random() * userAgents.length)];

// Enhanced headers for different job sites
const getEnhancedHeaders = (url) => {
  const baseHeaders = {
    'User-Agent': getRandomUserAgent(),
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
    'Accept-Language': 'en-US,en;q=0.5',
    'Accept-Encoding': 'gzip, deflate, br',
    'DNT': '1',
    'Connection': 'keep-alive',
    'Upgrade-Insecure-Requests': '1',
    'Sec-Fetch-Dest': 'document',
    'Sec-Fetch-Mode': 'navigate',
    'Sec-Fetch-Site': 'none',
    'Cache-Control': 'max-age=0'
  };

  // Site-specific headers
  if (url.includes('glassdoor.com')) {
    return {
      ...baseHeaders,
      'Referer': 'https://www.google.com/',
      'Origin': 'https://www.glassdoor.com',
      'Sec-Fetch-Site': 'cross-site'
    };
  }
  
  if (url.includes('ziprecruiter.com')) {
    return {
      ...baseHeaders,
      'Referer': 'https://www.google.com/',
      'Origin': 'https://www.ziprecruiter.com'
    };
  }
  
  if (url.includes('workday.com')) {
    return {
      ...baseHeaders,
      'Referer': 'https://www.google.com/',
      'Origin': 'https://gdit.wd5.myworkdayjobs.com'
    };
  }
  
  if (url.includes('smartrecruiters.com')) {
    return {
      ...baseHeaders,
      'Referer': 'https://www.google.com/',
      'Origin': 'https://jobs.smartrecruiters.com'
    };
  }
  
  return baseHeaders;
};

// TODO: Future enhancement - Add proxy support for bypassing IP-based blocks
// const getProxyConfig = () => {
//   return {
//     proxy: {
//       host: process.env.PROXY_HOST,
//       port: process.env.PROXY_PORT,
//       auth: process.env.PROXY_AUTH
//     }
//   };
// };

// Advanced anti-bot bypass for blocked sites
const getAdvancedHeaders = (url) => {
  const baseHeaders = getEnhancedHeaders(url);
  
  // Add more sophisticated headers for blocked sites
  if (url.includes('glassdoor.com') || url.includes('ziprecruiter.com')) {
    return {
      ...baseHeaders,
      'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8',
      'Accept-Language': 'en-US,en;q=0.9',
      'Accept-Encoding': 'gzip, deflate, br',
      'Cache-Control': 'no-cache',
      'Pragma': 'no-cache',
      'Sec-Ch-Ua': '"Not_A Brand";v="8", "Chromium";v="120", "Google Chrome";v="120"',
      'Sec-Ch-Ua-Mobile': '?0',
      'Sec-Ch-Ua-Platform': '"Windows"',
      'Sec-Fetch-Dest': 'document',
      'Sec-Fetch-Mode': 'navigate',
      'Sec-Fetch-Site': 'cross-site',
      'Sec-Fetch-User': '?1',
      'Upgrade-Insecure-Requests': '1',
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
    };
  }
  
  return baseHeaders;
};

// Selenium-based Glassdoor scraper for blocked URLs
async function scrapeGlassdoorWithSelenium(url) {
  const scraper = new GlassdoorScraper();
  
  try {
    console.log(`[GLASSDOOR-SELENIUM] Initializing scraper for: ${url}`);
    
    // Initialize the scraper
    const initialized = await scraper.initialize();
    if (!initialized) {
      throw new Error('Failed to initialize Selenium scraper');
    }
    
    // Scrape the job posting
    const result = await scraper.scrapeJobPosting(url);
    
    if (result.success) {
      console.log(`[GLASSDOOR-SELENIUM] Successfully scraped: ${url}`);
      return {
        success: true,
        html: result.html,
        jobData: result.data
      };
    } else {
      throw new Error(result.error || 'Selenium scraping failed');
    }
    
  } catch (error) {
    console.error(`[GLASSDOOR-SELENIUM] Error: ${error.message}`);
    return {
      success: false,
      error: error.message
    };
  } finally {
    // Always close the scraper
    await scraper.close();
  }
}

// Middleware
app.use(cors({
  origin: config.CORS_ORIGIN,
  credentials: true
}));
// Increase body size limits to handle large datasets
app.use(express.json({ limit: '25mb' }));
app.use(express.urlencoded({ limit: '25mb', extended: true }));

// Google Sheets service
class GoogleSheetsService {
  constructor() {
    this.auth = new google.auth.GoogleAuth({
      keyFile: path.join(__dirname, config.SERVICE_ACCOUNT_KEY_FILE),
      scopes: ['https://www.googleapis.com/auth/spreadsheets.readonly'],
    });
  }

  async getJobApplications() {
    try {
      const authClient = await this.auth.getClient();
      const sheets = google.sheets({ version: 'v4', auth: authClient });
      
      const response = await sheets.spreadsheets.values.get({
        spreadsheetId: config.SPREADSHEET_ID,
        range: config.RANGE,
        valueRenderOption: 'FORMATTED_VALUE',
        dateTimeRenderOption: 'FORMATTED_STRING'
      });

      const rows = response.data.values;
      if (!rows || rows.length === 0) {
        return [];
      }

      const headers = rows[0].map(h => (typeof h === 'string' ? h.trim() : h));
      const toLower = (s) => (typeof s === 'string' ? s.toLowerCase() : String(s ?? ''));
      const normalizeRow = (raw, originalRowArray) => {
        const normalized = {};
        // Copy all original keys
        Object.keys(raw).forEach((k) => {
          normalized[k] = raw[k];
        });

        // Build a lookup for case-insensitive header matching
        const lowerKeyToOriginal = Object.keys(raw).reduce((acc, k) => {
          acc[toLower(k)] = k;
          return acc;
        }, {});

        const getVal = (...candidates) => {
          for (const c of candidates) {
            const orig = lowerKeyToOriginal[toLower(c)];
            if (orig && raw[orig] !== undefined && raw[orig] !== '') return raw[orig];
          }
          return '';
        };

        // Standard fields: No, Bidder, Date, Company, Position, Url
        normalized.No = getVal('No', '#', 'Seq');
        // Prefer column I (index 8) if present for Bidder
        const bidderFromI = Array.isArray(originalRowArray) ? (originalRowArray[8] ?? '') : '';
        normalized.Bidder = bidderFromI !== ''
          ? bidderFromI
          : getVal('Bidder', 'Self', 'Assignee', 'Assigned To');
        normalized.Date = getVal('Date', 'Applied Date', 'Created Date');
        normalized.Company = getVal('Company', 'Employer');
        normalized.Position = getVal('Position', 'Title', 'Role');
        normalized.Url = getVal('Url', 'URL', 'Link');

        return normalized;
      };

      const data = rows.slice(1).map(row => {
        const raw = {};
        headers.forEach((header, index) => {
          const key = typeof header === 'string' ? header : String(header ?? index);
          const value = row[index] ?? '';
          raw[key] = value;
        });
        return normalizeRow(raw, row);
      });

      return data;
    } catch (error) {
      console.error('Error fetching from Google Sheets:', error);
      throw error;
    }
  }
}

// Cache management
let cachedData = [];
let lastRefreshedAt = null;
const cacheFilePath = path.join(__dirname, 'cache.json');

function loadCacheFromDisk() {
  try {
    if (fs.existsSync(cacheFilePath)) {
      const raw = fs.readFileSync(cacheFilePath, 'utf8');
      const parsed = JSON.parse(raw);
      cachedData = Array.isArray(parsed.data) ? parsed.data : [];
      lastRefreshedAt = parsed.lastRefreshedAt || null;
    }
  } catch (e) {
    console.error('Failed to load cache:', e);
  }
}

function saveCacheToDisk() {
  try {
    fs.writeFileSync(
      cacheFilePath,
      JSON.stringify({ data: cachedData, lastRefreshedAt }, null, 2),
      'utf8'
    );
  } catch (e) {
    console.error('Failed to save cache:', e);
  }
}

// Load cache on startup
loadCacheFromDisk();

// AI-powered job analysis
async function analyzeJobWithAI(url, html) {
  try {
    // Ensure html is a string
    const htmlString = typeof html === 'string' ? html : String(html || '');
    
    if (!htmlString || htmlString.length < 100) {
      return { error: 'Insufficient content to analyze' };
    }

    // First, do a comprehensive check for remote keywords in the full HTML
    const remoteKeywords = [
      // Direct remote indicators
      'remote', 'work from home', 'wfh', 'work anywhere', 'anywhere',
      'distributed', 'virtual', 'online', 'telecommute', 'flexible location',
      'location independent', 'no location requirement', 'work from anywhere',
      'fully remote', '100% remote', 'remote-first', 'remote-friendly',
      'us-remote', 'location type remote', 'remote work', 'remote position',
      'remote job', 'remote opportunity', 'remote role', 'remote employment',
      
      // Work style indicators
      'work style remote', 'work option remote', 'work type remote',
      'employment type remote', 'job type remote', 'position type remote',
      
      // Location flexibility
      'flexible work', 'flexible location', 'location flexible',
      'work location flexible', 'remote location', 'any location',
      'worldwide', 'global', 'international remote', 'remote anywhere',
      
      // Benefits and perks
      'remote work benefits', 'work from home benefits', 'remote perks',
      'flexible work arrangement', 'remote work policy', 'telecommuting policy',
      
      // Job requirements
      'remote work experience', 'work from home experience', 'telecommuting experience',
      'remote collaboration', 'virtual team', 'distributed team',
      
      // Company culture
      'remote culture', 'distributed culture', 'virtual first', 'remote-first company',
      'work from anywhere culture', 'flexible work culture',
      
      // Additional patterns found in job postings
      'work remotely', 'remote work option', 'remote work available',
      'can work remotely', 'remote work possible', 'remote work allowed',
      'work from anywhere', 'work from any location', 'work from any place',
      'location independent work', 'work without location restriction',
      'no office requirement', 'no commute required', 'work from your location'
    ];

    const htmlLower = htmlString.toLowerCase();
    const hasRemoteKeywords = remoteKeywords.some(keyword => htmlLower.includes(keyword));

    // Also check for specific remote work patterns in job descriptions
    const remotePatterns = [
      /work\s+from\s+(home|anywhere|remote)/i,
      /remote\s+(work|position|job|role|opportunity)/i,
      /(telecommute|telecommuting)/i,
      /(distributed|virtual)\s+(team|work|position)/i,
      /location\s+(independent|flexible|remote)/i,
      /work\s+(anywhere|remotely|from\s+home)/i,
      /(flexible|remote)\s+work\s+(arrangement|policy|option)/i
    ];

    const hasRemotePatterns = remotePatterns.some(pattern => pattern.test(htmlString));

    // Site-specific remote detection for known job sites
    let siteSpecificRemote = false;
    if (url.includes('workable.com')) {
      // Workable often has remote info in headers or specific sections
      const workableRemotePatterns = [
        /remote\s+(position|job|role|work)/i,
        /work\s+from\s+(home|anywhere|remote)/i,
        /location:\s*remote/i,
        /work\s+location:\s*remote/i,
        /remote\s+work\s+available/i,
        /can\s+work\s+remotely/i
      ];
      siteSpecificRemote = workableRemotePatterns.some(pattern => pattern.test(htmlString));
    }

    // Determine work option based on comprehensive remote detection
    const workOption = (hasRemoteKeywords || hasRemotePatterns || siteSpecificRemote) ? 'remote' : 'onsite';

    // Heuristic extraction of company and position from raw HTML before AI
    const $ = cheerio.load(htmlString);

    const normalize = (s) => (typeof s === 'string' ? s.replace(/\s+/g, ' ').trim() : '');
    const cleanCompany = (s) => normalize(s).replace(/^by\s+/i, '').replace(/\|.*$/, '').trim();
    const cleanTitle = (s) => normalize(s).replace(/\|.*$/, '').replace(/ - .*$/, '').trim();

    // Candidate position/title
    const candidatePosition = (
      $('h1').first().text()
      || $('meta[property="og:title"]').attr('content')
      || $('meta[name="twitter:title"]').attr('content')
      || $('title').text()
      || ''
    );

    // Candidate company
    const candidateCompany = (
      $('[itemprop="hiringOrganization"] [itemprop="name"]').first().text()
      || $('[itemprop="hiringOrganization"]').first().text()
      || $('meta[property="og:site_name"]').attr('content')
      || $('meta[name="twitter:site"]').attr('content')
      || $('[data-company-name]').first().attr('data-company-name')
      || $('[class*="company" i]').first().text()
      || ''
    );

    const companyHint = cleanCompany(candidateCompany);
    const positionHint = cleanTitle(candidatePosition);

    // Limit HTML content to avoid token limits - reduced from 12000 to 8000
    const limitedHtml = htmlString.substring(0, 8000);

    const prompt = `
Analyze this job posting HTML and extract the following information in JSON format:
{
  "company": "Company name (extract from page content, not URL)",
  "position": "Job title/position", 
  "location": "Job location (city, state, country) - be specific if mentioned",
  "workOption": "${workOption}",
  "confidence": "High/Medium/Low based on how clear the information is"
}

HINTS (use only if consistent with the HTML and clearly valid):
{
  "companyHint": ${JSON.stringify(companyHint)},
  "positionHint": ${JSON.stringify(positionHint)}
}

HTML Content:
${limitedHtml}

CRITICAL ANALYSIS INSTRUCTIONS:
1. COMPANY NAME: 
   - Look for company names in: page titles, company logos, "About Us" sections, job posting headers
   - Search for company names in: h1, h2, h3 tags, company information sections, job details
   - Common patterns: "Company Name is hiring", "Join Company Name", "Company Name offers"
   - AVOID extracting from URLs or generic text

2. JOB POSITION/TITLE:
   - Extract from: main job title, h1 tags, prominent position text, job description headers
   - Look for: "Senior Software Engineer", "Full Stack Developer", "Java Developer", etc.
   - Common patterns: "We're hiring a [Position]", "Position: [Job Title]", "Role: [Job Title]"
   - Be specific: "Senior Java Developer" not just "Developer"

3. LOCATION:
   - Find specific city/state/country from: job requirements, company info, location fields
   - Look in: headers, job details, requirements sections, company information
   - Be specific: "San Francisco, CA" not just "California"

4. WORK OPTION: This is already determined as "${workOption}" based on comprehensive analysis.

5. SEARCH THOROUGHLY in these sections:
   - Job titles and descriptions (MOST IMPORTANT)
   - Company information sections and headers
   - Job posting metadata and titles
   - Company logos and branding
   - Job requirements and qualifications
   - Location and work type fields

6. PAY SPECIAL ATTENTION to:
   - Header sections with company and position info
   - Job description text that mentions the role
   - Company names in various HTML elements
   - Job titles in prominent positions

7. RETURN ONLY VALID JSON, no other text or explanations.

IMPORTANT: This HTML contains a complete job posting. Analyze it thoroughly to extract accurate company, position, and location information. Focus on the most prominent and clear information available.
`;

    const completion = await openai.chat.completions.create({
      model: "gpt-3.5-turbo",
      messages: [{ role: "user", content: prompt }],
      temperature: 0.1,
      max_tokens: 1000
    });

    const response = completion.choices[0].message.content;
    
    // Better JSON parsing with error handling
    let result;
    try {
      // Try to extract JSON from the response (in case there's extra text)
      const jsonMatch = response.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        result = JSON.parse(jsonMatch[0]);
      } else {
        result = JSON.parse(response);
      }
    } catch (parseError) {
      console.error('JSON Parse Error:', parseError);
      console.error('Raw AI Response:', response);
      
      // Fallback: try to extract basic information manually
      result = {
        company: 'Analysis Failed',
        position: 'Analysis Failed',
        location: 'Analysis Failed',
        workOption: workOption,
        confidence: 'Low',
        error: 'Failed to parse AI response'
      };
    }
    
    // Validate and clean the result
    const looksGeneric = (text) => {
      const t = (text || '').toLowerCase();
      return (
        t === '' ||
        t === 'analysis failed' ||
        t === 'not specified' ||
        t === 'n/a' ||
        t === 'unknown'
      );
    };

    // Fallback to hints if AI output is weak or generic
    if (looksGeneric(result.company) || result.company === 'Company Not Found') {
      if (companyHint && companyHint.length > 1) {
        result.company = companyHint;
      } else {
        result.company = 'Company Not Found';
      }
    }

    if (looksGeneric(result.position) || result.position === 'Position Not Found') {
      if (positionHint && positionHint.length > 1) {
        result.position = positionHint;
      } else {
        result.position = 'Position Not Found';
      }
    }

    if (looksGeneric(result.location) || result.location === 'Location Not Found') {
      result.location = 'Location Not Found';
    }
    
    // Ensure workOption is set correctly
    result.workOption = workOption;
    
    // Debug logging
    console.log(`[AI-ANALYSIS] URL: ${url}`);
    console.log(`[AI-ANALYSIS] Company: ${result.company}`);
    console.log(`[AI-ANALYSIS] Position: ${result.position}`);
    console.log(`[AI-ANALYSIS] Location: ${result.location}`);
    console.log(`[AI-ANALYSIS] Work Option: ${result.workOption}`);
    
    return result;
  } catch (error) {
    console.error('AI Analysis Error:', error);
    return { error: error.message };
  }
}

// Routes
app.get('/api/job-applications', async (req, res) => {
  try {
    // Serve from cache by default
    res.json(cachedData);
  } catch (error) {
    console.error('API Error:', error);
    res.status(500).json({ 
      error: 'Failed to fetch data from Google Sheets',
      details: error.message 
    });
  }
});

app.post('/api/refresh', async (req, res) => {
  try {
    const sheetsService = new GoogleSheetsService();
    const fresh = await sheetsService.getJobApplications();

    // Normalize and sort by Date desc if present
    const parseDate = (value) => {
      if (!value) return 0;
      const d = new Date(value);
      return isNaN(d.getTime()) ? 0 : d.getTime();
    };

    const freshSorted = Array.isArray(fresh)
      ? [...fresh].sort((a, b) => parseDate(b?.Date) - parseDate(a?.Date))
      : [];

    // Preserve existing analysis results by merging with new data
    const existingAnalysis = new Map();
    cachedData.forEach((item, index) => {
      const key = `${item.Url || ''}-${item.Date || ''}-${item.Company || ''}`;
      if (item.AIAnalysis || item.ScrapedTitle || item.AnalysisStatus) {
        existingAnalysis.set(key, {
          AIAnalysis: item.AIAnalysis,
          ScrapedTitle: item.ScrapedTitle,
          ScrapedCompany: item.ScrapedCompany,
          ScrapedLocation: item.ScrapedLocation,
          ScrapedSalary: item.ScrapedSalary,
          ScrapedEmploymentType: item.ScrapedEmploymentType,
          AnalysisStatus: item.AnalysisStatus,
          AnalysisError: item.AnalysisError,
          ResolvedUrl: item.ResolvedUrl
        });
      }
    });

    // Merge new data with existing analysis results
    cachedData = freshSorted.map(item => {
      const key = `${item.Url || ''}-${item.Date || ''}-${item.Company || ''}`;
      const existing = existingAnalysis.get(key);
      return {
        ...item,
        ...(existing || {})
      };
    });

    lastRefreshedAt = new Date().toISOString();
    saveCacheToDisk();

    console.log(`[REFRESH] Updated ${cachedData.length} records, preserved ${existingAnalysis.size} analysis results`);

    res.json({ 
      status: 'ok', 
      count: cachedData.length, 
      lastRefreshedAt,
      preservedAnalysis: existingAnalysis.size
    });
  } catch (error) {
    console.error('Refresh Error:', error);
    res.status(500).json({ 
      error: 'Failed to refresh data from Google Sheets',
      details: error.message 
    });
  }
});

app.post('/api/save-cleaned-data', async (req, res) => {
  try {
    const { data } = req.body;
    
    if (!Array.isArray(data)) {
      return res.status(400).json({ error: 'Invalid data format' });
    }

    // Update cache with cleaned data
    cachedData = [...data];
    lastRefreshedAt = new Date().toISOString();
    saveCacheToDisk();

    res.json({ 
      status: 'ok', 
      message: 'Cleaned data saved successfully',
      count: cachedData.length,
      lastRefreshedAt 
    });
  } catch (error) {
    console.error('Save Cleaned Data Error:', error);
    res.status(500).json({ 
      error: 'Failed to save cleaned data',
      details: error.message 
    });
  }
});

// AI-powered job analysis endpoint for selected date
app.post('/api/analyze-jobs', async (req, res) => {
  try {
    const { rows } = req.body || {};
    const rowsToAnalyze = Array.isArray(rows) && rows.length ? rows : [];

    console.log(`[AI-ANALYZE-SELECTED] Starting analysis. Target rows: ${rowsToAnalyze.length}`);

    // Filter to only analyze jobs that have URLs (allow re-analysis)
    const unanalyzedJobs = rowsToAnalyze.filter((item, index) => {
      return (item.Url || item.URL);
    });

    console.log(`[AI-ANALYZE-SELECTED] Found ${unanalyzedJobs.length} unanalyzed jobs out of ${rowsToAnalyze.length} selected`);

    if (unanalyzedJobs.length === 0) {
      return res.json({ status: 'completed', message: 'All selected jobs already analyzed', total: 0 });
    }

    // Set up Server-Sent Events for real-time updates
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Cache-Control'
    });

    const fetchAndAnalyze = async (row, index) => {
      const url = row.Url || row.URL || '';
      if (!url) {
        return { index: -1, status: 'skipped', reason: 'No URL' };
      }
      
      // Find the original index in cachedData by matching URL and other identifying fields
      const globalIndex = cachedData.findIndex(item => 
        (item.Url === url || item.URL === url) && 
        item.Company === row.Company && 
        item.Position === row.Position
      );
      
      if (globalIndex === -1) {
        console.warn(`[AI-ANALYZE] Could not find original index for URL: ${url}`);
        return { index: -1, status: 'skipped', reason: 'Could not find original row' };
      }

      try {
        // Send status update
        res.write(`data: ${JSON.stringify({ index: globalIndex, status: 'fetching', url })}\n\n`);

        // Try regular HTTP request first
        let response;
        let html;
        
        try {
          response = await retryWithBackoff(async () => {
            return axios.get(url, {
              timeout: 15000,
              headers: getAdvancedHeaders(url),
              maxRedirects: 5,
              validateStatus: (s) => s >= 200 && s < 400,
            });
          });
          html = response.data;
        } catch (httpError) {
          // If HTTP request fails and it's a Glassdoor URL, try Selenium
          if (url.includes('glassdoor.com') && (httpError.response?.status === 403 || httpError.code === 'ECONNREFUSED')) {
            console.log(`[AI-ANALYZE] HTTP failed for Glassdoor, trying Selenium: ${url}`);
            
            try {
              const seleniumResult = await scrapeGlassdoorWithSelenium(url);
              if (seleniumResult.success) {
                html = seleniumResult.html;
                console.log(`[AI-ANALYZE] Selenium succeeded for Glassdoor: ${url}`);
              } else {
                throw new Error(`Selenium failed: ${seleniumResult.error}`);
              }
            } catch (seleniumError) {
              console.error(`[AI-ANALYZE] Both HTTP and Selenium failed for Glassdoor: ${url}`, seleniumError.message);
              throw httpError; // Re-throw original error
            }
          } else {
            // Re-throw HTTP error for non-Glassdoor URLs or other errors
            throw httpError;
          }
        }
        
        console.log(`[AI-ANALYZE] Successfully fetched ${url} (${html.length} chars)`);
        
        // Check if content is blocked or empty
        if (html.length < 100 || html.includes('Access Denied') || html.includes('Blocked') || html.includes('Forbidden')) {
          throw new Error('Content blocked or access denied');
        }
        
        // Send status update
        res.write(`data: ${JSON.stringify({ index: globalIndex, status: 'analyzing', url })}\n\n`);
        
        const analysis = await analyzeJobWithAI(url, html);
        
        // Update cache
        if (cachedData[globalIndex]) {
          cachedData[globalIndex].AIAnalysis = analysis;
          cachedData[globalIndex].AnalysisStatus = 'completed';
        }
        
        // Send result
        res.write(`data: ${JSON.stringify({ index: globalIndex, status: 'completed', analysis, url })}\n\n`);
        
        return { index: globalIndex, status: 'completed', analysis };
      } catch (error) {
        console.error(`Error analyzing ${url}:`, error.message);
        
        let errorStatus = 'error';
        let errorMessage = error.message;
        
        // Check for specific error types
        if (error.code === 'ENOTFOUND' || error.code === 'ECONNREFUSED') {
          errorStatus = 'expired';
          errorMessage = 'Job posting not found or expired';
        } else if (error.response?.status === 404) {
          errorStatus = 'expired';
          errorMessage = 'Job posting has expired or been removed';
        } else if (error.response?.status === 403) {
          errorStatus = 'blocked';
          errorMessage = 'Access blocked by website (anti-bot protection)';
        } else if (error.response?.status >= 400 && error.response?.status < 500) {
          errorStatus = 'expired';
          errorMessage = 'Job posting no longer available';
        }
        
        const errorResult = { index: globalIndex, status: errorStatus, error: errorMessage, url };
        res.write(`data: ${JSON.stringify(errorResult)}\n\n`);
        
        if (cachedData[globalIndex]) {
          cachedData[globalIndex].AnalysisStatus = errorStatus;
          cachedData[globalIndex].AnalysisError = errorMessage;
          
          // Set default analysis for expired/blocked jobs
          if (errorStatus === 'expired') {
            cachedData[globalIndex].AIAnalysis = {
              company: 'Expired Job',
              position: 'Position No Longer Available',
              location: 'N/A',
              workOption: 'unknown'
            };
          } else if (errorStatus === 'blocked') {
            cachedData[globalIndex].AIAnalysis = {
              company: 'Access Blocked',
              position: 'Website Protected (Glassdoor, etc.)',
              location: 'N/A',
              workOption: 'unknown'
            };
          }
        }
        
        return errorResult;
      }
    };

    // Process with concurrency limit
    const concurrency = 2; // Lower for AI analysis
    const results = await runWithConcurrencyLimit(
      unanalyzedJobs,
      concurrency,
      fetchAndAnalyze
    );

    // Save cache
    saveCacheToDisk();

    // Send completion
    res.write(`data: ${JSON.stringify({ status: 'completed', total: results.length, analyzed: unanalyzedJobs.length })}\n\n`);
    res.end();

  } catch (error) {
    console.error('AI Analysis Error:', error);
    res.write(`data: ${JSON.stringify({ status: 'error', error: error.message })}\n\n`);
    res.end();
  }
});

// AI-powered job analysis endpoint for forced re-analysis of all applications
app.post('/api/analyze-all-jobs-again', async (req, res) => {
  try {
    console.log(`[AI-ANALYZE-ALL-AGAIN] Starting forced re-analysis for all applications. Total: ${cachedData.length}`);

    // Get all jobs with URLs (don't filter out already analyzed ones)
    const jobsToAnalyze = cachedData.filter((item, index) => {
      return (item.Url || item.URL);
    });

    console.log(`[AI-ANALYZE-ALL-AGAIN] Found ${jobsToAnalyze.length} jobs with URLs to re-analyze`);

    if (jobsToAnalyze.length === 0) {
      return res.json({ status: 'completed', message: 'No jobs with URLs found', total: 0 });
    }

    // Set up Server-Sent Events for real-time updates
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Cache-Control'
    });

    const fetchAndAnalyze = async (row, index) => {
      const url = row.Url || row.URL || '';
      if (!url) {
        return { index: -1, status: 'skipped', reason: 'No URL' };
      }
      
      // Find the original index in cachedData by matching URL and other identifying fields
      const globalIndex = cachedData.findIndex(item => 
        (item.Url === url || item.URL === url) && 
        item.Company === row.Company && 
        item.Position === row.Position
      );
      
      if (globalIndex === -1) {
        console.warn(`[AI-ANALYZE] Could not find original index for URL: ${url}`);
        return { index: -1, status: 'skipped', reason: 'Could not find original row' };
      }

      try {
        // Send status update
        res.write(`data: ${JSON.stringify({ index: globalIndex, status: 'fetching', url })}\n\n`);

        // Try regular HTTP request first
        let response;
        let html;
        
        try {
          response = await retryWithBackoff(async () => {
            return axios.get(url, {
              timeout: 15000,
              headers: getAdvancedHeaders(url),
              maxRedirects: 5,
              validateStatus: (s) => s >= 200 && s < 400,
            });
          });
          html = response.data;
        } catch (httpError) {
          // If HTTP request fails and it's a Glassdoor URL, try Selenium
          if (url.includes('glassdoor.com') && (httpError.response?.status === 403 || httpError.code === 'ECONNREFUSED')) {
            console.log(`[AI-ANALYZE-ALL-AGAIN] HTTP failed for Glassdoor, trying Selenium: ${url}`);
            
            try {
              const seleniumResult = await scrapeGlassdoorWithSelenium(url);
              if (seleniumResult.success) {
                html = seleniumResult.html;
                console.log(`[AI-ANALYZE-ALL-AGAIN] Selenium succeeded for Glassdoor: ${url}`);
              } else {
                throw new Error(`Selenium failed: ${seleniumResult.error}`);
              }
            } catch (seleniumError) {
              console.error(`[AI-ANALYZE-ALL-AGAIN] Both HTTP and Selenium failed for Glassdoor: ${url}`, seleniumError.message);
              throw httpError; // Re-throw original error
            }
          } else {
            // Re-throw HTTP error for non-Glassdoor URLs or other errors
            throw httpError;
          }
        }

        console.log(`[AI-ANALYZE-ALL-AGAIN] Successfully fetched ${url} (${html.length} chars)`);
        
        // Check if content is blocked or empty
        if (html.length < 100 || html.includes('Access Denied') || html.includes('Blocked') || html.includes('Forbidden')) {
          throw new Error('Content blocked or access denied');
        }
        
        // Send status update
        res.write(`data: ${JSON.stringify({ index: globalIndex, status: 'analyzing', url })}\n\n`);

        // Analyze with AI
        const analysis = await analyzeJobWithAI(url, html);

        // Update cache (overwrite existing analysis)
        if (cachedData[globalIndex]) {
          cachedData[globalIndex].AIAnalysis = analysis;
          cachedData[globalIndex].AnalysisStatus = 'completed';
          cachedData[globalIndex].AnalysisError = null; // Clear any previous errors
        }

        // Send result
        res.write(`data: ${JSON.stringify({ index: globalIndex, status: 'completed', analysis, url })}\n\n`);

        return { index: globalIndex, status: 'completed', analysis };
      } catch (error) {
        console.error(`Error analyzing ${url}:`, error.message);
        
        let errorStatus = 'error';
        let errorMessage = error.message;
        
        // Check for specific error types
        if (error.code === 'ENOTFOUND' || error.code === 'ECONNREFUSED') {
          errorStatus = 'expired';
          errorMessage = 'Job posting not found or expired';
        } else if (error.response?.status === 404) {
          errorStatus = 'expired';
          errorMessage = 'Job posting has expired or been removed';
        } else if (error.response?.status === 403) {
          errorStatus = 'blocked';
          errorMessage = 'Access blocked by website (anti-bot protection)';
        } else if (error.response?.status >= 400 && error.response?.status < 500) {
          errorStatus = 'expired';
          errorMessage = 'Job posting no longer available';
        }
        
        const errorResult = { index: globalIndex, status: errorStatus, error: errorMessage, url };
        res.write(`data: ${JSON.stringify(errorResult)}\n\n`);
        
        if (cachedData[globalIndex]) {
          cachedData[globalIndex].AnalysisStatus = errorStatus;
          cachedData[globalIndex].AnalysisError = errorMessage;
          
          // Set default analysis for expired/blocked jobs
          if (errorStatus === 'expired') {
            cachedData[globalIndex].AIAnalysis = {
              company: 'Expired Job',
              position: 'Position No Longer Available',
              location: 'N/A',
              workOption: 'unknown'
            };
          } else if (errorStatus === 'blocked') {
            cachedData[globalIndex].AIAnalysis = {
              company: 'Access Blocked',
              position: 'Website Protected (Glassdoor, etc.)',
              location: 'N/A',
              workOption: 'unknown'
            };
          }
        }

        return errorResult;
      }
    };

    // Process with concurrency limit
    const concurrency = 2; // Lower for AI analysis
    const results = await runWithConcurrencyLimit(
      jobsToAnalyze,
      concurrency,
      fetchAndAnalyze
    );

    // Save cache
    saveCacheToDisk();

    // Send completion
    res.write(`data: ${JSON.stringify({ status: 'completed', total: results.length, analyzed: jobsToAnalyze.length })}\n\n`);
    res.end();

  } catch (error) {
    console.error('AI Analysis Error:', error);
    res.write(`data: ${JSON.stringify({ status: 'error', error: error.message })}\n\n`);
    res.end();
  }
});

// Scrape titles (and basic metadata) from URLs with rate limiting
app.post('/api/scrape', async (req, res) => {
  try {
    const { rows } = req.body || {};
    const rowsToScrape = Array.isArray(rows) && rows.length ? rows : cachedData;

    console.log(`[SCRAPE] Starting scrape. Target rows: ${rowsToScrape.length}`);
    const concurrency = 3; // up to 3 concurrent requests

    const fetchDetails = async (url) => {
      if (!url) return { title: '', finalUrl: '', company: '', location: '', salary: '', employmentType: '' };
      try {
        const response = await axios.get(url, {
          timeout: 15000,
          headers: getAdvancedHeaders(url),
          maxRedirects: 5,
          validateStatus: (s) => s >= 200 && s < 400,
        });
        const html = response.data;
        const $ = cheerio.load(html);
        const title = ($('meta[property="og:title"]').attr('content')
          || $('meta[name="twitter:title"]').attr('content')
          || $('title').text() || '').trim();
        const company = (
          $('meta[property="og:site_name"]').attr('content')
          || $('meta[name="twitter:site"]').attr('content')
          || $('[itemprop="hiringOrganization"] [itemprop="name"]').first().text()
          || $('[itemprop="hiringOrganization"]').first().text()
          || $('meta[name="company"]').attr('content')
          || $('[data-company-name]').first().attr('data-company-name')
          || $('[class*="company" i]').first().text()
          || ''
        ).toString().trim();
        const location = (
          $('[itemprop="jobLocation"] [itemprop="addressLocality"]').first().text()
          || $('[itemprop="jobLocation"]').first().text()
          || $('meta[name="job_location"]').attr('content')
          || $('[class*="location" i]').first().text()
          || ''
        ).toString().trim();
        const salary = (
          $('[itemprop="baseSalary"]').first().text()
          || $('meta[name="salary"]').attr('content')
          || $('[class*="salary" i]').first().text()
          || ''
        ).toString().trim();
        const employmentType = (
          $('[itemprop="employmentType"]').first().text()
          || $('meta[name="employment_type"]').attr('content')
          || $('[class*="employment" i], [class*="type" i]').first().text()
          || ''
        ).toString().trim();
        return { title, finalUrl: response.request?.res?.responseUrl || url, company, location, salary, employmentType };
      } catch (e) {
        return { title: '', finalUrl: url, company: '', location: '', salary: '', employmentType: '' };
      }
    };

    const startedAt = Date.now();
    const results = await runWithConcurrencyLimit(
      rowsToScrape,
      concurrency,
      async (row, idx) => {
        const url = row.Url || row.URL || '';
        const { title, finalUrl, company, location, salary, employmentType } = await fetchDetails(url);
        return { index: idx, title, finalUrl, company, location, salary, employmentType };
      }
    );

    // Merge titles into cache data by index if using cachedData, else map by URL
    if (rowsToScrape === cachedData) {
      results.forEach(({ index, title, finalUrl, company, location, salary, employmentType }) => {
        if (!cachedData[index]) return;
        cachedData[index].ScrapedTitle = title;
        cachedData[index].ScrapedCompany = company;
        cachedData[index].ScrapedLocation = location;
        cachedData[index].ScrapedSalary = salary;
        cachedData[index].ScrapedEmploymentType = employmentType;
        if (finalUrl && finalUrl !== cachedData[index].Url) {
          cachedData[index].ResolvedUrl = finalUrl;
        }
      });
    } else {
      const urlToIndex = new Map();
      cachedData.forEach((r, i) => urlToIndex.set((r.Url || '').toString(), i));
      results.forEach(({ title, finalUrl, company, location, salary, employmentType }) => {
        const idx = urlToIndex.get(finalUrl) ?? urlToIndex.get(finalUrl.split('?')[0]);
        if (idx !== undefined) {
          cachedData[idx].ScrapedTitle = title;
          cachedData[idx].ScrapedCompany = company;
          cachedData[idx].ScrapedLocation = location;
          cachedData[idx].ScrapedSalary = salary;
          cachedData[idx].ScrapedEmploymentType = employmentType;
        }
      });
    }

    saveCacheToDisk();
    const durationMs = Date.now() - startedAt;
    const filled = results.filter(r => (r?.title || r?.company || r?.location || r?.salary || r?.employmentType)).length;
    console.log(`[SCRAPE] Completed. Updated: ${results.length}, With any data: ${filled}, Duration: ${durationMs}ms`);
    // Log sample of first 3 results
    console.log('[SCRAPE] Sample:', results.slice(0, 3));
    res.json({ status: 'ok', updated: results.length, withAnyData: filled, durationMs });
  } catch (error) {
    console.error('Scrape Error:', error);
    res.status(500).json({ error: 'Failed to scrape URLs', details: error.message });
  }
});

app.get('/api/health', (req, res) => {
  res.json({ 
    status: 'OK', 
    message: 'Bidder Checker API is running',
    config: {
      spreadsheetId: config.SPREADSHEET_ID,
      range: config.RANGE,
      serviceAccount: config.SERVICE_ACCOUNT_EMAIL
    },
    cache: {
      lastRefreshedAt,
      count: Array.isArray(cachedData) ? cachedData.length : 0
    }
  });
});

// Start server
app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
  console.log(`Health check: http://localhost:${PORT}/api/health`);
  console.log(`Job applications: http://localhost:${PORT}/api/job-applications`);
  console.log(`CORS origin: ${config.CORS_ORIGIN}`);
});
