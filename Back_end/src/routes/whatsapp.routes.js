import { Router } from 'express';
import QRCode from 'qrcode';
import { getWhatsAppStatus } from '../services/whatsappService.js';

const router = Router();

router.get('/qr', async (req, res) => {
  const qrKey = process.env.WHATSAPP_QR_KEY;
  if (!qrKey || req.query.key !== qrKey) {
    return res.sendStatus(404);
  }

  const { connected, qr } = getWhatsAppStatus();

  if (connected) {
    return res.send('<h2 style="font-family:sans-serif">واتساب متصل بالفعل ✅</h2>');
  }
  if (!qr) {
    return res.send('<h2 style="font-family:sans-serif">مفيش QR جاهز دلوقتي، جرّب Refresh بعد ثواني</h2>');
  }

  const imageData = await QRCode.toDataURL(qr, { width: 300, margin: 1 });

  res.send(`
    <html dir="rtl">
      <body style="display:flex;flex-direction:column;align-items:center;font-family:sans-serif;margin-top:40px">
        <h2>امسح الكود ده من واتساب &gt; الأجهزة المرتبطة</h2>
        <img src="${imageData}" width="300" height="300" alt="WhatsApp QR" />
        <p style="color:#666">لو الكود خلص صلاحيته، اعمل Refresh للصفحة</p>
      </body>
    </html>
  `);
});

export default router;