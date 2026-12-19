(() => {
    const fonts = document.getElementById('alco-fonts');
    if (fonts.sheet) fonts.media = 'all';
    else fonts.onload = () => { fonts.media = 'all'; };

    const sw = navigator.serviceWorker;
    if (!sw || location.protocol === 'file:') return;

    let offered;
    let requested = false;
    let reloading = false;

    // Un autre onglet peut activer la mise à jour pendant une saisie.
    sw.addEventListener('controllerchange', () => {
        if (!requested || reloading) return;
        reloading = true;
        location.reload();
    });

    sw.register('/sw.js', { updateViaCache: 'none' }).then(reg => {
        sw.ready.then(({ active }) => {
            if (navigator.onLine && !navigator.connection?.saveData) {
                active?.postMessage({ type: 'WARM_SCANNER' });
            }
        });
        const offer = async () => {
            const worker = reg.waiting;
            if (!sw.controller || !worker || worker === offered || requested || document.hidden) return;
            if (!Confirm.available() || document.querySelector('[role="dialog"], #scanner-viewport')) {
                clearTimeout(retry);
                retry = setTimeout(offer, 3000);
                return;
            }
            offered = worker;
            const ok = await Confirm.ask({
                title: 'Mise à jour disponible',
                message: 'Actualiser AlcoNote maintenant ? Les modifications non enregistrées seront perdues.',
                confirmText: 'Actualiser',
                cancelText: 'Plus tard',
            });
            if (!ok) return;
            requested = true;
            if (reg.waiting) reg.waiting.postMessage({ type: 'SKIP_WAITING' });
            else location.reload();
        };
        let retry;
        const watch = () => {
            const worker = reg.installing;
            if (worker) worker.addEventListener('statechange', offer);
        };
        reg.addEventListener('updatefound', watch);
        watch();
        offer();

        let lastCheck = Date.now();
        const check = () => {
            offer();
            if (document.hidden || !navigator.onLine || Date.now() - lastCheck < 3600000) return;
            lastCheck = Date.now();
            reg.update().catch(() => {});
        };
        document.addEventListener('visibilitychange', check);
        window.addEventListener('online', check);
        setInterval(check, 3600000);
    }).catch(() => {
        console.warn('AlcoNote : enregistrement hors ligne indisponible.');
    });
})();
