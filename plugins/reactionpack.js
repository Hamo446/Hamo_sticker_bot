// ملصقات تفاعل متحركة (عض، ضرب، قبلة، قتل، رقص، حب، كف، كسر، تنمر، ضم).
// الصور من waifu.pics (مجاني بلا مفتاح)، تُحوَّل من GIF إلى فيديو عبر ffmpeg.

const { unwrapMessage } = require('../utils/common');
const { gifBufferToVideoBuffer } = require('../utils/gifToVideo');

const ACTIONS = {
  '#عض': { category: 'bite', withTarget: (s, t) => `@${s} يعض @${t}`, alone: (s) => `@${s} يعض نفسه` },
  '#اضرب': { category: 'kick', withTarget: (s, t) => `@${s} يضرب @${t}`, alone: (s) => `@${s} يضرب نفسه` },
  '#قبل': { category: 'kiss', withTarget: (s, t) => `@${s} يقبل @${t}`, alone: (s) => `@${s} يقبل نفسه` },
  '#اقتل': { category: 'kill', withTarget: (s, t) => `@${s} يقتل @${t}`, alone: (s) => `@${s} يقتل نفسه` },
  '#ارقص': { category: 'dance', withTarget: (s, t) => `@${s} يرقص مع @${t}`, alone: (s) => `@${s} يرقص وحده` },
  '#حب': { category: 'wink', withTarget: (s, t) => `@${s} يحب @${t}`, alone: (s) => `@${s} يحب نفسه` },
  '#كف': { category: 'slap', withTarget: (s, t) => `@${s} يعطي @${t} كفًا`, alone: (s) => `@${s} يعطي نفسه كفًا` },
  '#كسر': { category: 'bonk', withTarget: (s, t) => `@${s} يكسر عظام @${t}`, alone: (s) => `@${s} يكسر عظام نفسه` },
  '#تنمر': { category: 'bully', withTarget: (s, t) => `@${s} يتنمر على @${t}`, alone: (s) => `@${s} يتنمر على نفسه` },
  '#ضم': { category: 'cuddle', withTarget: (s, t) => `@${s} يضم @${t}`, alone: (s) => `@${s} يضم نفسه` },
};

function quotedContext(message) {
  const m = unwrapMessage(message.message);
  return (
    m?.extendedTextMessage?.contextInfo ||
    m?.imageMessage?.contextInfo ||
    m?.videoMessage?.contextInfo ||
    m?.documentMessage?.contextInfo ||
    m?.audioMessage?.contextInfo
  );
}

function getTargetJid(message) {
  const ctx = quotedContext(message);
  if (ctx?.mentionedJid?.length) return ctx.mentionedJid[0];
  if (ctx?.participant) return ctx.participant;
  return null;
}

const names = Object.keys(ACTIONS);

module.exports = {
  command: names[0],
  aliases: names.slice(1),
  handler: async (message, sock, reply, isGroup, body) => {
    const chatId = message.key.remoteJid;
    const senderId = (message.key.participant || chatId).replace(/:\d+@/, '@');
    const cmd = body.split(/\s+/, 1)[0].toLowerCase();
    const action = ACTIONS[cmd];
    if (!action) return;

    try {
      const res = await fetch(`https://api.waifu.pics/sfw/${action.category}`);
      const data = await res.json();
      const gifRes = await fetch(data.url);
      const gifBuffer = Buffer.from(await gifRes.arrayBuffer());
      const video = await gifBufferToVideoBuffer(gifBuffer);

      const senderNum = senderId.split('@')[0];
      const target = getTargetJid(message);
      const caption = target ? action.withTarget(senderNum, target.split('@')[0]) : action.alone(senderNum);
      const mentions = target ? [target, senderId] : [senderId];

      return sock.sendMessage(chatId, { video, gifPlayback: true, caption, mentions }, { quoted: message });
    } catch (e) {
      return reply('تعذّر إنشاء الملصق الآن، حاول مرة أخرى.');
    }
  },
};
