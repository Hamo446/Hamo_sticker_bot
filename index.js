'use strict';

const fs = require('fs');
const path = require('path');
const pino = require('pino');
const qrcode = require('qrcode-terminal');
const logger = require('./utils/logger');
require('./utils/quietSignal').installQuietSignal();
const { getMessageContent, isDualUploadCopy } = require('./utils/common');
const { loadBaileys } = require('./utils/baileys');
const { checkRateLimit, rateLimitMessage, HEAVY_COMMANDS, STICKER_COMMANDS } = require('./utils/rateLimit');
const { isOwner, isOwnerMessage, addOwner, OWNERS } = require('./config/owner');
const { isChatAllowed, getSetting } = require('./config/settings');
const { findLink } = require('./utils/linkMedia');
const { installSoundStickerSupport, rememberSoundSticker } = require('./utils/soundSticker');
const { installSendLimiter } = require('./utils/sendLimiter');
const { installGroupCache, cachedGroupMetadata, getCachedGroupMetadata } = require('./utils/groupCache');
const { startTempCleaner } = require('./utils/tempCleaner');
const { installPendingProgress } = require('./utils/pendingProgress');
const { installFluentFfmpegQueue, runWithPriority } = require('./utils/ffmpegQueue');
installFluentFfmpegQueue();

const commands = new Map();
for (const name of [
  'stickers', 'toimg', 'tomp4', 'namesticker', 'recortar', 'owner', 'menu',
  'ping', 'quiz', 'tictactoe', 'fun', 'general', 'photo', 'photohd', 'anime', 'reactionpack',
]) {
  const plugin = require(`./plugins/${name}`);
  for (const c of [plugin.command, ...(plugin.aliases || [])]) commands.set(c, plugin);
}

const AUTH_DIR = path.join(__dirname, 'baileys_auth_info');
const QR_FILE = path.join(__dirname, 'qr.txt');
let pairingNumber = (process.env.PAIRING_NUMBER || '').replace(/\D/g, '');
let pairingAsked = !!pairingNumber;
let sessionReset = false;
let wasConnected = false;

function isLinked(creds) {
  return !!(creds.registered || creds.account);
}

function confirmWithEnter(rl) {
  return new Promise((resolve) => {
    const done = (ok) => {
      rl.off('line', onLine);
      rl.off('SIGINT', onCancel);
      resolve(ok);
    };
    const onLine = () => done(true);
    const onCancel = () => {
      rl.setPrompt('');
      rl.write(null, { ctrl: true, name: 'u' });
      done(false);
    };
    rl.on('line', onLine);
    rl.on('SIGINT', onCancel);
    rl.setPrompt('اضغط Enter للتأكيد أو Ctrl + C لكتابته مرة أخرى. ');
    rl.prompt();
  });
}

function askPairingNumber() {
  if (!process.stdin.isTTY) return Promise.resolve('');
  const readline = require('readline');
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const question = (q) => new Promise((resolve) => rl.question(q, (a) => resolve(String(a || '').trim())));
  const askMode = async () => {
    console.log('\nكيف تريد ربط البوت؟');
    console.log('1. بالرمز');
    console.log('2. برمز QR');
    const mode = await question('اكتب 1 أو 2: ');
    if (mode === '1' || mode === '2') return mode;
    console.log('خيار غير صالح.');
    return askMode();
  };
  const askNumber = async () => {
    console.log('\nاكتب رقم واتساب الخاص بالبوت متصلًا بدون مسافات ومع رمز الدولة.');
    console.log('مثال: 50212345678 أو +50212345678.');
    const num = (await question('الرقم: ')).replace(/\D/g, '');
    if (num.length >= 8 && num.length <= 15) return confirmNumber(num);
    console.log('رقم غير صالح. اكتبه متصلًا مع رمز الدولة، مثل 50212345678 أو +50212345678.');
    return askNumber();
  };
  const confirmNumber = async (num) => {
    console.log(`\nهل أنت متأكد أن +${num} هو الرقم الذي ستربطه؟`);
    console.log('إذا أخطأت، فلن يعمل الرمز وسيتعين عليك إغلاق البوت والبدء من جديد.');
    return (await confirmWithEnter(rl)) ? num : askNumber();
  };
  return askMode()
    .then((mode) => (mode === '1' ? askNumber() : ''))
    .finally(() => rl.close());
}

function askOwnerNumber() {
  if (!process.stdin.isTTY || OWNERS.length) return Promise.resolve();
  const readline = require('readline');
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  console.log('\nالآن اكتب رقمك الشخصي أنت، رقم مالك البوت. ليس للربط: بل لكي يتعرف عليك البوت وتتمكن من استخدام أوامر المالك.');
  console.log('بعد ذلك يظهر رمز QR أو رمز الربط.');
  console.log('اكتبه متصلًا بدون مسافات ومع رمز الدولة. مثال: 50212345678 أو +50212345678.');
  const ask = () => new Promise((resolve) => {
    rl.question('رقم المالك: ', (answer) => {
      const num = String(answer || '').replace(/\D/g, '');
      if (!num) return resolve(ask());
      if (num.length < 8 || num.length > 15) {
        console.log('رقم غير صالح. اكتبه متصلًا مع رمز الدولة، مثل 50212345678 أو +50212345678.');
        return resolve(ask());
      }
      resolve(confirm(num));
    });
  });
  const confirm = async (num) => {
    console.log(`\nهل أنت متأكد أن +${num} هو رقم واتساب الخاص بك؟`);
    console.log('إذا لم يكن رقمك، فلن يتعرف عليك البوت كمالك وسيتعين عليك الانتظار بين الأوامر مثل بقية المستخدمين.');
    console.log('بالإضافة إلى ذلك، الشخص الذي يملك هذا الرقم سيتمكن من استخدام البوت بدون حدود.');
    if (!(await confirmWithEnter(rl))) return ask();
    try {
      addOwner(num);
      console.log(`تم حفظ المالك: ${num}`);
    } catch (e) {
      console.log(`تعذّر حفظ المالك: ${e.message}`);
    }
  };
  return ask().finally(() => rl.close());
}

const STARTUP_GRACE_S = 120;
function newCommandSession() {
  return {
    sock: null,
    connected: false,
    waiting: null,
    handledIds: new Set(),
    oldestPendingTimestamp: Math.floor(Date.now() / 1000) - STARTUP_GRACE_S,
  };
}

let activeSession = newCommandSession();

async function withConnectedSocket(session, run) {
  while (session === activeSession && !session.connected) {
    if (!session.waiting) {
      let wake;
      const promise = new Promise(resolve => { wake = resolve; });
      session.waiting = { promise, wake };
    }
    await session.waiting.promise;
  }
  if (session === activeSession) return run(session.sock);
}

function wakeSession(session) {
  session.waiting?.wake();
  session.waiting = null;
}

let connectionInProgress = false;
let reconnectTimer = null;
let reconnectAttempts = 0;
let pairingRequested = false;

const sentIds = new Set();
function rememberSent(id) {
  if (!id) return;
  sentIds.add(id);
  if (sentIds.size > 500) sentIds.delete(sentIds.values().next().value);
}

function trackSentMessages(s) {
  const sendMessage = s.sendMessage.bind(s);
  s.sendMessage = async (jid, content, options) => {
    const sent = await sendMessage(jid, content, options);
    rememberSent(sent?.key?.id);
    return sent;
  };
  const relayMessage = s.relayMessage.bind(s);
  s.relayMessage = async (jid, msg, options) => {
    rememberSent(options?.messageId);
    const id = await relayMessage(jid, msg, options);
    rememberSent(id);
    return id;
  };
}

const COOLDOWN_RETRIES = 15;
const WAIT_REASONS = new Set(['cooldown', 'heavyCooldown']);

function limitId(key, senderId) {
  const phone = [key?.participantAlt, key?.remoteJidAlt, key?.senderPn, senderId]
    .find((jid) => typeof jid === 'string' && jid.endsWith('@s.whatsapp.net'));
  return (phone || senderId).replace(/:\d+@/, '@');
}

const MAX_LOGGED_TEXT = 100;

function describeCommand(message, body, isGroup, sourceSock) {
  let where = 'خاص';
  if (isGroup) {
    const meta = getCachedGroupMetadata(message.key.remoteJid, sourceSock);
    where = `"${meta?.subject || 'مجموعة'}"`;
  }
  const text = body.replace(/\s+/g, ' ').slice(0, MAX_LOGGED_TEXT);
  return `في ${where}: ${text}`;
}

async function handleMessage(message, session) {
  if (!message?.message) return;
  const fromMe = !!message.key.fromMe;
  if (fromMe && sentIds.has(message.key.id)) return;
  const chatId = message.key.remoteJid;
  if (!chatId || chatId === 'status@broadcast' || chatId.endsWith('@newsletter')) return;

  const body = getMessageContent(message);
  if (!body) return;
  const cmd = body.split(/\s+/, 1)[0].toLowerCase();
  const plugin = commands.get(cmd);
  if (!plugin || !firstTime(message.key, session.handledIds)) return;

  const isGroup = chatId.endsWith('@g.us');
  const senderId = (message.key.participant || chatId).replace(/:\d+@/, '@');
  const owner = fromMe || isOwnerMessage(message.key, senderId);
  const commandLog = describeCommand(message, body, isGroup, session.sock);
  if (!owner && (plugin.ownerOnly || !isChatAllowed(isGroup, chatId))) return logger.info(commandLog);

  const reply = async (txt) => {
    try {
      return await session.sock.sendMessage(chatId, { text: `*[bot]* ${txt}` }, { quoted: message });
    } catch (err) {
      logger.error(`خطأ في الرد: ${err.message}`);
    }
  };

  const checkLimit = () => checkRateLimit(limitId(message.key, senderId), {
    chatId,
    isGroup,
    heavy: HEAVY_COMMANDS.has(cmd) || (STICKER_COMMANDS.has(cmd) && !!findLink(body)),
    sticker: STICKER_COMMANDS.has(cmd),
    exempt: owner,
    full: getSetting('rateLimit') !== false,
  });
  let limit = checkLimit();
  for (let i = 0; i < COOLDOWN_RETRIES && limit.limited && WAIT_REASONS.has(limit.reason); i++) {
    await new Promise((r) => setTimeout(r, limit.remaining * 1000));
    if (session !== activeSession) return;
    limit = checkLimit();
  }
  if (limit.limited) {
    logger.info(commandLog);
    if (limit.notify) await reply(rateLimitMessage(limit));
    return;
  }

  if (plugin.logsCommand) message.commandLog = commandLog;
  else logger.info(commandLog);

  try {
    const run = () => withConnectedSocket(session, sock => plugin.handler(message, sock, reply, isGroup, body, owner));
    await (owner ? runWithPriority(run) : run());
  } catch (e) {
    logger.error(`خطأ أثناء تنفيذ ${cmd}: ${e?.stack || e}`);
  }
}

function isRecent(message, oldestPendingTimestamp) {
  const ts = message?.messageTimestamp;
  const t = Number(typeof ts?.toNumber === 'function' ? ts.toNumber() : ts);
  return t > 0 && t >= oldestPendingTimestamp;
}

const MAX_HANDLED_IDS = 1000;

function firstTime({ remoteJid, fromMe, id }, handledIds) {
  if (!id) return true;
  const key = `${remoteJid},${fromMe ? 1 : 0},${id}`;
  if (handledIds.has(key)) return false;
  handledIds.add(key);
  if (handledIds.size > MAX_HANDLED_IDS) handledIds.delete(handledIds.values().next().value);
  return true;
}

async function handleMessagesUpsert({ messages, type }, session) {
  for (const message of messages || []) rememberSoundSticker(message);
  if (type !== 'notify' && type !== 'append') return;
  for (const message of messages || []) {
    if (session !== activeSession) return;
    if (type === 'append' && !isRecent(message, session.oldestPendingTimestamp)) continue;
    try {
      if (!isDualUploadCopy(message)) await handleMessage(message, session);
    } catch (e) {
      logger.error(`خطأ أثناء معالجة الرسالة: ${e.message}`);
    }
  }
}

function scheduleReconnect() {
  if (reconnectTimer) return;
  const delay = Math.min(5000 * (2 ** reconnectAttempts), 5 * 60 * 1000);
  reconnectAttempts++;
  logger.info(`محاولة اتصال جديدة بعد ${Math.round(delay / 1000)} ثانية.`);
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    connectToWhatsApp();
  }, delay);
}

async function connectToWhatsApp() {
  if (connectionInProgress) return;
  connectionInProgress = true;

  try {
    const baileys = await loadBaileys();
    const {
      default: makeWASocket,
      useMultiFileAuthState,
      DisconnectReason,
      fetchLatestBaileysVersion,
      makeCacheableSignalKeyStore,
      Browsers,
      proto,
    } = baileys;
    installSoundStickerSupport(proto, logger);

    const baileysLogger = pino({ level: 'silent' });
    let { state, saveCreds } = await useMultiFileAuthState(AUTH_DIR);
    if (!isLinked(state.creds) && !sessionReset) {
      sessionReset = true;
      fs.rmSync(AUTH_DIR, { recursive: true, force: true });
      ({ state, saveCreds } = await useMultiFileAuthState(AUTH_DIR));
    }
    if (!isLinked(state.creds) && !pairingAsked) {
      pairingAsked = true;
      pairingNumber = await askPairingNumber();
      await askOwnerNumber();
    }
    let latest = null;
    if (typeof baileys.fetchLatestWaWebVersion === 'function') {
      try { latest = await baileys.fetchLatestWaWebVersion(); } catch { latest = null; }
    }
    if (!latest?.version || latest.isLatest === false) latest = await fetchLatestBaileysVersion();
    const { version } = latest;

    const currentSock = makeWASocket({
      version,
      browser: Browsers.ubuntu('Chrome'),
      logger: baileysLogger,
      auth: {
        creds: state.creds,
        keys: makeCacheableSignalKeyStore(state.keys, baileysLogger),
      },
      connectTimeoutMs: 60000,
      markOnlineOnConnect: false,
      syncFullHistory: false,
      getMessage: async () => undefined,
      cachedGroupMetadata: jid => cachedGroupMetadata(jid, currentSock),
    });
    const session = activeSession;
    installSendLimiter(currentSock, run => withConnectedSocket(session, run));
    trackSentMessages(currentSock);
    installGroupCache(currentSock);
    installPendingProgress(currentSock);
    session.sock = currentSock;

    if (process.env.BOT_DEBUG_RECEIVE === '1') {
      currentSock.ws.prependOnceListener('close', code => {
        logger.info(`إغلاق WebSocket الخاص بواتساب. الرمز: ${code ?? 'غير معروف'}.`);
      });
    }

    currentSock.ev.on('creds.update', saveCreds);

    if (!isLinked(state.creds) && !pairingRequested) {
      if (pairingNumber) {
        pairingRequested = true;
        setTimeout(async () => {
          try {
            const code = (await currentSock.requestPairingCode(pairingNumber)).match(/.{1,4}/g).join('-');
            console.log(`\nرمز الربط: ${code}`);
            console.log('في واتساب: الأجهزة المرتبطة > ربط جهاز > الربط برقم الهاتف.');
            console.log('بعد إدخال الرمز، عد إلى هنا ولا تغلق البوت حتى تظهر عبارة "البوت متصل".');
            console.log(`إذا قال واتساب إن الرمز غير صالح، فتأكد من أن الرقم +${pairingNumber} مكتوب بشكل صحيح.`);
            const startCmd = process.platform === 'win32' ? 'افتح iniciar.bat' : 'اكتب: bash start.sh';
            console.log(`إذا كان خاطئًا، أغلق البوت بـ Ctrl+C وأعد تشغيله لكتابته مرة أخرى (${startCmd}).`);
            logger.info(`رمز الربط: ${code}`);
          } catch (e) {
            pairingRequested = false;
            logger.error(`تعذّر طلب رمز الربط: ${e.message}`);
          }
        }, 3000);
      }
    }

    currentSock.ev.on('connection.update', ({ connection, lastDisconnect, qr }) => {
      if (currentSock !== activeSession.sock) return;
      if (qr && !pairingNumber) {
        qrcode.generate(qr, { small: true });
        try { fs.writeFileSync(QR_FILE, qr); } catch {}
        logger.info('رمز QR جديد جاهز للمسح (qr.txt).');
      }

      if (connection === 'close') {
        session.connected = false;
        const error = lastDisconnect?.error;
        const code = error?.output?.statusCode ?? error?.data?.reason ?? error?.statusCode;
        const loggedOut = code === DisconnectReason.loggedOut;
        logger.warn(`تم إغلاق الاتصال. الرمز: ${code}. التفاصيل: ${error?.message || 'بدون تفاصيل'}.`);
        if (code === 403) logger.error('الرمز 403: أوقف واتساب هذا الرقم.');
        if (loggedOut) {
          activeSession = newCommandSession();
          wakeSession(session);
          if (wasConnected) {
            logger.error('أغلق واتساب جلسة البوت. يجب ربطه مرة أخرى.');
          } else {
            logger.error('لم يكتمل الربط وأغلق واتساب الجلسة.');
            console.log('يحدث هذا عادةً إذا أُغلق البوت أثناء تحميل واتساب أو إذا انقطع الإنترنت. سنحاول مرة أخرى.');
            console.log('إذا تكرر الأمر، اربط برمز QR بمسحه من هاتف آخر أو من الكمبيوتر.');
          }
          try { fs.rmSync(AUTH_DIR, { recursive: true, force: true }); } catch {}
          sessionReset = true;
          wasConnected = false;
          pairingRequested = false;
          pairingAsked = !!process.env.PAIRING_NUMBER;
          if (!pairingAsked) pairingNumber = '';
          reconnectAttempts = 0;
          scheduleReconnect();
          return;
        }

        if (code === DisconnectReason.restartRequired) reconnectAttempts = 0;

        if (!isLinked(state.creds)) pairingRequested = false;
        scheduleReconnect();
        currentSock.ev.flush();
      }

      if (connection === 'open') {
        session.connected = true;
        wakeSession(session);
        wasConnected = true;
        reconnectAttempts = 0;
        if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null; }
        try { fs.unlinkSync(QR_FILE); } catch {}
        logger.info('البوت متصل');
        startTempCleaner();
      }
    });

    currentSock.ev.on('messages.upsert', (batch) => {
      if (currentSock !== activeSession.sock) return;
      if (process.env.BOT_DEBUG_RECEIVE === '1') {
        const pending = batch.messages.filter(m => m.messageStubType === proto.WebMessageInfo.StubType.CIPHERTEXT);
        logger.info(`استقبال ${batch.type}: ${batch.messages.length} رسائل، ${pending.length} إشعارات غير مفكوكة التشفير.`);
      }
      return handleMessagesUpsert(batch, session);
    });
  } catch (error) {
    logger.error(`تعذّر بدء الاتصال: ${error?.stack || error}`);
    scheduleReconnect();
  } finally {
    connectionInProgress = false;
  }
}

process.on('unhandledRejection', (r) => logger.error(`Unhandled Rejection: ${r?.stack || r}`));
process.on('uncaughtException', (e) => logger.error(`Uncaught Exception: ${e?.stack || e}`));

console.log('');
console.log('╔══════════════════════════════════════════╗');
console.log('║         Mohamed ahmed                    ║');
console.log('║             BOTSTICKERS                  ║');
console.log('║             النظام بدأ بنجاح             ║');
console.log('║        إذا وجدتم خطأً فبلّغوا عنه        ║')
console.log('║   01010352965                            ║');
console.log('║           تطوير Mohamed ahmed           ║');
console.log('╚══════════════════════════════════════════╝');
console.log('');
connectToWhatsApp();
