// صور أنمي عشوائية. يعتمد على waifu.pics (مجاني وبلا مفتاح) وقائمة فيديوهات ناروتو
// العامة على GitHub. أمر #ويلبر يستخدم مفتاح Unsplash تجريبي عام، قد يكون محدود
// الاستخدام أو متوقفًا؛ للاستقرار احصل على مفتاح Unsplash مجاني خاص بك وضعه هنا.

const UNSPLASH_KEY = process.env.UNSPLASH_ACCESS_KEY || '72utkjatCBC-PDcx7-Kcvgod7-QOFAm2fXwEeW8b8cc';

async function waifuPics(category) {
  const res = await fetch(`https://nekos.best/api/v2/neko/${category}`);
  const data = await res.json();
  return data.url;
}

module.exports = {
  command: '#وايفو',
  aliases: ['#نيكو', '#لولي', '#ناروتو', '#ويلبر'],
  handler: async (message, sock, reply, isGroup, body) => {
    const chatId = message.key.remoteJid;
    const cmd = body.split(/\s+/, 1)[0].toLowerCase();
    try {
      if (cmd === '#نيكو') {
        const url = await waifuPics('neko');
        return sock.sendMessage(chatId, { image: { url } });
      }
      if (cmd === '#لولي') {
        const url = await waifuPics('shinobu');
        return sock.sendMessage(chatId, { image: { url } });
      }
      if (cmd === '#ناروتو') {
        const res = await fetch('https://raw.githubusercontent.com/mask-sir/api.mask-ser/main/Naruto.json');
        const data = await res.json();
        const url = data.result[Math.floor(Math.random() * data.result.length)];
        return sock.sendMessage(chatId, { video: { url }, caption: 'ناروتو' });
      }
      if (cmd === '#ويلبر') {
        const res = await fetch(`https://api.unsplash.com/photos/random?client_id=${UNSPLASH_KEY}`);
        const data = await res.json();
        return sock.sendMessage(chatId, { image: { url: data.urls.regular } });
      }
      // #وايفو (الافتراضي)
      const url = await waifuPics('waifu');
      return sock.sendMessage(chatId, { image: { url } });
    } catch (e) {
      return reply('تعذّر جلب الصورة الآن، حاول مرة أخرى.');
    }
  },
};
