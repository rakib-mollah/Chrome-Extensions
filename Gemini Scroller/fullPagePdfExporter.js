// fullPagePdfExporter.js
// Runs in ISOLATED world (injected by chrome.scripting.executeScript),
// so chrome.runtime IS available for messaging the background worker.

window.geminiFullPagePdf = {

    // ── Fetch any image URL via the background service worker (bypasses CORS) ──
    fetchViaBackground: function(url) {
        return new Promise((resolve) => {
            chrome.runtime.sendMessage({ type: 'fetchImageAsBase64', url: url }, (response) => {
                if (chrome.runtime.lastError) {
                    console.warn('[GeminiExport] runtime error:', chrome.runtime.lastError.message);
                    resolve(url); // fallback
                } else if (response && response.dataUrl) {
                    resolve(response.dataUrl);
                } else {
                    resolve(url); // fallback to original URL
                }
            });
        });
    },

    printAll: async function () {

        // ── Step 1: Expand all source accordions ─────────────────────────────
        document.querySelectorAll('sources-carousel-inline button').forEach(btn => {
            if (btn.getAttribute('aria-expanded') !== 'true') btn.click();
        });

        // ── Step 2: Click "Show code" to reveal all code/chart blocks ─────────
        // Gemini hides chart output blocks behind a "Show code" toggle
        document.querySelectorAll('[data-test-id="toggle-code-button"]').forEach(btn => {
            // Only click if code is currently hidden (text contains "Show code")
            if (btn.innerText && btn.innerText.toLowerCase().includes('show code')) {
                btn.click();
            }
        });

        // ── Step 3: Force ALL lazy images to load ────────────────────────────
        // Scroll to bottom then top forces browser to load lazy images
        const originalScroll = window.scrollY;
        window.scrollTo(0, document.body.scrollHeight);
        await new Promise(r => setTimeout(r, 800));
        window.scrollTo(0, 0);
        await new Promise(r => setTimeout(r, 800));
        // Also set all lazy images to eager so any remaining load
        document.querySelectorAll('img[loading="lazy"]').forEach(img => {
            img.loading = 'eager';
        });
        await new Promise(r => setTimeout(r, 700));

        // ── Step 4: Collect message nodes ─────────────────────────────────────
        const messageNodes = document.querySelectorAll('.conversation-container, .deep-research-content');
        if (!messageNodes.length) {
            alert('No Gemini responses found on this page.');
            return false;
        }

        // ── Step 5: Build HTML per response ───────────────────────────────────
        let bodyHtml = '';

        for (let idx = 0; idx < messageNodes.length; idx++) {
            const node = messageNodes[idx];
            // Use the full node (not just .markdown) so we capture full-width-image, code-block etc.
            const contentNode = node.querySelector('.markdown') ||
                                node.querySelector('message-content') ||
                                node;
            const clone = contentNode.cloneNode(true);

            // ── a) Unhide code blocks (they're display:none by default) ──────
            clone.querySelectorAll('.code-block').forEach(cb => {
                cb.style.removeProperty('display');
                cb.style.removeProperty('height');
                cb.style.removeProperty('margin');
            });

            // ── b) Remove pure UI noise ───────────────────────────────────────
            [   'button', 'copy-button', 'mat-icon',
                '.button-container', 'sources-carousel-inline',
                'sources-carousel', 'tts-control', 'bard-avatar',
                '.thoughts-container', // skip "Show thinking" block
                '.code-block-decoration' // skip the "Python" / "Code output" header bars
            ].forEach(sel => {
                clone.querySelectorAll(sel).forEach(el => el.remove());
            });

            // ── c) Convert canvas → img (before cloning pixel data is lost) ──
            const originalCanvases = contentNode.querySelectorAll('canvas');
            clone.querySelectorAll('canvas').forEach((cloneCanvas, i) => {
                const orig = originalCanvases[i];
                if (!orig) return;
                try {
                    const dataUrl = orig.toDataURL('image/png');
                    const img = document.createElement('img');
                    img.src = dataUrl;
                    img.style.maxWidth = '100%';
                    cloneCanvas.parentNode.replaceChild(img, cloneCanvas);
                } catch(e) {}
            });

            // ── d) Collect all img srcs BEFORE fixing relative URLs ───────────
            const cloneImgs = Array.from(clone.querySelectorAll('img'));
            // Resolve every src to an absolute URL (works on both relative and absolute)
            const absoluteSrcs = cloneImgs.map(img => {
                const rawSrc = img.getAttribute('src') || '';
                if (!rawSrc) return '';
                try { return new URL(rawSrc, window.location.href).href; }
                catch(e) { return rawSrc; }
            });

            // ── e) Fetch every image via background worker (bypasses CORS) ────
            const base64Results = await Promise.all(
                absoluteSrcs.map(src => src ? this.fetchViaBackground(src) : Promise.resolve(''))
            );

            // ── f) Inject base64 back into clone imgs ─────────────────────────
            cloneImgs.forEach((img, i) => {
                if (base64Results[i]) {
                    img.src = base64Results[i];
                    img.removeAttribute('loading'); // remove lazy
                    img.removeAttribute('data-hveid');
                    img.removeAttribute('data-ved');
                    img.removeAttribute('jslog');
                }
            });

            // ── g) Fix relative hrefs → absolute ─────────────────────────────
            clone.querySelectorAll('a[href]').forEach(a => {
                try { a.href = new URL(a.getAttribute('href'), window.location.href).href; }
                catch(e) {}
            });

            // ── h) Extract user query text (the "You said" part) ─────────────
            const queryEl = node.querySelector('.query-text');
            const queryHtml = queryEl
                ? `<div class="user-query"><strong>You:</strong> ${queryEl.innerText.replace(/^ You said /i, '').trim()}</div>`
                : '';

            bodyHtml += `
                <div class="response-block">
                    ${queryHtml}
                    <h2 class="response-header">Response ${idx + 1}</h2>
                    <div class="response-content">${clone.innerHTML}</div>
                </div>
            `;
        }

        // Restore scroll position
        window.scrollTo(0, originalScroll);

        // ── Step 6: Build the print document ──────────────────────────────────
        const exportDate = new Date().toLocaleString();
        const count = messageNodes.length;

        const printDocument = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>Gemini Chat Export</title>
<style>
    @page { size: A4; margin: 18mm 15mm 18mm 15mm; }
    * { box-sizing: border-box; }
    body {
        font-family: 'Segoe UI', Arial, sans-serif;
        font-size: 13px; color: #1a1a1a;
        line-height: 1.7; margin: 0; padding: 20px; background: #fff;
    }
    /* ── Print button bar (hidden when printing) ── */
    .no-print {
        text-align: center; padding: 14px; background: #f0f4ff;
        border-radius: 8px; margin-bottom: 24px;
    }
    .no-print button {
        background: #1a73e8; color: white; border: none;
        padding: 10px 28px; border-radius: 6px; font-size: 14px;
        cursor: pointer; font-weight: bold;
    }
    /* ── Cover ── */
    .export-title { font-size: 22px; font-weight: bold; color: #1a73e8; text-align: center; margin-bottom: 4px; }
    .export-meta  { font-size: 11px; color: #888; text-align: center; margin-bottom: 30px; }
    /* ── User query bubble ── */
    .user-query {
        background: #f8f9fa; border-left: 3px solid #fbbc04;
        padding: 8px 12px 8px 12px; border-radius: 4px;
        font-size: 13px; margin-bottom: 10px; color: #444;
    }
    /* ── Response block ── */
    .response-block {
        margin-bottom: 36px; padding-bottom: 20px;
        border-bottom: 1px solid #e8eaed;
        page-break-inside: avoid; break-inside: avoid;
    }
    .response-header {
        font-size: 15px; color: #1a73e8;
        margin: 0 0 10px 0; padding: 6px 0;
        border-bottom: 1px solid #dde3f0;
    }
    /* ── Typography ── */
    h1,h2,h3,h4,h5,h6 { color: #222; margin-top: 14px; margin-bottom: 6px; }
    h1 { font-size: 18px; } h2 { font-size: 15px; } h3 { font-size: 13px; }
    p { margin: 0 0 10px 0; }
    ul,ol { padding-left: 22px; margin: 0 0 10px 0; }
    li { margin-bottom: 4px; }
    /* ── Code ── */
    pre {
        background: #f4f4f4; border: 1px solid #ddd; border-radius: 5px;
        padding: 10px 12px; white-space: pre-wrap; word-break: break-word;
        font-family: 'Courier New', monospace; font-size: 12px;
        margin: 0 0 12px 0; page-break-inside: avoid;
    }
    code {
        background: #f4f4f4; font-family: 'Courier New', monospace;
        font-size: 12px; padding: 1px 4px; border-radius: 3px;
    }
    pre > code { background: none; padding: 0; }
    /* ── Tables ── */
    table { width: 100%; border-collapse: collapse; margin-bottom: 14px; font-size: 12px; }
    th,td { border: 1px solid #ccc; padding: 7px 9px; text-align: left; word-wrap: break-word; }
    th { background: #f0f4ff; font-weight: bold; color: #1a73e8; }
    tr:nth-child(even) td { background: #fafafa; }
    /* ── Images & graphics — FULLY EMBEDDED as base64, no network needed ── */
    img {
        max-width: 100%; height: auto; display: block;
        margin: 12px auto; page-break-inside: avoid;
        border-radius: 6px; box-shadow: 0 2px 8px rgba(0,0,0,0.1);
    }
    svg { max-width: 100%; height: auto; display: block; margin: 12px 0; }
    /* ── Links ── */
    a { color: #1a73e8; text-decoration: none; word-break: break-all; }
    sup { font-size: 9px; color: #1a73e8; font-weight: bold; vertical-align: super; }
    /* ── Flatten Gemini custom elements ── */
    source-footnote, response-element, message-content,
    full-width-image, code-block { display: block; }
    source-footnote { display: inline; }
    /* ── Hide remaining noise ── */
    mat-divider { display: block; border-top: 1px solid #ddd; margin: 8px 0; }
    @media print {
        body { -webkit-print-color-adjust: exact; print-color-adjust: exact; padding: 0; }
        .no-print { display: none !important; }
        .response-block { break-inside: avoid; }
    }
</style>
</head>
<body>
    <div class="no-print">
        <button onclick="window.print()">🖨️ Print / Save as PDF</button>
        <p style="margin:6px 0 0;font-size:11px;color:#555;">Set destination → <strong>"Save as PDF"</strong> to export</p>
    </div>
    <div class="export-title">Gemini Chat Export</div>
    <div class="export-meta">Exported on ${exportDate} &mdash; ${count} exchange(s)</div>
    ${bodyHtml}
    <script>
        // Auto-open print dialog — images are already embedded as base64
        window.addEventListener('load', function() {
            setTimeout(function() { window.print(); }, 600);
        });
    <\/script>
</body>
</html>`;

        // ── Step 7: Download as self-contained HTML ───────────────────────────
        const blob = new Blob([printDocument], { type: 'text/html' });
        const url  = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'gemini_chat_print.html';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);

        return true;
    }
};
