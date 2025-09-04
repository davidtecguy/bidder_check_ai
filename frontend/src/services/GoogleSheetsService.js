export class GoogleSheetsService {
  constructor() {
    this.API_BASE_URL = process.env.REACT_APP_API_URL || 'http://localhost:5000';
  }

  async getJobApplications() {
    try {
      const response = await fetch(`${this.API_BASE_URL}/api/job-applications`);
      
      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }
      
      const data = await response.json();
      console.log('[API] Fetched job applications:', data.length);
      return data;
      
    } catch (error) {
      console.error('Error fetching data from API:', error);
      throw new Error('Failed to fetch data from Google Sheets');
    }
  }

  async refreshData() {
    try {
      const response = await fetch(`${this.API_BASE_URL}/api/refresh`, {
        method: 'POST'
      });
      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }
      const res = await response.json();
      console.log('[API] Refresh response:', res);
      return res;
    } catch (error) {
      console.error('Error refreshing data from API:', error);
      throw new Error('Failed to refresh data from Google Sheets');
    }
  }

  async saveCleanedData(cleanedData) {
    try {
      const response = await fetch(`${this.API_BASE_URL}/api/save-cleaned-data`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ data: cleanedData })
      });
      
      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }
      const res = await response.json();
      console.log('[API] Save cleaned data response:', res);
      return res;
    } catch (error) {
      console.error('Error saving cleaned data:', error);
      throw new Error('Failed to save cleaned data');
    }
  }

  async scrapeAll(rows) {
    try {
      const response = await fetch(`${this.API_BASE_URL}/api/scrape`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rows })
      });
      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }
      const res = await response.json();
      console.log('[API] Scrape response:', res);
      return res;
    } catch (error) {
      console.error('Error scraping URLs:', error);
      throw new Error('Failed to scrape URLs');
    }
  }

  async analyzeJobsWithAI(rows, onUpdate) {
    try {
      const response = await fetch(`${this.API_BASE_URL}/api/analyze-jobs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rows })
      });

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        const chunk = decoder.decode(value);
        const lines = chunk.split('\n');

        for (const line of lines) {
          if (line.startsWith('data: ')) {
            try {
              const data = JSON.parse(line.slice(6));
              if (onUpdate) onUpdate(data);
            } catch (e) {
              console.warn('Failed to parse SSE data:', e);
            }
          }
        }
      }
    } catch (error) {
      console.error('Error analyzing jobs with AI:', error);
      throw new Error('Failed to analyze jobs with AI');
    }
  }

  async analyzeAllJobsAgainWithAI(onUpdate) {
    try {
      const response = await fetch(`${this.API_BASE_URL}/api/analyze-all-jobs-again`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' }
      });
      
      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        const chunk = decoder.decode(value);
        const lines = chunk.split('\n');

        for (const line of lines) {
          if (line.startsWith('data: ')) {
            try {
              const data = JSON.parse(line.slice(6));
              if (onUpdate) onUpdate(data);
            } catch (e) {
              console.warn('Failed to parse SSE data:', e);
            }
          }
        }
      }
    } catch (error) {
      console.error('Error analyzing all jobs again with AI:', error);
      throw new Error('Failed to analyze all jobs again with AI');
    }
  }

  // Fallback method for development/testing
  getMockData() {
    return [
      {
        Date: '2024-01-15',
        Company: 'Tech Corp',
        Position: 'Senior Developer',
        Url: 'https://example.com/job1',
        Bidder: 'John Doe'
      },
      {
        Date: '2024-01-16',
        Company: 'Startup Inc',
        Position: 'Full Stack Engineer',
        Url: 'https://example.com/job2',
        Bidder: 'Jane Smith'
      }
    ];
  }
}
