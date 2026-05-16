const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');
const mongoose = require('mongoose');
const ExcelJS = require('exceljs');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const axios = require('axios');
const cron = require('node-cron');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.json());
app.use(express.static('public'));

const JWT_SECRET = 'your_super_secret_key_123';

// 1. ዳታቤዝ ግንኙነት
const dbURI = process.env.MONGO_URI || 'mongodb+srv://derbewmolla14:1998molla@cluster0.emoozsr.mongodb.net/WaterMonitorDB?retryWrites=true&w=majority';
mongoose.connect(dbURI)
    .then(() => console.log('✅ ዳታቤዝ ተገናኝቷል!'))
    .catch(err => console.error('❌ ግንኙነት አልተሳካም:', err));

// 2. የዳታ አወቃቀር (Schemas)
const userSchema = new mongoose.Schema({
    fullName: String,
    email: { type: String, unique: true, required: true },
    password: { type: String, required: true },
    isPaid: { type: Boolean, default: false },
    authCode: { type: String, unique: true }, 
    expiryDate: Date,
    createdAt: { type: Date, default: Date.now }
});
const User = mongoose.model('User', userSchema);

const waterLogSchema = new mongoose.Schema({
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    level: Number,
    timestamp: { type: Date, default: Date.now }
});
const WaterLog = mongoose.model('WaterLog', waterLogSchema);

// 3. Authentication (Register & Login)
app.post('/register', async (req, res) => {
    try {
        const { fullName, email, password } = req.body;
        const existingUser = await User.findOne({ email });
        if (existingUser) return res.status(400).send("ኢሜይሉ ተመዝግቧል!");
        const hashedPassword = await bcrypt.hash(password, 10);
        const newUser = new User({ fullName, email, password: hashedPassword });
        await newUser.save();
        res.status(201).send("ምዝገባው ተሳክቷል!");
    } catch (err) { res.status(500).send(err.message); }
});

app.post('/login', async (req, res) => {
    try {
        const { email, password } = req.body;
        const user = await User.findOne({ email });
        if (!user || !(await bcrypt.compare(password, user.password))) {
            return res.status(400).send("የተሳሳተ ኢሜይል ወይም ፓስወርድ!");
        }
        const token = jwt.sign({ id: user._id }, JWT_SECRET, { expiresIn: '24h' });
        res.json({ token, user: { id: user._id, fullName: user.fullName, isPaid: user.isPaid } });
    } catch (err) { res.status(500).send("Login error"); }
});

// 4. Sensor Data (ከ ESP32)
app.get('/update-level', async (req, res) => {
    const { level, code } = req.query;
    const user = await User.findOne({ authCode: code });
    if (!user || !user.isPaid) return res.status(403).send("Unauthorized");

    const newLog = new WaterLog({ userId: user._id, level });
    await newLog.save();
    io.emit(`levelUpdate-${user._id}`, level);
    res.send("Success");
});

// 5. History API
app.get('/get-history', async (req, res) => {
    const history = await WaterLog.find({ userId: req.query.userId }).sort({ timestamp: -1 }).limit(20);
    res.json(history);
});

// 6. Excel Download
app.get('/download-excel', async (req, res) => {
    const data = await WaterLog.find({ userId: req.query.userId }).sort({ timestamp: -1 });
    let workbook = new ExcelJS.Workbook();
    let worksheet = workbook.addWorksheet('Water Logs');
    worksheet.columns = [
        { header: 'ቀን', key: 't', width: 25 },
        { header: 'መጠን (%)', key: 'l', width: 15 }
    ];
    data.forEach(log => worksheet.addRow({ t: log.timestamp.toLocaleString('am-ET'), l: log.level }));
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename=Report.xlsx');
    await workbook.xlsx.write(res);
    res.end();
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`🚀 ሰርቨር ተነስቷል በ ${PORT}`));

// --- የክፍያ መንገዶች (Payment Routes) ---

// 1. Chapa Payment (ለብር)
app.post('/pay-chapa', async (req, res) => {
    const { userId, email, amount, fullName } = req.body;
    const tx_ref = `tx-${userId}-${Date.now()}`;

    try {
        const response = await axios.post('https://api.chapa.co/v1/transaction/initialize', {
            amount: amount,
            currency: 'ETB',
            email: email,
            first_name: fullName,
            tx_ref: tx_ref,
            callback_url: `http://localhost:3000/verify-payment/${userId}`,
            return_url: `http://localhost:3000/index.html`, // ክፍያው ሲያልቅ የሚመለስበት
        }, {
            headers: { Authorization: `Bearer CHASECK_TEST-xxxxxxxxxxxx` } // የራስህን Secret Key እዚህ ተካ
        });

        res.json(response.data);
    } catch (err) {
        res.status(500).send("Chapa Error: " + err.message);
    }
});
const multer = require('multer');
const path = require('path');

// ፎቶው የሚቀመጥበት ቦታ (uploads ፎልደር ውስጥ)
const storage = multer.diskStorage({
    destination: './uploads/receipts/',
    filename: function(req, file, cb) {
        cb(null, req.body.username + '-' + Date.now() + path.extname(file.originalname));
    }
});

const upload = multer({ storage: storage });

// ደረሰኝ መቀበያ API
app.post('/submit-payment', upload.single('receipt'), (req, res) => {
    if (!req.file) {
        return res.status(400).json({ success: false, message: "ምንም ፋይል አልተላከም" });
    }

    // እዚህ ጋር በዳታቤዝህ ውስጥ የክፍያውን ሁኔታ (Pending) መመዝገብ ትችላለህ
    console.log(`ክፍያ መጥቷል ከ: ${req.body.username} ለ: ${req.body.serviceName}`);
    
    res.json({ success: true, message: "ደረሰኙ ደርሶናል።" });
});

// 2. PayPal (ለዶላር - ቀላል መንገድ)
// ማሳሰቢያ፡ ለ PayPal ብዙ ጊዜ በ Frontend (Smart Payment Buttons) መጠቀም ይቀላል።