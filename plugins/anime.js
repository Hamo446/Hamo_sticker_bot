// صور أنمي عشوائية من Nekos.best (محتوى SFW).
// ضع مفتاح Unsplash الخاص بك في متغير البيئة UNSPLASH_ACCESS_KEY لاستخدام #ويلبر.

const UNSPLASH_KEY = process.env.UNSPLASH_ACCESS_KEY;

async function nekosBest(category) {
  const res = await fetch(`https://nekos.best/api/v2/${encodeURIComponent(category)}`, {
    headers: { 'User-Agent': 'HamoStickerBot/1.0' },
  });

  if (!res.ok) {
    throw new Error(`Nekos.best API returned HTTP ${res.status}`);
  }

  const data = await res.json();
  const url = data?.results?.[0]?.url;
  if (!url) throw new Error('Nekos.best API response did not contain an image URL');
  return url;
}

module.exports = {
  command: '#وايفو',
  aliases: ['#نيكو', '#لولي', '#ناروتو', '#wallpaper'],
  handler: async (message, sock, reply, isGroup, body) => {
    const chatId = message.key.remoteJid;
    const cmd = body.split(/\s+/, 1)[0].toLowerCase();

    try {
      if (cmd === '#نيكو') {
        const url = await nekosBest('neko');
        return sock.sendMessage(chatId, { image: { url } });
      }

      if (cmd === '#لولي') {
        // Nekos.best لا يضمن فئة shinobu؛ waifu فئة مدعومة ومناسبة لـSFW.
        const url = await nekosBest('waifu');
        return sock.sendMessage(chatId, { image: { url } });
      }

      if (cmd === '#ناروتو') {
        const res = await fetch('https://raw.githubusercontent.com/mask-sir/api.mask-ser/main/Naruto.json');
        if (!res.ok) throw new Error(`Naruto source returned HTTP ${res.status}`);
        const data = await res.json();
        const videos = Array.isArray(data.result) ? data.result : [];
        if (!videos.length) throw new Error('Naruto source returned no videos');
        const url = videos[Math.floor(Math.random() * videos.length)];
        return sock.sendMessage(chatId, { video: { url }, caption: 'ناروتو' });
      }

      if (cmd === '#ويلبر') {
        if (!UNSPLASH_KEY) return reply('أضف مفتاح Unsplash في متغير البيئة UNSPLASH_ACCESS_KEY أولًا.');
        const res = await fetch(`https://api.unsplash.com/photos/random?client_id=${encodeURIComponent(UNSPLASH_KEY)}`);
        if (!res.ok) throw new Error(`Unsplash returned HTTP ${res.status}`);
        const data = await res.json();
        if (!data?.urls?.regular) throw new Error('Unsplash response did not contain an image URL');
        return sock.sendMessage(chatId, { image: { url: data.urls.regular } });
      }

      // #وايفو (الافتراضي)
      const url = await nekosBest('waifu');
      return sock.sendMessage(chatId, { image: { url } });
    } catch (e) {
      console.error('anime plugin error:', e);
      return reply('تعذّر جلب الصورة الآن، حاول مرة أخرى.');
    }
  },
};
