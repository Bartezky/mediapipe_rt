const videoElement = document.getElementById('input_video');
const canvasElement = document.getElementById('output_canvas');
const canvasCtx = canvasElement.getContext('2d');
const loadingOverlay = document.getElementById('loading-overlay');

// Historia dla COM (ślad)
let historyCom = [];
const MAX_TRAIL = 40; // Długość śladu

// Wykresy
let chartAngle, chartSpeed;

function initCharts() {
    const commonOpts = {
        responsive: true, maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: { x: { display: false }, y: { grid: { color: '#30363d' }, ticks: { color: '#8b949e' } } }
    };

    chartAngle = new Chart(document.getElementById('angleChart'), {
        type: 'line',
        data: { labels: Array(50).fill(''), datasets: [{ label: 'Kąt', data: [], borderColor: '#00d2ff', borderWidth: 2, tension: 0.4, pointRadius: 0 }] },
        options: { ...commonOpts, plugins: { title: { display: true, text: 'Kąt Kolana (°)', color: '#eee' } } }
    });

    chartSpeed = new Chart(document.getElementById('speedChart'), {
        type: 'line',
        data: { labels: Array(50).fill(''), datasets: [{ label: 'Prędkość', data: [], borderColor: '#ffbc00', borderWidth: 2, tension: 0.4, pointRadius: 0 }] },
        options: { ...commonOpts, plugins: { title: { display: true, text: 'Prędkość COM', color: '#eee' } } }
    });
}

function calculateAngle(a, b, c) {
    const radians = Math.atan2(c.y - b.y, c.x - b.x) - Math.atan2(a.y - b.y, a.x - b.x);
    let angle = Math.abs((radians * 180.0) / Math.PI);
    if (angle > 180.0) angle = 360 - angle;
    return angle;
}

function onResults(results) {
    loadingOverlay.style.display = 'none';
    canvasElement.width = videoElement.videoWidth;
    canvasElement.height = videoElement.videoHeight;

    canvasCtx.save();
    canvasCtx.clearRect(0, 0, canvasElement.width, canvasElement.height);
    canvasCtx.drawImage(results.image, 0, 0, canvasElement.width, canvasElement.height);

    if (results.poseLandmarks) {
        // 1. Rysowanie szkieletu (lepsza jakość dzięki modelComplexity 1)
        drawConnectors(canvasCtx, results.poseLandmarks, POSE_CONNECTIONS, {color: '#00d2ff', lineWidth: 2});
        drawLandmarks(canvasCtx, results.poseLandmarks, {color: '#fff', lineWidth: 1, radius: 2});

        // 2. Obliczanie Środka Ciężkości (COM)
        let sx = 0, sy = 0;
        results.poseLandmarks.forEach(lm => { sx += lm.x; sy += lm.y; });
        const cx = (sx / results.poseLandmarks.length) * canvasElement.width;
        const cy = (sy / results.poseLandmarks.length) * canvasElement.height;

        // 3. Rysowanie śladu COM (Trajectory)
        historyCom.push({x: cx, y: cy});
        if (historyCom.length > MAX_TRAIL) historyCom.shift();

        if (historyCom.length > 1) {
            canvasCtx.beginPath();
            canvasCtx.lineWidth = 3;
            canvasCtx.strokeStyle = 'rgba(255, 252, 0, 0.8)'; // Żółty neon
            canvasCtx.moveTo(historyCom[0].x, historyCom[0].y);
            for (let i = 1; i < historyCom.length; i++) {
                canvasCtx.lineTo(historyCom[i].x, historyCom[i].y);
            }
            canvasCtx.stroke();

            // Obliczanie prędkości (pixel/frame)
            const last = historyCom[historyCom.length - 2];
            const speed = Math.sqrt(Math.pow(cx - last.x, 2) + Math.pow(cy - last.y, 2));
            document.getElementById('txt-speed').innerText = speed.toFixed(1);

            chartSpeed.data.datasets[0].data.push(speed);
            if (chartSpeed.data.datasets[0].data.length > 50) chartSpeed.data.datasets[0].data.shift();
            chartSpeed.update('none');
        }

        // Kropka aktualnego COM
        canvasCtx.fillStyle = '#fffc00';
        canvasCtx.beginPath();
        canvasCtx.arc(cx, cy, 6, 0, 2 * Math.PI);
        canvasCtx.fill();

        // 4. Obliczanie Kąta Kolana
        const hip = results.poseLandmarks[23];
        const knee = results.poseLandmarks[25];
        const ankle = results.poseLandmarks[27];
        if (hip && knee && ankle) {
            const angle = calculateAngle(hip, knee, ankle);
            document.getElementById('txt-angle').innerText = angle.toFixed(1) + "°";

            chartAngle.data.datasets[0].data.push(angle);
            if (chartAngle.data.datasets[0].data.length > 50) chartAngle.data.datasets[0].data.shift();
            chartAngle.update('none');
        }
    }
    canvasCtx.restore();
}

const holistic = new Holistic({
    locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/holistic/${file}`
});

// ZWIĘKSZONA JAKOŚĆ
holistic.setOptions({
    modelComplexity: 1, // 1 = Balanced, 2 = Heavy (najdokładniejszy, ale wolny)
    smoothLandmarks: true,
    minDetectionConfidence: 0.7,
    minTrackingConfidence: 0.7
});
holistic.onResults(onResults);

const camera = new Camera(videoElement, {
    onFrame: async () => { await holistic.send({image: videoElement}); },
    width: 1280, height: 720
});

initCharts();
camera.start();