document.addEventListener('DOMContentLoaded', async () => {
  const statusEl = document.getElementById('statusMessage');
  const listEl = document.getElementById('messageList');
  const deepResearchBtn = document.getElementById('deepResearchBtn');

  try {
    let [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

    // 1. Ask the webpage to find all Gemini responses and any Deep Research blocks
    chrome.scripting.executeScript({
      target: { tabId: tab.id },
      function: extractGeminiMessages,
    }, (results) => {
      
      if (chrome.runtime.lastError || !results || !results[0] || !results[0].result) {
        statusEl.innerText = "Error: Cannot read page.";
        return;
      }

      const payload = results[0].result;
      const messages = payload.messages;

      // Check if a deep research block was found and show button
      if (payload.deepResearchId) {
        deepResearchBtn.style.display = 'block';
        deepResearchBtn.addEventListener('click', () => {
          chrome.scripting.executeScript({
            target: { tabId: tab.id },
            function: scrollToMessage,
            args: [payload.deepResearchId] 
          });
        });
      }

      if (messages.length === 0) {
        statusEl.innerText = "No Gemini responses found on this page.";
        return;
      }

      // 2. We found messages! Show export buttons, hide status, build list
      statusEl.style.display = 'none';
      const exportContainer = document.getElementById('exportContainer');
      if (exportContainer) {
        exportContainer.style.display = 'block';
      }

      messages.forEach((msg, index) => {
        const li = document.createElement('li');
        
        // Give it a title based on the first few words of the response
        li.innerText = `${index + 1}: ${msg.snippet}...`;
        li.title = msg.snippet; // Tooltip on hover
        
        // 3. When clicked, tell the webpage to scroll to this SPECIFIC element's ID
        li.addEventListener('click', () => {
          chrome.scripting.executeScript({
            target: { tabId: tab.id },
            function: scrollToMessage,
            args: [msg.id] // Pass the unique ID
          });
        });

        listEl.appendChild(li);
      });
    });

  } catch (err) {
    statusEl.innerText = "Extension Error.";
    console.error(err);
  }
});

// This function runs IN THE WEBPAGE CONTEXT
function extractGeminiMessages() {
  const extracted = [];
  
  // 1. Check for Deep Research block
  let deepResearchId = null;
  const deepResearchNode = document.querySelector('.deep-research-content');
  if (deepResearchNode) {
    if (!deepResearchNode.id) {
      deepResearchNode.id = 'gemini-temp-deep-research';
    }
    deepResearchId = deepResearchNode.id;
  }

  // 2. Extract standard messages
  const messageNodes = document.querySelectorAll('.conversation-container');
  
  messageNodes.forEach((node, index) => {
    // We need a way to target this specific node later. 
    // If it doesn't have an ID, give it a temporary one!
    if (!node.id) {
      node.id = 'gemini-temp-id-' + index;
    }

    // Extract a short snippet of the text to show in the menu
    let text = node.innerText || "";
    // Clean up newlines and remove "You said "
    let snippet = text.replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').replace(/^You said /i, '').trim();
    
    // Remove "Show thinking" and everything after it
    let showThinkingIndex = snippet.indexOf("Show thinking");
    if (showThinkingIndex !== -1) {
      snippet = snippet.substring(0, showThinkingIndex).trim();
    }
    
    // Limit to 60 chars
    snippet = snippet.substring(0, 60);

    extracted.push({
      id: node.id,
      snippet: snippet || "Empty Response"
    });
  });

  return {
    messages: extracted,
    deepResearchId: deepResearchId
  };
}

// Markdown Export Logic
const exportMarkdownBtn = document.getElementById('exportMarkdownBtn');
if (exportMarkdownBtn) {
  exportMarkdownBtn.addEventListener('click', async () => {
    exportMarkdownBtn.innerText = "Extracting Markdown... Please wait...";
    exportMarkdownBtn.disabled = true;
    exportMarkdownBtn.style.backgroundColor = "#ccc";

    try {
      let [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

      // Inject our Markdown extraction script into the webpage
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ['markdownExporter.js']
      });

      // Execute the generation inside the page context
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        function: async () => {
          return await window.geminiMarkdownExporter.exportToMarkdown();
        }
      });

      // Status updates
      exportMarkdownBtn.innerText = "📥 Success! Markdown Downloaded.";
      exportMarkdownBtn.style.backgroundColor = "green";
      
      // Reset button after 3 seconds
      setTimeout(() => {
        exportMarkdownBtn.innerText = "📥 Export Chat & Sources to Markdown";
        exportMarkdownBtn.style.backgroundColor = "#1a73e8";
        exportMarkdownBtn.disabled = false;
      }, 3000);

    } catch (err) {
      console.error(err);
      exportMarkdownBtn.innerText = "Error exporting Markdown";
      exportMarkdownBtn.style.backgroundColor = "red";
    }
  });
}

// Full-Page PDF Export Logic (with Graphics)
const exportPdfBtn = document.getElementById('exportPdfBtn');
if (exportPdfBtn) {
  exportPdfBtn.addEventListener('click', async () => {
    exportPdfBtn.innerText = "⏳ Building PDF... Please wait...";
    exportPdfBtn.disabled = true;

    try {
      let [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

      // Inject the full-page PDF exporter script into the webpage
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ['fullPagePdfExporter.js']
      });

      // Call the exporter — it downloads an HTML file that auto-prints when opened
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        function: async () => {
          return await window.geminiFullPagePdf.printAll();
        }
      });

      exportPdfBtn.innerText = "✅ Open gemini_chat_print.html to Print!";

      // Reset button after 5 seconds
      setTimeout(() => {
        exportPdfBtn.innerText = "🖨️ Print All as PDF (with Graphics)";
        exportPdfBtn.disabled = false;
      }, 5000);

    } catch (err) {
      console.error(err);
      exportPdfBtn.innerText = "❌ Error — check console";
      exportPdfBtn.style.backgroundColor = "red";
      setTimeout(() => {
        exportPdfBtn.innerText = "🖨️ Print All as PDF (with Graphics)";
        exportPdfBtn.style.backgroundColor = "#0d7f6e";
        exportPdfBtn.disabled = false;
      }, 3000);
    }
  });
}

// This function runs IN THE WEBPAGE CONTEXT
function scrollToMessage(elementId) {
  const el = document.getElementById(elementId);
  if (el) {
    // Smoothly scroll the page so this element is at the top of the screen
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    
    // Briefly highlight the background so the user knows exactly which one it is
    const originalBg = el.style.backgroundColor;
    el.style.transition = 'background-color 0.5s';
    el.style.backgroundColor = 'rgba(26, 115, 232, 0.2)'; // Light blue highlight
    
    setTimeout(() => {
      el.style.backgroundColor = originalBg;
    }, 1500);
  }
}
