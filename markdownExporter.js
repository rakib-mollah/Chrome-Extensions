window.geminiMarkdownExporter = {
    exportToMarkdown: async function() {
        let finalMarkdown = "# Gemini Chat Export\n\n";
        const messageNodes = document.querySelectorAll('.conversation-container, .deep-research-content');

        for (let idx = 0; idx < messageNodes.length; idx++) {
            const node = messageNodes[idx];
            finalMarkdown += `## Response ${idx + 1}\n\n`;

            // --- 1. CLONE AND RECONSTRUCT THE FOOTNOTES ---
            const mdContent = node.querySelector('.markdown') || node.querySelector('message-content') || node;
            const clone = mdContent.cloneNode(true);

            let indexMapping = {};
            let footnoteCounter = 1;

            // Find every footnote and use the hidden backend ID to recreate the 1, 2, 3 sequence
            clone.querySelectorAll('sup[data-turn-source-index]').forEach(sup => {
                let internalId = sup.getAttribute('data-turn-source-index');
                if (!indexMapping[internalId]) {
                    indexMapping[internalId] = footnoteCounter++;
                }
                // Forcefully write the number back into the HTML so it cannot be empty "[]"
                sup.textContent = indexMapping[internalId].toString();
            });

            // --- 2. THE SEQUENTIAL HARVESTER ---
            let extractedLinks = [];
            let linkTitles = [];

            // Find ALL accordion buttons in this specific response
            const buttons = node.querySelectorAll('sources-carousel-inline button');
            for (let b = 0; b < buttons.length; b++) {
                const btn = buttons[b];
                
                // Click to open the accordion
                if (btn && btn.getAttribute('aria-expanded') !== 'true') {
                    btn.click();
                    await new Promise(r => setTimeout(r, 1500)); // Wait for animation
                }

                // Harvest the links while this specific accordion is open!
                const sourceCards = node.querySelectorAll('url-source-card, default-source-card');
                sourceCards.forEach(card => {
                    const linkTag = card.querySelector('a.link');
                    // Add it to our Master List only if it's a new, unique link
                    if (linkTag && linkTag.href && !extractedLinks.includes(linkTag.href)) {
                        extractedLinks.push(linkTag.href);
                        
                        const titleTag = card.querySelector('.source-card-title');
                        let title = titleTag ? titleTag.innerText.trim().replace(/\n/g, ' ') : linkTag.href;
                        linkTitles.push(title);
                    }
                });
            }

            // --- 3. TRANSLATE TO MARKDOWN & INJECT LINKS ---
            // We pass our Master List of extracted links into the translator
            let messageContent = this.htmlToMarkdown(clone, extractedLinks);
            messageContent = messageContent.replace(/\n{3,}/g, '\n\n').trim();

            // --- 4. ASSEMBLE THE FOOTER REFERENCES ---
            let messageLinks = "";
            if (extractedLinks.length > 0) {
                messageLinks += "### References:\n";
                extractedLinks.forEach((url, i) => {
                    messageLinks += `[${i + 1}] ${linkTitles[i]}\nURL: ${url}\n\n`;
                });
            }

            // Merge everything together
            finalMarkdown += messageContent + "\n\n" + messageLinks + "---\n\n";
        }

        // --- 5. DOWNLOAD THE FILE ---
        const blob = new Blob([finalMarkdown], { type: 'text/markdown' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'gemini_research_export.md';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        
        return true;
    },

    // --- CUSTOM HTML TO MARKDOWN TRANSLATOR ---
    htmlToMarkdown: function(element, linkArray) {
        let md = "";
        const children = element.childNodes;

        for (let i = 0; i < children.length; i++) {
            const node = children[i];

            if (node.nodeType === Node.TEXT_NODE) {
                md += node.textContent;
            } 
            else if (node.nodeType === Node.ELEMENT_NODE) {
                const tag = node.tagName.toUpperCase();

                // THE MAGIC LINK INJECTOR
                if (tag === 'SOURCE-FOOTNOTE') {
                    const sup = node.querySelector('sup');
                    if (sup) {
                        // Get the number we forcefully injected earlier
                        const numText = sup.textContent.trim();
                        const numIndex = parseInt(numText) - 1; // Convert to array index
                        
                        // If we have a matching URL in our Master List, inject it directly!
                        if (!isNaN(numIndex) && linkArray && linkArray[numIndex]) {
                            md += ` [[${numText}]](${linkArray[numIndex]}) `;
                        } else {
                            // Fallback just in case
                            md += ` [${numText || '?'}] `;
                        }
                    }
                    continue; // Skip processing the rest of this node
                }

                // Ignore UI buttons AND the visual source carousels to prevent text bleeding
                if (tag === 'BUTTON' || tag === 'SVG' || tag === 'MAT-ICON' || tag === 'SOURCES-CAROUSEL-INLINE' || tag === 'SOURCES-CAROUSEL') continue;

                // Standard Formatting
                if (tag === 'P') md += this.htmlToMarkdown(node, linkArray) + "\n\n";
                else if (tag === 'H1') md += "# " + this.htmlToMarkdown(node, linkArray) + "\n\n";
                else if (tag === 'H2') md += "## " + this.htmlToMarkdown(node, linkArray) + "\n\n";
                else if (tag === 'H3') md += "### " + this.htmlToMarkdown(node, linkArray) + "\n\n";
                else if (tag === 'STRONG' || tag === 'B') md += "**" + this.htmlToMarkdown(node, linkArray) + "**";
                else if (tag === 'EM' || tag === 'I') md += "*" + this.htmlToMarkdown(node, linkArray) + "*";
                else if (tag === 'CODE') {
                    if (node.parentNode.tagName === 'PRE') md += this.htmlToMarkdown(node, linkArray);
                    else md += "`" + this.htmlToMarkdown(node, linkArray) + "`";
                }
                else if (tag === 'PRE') md += "```\n" + node.textContent.trim() + "\n```\n\n";
                else if (tag === 'UL' || tag === 'OL') md += this.htmlToMarkdown(node, linkArray) + "\n";
                else if (tag === 'LI') md += "- " + this.htmlToMarkdown(node, linkArray).trim() + "\n";
                else if (tag === 'A') md += "[" + this.htmlToMarkdown(node, linkArray) + "](" + node.href + ")";
                else if (tag === 'TABLE') {
                    const rows = node.querySelectorAll('tr');
                    rows.forEach((row, rowIndex) => {
                        const cells = row.querySelectorAll('th, td');
                        let rowMd = "| ";
                        cells.forEach(cell => rowMd += cell.textContent.trim().replace(/\n/g, ' ') + " | ");
                        md += rowMd + "\n";
                        if (rowIndex === 0) {
                            let divider = "|";
                            cells.forEach(() => divider += "---|");
                            md += divider + "\n";
                        }
                    });
                    md += "\n";
                }
                else md += this.htmlToMarkdown(node, linkArray);
            }
        }
        return md;
    }
};
