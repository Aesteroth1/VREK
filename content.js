// Content script running in the context of the Discord tab
// Uses multiple resilient selector strategies to handle Discord's obfuscated CSS classes

// Listen for scrape requests from popup.js
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === "CHECK_STATUS") {
    const status = checkSearchPanelStatus();
    sendResponse(status);
  } else if (request.action === "SCRAPE_PAGE") {
    const pageData = scrapeCurrentPage();
    sendResponse({ success: true, data: pageData });
  } else if (request.action === "CLICK_NEXT") {
    const clicked = clickNextButton();
    sendResponse({ success: clicked });
  }
  return true; // Keep message channel open for async response
});

// ============================================================================
// DETECTION: Find search results panel using multiple strategies
// Discord uses CSS-module hashed class names like "searchResultsWrap_abc123"
// They can use hyphens OR underscores as separators, and the hash changes.
// ============================================================================

function findSearchContainer() {
  // Strategy 1: Partial class match with both hyphen and underscore variants
  const selectorPatterns = [
    '[class*="searchResultsWrap"]',
    '[class*="searchResult_"]',
    '[class*="searchResult-"]',
    '[class*="searchResultGroup"]',
    '[class*="search-result"]',
    '[class*="searchResults"]',
  ];
  
  for (const sel of selectorPatterns) {
    const el = document.querySelector(sel);
    if (el) return el;
  }
  
  // Strategy 2: Look for the search sidebar by its aria/role attributes
  const sidePanels = document.querySelectorAll('[class*="searchSidebar"], [class*="sidebarRegion"], section, aside, [role="complementary"]');
  for (const panel of sidePanels) {
    if (panel.textContent.includes("Results") || panel.textContent.includes("result")) {
      return panel;
    }
  }
  
  // Strategy 3: Walk the DOM looking for pagination with "Next" text — this confirms search is open
  const allElements = document.querySelectorAll('nav, [class*="pagina"], [class*="Pagina"]');
  for (const el of allElements) {
    if (el.textContent.includes("Next") || el.textContent.includes("Back")) {
      return el.closest('div') || el;
    }
  }

  return null;
}

function findSearchResultCards() {
  // Try multiple selector strategies to find individual result cards
  const selectorPatterns = [
    '[class*="searchResult_"]',
    '[class*="searchResult-"]',
    '[class*="search-result"]',
    '[class*="result_"]',
    '[class*="messageGroupWrapper"]',
    '[class*="messageGroup_"]',
    '[class*="messageGroup-"]',
  ];
  
  for (const sel of selectorPatterns) {
    const els = document.querySelectorAll(sel);
    if (els.length > 0) {
      console.log(`[Vrek] Found ${els.length} results using selector: ${sel}`);
      return els;
    }
  }
  
  // Fallback: Look for the search container and find message-like children within it
  const container = findSearchContainer();
  if (container) {
    // Look for message structures inside the container
    const msgPatterns = [
      '[class*="message_"]',
      '[class*="message-"]',
      '[class*="cozy_"]',
      '[class*="cozy-"]',
      '[id*="search-result"]',
    ];
    for (const sel of msgPatterns) {
      const els = container.querySelectorAll(sel);
      if (els.length > 0) {
        console.log(`[Vrek] Found ${els.length} results via container fallback: ${sel}`);
        return els;
      }
    }
  }

  return document.querySelectorAll('[class*="searchResult"]'); // Last resort catch-all
}

// Checks if the Discord search results panel is visible and populated
function checkSearchPanelStatus() {
  const container = findSearchContainer();
  const results = findSearchResultCards();
  
  return {
    isOpen: !!(container || results.length > 0),
    countOnPage: results.length
  };
}

// ============================================================================
// SCRAPING: Extract message data from each search result card
// ============================================================================

function scrapeCurrentPage() {
  const resultElements = findSearchResultCards();
  const messages = [];

  resultElements.forEach((el, index) => {
    try {
      // 1. Channel Name — climb up to container and use multi-strategy detection
      let channel = 'Unknown Channel';
      const container = el.closest('[class*="searchResult"]') || 
                        el.closest('[class*="search-result"]') || 
                        el;
      
      // Strategy 1: Look for channelName classes, excluding inline body mentions
      const channelNameEl = container.querySelector('[class*="channelName"]') || 
                            container.querySelector('[class*="channel_"]') ||
                            container.querySelector('[class*="channel-"]');
      if (channelNameEl && !channelNameEl.className.includes('mention') && !channelNameEl.className.includes('wrapper')) {
        const txt = channelNameEl.textContent.trim();
        if (txt) channel = txt.replace(/^#\s*/, '');
      }
      
      // Strategy 2: Look in the search result header component
      if (channel === 'Unknown Channel') {
        const headerEl = container.querySelector('[class*="searchResultHeader"]') || 
                         container.querySelector('[class*="searchHeader"]') || 
                         container.querySelector('[class*="header"]');
        if (headerEl) {
          const linkEl = headerEl.querySelector('a, button, [class*="channel"]');
          const txt = linkEl ? linkEl.textContent.trim() : headerEl.textContent.trim();
          if (txt) channel = txt.replace(/^#\s*/, '');
        }
      }
      
      // Strategy 3: Find any element in container starting with '#' (typical channel tag)
      if (channel === 'Unknown Channel') {
        const hashElements = Array.from(container.querySelectorAll('a, button, span, div'))
          .filter(x => x.textContent.trim().startsWith('#') && x.textContent.trim().length < 40);
        if (hashElements.length > 0) {
          channel = hashElements[0].textContent.trim().replace(/^#\s*/, '');
        }
      }

      // 2. Author/Username — try multiple patterns
      const usernameEl = el.querySelector('[class*="username"]') || 
                         el.querySelector('[class*="headerText"] span') ||
                         el.querySelector('[class*="author"]') ||
                         el.querySelector('h3 span');
      const username = usernameEl ? usernameEl.textContent.trim() : 'Anonymous';

      // 3. Timestamp — try <time> element first, then class-based selectors
      const timestampEl = el.querySelector('time') || 
                          el.querySelector('[class*="timestamp"]') ||
                          el.querySelector('[class*="time_"]');
      let timestamp = 'Unknown Time';
      if (timestampEl) {
        timestamp = timestampEl.getAttribute('datetime') || timestampEl.textContent.trim();
      }

      // 4. Message Content — try multiple selectors
      const contentEl = el.querySelector('[class*="messageContent"]') || 
                        el.querySelector('[class*="markup_"]') ||
                        el.querySelector('[class*="markup-"]') ||
                        el.querySelector('[class*="content_"]');
      let content = contentEl ? contentEl.textContent.trim() : '';

      // Fallback: grab visible text from the message area
      if (!content) {
        const textNode = el.querySelector('p') || el.querySelector('[class*="text"]');
        if (textNode) content = textNode.textContent.trim();
      }

      // 5. Links Extraction
      const links = [];
      const linkContainer = contentEl || el;
      linkContainer.querySelectorAll('a').forEach(a => {
        const href = a.getAttribute('href');
        if (href && href.startsWith('http')) {
          links.push(href);
        }
      });

      // 6. Image/Attachment Extraction
      const images = [];

      // Strategy 1: Find all img elements with whitelist and dynamic size checks
      el.querySelectorAll('img').forEach(img => {
        const src = img.getAttribute('src');
        if (src) {
          // If it is a known Discord attachment CDN URL, always include it directly!
          const isDiscordAttachment = src.includes('/attachments/') || src.includes('discordapp.net/attachments');
          if (isDiscordAttachment) {
            images.push(src);
            return;
          }

          // Otherwise, filter other images like avatars and emojis
          const isAvatar = src.includes('avatars/') || img.className.includes('avatar') || src.includes('/user_avatar');
          const isEmoji = src.includes('emojis/') || 
                          src.includes('/assets/') || 
                          img.className.includes('emoji') ||
                          src.includes('/emoji');
          
          if (!isAvatar && !isEmoji) {
            // Get dimensions using HTML attributes or actual natural dimensions dynamically
            const w = img.width || img.naturalWidth || parseInt(img.getAttribute('width')) || 0;
            const h = img.height || img.naturalHeight || parseInt(img.getAttribute('height')) || 0;
            
            // Only exclude if it has positive dimensions that are explicitly tiny
            if ((w > 0 && w < 30) && (h > 0 && h < 30)) {
              return; // Tiny icon
            }
            images.push(src);
          }
        }
      });

      // Strategy 2: Look for <a> links pointing directly to attachment images (useful for unrendered attachments)
      el.querySelectorAll('a').forEach(a => {
        const href = a.getAttribute('href');
        if (href) {
          const isImageAttachment = (href.includes('/attachments/') || href.includes('discordapp.net/attachments')) &&
                                    /\.(png|jpe?g|gif|webp|svg)/i.test(href.split('?')[0]);
          if (isImageAttachment) {
            images.push(href);
          }
        }
      });

      // Only add if we got meaningful content
      if (content || links.length > 0 || images.length > 0) {
        messages.push({
          id: `vrek-${Date.now()}-${index}-${Math.random().toString(36).substr(2, 5)}`,
          channel,
          username,
          timestamp,
          content,
          links: [...new Set(links)],
          images: [...new Set(images)]
        });
      }

    } catch (err) {
      console.error("[Vrek Content Scraper] Error parsing single search result:", err);
    }
  });

  return messages;
}

// ============================================================================
// PAGINATION: Find and click the "Next" button
// ============================================================================

function clickNextButton() {
  // Strategy 1: Find pagination container by class patterns
  const paginationSelectors = [
    '[class*="pagination"]',
    '[class*="Pagination"]',
    '[class*="paginator"]',
    'nav',
  ];
  
  let paginationContainer = null;
  for (const sel of paginationSelectors) {
    const els = document.querySelectorAll(sel);
    for (const el of els) {
      if (el.textContent.includes("Next") || el.textContent.includes("Back")) {
        paginationContainer = el;
        break;
      }
    }
    if (paginationContainer) break;
  }

  // Strategy 2: Find the actual "Next" button/link
  const searchScope = paginationContainer || document;
  const clickableElements = Array.from(searchScope.querySelectorAll('button, [role="button"], a, span, div'));
  
  const nextBtn = clickableElements.find(el => {
    const text = el.textContent.trim().toLowerCase();
    // Match "next" and variants, but exclude elements with too much text (they're containers)
    return (text === "next" || text === "next >" || text === ">") && text.length < 10;
  });

  // Strategy 3: Look for a right-arrow/chevron SVG button near pagination
  if (!nextBtn && paginationContainer) {
    const buttons = paginationContainer.querySelectorAll('button, [role="button"], a');
    const lastBtn = buttons[buttons.length - 1]; // "Next" is typically the last button
    if (lastBtn) {
      const isDisabled = lastBtn.hasAttribute('disabled') || 
                         lastBtn.getAttribute('aria-disabled') === 'true' || 
                         lastBtn.className.includes('disabled') ||
                         lastBtn.closest('[aria-disabled="true"]') ||
                         lastBtn.closest('[class*="disabled"]');
      if (isDisabled) {
        console.log("[Vrek Scraper] Last pagination button is disabled. We are on the last page.");
        return false;
      }
      
      lastBtn.click();
      console.log("[Vrek Scraper] Clicked last pagination button (assumed Next).");
      return true;
    }
  }

  if (nextBtn) {
    const isDisabled = nextBtn.hasAttribute('disabled') || 
                       nextBtn.getAttribute('aria-disabled') === 'true' || 
                       nextBtn.className.includes('disabled') ||
                       nextBtn.closest('[aria-disabled="true"]') ||
                       nextBtn.closest('[class*="disabled"]');
    if (isDisabled) {
      console.log("[Vrek Scraper] Next button is disabled. We are on the last page.");
      return false;
    }
    
    nextBtn.click();
    console.log("[Vrek Scraper] Clicked Discord 'Next' pagination button.");
    return true;
  }
  
  console.log("[Vrek Scraper] 'Next' pagination button not found. Scraping complete or at end.");
  return false;
}
