const GlassdoorScraper = require('./glassdoorScraper');

async function testSelenium() {
  console.log('🧪 Testing Selenium Glassdoor Scraper...');
  
  const scraper = new GlassdoorScraper();
  
  try {
    console.log('1️⃣ Initializing scraper...');
    const initialized = await scraper.initialize();
    
    if (initialized) {
      console.log('✅ Scraper initialized successfully!');
      
      console.log('2️⃣ Testing with a simple URL...');
      const testUrl = 'https://www.glassdoor.com/partner/jobListing.htm?pos=112&ao=1136043&s=58&guid=00000198b7a0d55c97d5ec56df02c72f&src=GD_JOB_AD&t=SR&vt=w&uido=183EE4170143466CF0314EF51E9686E9&ea=1&cs=1_bd6e098e&cb=1755427428057&jobListingId=1009845238530&jrtk=5-yul1-0-1j2rq1lg8jcmd800-cc5e504d9f6c8e81';
      
      const result = await scraper.scrapeJobPosting(testUrl);
      
      if (result.success) {
        console.log('✅ Successfully scraped Glassdoor job posting!');
        console.log('📊 Job Data:', JSON.stringify(result.data, null, 2));
        console.log('📄 HTML Length:', result.html.length);
      } else {
        console.log('❌ Scraping failed:', result.error);
      }
    } else {
      console.log('❌ Failed to initialize scraper');
    }
  } catch (error) {
    console.error('💥 Test failed with error:', error.message);
  } finally {
    await scraper.close();
    console.log('🔒 Scraper closed');
  }
}

testSelenium();
