// ================ Firebase Configuration ================
// **استبدل هذه القيم بقيم مشروعك الخاصة**
const firebaseConfig = {
    apiKey: "AIzaSyBovzRg1MMyZc_FaguHI-m30VmkNrSkabQ", // المفتاح الذي استخدمته في ESP32
    databaseURL: "https://led2-a60fb-default-rtdb.firebaseio.com",
};

// تهيئة Firebase
firebase.initializeApp(firebaseConfig);
const database = firebase.database();
const auth = firebase.auth();

let currentStatus = { led1: 'OFF', led2: 'OFF' };
let isUpdating = false;
let updateInterval;
const logsContainer = document.getElementById('serial-output');

// ================ واجهة المستخدم (دون تغيير) ================
function updateUIStatus(ledNumber, status) {
    const el = document.getElementById(`led${ledNumber}-status`);
    if (status === 'ON') {
        el.textContent = '🟢 مضاء';
        el.className = 'status-badge status-on';
    } else {
        el.textContent = '🔴 مطفأ';
        el.className = 'status-badge status-off';
    }
    el.classList.add('status-change');
    setTimeout(() => el.classList.remove('status-change'), 500);
}

function updateConnectionStatus(st, msg) {
    const el = document.getElementById('connection-status');
    switch (st) {
        case 'connected':
            el.textContent = '🟢 متصل';
            el.className = 'connected';
            break;
        case 'disconnected':
            el.textContent = '🔴 غير متصل';
            el.className = 'disconnected';
            break;
        case 'connecting':
            el.textContent = '🔄 جاري الاتصال...';
            el.className = 'connecting';
            break;
        default:
            el.textContent = msg || '❓ حالة غير معروفة';
    }
}

function updateLastUpdateTime() {
    const now = new Date();
    document.getElementById('last-update').textContent =
        now.toLocaleString('ar-EG', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function showLoading(show = true) {
    document.getElementById('loading-overlay').classList.toggle('show', show);
}

function toggleButtons(disabled = false) {
    document.querySelectorAll('button').forEach(b => b.disabled = disabled);
}

// ================ دوال Firebase SDK (مُعدّلة) ================

/**
 * دالة تسجيل الدخول المجهول (ضرورية للكتابة بعد تغيير القواعد)
 */
function signInAnonymously() {
    return auth.signInAnonymously()
        .then(() => {
            console.log("Anonymous sign-in successful.");
            updateConnectionStatus('connected');
        })
        .catch((error) => {
            console.error("Anonymous sign-in failed:", error.code, error.message);
            updateConnectionStatus('disconnected', 'فشل التوثيق');
            // إذا فشل التوثيق، قد تحتاج لتأكيد إعدادات مشروعك في Firebase
            alert("فشل التوثيق. تحقق من API Key وقواعد Firebase.");
        });
}

/**
 * تحديث حالة LED (بدلاً من دالة PUT/fetch)
 */
async function updateLED(ledNumber, status) {
    // التحقق من حالة التوثيق قبل محاولة الكتابة
    if (!auth.currentUser) {
        await signInAnonymously();
    }
    
    if (isUpdating) return;
    isUpdating = true;
    showLoading(true);
    toggleButtons(true);

    try {
        const path = `/leds/${ledNumber}/status`;
        await database.ref(path).set(status); // استخدام Firebase SDK للكتابة
        
        currentStatus[`led${ledNumber}`] = status;
        updateUIStatus(ledNumber, status);
        updateLastUpdateTime();

    } catch (err) {
        alert('خطأ في التحديث (Firebase SDK): ' + err.message);
    } finally {
        isUpdating = false;
        showLoading(false);
        toggleButtons(false);
    }
}

/**
 * جلب حالة LED (بدلاً من دالة fetch)
 */
async function fetchLEDStatus() {
    try {
        updateConnectionStatus('connecting');
        const snapshot = await database.ref('/leds').once('value'); // جلب البيانات مرة واحدة
        const data = snapshot.val(); // الحصول على البيانات ككائن JS

        if (!data) throw new Error('No data found in /leds');

        currentStatus.led1 = data['1']?.status || 'OFF';
        currentStatus.led2 = data['2']?.status || 'OFF';
        
        updateUIStatus(1, currentStatus.led1);
        updateUIStatus(2, currentStatus.led2);
        updateLastUpdateTime();
        updateConnectionStatus('connected');

    } catch (err) {
        console.error("Error fetching LED status:", err);
        updateConnectionStatus('disconnected');
    }
}

/**
 * جلب السجلات (بدلاً من دالة fetch)
 */
async function fetchLogs() {
    try {
        const snapshot = await database.ref('/logs').once('value');
        const data = snapshot.val();
        logsContainer.textContent = '';
        if (data) {
            // فرز وطباعة Logs
            const keys = Object.keys(data).sort((a, b) => parseInt(a) - parseInt(b));
            keys.forEach(k => {
                logsContainer.textContent += data[k] + "\n";
            });
            logsContainer.scrollTop = logsContainer.scrollHeight;
        }
    } catch (err) {
        console.error("Error fetching logs:", err);
    }
}

/**
 * مسح السجلات (بدلاً من دالة DELETE/fetch)
 */
async function clearLogs() {
    if (!confirm("هل تريد حقًا مسح جميع سجلات Serial من Firebase؟")) return;
    // التحقق من حالة التوثيق قبل محاولة الكتابة
    if (!auth.currentUser) {
        await signInAnonymously();
    }
    
    try {
        await database.ref('/logs').remove(); // استخدام Firebase SDK للمسح
        logsContainer.textContent = '';
        alert("تم مسح Logs بنجاح ✅");
    } catch (err) {
        console.error(err);
        alert("حدث خطأ أثناء المسح: " + err.message);
    }
}


// ================ التشغيل (التعديل للبدء بالتوثيق) =================
function startAutoUpdate() {
    // 1. محاولة تسجيل الدخول المجهول أولاً
    signInAnonymously().then(() => {
        // 2. بعد نجاح التوثيق، ابدأ جلب البيانات
        fetchLEDStatus();
        fetchLogs();
        // 3. التحديث التلقائي
        updateInterval = setInterval(() => { fetchLEDStatus(); fetchLogs(); }, 3000);
    });
}
function stopAutoUpdate() {
    clearInterval(updateInterval);
}
// ... (بقية دوال التحكم في العرض تبقى كما هي)
function handleVisibilityChange() {
    document.hidden ? stopAutoUpdate() : startAutoUpdate();
}
function handleOnline() {
    updateConnectionStatus('connecting');
    startAutoUpdate();
}
function handleOffline() {
    updateConnectionStatus('disconnected', '📵 لا يوجد اتصال');
    stopAutoUpdate();
}

document.addEventListener('DOMContentLoaded', () => {
    startAutoUpdate();
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('beforeunload', stopAutoUpdate);
});