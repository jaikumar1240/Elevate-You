'use strict';

(() => {
    const ownedReferrers = new Set([
        'debugyourcareer.in',
        'www.debugyourcareer.in',
        'elevate-personality.web.app',
        'elevate-personality.firebaseapp.com',
        'console.firebase.google.com',
    ]);
    let ignoreReferrer = false;
    if (document.referrer) {
        try {
            ignoreReferrer = ownedReferrers.has(new URL(document.referrer).hostname);
        } catch (error) {
            console.warn('Could not parse analytics referrer', error);
        }
    }
    window.dataLayer = window.dataLayer || [];
    window.gtag = function () { window.dataLayer.push(arguments); };
    window.gtag('js', new Date());
    window.gtag('config', 'G-TQDPKWBBW0', { ignore_referrer: ignoreReferrer });
})();
