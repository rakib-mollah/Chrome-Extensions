// Background service worker — acts as a CORS-free image proxy.
// Extensions with host_permissions can fetch cross-origin resources
// (like lh3.googleusercontent.com chart images) without CORS restrictions,
// unlike scripts injected into the page context.

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.type === 'fetchImageAsBase64') {
        const url = request.url;
        if (!url || url.startsWith('data:')) {
            sendResponse({ dataUrl: url });
            return true;
        }

        fetch(url, { credentials: 'include' })
            .then(resp => {
                if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
                return resp.blob();
            })
            .then(blob => {
                return new Promise((resolve, reject) => {
                    const reader = new FileReader();
                    reader.onloadend = () => resolve(reader.result);
                    reader.onerror = () => reject(new Error('FileReader failed'));
                    reader.readAsDataURL(blob);
                });
            })
            .then(dataUrl => sendResponse({ dataUrl }))
            .catch(err => {
                console.warn('[GeminiExport] Background fetch failed for:', url, err.message);
                sendResponse({ error: err.message, dataUrl: url }); // fallback to original URL
            });

        return true; // Keep message channel open for the async response
    }
});
