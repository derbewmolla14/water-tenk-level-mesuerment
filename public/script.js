const socket = io();

document.addEventListener("DOMContentLoaded", () => {
    const token = localStorage.getItem('token');
    const userId = localStorage.getItem('userId');
    const isPaid = localStorage.getItem('isPaid');

    // 1. መጀመሪያ Login ማድረጉን ቼክ አድርግ (index.html ላይ ከሆንክ)
    if (window.location.pathname.includes('index.html') || window.location.pathname === '/') {
        if (!token) {
            window.location.href = 'login.html';
            return;
        }

        // 2. ክፍያ መፈጸሙን ቼክ አድርግ (ሳጥኑ እንዲታይ)
        const paymentSection = document.getElementById('payment-section');
        if (paymentSection) {
            if (isPaid === "false" || isPaid === null || isPaid === undefined) {
                paymentSection.style.display = 'block';
            } else {
                paymentSection.style.display = 'none';
            }
        }

        // 3. የታሪክ መረጃ አምጣ
        fetch(`/get-history?userId=${userId}`)
            .then(res => res.json())
            .then(data => {
                if (data.length > 0) updateWaterLevel(data[0].level);
            });

        // 4. የዚህን ተጠቃሚ ዳታ ብቻ አድምጥ
        socket.on(`levelUpdate-${userId}`, (newLevel) => {
            updateWaterLevel(newLevel);
        });
    }
});

// --- Dashboard Functions ---
function updateDateTime() {
    const now = new Date();
    const options = { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' };
    const dateEl = document.getElementById('date-time');
    if (dateEl) dateEl.innerText = now.toLocaleDateString('en-US', options);
}
setInterval(updateDateTime, 1000);

function updateWaterLevel(percent) {
    const waterElement = document.getElementById('water-level');
    const percentText = document.getElementById('percent-val');
    const volumeText = document.getElementById('volume-val');

    if (waterElement) waterElement.style.height = percent + "%";
    if (percentText) percentText.innerText = percent;
    if (volumeText) volumeText.innerText = (percent * 10).toFixed(1);
}

// --- Payment Functions ---
async function payWithChapa() {
    const userId = localStorage.getItem('userId');
    const email = localStorage.getItem('userEmail') || "test@gmail.com"; 

    const res = await fetch('/pay-chapa', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, email, amount: 500, fullName: "User" })
    });
    const data = await res.json();
    if(data.status === "success") {
        window.location.href = data.data.checkout_url;
    }
}

// --- Auth Functions (Login/Register) ---
async function login() {
    const email = document.getElementById('login-email').value;
    const password = document.getElementById('login-password').value;
    
    const response = await fetch('/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password })
    });

    const data = await response.json();
    if(response.ok) {
        localStorage.setItem('token', data.token);
        localStorage.setItem('userId', data.user.id);
        localStorage.setItem('isPaid', data.user.isPaid);
        localStorage.setItem('userEmail', email);
        window.location.href = 'index.html';
    } else {
        const errEl = document.getElementById('login-error');
        if (errEl) {
            errEl.innerText = "ኢሜይል ወይም ፓስወርድ ተሳስቷል!";
            errEl.style.display = "block";
        }
    }
}

async function register() {
    const fullName = document.getElementById('reg-name').value;
    const email = document.getElementById('reg-email').value;
    const password = document.getElementById('reg-password').value;

    const response = await fetch('/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fullName, email, password })
    });

    if(response.ok) {
        alert("ምዝገባው ተሳክቷል! አሁን መግባት ይችላሉ።");
        location.reload(); 
    } else {
        alert("ምዝገባው አልተሳካም!");
    }
}