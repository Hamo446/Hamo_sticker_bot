function formatUptime(seconds) {
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  const parts = [];
  if (d) parts.push(`${d} يوم`);
  if (h) parts.push(`${h} ساعة`);
  if (m) parts.push(`${m} دقيقة`);
  parts.push(`${s} ثانية`);
  return parts.join(' ');
}

module.exports = {
  command: '#الحالة',
  aliases: ['#status', '#حالة_البوت'],
  handler: async (message, sock, reply) => {
    const text = [
      '*حالة البوت*',
      `مدة التشغيل: ${formatUptime(process.uptime())}`,
      `إصدار Node: ${process.version}`,
    ].join('\n');
    return reply(text);
  },
};
