const { Builder, By, until } = require('selenium-webdriver');
const chrome = require('selenium-webdriver/chrome');

class GlassdoorScraper {
  constructor() {
    this.driver = null;
    this.options = new chrome.Options();
    
    // Configure Chrome options for better scraping
    this.options.addArguments(
      '--no-sandbox',
      '--disable-dev-shm-usage',
      '--disable-blink-features=AutomationControlled',
      '--disable-extensions',
      '--disable-plugins',
      '--disable-images',
      '--disable-javascript', // Disable JS for faster loading
      '--headless', // Run in background
      '--window-size=1920,1080',
      '--disable-gpu',
      '--disable-software-rasterizer',
      '--disable-web-security',
      '--allow-running-insecure-content',
      '--remote-debugging-port=0', // Use random port
      '--disable-background-timer-throttling',
      '--disable-backgrounding-occluded-windows',
      '--disable-renderer-backgrounding',
      '--user-agent=Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
    );
    
    // Set the correct Chrome binary path for Ubuntu
    this.options.setChromeBinaryPath('/usr/bin/chromium-browser');
    
    // Hide automation indicators
    this.options.excludeSwitches(['enable-automation']);
    this.options.addArguments('--disable-blink-features=AutomationControlled');
  }

  async initialize() {
    try {
      // Check environment variable first
      const envChromePath = process.env.CHROME_BIN || process.env.CHROMIUM_BIN;
      if (envChromePath && require('fs').existsSync(envChromePath)) {
        this.options.setChromeBinaryPath(envChromePath);
        console.log(`[GLASSDOOR-SCRAPER] Using Chrome from environment: ${envChromePath}`);
        return await this.initializeDriver();
      }
      
      // Try to find Chrome binary in common locations (prioritize system version)
      const chromePaths = [
        '/usr/bin/chromium-browser',  // System installed version (PRIORITY 1)
        '/usr/bin/google-chrome',     // System Google Chrome (PRIORITY 2)
        '/usr/bin/chromium',          // Alternative system path (PRIORITY 3)
        '/snap/bin/chromium',         // Snap version (LAST RESORT)
        '/usr/bin/google-chrome-stable'
      ];
      
      let chromeFound = false;
      for (const path of chromePaths) {
        try {
          const fs = require('fs');
          if (fs.existsSync(path)) {
            this.options.setChromeBinaryPath(path);
            console.log(`[GLASSDOOR-SCRAPER] Found Chrome at: ${path}`);
            chromeFound = true;
            break;
          }
        } catch (e) {
          // Continue to next path
        }
      }
      
      if (!chromeFound) {
        console.log('[GLASSDOOR-SCRAPER] Chrome not found in common paths, using system default');
      }
      
      return await this.initializeDriver();
    } catch (error) {
      console.error('[GLASSDOOR-SCRAPER] Failed to initialize driver:', error.message);
      return false;
    }
  }
  
  async initializeDriver() {
    try {
      this.driver = await new Builder()
        .forBrowser('chrome')
        .setChromeOptions(this.options)
        .build();
      
      // Execute script to hide webdriver property
      await this.driver.executeScript("Object.defineProperty(navigator, 'webdriver', {get: () => undefined})");
      
      console.log('[GLASSDOOR-SCRAPER] Driver initialized successfully');
      return true;
    } catch (error) {
      console.error('[GLASSDOOR-SCRAPER] Failed to initialize driver:', error.message);
      return false;
    }
  }

  async scrapeJobPosting(url) {
    if (!this.driver) {
      throw new Error('Driver not initialized');
    }

    try {
      console.log(`[GLASSDOOR-SCRAPER] Scraping: ${url}`);
      
      // Navigate to the job posting
      await this.driver.get(url);
      
      // Wait for page to load
      await this.driver.wait(until.elementLocated(By.css('body')), 10000);
      
      // Wait a bit for dynamic content
      await this.sleep(3000);
      
      // Try to close any popups or modals
      await this.closePopups();
      
      // Extract job information
      const jobData = await this.extractJobData();
      
      console.log(`[GLASSDOOR-SCRAPER] Successfully scraped job data`);
      return {
        success: true,
        data: jobData,
        html: await this.driver.getPageSource()
      };
      
    } catch (error) {
      console.error(`[GLASSDOOR-SCRAPER] Error scraping ${url}:`, error.message);
      return {
        success: false,
        error: error.message,
        html: await this.driver.getPageSource()
      };
    }
  }

  async closePopups() {
    try {
      // Try to close common popup elements
      const popupSelectors = [
        '.modal_closeIcon',
        '.close-button',
        '[data-test="modal-close"]',
        '.close',
        '.popup-close'
      ];
      
      for (const selector of popupSelectors) {
        try {
          const popup = await this.driver.findElement(By.css(selector));
          if (await popup.isDisplayed()) {
            await popup.click();
            await this.sleep(1000);
          }
        } catch (e) {
          // Popup not found, continue
        }
      }
    } catch (error) {
      // Ignore popup closing errors
    }
  }

  async extractJobData() {
    try {
      const jobData = {};
      
      // Company name
      try {
        const companyElement = await this.driver.findElement(By.css('[data-test="employer-name"], .employer-name, .company-name'));
        jobData.company = await companyElement.getText();
      } catch (e) {
        jobData.company = 'Not specified';
      }
      
      // Job title
      try {
        const titleElement = await this.driver.findElement(By.css('[data-test="job-title"], .job-title, h1'));
        jobData.title = await titleElement.getText();
      } catch (e) {
        jobData.title = 'Not specified';
      }
      
      // Location
      try {
        const locationElement = await this.driver.findElement(By.css('[data-test="location"], .location, .job-location'));
        jobData.location = await locationElement.getText();
      } catch (e) {
        jobData.location = 'Not specified';
      }
      
      // Job description
      try {
        const descElement = await this.driver.findElement(By.css('[data-test="job-description"], .job-description, #JobDescriptionContainer'));
        jobData.description = await descElement.getText();
      } catch (e) {
        jobData.description = 'Not specified';
      }
      
      // Salary estimate
      try {
        const salaryElement = await this.driver.findElement(By.css('[data-test="salary-estimate"], .salary-estimate, .salary'));
        jobData.salary = await salaryElement.getText();
      } catch (e) {
        jobData.salary = 'Not specified';
      }
      
      // Company size
      try {
        const sizeElement = await this.driver.findElement(By.xpath("//span[contains(text(),'Size')]/following-sibling::*"));
        jobData.companySize = await sizeElement.getText();
      } catch (e) {
        jobData.companySize = 'Not specified';
      }
      
      // Company type
      try {
        const typeElement = await this.driver.findElement(By.xpath("//span[contains(text(),'Type')]/following-sibling::*"));
        jobData.companyType = await typeElement.getText();
      } catch (e) {
        jobData.companyType = 'Not specified';
      }
      
      // Company sector
      try {
        const sectorElement = await this.driver.findElement(By.xpath("//span[contains(text(),'Sector')]/following-sibling::*"));
        jobData.companySector = await sectorElement.getText();
      } catch (e) {
        jobData.companySector = 'Not specified';
      }
      
      // Company industry
      try {
        const industryElement = await this.driver.findElement(By.xpath("//span[contains(text(),'Industry')]/following-sibling::*"));
        jobData.companyIndustry = await industryElement.getText();
      } catch (e) {
        jobData.companyIndustry = 'Not specified';
      }
      
      // Company founded
      try {
        const foundedElement = await this.driver.findElement(By.xpath("//span[contains(text(),'Founded')]/following-sibling::*"));
        jobData.companyFounded = await foundedElement.getText();
      } catch (e) {
        jobData.companyFounded = 'Not specified';
      }
      
      // Company revenue
      try {
        const revenueElement = await this.driver.findElement(By.xpath("//span[contains(text(),'Revenue')]/following-sibling::*"));
        jobData.companyRevenue = await revenueElement.getText();
      } catch (e) {
        jobData.companyRevenue = 'Not specified';
      }
      
      return jobData;
      
    } catch (error) {
      console.error('[GLASSDOOR-SCRAPER] Error extracting job data:', error.message);
      return {
        company: 'Not specified',
        title: 'Not specified',
        location: 'Not specified',
        description: 'Not specified',
        salary: 'Not specified',
        companySize: 'Not specified',
        companyType: 'Not specified',
        companySector: 'Not specified',
        companyIndustry: 'Not specified',
        companyFounded: 'Not specified',
        companyRevenue: 'Not specified'
      };
    }
  }

  async sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  async close() {
    if (this.driver) {
      try {
        await this.driver.quit();
        console.log('[GLASSDOOR-SCRAPER] Driver closed successfully');
      } catch (error) {
        console.error('[GLASSDOOR-SCRAPER] Error closing driver:', error.message);
      }
    }
  }
}

module.exports = GlassdoorScraper;
