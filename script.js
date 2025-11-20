// 1. تكوين البيانات والأزواج
const pairs = [
    "EUR/USD", "AUD/CAD", "AUD/CHF", "AUD/JPY", "AUD/USD", 
    "CAD/CHF", "CAD/JPY", "CHF/JPY", "EUR/AUD", "EUR/CAD", 
    "EUR/CHF", "EUR/GBP", "EUR/JPY", "GBP/AUD", "GBP/CAD", 
    "GBP/CHF", "GBP/JPY", "GBP/USD", "USD/CAD", "USD/CHF", 
    "USD/JPY", "XAU/USD", "USD/BRL", "USD/MXN", "USD/PKR", 
    "USD/BDT", "USD/DZD", "USD/COP", "USD/ARS", "USD/TRY", 
    "USD/PHP", "USD/INR", "BTC/USD", "ETH/USD", "ADA/USD", 
    "TON/USD", "TRX/USD", "AVAX/USD", "DOGE/USD", "BNB/USD", 
    "AAPL", "INTC", "TSLA", "AMZN", "META", "MCD", "MSFT"
];

// استراتيجيات حسب الإطار الزمني (كما طلبت)
const strategies = {
    "1min":  { rsi: {p:6, ob:75, os:25}, stoch: {k:9, d:3, s:1}, ema: [9, 21] },
    "5min":  { rsi: {p:9, ob:70, os:30}, stoch: {k:9, d:3, s:3}, ema: [20, 50] },
    "15min": { rsi: {p:12, ob:70, os:30}, stoch: {k:12, d:4, s:3}, ema: [20, 50] },
    "30min": { rsi: {p:14, ob:70, os:30}, stoch: {k:14, d:5, s:3}, ema: [20, 50] },
    "45min": { rsi: {p:14, ob:70, os:30}, stoch: {k:14, d:6, s:3}, ema: [20, 50] },
    "1h":    { rsi: {p:14, ob:70, os:30}, stoch: {k:14, d:6, s:3}, ema: [20, 50] }
};

// ملء القائمة
const pairSelect = document.getElementById('pairSelect');
pairs.sort().forEach(p => {
    let opt = document.createElement('option');
    opt.value = p; opt.text = p;
    pairSelect.add(opt);
});

// وظيفة لإخفاء النتائج عند تغيير الإعدادات
function resetInterface() {
    document.getElementById('resultsContainer').style.display = 'none';
}

// --- المكتبة الرياضية (Math Engine) ---

function calculateEMA(data, period) {
    const k = 2 / (period + 1);
    let emaArray = [data[0]];
    for(let i=1; i<data.length; i++){
        emaArray.push(data[i] * k + emaArray[i-1] * (1-k));
    }
    return emaArray;
}

function calculateRSI(data, period) {
    let gains = 0, losses = 0;
    for(let i=1; i<=period; i++){
        let change = data[i] - data[i-1];
        if(change > 0) gains += change; else losses -= change;
    }
    let avgGain = gains/period;
    let avgLoss = losses/period;
    let rsiArr = [];
    
    // Initial RSI
    let rs = avgGain/avgLoss;
    rsiArr.push(100 - (100/(1+rs)));

    // Subsequent
    for(let i=period+1; i<data.length; i++){
        let change = data[i] - data[i-1];
        let gain = change > 0 ? change : 0;
        let loss = change < 0 ? -change : 0;
        avgGain = (avgGain*(period-1) + gain)/period;
        avgLoss = (avgLoss*(period-1) + loss)/period;
        rs = avgGain/avgLoss;
        rsiArr.push(100 - (100/(1+rs)));
    }
    return rsiArr;
}

function calculateStoch(highs, lows, closes, kPeriod, smoothK, dPeriod) {
    let rawK = [];
    // Calculate Raw K
    for(let i = kPeriod-1; i < closes.length; i++) {
        let periodLows = lows.slice(i-kPeriod+1, i+1);
        let periodHighs = highs.slice(i-kPeriod+1, i+1);
        let lowest = Math.min(...periodLows);
        let highest = Math.max(...periodHighs);
        let k = ((closes[i] - lowest) / (highest - lowest)) * 100;
        rawK.push(k);
    }

    // Smooth K (SMA)
    let smoothedK = [];
    for(let i=0; i<=rawK.length-smoothK; i++){
        let sum = 0;
        for(let j=0; j<smoothK; j++) sum += rawK[i+j];
        smoothedK.push(sum/smoothK);
    }

    // Calculate D (SMA of Smoothed K)
    let dVal = 0; 
    let kVal = smoothedK[smoothedK.length-1];
    
    if(smoothedK.length >= dPeriod) {
        let sum = 0;
        for(let j=0; j<dPeriod; j++) sum += smoothedK[smoothedK.length - 1 - j];
        dVal = sum / dPeriod;
    }

    return { k: kVal, d: dVal };
}

// --- المحرك الرئيسي (Main Logic) ---

async function runAnalysis() {
    const pair = document.getElementById('pairSelect').value;
    const timeframe = document.getElementById('timeframeSelect').value;
    const apiKey = document.getElementById('apiKey').value.trim();
    const loader = document.getElementById('loader');
    const container = document.getElementById('resultsContainer');

    if(!apiKey) { alert("الرجاء التحقق من مفتاح API"); return; }

    // UI Reset
    resetInterface();
    loader.style.display = 'flex';
    document.querySelector('.loading-text').innerText = `ANALYZING ${pair} ON ${timeframe.toUpperCase()}...`;

    try {
        // Fetch Data
        // نحتاج 100 شمعة على الأقل لضمان دقة EMA 50
        const url = `https://api.twelvedata.com/time_series?symbol=${pair}&interval=${timeframe}&outputsize=100&apikey=${apiKey}`;
        const response = await fetch(url);
        const data = await response.json();

        if(data.status === "error" || !data.values) {
            throw new Error(data.message || "Failed to fetch data");
        }

        // معالجة البيانات (Twelve Data تعطي الأحدث أولاً، نحتاج عكسها للحسابات)
        const candles = data.values.reverse();
        const closes = candles.map(c => parseFloat(c.close));
        const highs = candles.map(c => parseFloat(c.high));
        const lows = candles.map(c => parseFloat(c.low));
        const opens = candles.map(c => parseFloat(c.open));

        // جلب الإعدادات
        const cfg = strategies[timeframe];

        // 1. حساب المؤشرات
        // EMA
        const emaFastArr = calculateEMA(closes, cfg.ema[0]);
        const emaSlowArr = calculateEMA(closes, cfg.ema[1]);
        const emaFast = emaFastArr[emaFastArr.length-1];
        const emaSlow = emaSlowArr[emaSlowArr.length-1];
        
        // RSI
        const rsiArr = calculateRSI(closes, cfg.rsi.p);
        const rsi = rsiArr[rsiArr.length-1];

        // Stochastic
        const stoch = calculateStoch(highs, lows, closes, cfg.stoch.k, cfg.stoch.s, cfg.stoch.d);

        // 2. سلوك الشموع
        const lastC = candles[candles.length-1];
        const prevC = candles[candles.length-2];
        const lOpen = parseFloat(lastC.open), lClose = parseFloat(lastC.close);
        const pOpen = parseFloat(prevC.open), pClose = parseFloat(prevC.close);
        
        let pattern = "Normal";
        const body = Math.abs(lClose - lOpen);
        
        // Bullish Engulfing
        if(lClose > lOpen && pClose < pOpen && lClose > pOpen && lOpen < pClose) pattern = "Bullish Engulfing";
        // Bearish Engulfing
        else if(lClose < lOpen && pClose > pOpen && lClose < pOpen && lOpen > pClose) pattern = "Bearish Engulfing";
        
        // 3. نظام اتخاذ القرار (Scoring System)
        let score = 0; // Range: -10 to 10
        let reasons = [];

        // Trend Analysis (EMA)
        if(emaFast > emaSlow) {
            score += 3;
            reasons.push(`Trend is Up (EMA${cfg.ema[0]} > EMA${cfg.ema[1]})`);
        } else {
            score -= 3;
            reasons.push(`Trend is Down (EMA${cfg.ema[0]} < EMA${cfg.ema[1]})`);
        }

        // Momentum (RSI)
        if(rsi < cfg.rsi.os) {
            score += 3; 
            reasons.push(`RSI Oversold (${rsi.toFixed(1)})`);
        } else if(rsi > cfg.rsi.ob) {
            score -= 3;
            reasons.push(`RSI Overbought (${rsi.toFixed(1)})`);
        } else {
            // RSI Trend confirmation
            if(rsi > 50 && score > 0) score += 1;
            if(rsi < 50 && score < 0) score -= 1;
        }

        // Oscillator (Stochastic)
        if(stoch.k < 20 && stoch.k > stoch.d) { score += 2; reasons.push("Stoch Golden Cross in oversold"); }
        if(stoch.k > 80 && stoch.k < stoch.d) { score -= 2; reasons.push("Stoch Death Cross in overbought"); }

        // Price Action Bonus
        if(pattern === "Bullish Engulfing") score += 2;
        if(pattern === "Bearish Engulfing") score -= 2;

        // 4. النتيجة النهائية
        let decision = "WAIT";
        let cssClass = "wait";
        let confidence = Math.min(Math.abs(score) * 10, 99);

        if(score >= 4) { decision = "BUY"; cssClass = "buy"; }
        else if (score <= -4) { decision = "SELL"; cssClass = "sell"; }
        else {
            // في حالة الانتظار، الثقة تكون منخفضة تجاه الاتجاه
            confidence = 100 - confidence;
            if(confidence < 50) confidence = 50; // مجرد رقم يوضح الثقة في "الانتظار"
        }

        // 5. تحديث الواجهة (Rendering)
        document.getElementById('resPair').innerText = pair;
        document.getElementById('resTimeframe').innerText = document.getElementById('timeframeSelect').options[document.getElementById('timeframeSelect').selectedIndex].text;
        document.getElementById('resPrice').innerText = lClose.toFixed(5);

        const decisionEl = document.getElementById('finalDecision');
        decisionEl.innerText = decision;
        decisionEl.className = `decision-text ${cssClass}`;

        const barFill = document.getElementById('confidenceBar');
        barFill.style.width = `${confidence}%`;
        barFill.className = `confidence-bar-fill bg-${cssClass}`;
        document.getElementById('confidenceText').innerText = `${confidence.toFixed(0)}%`;

        // Stats Update
        const rsiEl = document.getElementById('rsiValue');
        rsiEl.innerText = rsi.toFixed(2);
        rsiEl.className = `stat-value ${rsi > 70 ? 'sell' : (rsi < 30 ? 'buy' : '')}`;
        document.getElementById('rsiStatus').innerText = rsi > 70 ? "Overbought" : (rsi < 30 ? "Oversold" : "Neutral");

        document.getElementById('stochValue').innerText = `K:${stoch.k.toFixed(1)} D:${stoch.d.toFixed(1)}`;
        document.getElementById('stochSignal').innerText = stoch.k > stoch.d ? "K Above D (Bullish)" : "K Below D (Bearish)";
        document.getElementById('stochSignal').className = `stat-sub ${stoch.k > stoch.d ? 'buy' : 'sell'}`;

        document.getElementById('emaValue').innerText = `F:${emaFast.toFixed(4)} S:${emaSlow.toFixed(4)}`;
        document.getElementById('emaDetails').innerText = emaFast > emaSlow ? "Uptrend Mode" : "Downtrend Mode";
        document.getElementById('emaDetails').className = `stat-sub ${emaFast > emaSlow ? 'buy' : 'sell'}`;

        document.getElementById('patternValue').innerText = pattern;
        document.getElementById('patternValue').className = `stat-value ${pattern.includes('Bull') ? 'buy' : (pattern.includes('Bear') ? 'sell' : '')}`;

        // AI Comment Logic
        let aiText = `> Analysis complete for ${pair}.\n`;
        aiText += `> Strategy: ${timeframe} [EMA${cfg.ema[0]}/${cfg.ema[1]} + RSI(${cfg.rsi.p})].\n`;
        aiText += `> Detected Factors:\n`;
        reasons.forEach(r => aiText += `  - ${r}\n`);
        aiText += `> CONCLUSION: ${decision} signal generated with ${confidence}% confidence based on technical convergence.`;
        
        document.getElementById('aiComment').innerText = aiText;

        container.style.display = 'block';
        
        // Scroll to results
        container.scrollIntoView({behavior: "smooth"});

    } catch(e) {
        alert("خطأ في الاتصال أو نفاد رصيد API المجاني.\n" + e.message);
    } finally {
        loader.style.display = 'none';
    }
}
