// Dashboard core logic for Vrek

document.addEventListener("DOMContentLoaded", () => {
  // Elements
  const statMsgCount = document.getElementById("statMsgCount");
  const statChannelCount = document.getElementById("statChannelCount");
  const statImageCount = document.getElementById("statImageCount");
  const statLinkCount = document.getElementById("statLinkCount");
  
  const btnCopyPrompt = document.getElementById("btnCopyPrompt");
  const btnExportMarkdown = document.getElementById("btnExportMarkdown");
  const btnPrintPDF = document.getElementById("btnPrintPDF");
  
  const metaTime = document.getElementById("metaTime");
  const metaPages = document.getElementById("metaPages");
  
  const inputSearch = document.getElementById("inputSearch");
  const selectChannel = document.getElementById("selectChannel");
  const messageViewport = document.getElementById("messageViewport");
  const emptyState = document.getElementById("emptyState");

  let scrapedMessages = [];
  let filteredMessages = [];

  // Initialize
  loadScrapedData();

  // Filter Event Listeners
  inputSearch.addEventListener("input", applyFilters);
  selectChannel.addEventListener("change", applyFilters);

  // Export Event Listeners
  btnCopyPrompt.addEventListener("click", copyAIPrompt);
  btnExportMarkdown.addEventListener("click", exportMarkdownFile);
  btnPrintPDF.addEventListener("click", () => window.print());

  // Load and Parse Storage Data
  function loadScrapedData() {
    chrome.storage.local.get(["vrekScrapedData", "vrekScrapedTime", "vrekPageCount"], (result) => {
      const data = result.vrekScrapedData;
      
      if (!data || data.length === 0) {
        showEmptyState(true);
        return;
      }

      scrapedMessages = data;
      filteredMessages = [...scrapedMessages];
      
      showEmptyState(false);

      // Populate Stats
      calculateAndPopulateStats(result.vrekScrapedTime, result.vrekPageCount);
      
      // Populate Channel Dropdown
      populateChannelDropdown();
      
      // Render Initial Feed
      renderFeed(filteredMessages);
    });
  }

  function showEmptyState(show) {
    if (show) {
      emptyState.classList.remove("hidden");
    } else {
      emptyState.classList.add("hidden");
    }
  }

  // Stats Calculator
  function calculateAndPopulateStats(scrapedTime, pageCount) {
    statMsgCount.textContent = scrapedMessages.length;
    
    const uniqueChannels = [...new Set(scrapedMessages.map(m => m.channel))];
    statChannelCount.textContent = uniqueChannels.length;

    let imageCount = 0;
    let linkCount = 0;

    scrapedMessages.forEach(m => {
      if (m.images) imageCount += m.images.length;
      if (m.links) linkCount += m.links.length;
    });

    statImageCount.textContent = imageCount;
    statLinkCount.textContent = linkCount;

    metaTime.textContent = scrapedTime || "Unknown";
    metaPages.textContent = pageCount || "1";
  }

  // Populate Channel Filter Options
  function populateChannelDropdown() {
    const uniqueChannels = [...new Set(scrapedMessages.map(m => m.channel))].sort();
    
    uniqueChannels.forEach(channel => {
      const opt = document.createElement("option");
      opt.value = channel;
      opt.textContent = channel;
      selectChannel.appendChild(opt);
    });
  }

  // Render HTML message bubbles inside viewport
  function renderFeed(messages) {
    // Clear only the rendered message bubbles, leaving emptyState intact
    const bubbles = messageViewport.querySelectorAll(".msg-bubble");
    bubbles.forEach(b => b.remove());

    if (messages.length === 0) {
      emptyState.querySelector("p").textContent = "No messages match your active filters.";
      showEmptyState(true);
      return;
    }

    showEmptyState(false);

    messages.forEach(msg => {
      const msgBubble = document.createElement("div");
      msgBubble.className = "msg-bubble";
      msgBubble.dataset.id = msg.id;

      // Avatar
      const avatar = document.createElement("div");
      avatar.className = "msg-avatar";
      avatar.textContent = msg.username ? msg.username.substring(0, 2) : "AN";

      // Main Block
      const main = document.createElement("div");
      main.className = "msg-main";

      // Header
      const header = document.createElement("div");
      header.className = "msg-header";

      const userSpan = document.createElement("span");
      userSpan.className = "msg-user";
      userSpan.textContent = msg.username;

      const timeSpan = document.createElement("span");
      timeSpan.className = "msg-time";
      timeSpan.textContent = msg.timestamp;

      const channelSpan = document.createElement("span");
      channelSpan.className = "msg-channel";
      channelSpan.textContent = msg.channel;

      header.appendChild(userSpan);
      header.appendChild(timeSpan);
      header.appendChild(channelSpan);

      // Body Text
      const body = document.createElement("div");
      body.className = "msg-body";
      
      // Parse text links
      body.innerHTML = formatMessageText(msg.content);

      main.appendChild(header);
      main.appendChild(body);

      // Images Attachment Preview
      if (msg.images && msg.images.length > 0) {
        const attachDiv = document.createElement("div");
        attachDiv.className = "msg-attachments";

        msg.images.forEach(imgUrl => {
          const img = document.createElement("img");
          img.className = "msg-image";
          img.src = imgUrl;
          img.alt = "Attachment Preview";
          img.title = "Click to open image in new tab";
          
          // Open in new tab on click
          img.addEventListener("click", () => {
            window.open(imgUrl, "_blank");
          });

          attachDiv.appendChild(img);
        });

        main.appendChild(attachDiv);
      }

      msgBubble.appendChild(avatar);
      msgBubble.appendChild(main);

      messageViewport.appendChild(msgBubble);
    });
  }

  // Simple string formatting helper that escapes HTML and parses URL links
  function formatMessageText(text) {
    if (!text) return "";

    // Escape basic HTML
    let escaped = text
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");

    // Regex to find http/https links and wrap them in <a> tags
    const urlRegex = /(https?:\/\/[^\s]+)/g;
    return escaped.replace(urlRegex, (url) => {
      return `<a href="${url}" target="_blank" rel="noopener noreferrer">${url}</a>`;
    });
  }

  // Filter application
  function applyFilters() {
    const searchText = inputSearch.value.toLowerCase().trim();
    const selectedChannel = selectChannel.value;

    filteredMessages = scrapedMessages.filter(msg => {
      // 1. Text Filter
      const matchesText = !searchText || 
                          msg.content.toLowerCase().includes(searchText) || 
                          msg.username.toLowerCase().includes(searchText) || 
                          msg.channel.toLowerCase().includes(searchText);

      // 2. Channel Filter
      const matchesChannel = selectedChannel === "all" || msg.channel === selectedChannel;

      return matchesText && matchesChannel;
    });

    renderFeed(filteredMessages);
  }

  // 1. Copy Prompt for AI Exporter
  function copyAIPrompt() {
    if (filteredMessages.length === 0) return;

    let promptText = `I have compiled a dataset of ${filteredMessages.length} Discord search results. 
Please analyze these messages in-depth. Summarize the core protocols, dosages, discussions, personal experiences, and research findings mentioned. If there are links or attachments related, list them under appropriate sections.

---
DATASET:
`;

    filteredMessages.forEach((msg, idx) => {
      promptText += `\n[${idx + 1}] [${msg.channel}] ${msg.username} (${msg.timestamp}):
${msg.content}
`;
      if (msg.images && msg.images.length > 0) {
        promptText += `Attachments:\n` + msg.images.map(img => `  - ${img}`).join('\n') + `\n`;
      }
      if (msg.links && msg.links.length > 0) {
        promptText += `Links:\n` + msg.links.map(l => `  - ${l}`).join('\n') + `\n`;
      }
      promptText += `----------------------------------------\n`;
    });

    navigator.clipboard.writeText(promptText).then(() => {
      // User feedback
      const originalText = btnCopyPrompt.textContent;
      btnCopyPrompt.textContent = "Copied to Clipboard!";
      btnCopyPrompt.style.backgroundColor = "#ffffff";
      btnCopyPrompt.style.color = "#000000";

      setTimeout(() => {
        btnCopyPrompt.textContent = originalText;
        btnCopyPrompt.style.backgroundColor = "";
        btnCopyPrompt.style.color = "";
      }, 2000);
    }).catch(err => {
      console.error("[Vrek Dashboard] Clipboard write failed:", err);
    });
  }

  // 2. Export Markdown (.md) Exporter
  function exportMarkdownFile() {
    if (filteredMessages.length === 0) return;

    let md = `# Vrek Discord Search Results Export

- **Exported On**: ${new Date().toLocaleString()}
- **Total Messages**: ${filteredMessages.length}
- **Pages Scraped**: ${metaPages.textContent}

---

`;

    filteredMessages.forEach((msg, idx) => {
      md += `### ${idx + 1}. [${msg.channel}] ${msg.username}
*Time: ${msg.timestamp}*

${msg.content}

`;

      // Embed Links
      if (msg.links && msg.links.length > 0) {
        md += `**Extracted Links:**\n`;
        msg.links.forEach(link => {
          md += `- [${link}](${link})\n`;
        });
        md += `\n`;
      }

      // Embed Images (Markdown Image syntax is perfect for LLM and MD readers)
      if (msg.images && msg.images.length > 0) {
        md += `**Images / Attachments:**\n`;
        msg.images.forEach((img, imgIdx) => {
          md += `![Attachment ${imgIdx + 1}](${img})\n`;
        });
        md += `\n`;
      }

      md += `---\n\n`;
    });

    // Generate Blob and Trigger Download
    const blob = new Blob([md], { type: "text/markdown;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    
    // Clean filename
    const dateStr = new Date().toISOString().slice(0,10);
    link.setAttribute("download", `vrek-discord-export-${dateStr}.md`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }
});
