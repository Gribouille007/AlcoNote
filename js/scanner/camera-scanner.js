// Lecture EAN/UPC locale pour les navigateurs sans BarcodeDetector (dont Safari).
// Quatre largeurs de barres/espaces par chiffre, en unités de module GS1.
const retailBarcode = (() => {
    const left = ['3211', '2221', '2122', '1411', '1132', '1231', '1114', '1312', '1213', '3112'];
    const patterns = [...left, ...left.map(p => [...p].reverse().join(''))].map(p => [...p].map(Number));
    const parity = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG',
        'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];
    const upceParity = ['GGGLLL', 'GGLGLL', 'GGLLGL', 'GGLLLG', 'GLGGLL',
        'GLLGGL', 'GLLLGG', 'GLGLGL', 'GLGLLG', 'GLLGLG'];

    function valid(code) {
        if (typeof code !== 'string' || !/^(?:\d{8}|\d{12,14})$/.test(code) || /^0+$/.test(code)) return false;
        let sum = 0;
        for (let i = code.length - 1, weight = 1; i >= 0; i--, weight = 4 - weight) {
            sum += Number(code[i]) * weight;
        }
        return sum % 10 === 0;
    }

    function expandUpce(code) {
        if (!/^[01]\d{7}$/.test(code)) return null;
        const [n, a, b, c, d, e, f, check] = code;
        let body;
        if (f <= '2') body = a + b + f + '0000' + c + d + e;
        else if (f === '3') body = a + b + c + '00000' + d + e;
        else if (f === '4') body = a + b + c + d + '00000' + e;
        else body = a + b + c + d + e + '0000' + f;
        const full = n + body + check;
        return valid(full) ? full : null;
    }

    function readSymbol(runs, start, count, compressed) {
        const middle = start + 3 + count * 4;
        const end = compressed ? middle : middle + 5 + count * 4;
        const after = end + (compressed ? 6 : 3);
        if (after >= runs.length) return null;
        const unit = (runs[start] + runs[start + 1] + runs[start + 2]) / 3;
        if (unit < 1.15 || runs[start - 1] < unit * 3 || runs[after] < unit * 3) return null;
        let scale = unit;
        const guard = (at, length) => {
            for (let i = at; i < at + length; i++) {
                if (Math.abs(runs[i] / scale - 1) > 0.75) return false;
            }
            return true;
        };
        if (!guard(start, 3)) return null;
        let digits = '', sequence = '';
        for (let pos = 0; pos < (compressed ? count : count * 2); pos++) {
            if (pos === count && !guard(middle, 5)) return null;
            const i = start + 3 + 4 * pos + (pos < count ? 0 : 5);
            // Mesure locale pour tolérer la courbure d’une bouteille.
            const width = (runs[i] + runs[i+1] + runs[i+2] + runs[i+3]) / 7;
            if (width < scale * 0.68 || width > scale * 1.45) return null;
            scale = width;
            let best = -1, error = 1.25;
            const limit = pos < count && count === 6 ? 20 : 10;
            for (let j = 0; j < limit; j++) {
                let score = 0;
                for (let k = 0; k < 4; k++) score += (runs[i+k] / width - patterns[j][k]) ** 2;
                if (score < error) { error = score; best = j; }
            }
            if (best < 0) return null;
            digits += best % 10;
            if (pos < count) sequence += best < 10 ? 'L' : 'G';
        }
        if (!guard(end, after - end)) return null;
        if (compressed) {
            const inverted = sequence.replace(/[GL]/g, c => c === 'G' ? 'L' : 'G');
            const check = upceParity.indexOf(sequence);
            return expandUpce(check >= 0 ? '0' + digits + check : '1' + digits + upceParity.indexOf(inverted));
        }
        if (count === 6) digits = parity.indexOf(sequence) + digits;
        return valid(digits) ? digits : null;
    }

    function readLine(line) {
        // Seuil local sur deux blocs voisins pour les étiquettes inégalement éclairées.
        const low = [], high = [];
        for (let x = 0; x < line.length; x++) {
            const b = x >> 5;
            low[b] = Math.min(low[b] ?? 255, line[x]);
            high[b] = Math.max(high[b] ?? 0, line[x]);
        }
        const runs = [0];
        let black = false;
        for (let x = 0; x < line.length; x++) {
            const b = x >> 5;
            const next = b + ((x & 31) < 16 ? -1 : 1);
            const min = Math.min(low[b], low[next] ?? 255);
            const max = Math.max(high[b], high[next] ?? 0);
            const dark = max - min >= 24 && line[x] < (min + max) / 2;
            if (dark !== black) { runs.push(0); black = dark; }
            runs[runs.length - 1]++;
        }
        if (black) runs.push(0);
        for (let direction = 0; direction < 2; direction++) {
            if (direction) runs.reverse();
            for (let start = 1; start + 33 < runs.length; start += 2) {
                if (runs[start - 1] < 4) continue;
                const code = readSymbol(runs, start, 6, false) || readSymbol(runs, start, 4, false)
                    || readSymbol(runs, start, 6, true);
                if (code) return code;
            }
        }
        return null;
    }

    function readFrame(ctx) {
        const { width, height } = ctx.canvas;
        const pixels = ctx.getImageData(0, 0, width, height).data;
        const line = new Uint8Array(width);
        for (const offset of [0, -0.15, 0.15, -0.3, 0.3]) {
            for (const slope of [0, -0.12, 0.12]) {
                for (let x = 0; x < width; x++) {
                    const y = Math.floor(height * (0.5 + offset) + (x - width / 2) * slope);
                    if (y < 0 || y >= height) { line[x] = 255; continue; }
                    const i = (y * width + x) * 4;
                    line[x] = (pixels[i] + 2 * pixels[i+1] + pixels[i+2]) >> 2;
                }
                const code = readLine(line);
                if (code) return code;
            }
        }
        return null;
    }

    return { valid, expandUpce, readLine, readFrame };
})();

class CameraScanner {
    constructor() {
        this.session = null;
        this.onBarcodeConfirmed = null;
        this.onError = null;
        this.onInactivity = null;
        this.onReady = null;
    }

    static isSupported() {
        return !!navigator.mediaDevices?.getUserMedia;
    }

    async checkCameraPermission() {
        try {
            const { state } = await navigator.permissions.query({ name: 'camera' });
            return { granted: state === 'granted', state };
        } catch { return { granted: false, state: 'unknown' }; }
    }

    async getAvailableCameras() {
        try {
            return (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput');
        } catch { return []; }
    }

    async switchCamera() {
        const session = this.session;
        if (session) await this.start(session.video, session.facing === 'environment' ? 'user' : 'environment');
    }

    get isScanning() { return !!this.session?.ready; }

    async start(video = document.querySelector('#scanner-viewport video'), facing = 'environment') {
        this.stop();
        const session = { video, facing, ready: false };
        this.session = session;
        const fail = error => {
            if (this.session !== session) return;
            this.stop();
            this.onError?.(error);
        };
        try {
            if (!video || !CameraScanner.isSupported()) throw new DOMException('Caméra indisponible', 'NotSupportedError');
            session.timeout = setTimeout(() => fail(new DOMException('Délai dépassé', 'TimeoutError')), 20000);
            const stream = await navigator.mediaDevices.getUserMedia({
                audio: false,
                video: { facingMode: { ideal: facing }, width: { ideal: 1920 }, height: { ideal: 1080 } }
            });
            if (this.session !== session) {
                stream.getTracks().forEach(track => track.stop());
                return;
            }
            session.stream = stream;
            const track = stream.getVideoTracks()[0];
            track.onended = () => fail(new DOMException('Caméra interrompue', 'NotReadableError'));
            video.muted = true;
            video.playsInline = true;
            video.srcObject = stream;
            await video.play();
            if (this.session !== session) return;
            clearTimeout(session.timeout);
            session.ready = true;
            session.timeout = setTimeout(() => {
                if (this.session !== session) return;
                this.stop();
                this.onInactivity?.();
            }, 60000);
            this.onReady?.();
            this.scanFrames(session, fail);
        } catch (error) { fail(error); }
    }

    scanFrames(session, fail) {
        const { video } = session;
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        let detector;
        try {
            if (window.BarcodeDetector) detector = new window.BarcodeDetector({
                formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'itf']
            });
        } catch { /* Le lecteur local prend le relais. */ }

        let last, lastAt, previousTime = -1, detecting = false;
        const observe = (code, time) => {
            if (!code || this.session !== session) return;
            // Le même UPC-A peut aussi être rendu sous forme EAN-13 avec un zéro initial.
            const key = code.padStart(14, '0');
            if (last === key && time !== lastAt && Math.abs(time - lastAt) < 1.2) {
                this.stop();
                this.onBarcodeConfirmed?.(code);
            } else { last = key; lastAt = time; }
        };
        const frame = () => {
            if (this.session !== session) return;
            session.timer = setTimeout(frame, 140);
            const time = video.currentTime;
            if (video.readyState < 2 || !video.videoWidth || time === previousTime) return;
            previousTime = time;
            try {
                // Même cadrage centré que la vidéo affichée avec object-fit: cover.
                if (!video.clientWidth || !video.clientHeight) return;
                const w = Math.min(video.videoWidth, video.videoHeight * video.clientWidth / video.clientHeight);
                const h = Math.min(video.videoHeight, w * 0.4);
                if (!w || !h) return;
                const width = Math.min(1280, Math.round(w));
                if (canvas.width !== width || canvas.height !== Math.round(h * width / w)) {
                    canvas.width = width;
                    canvas.height = Math.round(h * width / w);
                }
                ctx.drawImage(video, (video.videoWidth-w)/2, (video.videoHeight-h)/2, w, h,
                    0, 0, canvas.width, canvas.height);
                if (detector && !detecting) {
                    detecting = true;
                    Promise.resolve().then(() => detector.detect(canvas)).then(results => {
                        for (const result of results) {
                            const code = result.format === 'upc_e' ? retailBarcode.expandUpce(result.rawValue) : result.rawValue;
                            if (code && retailBarcode.valid(code)) { observe(code, time); break; }
                        }
                    }).catch(() => { detector = null; }).finally(() => { detecting = false; });
                }
                observe(retailBarcode.readFrame(ctx), time);
            } catch (error) { fail(error); }
        };
        frame();
    }

    stop() {
        const session = this.session;
        this.session = null;
        if (!session) return;
        clearTimeout(session.timer);
        clearTimeout(session.timeout);
        if (session.stream) {
            session.stream.getTracks().forEach(track => { track.onended = null; track.stop(); });
            session.video.srcObject = null;
        }
    }
}

window.retailBarcode = retailBarcode;
window.cameraScanner = new CameraScanner();
