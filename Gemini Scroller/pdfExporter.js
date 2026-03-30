window.geminiPdfExporter = {
    exportToHtml2Pdf: async function() {
        const expandBtns = document.querySelectorAll('sources-carousel-inline button');
        expandBtns.forEach(btn => {
            if (btn.getAttribute('aria-expanded') !== 'true') btn.click();
        });

        // Let the network fetch citations
        await new Promise(r => setTimeout(r, 3500));

        const container = document.createElement('div');
        // Do not use mm widths or CSS margins here. Let html2pdf and jsPDF handle scaling.
        container.style.fontFamily = 'Arial, sans-serif';
        container.style.color = '#333';
        container.style.lineHeight = '1.6';

        const messageNodes = document.querySelectorAll('.conversation-container, .deep-research-content');

        messageNodes.forEach((node, idx) => {
            const mdContent = node.querySelector('.markdown') || node.querySelector('message-content') || node;
            
            const wrapper = document.createElement('div');
            wrapper.style.marginBottom = '40px';
            wrapper.style.paddingBottom = '20px';
            wrapper.style.borderBottom = '1px solid #ddd';
            
            const header = document.createElement('h2');
            header.innerText = `Response ${idx + 1}`;
            header.style.color = '#1a73e8';
            header.style.marginBottom = '15px';
            wrapper.appendChild(header);
            
            const clonedContent = mdContent.cloneNode(true);
            
            // 1. Remove Gemini UI clutter
            const removeSelectors = ['button', 'svg', '.button-container', 'mat-icon', 'copy-button'];
            removeSelectors.forEach(sel => {
                clonedContent.querySelectorAll(sel).forEach(el => el.remove());
            });

            // 2. Extract Citations from Carousels
            const carousels = clonedContent.querySelectorAll('sources-carousel-inline, sources-carousel');
            carousels.forEach(carousel => {
                const links = carousel.querySelectorAll('a.link');
                const citationList = document.createElement('ul');
                citationList.style.listStyleType = 'none';
                citationList.style.paddingLeft = '0';
                citationList.style.marginTop = '15px';
                citationList.style.marginBottom = '15px';
                
                let foundLink = false;
                links.forEach(link => {
                    if (!link.href) return;
                    // Skip footer attribution links which are duplicates
                    if (link.closest('.source-card-footer')) return;

                    let titleText = link.href; 
                    const titleNode = link.querySelector('.source-card-title');
                    if (titleNode) titleText = titleNode.innerText.trim();
                    
                    const li = document.createElement('li');
                    li.style.marginBottom = '8px';
                    li.innerHTML = `<span style="display:inline-block; padding: 8px 12px; background-color: #f8f9fa; border-left: 4px solid #1a73e8; border-radius: 4px; font-size: 13px;"><strong>Citation:</strong> <a href="${link.href}" style="color: #1a73e8; text-decoration: none; word-wrap: break-word; overflow-wrap: break-word;">${titleText}</a></span>`;
                    citationList.appendChild(li);
                    foundLink = true;
                });
                
                if (foundLink) {
                    carousel.parentNode.insertBefore(citationList, carousel);
                }
                carousel.remove();
            });

            // 3. Purge ALL Gemini classes, ids, and inline styles
            const allElements = [clonedContent, ...clonedContent.querySelectorAll('*')];
            allElements.forEach(el => {
                el.removeAttribute('class');
                el.removeAttribute('id');
                el.removeAttribute('style');
                el.removeAttribute('jslog');
                Array.from(el.attributes).forEach(attr => {
                    if(attr.name.startsWith('_ng') || attr.name.startsWith('data-')) {
                        el.removeAttribute(attr.name);
                    }
                });
            });

            // 4. Apply our pristine, printable CSS directly to the elements
            clonedContent.style.fontSize = '14px';
            clonedContent.style.color = '#000';
            
            clonedContent.querySelectorAll('*').forEach(el => {
                el.style.color = '#000';
                el.style.maxWidth = '100%';
                el.style.boxSizing = 'border-box';
                el.style.wordWrap = 'break-word';
                el.style.overflowWrap = 'break-word';
                // Nuclear reset: Strip all negative margins, indents, and absolute positioning
                el.style.margin = '0';
                el.style.padding = '0';
                el.style.position = 'static';
                el.style.textIndent = '0';
            });

            // Re-apply essential structural margins
            clonedContent.querySelectorAll('p, h1, h2, h3, h4, ul, ol, div').forEach(el => {
                el.style.marginBottom = '12px';
            });
            
            clonedContent.querySelectorAll('pre, code').forEach(el => {
                el.style.backgroundColor = '#f4f4f4';
                el.style.padding = '10px';
                el.style.borderRadius = '5px';
                el.style.fontFamily = 'monospace';
                el.style.whiteSpace = 'pre-wrap';
                el.style.wordBreak = 'break-word';
                el.style.display = 'block';
                el.style.maxWidth = '100%';
                el.style.boxSizing = 'border-box';
                el.style.overflowX = 'hidden';
            });

            clonedContent.querySelectorAll('table').forEach(el => {
                el.style.width = '100%';
                el.style.borderCollapse = 'collapse';
                el.style.marginBottom = '15px';
            });
            
            clonedContent.querySelectorAll('th, td').forEach(el => {
                el.style.border = '1px solid #ddd';
                el.style.padding = '8px';
                el.style.textAlign = 'left';
            });

            clonedContent.querySelectorAll('th').forEach(el => {
                el.style.backgroundColor = '#f8f9fa';
                el.style.fontWeight = 'bold';
            });

            clonedContent.querySelectorAll('a').forEach(el => {
                el.style.color = '#1a73e8';
                el.style.textDecoration = 'none';
                if (el.getAttribute('href') && el.getAttribute('href').startsWith('/')) {
                    el.href = window.location.origin + el.getAttribute('href');
                }
            });

            clonedContent.querySelectorAll('sup').forEach(el => {
                el.style.fontSize = '10px';
                el.style.color = '#1a73e8';
                el.style.fontWeight = 'bold';
                el.style.verticalAlign = 'super';
            });
            
            clonedContent.querySelectorAll('ul, ol').forEach(el => {
                el.style.paddingLeft = '20px';
                el.style.marginBottom = '10px';
            });

            clonedContent.querySelectorAll('li').forEach(el => {
                el.style.padding = '0';
                el.style.marginLeft = '0';
            });

            clonedContent.querySelectorAll('*').forEach(el => {
                if (el.tagName && el.tagName.includes('-')) {
                    if (el.tagName === 'SOURCE-FOOTNOTE' || el.tagName === 'RESPONSE-ELEMENT') {
                        el.style.display = 'inline';
                    } else {
                        el.style.display = 'block';
                    }
                }
            });

            wrapper.appendChild(clonedContent);
            container.appendChild(wrapper);
        });

        // 5. Build an absolute HTML wrapper mapping to 100% width.
        // We removed the padding here entirely because jsPDF handles the standard 10mm document margin natively.
        const htmlString = '<div style="width: 100%; box-sizing: border-box;">' + container.innerHTML + '</div>';

        const opt = {
            margin:       [10, 10, 10, 10], // Explicit 10mm padding on Top, Left, Bottom, Right
            filename:     'gemini_chat_formatted.pdf',
            image:        { type: 'jpeg', quality: 0.98 },
            html2canvas:  { scale: 2, useCORS: true, letterRendering: true, windowWidth: 800 }, 
            jsPDF:        { unit: 'mm', format: 'a4', orientation: 'portrait' },
            pagebreak:    { mode: 'css', before: '#page2el' } 
        };

        return new Promise((resolve, reject) => {
             try {
                html2pdf().set(opt).from(htmlString).save().then(() => {
                    resolve(true);
                }).catch(e => {
                    reject(e.toString());
                });
             } catch(e) {
                reject(e.toString());
             }
        });
    }
};
