// Apply the last-used colour theme before the page paints (kept out of index.html so the CSP needs no inline scripts).
try { var t = localStorage.getItem('sp_last_theme'); if (t) document.documentElement.dataset.theme = t; } catch (e) {}
