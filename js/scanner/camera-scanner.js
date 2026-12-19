// Camera scanner module — Quagga lifecycle, camera management, debounced detection
// Uses QuaggaJS for barcode reading from the device camera

// Quagga (~200 KB) is loaded lazily (see _ensureQuagga) the first time the
// scanner opens, instead of blocking the initial page load. Keep this URL
// identical to the one precached by the service worker so the on-demand
// fetch is served from cache and the scanner still works offline.
const QUAGGA_URL = 'https://cdn.jsdelivr.net/npm/quagga@0.12.1/dist/quagga.min.js';

class CameraScanner {
    constructor() {
        this.isInitialized = false;
        this.isScanning = false;
        this.isStarting = false;
        this._generation = 0;
        this._pending = Promise.resolve();
        // Memoised promise for the on-demand Quagga script load so that
        // concurrent start() calls share a single network request.
        this._quaggaPromise = null;

        this.config = {
            inputStream: {
                name: "Live",
                type: "LiveStream",
                target: '#scanner-viewport',
                constraints: {
                    width: 640,
                    height: 480,
                    facingMode: "environment"
                },
                area: { top: "15%", right: "10%", left: "10%", bottom: "15%" }
            },
            locator: {
                patchSize: "small",
                halfSample: true
            },
            numOfWorkers: Math.min(navigator.hardwareConcurrency || 2, 4),
            frequency: 20,
            decoder: {
                readers: [
                    "ean_reader",
                    "ean_8_reader",
                    "upc_reader",
                    "upc_e_reader",
                    "code_128_reader"
                ],
                multiple: false
            },
            locate: true
        };

        // Callbacks
        this.onBarcodeConfirmed = null;
        this.onError = null;
        // Distinct from onError so the consumer can show a
        // user-friendly "scanning timeout" message instead of the
        // generic "Caméra indisponible" used for hardware failures.
        this.onInactivity = null;

        // Timers
        this.inactivityTimeout = null;
        this.inactivityDuration = 30000;
        this.fallbackTimer = null;
        this.hasDetected = false;

        // Debounce state
        this._detectionBuffer = Object.create(null);
        this._isProcessing = false;
        this._confirmThreshold = 2;
        this._bufferMaxAge = 1500;

        // Broader reader set for fallback
        this.broadReaders = [
            "ean_reader",
            "ean_8_reader",
            "upc_reader",
            "upc_e_reader",
            "code_128_reader",
            "code_39_reader",
            "codabar_reader",
            "i2of5_reader"
        ];
    }

    // --- Lifecycle ---

    // Inject the Quagga <script> on demand. Resolves immediately when it's
    // already present (e.g. a second scan in the same session). The promise
    // is cleared on failure so a later open can retry the download.
    _ensureQuagga() {
        if (typeof Quagga !== 'undefined') return Promise.resolve();
        if (this._quaggaPromise) return this._quaggaPromise;
        this._quaggaPromise = new Promise((resolve, reject) => {
            const s = document.createElement('script');
            const timer = setTimeout(fail, 12000);
            const scanner = this;
            function fail() {
                clearTimeout(timer);
                s.onload = s.onerror = null;
                s.remove();
                scanner._quaggaPromise = null;
                reject(new Error('Échec du chargement du scanner'));
            }
            s.src = QUAGGA_URL;
            s.crossOrigin = 'anonymous';
            s.onload = () => {
                if (typeof Quagga === 'undefined') return fail();
                clearTimeout(timer);
                resolve();
            };
            s.onerror = fail;
            document.head.appendChild(s);
        });
        return this._quaggaPromise;
    }

    async init(generation = this._generation) {
        await this._ensureQuagga();
        if (generation !== this._generation) return;
        return new Promise((resolve, reject) => {
            if (this.isInitialized) {
                resolve();
                return;
            }

            if (typeof Quagga === 'undefined') {
                reject(new Error('QuaggaJS not loaded'));
                return;
            }

            const targetEl = document.getElementById('scanner-viewport');
            if (!targetEl) {
                reject(new Error('Scanner viewport element not found in DOM'));
                return;
            }

            this.config.inputStream.target = targetEl;

            Quagga.init(this.config, (err) => {
                if (generation !== this._generation) {
                    try { Quagga.stop(); } catch {}
                    this._stopCameraStream();
                    resolve();
                    return;
                }
                if (err) {
                    console.error('Scanner initialization failed:', err);
                    reject(err);
                    return;
                }

                this.isInitialized = true;
                this._setupEventListeners();
                resolve();
            });
        });
    }

    start() {
        if (this.isStarting || this.isScanning) return this._pending;
        this.isStarting = true;
        const generation = ++this._generation;
        // Quagga est un singleton : attendre la fin d'une ancienne demande caméra.
        this._pending = this._pending.then(async () => {
            if (generation !== this._generation) return;
            try {
                await this.init(generation);
                if (generation !== this._generation) return;
                Quagga.start();
                this.isScanning = true;
                this.isStarting = false;
                this._isProcessing = false;
                this._detectionBuffer = Object.create(null);
                if (this.config.decoder.readers !== this.broadReaders) this._scheduleFallbackProfile();
                this.updateStatus('Recherche de code-barres...');
                this._startInactivityTimer();
            } catch (error) {
                if (generation !== this._generation) return;
                this.stop();
                this.onError?.(error);
            }
        });
        return this._pending;
    }

    stop() {
        this._generation++;
        this._removeEventListeners();
        try {
            if (this.isInitialized) {
                try { Quagga.stop(); } catch (e) {
                    console.warn('Quagga.stop() failed:', e);
                }
            }
        } finally {
            this.isScanning = false;
            this.isStarting = false;
            this.isInitialized = false;
            this._isProcessing = false;
            this._detectionBuffer = Object.create(null);
            this.updateStatus('Scanner arrêté');
            this._clearInactivityTimer();
            this._clearFallbackTimer();
            this._stopCameraStream();
            this.config.inputStream.target = null;
        }
    }

    /**
     * Allow the handler to unlock processing after it's done,
     * so the scanner can detect new barcodes if restarted.
     */
    unlockProcessing() {
        this._isProcessing = false;
    }

    // --- Camera stream management ---

    _stopCameraStream() {
        try {
            if (typeof Quagga !== 'undefined' && Quagga.CameraAccess &&
                typeof Quagga.CameraAccess.release === 'function') {
                try { Quagga.CameraAccess.release(); } catch (e) {
                    console.warn('Quagga.CameraAccess.release() failed:', e);
                }
            }

            document.querySelectorAll('#scanner-viewport video').forEach(video => {
                if (video.srcObject) {
                    video.srcObject.getTracks().forEach(track => {
                        try { track.stop(); } catch (_) { }
                    });
                    video.srcObject = null;
                }
            });

        } catch (error) {
            console.error('Error stopping camera stream:', error);
        }
    }

    // --- Detection with debounce ---

    _setupEventListeners() {
        this._detected = (result) => {
            if (!this.isScanning || this._isProcessing) return;

            const code = result?.codeResult?.code;
            if (!code) return;
            const now = Date.now();

            // Clean stale buffer entries
            for (const key in this._detectionBuffer) {
                if (now - this._detectionBuffer[key].firstSeen > this._bufferMaxAge) {
                    delete this._detectionBuffer[key];
                }
            }

            if (!this._detectionBuffer[code]) {
                this._detectionBuffer[code] = { count: 0, firstSeen: now };
            }
            this._detectionBuffer[code].count++;

            // Only confirm after threshold consecutive reads
            if (this._detectionBuffer[code].count >= this._confirmThreshold) {
                this._isProcessing = true;
                this._detectionBuffer = Object.create(null);
                this.hasDetected = true;
                this._resetInactivityTimer();
                if (this.onBarcodeConfirmed) {
                    this.onBarcodeConfirmed(code);
                }
            }
        };

        this._processed = (result) => {
            // Quagga.canvas only exists while Quagga is running. A trailing
            // onProcessed can fire during stop()/reconfigure when it's already
            // torn down — reading `.ctx`/`.dom` then throws. Bail early.
            if (!this.isScanning || !Quagga.canvas || !Quagga.canvas.ctx || !Quagga.canvas.dom) return;
            const drawingCtx = Quagga.canvas.ctx.overlay;
            const drawingCanvas = Quagga.canvas.dom.overlay;
            if (!drawingCtx || !drawingCanvas) return;

            if (result) {
                if (result.boxes) {
                    drawingCtx.clearRect(0, 0,
                        parseInt(drawingCanvas.getAttribute("width")),
                        parseInt(drawingCanvas.getAttribute("height")));
                    result.boxes.filter(box => box !== result.box).forEach(box => {
                        Quagga.ImageDebug.drawPath(box, { x: 0, y: 1 }, drawingCtx, { color: "green", lineWidth: 2 });
                    });
                }
                if (result.box) {
                    Quagga.ImageDebug.drawPath(result.box, { x: 0, y: 1 }, drawingCtx, { color: "#00F", lineWidth: 2 });
                }
                if (result.codeResult && result.codeResult.code) {
                    Quagga.ImageDebug.drawPath(result.line, { x: 'x', y: 'y' }, drawingCtx, { color: 'red', lineWidth: 3 });
                }
            }
        };
        Quagga.onDetected(this._detected);
        Quagga.onProcessed(this._processed);
    }

    _removeEventListeners() {
        if (this._detected) Quagga.offDetected(this._detected);
        if (this._processed) Quagga.offProcessed(this._processed);
        this._detected = this._processed = null;
    }

    // --- Utility ---

    updateStatus(message) {
        const el = document.getElementById('scanner-status-text');
        if (el) el.textContent = message;
    }

    // Interroge l'état de la permission caméra SANS déclencher d'invite ni
    // ouvrir de flux (Permissions API). L'ancienne version faisait un
    // getUserMedia complet « pour vérifier » : cela affichait l'invite
    // navigateur une fois de trop ET allumait brièvement la caméra. La SEULE
    // demande de permission part désormais de Quagga.init() (via start()),
    // c'est-à-dire uniquement quand l'utilisateur ouvre volontairement le
    // scanner — le navigateur mémorise ensuite l'accord (HTTPS/PWA installée)
    // et ne re-demande plus.
    async checkCameraPermission() {
        try {
            if (navigator.permissions && navigator.permissions.query) {
                const st = await navigator.permissions.query({ name: 'camera' });
                return { granted: st.state === 'granted', state: st.state };
            }
        } catch (_) { /* Permissions API absente ou nom non supporté */ }
        // Indéterminé (vieux Safari) : ne PAS sonder via getUserMedia (ce
        // serait une invite) — l'appelant tentera start() qui tranchera.
        return { granted: false, state: 'unknown' };
    }

    static isSupported() {
        return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
    }

    async getAvailableCameras() {
        try {
            const devices = await navigator.mediaDevices.enumerateDevices();
            return devices.filter(d => d.kind === 'videoinput');
        } catch (error) {
            console.error('Error getting cameras:', error);
            return [];
        }
    }

    async switchCamera() {
        const current = this.config.inputStream.constraints.facingMode;
        this.config.inputStream.constraints.facingMode = current === 'environment' ? 'user' : 'environment';
        if (this.isScanning) {
            this.stop();
            await this.start();
        }
    }

    // --- Fallback reader expansion ---

    _scheduleFallbackProfile(timeoutMs = 10000) {
        this._clearFallbackTimer();
        this.hasDetected = false;
        this.fallbackTimer = setTimeout(() => {
            if (this.isScanning && !this.hasDetected) {
                this.stop();
                this.config.decoder.readers = this.broadReaders;
                this.start();
                this._notify('Recherche de codes élargie pour une meilleure détection');
            }
        }, timeoutMs);
    }

    _notify(message) {
        try {
            if (typeof window !== 'undefined' && window.Toast && typeof window.Toast.show === 'function') {
                window.Toast.show(message);
            }
        } catch {}
    }

    _clearFallbackTimer() {
        if (this.fallbackTimer) {
            clearTimeout(this.fallbackTimer);
            this.fallbackTimer = null;
        }
    }

    // --- Inactivity timer ---

    _startInactivityTimer() {
        this._clearInactivityTimer();
        this.inactivityTimeout = setTimeout(() => {
            if (this.isScanning) {
                this.stop();
                // Notify the wrapping React sheet via a dedicated
                // callback so it can update its UI without conflating
                // the timeout with a hardware error.
                if (typeof this.onInactivity === 'function') {
                    try { this.onInactivity(); } catch {}
                }
                this._notify('Arrêt automatique du scanner (inactivité)');
            }
        }, this.inactivityDuration);
    }

    _clearInactivityTimer() {
        if (this.inactivityTimeout) {
            clearTimeout(this.inactivityTimeout);
            this.inactivityTimeout = null;
        }
    }

    _resetInactivityTimer() {
        this._clearInactivityTimer();
        this._startInactivityTimer();
    }
}

// Export global instance
const cameraScanner = new CameraScanner();
window.cameraScanner = cameraScanner;
