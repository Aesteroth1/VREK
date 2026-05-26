// Popup control script for Vrek Scraper

document.addEventListener("DOMContentLoaded", () => {
  // Elements
  const btnAutoScrape = document.getElementById("btnAutoScrape");
  const btnScrapePage = document.getElementById("btnScrapePage");
  const statusCard = document.getElementById("statusCard");
  const statusText = document.getElementById("statusText");
  const progressSection = document.getElementById("progressSection");
  const progressPageCount = document.getElementById("progressPageCount");
  const progressMsgCount = document.getElementById("progressMsgCount");
  const progressStatus = document.getElementById("progressStatus");
  const btnOpenDashboard = document.getElementById("btnOpenDashboard");
  const progressBar = document.getElementById("progressBar");

  let activeTabId = null;
  let statusCheckerInterval = null;
  let isScraping = false;
  let compiledMessages = [];
  let pageCount = 0;

  // Initial check
  checkTabAndSearchPanel();

  // Periodically check if Discord search gets opened (auto-detection!)
  statusCheckerInterval = setInterval(checkTabAndSearchPanel, 1500);

  // Auto Scrape & Page Action
  btnAutoScrape.addEventListener("click", () => {
    if (isScraping) return;
    startScrapingFlow(true);
  });

  // Scrape Single Page Action
  btnScrapePage.addEventListener("click", () => {
    if (isScraping) return;
    startScrapingFlow(false);
  });

  // Open Dashboard Action
  btnOpenDashboard.addEventListener("click", () => {
    chrome.tabs.create({ url: chrome.runtime.getURL("dashboard.html") });
  });

  // Core Orchestration Function
  async function checkTabAndSearchPanel() {
    if (isScraping) return;

    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab) return;

      activeTabId = tab.id;

      if (!tab.url || !tab.url.includes("discord.com")) {
        updateStatus(false, "Please open Discord in this tab.");
        disableScraping();
        return;
      }

      // Check content script status
      chrome.tabs.sendMessage(activeTabId, { action: "CHECK_STATUS" }, (response) => {
        // If content script hasn't loaded or isn't responding
        if (chrome.runtime.lastError || !response) {
          updateStatus(false, "Discord loading... Try refreshing the page.");
          disableScraping();
          return;
        }

        if (response.isOpen) {
          updateStatus(true, `Search results detected (${response.countOnPage} items visible).`);
          enableScraping();
        } else {
          updateStatus(false, "Open Discord Search sidebar on the right.");
          disableScraping();
        }
      });
    } catch (e) {
      console.error("[Vrek Popup] Error checking tab:", e);
    }
  }

  function updateStatus(isOk, text) {
    const dot = statusCard.querySelector(".status-dot");
    statusText.textContent = text;

    if (isOk) {
      dot.className = "status-dot green animate-pulse";
      statusCard.style.borderColor = "#242424";
    } else {
      dot.className = "status-dot red";
      statusCard.style.borderColor = "#441a1a";
    }
  }

  function enableScraping() {
    btnAutoScrape.classList.remove("disabled");
    btnAutoScrape.disabled = false;
    btnScrapePage.classList.remove("disabled");
    btnScrapePage.disabled = false;
  }

  function disableScraping() {
    btnAutoScrape.classList.add("disabled");
    btnAutoScrape.disabled = true;
    btnScrapePage.classList.add("disabled");
    btnScrapePage.disabled = true;
  }

  // Scraping Flow Manager
  async function startScrapingFlow(autoPage = true) {
    isScraping = true;
    clearInterval(statusCheckerInterval); // Stop auto status checking

    // UI Updates
    disableScraping();
    statusCard.classList.add("hidden");
    progressSection.classList.remove("hidden");
    btnOpenDashboard.classList.add("hidden");
    progressBar.style.width = ""; // Reset to default CSS stylesheet width
    progressBar.classList.add("animate-infinite");

    compiledMessages = [];
    pageCount = 0;

    progressPageCount.textContent = "0";
    progressMsgCount.textContent = "0";

    if (autoPage) {
      progressStatus.textContent = "Beginning multi-page scrape loop...";
      runScrapeLoop();
    } else {
      progressStatus.textContent = "Scraping visible page results...";
      const pageData = await scrapeSinglePage();
      compiledMessages = pageData;
      pageCount = 1;
      
      progressPageCount.textContent = "1";
      progressMsgCount.textContent = compiledMessages.length.toString();
      
      finalizeScraping();
    }
  }

  // Auto Pagination Loop
  async function runScrapeLoop() {
    pageCount++;
    progressPageCount.textContent = pageCount;
    progressStatus.textContent = `Scraping page ${pageCount}...`;

    const pageData = await scrapeSinglePage();
    
    // Deduplicate and accumulate
    let newMessagesAdded = 0;
    pageData.forEach(newMsg => {
      // Deduplicate by comparing username, content and timestamp
      const isDuplicate = compiledMessages.some(existing => 
        existing.username === newMsg.username &&
        existing.content === newMsg.content &&
        existing.timestamp === newMsg.timestamp
      );
      if (!isDuplicate) {
        compiledMessages.push(newMsg);
        newMessagesAdded++;
      }
    });

    progressMsgCount.textContent = compiledMessages.length;

    // Safety fallback: if we scraped a page, but got 100% duplicate messages, we are stuck on the same page!
    if (pageCount > 1 && pageData.length > 0 && newMessagesAdded === 0) {
      console.log("[Vrek] Stuck page loop detected (all duplicates). Completing scrape.");
      progressStatus.textContent = "No new results detected. Scraping complete!";
      finalizeScraping();
      return;
    }

    // Limit infinite scraping safety cap
    if (pageCount >= 30) {
      progressStatus.textContent = "Safety cap (30 pages) reached. Saving...";
      finalizeScraping();
      return;
    }

    // Try to trigger Next page
    progressStatus.textContent = "Triggering pagination 'Next'...";
    chrome.tabs.sendMessage(activeTabId, { action: "CLICK_NEXT" }, (response) => {
      if (chrome.runtime.lastError || !response || !response.success) {
        // No more next page or action failed
        progressStatus.textContent = "Reached final page. Scraping complete!";
        finalizeScraping();
      } else {
        // Wait 2.0 seconds for loading, then repeat
        progressStatus.textContent = "Waiting for next page to load...";
        setTimeout(runScrapeLoop, 2000);
      }
    });
  }

  // Helper to scrape a single page
  function scrapeSinglePage() {
    return new Promise((resolve) => {
      chrome.tabs.sendMessage(activeTabId, { action: "SCRAPE_PAGE" }, (response) => {
        if (chrome.runtime.lastError || !response || !response.data) {
          resolve([]);
        } else {
          resolve(response.data);
        }
      });
    });
  }

  // Finalize operations
  function finalizeScraping() {
    progressBar.classList.remove("animate-infinite");
    progressBar.style.width = "100%"; // Instantly fill progress bar to 100% on complete!
    progressStatus.textContent = `Completed! Scraped ${compiledMessages.length} total messages.`;

    // Save scraped results to local storage for the dashboard
    chrome.storage.local.set({ 
      "vrekScrapedData": compiledMessages,
      "vrekScrapedTime": new Date().toLocaleString(),
      "vrekPageCount": pageCount
    }, () => {
      isScraping = false;
      btnOpenDashboard.classList.remove("hidden");
      // Reactivate checker in case they want to run it again
      statusCheckerInterval = setInterval(checkTabAndSearchPanel, 1500);
    });
  }
});
