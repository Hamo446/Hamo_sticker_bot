const logger = require('../utils/logger');
const {
  getSetting, setSetting, allowGroup, removeGroup, STICKER_SECONDS, stickerSeconds,
} = require('../config/settings');

const OPTIONS = {
  '#group': {
    key: 'groups',
    on: 'تم، البوت يعمل الآن في المجموعات.',
    off: 'تم، البوت لم يعد يعمل في المجموعات. يمكنك أنت الاستمرار في استخدامه.',
    status: (on) => `البوت ${on ? 'يعمل' : 'لا يعمل'} في المجموعات.`,
    already: { on: 'البوت كان يعمل في المجموعات بالفعل.', off: 'البوت كان متوقفًا في المجموعات بالفعل.' },
  },
  '#privte': {
    key: 'private',
    on: 'تم، البوت يعمل الآن في المحادثات الخاصة.',
    off: 'تم، البوت لم يعد يعمل في المحادثات الخاصة. يمكنك أنت الاستمرار في استخدامه.',
    status: (on) => `البوت ${on ? 'يعمل' : 'لا يعمل'} في المحادثات الخاصة.`,
    already: { on: 'البوت كان يعمل في المحادثات الخاصة بالفعل.', off: 'البوت كان متوقفًا في المحادثات الخاصة بالفعل.' },
  },
  '#limit': {
    key: 'rateLimit',
    on: 'تم، حدّ الأوامر مفعّل.',
    off: 'تم، أزلت حدّ الأوامر. بقي فقط حدّ 10 أوامر كل 10 ثوانٍ لكل شخص، وهو يحمي الرقم. فعّله مرة أخرى بالأمر "#limit on".',
    status: (on) => `حدّ الأوامر ${on ? 'مفعّل' : 'معطّل'}.`,
    already: { on: 'حدّ الأوامر كان مفعّلًا بالفعل.', off: 'حدّ الأوامر كان معطّلًا بالفعل. فعّله بالأمر "#limit on".' },
  },
};

async function fetchGroups(sock) {
  const all = Object.values(await sock.groupFetchAllParticipating());
  return all
    .map((g) => ({ id: g.id, name: g.subject || 'بدون اسم' }))
    .sort((a, b) => a.name.localeCompare(b.name, 'es', { sensitivity: 'base' }) || a.id.localeCompare(b.id));
}

async function listGroups(sock, reply) {
  const groups = await fetchGroups(sock);
  if (!groups.length) return reply('البوت ليس في أي مجموعة.');
  const allowed = getSetting('allowedGroups');
  const lines = groups.map((g, i) => `${i + 1}. ${g.name}${allowed.includes(g.id) ? ' ✅' : ''}`);
  let footer = allowed.length
    ? '✅ = البوت يعمل هناك. استخدم "#allowed <الرقم>" أو "#notallowed <الرقم>".'
    : 'البوت يعمل في كل المجموعات. استخدم "#allowed <الرقم>" ليعمل فقط في المجموعات التي تختارها.';
  if (getSetting('groups') === false) footer = 'البوت الآن لا يعمل في أي مجموعة. استخدم "#group on" لتشغيله.';
  return reply(`المجموعات التي فيها البوت:\n${lines.join('\n')}\n\n${footer}`);
}

async function pickGroup(sock, reply, message, isGroup, arg, cmd) {
  if (!arg) {
    if (!isGroup) {
      await reply(`اكتب رقم المجموعة، مثلًا "${cmd} 1". استخدم "#listgroups" لعرض القائمة.`);
      return null;
    }
    const id = message.key.remoteJid;
    const found = (await fetchGroups(sock)).find((g) => g.id === id);
    return found || { id, name: 'هذه المجموعة' };
  }
  const n = Number(arg);
  const groups = await fetchGroups(sock);
  if (!Number.isInteger(n) || n < 1 || n > groups.length) {
    await reply('لا توجد مجموعة بهذا الرقم. استخدم "#listgroups" لعرض القائمة.');
    return null;
  }
  return groups[n - 1];
}

async function permit(sock, reply, message, isGroup, arg) {
  const group = await pickGroup(sock, reply, message, isGroup, arg, '#allowed');
  if (!group) return;
  const first = !getSetting('allowedGroups').length;
  if (!allowGroup(group.id)) return reply(`"${group.name}" مسموح بها بالفعل.`);
  return reply(first
    ? `تم، البوت الآن يعمل فقط في "${group.name}". ولن يعمل في بقية المجموعات.`
    : `تم، البوت يعمل أيضًا في "${group.name}".`);
}

async function remove(sock, reply, message, isGroup, arg) {
  const group = await pickGroup(sock, reply, message, isGroup, arg, '#notallowed');
  if (!group) return;
  if (!removeGroup(group.id)) return reply(`"${group.name}" لم تكن ضمن المجموعات المسموح بها.`);
  return reply(getSetting('allowedGroups').length
    ? `تم، البوت لم يعد يعمل في "${group.name}".`
    : `تم، أزلت "${group.name}". لم تعد هناك مجموعات مختارة، لذلك يعمل البوت في كل المجموعات.`);
}

const MAX_PACK_TEXT = 60;

const PACK_USAGE = 'الاستخدام: #pkg "name" "author"\nمثال: #pkg "ملصقاتي" "أحمد"\n'
  + 'لجعل اسم صانع الملصق هو المؤلف: #pkg "ملصقاتي" +n\n'
  + 'بدون مؤلف: #pkg "ملصقاتي"\n'
  + 'للعودة إلى القيم المعتادة: #pkg reset';

function setPack(reply, body) {
  const rest = body.trim().slice('#pkg'.length).trim();
  if (rest.toLowerCase() === 'reset') {
    setSetting('packName', null);
    setSetting('packAuthor', null);
    return reply('تم، ستعود الملصقات الجديدة إلى الحزمة والمؤلف المعتادين.');
  }
  const withCreator = rest.match(/^[“"]([^“”"]+)[”"]\s+\+n\s*$/i);
  if (withCreator) {
    const name = withCreator[1].trim();
    if (!name) return reply('لا يمكن ترك الاسم فارغًا.');
    if (name.length > MAX_PACK_TEXT) return reply(`يمكن أن يصل الاسم إلى ${MAX_PACK_TEXT} حرفًا.`);
    setSetting('packName', name);
    setSetting('packAuthor', null);
    return reply(`تم، ستصدر الملصقات الجديدة بـ:\nالحزمة: ${name}\nالمؤلف: اسم صانع الملصق`);
  }
  const onlyName = rest.match(/^[“"]([^“”"]+)[”"]\s*$/);
  if (onlyName) {
    const name = onlyName[1].trim();
    if (!name) return reply('لا يمكن ترك الاسم فارغًا.');
    if (name.length > MAX_PACK_TEXT) return reply(`يمكن أن يصل الاسم إلى ${MAX_PACK_TEXT} حرفًا.`);
    setSetting('packName', name);
    setSetting('packAuthor', '');
    return reply(`تم، ستصدر الملصقات الجديدة بـ:\nالحزمة: ${name}\nبدون مؤلف`);
  }
  const match = rest.match(/^[“"]([^“”"]+)[”"]\s+[“"]([^“”"]+)[”"]\s*$/);
  if (!match) return reply(PACK_USAGE);
  const [name, author] = [match[1].trim(), match[2].trim()];
  if (!name || !author) return reply('لا يمكن ترك الاسم والمؤلف فارغين.');
  if (name.length > MAX_PACK_TEXT || author.length > MAX_PACK_TEXT) {
    return reply(`يمكن أن يصل كل من الاسم والمؤلف إلى ${MAX_PACK_TEXT} حرفًا.`);
  }
  setSetting('packName', name);
  setSetting('packAuthor', author);
  return reply(`تم، ستصدر الملصقات الجديدة بـ:\nالحزمة: ${name}\nالمؤلف: ${author}`);
}

function durationStatus() {
  const own = stickerSeconds(true);
  const forAll = getSetting('longForAll') === true;
  return [
    '*مدة ملصقات الفيديو*',
    `• المالك: حتى ${own} ث`,
    `• المستخدمون: حتى ${stickerSeconds(false)} ث`,
    '',
    '*الأوامر*',
    `• #length <ثواني>: يغيّر مدة المالك (من ${STICKER_SECONDS.min} إلى ${STICKER_SECONDS.max})`,
    forAll
      ? `• #length all off: يعود المستخدمون إلى ${STICKER_SECONDS.member} ث`
      : `• #length all on: يصل المستخدمون أيضًا إلى ${own} ث`,
    '',
    'الملصقات الطويلة تصدر بجودة أقل حتى لا تتجاوز 1 MB.',
  ].join('\n');
}

function setDuration(reply, arg, arg2) {
  if (!arg) return reply(durationStatus());
  if (arg === 'all') {
    if (arg2 !== 'on' && arg2 !== 'off') return reply(durationStatus());
    const on = arg2 === 'on';
    if ((getSetting('longForAll') === true) === on) {
      return reply(on
        ? `كان بإمكان المستخدمين بالفعل صنع ملصقات حتى ${stickerSeconds(false)} ث، مثل المالك.`
        : `المستخدمون كانوا بالفعل على ${stickerSeconds(false)} ث.`);
    }
    setSetting('longForAll', on);
    return reply(on
      ? `تم. يستطيع المستخدمون الآن أيضًا صنع ملصقات فيديو حتى ${stickerSeconds(false)} ث.\n\nلإعادتهم إلى ${STICKER_SECONDS.member} ث: #length all off`
      : `تم. ستعود مدة ملصقات فيديو المستخدمين إلى ${stickerSeconds(false)} ث.\n\nلإعطائهم مدة المالك: #length all on`);
  }
  const n = /^\d+s?$/.test(arg) ? parseInt(arg, 10) : NaN;
  if (!(n >= STICKER_SECONDS.min && n <= STICKER_SECONDS.max)) {
    return reply(`اكتب رقمًا من ${STICKER_SECONDS.min} إلى ${STICKER_SECONDS.max}.\nمثال: #length 20`);
  }
  setSetting('stickerSeconds', n);
  return reply([
    'تم، غيّرت المدة:',
    `• المالك: حتى ${n} ث`,
    `• المستخدمون: حتى ${stickerSeconds(false)} ث`,
  ].join('\n'));
}

const handler = async (message, sock, reply, isGroup, body) => {
  if (body.trim().split(/\s+/, 1)[0].toLowerCase() === '#pkg') return setPack(reply, body);
  const [cmd, arg, arg2] = body.trim().toLowerCase().split(/\s+/);
  if (cmd === '#length') return setDuration(reply, arg, arg2);
  const groupCmd = { '#listgroups': listGroups, '#allowed': permit, '#notallowed': remove }[cmd];
  if (groupCmd) {
    try {
      return await groupCmd(sock, reply, message, isGroup, arg);
    } catch (e) {
      logger.error(`خطأ في ${cmd}: ${e?.stack || e}`);
      return reply('تعذّر عرض مجموعات البوت. حاول مرة أخرى.');
    }
  }
  const opt = OPTIONS[cmd];
  if (arg === 'on' || arg === 'off') {
    if ((getSetting(opt.key) !== false) === (arg === 'on')) return reply(opt.already[arg]);
    setSetting(opt.key, arg === 'on');
    return reply(opt[arg]);
  }
  return reply(`${opt.status(getSetting(opt.key) !== false)}\nاستخدم "${cmd} on" أو "${cmd} off".`);
};

module.exports = {
  command: '#group',
  aliases: ['#privte', '#limit', '#listgroups', '#allowed', '#notallowed', '#pkg', '#length'],
  ownerOnly: true,
  handler,
};
