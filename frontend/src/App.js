import React, { useState, useEffect } from 'react';
import {
  Container,
  Typography,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  CircularProgress,
  Alert,
  Box,
  AppBar,
  Toolbar,
  IconButton,
  TextField,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  Button,
  Chip
} from '@mui/material';
import { Refresh as RefreshIcon } from '@mui/icons-material';
import { GoogleSheetsService } from './services/GoogleSheetsService';

function App() {
  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [selectedDate, setSelectedDate] = useState('');
  const [availableDates, setAvailableDates] = useState([]);
  const [availableBidders, setAvailableBidders] = useState([]);
  const [cleaningUrls, setCleaningUrls] = useState(false);
  const [scraping, setScraping] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [dupCond1Idxs, setDupCond1Idxs] = useState(new Set());
  const [dupCond2Idxs, setDupCond2Idxs] = useState(new Set());
  const [dupCond3Idxs, setDupCond3Idxs] = useState(new Set());
  const [dupCond4Idxs, setDupCond4Idxs] = useState(new Set());
  const [dupCond5Idxs, setDupCond5Idxs] = useState(new Set());
  const [bidderDupStats, setBidderDupStats] = useState({});
  const [forceUpdate, setForceUpdate] = useState(0); // State to force re-render
  const [summaryCounts, setSummaryCounts] = useState({
    thisWeekDuplicates: 0,
    selectedDateDuplicates: 0,
    selectedDateOnsite: 0
  });

  const parseDate = (value) => {
    if (!value) return 0;
    const d = new Date(value);
    return isNaN(d.getTime()) ? 0 : d.getTime();
  };

  const formatDateForInput = (dateStr) => {
    if (!dateStr) return '';
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return '';
    return d.toISOString().split('T')[0];
  };

  const cleanUrl = (url) => {
    if (!url) return url;
    
    try {
      // Special handling for Glassdoor URLs
      if (url.includes('glassdoor.com')) {
        // Extract the base job URL without tracking parameters
        const glassdoorMatch = url.match(/https:\/\/www\.glassdoor\.com\/job-listing\/[^?]+/);
        if (glassdoorMatch) {
          return glassdoorMatch[0];
        }
      }
      
      // Special handling for LinkedIn URLs
      if (url.includes('linkedin.com')) {
        // Extract the base job URL without tracking parameters
        const linkedinMatch = url.match(/https:\/\/www\.linkedin\.com\/jobs\/view\/[^?]+/);
        if (linkedinMatch) {
          return linkedinMatch[0];
        }
      }
      
      // General URL cleaning - remove common tracking parameters
      const urlObj = new URL(url);
      const cleanParams = new URLSearchParams();
      
      // Keep only essential parameters, remove tracking ones
      const essentialParams = ['id', 'job', 'position', 'company'];
      for (const [key, value] of urlObj.searchParams) {
        if (essentialParams.some(essential => key.toLowerCase().includes(essential))) {
          cleanParams.set(key, value);
        }
      }
      
      urlObj.search = cleanParams.toString();
      return urlObj.toString();
    } catch (error) {
      // If URL parsing fails, return original
      return url;
    }
  };

  const getBidderColor = (bidder) => {
    if (!bidder || bidder === '-') return '#f5f5f5';
    
    // Generate consistent colors based on bidder name
    const colors = [
      '#e3f2fd', '#f3e5f5', '#e8f5e8', '#fff3e0', 
      '#fce4ec', '#e0f2f1', '#f1f8e9', '#fff8e1',
      '#f9fbe7', '#e8eaf6', '#f3e5f5', '#e0f7fa'
    ];
    
    const index = bidder.split('').reduce((acc, char) => acc + char.charCodeAt(0), 0);
    return colors[index % colors.length];
  };

  const getDateColor = (dateStr) => {
    if (!dateStr) return '#f5f5f5';
    
    const today = new Date();
    const date = new Date(dateStr);
    
    if (isNaN(date.getTime())) return '#f5f5f5';
    
    const diffTime = today.getTime() - date.getTime();
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    
    if (diffDays === 0) return '#4caf50'; // Today - Green
    if (diffDays === 1) return '#8bc34a'; // Yesterday - Light Green
    if (diffDays <= 3) return '#ffeb3b'; // Last 3 days - Yellow
    if (diffDays <= 7) return '#ff9800'; // Last week - Orange
    if (diffDays <= 30) return '#f44336'; // Last month - Red
    return '#9e9e9e'; // Older - Gray
  };

  const getStatusColor = (status) => {
    switch (status) {
      case 'completed': return 'success';
      case 'analyzing': return 'warning';
      case 'expired': return 'error';
      case 'blocked': return 'error';
      case 'failed': return 'error';
      default: return 'default';
    }
  };

  const getWorkOptionColor = (workOption) => {
    switch (workOption?.toLowerCase()) {
      case 'remote': return 'success';
      case 'onsite': return 'error';
      default: return 'default';
    }
  };

  const filteredData = data.filter(item => {
    if (!selectedDate) return true;
    return formatDateForInput(item.Date) === selectedDate;
  });

  const fetchData = async () => {
    try {
      setLoading(true);
      setError(null);
      const sheetsService = new GoogleSheetsService();
      const result = await sheetsService.getJobApplications();
      const sorted = [...result].sort((a, b) => parseDate(b?.Date) - parseDate(a?.Date));
      setData(sorted);
      
      // reset duplicates when data changes
      setDupCond1Idxs(new Set());
      setDupCond2Idxs(new Set());
      setDupCond3Idxs(new Set());
      setDupCond4Idxs(new Set());
      setDupCond5Idxs(new Set());
      setBidderDupStats({});
      
      // Extract unique dates and bidders
      const dates = [...new Set(sorted.map(item => item.Date).filter(Boolean))];
      const bidders = [...new Set(sorted.map(item => item.Bidder).filter(Boolean))];
      
      setAvailableDates(dates);
      setAvailableBidders(bidders);
      
      // Set first date as default
      if (dates.length > 0 && !selectedDate) {
        setSelectedDate(formatDateForInput(dates[0]));
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  // Log data changes for debugging
  useEffect(() => {
    console.log('Data updated:', {
      totalRows: data.length,
      sampleRow: data[0],
      hasAIAnalysis: data.some(row => row.AIAnalysis),
      analysisStatuses: data.map(row => ({ 
        index: data.indexOf(row), 
        status: row.AnalysisStatus, 
        hasAnalysis: !!row.AIAnalysis 
      })).filter(item => item.hasAnalysis || item.status)
    });
    
    // Log filtered data for debugging
    if (filteredData.length > 0) {
      console.log('Filtered data sample:', {
        total: filteredData.length,
        firstRow: filteredData[0],
        hasAIAnalysis: filteredData.some(row => row.AIAnalysis),
        analysisColumns: filteredData.slice(0, 3).map(row => ({
          company: row.AIAnalysis?.company,
          position: row.AIAnalysis?.position,
          workOption: row.AIAnalysis?.workOption,
          status: row.AnalysisStatus
        }))
      });
    }
  }, [data, filteredData]);

  // Monitor force updates for debugging
  useEffect(() => {
    if (forceUpdate > 0) {
      console.log('Force update triggered at:', forceUpdate);
      console.log('Current data sample with AI analysis:', 
        data.slice(0, 5).map(row => ({
          index: data.indexOf(row),
          hasAIAnalysis: !!row.AIAnalysis,
          analysis: row.AIAnalysis,
          status: row.AnalysisStatus
        }))
      );
    }
  }, [forceUpdate, data]);

  const handleRefresh = async () => {
    try {
      setLoading(true);
      const sheetsService = new GoogleSheetsService();
      await sheetsService.refreshData();
    } catch (err) {
      console.error(err);
    } finally {
      await fetchData();
    }
  };

  const handleCleanUrls = async () => {
    try {
      setCleaningUrls(true);
      const sheetsService = new GoogleSheetsService();
      
      // Clean URLs in the current data
      const cleanedData = data.map(item => ({
        ...item,
        Url: cleanUrl(item.Url)
      }));
      
      // Send cleaned data to backend to store
      await sheetsService.saveCleanedData(cleanedData);
      
      // Update local state
      setData(cleanedData);
      
      // Show success message
      alert('URLs cleaned and saved successfully!');
    } catch (err) {
      setError('Failed to clean and save URLs: ' + err.message);
    } finally {
      setCleaningUrls(false);
    }
  };

  const handleAnalyzeWithAI = async (rows) => {
    try {
      setAnalyzing(true);
      const sheetsService = new GoogleSheetsService();
      
      await sheetsService.analyzeJobsWithAI(rows, (update) => {
        console.log('AI Analysis Update:', update);
        
        if (update.status === 'completed' && update.total) {
          // Analysis finished
          console.log('Analysis completed, refreshing data...');
          fetchData(); // Refresh to get updated data
          alert(`AI analysis completed for ${update.total} jobs!`);
        } else if (update.index !== undefined) {
          // Update specific row status
          console.log(`Updating row ${update.index} with:`, update);
          setData(prevData => {
            const newData = [...prevData];
            if (newData[update.index]) {
              // Preserve existing AI analysis if no new analysis provided
              const existingAnalysis = newData[update.index].AIAnalysis || {};
              const newAnalysis = update.analysis || {};
              
              // Create a completely new object to ensure React re-renders
              const updatedRow = {
                ...newData[update.index],
                AnalysisStatus: update.status,
                AIAnalysis: {
                  ...existingAnalysis,
                  ...newAnalysis
                }
              };
              
              newData[update.index] = updatedRow;
              
              // Log the update for debugging
              console.log(`Updated row ${update.index}:`, {
                status: update.status,
                analysis: updatedRow.AIAnalysis,
                fullRow: updatedRow
              });
            }
            return [...newData]; // Force new array reference
          });
          
          // Force a re-render by updating a timestamp
          setForceUpdate(Date.now());
          
          // Debug: Log current data state after update
          setTimeout(() => {
            console.log(`After updating row ${update.index}, current data state:`, {
              rowIndex: update.index,
              updatedRow: data[update.index],
              hasAIAnalysis: data[update.index]?.AIAnalysis,
              analysisStatus: data[update.index]?.AnalysisStatus
            });
          }, 100);
        }
      });
    } catch (err) {
      setError('Failed to analyze with AI: ' + err.message);
    } finally {
      setAnalyzing(false);
    }
  };

  const handleAnalyzeAllAgainWithAI = async () => {
    try {
      setAnalyzing(true);
      const sheetsService = new GoogleSheetsService();
      
      await sheetsService.analyzeAllJobsAgainWithAI((update) => {
        console.log('AI Analysis Again Update:', update);
        
        if (update.status === 'completed' && update.total !== undefined) {
          // Analysis finished
          console.log('Analysis Again completed, refreshing data...');
          fetchData(); // Refresh to get updated data
          alert(`AI re-analysis completed! Re-analyzed ${update.analyzed || update.total} jobs.`);
        } else if (update.index !== undefined) {
          // Update specific row status
          console.log(`Updating row ${update.index} with:`, update);
          setData(prevData => {
            const newData = [...prevData];
            if (newData[update.index]) {
              // Preserve existing AI analysis if no new analysis provided
              const existingAnalysis = newData[update.index].AIAnalysis || {};
              const newAnalysis = update.analysis || {};
              
              // Create a completely new object to ensure React re-renders
              const updatedRow = {
                ...newData[update.index],
                AnalysisStatus: update.status,
                AIAnalysis: {
                  ...existingAnalysis,
                  ...newAnalysis
                }
              };
              
              newData[update.index] = updatedRow;
              
              // Log the update for debugging
              console.log(`Updated row ${update.index}:`, {
                status: update.status,
                analysis: updatedRow.AIAnalysis,
                fullRow: updatedRow
              });
            }
            return [...newData]; // Force new array reference
          });
          
          // Force a re-render by updating a timestamp
          setForceUpdate(Date.now());
        }
      });
    } catch (err) {
      setError('Failed to re-analyze all with AI: ' + err.message);
    } finally {
      setAnalyzing(false);
    }
  };

  const normalize = (v) => (v ?? '').toString().trim().toLowerCase();

  const handleCheckDuplicates = () => {
    const newDupCond1Idxs = new Set();
    const newDupCond2Idxs = new Set();
    const newDupCond3Idxs = new Set();
    const newDupCond4Idxs = new Set();
    const newDupCond5Idxs = new Set();

    // Create a map to track duplicates for each condition
    const cond1Map = new Map(); // Company + Position + Bidder
    const cond2Map = new Map(); // URL + Bidder
    const cond3Map = new Map(); // Company + AI Position + Bidder
    const cond4Map = new Map(); // AI Company + AI Position + Bidder
    const cond5Map = new Map(); // Work Style combinations

    // Use selected date (if provided) to calculate day/week windows using normalized YYYY-MM-DD
    const selectedYmd = selectedDate || '';
    const selectedMidnight = selectedYmd ? new Date(selectedYmd) : new Date(new Date().toISOString().split('T')[0]);
    const weekStart = new Date(selectedMidnight);
    weekStart.setDate(weekStart.getDate() - weekStart.getDay()); // Start of week (Sunday)
    const weekEnd = new Date(weekStart);
    weekEnd.setDate(weekEnd.getDate() + 7); // Exclusive end

    data.forEach((row, index) => {
      if (row.Bidder === 'Self') return; // Skip Self
      
      const rowYmd = formatDateForInput(row.Date);
      const rowMidnight = rowYmd ? new Date(rowYmd) : null;
      const isThisDay = !!rowMidnight && !!selectedYmd && rowYmd === selectedYmd;
      const isThisWeek = !!rowMidnight && rowMidnight >= weekStart && rowMidnight < weekEnd;

      // Common flags to decide if we should skip AI-based comparisons
      const analysisStatus = (row.AnalysisStatus || '').toString().toLowerCase();
      const workOption = (row.AIAnalysis?.workOption || '').toString().toLowerCase();
      const aiIsUnreliable = (workOption === 'unknown') || (analysisStatus === 'expired') || (analysisStatus === 'blocked');

      // Condition 1: Company + Position + Bidder
      const key1 = `${normalize(row.Company)}|${normalize(row.Position)}|${row.Bidder}`;
      if (cond1Map.has(key1)) {
        newDupCond1Idxs.add(index);
        newDupCond1Idxs.add(cond1Map.get(key1));
      } else {
        cond1Map.set(key1, index);
      }

      // Condition 2: URL + Bidder
      const key2 = `${normalize(row.Url)}|${row.Bidder}`;
      if (cond2Map.has(key2)) {
        newDupCond2Idxs.add(index);
        newDupCond2Idxs.add(cond2Map.get(key2));
      } else {
        cond2Map.set(key2, index);
      }

      // Condition 3: Company + AI Position + Bidder
      // Skip when AI is unreliable (unknown work option, expired, or blocked)
      if (!aiIsUnreliable && row.AIAnalysis?.position) {
        const key3 = `${normalize(row.Company)}|${normalize(row.AIAnalysis.position)}|${row.Bidder}`;
        if (cond3Map.has(key3)) {
          newDupCond3Idxs.add(index);
          newDupCond3Idxs.add(cond3Map.get(key3));
        } else {
          cond3Map.set(key3, index);
        }
      }

      // Condition 4: AI Company + AI Position + Bidder
      // Skip when AI is unreliable (unknown work option, expired, or blocked)
      if (!aiIsUnreliable && row.AIAnalysis?.company && row.AIAnalysis?.position) {
        const key4 = `${normalize(row.AIAnalysis.company)}|${normalize(row.AIAnalysis.position)}|${row.Bidder}`;
        if (cond4Map.has(key4)) {
          newDupCond4Idxs.add(index);
          newDupCond4Idxs.add(cond4Map.get(key4));
        } else {
          cond4Map.set(key4, index);
        }
      }

      // Condition 5: Work Style combinations (onsite/hybrid)
      // Skip when AI is unreliable (unknown work option, expired, or blocked)
      if (!aiIsUnreliable && row.AIAnalysis?.workOption && ['onsite', 'hybrid'].includes(row.AIAnalysis.workOption.toLowerCase())) {
        const key5 = `${row.AIAnalysis.workOption.toLowerCase()}|${row.Bidder}`;
        if (cond5Map.has(key5)) {
          newDupCond5Idxs.add(index);
          newDupCond5Idxs.add(cond5Map.get(key5));
        } else {
          cond5Map.set(key5, index);
        }
      }
    });

    // Calculate detailed statistics for each bidder
    const detailedStats = {};
    
    data.forEach((row, index) => {
      if (row.Bidder === 'Self') return;
      
      const bidder = row.Bidder;
      if (!detailedStats[bidder]) {
        detailedStats[bidder] = {
          total: 0,
          thisWeek: 0,
          thisDay: 0,
          onsite: 0,
          hybrid: 0,
          remote: 0,
          onsiteHybridWeek: 0,
          onsiteHybridDay: 0,
          duplicatesWeek: 0,
          duplicatesDay: 0,
          duplicates: {
            cond1: 0,
            cond2: 0,
            cond3: 0,
            cond4: 0,
            cond5: 0
          }
        };
      }
      
      const rowYmd2 = formatDateForInput(row.Date);
      const rowMidnight2 = rowYmd2 ? new Date(rowYmd2) : null;
      const isThisDay = !!rowMidnight2 && !!selectedYmd && rowYmd2 === selectedYmd;
      const isThisWeek = !!rowMidnight2 && rowMidnight2 >= weekStart && rowMidnight2 < weekEnd;
      
      detailedStats[bidder].total++;
      if (isThisWeek) detailedStats[bidder].thisWeek++;
      if (isThisDay) detailedStats[bidder].thisDay++;
      
      // Count work options
      if (row.AIAnalysis?.workOption) {
        const workOption = row.AIAnalysis.workOption.toLowerCase();
        if (workOption === 'onsite') detailedStats[bidder].onsite++;
        else if (workOption === 'hybrid') detailedStats[bidder].hybrid++;
        else if (workOption === 'remote') detailedStats[bidder].remote++;

        const isOnsiteHybrid = workOption === 'onsite' || workOption === 'hybrid';
        if (isOnsiteHybrid && isThisWeek) detailedStats[bidder].onsiteHybridWeek++;
        if (isOnsiteHybrid && isThisDay) detailedStats[bidder].onsiteHybridDay++;
      }
      
      // Count duplicates
      const isDup = newDupCond1Idxs.has(index) || newDupCond2Idxs.has(index) || newDupCond3Idxs.has(index) || newDupCond4Idxs.has(index) || newDupCond5Idxs.has(index);
      if (newDupCond1Idxs.has(index)) detailedStats[bidder].duplicates.cond1++;
      if (newDupCond2Idxs.has(index)) detailedStats[bidder].duplicates.cond2++;
      if (newDupCond3Idxs.has(index)) detailedStats[bidder].duplicates.cond3++;
      if (newDupCond4Idxs.has(index)) detailedStats[bidder].duplicates.cond4++;
      if (newDupCond5Idxs.has(index)) detailedStats[bidder].duplicates.cond5++;
      if (isThisWeek && isDup) detailedStats[bidder].duplicatesWeek++;
      if (isThisDay && isDup) detailedStats[bidder].duplicatesDay++;
    });

    setDupCond1Idxs(newDupCond1Idxs);
    setDupCond2Idxs(newDupCond2Idxs);
    setDupCond3Idxs(newDupCond3Idxs);
    setDupCond4Idxs(newDupCond4Idxs);
    setDupCond5Idxs(newDupCond5Idxs);
    setBidderDupStats(detailedStats);

    // Compute overall summary counts
    const isDupIndex = (idx) => (
      newDupCond1Idxs.has(idx) || newDupCond2Idxs.has(idx) || newDupCond3Idxs.has(idx) || newDupCond4Idxs.has(idx) || newDupCond5Idxs.has(idx)
    );

    const formattedSelected = selectedDate;
    let thisWeekDuplicates = 0;
    let selectedDateDuplicates = 0;
    let selectedDateOnsite = 0;

    data.forEach((row, index) => {
      const rowDateVal2 = parseDate(row.Date);
      const rowDateObj2 = rowDateVal2 ? new Date(rowDateVal2) : null;
      const rowMidnight2 = rowDateObj2 ? new Date(rowDateObj2.getFullYear(), rowDateObj2.getMonth(), rowDateObj2.getDate()) : null;
      const rowYmd3 = formatDateForInput(row.Date);
      const rowMidnight3 = rowYmd3 ? new Date(rowYmd3) : null;
      const isWeek = !!rowMidnight3 && rowMidnight3 >= weekStart && rowMidnight3 < weekEnd;
      const isSelected = !!rowYmd3 && !!selectedYmd && rowYmd3 === selectedYmd;
      if (isWeek && isDupIndex(index)) thisWeekDuplicates++;
      if (isSelected && isDupIndex(index)) selectedDateDuplicates++;
      if (isSelected && row.AIAnalysis?.workOption && row.AIAnalysis.workOption.toLowerCase() === 'onsite') selectedDateOnsite++;
    });

    setSummaryCounts({ thisWeekDuplicates, selectedDateDuplicates, selectedDateOnsite });
  };

  return (
    <Box sx={{ height: '100vh', display: 'flex', flexDirection: 'column' }}>
      <AppBar position="static">
        <Toolbar>
          <Typography variant="h6" component="div" sx={{ flexGrow: 1 }}>
            Bidder Checker - Job Applications
          </Typography>
          <IconButton color="inherit" onClick={handleRefresh} disabled={loading}>
            <RefreshIcon />
          </IconButton>
        </Toolbar>
      </AppBar>

      <Box sx={{ flex: 1, p: 3, display: 'flex', flexDirection: 'column' }}>
        <Typography variant="h4" component="h1" gutterBottom>
          Job Applications Dashboard
        </Typography>

        {/* Action Buttons */}
        <Box sx={{ mb: 2, display: 'flex', gap: 2, alignItems: 'center', flexWrap: 'wrap' }}>
          <TextField
            label="Select Date"
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            InputLabelProps={{ shrink: true }}
            sx={{ minWidth: 200 }}
          />
          <Button
            variant="contained"
            color="secondary"
            onClick={handleCleanUrls}
            disabled={cleaningUrls || loading}
            sx={{ minWidth: 150 }}
          >
            {cleaningUrls ? 'Cleaning...' : 'Clean URLs'}
          </Button>
          <Button
            variant="contained"
            color="success"
            onClick={() => handleAnalyzeWithAI(filteredData)}
            disabled={analyzing || loading || filteredData.length === 0}
            sx={{ minWidth: 180 }}
          >
            {analyzing ? 'Analyzing...' : 'AI Analyze'}
          </Button>
          <Button
            variant="outlined"
            color="warning"
            onClick={handleAnalyzeAllAgainWithAI}
            disabled={analyzing || loading}
            sx={{ minWidth: 180 }}
          >
            {analyzing ? 'Analyzing...' : 'Analyze All Again'}
          </Button>
          <Button
            variant="outlined"
            color="warning"
            onClick={handleCheckDuplicates}
            disabled={loading}
            sx={{ minWidth: 180 }}
          >
            Check Application
          </Button>
          <Typography variant="body2" color="text.secondary">
            Showing {filteredData.length} of {data.length} applications
          </Typography>
        </Box>

        {/* Summary counters */}
        <Box sx={{ mb: 2, display: 'flex', gap: 1, flexWrap: 'wrap' }}>
          <Chip label={`This Week Duplicates: ${summaryCounts.thisWeekDuplicates}`} color={summaryCounts.thisWeekDuplicates > 0 ? 'error' : 'default'} size="small" />
          <Chip label={`Selected Date Duplicates: ${summaryCounts.selectedDateDuplicates}`} color={summaryCounts.selectedDateDuplicates > 0 ? 'error' : 'default'} size="small" />
          <Chip label={`Selected Date Onsite: ${summaryCounts.selectedDateOnsite}`} color={summaryCounts.selectedDateOnsite > 0 ? 'warning' : 'default'} size="small" />
        </Box>

        {/* Per-bidder duplicate stats */}
        {Object.keys(bidderDupStats).length > 0 && (
          <Paper sx={{ mb: 2, p: 2 }}>
            <Typography variant="h6" sx={{ mb: 2, color: '#1976d2', fontWeight: 'bold' }}>
              📊 Application Statistics by Bidder
            </Typography>
            <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 2 }}>
              {Object.entries(bidderDupStats).map(([bidder, stats]) => (
                <Paper key={bidder} sx={{ p: 2, border: '2px solid #e3f2fd' }}>
                  <Typography variant="h6" sx={{ 
                    fontWeight: 'bold', 
                    color: '#1976d2',
                    mb: 1,
                    borderBottom: '2px solid #1976d2',
                    pb: 0.5
                  }}>
                    👤 {bidder}
                  </Typography>
                  
                  {/* Summary per bidder */}
                  <Box sx={{ mb: 2 }}>
                    <Typography variant="subtitle2" sx={{ fontWeight: 'bold', color: '#1976d2', mb: 0.5 }}>
                      Summary
                    </Typography>
                    <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
                      <Chip label={`this week duplicate count: ${stats.duplicatesWeek}`} size="small" color={stats.duplicatesWeek > 0 ? 'error' : 'default'} variant="outlined" />
                      <Chip label={`this day duplicate count: ${stats.duplicatesDay}`} size="small" color={stats.duplicatesDay > 0 ? 'error' : 'default'} variant="outlined" />
                    </Box>
                  </Box>

                  {/* This week */}
                  <Box sx={{ mb: 2 }}>
                    <Typography variant="subtitle2" sx={{ fontWeight: 'bold', color: '#2e7d32', mb: 0.5 }}>
                      This week
                    </Typography>
                    <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
                      <Chip label={`onsite and hybrid: ${stats.onsiteHybridWeek}`} size="small" color={stats.onsiteHybridWeek > 0 ? 'warning' : 'default'} variant="outlined" />
                      <Chip label={`duplicate: ${stats.duplicatesWeek}`} size="small" color={stats.duplicatesWeek > 0 ? 'error' : 'default'} variant="outlined" />
                    </Box>
                  </Box>

                  {/* This day */}
                  <Box sx={{ mb: 2 }}>
                    <Typography variant="subtitle2" sx={{ fontWeight: 'bold', color: '#9c27b0', mb: 0.5 }}>
                      This day
                    </Typography>
                    <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
                      <Chip label={`onsite and hybrid: ${stats.onsiteHybridDay}`} size="small" color={stats.onsiteHybridDay > 0 ? 'warning' : 'default'} variant="outlined" />
                      <Chip label={`duplicate: ${stats.duplicatesDay}`} size="small" color={stats.duplicatesDay > 0 ? 'error' : 'default'} variant="outlined" />
                    </Box>
                  </Box>

                  {/* Removed extra sections per request */}
                </Paper>
              ))}
            </Box>
          </Paper>
        )}

        {error && (
          <Alert severity="error" sx={{ mb: 2 }}>
            {error}
          </Alert>
        )}

        {loading ? (
          <Box display="flex" justifyContent="center" alignItems="center" flex={1}>
            <CircularProgress />
          </Box>
        ) : (
          <Paper sx={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
            <TableContainer sx={{ flex: 1, maxHeight: 'none' }}>
              <Table stickyHeader size="small">
                <TableHead>
                  <TableRow>
                    <TableCell sx={{ 
                      fontWeight: 'bold', 
                      backgroundColor: '#f5f5f5', 
                      width: '5%',
                      padding: '8px 4px',
                      fontSize: '0.875rem'
                    }}>No</TableCell>
                    <TableCell sx={{ 
                      fontWeight: 'bold', 
                      backgroundColor: '#e3f2fd', 
                      color: '#1976d2', 
                      width: '8%',
                      padding: '8px 4px',
                      fontSize: '0.875rem'
                    }}>Bidder</TableCell>
                    <TableCell sx={{ 
                      fontWeight: 'bold', 
                      backgroundColor: '#f5f5f5', 
                      width: '8%',
                      padding: '8px 4px',
                      fontSize: '0.875rem'
                    }}>Company</TableCell>
                    <TableCell sx={{ 
                      fontWeight: 'bold', 
                      backgroundColor: '#fff3e0', 
                      color: '#f57c00', 
                      width: '12%',
                      padding: '8px 4px',
                      fontSize: '0.875rem'
                    }}>Position & Date</TableCell>
                    <TableCell sx={{ 
                      fontWeight: 'bold', 
                      backgroundColor: '#f5f5f5', 
                      width: '10%',
                      padding: '8px 4px',
                      fontSize: '0.875rem'
                    }}>AI Company</TableCell>
                    <TableCell sx={{ 
                      fontWeight: 'bold', 
                      backgroundColor: '#fff3e0', 
                      color: '#f57c00', 
                      width: '18%',
                      padding: '8px 4px',
                      fontSize: '0.875rem'
                    }}>AI Position</TableCell>
                    <TableCell sx={{ 
                      fontWeight: 'bold', 
                      backgroundColor: '#f5f5f5', 
                      width: '8%',
                      padding: '8px 4px',
                      fontSize: '0.875rem'
                    }}>Work Option</TableCell>
                    <TableCell sx={{ 
                      fontWeight: 'bold', 
                      backgroundColor: '#f5f5f5', 
                      width: '7%',
                      padding: '8px 4px',
                      fontSize: '0.875rem'
                    }}>Status</TableCell>
                    <TableCell sx={{ 
                      fontWeight: 'bold', 
                      backgroundColor: '#f5f5f5', 
                      width: '24%',
                      padding: '8px 4px',
                      fontSize: '0.875rem'
                    }}>URL</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {filteredData.map((row, index) => {
                    const globalIndex = data.indexOf(row);
                    const isDup1 = dupCond1Idxs.has(globalIndex); // condition 1
                    const isDup2 = dupCond2Idxs.has(globalIndex); // condition 2
                    const isDup3 = dupCond3Idxs.has(globalIndex); // condition 3
                    const isDup4 = dupCond4Idxs.has(globalIndex); // condition 4
                    const isDup5 = dupCond5Idxs.has(globalIndex); // condition 5
                    const isAnyDuplicate = isDup1 || isDup2 || isDup3 || isDup4 || isDup5;

                    return (
                      <TableRow key={index} hover sx={{ height: '40px' }}>
                        <TableCell sx={{ 
                          padding: '4px 8px',
                          fontSize: '0.875rem',
                          borderBottom: '1px solid #e0e0e0',
                          backgroundColor: isAnyDuplicate ? '#d32f2f' : undefined,
                          color: isAnyDuplicate ? '#ffeb3b' : undefined
                        }}>{row.No ?? '-'}</TableCell>
                        <TableCell 
                          sx={{ 
                            backgroundColor: isAnyDuplicate ? '#d32f2f' : getBidderColor(row.Bidder), 
                            fontWeight: '500',
                            borderLeft: '3px solid #1976d2',
                            padding: '4px 8px',
                            fontSize: '0.875rem',
                            borderBottom: '1px solid #e0e0e0',
                            color: isAnyDuplicate ? '#ffeb3b' : undefined
                          }}
                        >
                          {row.Bidder || '-'}
                        </TableCell>
                        <TableCell sx={{ 
                          padding: '4px 8px',
                          fontSize: '0.875rem',
                          borderBottom: '1px solid #e0e0e0',
                          backgroundColor: isAnyDuplicate ? '#d32f2f' : undefined,
                          color: isAnyDuplicate ? '#ffeb3b' : undefined
                        }}>{row.Company || '-'}</TableCell>
                        <TableCell 
                          sx={{ 
                            backgroundColor: isAnyDuplicate ? '#d32f2f' : getDateColor(row.Date), 
                            fontWeight: '500',
                            borderLeft: '3px solid #f57c00',
                            padding: '4px 8px',
                            fontSize: '0.875rem',
                            borderBottom: '1px solid #e0e0e0',
                            color: isAnyDuplicate ? '#ffeb3b' : undefined
                          }}
                        >
                          <Box sx={{ lineHeight: 1.2 }}>
                            <Typography variant="body2" sx={{ 
                              fontWeight: 'bold', 
                              mb: 0.5,
                              fontSize: '0.875rem',
                              lineHeight: 1.2,
                              color: isAnyDuplicate ? '#ffeb3b' : undefined
                            }}>
                              {row.Position || '-'}
                            </Typography>
                            <Typography variant="caption" color={isAnyDuplicate ? '#ffeb3b' : 'text.secondary'} sx={{ fontSize: '0.75rem' }}>
                              {row.Date || '-'}
                            </Typography>
                          </Box>
                        </TableCell>
                        <TableCell sx={{ 
                          padding: '4px 8px',
                          fontSize: '0.875rem',
                          borderBottom: '1px solid #e0e0e0',
                          backgroundColor: isAnyDuplicate ? '#d32f2f' : undefined,
                          color: isAnyDuplicate ? '#ffeb3b' : undefined
                        }}>
                          {row.AIAnalysis?.company || '-'}
                        </TableCell>
                        <TableCell 
                          sx={{ 
                            backgroundColor: isAnyDuplicate ? '#d32f2f' : getDateColor(row.Date), 
                            fontWeight: '500',
                            borderLeft: '3px solid #f57c00',
                            padding: '4px 8px',
                            fontSize: '0.875rem',
                            borderBottom: '1px solid #e0e0e0',
                            whiteSpace: 'normal',
                            wordWrap: 'break-word',
                            lineHeight: 1.2,
                            color: isAnyDuplicate ? '#ffeb3b' : undefined
                          }}
                        >
                          {row.AIAnalysis?.position || '-'}
                        </TableCell>
                        <TableCell sx={{ 
                          padding: '4px 8px',
                          fontSize: '0.875rem',
                          borderBottom: '1px solid #e0e0e0',
                          backgroundColor: isAnyDuplicate ? '#d32f2f' : undefined,
                          color: isAnyDuplicate ? '#ffeb3b' : undefined
                        }}>
                          {row.AIAnalysis?.workOption ? (
                            <Chip 
                              label={row.AIAnalysis.workOption} 
                              color={getWorkOptionColor(row.AIAnalysis.workOption)}
                              size="small"
                              variant="outlined"
                            />
                          ) : (
                            '-'
                          )}
                        </TableCell>
                        <TableCell sx={{ 
                          padding: '4px 8px',
                          fontSize: '0.875rem',
                          borderBottom: '1px solid #e0e0e0',
                          backgroundColor: isAnyDuplicate ? '#d32f2f' : undefined,
                          color: isAnyDuplicate ? '#ffeb3b' : undefined
                        }}>
                          <Chip 
                            label={row.AnalysisStatus || 'pending'} 
                            color={getStatusColor(row.AnalysisStatus)}
                            size="small"
                            variant="outlined"
                          />
                        </TableCell>
                        <TableCell sx={{ 
                          padding: '4px 8px',
                          fontSize: '0.875rem',
                          borderBottom: '1px solid #e0e0e0',
                          backgroundColor: isAnyDuplicate ? '#d32f2f' : undefined,
                          color: isAnyDuplicate ? '#ffeb3b' : undefined
                        }}>
                        {row.Url ? (
                            <a href={row.Url} target="_blank" rel="noopener noreferrer" style={{ fontSize: '0.875rem', color: isAnyDuplicate ? '#ffeb3b' : undefined }}>
                            {row.Url}
                          </a>
                        ) : (
                          '-'
                        )}
                      </TableCell>
                    </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </TableContainer>
          </Paper>
        )}

        {!loading && filteredData.length === 0 && !error && (
          <Alert severity="info" sx={{ mt: 2 }}>
            No data found for the selected date. Try selecting a different date or refresh the data.
          </Alert>
        )}
      </Box>
    </Box>
  );
}

export default App;
