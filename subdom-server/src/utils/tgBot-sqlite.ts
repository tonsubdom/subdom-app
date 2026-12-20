

// // Создаем и экспортируем экземпляр бота
// const telegramBotService = new TelegramBotService();
// export default telegramBotService;

// utils/tgBot-sqlite.ts
// import TelegramBot from 'node-telegram-bot-api';
// import dotenv from 'dotenv';
// import Database from 'better-sqlite3';

// // Загружаем переменные окружения
// dotenv.config();

// // Интерфейсы для типизации
// interface TelegramMessage {
//   chat: {
//     id: number;
//     type?: string;
//   };
//   text?: string;
//   reply_to_message?: {
//     from?: {
//       id: number;
//     };
//     message_id?: number;
//     text?: string;
//   };
// }

// interface TelegramCallbackQuery {
//   id: string;
//   data?: string;
//   message?: {
//     chat: {
//       id: number;
//       type?: string;  
//     };
//     message_id: number;
//   };
// }

// interface MessageContext {
//   domain: string;
//   userAddress: string;
//   isTestnet: boolean;
// }

// interface BotSubscription {
//   id: number;
//   chatId: string;
//   chatType: string;
//   subscriptionType: string;
//   isActive: number;
// }

// declare module 'node-telegram-bot-api' {
//   interface TelegramBot {
//     getMe(): Promise<{ id: number; username: string }>;
//   }
// }

// const API_PAYLOAD_URL = process.env.VITE_API_SC_PAYLOAD_URL || 'https://api.subdom.zone';

// // ==================== DEEPLINK UTILS ====================

// class DeeplinkUtils {
//   private static readonly BOT_USERNAME = 'subdom';

//   static generateTelegramDeeplink(route: string, params: Record<string, string> = {}): string {
//     let startappParam = route.replace(/^\/+/, '');

//     if (Object.keys(params).length > 0) {
//       const paramString = Object.entries(params)
//         .filter(([_, value]) => value)
//         .map(([key, value]) => `${key}_${value}`)
//         .join('_');

//       if (paramString) {
//         startappParam = `${startappParam}_${paramString}`;
//       }
//     }

//     const encodedParam = encodeURIComponent(startappParam);
//     return `https://t.me/${this.BOT_USERNAME}?startapp=${encodedParam}`;
//   }

//   static generateAddSubdomainLink(zoneName: string, subdomainName?: string): string {
//     const params: Record<string, string> = { zone: zoneName };
//     if (subdomainName) {
//       params.subdomain = subdomainName;
//     }
//     return this.generateTelegramDeeplink('/add-subdomain', params);
//   }

//   static generateMarketLink(): string {
//     return this.generateTelegramDeeplink('/market');
//   }

//   static generateAuctionLink(zoneName: string, subdomainName: string): string {
//     return this.generateTelegramDeeplink('/add-subdomain', {
//       zone: zoneName,
//       subdomain: subdomainName
//     });
//   }

//   static generateHomeLink(): string {
//     return this.generateTelegramDeeplink('/');
//   }

//   static parseStartappParam(startappParam: string): { route: string; params: Record<string, string> } {
//     const parts = startappParam.split('_');

//     if (parts.length === 0) {
//       return { route: '/', params: {} };
//     }

//     const firstPart = parts[0]!;
//     const route = firstPart.startsWith('/') ? firstPart : `/${firstPart}`;
//     const params: Record<string, string> = {};

//     for (let i = 1; i < parts.length; i += 2) {
//       if (i + 1 < parts.length) {
//         const key = parts[i];
//         const value = parts[i + 1];
//         if (key !== undefined && value !== undefined) {
//           params[key] = value;
//         }
//       }
//     }

//     return { route, params };
//   }

//   static formatDomainForUrl(domain: string): [string, string] {
//     if (!domain) return ['', ''];
//     const parts = domain.split('.');

//     if (parts.length >= 2) {
//       const subdomainName = parts[0] || '';
//       const zoneName = parts.slice(1).join('.') || '';
//       return [subdomainName, zoneName];
//     }

//     return ['', ''];
//   }

//   static generateLinkForNotification(type: 'bundle' | 'auction' | 'bid' | 'market', domain?: string): string {
//     switch (type) {
//       case 'bundle':
//         if (!domain) throw new Error('Domain is required for bundle notification');
//         const [_, zoneName] = this.formatDomainForUrl(domain);
//         if (!zoneName) throw new Error(`Invalid domain format: ${domain}`);
//         return this.generateAddSubdomainLink(zoneName);

//       case 'auction':
//       case 'bid':
//         if (!domain) throw new Error('Domain is required for auction/bid notification');
//         const [subdomainName, zoneName2] = this.formatDomainForUrl(domain);
//         if (!zoneName2 || !subdomainName) throw new Error(`Invalid domain format for auction: ${domain}`);
//         return this.generateAuctionLink(zoneName2, subdomainName);

//       case 'market':
//         return this.generateMarketLink();

//       default:
//         throw new Error(`Unknown notification type: ${type}`);
//     }
//   }
// }

// // ==================== TELEGRAM BOT SERVICE ====================

// class TelegramBotService {
//   private bot: TelegramBot | null = null;
//   private ownerId: string = process.env.TELEGRAM_OWNER_ID || '';
//   private groupId: string = process.env.TELEGRAM_GROUP_ID || '';
//   private replyContext = new Map<number, MessageContext>();
//   private messageContexts = new Map<string, MessageContext>();

//   // Базы данных
//   private testnetDb: Database.Database;
//   private mainnetDb: Database.Database;

//   private replyContextTimeouts = new Map<number, NodeJS.Timeout>();

//   // Кэш подписок (загружается из БД при старте)
//   private subscriptions: BotSubscription[] = [];

//   constructor() {
//     console.log('🔧 Инициализация Telegram Bot...');
//     console.log('📝 TELEGRAM_BOT_TOKEN:', process.env.TELEGRAM_BOT_TOKEN ? '✅ Установлен' : '❌ Отсутствует');
//     console.log('👤 TELEGRAM_OWNER_ID:', process.env.TELEGRAM_OWNER_ID ? '✅ Установлен' : '❌ Отсутствует');
//     console.log('👥 TELEGRAM_GROUP_ID:', process.env.TELEGRAM_GROUP_ID ? '✅ Установлен' : '❌ Отсутствует');

//     // Инициализируем базы данных
//     this.testnetDb = new Database('nft-domains.db');
//     this.mainnetDb = new Database('nft-domains-mainnet.db');

//     console.log(`💾 Базы данных инициализированы: testnet=${!!this.testnetDb}, mainnet=${!!this.mainnetDb}`);

//     this.testnetDb.pragma('journal_mode = WAL');
//     this.mainnetDb.pragma('journal_mode = WAL');

//     // Инициализируем таблицы чатов
//     this.initializeChatTables();

//     // Инициализируем таблицу подписок
//     this.initializeSubscriptionTable();

//     // Загружаем подписки из БД
//     this.loadSubscriptions();

//     this.initializeBot();
//   }

//   // ==================== ПОДПИСКИ (МУЛЬТИ-ЧАТ) ====================

//   private initializeSubscriptionTable(): void {
//     const dbs = [this.testnetDb, this.mainnetDb];
//     for (const db of dbs) {
//       const exists = db.prepare(
//         `SELECT name FROM sqlite_master WHERE type='table' AND name='bot_subscriptions'`
//       ).get();

//       if (!exists) {
//         db.exec(`
//           CREATE TABLE IF NOT EXISTS bot_subscriptions (
//             id INTEGER PRIMARY KEY AUTOINCREMENT,
//             chatId TEXT NOT NULL,
//             chatType TEXT NOT NULL DEFAULT 'private',
//             subscriptionType TEXT NOT NULL,
//             isActive INTEGER DEFAULT 1,
//             createdAt TEXT DEFAULT CURRENT_TIMESTAMP,
//             UNIQUE(chatId, subscriptionType)
//           );
//         `);
//         console.log('✅ Таблица bot_subscriptions создана');
//       }
//     }
//   }

//   private loadSubscriptions(): void {
//     const db = this.testnetDb;
//     const subs = db.prepare(`SELECT * FROM bot_subscriptions WHERE isActive = 1`).all() as BotSubscription[];
//     this.subscriptions = subs;
//     console.log(`📋 Загружено ${subs.length} активных подписок`);

//     // Восстанавливаем ownerId и groupId из подписок (если не заданы в env)
//     for (const s of subs) {
//       if (s.subscriptionType === 'owner' && !this.ownerId) {
//         this.ownerId = s.chatId;
//       }
//       if (s.subscriptionType === 'public' && !this.groupId) {
//         this.groupId = s.chatId;
//       }
//     }
//   }

//   private addSubscription(chatId: string, chatType: string, subscriptionType: string): void {
//     const db = this.testnetDb;
//     db.prepare(`
//       INSERT OR REPLACE INTO bot_subscriptions (chatId, chatType, subscriptionType, isActive)
//       VALUES (?, ?, ?, 1)
//     `).run(chatId, chatType, subscriptionType);

//     this.loadSubscriptions();
//   }

//   private removeSubscription(chatId: string): void {
//     const db = this.testnetDb;
//     db.prepare(`UPDATE bot_subscriptions SET isActive = 0 WHERE chatId = ?`).run(chatId);
//     this.loadSubscriptions();
//   }

//   // ==================== ИНИЦИАЛИЗАЦИЯ ТАБЛИЦ ЧАТОВ ====================

//   private initializeChatTables(): void {
//     const initializeDb = (db: Database.Database, dbName: string) => {
//       console.log(`💾 Инициализация таблиц в БД: ${dbName}`);

//       const chatsTableExists = db.prepare(
//         `SELECT name FROM sqlite_master WHERE type='table' AND name='chats'`
//       ).get();

//       const messagesTableExists = db.prepare(
//         `SELECT name FROM sqlite_master WHERE type='table' AND name='messages'`
//       ).get();

//       console.log(`💾 Таблица chats существует: ${!!chatsTableExists}`);
//       console.log(`💾 Таблица messages существует: ${!!messagesTableExists}`);

//       if (!chatsTableExists) {
//         db.exec(`
//           CREATE TABLE IF NOT EXISTS chats (
//             id INTEGER PRIMARY KEY AUTOINCREMENT,
//             domain TEXT NOT NULL,
//             userAddress TEXT NOT NULL,
//             status TEXT DEFAULT 'active',
//             createdAt TEXT DEFAULT CURRENT_TIMESTAMP,
//             updatedAt TEXT DEFAULT CURRENT_TIMESTAMP,
//             UNIQUE(domain, userAddress)
//           );
//         `);
//         console.log('✅ Таблица chats создана');
//       }

//       if (!messagesTableExists) {
//         db.exec(`
//           CREATE TABLE IF NOT EXISTS messages (
//             id TEXT PRIMARY KEY,
//             chatId INTEGER NOT NULL,
//             sender TEXT NOT NULL,
//             text TEXT NOT NULL,
//             timestamp TEXT DEFAULT CURRENT_TIMESTAMP,
//             FOREIGN KEY (chatId) REFERENCES chats(id)
//           );
//         `);
//         console.log('✅ Таблица messages создана');
//       }
//     };

//     initializeDb(this.testnetDb, 'testnet');
//     initializeDb(this.mainnetDb, 'mainnet');
//   }

//   // ==================== ВСПОМОГАТЕЛЬНЫЕ МЕТОДЫ ====================

//   private getDatabase(isTestnet: boolean): Database.Database {
//     return isTestnet ? this.testnetDb : this.mainnetDb;
//   }

//   private generateMessageId(domain: string, userAddress: string): string {
//     const combined = `${domain}_${userAddress}`;
//     let hash = 0;
//     for (let i = 0; i < combined.length; i++) {
//       hash = ((hash << 5) - hash) + combined.charCodeAt(i);
//       hash = hash & hash;
//     }
//     return Math.abs(hash).toString(36).substring(0, 8);
//   }

//   private isBotAvailable(): boolean {
//     return !!(this.bot && this.ownerId);
//   }

//   private isGroupAvailable(): boolean {
//     return !!(this.bot && this.subscriptions.some(s => s.subscriptionType === 'public' && s.isActive));
//   }

//   private formatNetwork(isTestnet: boolean): string {
//     return isTestnet ? '🔬 <b>Сеть:</b> Testnet' : '🌐 <b>Сеть:</b> Mainnet';
//   }

//   private getTonviewerUrl(isTestnet: boolean): string {
//     return isTestnet ? 'https://testnet.tonviewer.com' : 'https://tonviewer.com';
//   }

//   private formatTonviewerLink(address: string, isTestnet: boolean): string {
//     const base = this.getTonviewerUrl(isTestnet);
//     return `<a href="${base}/${address}">${address.slice(0, 6)}...${address.slice(-4)}</a>`;
//   }

//   private formatDomainForUrl(domain: string): string[] {
//     if (!domain) return [];
//     const parts = domain.split('.');
//     return parts;
//   }

//   /**
//    * Определяет URL картинки для уведомления.
//    * - Для SBT-зоны (имя из 2 частей, proxy=0): /api/v1/sbt-subdomain/metadata/ton/{zoneName}.png
//    * - Для Proxy-зоны (имя из 2 частей, proxy=1): /api/v1/proxy/metadata/ton/{zoneName}.png
//    * - Для SBT-субдомена (имя из 3+ частей, proxy=0): /api/v1/sbt-subdomain/metadata/ton/{zoneName}/{subName}.png
//    * - Для Proxy-субдомена (имя из 3+ частей, proxy=1): /api/v1/subdomain/metadata/ton/{zoneName}/{subName}.png
//    */
//   // private getNotificationImageUrl(name: string, isProxy: boolean): string | null {
//   //   const parts = name.split('.');
//   //   const isZone = parts.length === 2;

//   //   if (isZone) {
//   //     if (isProxy) {
//   //       return `${API_PAYLOAD_URL}/api/v1/proxy/metadata/ton/${name}.png`;
//   //     } else {
//   //       return `${API_PAYLOAD_URL}/api/v1/sbt-subdomain/metadata/ton/${name}.png`;
//   //     }
//   //   }

//   //   const subName = parts[0];
//   //   const zoneName = parts.slice(1).join('.');

//   //   if (isProxy) {
//   //     return `${API_PAYLOAD_URL}/api/v1/subdomain/metadata/ton/${zoneName}/${subName}.png`;
//   //   } else {
//   //     return `${API_PAYLOAD_URL}/api/v1/sbt-subdomain/metadata/ton/${zoneName}/${subName}.png`;
//   //   }
//   // }

//   private getNotificationImageUrl(name: string, isProxy: boolean): string | null {
//   const parts = name.split('.');
//   const isZone = parts.length === 2;

//   if (isZone) {
//     // Для зоны: убираем .ton из имени, т.к. /ton/ в пути уже это обозначает
//     const zoneNameWithoutTld = parts[0]!; // "pension" из "pension.ton"
//     if (isProxy) {
//       return `${API_PAYLOAD_URL}/api/v1/proxy/metadata/ton/${zoneNameWithoutTld}.png`;
//     } else {
//       return `${API_PAYLOAD_URL}/api/v1/sbt-subdomain/metadata/ton/${zoneNameWithoutTld}.png`;
//     }
//   }

//   // Для субдомена (3+ частей): sub.zone.ton
//   const subName = parts[0];                        // "mysub"
//   const zoneName = parts.slice(1, -1).join('.');   // "zone" (без .ton!)
//   // Если zoneName пустой (sub.ton), берём subName как зону
//   const effectiveZone = zoneName || parts[0]!;

//   if (isProxy) {
//     return `${API_PAYLOAD_URL}/api/v1/subdomain/metadata/ton/${effectiveZone}/${subName}.png`;
//   } else {
//     return `${API_PAYLOAD_URL}/api/v1/sbt-subdomain/metadata/ton/${effectiveZone}/${subName}.png`;
//   }
// }


//   /**
//    * Отправляет фото с подписью. Если фото не грузится — fallback на текст.
//    */
//   // private async sendPhotoWithCaption(
//   //   chatId: string,
//   //   photoUrl: string,
//   //   caption: string,
//   //   inlineKeyboard?: any
//   // ): Promise<void> {
//   //   try {
//   //     await this.bot!.sendPhoto(chatId, photoUrl, {
//   //       caption,
//   //       parse_mode: 'HTML',
//   //       ...(inlineKeyboard ? { reply_markup: { inline_keyboard: inlineKeyboard } } : {})
//   //     });
//   //   } catch (e) {
//   //     console.warn(`⚠️ Не удалось отправить фото (${photoUrl}), fallback на текст`);
//   //     await this.bot!.sendMessage(chatId, caption, {
//   //       parse_mode: 'HTML',
//   //       ...(inlineKeyboard ? { reply_markup: { inline_keyboard: inlineKeyboard } } : {})
//   //     });
//   //   }
//   // }

//   private async sendPhotoWithCaption(
//   chatId: string,
//   photoUrl: string,
//   caption: string,
//   inlineKeyboard?: any
// ): Promise<void> {
//   try {
//     await (this.bot! as any).sendPhoto(chatId, photoUrl, {
//       caption,
//       parse_mode: 'HTML',
//       ...(inlineKeyboard ? { reply_markup: { inline_keyboard: inlineKeyboard } } : {})
//     });
//   } catch (e) {
//     console.warn(`⚠️ Не удалось отправить фото (${photoUrl}), fallback на текст`);
//     await this.bot!.sendMessage(chatId, caption, {
//       parse_mode: 'HTML',
//       ...(inlineKeyboard ? { reply_markup: { inline_keyboard: inlineKeyboard } } : {})
//     });
//   }
// }


//   // ==================== ИНИЦИАЛИЗАЦИЯ БОТА ====================

//   private initializeBot(): void {
//     const token = process.env.TELEGRAM_BOT_TOKEN;

//     if (!token) {
//       console.warn('⚠️ TELEGRAM_BOT_TOKEN не установлен. Telegram бот отключен.');
//       return;
//     }

//     try {
//       this.bot = new TelegramBot(token, {
//         polling: true
//       });

//       this.setupHandlers();
//       console.log('✅ Telegram Bot инициализирован и запущен');

//       this.sendTestNotification();
//     } catch (error) {
//       console.error('❌ Ошибка инициализации Telegram бота:', error);
//     }
//   }

//   private async sendTestNotification(): Promise<void> {
//     if (!this.isBotAvailable()) return;

//     try {
//       await this.bot!.sendMessage(
//         this.ownerId,
//         `🤖 <b>Бот поддержки Subdom (TON DNS Subdomains) запущен!</b>\n\nСтатус: <b>✅ Активен</b>\nВремя: ${new Date().toLocaleString('ru-RU')}\nБазы данных: ✅ Testnet, ✅ Mainnet\nПодписок: ${this.subscriptions.length}`,
//         { parse_mode: 'HTML' }
//       );
//       console.log('✅ Тестовое уведомление отправлено');
//     } catch (error: unknown) {
//       if (error instanceof Error && 'response' in error) {
//         const axiosError = error as { response: { data: any; status: number } };
//         console.error(axiosError.response.data);
//       } else if (error instanceof Error) {
//         console.error(error.message);
//       } else {
//         console.error('Unknown error:', error);
//       }
//     }
//   }

//   // ==================== ОБРАБОТЧИКИ КОМАНД ====================

//   private setupHandlers(): void {
//     if (!this.bot) return;

//     // Отладка всех сообщений
//     this.bot.on('message', (msg: TelegramMessage) => {
//       console.log(`📨 [DEBUG] Сообщение получено: chatId=${msg.chat.id}, text=${msg.text?.substring(0, 50)}`);
//     });

//     // /start — с меню команд и инструкцией по подписке
// //     this.bot.onText(/\/start/, (msg: TelegramMessage) => {
// //       const chatId = msg.chat.id;
// //       const isSubscribed = this.subscriptions.some(s => s.chatId === chatId.toString() && s.isActive);

// //       const startMessage = `
// // 🤖 <b>Subdom Bot — TON DNS Subdomains</b>

// // Этот бот отправляет уведомления о:
// // • Новых Proxy-зонах и SBT-зонах
// // • Сминченных субдоменах
// // • Аукционах и ставках
// // • Новых пользователях
// // • Сообщениях от клиентов (для техподдержки)

// // <b>📋 Доступные команды:</b>
// // /subscribe — подписаться на уведомления
// // /unsubscribe — отписаться
// // /status — статус подписки и системы
// // /network — информация о сетях

// // 📌 <b>Как подписаться:</b>
// // 1. Нажмите /subscribe или кнопку «✅ Подписаться» ниже
// // 2. Для владельца: бот сам определит вас как owner (если ваш ID совпадает с TELEGRAM_OWNER_ID)
// // 3. Для каналов: добавьте бота в канал, дайте права админа и нажмите /subscribe

// // 🔗 <b>Веб-приложение:</b> ${DeeplinkUtils.generateHomeLink()}

// // <b>Статус подписки:</b> ${isSubscribed ? '✅ Активна' : '❌ Не подписан'}
// //       `.trim();

// //       const inlineKeyboard = [
// //         [
// //           { text: '✅ Подписаться', callback_data: 'cmd_subscribe' },
// //           { text: '❌ Отписаться', callback_data: 'cmd_unsubscribe' }
// //         ],
// //         [
// //           { text: '📊 Статус', callback_data: 'cmd_status' },
// //           { text: '🌐 Сеть', callback_data: 'cmd_network' }
// //         ],
// //         [
// //           { text: '🔗 Открыть Subdom', url: DeeplinkUtils.generateHomeLink() }
// //         ]
// //       ];

// //       this.bot!.sendMessage(chatId, startMessage, {
// //         parse_mode: 'HTML',
// //         reply_markup: { inline_keyboard: inlineKeyboard }
// //       });
// //     });
// this.bot.onText(/\/start/, (msg: TelegramMessage) => {
//   const chatId = msg.chat.id;
//   const isSubscribed = this.subscriptions.some(s => s.chatId === chatId.toString() && s.isActive);

//   const startMessage = `
// 🤖 <b>Subdom Bot — TON DNS Subdomains</b>

// Этот бот отправляет уведомления о:
// • Новых Proxy-зонах и SBT-зонах
// • Сминченных субдоменах
// • Аукционах и ставках
// • Новых пользователях
// • Сообщениях от клиентов (для техподдержки)

// <b>📋 Доступные команды:</b>
// /subscribe — подписаться на уведомления
// /unsubscribe — отписаться
// /status — статус подписки и системы


// 📌 <b>Как подписаться:</b>
// Нажмите /subscribe или кнопку «✅ Подписаться» ниже

// 🔗 <b>Веб-приложение:</b> ${DeeplinkUtils.generateHomeLink()}

// <b>Статус подписки:</b> ${isSubscribed ? '✅ Активна' : '❌ Не подписан'}
//       `.trim();

//   const inlineKeyboard = [
//     [
//       { text: '🔗 Открыть Subdom', url: DeeplinkUtils.generateHomeLink() }
//     ],
//     [
//       { text: '🔌 Подключить к чату', callback_data: 'cmd_connect_chat' }
//     ],
//     [
//       { text: '✅ Подписаться', callback_data: 'cmd_subscribe' },
//       { text: '❌ Отписаться', callback_data: 'cmd_unsubscribe' }
//     ],
//     [
//       { text: '📊 Статус', callback_data: 'cmd_status' },
//     ],
    
//   ];

//   this.bot!.sendMessage(chatId, startMessage, {
//     parse_mode: 'HTML',
//     reply_markup: { inline_keyboard: inlineKeyboard }
//   });
// });


//     // /subscribe
//     this.bot.onText(/\/subscribe/, (msg: TelegramMessage) => {
//       const chatId = msg.chat.id.toString();
//       const chatType = (msg.chat as any).type || 'private';
//       const subType = chatId === this.ownerId ? 'owner' : 'public';
//       this.addSubscription(chatId, chatType, subType);
//       this.bot!.sendMessage(msg.chat.id, `✅ Вы подписаны на уведомления как <b>${subType}</b>.\n\nТеперь вы будете получать:\n• Уведомления о новых зонах\n• Уведомления о субдоменах\n• Уведомления об аукционах и ставках\n• Уведомления о новых пользователях`, { parse_mode: 'HTML' });
//     });

//     // /unsubscribe
//     this.bot.onText(/\/unsubscribe/, (msg: TelegramMessage) => {
//       this.removeSubscription(msg.chat.id.toString());
//       this.bot!.sendMessage(msg.chat.id, '❌ Вы отписались от уведомлений. Чтобы снова подписаться, используйте /subscribe');
//     });

//     // /statuss
//     this.bot.onText(/\/status/, (msg: TelegramMessage) => {
//       const chatId = msg.chat.id.toString();
//       const subs = this.subscriptions.filter(s => s.chatId === chatId);
//       const allSubs = this.subscriptions.map(s => `• <code>${s.chatId}</code> (${s.chatType}, ${s.subscriptionType})`).join('\n');

//       this.bot!.sendMessage(
//         msg.chat.id,
//         `📊 <b>Статус системы</b>\n\nБот: <b>✅ Активен</b>\nВладелец: <code>${this.ownerId || 'не установлен'}</code>\nВаш ID: <code>${chatId}</code>\nПодписан: ${subs.length > 0 ? '✅ Да' : '❌ Нет'}\n\n<b>Все активные подписки (${this.subscriptions.length}):</b>\n${allSubs || 'нет'}\n\nВремя: ${new Date().toLocaleString('ru-RU')}`,
//         { parse_mode: 'HTML' }
//       );
//     });


//     // callback_query — обрабатываем кнопки меню
//     this.bot.on('callback_query', async (callbackQuery: TelegramCallbackQuery) => {
//       try {
//         const data = callbackQuery.data;
//         const chatId = callbackQuery.message?.chat.id;
//         const messageId = callbackQuery.message?.message_id;

//         if (!data || !chatId || !messageId) return;

//         console.log(`📨 Callback получен: ${data}`);

//         // Кнопки меню
//         if (data === 'cmd_subscribe') {
//           const chatType = callbackQuery.message?.chat.type || 'private';
//           // const chatType = (callbackQuery.message?.chat as any)?.type || 'private';
//           const subType = chatId.toString() === this.ownerId ? 'owner' : 'public';
//           this.addSubscription(chatId.toString(), chatType, subType);
//           await this.bot!.sendMessage(chatId, `✅ Вы подписаны на уведомления как <b>${subType}</b>.\n\nТеперь вы будете получать:\n• Уведомления о новых зонах\n• Уведомления о субдоменах\n• Уведомления об аукционах и ставках\n• Уведомления о новых пользователях`, { parse_mode: 'HTML' });
//         } else if (data === 'cmd_unsubscribe') {
//           this.removeSubscription(chatId.toString());
//           await this.bot!.sendMessage(chatId, '❌ Вы отписались от уведомлений. Используйте /subscribe чтобы подписаться снова.');
//         } else if (data === 'cmd_status') {
//           const subs = this.subscriptions.filter(s => s.chatId === chatId.toString());
//           const allSubs = this.subscriptions.map(s => `• <code>${s.chatId}</code> (${s.chatType}, ${s.subscriptionType})`).join('\n');
//           await this.bot!.sendMessage(chatId, `📊 <b>Статус</b>\n\nВаш ID: <code>${chatId}</code>\nПодписан: ${subs.length > 0 ? '✅ Да' : '❌ Нет'}\n\n<b>Все подписки (${this.subscriptions.length}):</b>\n${allSubs || 'нет'}\n\nВремя: ${new Date().toLocaleString('ru-RU')}`, { parse_mode: 'HTML' });
//         } else if (data === 'cmd_connect_chat') {
//   const instructions = `
// 🔌 <b>Как подключить бота к чату/каналу</b>

// 1️⃣ <b>Добавьте бота в чат:</b>
//    • Откройте чат/канал → «Управление» → «Администраторы»
//    • Нажмите «Добавить администратора»
//    • Найдите @subdom

// 2️⃣ <b>Выдайте права:</b>
//    • ✅ Отправка сообщений
//    • ✅ Закрепление сообщений (опционально)

// 3️⃣ <b>Активируйте подписку:</b>
//    • В чате/канале напишите /subscribe
//    • Бот начнёт отправлять уведомления в этот чат

// 4️⃣ <b>Проверьте:</b>
//    • Команда /status покажет все активные подписки

// ⚠️ <b>Важно:</b> Бот должен быть администратором для отправки сообщений в чат/канал.
//   `.trim();
//   await this.bot!.sendMessage(chatId, instructions, { parse_mode: 'HTML' });
// }

        
//         else if (data.startsWith('reply_')) {
//           await this.handleReplyCallback(callbackQuery);
//         }

//         await this.bot!.answerCallbackQuery(callbackQuery.id);
//       } catch (error) {
//         console.error('❌ Ошибка при обработке callback:', error);
//       }
//     });

//     // Обработчик текстовых сообщений (для ответов техподдержки)
//     this.bot.on('message', async (msg: any) => {
//       try {
//         // Пропускаем команды — их обрабатывают onText-обработчики
//         if (msg.text && msg.text.startsWith('/')) return;

//         console.log(`📨 Получено сообщение в чате ${msg.chat.id}: ${msg.text?.substring(0, 50)}...`);

//         const context = this.replyContext.get(msg.chat.id);

//         if (context && msg.text) {
//           console.log(`✅ Найден активный контекст! Обрабатываем как ответ техподдержки...`);
//           await this.handleSupportReply(msg);
//         } else if (msg.reply_to_message && msg.text) {
//           console.log(`📨 Это ответ на сообщение ${msg.reply_to_message.message_id}`);
//           await this.handleSupportReply(msg);
//         } else {
//           console.log(`❌ Нет активного контекста и не ответ на сообщение`);

//           if (msg.chat.id.toString() === this.ownerId && msg.text) {
//             console.log(`ℹ️ Сообщение от владельца без контекста: ${msg.text}`);
//             if (this.bot) {
//               await this.bot.sendMessage(msg.chat.id,
//                 'ℹ️ Чтобы ответить клиенту, сначала нажмите кнопку "Ответить" под уведомлением о сообщении.'
//               );
//             }
//           }
//         }
//       } catch (error) {
//         console.error('❌ Ошибка при обработке сообщения:', error);
//       }
//     });

//     this.bot.on('polling_error', (error: Error) => {
//       if (error.message.includes('ESOCKETTIMEDOUT') || error.message.includes('ETIMEDOUT')) {
//         return;
//       }
//       console.error('❌ Ошибка Telegram polling:', error);
//     });
//   }

//   // ==================== ОБРАБОТКА REPLY / SUPPORT ====================

//   private async handleReplyCallback(callbackQuery: TelegramCallbackQuery): Promise<void> {
//     try {
//       const data = callbackQuery.data;
//       const chatId = callbackQuery.message?.chat.id;
//       const messageId = callbackQuery.message?.message_id;

//       if (!data || !chatId || !messageId) return;

//       if (data.startsWith('reply_')) {
//         await this.handleReplyCallbackData(data, chatId, messageId);
//       }

//       if (this.bot) {
//         await this.bot.answerCallbackQuery(callbackQuery.id);
//       }
//     } catch (error) {
//       console.error('❌ Ошибка при обработке callback:', error);
//     }
//   }

//   private async handleReplyCallbackData(data: string, chatId: number, messageId: number): Promise<void> {
//     const parts = data.split('_');
//     if (parts.length !== 2 || parts[0] !== 'reply') {
//       console.error('❌ Неверный формат callback_data:', data);
//       return;
//     }

//     const contextId = parts[1];
//     if (!contextId) {
//       console.error('❌ contextId не определен');
//       return;
//     }
//     const context = this.messageContexts.get(contextId);

//     if (!context) {
//       console.error('❌ Контекст не найден для ID:', contextId);
//       if (this.bot) {
//         await this.bot.sendMessage(chatId, '❌ Контекст сообщения устарел или не найден.', {
//           parse_mode: 'HTML'
//         });
//       }
//       return;
//     }

//     const { domain, userAddress, isTestnet } = context;

//     console.log(`💬 Обработка ответа для: ${domain} - ${userAddress} (${isTestnet ? 'testnet' : 'mainnet'})`);

//     this.replyContext.set(chatId, { domain, userAddress, isTestnet });

//     if (this.replyContextTimeouts.has(chatId)) {
//       clearTimeout(this.replyContextTimeouts.get(chatId)!);
//     }

//     const timeout = setTimeout(() => {
//       console.log(`⏰ Таймаут контекста для чата ${chatId}`);
//       this.replyContext.delete(chatId);
//       this.replyContextTimeouts.delete(chatId);
//       if (this.bot) {
//         this.bot.sendMessage(chatId, '⏰ Контекст ответа истек. Чтобы ответить клиенту, нажмите кнопку "Ответить" заново.');
//       }
//     }, 10 * 60 * 1000);

//     this.replyContextTimeouts.set(chatId, timeout);

//     const instruction = `
// ✍️ <b>ОТВЕТИТЬ КЛИЕНТУ</b>

// 🌐 Домен: <code>${domain}</code>
// 👤 Адрес: <code>${userAddress}</code>
// 🌐 Сеть: ${isTestnet ? 'Testnet' : 'Mainnet'}

// 📝 <b>Напишите ответ ниже этим сообщением:</b>
// (Просто ответьте на это сообщение текстом)
//   `.trim();

//     if (this.bot) {
//       await this.bot.sendMessage(chatId, instruction, {
//         parse_mode: 'HTML',
//         reply_to_message_id: messageId
//       });
//     }
//   }

//   private async handleSupportReply(msg: any): Promise<void> {
//     try {
//       const chatId = msg.chat.id;
//       const replyText = msg.text;

//       if (!replyText) {
//         if (this.bot) await this.bot.sendMessage(chatId, '❌ Сообщение не содержит текста');
//         return;
//       }

//       const context = this.replyContext.get(chatId);
//       if (!context) {
//         if (this.bot) {
//           await this.bot.sendMessage(chatId, '❌ Контекст ответа не найден. Используйте кнопку "Ответить" под уведомлением о сообщении.');
//         }
//         return;
//       }

//       const { domain, userAddress, isTestnet } = context;

//       const success = await this.saveOperatorReplyToDatabase(domain, userAddress, replyText, isTestnet);

//       if (success) {
//         if (this.bot) {
//           await this.bot.sendMessage(chatId, `
// ✅ <b>ОТВЕТ ОТПРАВЛЕН КЛИЕНТУ И СОХРАНЕН В БАЗУ</b>

// 🌐 Домен: <code>${domain}</code>
// 👤 Адрес: <code>${userAddress}</code>
// 🌐 Сеть: ${isTestnet ? 'Testnet' : 'Mainnet'}

// 💬 Ваш ответ:
// ${replyText}

// ⏰ Сохранено: ${new Date().toLocaleString('ru-RU')}
//         `.trim(), { parse_mode: 'HTML' });
//         }

//         this.replyContext.delete(chatId);
//         if (this.replyContextTimeouts.has(chatId)) {
//           clearTimeout(this.replyContextTimeouts.get(chatId)!);
//           this.replyContextTimeouts.delete(chatId);
//         }
//       } else {
//         if (this.bot) await this.bot.sendMessage(chatId, '❌ Ошибка при сохранении ответа в базу данных');
//       }

//     } catch (error) {
//       console.error('❌ Ошибка при обработке ответа техподдержки:', error);
//     }
//   }

//   // ==================== РАБОТА С БД (ЧАТЫ) ====================

//   private async saveOperatorReplyToDatabase(
//     domain: string, userAddress: string, replyText: string, isTestnet: boolean
//   ): Promise<boolean> {
//     try {
//       const db = this.getDatabase(isTestnet);
//       let chat = db.prepare('SELECT * FROM chats WHERE domain = ? AND userAddress = ?').get(domain, userAddress) as any;

//       if (!chat) {
//         const stmt = db.prepare(`INSERT INTO chats (domain, userAddress) VALUES (?, ?) RETURNING *`);
//         chat = stmt.get(domain, userAddress);
//       }

//       const messageId = Math.random().toString(36).substring(2, 15);
//       db.prepare('INSERT INTO messages (id, chatId, sender, text) VALUES (?, ?, ?, ?)').run(messageId, chat.id, 'operator', replyText);
//       db.prepare('UPDATE chats SET updatedAt = CURRENT_TIMESTAMP WHERE id = ?').run(chat.id);
//       return true;
//     } catch (error) {
//       console.error('❌ Ошибка при сохранении ответа оператора в БД:', error);
//       return false;
//     }
//   }

//   // ==================== УВЕДОМЛЕНИЯ ДЛЯ ВЛАДЕЛЬЦА ====================

//   async sendNewMessageNotification(domain: string, userAddress: string, messageText: string, isTestnet: boolean = true): Promise<void> {
//     if (!this.isBotAvailable()) return;

//     try {
//       const network = this.formatNetwork(isTestnet);
//       const messageId = this.generateMessageId(domain, userAddress);

//       this.messageContexts.set(messageId, { domain, userAddress, isTestnet });

//       if (this.messageContexts.size > 100) {
//         const keys = Array.from(this.messageContexts.keys());
//         for (let i = 0; i < 50; i++) {
//           const key = keys[i];
//           if (key) this.messageContexts.delete(key);
//         }
//       }

//       const message = `
// 📨 <b>НОВОЕ СООБЩЕНИЕ ОТ КЛИЕНТА</b>

// ${network}
// 🌐 Домен: <code>${domain}</code>
// 👤 Адрес: ${await this.formatTonviewerLink(userAddress, isTestnet)}

// 💬 Сообщение:
// ${messageText.substring(0, 500)}${messageText.length > 500 ? '...' : ''}
//       `.trim();

//       const inlineKeyboard = [[{ text: '↩️ Ответить', callback_data: `reply_${messageId}` }]];

//       await this.bot!.sendMessage(this.ownerId, message, {
//         parse_mode: 'HTML',
//         reply_markup: { inline_keyboard: inlineKeyboard }
//       });
//     } catch (error) {
//       console.error('❌ Ошибка при отправке уведомления в Telegram:', error);
//     }
//   }

//   async sendNewChatNotification(domain: string, userAddress: string, isTestnet: boolean = true): Promise<void> {
//     if (!this.isBotAvailable()) return;

//     try {
//       const network = this.formatNetwork(isTestnet);
//       const chatIdHash = this.generateMessageId(domain, userAddress);

//       this.messageContexts.set(`chat_${chatIdHash}`, { domain, userAddress, isTestnet });

//       const message = `
// 🔔 <b>НОВЫЙ ЧАТ!</b>

// ${network}
// 🌐 Домен: <code>${domain}</code>
// 👤 Адрес: ${await this.formatTonviewerLink(userAddress, isTestnet)}

// ⏰ Время создания: ${new Date().toLocaleString('ru-RU')}
//       `.trim();

//       const inlineKeyboard = [[{ text: '↩️ Ответить', callback_data: `reply_${chatIdHash}` }]];

//       await this.bot!.sendMessage(this.ownerId, message, {
//         parse_mode: 'HTML',
//         reply_markup: { inline_keyboard: inlineKeyboard }
//       });
//     } catch (error) {
//       console.error('❌ Ошибка при отправке уведомления в Telegram:', error);
//     }
//   }

//   // ==================== ОТПРАВКА В ГРУППУ (ВСЕМ PUBLIC-ПОДПИСЧИКАМ) ====================

//   private async sendGroupNotification(message: string, inlineKeyboard?: any, photoUrl?: string): Promise<boolean> {
//     const publicSubs = this.subscriptions.filter(s => s.subscriptionType === 'public' && s.isActive);

//     if (publicSubs.length === 0) {
//       console.warn('⚠️ Нет активных public-подписок. Пропускаем отправку.');
//       return false;
//     }

//     let sent = false;
//     for (const sub of publicSubs) {
//       try {
//         if (photoUrl) {
//           await this.sendPhotoWithCaption(sub.chatId, photoUrl, message, inlineKeyboard);
//         } else {
//           const options: any = { parse_mode: 'HTML' };
//           if (inlineKeyboard) options.reply_markup = { inline_keyboard: inlineKeyboard };
//           await this.bot!.sendMessage(sub.chatId, message, options);
//         }
//         sent = true;
//       } catch (e) {
//         console.error(`❌ Не удалось отправить в чат ${sub.chatId}`);
//       }
//     }
//     return sent;
//   }

//   // ==================== PUBLIC УВЕДОМЛЕНИЯ (С ТОНВЬЮВЕРОМ И КАРТИНКАМИ) ====================

//   // --- PROXY ЗОНА ---
//   async sendPublicProxyZoneCreatedNotification(name: string, address: string, owner: string, price: number, isTestnet: boolean = true): Promise<boolean> {
//     try {
//       const network = this.formatNetwork(isTestnet);
//       const message = `
// 🌐 <b>НОВАЯ PROXY ЗОНА СОЗДАНА!</b>

// ${network}
// 🏷️ Название: *.<code>${name}</code>
// 📍 Адрес домена: ${await this.formatTonviewerLink(address, isTestnet)}
// 👤 Владелец: ${await this.formatTonviewerLink(owner, isTestnet)}
// 💰 Цена: ${price} TON
// 🛡️ Тип: Proxy (для продажи)
// ⏰ Время создания: ${new Date().toLocaleString('ru-RU')}

// 💡 Теперь можно создавать субдомены в этой Proxy-зоне!
//       `.trim();

//       const miniAppLink = DeeplinkUtils.generateAddSubdomainLink(name, '');
//       const inlineKeyboard = [[{ text: '🔗 Создать субдомен', url: miniAppLink }]];
//       // const photoUrl = this.getNotificationImageUrl(name, true);
//       const photoUrl = this.getNotificationImageUrl(name, true) ?? undefined;

//       return await this.sendGroupNotification(message, inlineKeyboard, photoUrl);
//     } catch (error) {
//       console.error('❌ Ошибка при отправке публичного уведомления о Proxy зоне:', error);
//       return false;
//     }
//   }

//   // --- BUNDLE DEPLOYED ---
//   async sendPublicBundleDeployedNotification(domain: string, address: string, bundleAddress: string, isTestnet: boolean = true): Promise<boolean> {
//     try {
//       const network = this.formatNetwork(isTestnet);
//       const message = `
// 📦 <b>Создание PROXY-зоны завершено!</b>

// ${network}
// 🌐 Домен: <code>${domain}</code>
// 📍 Адрес коллекции: ${await this.formatTonviewerLink(bundleAddress, isTestnet)}
// 👤 Владелец: ${await this.formatTonviewerLink(address, isTestnet)}

// ⏰ Время развертывания: ${new Date().toLocaleString('ru-RU')}
// 💡 Теперь можно создавать субдомены в этой Proxy-зоне!
//       `.trim();

//       const miniAppLink = DeeplinkUtils.generateAddSubdomainLink(domain, '');
//       const inlineKeyboard = [[{ text: '🔗 Создать субдомен', url: miniAppLink }]];
//       // const photoUrl = this.getNotificationImageUrl(domain, true);
//       const photoUrl = this.getNotificationImageUrl(domain, true) ?? undefined;

//       return await this.sendGroupNotification(message, inlineKeyboard, photoUrl);
//     } catch (error) {
//       console.error('❌ Ошибка при отправке уведомления о Bundle:', error);
//       return false;
//     }
//   }

//   // --- SBT ЗОНА ---
//   async sendPublicSBTZoneCreatedNotification(name: string, address: string, owner: string, price: number, bundleAddress: string, currentID: number, isTestnet: boolean = true): Promise<boolean> {
//     try {
//       const network = this.formatNetwork(isTestnet);
//       const [subdomainName, zoneName] = DeeplinkUtils.formatDomainForUrl(name);

//       const message = `
// 🔒 <b>НОВАЯ SBT ЗОНА СОЗДАНА!</b>

// ${network}
// 🏷️ Название: <code>${name}</code>
// 📦 Адрес коллекции: ${await this.formatTonviewerLink(bundleAddress, isTestnet)}
// 📍 Адрес домена: ${await this.formatTonviewerLink(address, isTestnet)}
// 👤 Владелец: ${await this.formatTonviewerLink(owner, isTestnet)}
// 💰 Цена: ${price} TON
// 🎫 Тип: SBT (не для продажи)

// Это <code>${currentID + 1}</code> по счету зона на этом домене.
//       `.trim();

//       const miniAppLink = DeeplinkUtils.generateAddSubdomainLink(zoneName as string, subdomainName as string);
//       const inlineKeyboard = [[{ text: '💰 Сделать ставку', url: miniAppLink }]];
//       // const photoUrl = this.getNotificationImageUrl(name, false);
//       const photoUrl = this.getNotificationImageUrl(name, true) ?? undefined;

//       return await this.sendGroupNotification(message, inlineKeyboard, photoUrl);
//     } catch (error) {
//       console.error('❌ Ошибка при отправке публичного уведомления о SBT зоне:', error);
//       return false;
//     }
//   }

//   // --- ZONE STATUS CHANGED (только владельцу) ---
//   async sendZoneStatusChangedNotification(name: string, address: string, status: string, isTestnet: boolean = true): Promise<void> {
//     if (!this.isBotAvailable()) return;

//     try {
//       const network = this.formatNetwork(isTestnet);
//       const message = `
// 🔒 <b>SBT ЗОНА ПРЕКРАТИЛА АКТИВНОСТЬ!</b>

// ${network}
// 🏷️ Название: <code>${name}</code>
// 📍 Адрес: ${await this.formatTonviewerLink(address, isTestnet)}
// 🎫 Статус изменён на: <code>${status}</code>

// ⏰ Время завершения работы: ${new Date().toLocaleString('ru-RU')}
//       `.trim();

//       await this.bot!.sendMessage(this.ownerId, message, { parse_mode: 'HTML' });
//     } catch (error) {
//       console.error('❌ Ошибка при отправке уведомления о SBT зоне:', error);
//     }
//   }

//   // --- АУКЦИОН ---
//   async sendPublicAuctionStartedNotification(domain: string, address: string, price: number, isTestnet: boolean = true): Promise<boolean> {
//     try {
//       const network = this.formatNetwork(isTestnet);
//       const [subdomainName, zoneName] = DeeplinkUtils.formatDomainForUrl(domain);

//       const message = `
// ⚡ <b>НОВЫЙ АУКЦИОН!</b>

// ${network}
// 🌐 Домен: <code>${domain}</code>
// 👤 Адрес: ${await this.formatTonviewerLink(address, isTestnet)}
// 💰 Стартовая цена: ${price} TON
// 🎯 Тип: Proxy аукцион

// ⏰ Время старта: ${new Date().toLocaleString('ru-RU')}
// ⏰ Завершится через: 59 минут

// 🎯 Успейте сделать ставку!
//       `.trim();

//       const miniAppLink = DeeplinkUtils.generateAddSubdomainLink(zoneName as string, subdomainName as string);
//       const inlineKeyboard = [[{ text: '💰 Сделать ставку', url: miniAppLink }]];
//       // const photoUrl = this.getNotificationImageUrl(domain, true);
//       const photoUrl = this.getNotificationImageUrl(domain, true) ?? undefined;

//       return await this.sendGroupNotification(message, inlineKeyboard, photoUrl);
//     } catch (error) {
//       console.error('❌ Ошибка при отправке публичного уведомления об аукционе:', error);
//       return false;
//     }
//   }

//   // --- НОВАЯ СТАВКА ---
//   async sendPublicNewBidNotification(domain: string, bidder: string, amount: number, previousBidder: string, isTestnet: boolean = true): Promise<boolean> {
//     try {
//       const network = this.formatNetwork(isTestnet);
//       const [subdomainName, zoneName] = DeeplinkUtils.formatDomainForUrl(domain);
//       const previousBidderInfo = previousBidder
//         ? `\n👤 Предыдущий ставщик: ${await this.formatTonviewerLink(previousBidder, isTestnet)}`
//         : '';

//       const message = `
// 💰 <b>НОВАЯ СТАВКА НА АУКЦИОНЕ!</b>

// ${network}
// 🌐 Домен: <code>${domain}</code>
// 👤 Ставщик: ${await this.formatTonviewerLink(bidder, isTestnet)}
// 💵 Сумма: ${amount} TON${previousBidderInfo}
// 🎯 Тип: Proxy аукцион

// ⏰ Время ставки: ${new Date().toLocaleString('ru-RU')}
//       `.trim();

//       const miniAppLink = DeeplinkUtils.generateAddSubdomainLink(zoneName as string, subdomainName as string);
//       const inlineKeyboard = [[{ text: '💰 Сделать ставку', url: miniAppLink }]];
//       // const photoUrl = this.getNotificationImageUrl(domain, true);
//       const photoUrl = this.getNotificationImageUrl(domain, true) ?? undefined;

//       return await this.sendGroupNotification(message, inlineKeyboard, photoUrl);
//     } catch (error) {
//       console.error('❌ Ошибка при отправке публичного уведомления о ставке:', error);
//       return false;
//     }
//   }

//   // --- SBT СУБДОМЕН СМИНЧЕН ---
//   async sendPublicSBTSubdomainMintedNotification(domain: string, address: string, owner: string, price: number, isTestnet: boolean = true): Promise<boolean> {
//     try {
//       const network = this.formatNetwork(isTestnet);

//       const message = `
// 🎫 <b>НОВЫЙ SBT СУБДОМЕН СМИНЧЕН!</b>

// ${network}
// 🌐 Домен: <code>${domain}</code>
// 📍 Адрес: ${await this.formatTonviewerLink(address, isTestnet)}
// 👤 Владелец: ${await this.formatTonviewerLink(owner, isTestnet)}
// 💰 Цена: ${price} TON
// 🔒 Тип: SBT (не для продажи)
// ⏰ Время минта: ${new Date().toLocaleString('ru-RU')}

// 🎊 Поздравляем нового владельца!
//       `.trim();

//       // const photoUrl = this.getNotificationImageUrl(domain, false);
//       const photoUrl = this.getNotificationImageUrl(domain, true) ?? undefined;

//       return await this.sendGroupNotification(message, undefined, photoUrl);
//     } catch (error) {
//       console.error('❌ Ошибка при отправке публичного уведомления о SBT субдомене:', error);
//       return false;
//     }
//   }

//   // --- АУКЦИОН ЗАВЕРШЕН ---
//   async sendPublicAuctionEndedNotification(domain: string, winner: string, finalPrice: number, isTestnet: boolean = true): Promise<boolean> {
//     try {
//       const network = this.formatNetwork(isTestnet);

//       const message = `
// 🎉 <b>АУКЦИОН ЗАВЕРШЕН!</b>

// ${network}
// 🌐 Домен: <code>${domain}</code>
// 👑 Победитель: ${await this.formatTonviewerLink(winner, isTestnet)}
// 🏆 Финальная цена: ${finalPrice} TON

// ⏰ Время завершения: ${new Date().toLocaleString('ru-RU')}

// Поздравляем победителя! 🎊
//       `.trim();

//       const miniAppLink = DeeplinkUtils.generateMarketLink();
//       const inlineKeyboard = [[{ text: '💰 Посмотреть в маркете', url: miniAppLink }]];
//       // const photoUrl = this.getNotificationImageUrl(domain, true);
//       const photoUrl = this.getNotificationImageUrl(domain, true) ?? undefined;

//       return await this.sendGroupNotification(message, inlineKeyboard, photoUrl);
//     } catch (error) {
//       console.error('❌ Ошибка при отправке публичного уведомления о завершении аукциона:', error);
//       return false;
//     }
//   }

//   // --- НОВЫЙ ПОЛЬЗОВАТЕЛЬ ---
//   async sendPublicNewUserNotification(address: string, isTestnet: boolean = true): Promise<boolean> {
//     try {
//       const network = this.formatNetwork(isTestnet);

//       const message = `
// 👤 <b>НОВЫЙ ПОЛЬЗОВАТЕЛЬ ЗАРЕГИСТРИРОВАН!</b>

// ${network}
// 📍 Адрес: ${await this.formatTonviewerLink(address, isTestnet)}

// ⏰ Время регистрации: ${new Date().toLocaleString('ru-RU')}
//       `.trim();

//       return await this.sendGroupNotification(message);
//     } catch (error) {
//       console.error('❌ Ошибка при отправке публичного уведомления о пользователе:', error);
//       return false;
//     }
//   }

//   // ==================== СТАРЫЕ МЕТОДЫ (ВЛАДЕЛЕЦ + ГРУППА) ====================

//   async sendProxyZoneCreatedNotification(name: string, address: string, owner: string, price: number, isTestnet: boolean = true): Promise<void> {
//     if (!this.isBotAvailable()) return;

//     try {
//       const network = this.formatNetwork(isTestnet);
//       const message = `
// 🌐 <b>НОВАЯ PROXY ЗОНА СОЗДАНА!</b>

// ${network}
// 🏷️ Название: <code>${name}</code>
// 📍 Адрес: ${await this.formatTonviewerLink(address, isTestnet)}
// 👤 Владелец: ${await this.formatTonviewerLink(owner, isTestnet)}
// 💰 Цена: ${price} TON
// 🛡️ Тип: Proxy (для продажи)

// ⏰ Время создания: ${new Date().toLocaleString('ru-RU')}

// 💡 Теперь можно создавать субдомены в этой Proxy-зоне!
//       `.trim();

//       const miniAppLink = DeeplinkUtils.generateAddSubdomainLink(name, '');
//       const inlineKeyboard = [[{ text: '🔗 Создать субдомен', url: miniAppLink }]];

//       await this.bot!.sendMessage(this.ownerId, message, {
//         parse_mode: 'HTML',
//         reply_markup: { inline_keyboard: inlineKeyboard }
//       });

//       await this.sendPublicProxyZoneCreatedNotification(name, address, owner, price, isTestnet);
//     } catch (error) {
//       console.error('❌ Ошибка при отправке уведомления о Proxy зоне:', error);
//     }
//   }

//   async sendSBTZoneCreatedNotification(name: string, address: string, owner: string, price: number, bundleAddress: string, currentID: number, isTestnet: boolean = true): Promise<void> {
//     if (!this.isBotAvailable()) return;

//     try {
//       const network = this.formatNetwork(isTestnet);
//       const [subdomainName, zoneName] = DeeplinkUtils.formatDomainForUrl(name);

//       const message = `
// 🔒 <b>НОВАЯ SBT ЗОНА СОЗДАНА!</b>

// ${network}
// 🏷️ Название: <code>${name}</code>
// 📦 Адрес коллекции: ${await this.formatTonviewerLink(bundleAddress, isTestnet)}
// 📍 Адрес домена: ${await this.formatTonviewerLink(address, isTestnet)}
// 👤 Владелец: ${await this.formatTonviewerLink(owner, isTestnet)}
// 💰 Цена: ${price} TON
// 🎫 Тип: SBT (не для продажи)

// Это <code>${currentID + 1}</code> по счету зона на этом домене.

// ⏰ Время создания: ${new Date().toLocaleString('ru-RU')}
//       `.trim();

//       const inlineKeyboard = [[{ text: '🔗 Создать субдомен', url: 'https://subdom.zone/#/add-subdomain' }]];

//       await this.bot!.sendMessage(this.ownerId, message, {
//         parse_mode: 'HTML',
//         reply_markup: { inline_keyboard: inlineKeyboard }
//       });

//       await this.sendPublicSBTZoneCreatedNotification(name, address, owner, price, bundleAddress, currentID, isTestnet);
//     } catch (error) {
//       console.error('❌ Ошибка при отправке уведомления о SBT зоне:', error);
//     }
//   }

//   async sendAuctionStartedNotification(domain: string, address: string, price: number, isTestnet: boolean = true): Promise<void> {
//     if (!this.isBotAvailable()) return;

//     try {
//       const network = this.formatNetwork(isTestnet);
//       const [subdomainName, zoneName] = DeeplinkUtils.formatDomainForUrl(domain);

//       const message = `
// ⚡ <b>НОВЫЙ АУКЦИОН!</b>

// ${network}
// 🌐 Домен: <code>${domain}</code>
// 👤 Владелец: ${await this.formatTonviewerLink(address, isTestnet)}
// 💰 Стартовая цена: ${price} TON
// 🎯 Тип: Proxy аукцион

// ⏰ Время старта: ${new Date().toLocaleString('ru-RU')}
// ⏰ Завершится через: 59 минут

// 🎯 Успейте сделать ставку!
//       `.trim();

//       const miniAppLink = DeeplinkUtils.generateAddSubdomainLink(zoneName as string, subdomainName as string);
//       const inlineKeyboard = [[{ text: '💰 Сделать ставку', url: miniAppLink }]];

//       await this.bot!.sendMessage(this.ownerId, message, {
//         parse_mode: 'HTML',
//         reply_markup: { inline_keyboard: inlineKeyboard }
//       });

//       await this.sendPublicAuctionStartedNotification(domain, address, price, isTestnet);
//     } catch (error) {
//       console.error('❌ Ошибка при отправке уведомления о старте аукциона:', error);
//     }
//   }

//   async sendNewBidNotification(domain: string, bidder: string, amount: number, previousBidder: string, isTestnet: boolean = true): Promise<void> {
//     if (!this.isBotAvailable()) return;

//     try {
//       const network = this.formatNetwork(isTestnet);
//       const [subdomainName, zoneName] = DeeplinkUtils.formatDomainForUrl(domain);
//       const previousBidderInfo = previousBidder
//         ? `\n👤 Предыдущий ставщик: ${await this.formatTonviewerLink(previousBidder, isTestnet)}`
//         : '';

//       const message = `
// 💰 <b>НОВАЯ СТАВКА НА АУКЦИОНЕ!</b>

// ${network}
// 🌐 Домен: <code>${domain}</code>
// 👤 Ставщик: ${await this.formatTonviewerLink(bidder, isTestnet)}
// 💵 Сумма: ${amount} TON${previousBidderInfo}

// ⏰ Время ставки: ${new Date().toLocaleString('ru-RU')}
//       `.trim();

//       const miniAppLink = DeeplinkUtils.generateAddSubdomainLink(zoneName as string, subdomainName as string);
//       const inlineKeyboard = [[{ text: '💰 Сделать ставку', url: miniAppLink }]];

//       await this.bot!.sendMessage(this.ownerId, message, {
//         parse_mode: 'HTML',
//         reply_markup: { inline_keyboard: inlineKeyboard }
//       });

//       await this.sendPublicNewBidNotification(domain, bidder, amount, previousBidder, isTestnet);
//     } catch (error) {
//       console.error('❌ Ошибка при отправке уведомления о ставке:', error);
//     }
//   }

//   async sendSBTSubdomainMintedNotification(domain: string, address: string, owner: string, price: number, isTestnet: boolean = true): Promise<void> {
//     if (!this.isBotAvailable()) return;

//     try {
//       const network = this.formatNetwork(isTestnet);

//       const message = `
// 🎫 <b>НОВЫЙ SBT СУБДОМЕН СМИНЧЕН!</b>

// ${network}
// 🌐 Домен: <code>${domain}</code>
// 📍 Адрес: ${await this.formatTonviewerLink(address, isTestnet)}
// 👤 Владелец: ${await this.formatTonviewerLink(owner, isTestnet)}
// 💰 Цена: ${price} TON

// ⏰ Время минта: ${new Date().toLocaleString('ru-RU')}
//       `.trim();

//       await this.bot!.sendMessage(this.ownerId, message, { parse_mode: 'HTML' });

//       await this.sendPublicSBTSubdomainMintedNotification(domain, address, owner, price, isTestnet);
//     } catch (error) {
//       console.error('❌ Ошибка при отправке уведомления о SBT субдомене:', error);
//     }
//   }

//   async sendAuctionEndedNotification(domain: string, winner: string, finalPrice: number, isTestnet: boolean = true): Promise<void> {
//     if (!this.isBotAvailable()) return;

//     try {
//       const network = this.formatNetwork(isTestnet);

//       const message = `
// 🎉 <b>АУКЦИОН ЗАВЕРШЕН!</b>

// ${network}
// 🌐 Домен: <code>${domain}</code>
// 👑 Победитель: ${await this.formatTonviewerLink(winner, isTestnet)}
// 🏆 Финальная цена: ${finalPrice} TON

// ⏰ Время завершения: ${new Date().toLocaleString('ru-RU')}
//       `.trim();

//       const miniAppLink = DeeplinkUtils.generateMarketLink();
//       const inlineKeyboard = [[{ text: '💰 Посмотреть в маркете', url: miniAppLink }]];

//       await this.bot!.sendMessage(this.ownerId, message, {
//         parse_mode: 'HTML',
//         reply_markup: { inline_keyboard: inlineKeyboard }
//       });

//       await this.sendPublicAuctionEndedNotification(domain, winner, finalPrice, isTestnet);
//     } catch (error) {
//       console.error('❌ Ошибка при отправке уведомления о завершении аукциона:', error);
//     }
//   }

//   async sendNewUserNotification(address: string, isTestnet: boolean = true): Promise<void> {
//     if (!this.isBotAvailable()) return;

//     try {
//       const network = this.formatNetwork(isTestnet);

//       const message = `
// 👤 <b>НОВЫЙ ПОЛЬЗОВАТЕЛЬ ЗАРЕГИСТРИРОВАН!</b>

// ${network}
// 📍 Адрес: ${await this.formatTonviewerLink(address, isTestnet)}

// ⏰ Время регистрации: ${new Date().toLocaleString('ru-RU')}
//       `.trim();

//       await this.bot!.sendMessage(this.ownerId, message, { parse_mode: 'HTML' });

//       await this.sendPublicNewUserNotification(address, isTestnet);
//     } catch (error) {
//       console.error('❌ Ошибка при отправке уведомления о пользователе:', error);
//     }
//   }

//   // ==================== МЕТОДЫ ДЛЯ РАБОТЫ С ЧАТАМИ ====================

//   getChatHistory(domain: string, userAddress: string, isTestnet: boolean = true): any[] {
//     try {
//       const db = this.getDatabase(isTestnet);
//       const chat = db.prepare('SELECT * FROM chats WHERE domain = ? AND userAddress = ?').get(domain, userAddress) as any;
//       if (!chat) return [];
//       return db.prepare('SELECT * FROM messages WHERE chatId = ? ORDER BY timestamp ASC').all(chat.id) as any[];
//     } catch (error) {
//       console.error('❌ Ошибка при получении истории чата:', error);
//       return [];
//     }
//   }

//   saveUserMessage(domain: string, userAddress: string, messageText: string, isTestnet: boolean = true): boolean {
//     try {
//       const db = this.getDatabase(isTestnet);
//       let chat = db.prepare('SELECT * FROM chats WHERE domain = ? AND userAddress = ?').get(domain, userAddress) as any;

//       if (!chat) {
//         const stmt = db.prepare(`INSERT INTO chats (domain, userAddress) VALUES (?, ?) RETURNING *`);
//         chat = stmt.get(domain, userAddress);
//       }

//       const messageId = Math.random().toString(36).substring(2, 15);
//       db.prepare('INSERT INTO messages (id, chatId, sender, text) VALUES (?, ?, ?, ?)')
//         .run(messageId, chat.id, 'user', messageText);
//       db.prepare('UPDATE chats SET updatedAt = CURRENT_TIMESTAMP WHERE id = ?').run(chat.id);

//       return true;
//     } catch (error) {
//       console.error('❌ Ошибка при сохранении сообщения пользователя в БД:', error);
//       return false;
//     }
//   }

//   getActiveChats(isTestnet: boolean = true): any[] {
//     try {
//       const db = this.getDatabase(isTestnet);
//       return db.prepare(`
//         SELECT c.*,
//                (SELECT COUNT(*) FROM messages m WHERE m.chatId = c.id) as messageCount,
//                (SELECT MAX(timestamp) FROM messages m WHERE m.chatId = c.id) as lastMessageTime
//         FROM chats c
//         WHERE c.status = 'active'
//         ORDER BY c.updatedAt DESC
//       `).all() as any[];
//     } catch (error) {
//       console.error('❌ Ошибка при получении активных чатов:', error);
//       return [];
//     }
//   }

//   closeChat(domain: string, userAddress: string, isTestnet: boolean = true): boolean {
//     try {
//       const db = this.getDatabase(isTestnet);
//       const result = db.prepare(
//         'UPDATE chats SET status = "closed", updatedAt = CURRENT_TIMESTAMP WHERE domain = ? AND userAddress = ?'
//       ).run(domain, userAddress);
//       return result.changes > 0;
//     } catch (error) {
//       console.error('❌ Ошибка при закрытии чата:', error);
//       return false;
//     }
//   }

//   // ==================== УВЕДОМЛЕНИЯ О ПЛАТЕЖАХ ====================

//   async sendPaymentRecordedNotification(address: string, zoneType: string, length: number, isTestnet: boolean = true): Promise<void> {
//     if (!this.isBotAvailable()) return;

//     try {
//       const network = this.formatNetwork(isTestnet);
//       const zoneTypeText = zoneType === 'proxy' ? 'Proxy' : 'SBT';
//       const formattedLength = length === 9 ? '9+' : String(length);

//       const message = `
// 💰 <b>ОПЛАЧЕННАЯ ПОПЫТКА ДОБАВЛЕНА!</b>

// ${network}
// 👤 Адрес: ${await this.formatTonviewerLink(address, isTestnet)}
// 🏷️ Тип зоны: ${zoneTypeText}
// 📏 Длина: ${formattedLength} символов

// ⏰ Время: ${new Date().toLocaleString('ru-RU')}

// 💡 Пользователь оплатил создание ${zoneTypeText.toLowerCase()}-зоны длиной ${formattedLength} символов.
//       `.trim();

//       await this.bot!.sendMessage(this.ownerId, message, { parse_mode: 'HTML' });

//       await this.sendPublicPaymentRecordedNotification(address, zoneType, length, isTestnet);
//     } catch (error) {
//       console.error('❌ Ошибка при отправке уведомления об оплаченной попытке:', error);
//     }
//   }

//   async sendPublicPaymentRecordedNotification(address: string, zoneType: string, length: number, isTestnet: boolean = true): Promise<boolean> {
//     try {
//       const network = this.formatNetwork(isTestnet);
//       const zoneTypeText = zoneType === 'proxy' ? 'Proxy' : 'SBT';
//       const formattedLength = length === 9 ? '9+' : String(length);

//       const message = `
// 💰 <b>НОВАЯ ОПЛАЧЕННАЯ ПОПЫТКА!</b>

// ${network}
// 👤 Адрес: ${await this.formatTonviewerLink(address, isTestnet)}
// 🏷️ Тип зоны: ${zoneTypeText}
// 📏 Длина: ${formattedLength} символов

// ⏰ Время: ${new Date().toLocaleString('ru-RU')}

// 🎯 Пользователь оплатил создание ${zoneTypeText.toLowerCase()}-зоны!
//       `.trim();

//       return await this.sendGroupNotification(message);
//     } catch (error) {
//       console.error('❌ Ошибка при отправке публичного уведомления об оплаченной попытке:', error);
//       return false;
//     }
//   }

//   async sendPaymentConsumedNotification(address: string, zoneType: string, length: number, isTestnet: boolean = true): Promise<void> {
//     if (!this.isBotAvailable()) return;

//     try {
//       const network = this.formatNetwork(isTestnet);
//       const zoneTypeText = zoneType === 'proxy' ? 'Proxy' : 'SBT';
//       const formattedLength = length === 9 ? '9+' : String(length);

//       const message = `
// 💸 <b>ОПЛАЧЕННАЯ ПОПЫТКА ИСПОЛЬЗОВАНА!</b>

// ${network}
// 👤 Адрес: ${await this.formatTonviewerLink(address, isTestnet)}
// 🏷️ Тип зоны: ${zoneTypeText}
// 📏 Длина: ${formattedLength} символов

// ⏰ Время: ${new Date().toLocaleString('ru-RU')}

// ✅ Пользователь использовал оплаченную попытку для создания ${zoneTypeText.toLowerCase()}-зоны.
//       `.trim();

//       await this.bot!.sendMessage(this.ownerId, message, { parse_mode: 'HTML' });

//       await this.sendPublicPaymentConsumedNotification(address, zoneType, length, isTestnet);
//     } catch (error) {
//       console.error('❌ Ошибка при отправке уведомления об использовании оплаченной попытки:', error);
//     }
//   }

//   async sendPublicPaymentConsumedNotification(address: string, zoneType: string, length: number, isTestnet: boolean = true): Promise<boolean> {
//     try {
//       const network = this.formatNetwork(isTestnet);
//       const zoneTypeText = zoneType === 'proxy' ? 'Proxy' : 'SBT';

//       const message = `
// 💸 <b>ОПЛАЧЕННАЯ ПОПЫТКА ИСПОЛЬЗОВАНА!</b>

// ${network}
// 👤 Адрес: ${await this.formatTonviewerLink(address, isTestnet)}
// 🏷️ Тип зоны: ${zoneTypeText}
// 📏 Длина: ${length} символов

// ⏰ Время: ${new Date().toLocaleString('ru-RU')}

// ✅ Пользователь создал ${zoneTypeText.toLowerCase()}-зону используя оплаченную попытку!
//       `.trim();

//       return await this.sendGroupNotification(message);
//     } catch (error) {
//       console.error('❌ Ошибка при отправке публичного уведомления об использовании оплаченной попытки:', error);
//       return false;
//     }
//   }

//   async sendPaymentErrorNotification(address: string, zoneType: string, length: number, errorMessage: string, isTestnet: boolean = true): Promise<void> {
//     if (!this.isBotAvailable()) return;

//     try {
//       const network = this.formatNetwork(isTestnet);
//       const zoneTypeText = zoneType === 'proxy' ? 'Proxy' : 'SBT';

//       const message = `
// ❌ <b>ОШИБКА ПРИ ОПЛАТЕ ПОПЫТКИ!</b>

// ${network}
// 👤 Адрес: ${await this.formatTonviewerLink(address, isTestnet)}
// 🏷️ Тип зоны: ${zoneTypeText}
// 📏 Длина: ${length} символов

// ⚠️ Ошибка: ${errorMessage}

// ⏰ Время: ${new Date().toLocaleString('ru-RU')}
//       `.trim();

//       await this.bot!.sendMessage(this.ownerId, message, { parse_mode: 'HTML' });
//     } catch (error) {
//       console.error('❌ Ошибка при отправке уведомления об ошибке оплаты:', error);
//     }
//   }

//   // ==================== СТАТИСТИКА ====================

//   getChatStats(isTestnet: boolean = true): any {
//     try {
//       const db = this.getDatabase(isTestnet);
//       return db.prepare(`
//         SELECT
//           COUNT(*) as totalChats,
//           SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) as activeChats,
//           SUM(CASE WHEN status = 'closed' THEN 1 ELSE 0 END) as closedChats,
//           (SELECT COUNT(*) FROM messages) as totalMessages,
//           (SELECT COUNT(*) FROM messages WHERE sender = 'user') as userMessages,
//           (SELECT COUNT(*) FROM messages WHERE sender = 'operator') as operatorMessages
//         FROM chats
//       `).get() as any;
//     } catch (error) {
//       console.error('❌ Ошибка при получении статистики чатов:', error);
//       return { totalChats: 0, activeChats: 0, closedChats: 0, totalMessages: 0, userMessages: 0, operatorMessages: 0 };
//     }
//   }
// }

// // Создаем и экспортируем экземпляр бота
// const telegramBotService = new TelegramBotService();
// export default telegramBotService;

// utils/tgBot-sqlite.ts
import TelegramBot from 'node-telegram-bot-api';
import dotenv from 'dotenv';
import Database from 'better-sqlite3';
import { Address } from '@ton/core';
import { fetchAllOwnerDnsText, fetchSiteAndStorageRecords, resolveDomainNftAddress } from '../services/dnsTextReader';
import { getAllSecurityStats, categorizeJail } from './fail2banStats';

// Загружаем переменные окружения
dotenv.config();


// Интерфейсы для типизации
interface TelegramMessage {
  chat: {
    id: number;
    type?: string;
  };
  text?: string;
  reply_to_message?: {
    from?: {
      id: number;
    };
    message_id?: number;
    text?: string;
  };
}

interface TelegramCallbackQuery {
  id: string;
  data?: string;
  from?: { id: number };
  message?: {
    chat: {
      id: number;
      type?: string;
    };
    message_id: number;
    photo?: unknown[];
  };
}

interface DomainChatContext {
  domain: string;
  userAddress: string;
  isTestnet: boolean;
}

// /report_bug — обратная связь напрямую в бота, без привязки к домену/
// адресу (в отличие от сообщений из чата на сайте, DomainChatContext) —
// ответ администратора уходит обратно raw Telegram-сообщением по chatId
// репортера, а не пишется в БД chats/messages.
interface BugReportContext {
  bugReportChatId: number;
  bugReportUsername: string;
}

type MessageContext = DomainChatContext | BugReportContext;

function isBugReportContext(context: MessageContext): context is BugReportContext {
  return 'bugReportChatId' in context;
}

interface BotSubscription {
  id: number;
  chatId: string;
  chatType: string;
  subscriptionType: string;
  isActive: number;
  lang: string;
}

// declare module 'node-telegram-bot-api' {
//   interface TelegramBot {
//     getMe(): Promise<{ id: number; username: string }>;
//   }
// }

declare module 'node-telegram-bot-api' {
  interface TelegramBot {
    getMe(): Promise<{ id: number; username: string }>;
    setMyCommands(commands: Array<{ command: string; description: string }>, opts?: { language_code?: string }): Promise<boolean>;
    setChatMenuButton(opts: { menu_button: { type: 'web_app'; text: string; web_app: { url: string } } }): Promise<boolean>;
  }
}

// const API_PAYLOAD_URL = process.env.VITE_API_SC_PAYLOAD_URL || 'https://api.subdom.zone';

// ==================== ПЕРЕВОДЫ (i18n) ====================

const LANG = {
  ru: {
    // /start
    startTitle: '🤖 <b>Subdom Bot — TON DNS Subdomains</b>',
    startDesc: `Этот бот отправляет уведомления о:
• Новых Proxy-зонах и SBT-зонах
• Сминченных субдоменах
• Аукционах и ставках
• Новых пользователях
• Сообщениях от клиентов (для техподдержки)`,
    startCommands: `<b>📋 Доступные команды:</b>
/help — список всех команд с пояснениями
/subscribe — подписаться на уведомления
/unsubscribe — отписаться
/status — статус подписки и системы
/stats — статистика платформы
/report_bug — сообщить о баге / оставить отзыв`,
    startHowTo: '📌 <b>Как подписаться:</b>\nНажмите /subscribe или кнопку «✅ Подписаться» ниже',
    startWebApp: '<b>Веб-приложение:</b>',
    startSubStatus: '<b>Статус подписки:</b>',
    active: '✅ Активна',
    inactive: '❌ Не подписан',

    // Промо-акция "зарегайся и получи SBT-зону бесплатно" — см.
    // server-sqlite.ts POST /api/users (случайная длина 4-9 новому юзеру).
    promoBanner: '🎁 <b>Действует акция!</b> При регистрации аккаунта (подключении кошелька) дарим одну бесплатную попытку создать SBT-зону случайной длины.',

    // Кнопки меню
    btnSubscribe: '✅ Подписаться',
    btnUnsubscribe: '❌ Отписаться',
    btnStatus: '📊 Статус',
    btnLang: '🇷🇺 RU',
    btnConnectChat: '🔌 Подключить к чату',
    btnOpenSubdom: '🔗 Открыть Subdom',
    btnRegisterPromo: '🎁 Зарегать аккаунт',
    btnLearnToo: '🎓 Обучиться',
    btnShareTorrent: '📥 Поделиться',
    torrentShareReady: '📥 Файл готов к раздаче — перешлите это сообщение, чтобы поделиться.',

    // Меню "Оператор" — доступ к Профилю/Торренту/Сайту по имени
    // субдомена прямо из бота, без захода в мини-апп.
    btnOperator: '🛠 Оператор',
    operatorMenuText: 'Выберите раздел:',
    btnOpProfile: '👤 Профиль',
    btnOpTorrent: '📦 Торрент',
    btnOpSite: '🌐 Сайт',
    promptProfileDomain: 'Введите субдомен в формате iceberg.author.ton — откроем его профиль.',
    profileLinkReady: '👤 Блокчейн-профиль для {domain} готов, перейдите в subdom для просмотра.',
    torrentMenuText: 'Вы можете Загрузить или Скачать данные прямо из субдомена.',
    btnTorrentUpload: '⬆️ Загрузить',
    btnTorrentDownload: '⬇️ Скачать',
    promptTorrentDomain: 'Введите субдомен в формате iceberg.author.ton — откроем для него торрент.',
    torrentLinkReady: '📦 Торрент для {domain} готов, перейдите в subdom, чтобы загрузить файлы из TON Storage.',
    siteMenuText: 'Invis — открывает сайты, привязанные к субдоменам. Откройте ссылку ниже и введите свой субдомен прямо там:',
    invalidDomainInput: 'Не похоже на домен. Пример: iceberg.author.ton',

    // "Попросить трафик" — сторонний юзер предлагает владельцу SBT-субдомена
    // привязать конкретный адрес/ADNL/bagID DNS-записью. Владелец получает
    // заявку личным сообщением (требует привязки Telegram, см.
    // telegram_wallet_links) — согласование/принятие пока не автоматизировано.
    btnOpTraffic: '📡 Попросить трафик',
    promptTrafficDomain: 'Введите SBT-субдомен, которому хотите предложить запись, в формате iceberg.author.ton.',
    trafficDomainNotFound: 'SBT-субдомен с таким именем не найден на платформе. Проверьте написание и попробуйте снова.',
    promptTrafficValue: 'Введите адрес, ADNL или bagID, который хотите предложить привязать к {domain}.',
    trafficRequestSent: '✅ Ваша просьба о привязке адреса/adnl/bagID отправлена владельцу субдомена.',
    trafficRequestOwnerNotLinked: '⚠️ Заявка сохранена, но владелец ещё не подтвердил свой Telegram-аккаунт — личное уведомление не доставлено. Попробуйте позже.',
    trafficRequestNotifTitle: '📡 <b>Вам предлагают запись на субдомен</b>',

    // Личное уведомление о входящем оффере на бенефициарство (см.
    // telegram_wallet_links, sendBeneficiaryOfferNotification).
    beneficiaryOfferNotifTitle: '💬 <b>Вам пришёл оффер на бенефициарство зоны</b>',
    btnStats: '📊 Статистика платформы',
    btnStartTutorial: '🎓 Пройти обучение',
    btnReportBug: '🐞 Сообщить о баге',
    btnSecurityStats: '🛡 Кибербезопасность',
    securityStatsTitle: '🛡 <b>Кибербезопасность</b>',
    securityStatsJail: 'Jail',
    securityStatsPeriod1d: 'за 1д',
    securityStatsPeriod7d: 'за 7д',
    securityStatsPeriod30d: 'за 30д',
    securityStatsCurrentlyBanned: 'Сейчас забанено',
    securityStatsUpdatedAt: 'Обновлено',
    securityStatsHallOfShameLink: '📜 Полная история банов (Hall of Shame)',
    securityStatsNoData: 'Нет данных — сервер недоступен или fail2ban не настроен.',

    // /subscribe
    subscribedAs: '✅ Вы подписаны на уведомления как',
    subWillReceive: 'Теперь вы будете получать:\n• Уведомления о новых зонах\n• Уведомления о субдоменах\n• Уведомления об аукционах и ставках\n• Уведомления о новых пользователях',
    unsubscribed: '❌ Вы отписались от уведомлений. Используйте /subscribe чтобы подписаться снова.',

    // /status
    statusTitle: '📊 <b>Статус системы</b>',
    statusBot: 'Бот',
    statusActive: '✅ Активен',
    statusOwner: 'Владелец',
    statusNotSet: 'не установлен',
    statusYourId: 'Ваш ID',
    statusSubscribed: 'Подписан',
    statusYes: '✅ Да',
    statusNo: '❌ Нет',
    statusAllSubs: 'Все активные подписки',
    statusTime: 'Время',

    // /stats — из platform_*_cache (крауленый ончейн-кэш), не из legacy
    // zones/subdomains таблиц, только status='active', только mainnet.
    statsTitle: '📊 <b>Статистика Subdom</b>',
    statsZonesTotal: '🌐 Зоны всего',
    statsZonesSbt: '🎫 SBT',
    statsZonesProxy: '🔄 Proxy',
    statsSubdomainsTotal: '📦 Субдомены всего',
    statsSubdomainsSbt: '🎫 SBT',
    statsSubdomainsProxy: '🔄 Proxy',
    statsUsers: '👤 Пользователей',
    statsTime: '⏰ Обновлено',

    // /help
    helpTitle: '❓ <b>Команды бота</b>',
    helpBody: `/start — перезапустить бота, открыть главное меню
/help — этот список команд
/subscribe — подписаться на уведомления (о новых зонах, субдоменах, аукционах и т.д.)
/unsubscribe — отписаться от уведомлений
/status — статус вашей подписки и бота
/stats — статистика платформы: сколько всего зон (SBT/Proxy), субдоменов (SBT/Proxy) и пользователей
/report_bug — сообщить о баге или оставить отзыв напрямую администратору (он сможет ответить вам здесь же)`,

    // cmd_lang
    langChangedRu: '🇷🇺 Язык изменён на Русский',
    langChangedEn: '🇬🇧 Language switched to English',

    // cmd_connect_chat
    connectTitle: '🔌 <b>Как подключить бота к чату/каналу</b>',
    connectStep1: '1️⃣ <b>Добавьте бота в чат:</b>\n   • Откройте чат/канал → «Управление» → «Администраторы»\n   • Нажмите «Добавить администратора»\n   • Найдите @subdom',
    connectStep2: '2️⃣ <b>Выдайте права:</b>\n   • ✅ Отправка сообщений\n   • ✅ Закрепление сообщений (опционально)',
    connectStep3: '3️⃣ <b>Активируйте подписку:</b>\n   • В чате/канале напишите /subscribe\n   • Бот начнёт отправлять уведомления в этот чат',
    connectStep4: '4️⃣ <b>Проверьте:</b>\n   • Команда /status покажет все активные подписки',
    connectWarning: '⚠️ <b>Важно:</b> Бот должен быть администратором для отправки сообщений в чат/канал.',

    // Уведомления
    proxyZoneCreated: '🌐 <b>НОВАЯ PROXY ЗОНА СОЗДАНА!</b>',
    bundleDeployed: '📦 <b>Создание PROXY-зоны завершено!</b>',
    sbtZoneCreated: '🔒 <b>НОВАЯ SBT ЗОНА СОЗДАНА!</b>',
    sbtZoneDeactivated: '🔒 <b>SBT ЗОНА ПРЕКРАТИЛА АКТИВНОСТЬ!</b>',
    auctionStarted: '⚡ <b>НОВЫЙ АУКЦИОН!</b>',
    newBid: '💰 <b>НОВАЯ СТАВКА НА АУКЦИОНЕ!</b>',
    sbtSubdomainMinted: '🎫 <b>НОВЫЙ SBT СУБДОМЕН СМИНЧЕН!</b>',
    auctionEnded: '🎉 <b>АУКЦИОН ЗАВЕРШЕН!</b>',
    newUser: '👤 <b>НОВЫЙ ПОЛЬЗОВАТЕЛЬ ЗАРЕГИСТРИРОВАН!</b>',
    promoGranted: '🎁 <b>ВЫДАНА БЕСПЛАТНАЯ ПОПЫТКА!</b>',
    tutorialCompleted: '🎓 <b>ОБУЧЕНИЕ ПРОЙДЕНО!</b>',
    tutorialGraduateSuffix: 'прошёл обучение функционалу TON DNS!',
    tutorialResistanceLine: '🐕 Ещё один пёс в сопротивлении.',
    tutorialRewardGranted: '🏆 Направлена +1 SBT-зона',
    fieldStepsCompleted: '📋 Пройденные шаги',
    // Ключ — id шага из TUTORIAL_STEPS (server-sqlite.ts) — совпадение по id,
    // а не по позиции в массиве (та же логика раньше требовала completedSteps
    // строго 1-в-1 совпадать позициями, что легко рассинхронизировать).
    tutorialStepLabels: {
      domain_answered: 'Домен / привязка адреса кошелька',
      zone_selected: 'Создание первой зоны .ton',
      subdomain_created: 'Создание первого субдомена',
      profile_saved: 'Имя кошелька / Аватар / Название / Описание / Категория',
      site_visited: 'Создание сайта на .ton',
      torrent_created: 'Создание торрента на .ton',
      market_toured: 'Обзор маркета @subdom',
      catalog_focused: 'Обзор Каталога .ton-сайтов',
      profile_tabs_toured: 'Обзор Вкладок личного кабинета',
    } as Record<string, string>,
    newMessage: '📨 <b>НОВОЕ СООБЩЕНИЕ ОТ КЛИЕНТА</b>',
    newChat: '🔔 <b>НОВЫЙ ЧАТ!</b>',
    paymentRecorded: '💰 <b>ОПЛАЧЕННАЯ ПОПЫТКА ДОБАВЛЕНА!</b>',
    paymentConsumed: '💸 <b>ОПЛАЧЕННАЯ ПОПЫТКА ИСПОЛЬЗОВАНА!</b>',
    paymentError: '❌ <b>ОШИБКА ПРИ ОПЛАТЕ ПОПЫТКИ!</b>',
    dnsRecordSet: '🔗 <b>DNS-ЗАПИСЬ ПРИВЯЗАНА!</b>',
    dnsRecordDeleted: '🔓 <b>DNS-ЗАПИСЬ ОТВЯЗАНА!</b>',
    contentUpdated: '🖼️ <b>ОБНОВЛЕНИЕ ОНЧЕЙН-ПРОФИЛЯ</b>',
    deactivationRequested: '⏳ <b>ЗАПРОС НА ДЕАКТИВАЦИЮ ЗОНЫ!</b>',
    beneficiaryTransferRequested: '💼 <b>ЗАПРОС НА СМЕНУ БЕНЕФИЦИАРА ЗОНЫ!</b>',
    beneficiaryTransferCompleted: '✅ <b>БЕНЕФИЦИАР ЗОНЫ СМЕНЁН!</b>',
    storageDealCreated: '📦 <b>ТОРРЕНТ ОПЛАЧЕН, ХРАНЕНИЕ ЗАПУЩЕНО!</b>',

    // Поля уведомлений
    fieldName: '🏷️ Название',
    fieldDomain: '🌐 Домен',
    fieldSubdomain: '🌐 Субдомен',
    fieldTitle: '📝 Заголовок',
    fieldDescription: '📄 Описание',
    fieldCategory: '🏷️ Категория',
    fieldRecordType: '📋 Тип записи',
    recordFormatAddress: 'Address',
    recordFormatAdnl: 'ADNL',
    recordFormatBagId: 'BagID',
    btnViewCatalog: '👀 Посмотреть',
    btnViewOnTonviewer: '👀 Посмотреть в Tonviewer',
    btnViewSite: '🖥️ Открыть сайт (adnl)',
    btnDownloadTorrent: '📥 Скачать торрент (bagID)',
    fieldEditedBy: '✏️ Кто изменил',
    btnReportContent: '🚩 Скрыть контент',
    contentReportAccepted: '🚩 Репорт отправлен, контент скрыт.',
    fieldReportCount: '🚩 Жалоб',
    contentReportsAlertTitle: '🚩 <b>МНОГО ЖАЛОБ НА КОНТЕНТ</b>',
    fieldBagId: '🎒 BagID',
    fieldAdnl: '🔌 ADNL',
    fieldProviders: '🛰️ Провайдеров',
    fieldContractAddress: '📍 Адрес контракта',
    fieldStorageDays: '📅 Срок хранения',
    fieldFileSize: '📦 Размер',
    fieldFileCount: '🗂 Файлов',
    fieldHasPassword: '🔒 Пароль',
    fieldBoundDomain: '🔗 Привязан к',
    fieldCollectionAddress: '📦 Адрес коллекции',
    fieldDomainAddress: '📍 Адрес домена',
    fieldAddress: '📍 Адрес',
    fieldOwner: '👤 Владелец',
    fieldPrice: '💰 Цена',
    fieldType: '🛡️ Тип',
    fieldTypeProxy: 'Proxy (для продажи)',
    fieldTypeSBT: 'SBT (не для продажи)',
    fieldStatus: '🎫 Статус изменён на',
    fieldBidder: '👤 Ставщик',
    fieldPreviousBidder: '👤 Предыдущий ставщик',
    fieldAmount: '💵 Сумма',
    fieldAuctionType: '🎯 Тип',
    fieldAuctionTypeProxy: 'Proxy аукцион',
    fieldWinner: '👑 Победитель',
    fieldFinalPrice: '🏆 Финальная цена',
    fieldOwnerCommission: '💰 Комиссия владельца зоны',
    fieldZoneType: '🏷️ Тип зоны',
    fieldLength: '📏 Длина',
    fieldError: '⚠️ Ошибка',
    fieldCreatedAt: '⏰ Время создания',
    fieldDeployedAt: '⏰ Время развертывания',
    fieldStartTime: '⏰ Время старта',
    fieldEndTime: '⏰ Завершится через',
    fieldBidTime: '⏰ Время ставки',
    fieldMintTime: '⏰ Время минта',
    fieldEndedAt: '⏰ Время завершения',
    fieldDeactivatedAt: '⏰ Время завершения работы',
    fieldRegisteredAt: '⏰ Время регистрации',
    fieldTime: '⏰ Время',
    fieldRequestedBy: '👤 Запросил',
    fieldOldBeneficiary: '👤 Старый бенефициар',
    fieldNewBeneficiary: '🎯 Новый бенефициар',
    btnReviewDeactivation: '🔍 Перейти к исполнению',
    btnReviewBeneficiaryTransfer: '🔍 Перейти к исполнению',

    // Подсказки
    hintProxyZone: '💡 Теперь можно создавать субдомены в этой Proxy-зоне!',
    hintAuctionEnds: '23 часа 59 минут',
    hintHurryUp: '🎯 Успейте сделать ставку!',
    hintCongrats: '🎊 Поздравляем нового владельца!',
    hintCongratsWinner: 'Поздравляем победителя! 🎊',
    hintZoneNumber: 'по счету зона на этом домене.',
    hintPaymentProxy: 'Пользователь оплатил создание proxy-зоны длиной',
    hintPaymentSBT: 'Пользователь оплатил создание sbt-зоны длиной',
    hintPaymentUsed: 'Пользователь использовал оплаченную попытку для создания',
    hintPaymentCreated: 'Пользователь создал',

    // Кнопки уведомлений
    btnCreateSubdomain: '🔗 Создать субдомен',
    btnViewInMarket: '🛒 Посмотреть в маркете',
    subdomainSaleCreated: '💵 <b>СУБДОМЕН ВЫСТАВЛЕН НА ПРОДАЖУ!</b>',
    bulkSaleCreated: '💵 <b>НАБОР СУБДОМЕНОВ ВЫСТАВЛЕН НА ПРОДАЖУ!</b>',
    fieldItemCount: 'Субдоменов в наборе',
    fieldSetName: 'Название набора',
    hintSubdomainSale: 'Покупка атомарна ончейн: контракт передаст NFT покупателю и выплатит продавцу. Комиссия 0%.',
    btnPlaceBid: '💰 Сделать ставку',
    btnViewMarket: '💰 subdom',
    btnViewGetGems: '💎 getgems',
    btnReply: '↩️ Ответить',

    // Техподдержка
    replyInstruction: '✍️ <b>ОТВЕТИТЬ КЛИЕНТУ</b>',
    replyDomain: '🌐 Домен',
    replyAddress: '👤 Адрес',
    replyNetwork: '🌐 Сеть',
    replyPrompt: '📝 <b>Напишите ответ ниже этим сообщением:</b>\n(Просто ответьте на это сообщение текстом)',
    replySuccess: '✅ <b>ОТВЕТ ОТПРАВЛЕН КЛИЕНТУ И СОХРАНЕН В БАЗУ</b>',
    replyText: '💬 Ваш ответ',
    replySaved: '⏰ Сохранено',
    replyTimeout: '⏰ Контекст ответа истек. Чтобы ответить клиенту, нажмите кнопку "Ответить" заново.',
    replyNotFound: '❌ Контекст сообщения устарел или не найден.',
    replyNoContext: '❌ Контекст ответа не найден. Используйте кнопку "Ответить" под уведомлением о сообщении.',
    replyNoText: '❌ Сообщение не содержит текста',
    replyDbError: '❌ Ошибка при сохранении ответа в базу данных',
    replyHelp: 'ℹ️ Чтобы ответить клиенту, сначала нажмите кнопку "Ответить" под уведомлением о сообщении.',

    // /report_bug — обратная связь напрямую в бота, без привязки к домену/
    // адресу (в отличие от сообщений из чата на сайте) — контекст ответа
    // хранит raw chatId репортера, а не domain/userAddress.
    reportBugTitle: '🐞 <b>НОВЫЙ БАГ-РЕПОРТ</b>',
    reportBugFrom: '👤 От',
    reportBugPrompt: '🐞 Опишите баг или оставьте отзыв одним сообщением — оно уйдёт напрямую администратору, и он сможет вам ответить прямо здесь.',
    reportBugSent: '✅ Спасибо! Репорт отправлен администратору. Если понадобится уточнение — он ответит вам в этом чате.',
    reportBugReplyPrefix: '💬 <b>Ответ от администратора на ваш баг-репорт:</b>',

    // Тестовое уведомление
    testNotification: '🤖 <b>Бот поддержки Subdom (TON DNS Subdomains) запущен!</b>\n\nСтатус: <b>✅ Активен</b>',
  },
  en: {
    // /start
    startTitle: '🤖 <b>Subdom Bot — TON DNS Subdomains</b>',
    startDesc: `This bot sends notifications about:
• New Proxy zones and SBT zones
• Minted subdomains
• Auctions and bids
• New users
• Support messages from clients`,
    startCommands: `<b>📋 Commands:</b>
/help — list all commands with explanations
/subscribe — subscribe to notifications
/unsubscribe — unsubscribe
/status — subscription and system status
/stats — platform stats
/report_bug — report a bug / leave feedback`,
    startHowTo: '📌 <b>How to subscribe:</b>\nClick /subscribe or the «✅ Subscribe» button below',
    startWebApp: '<b>Web App:</b>',
    startSubStatus: '<b>Subscription:</b>',
    active: '✅ Active',
    inactive: '❌ Not subscribed',

    promoBanner: '🎁 <b>Promo is on!</b> Register an account (connect your wallet) and get one free attempt to create an SBT zone of a random length.',

    // Кнопки меню
    btnSubscribe: '✅ Subscribe',
    btnUnsubscribe: '❌ Unsubscribe',
    btnStatus: '📊 Status',
    btnLang: '🇬🇧 EN',
    btnConnectChat: '🔌 Connect to Chat',
    btnOpenSubdom: '🔗 Open Subdom',
    btnRegisterPromo: '🎁 Register account',
    btnLearnToo: '🎓 Learn',
    btnShareTorrent: '📥 Share',
    torrentShareReady: '📥 Your file is ready to seed — forward this message to share it.',

    btnOperator: '🛠 Operator',
    operatorMenuText: 'Choose a section:',
    btnOpProfile: '👤 Profile',
    btnOpTorrent: '📦 Torrent',
    btnOpSite: '🌐 Site',
    promptProfileDomain: 'Enter the subdomain in the format iceberg.author.ton — we will open its profile.',
    profileLinkReady: '👤 Blockchain profile for {domain} is ready — open subdom to view it.',
    torrentMenuText: 'You can Upload or Download data straight from a subdomain.',
    btnTorrentUpload: '⬆️ Upload',
    btnTorrentDownload: '⬇️ Download',
    promptTorrentDomain: 'Enter the subdomain in the format iceberg.author.ton — we will open its torrent.',
    torrentLinkReady: '📦 Torrent for {domain} is ready — open subdom to download the files from TON Storage.',
    siteMenuText: 'Invis opens sites bound to subdomains. Open the link below and enter your subdomain there:',
    invalidDomainInput: "Doesn't look like a domain. Example: iceberg.author.ton",

    btnOpTraffic: '📡 Request Traffic',
    promptTrafficDomain: 'Enter the SBT subdomain you want to propose a record for, in the format iceberg.author.ton.',
    trafficDomainNotFound: "No SBT subdomain with that name was found on the platform. Check the spelling and try again.",
    promptTrafficValue: 'Enter the address, ADNL, or bagID you want to propose linking to {domain}.',
    trafficRequestSent: '✅ Your request to link an address/adnl/bagID has been sent to the subdomain owner.',
    trafficRequestOwnerNotLinked: "⚠️ Request saved, but the owner hasn't confirmed their Telegram account yet — the personal notification wasn't delivered. Try again later.",
    trafficRequestNotifTitle: '📡 <b>Someone is proposing a record for your subdomain</b>',

    beneficiaryOfferNotifTitle: "💬 <b>You've got an offer for a zone's beneficiary rights</b>",
    btnStats: '📊 Platform Stats',
    btnStartTutorial: '🎓 Take the Tutorial',
    btnReportBug: '🐞 Report a Bug',
    btnSecurityStats: '🛡 Cybersecurity',
    securityStatsTitle: '🛡 <b>Cybersecurity</b>',
    securityStatsJail: 'Jail',
    securityStatsPeriod1d: 'last 1d',
    securityStatsPeriod7d: 'last 7d',
    securityStatsPeriod30d: 'last 30d',
    securityStatsCurrentlyBanned: 'Currently banned',
    securityStatsUpdatedAt: 'Updated',
    securityStatsHallOfShameLink: '📜 Full ban history (Hall of Shame)',
    securityStatsNoData: 'No data — server unreachable or fail2ban not configured.',

    // /subscribe
    subscribedAs: '✅ You are subscribed to notifications as',
    subWillReceive: 'You will now receive:\n• New zone notifications\n• Subdomain notifications\n• Auction and bid notifications\n• New user notifications',
    unsubscribed: '❌ You have unsubscribed. Use /subscribe to subscribe again.',

    // /status
    statusTitle: '📊 <b>System Status</b>',
    statusBot: 'Bot',
    statusActive: '✅ Active',
    statusOwner: 'Owner',
    statusNotSet: 'not set',
    statusYourId: 'Your ID',
    statusSubscribed: 'Subscribed',
    statusYes: '✅ Yes',
    statusNo: '❌ No',
    statusAllSubs: 'All active subscriptions',
    statusTime: 'Time',

    // /stats
    statsTitle: '📊 <b>Subdom Stats</b>',
    statsZonesTotal: '🌐 Total zones',
    statsZonesSbt: '🎫 SBT',
    statsZonesProxy: '🔄 Proxy',
    statsSubdomainsTotal: '📦 Total subdomains',
    statsSubdomainsSbt: '🎫 SBT',
    statsSubdomainsProxy: '🔄 Proxy',
    statsUsers: '👤 Users',
    statsTime: '⏰ Updated',

    // /help
    helpTitle: '❓ <b>Bot commands</b>',
    helpBody: `/start — restart the bot, open the main menu
/help — this command list
/subscribe — subscribe to notifications (new zones, subdomains, auctions, etc.)
/unsubscribe — unsubscribe from notifications
/status — your subscription and bot status
/stats — platform stats: total zones (SBT/Proxy), subdomains (SBT/Proxy), and users
/report_bug — report a bug or leave feedback directly to the admin (they can reply to you right here)`,

    // cmd_lang
    langChangedRu: '🇷🇺 Язык изменён на Русский',
    langChangedEn: '🇬🇧 Language switched to English',

    // cmd_connect_chat
    connectTitle: '🔌 <b>How to connect the bot to a chat/channel</b>',
    connectStep1: '1️⃣ <b>Add the bot:</b>\n   • Open chat/channel → «Manage» → «Administrators»\n   • Click «Add Administrator»\n   • Find @subdom',
    connectStep2: '2️⃣ <b>Grant permissions:</b>\n   • ✅ Send Messages\n   • ✅ Pin Messages (optional)',
    connectStep3: '3️⃣ <b>Activate subscription:</b>\n   • Send /subscribe in the chat/channel\n   • The bot will start sending notifications there',
    connectStep4: '4️⃣ <b>Verify:</b>\n   • /status will show all active subscriptions',
    connectWarning: '⚠️ <b>Important:</b> The bot must be an admin to send messages.',

    // Уведомления
    proxyZoneCreated: '🌐 <b>NEW PROXY ZONE CREATED!</b>',
    bundleDeployed: '📦 <b>Proxy Zone Deployment Complete!</b>',
    sbtZoneCreated: '🔒 <b>NEW SBT ZONE CREATED!</b>',
    sbtZoneDeactivated: '🔒 <b>SBT ZONE DEACTIVATED!</b>',
    auctionStarted: '⚡ <b>NEW AUCTION!</b>',
    newBid: '💰 <b>NEW BID ON AUCTION!</b>',
    sbtSubdomainMinted: '🎫 <b>NEW SBT SUBDOMAIN MINTED!</b>',
    auctionEnded: '🎉 <b>AUCTION ENDED!</b>',
    newUser: '👤 <b>NEW USER REGISTERED!</b>',
    promoGranted: '🎁 <b>FREE ATTEMPT GRANTED!</b>',
    tutorialCompleted: '🎓 <b>TUTORIAL COMPLETED!</b>',
    tutorialGraduateSuffix: 'completed the TON DNS tutorial!',
    tutorialResistanceLine: '🐕 Another dog joins the resistance.',
    tutorialRewardGranted: '🏆 Granted +1 SBT zone',
    fieldStepsCompleted: '📋 Steps completed',
    tutorialStepLabels: {
      domain_answered: 'Domain / wallet address linking',
      zone_selected: 'Creating your first .ton zone',
      subdomain_created: 'Creating your first subdomain',
      profile_saved: 'Wallet name / Avatar / Title / Description / Category',
      site_visited: 'Building a .ton site',
      torrent_created: 'Creating a .ton torrent',
      market_toured: 'Market tour @subdom',
      catalog_focused: '.ton site catalog tour',
      profile_tabs_toured: 'Profile tabs tour',
    } as Record<string, string>,
    newMessage: '📨 <b>NEW CLIENT MESSAGE</b>',
    newChat: '🔔 <b>NEW CHAT!</b>',
    paymentRecorded: '💰 <b>PAYMENT ATTEMPT ADDED!</b>',
    paymentConsumed: '💸 <b>PAYMENT ATTEMPT USED!</b>',
    paymentError: '❌ <b>PAYMENT ATTEMPT ERROR!</b>',
    dnsRecordSet: '🔗 <b>DNS RECORD LINKED!</b>',
    dnsRecordDeleted: '🔓 <b>DNS RECORD UNLINKED!</b>',
    contentUpdated: '🖼️ <b>ON-CHAIN PROFILE UPDATED</b>',
    deactivationRequested: '⏳ <b>ZONE DEACTIVATION REQUESTED!</b>',
    beneficiaryTransferRequested: '💼 <b>BENEFICIARY TRANSFER REQUESTED!</b>',
    beneficiaryTransferCompleted: '✅ <b>ZONE BENEFICIARY CHANGED!</b>',
    storageDealCreated: '📦 <b>TORRENT PAID, STORAGE STARTED!</b>',

    // Поля уведомлений
    fieldName: '🏷️ Name',
    fieldDomain: '🌐 Domain',
    fieldSubdomain: '🌐 Subdomain',
    fieldTitle: '📝 Title',
    fieldDescription: '📄 Description',
    fieldCategory: '🏷️ Category',
    fieldRecordType: '📋 Record Type',
    recordFormatAddress: 'Address',
    recordFormatAdnl: 'ADNL',
    recordFormatBagId: 'BagID',
    btnViewCatalog: '👀 View',
    btnViewOnTonviewer: '👀 View on Tonviewer',
    btnViewSite: '🖥️ Open site (adnl)',
    btnDownloadTorrent: '📥 Download torrent (bagID)',
    fieldEditedBy: '✏️ Edited by',
    btnReportContent: '🚩 Hide content',
    contentReportAccepted: '🚩 Report submitted, content hidden.',
    fieldReportCount: '🚩 Reports',
    contentReportsAlertTitle: '🚩 <b>MULTIPLE CONTENT REPORTS</b>',
    fieldBagId: '🎒 BagID',
    fieldAdnl: '🔌 ADNL',
    fieldProviders: '🛰️ Providers',
    fieldContractAddress: '📍 Contract Address',
    fieldStorageDays: '📅 Storage Duration',
    fieldFileSize: '📦 Size',
    fieldFileCount: '🗂 Files',
    fieldHasPassword: '🔒 Password',
    fieldBoundDomain: '🔗 Bound to',
    fieldCollectionAddress: '📦 Collection Address',
    fieldDomainAddress: '📍 Domain Address',
    fieldAddress: '📍 Address',
    fieldOwner: '👤 Owner',
    fieldPrice: '💰 Price',
    fieldType: '🛡️ Type',
    fieldTypeProxy: 'Proxy (for sale)',
    fieldTypeSBT: 'SBT (non-transferable)',
    fieldStatus: '🎫 Status changed to',
    fieldBidder: '👤 Bidder',
    fieldPreviousBidder: '👤 Previous Bidder',
    fieldAmount: '💵 Amount',
    fieldAuctionType: '🎯 Type',
    fieldAuctionTypeProxy: 'Proxy Auction',
    fieldWinner: '👑 Winner',
    fieldFinalPrice: '🏆 Final Price',
    fieldOwnerCommission: '💰 Zone Owner Commission',
    fieldZoneType: '🏷️ Zone Type',
    fieldLength: '📏 Length',
    fieldError: '⚠️ Error',
    fieldCreatedAt: '⏰ Created',
    fieldDeployedAt: '⏰ Deployed',
    fieldStartTime: '⏰ Started',
    fieldEndTime: '⏰ Ends in',
    fieldBidTime: '⏰ Bid Time',
    fieldMintTime: '⏰ Minted',
    fieldEndedAt: '⏰ Ended',
    fieldDeactivatedAt: '⏰ Deactivated',
    fieldRegisteredAt: '⏰ Registered',
    fieldTime: '⏰ Time',
    fieldRequestedBy: '👤 Requested by',
    fieldOldBeneficiary: '👤 Previous beneficiary',
    fieldNewBeneficiary: '🎯 New beneficiary',
    btnReviewDeactivation: '🔍 Review & execute',
    btnReviewBeneficiaryTransfer: '🔍 Review & execute',

    // Подсказки
    hintProxyZone: '💡 You can now create subdomains in this Proxy zone!',
    hintAuctionEnds: '23 hours 59 minutes',
    hintHurryUp: '🎯 Place your bid!',
    hintCongrats: '🎊 Congratulations to the new owner!',
    hintCongratsWinner: 'Congratulations to the winner! 🎊',
    hintZoneNumber: 'zone on this domain.',
    hintPaymentProxy: 'User paid for proxy zone creation, length',
    hintPaymentSBT: 'User paid for sbt zone creation, length',
    hintPaymentUsed: 'User used a paid attempt to create',
    hintPaymentCreated: 'User created',

    // Кнопки уведомлений
    btnCreateSubdomain: '🔗 Create Subdomain',
    btnViewInMarket: '🛒 View in Market',
    subdomainSaleCreated: '💵 <b>SUBDOMAIN LISTED FOR SALE!</b>',
    bulkSaleCreated: '💵 <b>SUBDOMAIN SET LISTED FOR SALE!</b>',
    fieldItemCount: 'Subdomains in set',
    fieldSetName: 'Set name',
    hintSubdomainSale: 'Atomic on-chain purchase: the contract transfers the NFT to the buyer and pays the seller. 0% fee.',
    btnPlaceBid: '💰 Place Bid',
    btnViewMarket: '💰 subdom',
    btnViewGetGems: '💎 getgems',
    btnReply: '↩️ Reply',

    // Техподдержка
    replyInstruction: '✍️ <b>REPLY TO CLIENT</b>',
    replyDomain: '🌐 Domain',
    replyAddress: '👤 Address',
    replyNetwork: '🌐 Network',
    replyPrompt: '📝 <b>Write your reply below:</b>\n(Just reply to this message with text)',
    replySuccess: '✅ <b>REPLY SENT AND SAVED</b>',
    replyText: '💬 Your reply',
    replySaved: '⏰ Saved',
    replyTimeout: '⏰ Reply context expired. Click "Reply" again under the notification.',
    replyNotFound: '❌ Message context expired or not found.',
    replyNoContext: '❌ Reply context not found. Use the "Reply" button under a message notification.',
    replyNoText: '❌ Message contains no text',
    replyDbError: '❌ Error saving reply to database',
    replyHelp: 'ℹ️ To reply to a client, first click the "Reply" button under a message notification.',

    // /report_bug
    reportBugTitle: '🐞 <b>NEW BUG REPORT</b>',
    reportBugFrom: '👤 From',
    reportBugPrompt: '🐞 Describe the bug or leave feedback in one message — it goes straight to the admin, who can reply to you right here.',
    reportBugSent: '✅ Thanks! Your report has been sent to the admin. If they need more details, they will reply in this chat.',
    reportBugReplyPrefix: '💬 <b>Reply from the admin about your bug report:</b>',

    // Тестовое уведомление
    testNotification: '🤖 <b>Subdom Support Bot (TON DNS Subdomains) started!</b>\n\nStatus: <b>✅ Active</b>',
  }
};

// ==================== DEEPLINK UTILS ====================

class DeeplinkUtils {
  private static readonly BOT_USERNAME = 'subdom';

  static generateTelegramDeeplink(route: string, params: Record<string, string> = {}): string {
    let startappParam = route.replace(/^\/+/, '');

    if (Object.keys(params).length > 0) {
      const paramString = Object.entries(params)
        .filter(([_, value]) => value)
        .map(([key, value]) => `${key}_${value}`)
        .join('_');

      if (paramString) {
        startappParam = `${startappParam}_${paramString}`;
      }
    }

    const encodedParam = encodeURIComponent(startappParam);
    return `https://t.me/${this.BOT_USERNAME}?startapp=${encodedParam}`;
  }

  // Telegram startapp допускает только [A-Za-z0-9_-], точка из ".ton" его ломает
  // (ссылка вообще не открывает мини-апп) — отрезаем TLD тут, обратно
  // добавляем в parseStartappParam на фронте (см. miniAppLinks.ts).
  private static stripTonTld(zoneName: string): string {
    return zoneName.replace(/\.ton$/i, '');
  }

  static generateAddSubdomainLink(zoneName: string, subdomainName?: string): string {
    const params: Record<string, string> = { zone: this.stripTonTld(zoneName) };
    if (subdomainName) {
      params.subdomain = subdomainName;
    }
    return this.generateTelegramDeeplink('/add-subdomain', params);
  }

  // domain опционален: без него — просто открыть маркет (как раньше).
  // С ним (завершённый аукцион ведёт на конкретный итем, а не только на
  // список) — прокидываем zone/subdomain так же, как в generateAuctionLink,
  // MarketPage сам развернёт их обратно в поиск по конкретному домену.
  static generateMarketLink(domain?: string): string {
    if (!domain) return this.generateTelegramDeeplink('/market');

    const [subdomainName, zoneName] = this.formatDomainForUrl(domain);
    if (!zoneName) return this.generateTelegramDeeplink('/market');

    const params: Record<string, string> = { zone: this.stripTonTld(zoneName) };
    if (subdomainName) params.subdomain = subdomainName;
    return this.generateTelegramDeeplink('/market', params);
  }

  static generateAuctionLink(zoneName: string, subdomainName: string): string {
    return this.generateTelegramDeeplink('/add-subdomain', {
      zone: this.stripTonTld(zoneName),
      subdomain: subdomainName
    });
  }

  // Кнопка в bot-уведомлении о выставлении на продажу: открывает Market
  // с подсветкой конкретного листинга. listingId (числовой id из БД) —
  // безопасный charset для startapp (адреса с ':'/'_' не подходят).
  // sale → под-таб «Соло», set → «Наборы» (см. MarketPage.tsx).
  static generateMarketSaleLink(listingId: number): string {
    return this.generateTelegramDeeplink('/market', { sale: String(listingId) });
  }

  static generateMarketSetLink(listingId: number): string {
    return this.generateTelegramDeeplink('/market', { set: String(listingId) });
  }

  static generateHomeLink(): string {
    return this.generateTelegramDeeplink('/');
  }

  // Кнопка "Кибербезопасность" (/security_stats) — открывает Hall of Shame
  // ВНУТРИ Mini App (HallOfShamePage.tsx, iframe на /security) вместо выхода
  // во внешний браузер. Юзер явно попросил (2026-09-12): страница должна
  // открываться и как обычный URL (для шаринга/внешних ссылок — /security
  // как отдавал раньше), и внутри приложения — в зависимости от того, где
  // сидит юзер. Диплинк — единственная точка входа внутри аппа, карточки на
  // IndexPage нет (осознанно, юзер выбрал этот вариант).
  static generateHallOfShameLink(): string {
    return this.generateTelegramDeeplink('/hall-of-shame');
  }

  // Открывает главную и сразу поднимает вводную модалку обучалки (см.
  // DeeplinkHandler.ts route === '/' на фронте и TutorialContext.tsx —
  // читает ?tutorial=1 из query и зовёт openEntry()). Работает и без
  // подключённого кошелька — просто покажет превью/интро, не даст начать.
  static generateTutorialLink(): string {
    return this.generateTelegramDeeplink('/', { tutorial: '1' });
  }

  // Открывает CreateTorrentPage сразу на вкладке "Загрузить" с уже вбитым
  // bagID — кнопка в уведомлении об оплате хранения торрента (см.
  // sendStorageDealCreatedNotification/sendPublicStorageDealCreatedNotification),
  // чтобы получателю не пришлось копировать bagID руками. Симметрично
  // читается на фронте в DeeplinkHandler.tsx (route === '/create-torrent').
  static generateTorrentDownloadLink(bagId: string): string {
    return this.generateTelegramDeeplink('/create-torrent', { bagId, tab: 'download' });
  }

  // Вариант generateTorrentDownloadLink для случаев, когда вместо реального
  // bagID (сознательно не передаём его на бэкенд, см. dnsRecordActionButton/
  // sendContentUpdatedNotification) в поле "Загрузить" на фронте нужно
  // подставить ИМЯ ДОМЕНА — а оно с точками, которые startapp не пропускает
  // (см. stripTonTld выше). Дробим так же, как generateAddSubdomainLink —
  // zone/subdomain отдельными параметрами, домен обратно склеивается уже на
  // фронте (DeeplinkHandler.tsx), где ограничения startapp-чарсета больше
  // не действуют (это обычный query-параметр после разбора диплинка).
  static generateTorrentDownloadLinkForDomain(domain: string): string {
    const stripped = this.stripTonTld(domain);
    const parts = stripped.split('.');
    const params: Record<string, string> = { tab: 'download' };
    if (parts.length >= 2) {
      params.zone = parts[parts.length - 1] || '';
      // Многоуровневые поддомены (4+ частей вместе с .ton) на площадке не
      // встречаются — LupaButton и другие места сами считают "3 части =
      // один уровень субдомена". Не пытаемся кодировать точки для более
      // глубокой вложенности каким-нибудь спецсимволом — дефис в реальных
      // именах доменов легитимен сам по себе, подменять его нельзя, не
      // ломая настоящие дефисы. Просто склеиваем без разделителя — для
      // единственного (обычного) случая это и есть весь subdomain-лейбл.
      params.subdomain = parts.slice(0, -1).join('');
    } else {
      params.zone = stripped;
    }
    return this.generateTelegramDeeplink('/create-torrent', params);
  }

  // Открывает AvatarSecretPage сразу с подставленным доменом (кнопка
  // "Профиль" в меню "Оператор") — тот же приём дробления zone/subdomain,
  // что и у generateTorrentDownloadLinkForDomain выше (startapp не
  // пропускает точки), MiniAppLinkGenerator.parseStartappParam дописывает
  // ".ton" обратно, DeeplinkHandler.tsx склеивает их в ?domain=.
  static generateAvatarSecretLink(domain: string): string {
    const [subdomainName, zoneName] = this.formatDomainForUrl(domain);
    if (!zoneName) {
      return this.generateTelegramDeeplink('/avatar-secret', { zone: this.stripTonTld(domain) });
    }
    const params: Record<string, string> = { zone: this.stripTonTld(zoneName) };
    if (subdomainName) params.subdomain = subdomainName;
    return this.generateTelegramDeeplink('/avatar-secret', params);
  }

  // Кнопка "Загрузить" в меню "Оператор" → CreateTorrentPage на вкладке
  // "Загрузить" (tab='create', см. TABS в CreateTorrentPage.tsx) без
  // предзаполнения — выбор, к какому именно своему субдомену привязать
  // новый bagID, происходит внутри самой страницы, не через URL-параметр.
  static generateCreateTorrentLink(): string {
    return this.generateTelegramDeeplink('/create-torrent', { tab: 'create' });
  }

  static generateAdminPendingActionsLink(): string {
    return this.generateTelegramDeeplink('admin', { section: 'pending-actions' });
  }

  static parseStartappParam(startappParam: string): { route: string; params: Record<string, string> } {
    const parts = startappParam.split('_');

    if (parts.length === 0) {
      return { route: '/', params: {} };
    }

    const firstPart = parts[0]!;
    const route = firstPart.startsWith('/') ? firstPart : `/${firstPart}`;
    const params: Record<string, string> = {};

    for (let i = 1; i < parts.length; i += 2) {
      if (i + 1 < parts.length) {
        const key = parts[i];
        const value = parts[i + 1];
        if (key !== undefined && value !== undefined) {
          params[key] = value;
        }
      }
    }

    return { route, params };
  }

  static formatDomainForUrl(domain: string): [string, string] {
    if (!domain) return ['', ''];
    const parts = domain.split('.');

    // sub.zone.ton (3+ части) — у домена реально есть субдомен. zone.ton
    // (ровно 2 части) — это САМА зона, без субдомена. Баг был в пороге
    // ">= 2": "author.ton" (2 части) ошибочно читался как
    // subdomain="author"+zone="ton" — дальше stripTonTld("ton") не находил
    // ".ton" (его там и не было, "ton" — не "x.ton"), zone уходил в
    // диплинк как голое "ton", а parseStartappParam на фронте дописывал
    // TLD обратно ("ton" -> "ton.ton"), итоговый домен склеивался как
    // "author.ton.ton" (живой баг юзера на кнопке "Профиль" в "Операторе").
    if (parts.length >= 3) {
      const subdomainName = parts[0] || '';
      const zoneName = parts.slice(1).join('.') || '';
      return [subdomainName, zoneName];
    }
    if (parts.length === 2) {
      return ['', domain];
    }

    return ['', ''];
  }

  static generateLinkForNotification(type: 'bundle' | 'auction' | 'bid' | 'market', domain?: string): string {
    switch (type) {
      case 'bundle':
        if (!domain) throw new Error('Domain is required for bundle notification');
        const [_, zoneName] = this.formatDomainForUrl(domain);
        if (!zoneName) throw new Error(`Invalid domain format: ${domain}`);
        return this.generateAddSubdomainLink(zoneName);

      case 'auction':
      case 'bid':
        if (!domain) throw new Error('Domain is required for auction/bid notification');
        const [subdomainName, zoneName2] = this.formatDomainForUrl(domain);
        if (!zoneName2 || !subdomainName) throw new Error(`Invalid domain format for auction: ${domain}`);
        return this.generateAuctionLink(zoneName2, subdomainName);

      case 'market':
        return this.generateMarketLink();

      default:
        throw new Error(`Unknown notification type: ${type}`);
    }
  }
}

// ==================== TELEGRAM BOT SERVICE ====================

const API_PAYLOAD_URL = process.env.VITE_API_SC_PAYLOAD_URL || 'https://api.subdom.org';

class TelegramBotService {
  private bot: TelegramBot | null = null;
  // Числовой id самого бота — префикс токена до ":" (совпадает с
  // from.id в апдейтах, которые шлёт сам бот). Нужен, чтобы отличить
  // "ответ на сообщение БОТА" (реальный support-reply) от "юзер просто
  // ответил кому-то ещё в общем чате" — раньше это не проверялось, см.
  // условие в setupHandlers() ниже.
  private botId: number | null = null;
  private ownerId: string = process.env.TELEGRAM_OWNER_ID || '';
  private groupId: string = process.env.TELEGRAM_GROUP_ID || '';
  private replyContext = new Map<number, MessageContext>();
  private messageContexts = new Map<string, MessageContext>();
  // chatId'ы, ожидающие текст баг-репорта после /report_bug — следующее
  // текстовое сообщение от них уходит админу целиком, а не обрабатывается
  // как обычный чат-текст.
  private bugReportPending = new Set<number>();
  // Какого именно диплинка ждём после того, как юзер введёт домен в ответ
  // на кнопку "Профиль"/"Скачать" в меню "Оператор" — тот же паттерн
  // захвата следующего текстового сообщения, что и у bugReportPending.
  private operatorPending = new Map<number, 'profile' | 'torrent-download' | 'traffic-domain' | 'traffic-value'>();
  // Домен+владелец, найденные на шаге "traffic-domain" — нужны на следующем
  // шаге ("traffic-value"), когда юзер уже вводит сам адрес/adnl/bagID.
  private trafficRequestContext = new Map<number, { domain: string; ownerAddress: string }>();

  // Базы данных
  private testnetDb: Database.Database;
  private mainnetDb: Database.Database;

  private replyContextTimeouts = new Map<number, NodeJS.Timeout>();

  // Кэш подписок (загружается из БД при старте)
  private subscriptions: BotSubscription[] = [];

  constructor() {
    console.log('🔧 Инициализация Telegram Bot...');
    console.log('📝 TELEGRAM_BOT_TOKEN:', process.env.TELEGRAM_BOT_TOKEN ? '✅ Установлен' : '❌ Отсутствует');
    console.log('👤 TELEGRAM_OWNER_ID:', process.env.TELEGRAM_OWNER_ID ? '✅ Установлен' : '❌ Отсутствует');
    console.log('👥 TELEGRAM_GROUP_ID:', process.env.TELEGRAM_GROUP_ID ? '✅ Установлен' : '❌ Отсутствует');

    // Инициализируем базы данных
    this.testnetDb = new Database('nft-domains.db');
    this.mainnetDb = new Database('nft-domains-mainnet.db');

    console.log(`💾 Базы данных инициализированы: testnet=${!!this.testnetDb}, mainnet=${!!this.mainnetDb}`);

    this.testnetDb.pragma('journal_mode = WAL');
    this.mainnetDb.pragma('journal_mode = WAL');

    // Инициализируем таблицы чатов
    this.initializeChatTables();

    // Инициализируем таблицу подписок
    this.initializeSubscriptionTable();

    // Загружаем подписки из БД
    this.loadSubscriptions();

    this.initializeBot();
  }

  // ==================== ПОДПИСКИ (МУЛЬТИ-ЧАТ) ====================

  private initializeSubscriptionTable(): void {
    const dbs = [this.testnetDb, this.mainnetDb];
    for (const db of dbs) {
      const hasLang = (db.prepare(`PRAGMA table_info('bot_subscriptions')`).all() as any[]).some((col: any) => col.name === 'lang');

      const exists = db.prepare(
        `SELECT name FROM sqlite_master WHERE type='table' AND name='bot_subscriptions'`
      ).get();

      if (!exists) {
        db.exec(`
          CREATE TABLE IF NOT EXISTS bot_subscriptions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            chatId TEXT NOT NULL,
            chatType TEXT NOT NULL DEFAULT 'private',
            subscriptionType TEXT NOT NULL,
            isActive INTEGER DEFAULT 1,
            lang TEXT NOT NULL DEFAULT 'ru',
            createdAt TEXT DEFAULT CURRENT_TIMESTAMP,
            UNIQUE(chatId, subscriptionType)
          );
        `);
        console.log('✅ Таблица bot_subscriptions создана');
      } else if (!hasLang) {
        db.exec(`ALTER TABLE bot_subscriptions ADD COLUMN lang TEXT NOT NULL DEFAULT 'ru'`);
        console.log('✅ Колонка lang добавлена в bot_subscriptions');
      }
    }
  }

  private loadSubscriptions(): void {
    const db = this.mainnetDb;
    const subs = db.prepare(`SELECT * FROM bot_subscriptions WHERE isActive = 1`).all() as BotSubscription[];
    this.subscriptions = subs;
    console.log(`📋 Загружено ${subs.length} активных подписок`);

    for (const s of subs) {
      if (s.subscriptionType === 'owner' && !this.ownerId) {
        this.ownerId = s.chatId;
      }
      if (s.subscriptionType === 'public' && !this.groupId) {
        this.groupId = s.chatId;
      }
    }
  }

  private async setupBotMenu(): Promise<void> {
  if (!this.bot) return;

  try {
    // --- Русские команды ---
    await this.bot.setMyCommands([
      { command: 'start', description: '🔄 Перезапустить бота / главное меню' },
      { command: 'help', description: '❓ Список всех команд с пояснениями' },
      { command: 'subscribe', description: '✅ Подписаться на уведомления' },
      { command: 'unsubscribe', description: '❌ Отписаться от уведомлений' },
      { command: 'status', description: '📊 Статус подписки и системы' },
      { command: 'stats', description: '📈 Статистика платформы (зоны/субдомены/юзеры)' },
      { command: 'report_bug', description: '🐞 Сообщить о баге / оставить отзыв' },
    ], { language_code: 'ru' });

    // --- Английские команды ---
    await this.bot.setMyCommands([
      { command: 'start', description: '🔄 Restart bot / main menu' },
      { command: 'help', description: '❓ List all commands with explanations' },
      { command: 'subscribe', description: '✅ Subscribe to notifications' },
      { command: 'unsubscribe', description: '❌ Unsubscribe' },
      { command: 'status', description: '📊 Subscription & system status' },
      { command: 'stats', description: '📈 Platform stats (zones/subdomains/users)' },
      { command: 'report_bug', description: '🐞 Report a bug / leave feedback' },
    ], { language_code: 'en' });

    // --- Кнопка Web App ---
    await (this.bot as any).setChatMenuButton({
  text: '🔗 Открыть Subdom',
  web_app: { url: 'https://subdom.org' },
});

    console.log('✅ Меню команд и кнопка приложения настроены');
  } catch (error) {
    console.error('❌ Ошибка настройки меню:', error);
  }
}

  private getLang(chatId: string): string {
    const sub = this.subscriptions.find(s => s.chatId === chatId);
    return sub?.lang || 'ru';
  }

  // private setLang(chatId: string, lang: string): void {
  //   const db = this.testnetDb;
  //   db.prepare(`UPDATE bot_subscriptions SET lang = ? WHERE chatId = ? AND isActive = 1`).run(lang, chatId);
  //   this.loadSubscriptions();
  // }

  private setLang(chatId: string, lang: string): void {
  const db = this.mainnetDb;
  const existing = db.prepare(`SELECT id FROM bot_subscriptions WHERE chatId = ?`).get(chatId);
  if (existing) {
    db.prepare(`UPDATE bot_subscriptions SET lang = ? WHERE chatId = ?`).run(lang, chatId);
  } else {
    db.prepare(`INSERT INTO bot_subscriptions (chatId, chatType, subscriptionType, isActive, lang) VALUES (?, 'private', 'public', 0, ?)`).run(chatId, lang);
  }
  this.loadSubscriptions();
}

  private t(chatId: string): typeof LANG.ru {
    const lang = this.getLang(chatId);
    return LANG[lang as 'ru' | 'en'] || LANG.ru;
  }

  private addSubscription(chatId: string, chatType: string, subscriptionType: string): void {
    const db = this.mainnetDb;
    db.prepare(`
      INSERT OR REPLACE INTO bot_subscriptions (chatId, chatType, subscriptionType, isActive, lang)
      VALUES (?, ?, ?, 1, 'ru')
    `).run(chatId, chatType, subscriptionType);

    this.loadSubscriptions();
  }

  private removeSubscription(chatId: string): void {
    const db = this.mainnetDb;
    db.prepare(`UPDATE bot_subscriptions SET isActive = 0 WHERE chatId = ?`).run(chatId);
    this.loadSubscriptions();
  }

  // ==================== ИНИЦИАЛИЗАЦИЯ ТАБЛИЦ ЧАТОВ ====================

  private initializeChatTables(): void {
    const initializeDb = (db: Database.Database, dbName: string) => {
      console.log(`💾 Инициализация таблиц в БД: ${dbName}`);

      const chatsTableExists = db.prepare(
        `SELECT name FROM sqlite_master WHERE type='table' AND name='chats'`
      ).get();

      const messagesTableExists = db.prepare(
        `SELECT name FROM sqlite_master WHERE type='table' AND name='messages'`
      ).get();

      console.log(`💾 Таблица chats существует: ${!!chatsTableExists}`);
      console.log(`💾 Таблица messages существует: ${!!messagesTableExists}`);

      if (!chatsTableExists) {
        db.exec(`
          CREATE TABLE IF NOT EXISTS chats (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            domain TEXT NOT NULL,
            userAddress TEXT NOT NULL,
            status TEXT DEFAULT 'active',
            createdAt TEXT DEFAULT CURRENT_TIMESTAMP,
            updatedAt TEXT DEFAULT CURRENT_TIMESTAMP,
            UNIQUE(domain, userAddress)
          );
        `);
        console.log('✅ Таблица chats создана');
      }

      if (!messagesTableExists) {
        db.exec(`
          CREATE TABLE IF NOT EXISTS messages (
            id TEXT PRIMARY KEY,
            chatId INTEGER NOT NULL,
            sender TEXT NOT NULL,
            text TEXT NOT NULL,
            timestamp TEXT DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (chatId) REFERENCES chats(id)
          );
        `);
        console.log('✅ Таблица messages создана');
      }
    };

    initializeDb(this.testnetDb, 'testnet');
    initializeDb(this.mainnetDb, 'mainnet');
  }

  // ==================== ВСПОМОГАТЕЛЬНЫЕ МЕТОДЫ ====================

  private getDatabase(isTestnet: boolean): Database.Database {
    return isTestnet ? this.testnetDb : this.mainnetDb;
  }

  // /stats — источник platform_zones_cache/platform_subdomains_cache
  // (ончейн-краулер, Group 3.3), не legacy zones/subdomains таблицы —
  // те не всегда актуальны на фоне decentralization-миграции. Только
  // status='active' (деактивированные не в счёт) и только mainnet —
  // testnet числа тут никому не интересны.
  private gatherStats(): {
    zonesTotal: number; zonesSbt: number; zonesProxy: number;
    subdomainsTotal: number; subdomainsSbt: number; subdomainsProxy: number;
    users: number;
  } {
    const db = this.getDatabase(false);

    const zones = db.prepare(`
      SELECT COUNT(*) as total,
             SUM(CASE WHEN isProxy = 1 THEN 1 ELSE 0 END) as proxy,
             SUM(CASE WHEN isProxy = 0 THEN 1 ELSE 0 END) as sbt
      FROM platform_zones_cache WHERE status = 'active'
    `).get() as { total: number; proxy: number | null; sbt: number | null };

    const subdomains = db.prepare(`
      SELECT COUNT(*) as total,
             SUM(CASE WHEN isProxy = 1 THEN 1 ELSE 0 END) as proxy,
             SUM(CASE WHEN isProxy = 0 THEN 1 ELSE 0 END) as sbt
      FROM platform_subdomains_cache WHERE status = 'active'
    `).get() as { total: number; proxy: number | null; sbt: number | null };

    const users = db.prepare(`SELECT COUNT(*) as count FROM users`).get() as { count: number };

    return {
      zonesTotal: zones.total,
      zonesSbt: zones.sbt || 0,
      zonesProxy: zones.proxy || 0,
      subdomainsTotal: subdomains.total,
      subdomainsSbt: subdomains.sbt || 0,
      subdomainsProxy: subdomains.proxy || 0,
      users: users.count,
    };
  }

  private generateMessageId(domain: string, userAddress: string): string {
    const combined = `${domain}_${userAddress}`;
    let hash = 0;
    for (let i = 0; i < combined.length; i++) {
      hash = ((hash << 5) - hash) + combined.charCodeAt(i);
      hash = hash & hash;
    }
    return Math.abs(hash).toString(36).substring(0, 8);
  }

  private isBotAvailable(): boolean {
    return !!(this.bot && this.ownerId);
  }

  private isGroupAvailable(): boolean {
    return !!(this.bot && this.subscriptions.some(s => s.subscriptionType === 'public' && s.isActive));
  }

  private formatNetwork(isTestnet: boolean): string {
    return isTestnet ? '🔬 <b>Сеть:</b> Testnet' : '🌐 <b>Сеть:</b> Mainnet';
  }

  private getTonviewerUrl(isTestnet: boolean): string {
    return isTestnet ? 'https://testnet.tonviewer.com' : 'https://tonviewer.com';
  }

  /**
   * Резолвит адрес в привязанный .ton домен (официальная TON DNS-коллекция
   * через toncenter, не наши зоны платформы) — 1:1 порт fetchDomain из
   * tma/src/components/ActiveAuctions/ActiveAuctions.tsx / resolveAddressToDomain
   * из tma/src/utils/tonUtils.ts, только на Node fetch вместо браузерного.
   * null — нет привязанного домена или запрос не удался; вызывающий код
   * фолбэчится на укороченный адрес, не считает null ошибкой.
   */
  private async resolveOwnerDomain(address: string, isTestnet: boolean): Promise<string | null> {
    if (!address) return null;
    try {
      const host = isTestnet ? 'testnet.toncenter.com' : 'toncenter.com';
      const apiKey = process.env.TONCENTER_API_KEY;

      const url = new URL(`https://${host}/api/v3/dns/records`);
      url.searchParams.set('wallet', address);
      url.searchParams.set('limit', '100');
      url.searchParams.set('offset', '0');
      if (apiKey) url.searchParams.set('api_key', apiKey);

      const response = await fetch(url.toString(), { signal: AbortSignal.timeout(5000) });
      if (!response.ok) return null;
      const data: any = await response.json();

      // Баг (живой случай 2026-11-26): nft_item_owner приходит RAW+UPPERCASE
      // ("0:4759B85B..."), address_book[].user_friendly — friendly-формат
      // ("UQBHWbhb..."), а address сюда может прилететь в любом из форматов
      // (friendly или raw+lowercase, нормализации адресов в проекте нет
      // единой, см. соседний комментарий у /api/admin/pending-actions).
      // Прямое === сравнение почти никогда не совпадало — домен молча не
      // резолвился, в уведомлениях были голые адреса вместо имён.
      // Нормализуем все три к raw+lowercase перед сравнением.
      const toRawLower = (a: string): string | null => {
        try { return Address.parse(a).toRawString().toLowerCase(); } catch { return null; }
      };
      const addressNorm = toRawLower(address);
      if (!addressNorm) return null;

      const domainFromRecords = data.records?.find(
        (r: any) => toRawLower(r.nft_item_owner) === addressNorm
      )?.domain;
      const domainFromAddressBook = (Object.values(data.address_book || {}) as any[]).find(
        (entry: any) => toRawLower(entry.user_friendly) === addressNorm
      )?.domain;

      return domainFromRecords || domainFromAddressBook || null;
    } catch {
      return null;
    }
  }

  /**
   * Ссылка на владельца в уведомлениях — раньше всегда укороченный адрес
   * (0x1234...5678), нечитаемо и никак не мотивирует комьюнити ("хочу
   * увидеть своё имя в уведомлении"). Теперь показывает привязанный .ton
   * домен, если он есть, адрес — только как фолбэк (см. Log.md 2026-08-10).
   */
  private async formatTonviewerLink(address: string, isTestnet: boolean): Promise<string> {
    const base = this.getTonviewerUrl(isTestnet);
    const domain = await this.resolveOwnerDomain(address, isTestnet);
    // toncenter уже отдаёт domain с ".ton" на конце (r.domain/entry.domain) —
    // слепое ${domain}.ton дублировало суффикс ("7707.ton.ton"). Срезаем
    // существующий суффикс перед тем, как добавить свой — верно независимо
    // от того, что именно вернул toncenter.
    const label = domain
      ? `${domain.replace(/\.ton$/i, '')}.ton`
      : `${address.slice(0, 6)}...${address.slice(-4)}`;
    return `<a href="${base}/${address}">${label}</a>`;
  }

  /** Портировано из MarketPage.tsx createGetGemsLink — тот же формат ссылки на карточку итема. */
  private getGetGemsLink(collectionAddress: string, nftAddress: string, isTestnet: boolean): string | null {
    if (!collectionAddress || !nftAddress) return null;
    try {
      const convertedCollection = Address.parse(collectionAddress).toString({ testOnly: isTestnet, urlSafe: true, bounceable: false });
      const convertedNft = Address.parse(nftAddress).toString({ testOnly: isTestnet, urlSafe: true, bounceable: false });
      const base = isTestnet ? 'https://testnet.getgems.io' : 'https://getgems.io';
      return `${base}/collection/${convertedCollection}/${convertedNft}`;
    } catch (error) {
      console.error('❌ Ошибка создания ссылки GetGems:', error);
      return null;
    }
  }

  /** URL сгенерированной картинки зоны/субдомена (builder-api generator.py), либо null если имя не распознано. */
  private getNotificationImageUrl(name: string, isProxy: boolean): string | null {
    if (!name) return null;
    const parts = name.replace(/\.ton$/i, '').split('.');

    if (parts.length === 1) {
      // Зона: "pension" из "pension.ton"
      const zonePart = encodeURIComponent(parts[0]!);
      return isProxy
        ? `${API_PAYLOAD_URL}/api/v1/proxy/metadata/ton/${zonePart}.png`
        : `${API_PAYLOAD_URL}/api/v1/sbt-subdomain/metadata/ton/${zonePart}.png`;
    }

    // Субдомен: sub.zone(.ton) — первая часть сабдомен, остальное — зона.
    // TON-домены допускают юникод в имени — без encodeURIComponent сырые
    // байты в пути URL Telegram (который сам скачивает фото по этому URL)
    // не мог получить, sendPhoto падал и уходил в текстовый fallback.
    const subName = encodeURIComponent(parts[0]!);
    const effectiveZone = parts.slice(1).map(encodeURIComponent).join('.') || subName;

    return isProxy
      ? `${API_PAYLOAD_URL}/api/v1/subdomain/metadata/ton/${effectiveZone}/${subName}.png`
      : `${API_PAYLOAD_URL}/api/v1/sbt-subdomain/metadata/ton/${effectiveZone}/${subName}.png`;
  }

  /**
   * Отправляет фото с подписью одному чату. Если фото не отправилось (или
   * его нет) — fallback на текст.
   *
   * Раньше передавали photoUrl напрямую строкой — в этом режиме Telegram
   * сам идёт скачивать картинку с нашего сервера, и это молча падало (catch
   * глотал причину без e.message) без единой строки диагностики почему;
   * юзер вместо картинки видел обычный текст с телеграмным веб-превью по
   * первой ссылке в тексте (на tonviewer). Сами скачиваем картинку и шлём
   * её как Buffer — так Telegram не ходит на наш сервер сам, устраняет
   * целый класс непрозрачных сетевых причин отказа с их стороны.
   */
  private async sendPhotoWithCaption(
    chatId: string,
    photoUrl: string | null,
    caption: string,
    inlineKeyboard?: any
  ): Promise<void> {
    const options: any = {
      parse_mode: 'HTML',
      ...(inlineKeyboard ? { reply_markup: { inline_keyboard: inlineKeyboard } } : {}),
    };

    if (photoUrl) {
      try {
        const response = await fetch(photoUrl, { signal: AbortSignal.timeout(10000) });
        if (!response.ok) throw new Error(`image fetch failed: HTTP ${response.status}`);
        const buffer = Buffer.from(await response.arrayBuffer());

        await (this.bot! as any).sendPhoto(
          chatId,
          buffer,
          { caption, ...options },
          { filename: 'preview.png', contentType: response.headers.get('content-type') || 'image/png' }
        );
        return;
      } catch (e: any) {
        console.warn(`⚠️ Не удалось отправить фото (${photoUrl}) в чат ${chatId}, fallback на текст:`, e?.message || e);
      }
    }

    await this.bot!.sendMessage(chatId, caption, options);
  }

  // ==================== ИНИЦИАЛИЗАЦИЯ БОТА ====================

  private initializeBot(): void {
    const token = process.env.TELEGRAM_BOT_TOKEN;

    if (!token) {
      console.warn('⚠️ TELEGRAM_BOT_TOKEN не установлен. Telegram бот отключен.');
      return;
    }

    try {
      this.bot = new TelegramBot(token, {
        polling: true
      });
      this.botId = parseInt(token.split(':')[0] || '', 10) || null;

      this.setupHandlers();
      console.log('✅ Telegram Bot инициализирован и запущен');

      this.setupBotMenu();

      this.sendTestNotification();

      // Промо-рассылка "зарегайся и получи SBT-зону бесплатно" — раз в 24
      // часа во все чаты с активной public-подпиской (не только один раз в
      // /start), см. sendPublicPromoNotification.
      const PROMO_BROADCAST_INTERVAL_MS = 24 * 60 * 60 * 1000;
      setInterval(() => {
        this.sendPublicPromoNotification();
      }, PROMO_BROADCAST_INTERVAL_MS);
    } catch (error) {
      console.error('❌ Ошибка инициализации Telegram бота:', error);
    }
  }

  private async sendTestNotification(): Promise<void> {
    if (!this.isBotAvailable()) return;

    try {
      await this.bot!.sendMessage(
        this.ownerId,
        `${LANG.ru.testNotification}\nВремя: ${new Date().toLocaleString('ru-RU')}\nБазы данных: ✅ Testnet, ✅ Mainnet\nПодписок: ${this.subscriptions.length}`,
        { parse_mode: 'HTML' }
      );
      console.log('✅ Тестовое уведомление отправлено');
    } catch (error: unknown) {
      if (error instanceof Error && 'response' in error) {
        const axiosError = error as { response: { data: any; status: number } };
        console.error(axiosError.response.data);
      } else if (error instanceof Error) {
        console.error(error.message);
      } else {
        console.error('Unknown error:', error);
      }
    }
  }

  // ==================== ОБРАБОТЧИКИ КОМАНД ====================

  private setupHandlers(): void {
    if (!this.bot) return;

    // Отладка всех сообщений
    this.bot.on('message', (msg: TelegramMessage) => {
      console.log(`📨 [DEBUG] Сообщение получено: chatId=${msg.chat.id}, text=${msg.text?.substring(0, 50)}`);
    });

    // /start
    this.bot.onText(/\/start/, (msg: TelegramMessage) => {
      const chatId = msg.chat.id;
      const chatIdStr = chatId.toString();
      const isSubscribed = this.subscriptions.some(s => s.chatId === chatIdStr && s.isActive);
      const $ = this.t(chatIdStr);

      const startMessage = `
${$.startTitle}

${$.promoBanner}

${$.startDesc}

${$.startCommands}

${$.startHowTo}

${$.startWebApp} ${DeeplinkUtils.generateHomeLink()}

${$.startSubStatus} ${isSubscribed ? $.active : $.inactive}
      `.trim();

      const inlineKeyboard = [
        [
          { text: $.btnRegisterPromo, url: DeeplinkUtils.generateHomeLink() }
        ],
        [
          { text: $.btnOpenSubdom, url: DeeplinkUtils.generateHomeLink() }
        ],
        // Три статистические кнопки друг под другом одним блоком (по месту
        // среди остальных кнопок — юзер попросил именно так, не вперемешку
        // с непарными действиями): платформа → подписки/система → security.
        [
          { text: $.btnStats, callback_data: 'cmd_stats' }
        ],
        [
          { text: $.btnStatus, callback_data: 'cmd_status' }
        ],
        [
          { text: $.btnSecurityStats, callback_data: 'cmd_security_stats' }
        ],
        [
          { text: $.btnStartTutorial, url: DeeplinkUtils.generateTutorialLink() }
        ],
        [
          { text: $.btnReportBug, callback_data: 'cmd_report_bug' }
        ],
        [
          { text: $.btnConnectChat, callback_data: 'cmd_connect_chat' }
        ],
        [
          { text: $.btnOperator, callback_data: 'cmd_operator' }
        ],
        [
          { text: $.btnSubscribe, callback_data: 'cmd_subscribe' },
          { text: $.btnUnsubscribe, callback_data: 'cmd_unsubscribe' }
        ],
        [
          { text: $.btnLang, callback_data: 'cmd_lang' }
        ],
      ];

      this.bot!.sendMessage(chatId, startMessage, {
        parse_mode: 'HTML',
        reply_markup: { inline_keyboard: inlineKeyboard }
      });
    });

    // /subscribe
    this.bot.onText(/\/subscribe/, (msg: TelegramMessage) => {
      const chatId = msg.chat.id.toString();
      const chatType = (msg.chat as any).type || 'private';
      const subType = chatId === this.ownerId ? 'owner' : 'public';
      this.addSubscription(chatId, chatType, subType);
      const $ = this.t(chatId);
      this.bot!.sendMessage(msg.chat.id, `${$.subscribedAs} <b>${subType}</b>.\n\n${$.subWillReceive}`, { parse_mode: 'HTML' });
    });

    // /unsubscribe
    this.bot.onText(/\/unsubscribe/, (msg: TelegramMessage) => {
      const chatId = msg.chat.id.toString();
      this.removeSubscription(chatId);
      const $ = this.t(chatId);
      this.bot!.sendMessage(msg.chat.id, $.unsubscribed);
    });

    // /status
    this.bot.onText(/\/status/, (msg: TelegramMessage) => {
      const chatId = msg.chat.id.toString();
      const subs = this.subscriptions.filter(s => s.chatId === chatId);
      const allSubs = this.subscriptions.map(s => `• <code>${s.chatId}</code> (${s.chatType}, ${s.subscriptionType}, ${s.lang})`).join('\n');
      const $ = this.t(chatId);

      this.bot!.sendMessage(
        msg.chat.id,
        `${$.statusTitle}\n\n${$.statusBot}: <b>${$.statusActive}</b>\n${$.statusOwner}: <code>${this.ownerId || $.statusNotSet}</code>\n${$.statusYourId}: <code>${chatId}</code>\n${$.statusSubscribed}: ${subs.length > 0 ? $.statusYes : $.statusNo}\n\n<b>${$.statusAllSubs} (${this.subscriptions.length}):</b>\n${allSubs || 'нет'}\n\n${$.statusTime}: ${new Date().toLocaleString('ru-RU')}`,
        { parse_mode: 'HTML' }
      );
    });

    // /help — список всех команд с пояснениями
    this.bot.onText(/\/help/, (msg: TelegramMessage) => {
      const chatId = msg.chat.id;
      const $ = this.t(chatId.toString());
      this.bot!.sendMessage(chatId, `${$.helpTitle}\n\n${$.helpBody}`, { parse_mode: 'HTML' });
    });

    // /stats — сводка по платформе, из platform_*_cache (см. gatherStats).
    this.bot.onText(/\/stats/, (msg: TelegramMessage) => {
      this.sendStatsMessage(msg.chat.id);
    });

    // /report_bug — следующее текстовое сообщение этого чата уйдёт админу
    // целиком (см. bugReportPending + handleBugReportSubmission ниже).
    this.bot.onText(/\/report_bug/, (msg: TelegramMessage) => {
      this.promptBugReport(msg.chat.id);
    });

    // callback_query — обрабатываем кнопки меню
    this.bot.on('callback_query', async (callbackQuery: TelegramCallbackQuery) => {
      try {
        const data = callbackQuery.data;
        const chatId = callbackQuery.message?.chat.id;
        const messageId = callbackQuery.message?.message_id;

        if (!data || !chatId || !messageId) return;

        const chatIdStr = chatId.toString();
        const $ = this.t(chatIdStr);

        console.log(`📨 Callback получен: ${data}`);

        if (data === 'cmd_subscribe') {
          const chatType = callbackQuery.message?.chat.type || 'private';
          const subType = chatIdStr === this.ownerId ? 'owner' : 'public';
          this.addSubscription(chatIdStr, chatType, subType);
          await this.bot!.sendMessage(chatId, `${$.subscribedAs} <b>${subType}</b>.\n\n${$.subWillReceive}`, { parse_mode: 'HTML' });
        } else if (data === 'cmd_unsubscribe') {
          this.removeSubscription(chatIdStr);
          await this.bot!.sendMessage(chatId, $.unsubscribed);
        } else if (data === 'cmd_status') {
          const subs = this.subscriptions.filter(s => s.chatId === chatIdStr);
          const allSubs = this.subscriptions.map(s => `• <code>${s.chatId}</code> (${s.chatType}, ${s.subscriptionType}, ${s.lang})`).join('\n');
          await this.bot!.sendMessage(chatId, `${$.statusTitle}\n\n${$.statusYourId}: <code>${chatId}</code>\n${$.statusSubscribed}: ${subs.length > 0 ? $.statusYes : $.statusNo}\n\n<b>${$.statusAllSubs} (${this.subscriptions.length}):</b>\n${allSubs || 'нет'}\n\n${$.statusTime}: ${new Date().toLocaleString('ru-RU')}`, { parse_mode: 'HTML' });
        } else if (data === 'cmd_lang') {
          const currentLang = this.getLang(chatIdStr);
          const newLang = currentLang === 'ru' ? 'en' : 'ru';
          this.setLang(chatIdStr, newLang);
          const msg = newLang === 'ru' ? LANG.ru.langChangedRu : LANG.en.langChangedEn;
          await this.bot!.sendMessage(chatId, msg);
          await this.setupBotMenu();
        } else if (data === 'cmd_stats') {
          await this.sendStatsMessage(chatId);
        } else if (data === 'cmd_security_stats') {
          await this.sendSecurityStatsMessage(chatId);
        } else if (data === 'cmd_report_bug') {
          await this.promptBugReport(chatId);
        } else if (data === 'cmd_connect_chat') {
          const instructions = `
${$.connectTitle}

${$.connectStep1}

${$.connectStep2}

${$.connectStep3}

${$.connectStep4}

${$.connectWarning}
          `.trim();
          await this.bot!.sendMessage(chatId, instructions, { parse_mode: 'HTML' });
        } else if (data === 'cmd_operator') {
          this.operatorPending.delete(chatId);
          await this.bot!.sendMessage(chatId, $.operatorMenuText, {
            reply_markup: {
              inline_keyboard: [
                [{ text: $.btnOpProfile, callback_data: 'cmd_op_profile' }],
                [{ text: $.btnOpTorrent, callback_data: 'cmd_op_torrent' }],
                [{ text: $.btnOpSite, callback_data: 'cmd_op_site' }],
                [{ text: $.btnOpTraffic, callback_data: 'cmd_op_traffic' }],
              ],
            },
          });
        } else if (data === 'cmd_op_traffic') {
          this.trafficRequestContext.delete(chatId);
          this.operatorPending.set(chatId, 'traffic-domain');
          await this.bot!.sendMessage(chatId, $.promptTrafficDomain);
        } else if (data === 'cmd_op_profile') {
          this.operatorPending.set(chatId, 'profile');
          await this.bot!.sendMessage(chatId, $.promptProfileDomain);
        } else if (data === 'cmd_op_torrent') {
          this.operatorPending.delete(chatId);
          await this.bot!.sendMessage(chatId, $.torrentMenuText, {
            reply_markup: {
              inline_keyboard: [
                [{ text: $.btnTorrentUpload, url: DeeplinkUtils.generateCreateTorrentLink() }],
                [{ text: $.btnTorrentDownload, callback_data: 'cmd_op_torrent_download' }],
              ],
            },
          });
        } else if (data === 'cmd_op_torrent_download') {
          this.operatorPending.set(chatId, 'torrent-download');
          await this.bot!.sendMessage(chatId, $.promptTorrentDomain);
        } else if (data === 'cmd_op_site') {
          this.operatorPending.delete(chatId);
          await this.bot!.sendMessage(chatId, $.siteMenuText, {
            reply_markup: { inline_keyboard: [[{ text: '🌐 Invis', url: 'https://invis.5-129-207-156.sslip.io/' }]] },
          });
        } else if (data.startsWith('reply_')) {
          await this.handleReplyCallback(callbackQuery);
        } else if (data.startsWith('report_')) {
          await this.handleContentReport(callbackQuery);
        }

        await this.bot!.answerCallbackQuery(callbackQuery.id);
      } catch (error) {
        console.error('❌ Ошибка при обработке callback:', error);
      }
    });

    // Обработчик текстовых сообщений (для ответов техподдержки)
    this.bot.on('message', async (msg: any) => {
      try {
        if (msg.text && msg.text.startsWith('/')) return;

        console.log(`📨 Получено сообщение в чате ${msg.chat.id}: ${msg.text?.substring(0, 50)}...`);

        if (this.bugReportPending.has(msg.chat.id) && msg.text) {
          await this.handleBugReportSubmission(msg);
          return;
        }

        if (this.operatorPending.has(msg.chat.id) && msg.text) {
          await this.handleOperatorDomainInput(msg);
          return;
        }

        const context = this.replyContext.get(msg.chat.id);

        if (context && msg.text) {
          console.log(`✅ Найден активный контекст! Обрабатываем как ответ техподдержки...`);
          await this.handleSupportReply(msg);
        } else if (msg.reply_to_message && msg.text && msg.reply_to_message.from?.id === this.botId) {
          // Раньше тут проверялся только сам факт reply_to_message — юзер,
          // отвечающий кому-то ДРУГОМУ в общем чате (не боту), тоже попадал
          // сюда, контекста для него закономерно не было, и в чат летело
          // "Контекст не найден" на ровном месте. Теперь реагируем только на
          // реальный reply именно на сообщение бота.
          console.log(`📨 Это ответ на сообщение бота ${msg.reply_to_message.message_id}`);
          await this.handleSupportReply(msg);
        } else {
          console.log(`❌ Нет активного контекста и не ответ на сообщение`);

          if (msg.chat.id.toString() === this.ownerId && msg.text) {
            console.log(`ℹ️ Сообщение от владельца без контекста: ${msg.text}`);
            if (this.bot) {
              await this.bot.sendMessage(msg.chat.id, LANG.ru.replyHelp);
            }
          }
        }
      } catch (error) {
        console.error('❌ Ошибка при обработке сообщения:', error);
      }
    });

    this.bot.on('polling_error', (error: any) => {
      if (error.message?.includes('ESOCKETTIMEDOUT') || error.message?.includes('ETIMEDOUT')) {
        return;
      }
      // 502/504 от api.telegram.org на getUpdates — временный сбой на
      // стороне Telegram (не нашего сервера), проходит сам собой на
      // следующем цикле поллинга. node-telegram-bot-api кладёт в error.response
      // весь IncomingMessage целиком (сотни свойств, TLS-сокет и т.д.) —
      // console.error(error) печатал это ЦЕЛИКОМ на каждый такой сбой,
      // раздувая логи до бессмысленного объёма (проверено: ~193 таких дампа
      // дали ~50 тысяч строк из 55 тысяч в subdom_logs.txt). Одна короткая
      // строка вместо этого достаточно — сам факт всё равно виден в логе.
      const status = error.response?.statusCode;
      if (error.code === 'ETELEGRAM' && (status === 502 || status === 504)) {
        console.warn(`⚠️ Telegram polling: временный ${status} от api.telegram.org (getUpdates), пропускаем`);
        return;
      }
      console.error('❌ Ошибка Telegram polling:', error);
    });
  }

  // Общий код /stats и кнопки "Статистика платформы" в /start (cmd_stats) —
  // раньше был только внутри onText(/\/stats/), кнопка callback_query такого
  // текста не видит, нужен отдельно вызываемый метод.
  private async sendStatsMessage(chatId: number): Promise<void> {
    const $ = this.t(chatId.toString());
    try {
      const s = this.gatherStats();
      const message = `
${$.statsTitle}

${$.statsZonesTotal}: <b>${s.zonesTotal}</b>
   ${$.statsZonesSbt}: ${s.zonesSbt}
   ${$.statsZonesProxy}: ${s.zonesProxy}

${$.statsSubdomainsTotal}: <b>${s.subdomainsTotal}</b>
   ${$.statsSubdomainsSbt}: ${s.subdomainsSbt}
   ${$.statsSubdomainsProxy}: ${s.subdomainsProxy}

${$.statsUsers}: <b>${s.users}</b>

${$.statsTime}: ${new Date().toLocaleString('ru-RU')}
      `.trim();
      await this.bot!.sendMessage(chatId, message, { parse_mode: 'HTML' });
    } catch (error) {
      console.error('❌ Ошибка при сборе статистики:', error);
    }
  }

  // Кнопка "Кибербезопасность" — сводка по банам со всей инфраструктуры
  // (subdom-app читается напрямую из смонтированной fail2ban.sqlite3,
  // subdom-api — из последнего пуша, см. fail2banStats.ts). Никаких per-ban
  // сообщений сюда больше не шлётся (см. Kanban subdom, 2026-09-12 —
  // telegram-notify action убран из jail'ов именно из-за флуда), это
  // единственный канал по банам. Намеренно НЕ показываем, с какого именно
  // сервера какой jail — по прямому требованию юзера: название/топология
  // инфраструктуры (Aeza/Timeweb) не должна светиться нигде, где это могут
  // прочитать (в т.ч. случайным скриншотом) — это подсказка пентестеру/
  // атакующему. Считаем по jail-агрегату сразу со всех источников разом.
  private async sendSecurityStatsMessage(chatId: number): Promise<void> {
    const $ = this.t(chatId.toString());
    try {
      const servers = getAllSecurityStats();
      if (servers.length === 0) {
        await this.bot!.sendMessage(chatId, `${$.securityStatsTitle}\n\n${$.securityStatsNoData}`, { parse_mode: 'HTML' });
        return;
      }

      const byJail = new Map<string, { last1d: number; last7d: number; last30d: number }>();
      let currentlyBanned = 0;
      let latestUpdate = 0;
      for (const s of servers) {
        currentlyBanned += s.currentlyBanned;
        latestUpdate = Math.max(latestUpdate, new Date(s.updatedAt).getTime());
        for (const j of s.jails) {
          const acc = byJail.get(j.jail) || { last1d: 0, last7d: 0, last30d: 0 };
          acc.last1d += j.last1d;
          acc.last7d += j.last7d;
          acc.last30d += j.last30d;
          byJail.set(j.jail, acc);
        }
      }

      const jailLines = Array.from(byJail.entries())
        .map(
          ([jail, c]) =>
            `   <b>${categorizeJail(jail)}</b> — ${$.securityStatsPeriod1d}: ${c.last1d}, ${$.securityStatsPeriod7d}: ${c.last7d}, ${$.securityStatsPeriod30d}: ${c.last30d}`
        )
        .join('\n');

      const message = `
${$.securityStatsTitle}

${jailLines || '   —'}

${$.securityStatsCurrentlyBanned}: <b>${currentlyBanned}</b>
${$.securityStatsUpdatedAt}: ${new Date(latestUpdate).toLocaleString('ru-RU')}

<a href="${DeeplinkUtils.generateHallOfShameLink()}">${$.securityStatsHallOfShameLink}</a>
      `.trim();

      await this.bot!.sendMessage(chatId, message, { parse_mode: 'HTML', disable_web_page_preview: true });
    } catch (error) {
      console.error('❌ Ошибка при сборе security-статистики:', error);
    }
  }

  // Общий код /report_bug и кнопки "Сообщить о баге" в /start (cmd_report_bug)
  // — по той же причине, что и sendStatsMessage выше.
  private async promptBugReport(chatId: number): Promise<void> {
    const $ = this.t(chatId.toString());
    this.bugReportPending.add(chatId);
    await this.bot!.sendMessage(chatId, $.reportBugPrompt);
  }

  // ==================== ОБРАБОТКА REPLY / SUPPORT ====================

  // Юзер прислал текст после /report_bug — уходит владельцу боту с кнопкой
  // "Ответить" (тот же паттерн, что и sendNewMessageNotification), контекст
  // ответа хранит raw chatId репортера (BugReportContext), не domain/address.
  private async handleBugReportSubmission(msg: any): Promise<void> {
    const chatId = msg.chat.id;
    this.bugReportPending.delete(chatId);
    const $ = this.t(chatId.toString());

    try {
      const reportId = `bug_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
      const bugReportUsername = msg.from?.username
        ? `@${msg.from.username}`
        : (msg.from?.first_name || String(chatId));

      this.messageContexts.set(reportId, { bugReportChatId: chatId, bugReportUsername });
      if (this.messageContexts.size > 100) {
        const keys = Array.from(this.messageContexts.keys());
        for (let i = 0; i < 50; i++) {
          const key = keys[i];
          if (key) this.messageContexts.delete(key);
        }
      }

      const text = String(msg.text || '');
      const message = `
${LANG.ru.reportBugTitle}

${LANG.ru.reportBugFrom}: ${bugReportUsername} (<code>${chatId}</code>)

💬 Текст:
${text.substring(0, 1000)}${text.length > 1000 ? '...' : ''}
      `.trim();

      const inlineKeyboard = [[{ text: LANG.ru.btnReply, callback_data: `reply_${reportId}` }]];

      if (this.bot) {
        await this.bot.sendMessage(this.ownerId, message, {
          parse_mode: 'HTML',
          reply_markup: { inline_keyboard: inlineKeyboard },
        });
        await this.bot.sendMessage(chatId, $.reportBugSent);
      }
    } catch (error) {
      console.error('❌ Ошибка при отправке баг-репорта:', error);
    }
  }

  // Юзер ввёл домен после кнопки "Профиль" или "Скачать" в меню "Оператор"
  // (см. operatorPending выше) — дальше просто генерируем готовый диплинк,
  // саму страницу (AvatarSecretPage/CreateTorrentPage) открывает мини-апп,
  // здесь никакого резолва адреса/bagID не происходит.
  private async handleOperatorDomainInput(msg: any): Promise<void> {
    const chatId = msg.chat.id;
    const kind = this.operatorPending.get(chatId);
    this.operatorPending.delete(chatId);
    const $ = this.t(chatId.toString());

    // "traffic-value" — юзер уже прошёл шаг с доменом (см. ниже), сейчас
    // вводит произвольный адрес/ADNL/bagID, не домен — доменная валидация
    // тут неприменима и ломала бы, например, raw-адреса без точек.
    if (kind === 'traffic-value') {
      await this.handleTrafficValueInput(chatId, String(msg.text || '').trim(), $);
      return;
    }

    const domain = String(msg.text || '').trim().toLowerCase();
    if (!domain.includes('.') || domain.split('.').some((part) => !part)) {
      await this.bot!.sendMessage(chatId, $.invalidDomainInput);
      return;
    }

    if (kind === 'profile') {
      const link = DeeplinkUtils.generateAvatarSecretLink(domain);
      await this.bot!.sendMessage(chatId, $.profileLinkReady.replace('{domain}', domain), {
        reply_markup: { inline_keyboard: [[{ text: $.btnOpProfile, url: link }]] },
      });
    } else if (kind === 'torrent-download') {
      const link = DeeplinkUtils.generateTorrentDownloadLinkForDomain(domain);
      const baseText = $.torrentLinkReady.replace('{domain}', domain);
      const keyboard = [[{ text: $.btnTorrentDownload, url: link }]];

      // Обогащаем блокчейн-профилем (аватар/название/описание/категория) —
      // раньше здесь не было никакого резолва домена, просто текст+кнопка
      // "наугад". Резолв может не сработать (домен не найден, сетевая
      // проблема) — в этом случае падаем назад на старое поведение
      // (текст+кнопка без фото), не показываем юзеру ошибку резолва ради
      // чисто вспомогательной карточки. Только mainnet, по тому же решению,
      // что и у соседнего "Попросить трафик" (операторское меню не ведёт
      // network бота per-chat).
      try {
        const resolved = await resolveDomainNftAddress(domain, false);
        if (resolved) {
          const profile = await fetchAllOwnerDnsText(resolved.nftAddress, false);
          const fieldLines = [
            profile.title ? `${$.fieldTitle}: ${profile.title}` : null,
            profile.description ? `${$.fieldDescription}: ${profile.description}` : null,
            profile.category ? `${$.fieldCategory}: ${profile.category}` : null,
          ].filter(Boolean);
          const caption = fieldLines.length ? `${baseText}\n\n${fieldLines.join('\n')}` : baseText;
          await this.sendPhotoWithCaption(chatId.toString(), profile.picture || profile.icon, caption, keyboard);
          return;
        }
      } catch (error) {
        console.error('❌ Ошибка резолва блокчейн-профиля для торрент-диплинка:', error);
      }

      await this.bot!.sendMessage(chatId, baseText, { reply_markup: { inline_keyboard: keyboard } });
    } else if (kind === 'traffic-domain') {
      await this.handleTrafficDomainInput(chatId, domain, $);
    }
  }

  // Шаг 1 "Попросить трафик": юзер ввёл имя SBT-субдомена — ищем его в
  // mainnet-кэше краулера (platform_subdomains_cache, см. server-sqlite.ts/
  // crawler.ts) и, если найден, запоминаем владельца и переходим к шагу 2
  // (ввод адреса/ADNL/bagID). Только mainnet — тот же выбор, что и у
  // публичной /stats, testnet-домены тут никому не интересны.
  private async handleTrafficDomainInput(chatId: number, domain: string, $: typeof LANG.ru): Promise<void> {
    const row = this.mainnetDb
      .prepare(`SELECT ownerAddress FROM platform_subdomains_cache WHERE LOWER(name) = ? AND itemType = 'sbt_subdomain' AND status = 'active'`)
      .get(domain) as { ownerAddress: string | null } | undefined;

    if (!row?.ownerAddress) {
      await this.bot!.sendMessage(chatId, $.trafficDomainNotFound);
      return;
    }

    this.trafficRequestContext.set(chatId, { domain, ownerAddress: row.ownerAddress });
    this.operatorPending.set(chatId, 'traffic-value');
    await this.bot!.sendMessage(chatId, $.promptTrafficValue.replace('{domain}', domain));
  }

  // Шаг 2 "Попросить трафик": юзер ввёл сам адрес/ADNL/bagID — сохраняем
  // заявку (переживает рестарт бота, в отличие от in-memory Map выше) и,
  // если владелец уже подтвердил свой Telegram (telegram_wallet_links, см.
  // server-sqlite.ts /api/users/link-telegram), шлём ему личное уведомление.
  // Принятие/отклонение заявки владельцем пока не реализовано — MVP.
  private async handleTrafficValueInput(chatId: number, requestedValue: string, $: typeof LANG.ru): Promise<void> {
    const context = this.trafficRequestContext.get(chatId);
    this.trafficRequestContext.delete(chatId);
    if (!context || !requestedValue) return;

    const { domain, ownerAddress } = context;
    const { ownerNotified } = await this.createTrafficRequest(this.mainnetDb, {
      domain,
      ownerAddress,
      requestedValue,
      requesterChatId: String(chatId),
    });
    await this.bot!.sendMessage(chatId, ownerNotified ? $.trafficRequestSent : $.trafficRequestOwnerNotLinked);
  }

  // Общая точка записи заявки "Попросить трафик" — дёргается и из бота (см.
  // handleTrafficValueInput выше, requesterChatId), и с веб-страницы Manager
  // "Запросы" (POST /api/traffic/requests в server-sqlite.ts, requesterAddress) —
  // один источник истины, чтобы не разойтись в логике между двумя входами.
  async createTrafficRequest(
    db: Database.Database,
    params: { domain: string; ownerAddress: string; requestedValue: string; requesterChatId?: string; requesterAddress?: string }
  ): Promise<{ ownerNotified: boolean }> {
    const { domain, ownerAddress, requestedValue, requesterChatId, requesterAddress } = params;
    db.prepare(
      `INSERT INTO traffic_requests (domain, ownerAddress, requesterChatId, requesterAddress, requestedValue) VALUES (?, ?, ?, ?, ?)`
    ).run(domain, ownerAddress, requesterChatId ?? null, requesterAddress ?? null, requestedValue);

    if (!this.isBotAvailable()) return { ownerNotified: false };

    const ownerLink = db
      .prepare('SELECT chatId FROM telegram_wallet_links WHERE walletAddress = ?')
      .get(ownerAddress.toLowerCase()) as { chatId: string } | undefined;
    if (!ownerLink?.chatId) return { ownerNotified: false };

    try {
      const owner$ = this.t(ownerLink.chatId);
      await this.bot!.sendMessage(ownerLink.chatId, `${owner$.trafficRequestNotifTitle}\n\n${domain}\n<code>${requestedValue}</code>`, {
        parse_mode: 'HTML',
      });
      return { ownerNotified: true };
    } catch (error) {
      console.error('❌ Ошибка при отправке личного уведомления о заявке на трафик:', error);
      return { ownerNotified: false };
    }
  }

  private async handleReplyCallback(callbackQuery: TelegramCallbackQuery): Promise<void> {
    try {
      const data = callbackQuery.data;
      const chatId = callbackQuery.message?.chat.id;
      const messageId = callbackQuery.message?.message_id;

      if (!data || !chatId || !messageId) return;

      if (data.startsWith('reply_')) {
        await this.handleReplyCallbackData(data, chatId, messageId);
      }

      if (this.bot) {
        await this.bot.answerCallbackQuery(callbackQuery.id);
      }
    } catch (error) {
      console.error('❌ Ошибка при обработке callback:', error);
    }
  }

  // --- ЖАЛОБА / "СКРЫТЬ КОНТЕНТ" (кнопка под паблик-уведомлениями о смене
  // профиля/DNS-записей) --- Считаем только mainnetDb — жалобы на testnet-
  // контент не имеют смысла как повод для реальной модерации. Один
  // telegram-юзер засчитывается в reportCount только один раз на домен
  // (reporterIds), повторные клики просто повторно правят то же сообщение.
  private async handleContentReport(callbackQuery: TelegramCallbackQuery): Promise<void> {
    try {
      const data = callbackQuery.data;
      const chatId = callbackQuery.message?.chat.id;
      const messageId = callbackQuery.message?.message_id;
      const reporterId = callbackQuery.from?.id;

      if (!data || !chatId || !messageId) return;
      const domain = data.slice('report_'.length);
      if (!domain) return;

      const existing = this.mainnetDb.prepare('SELECT * FROM content_reports WHERE domain = ?').get(domain) as
        { id: number; reportCount: number; reporterIds: string; adminNotifiedAt: string | null } | undefined;
      const reporterIds: number[] = existing ? JSON.parse(existing.reporterIds || '[]') : [];
      const alreadyReported = reporterId !== undefined && reporterIds.includes(reporterId);

      if (!alreadyReported && reporterId !== undefined) {
        reporterIds.push(reporterId);
        if (existing) {
          this.mainnetDb.prepare(
            `UPDATE content_reports SET reportCount = reportCount + 1, reporterIds = ?, lastReportedAt = CURRENT_TIMESTAMP WHERE domain = ?`
          ).run(JSON.stringify(reporterIds), domain);
        } else {
          this.mainnetDb.prepare(
            `INSERT INTO content_reports (domain, reportCount, reporterIds, lastReportedAt) VALUES (?, 1, ?, CURRENT_TIMESTAMP)`
          ).run(domain, JSON.stringify(reporterIds));
        }
      }

      // Правим само сообщение — снимаем кнопки, чтобы по кругу не жали и не
      // накручивали (reporterIds и так дедуплицирует счётчик, но кнопки
      // после первого клика уже не нужны никому).
      const noticeText = LANG.ru.contentReportAccepted;
      try {
        if (callbackQuery.message?.photo) {
          await (this.bot as any)!.editMessageCaption(noticeText, { chat_id: chatId, message_id: messageId, reply_markup: { inline_keyboard: [] } });
        } else {
          await (this.bot as any)!.editMessageText(noticeText, { chat_id: chatId, message_id: messageId, reply_markup: { inline_keyboard: [] } });
        }
      } catch {
        /* сообщение могли уже отредактировать по другому клику — не критично */
      }

      const updated = this.mainnetDb.prepare('SELECT * FROM content_reports WHERE domain = ?').get(domain) as
        { reportCount: number; adminNotifiedAt: string | null } | undefined;

      if (updated && updated.reportCount >= 5 && !updated.adminNotifiedAt) {
        this.mainnetDb.prepare(`UPDATE content_reports SET adminNotifiedAt = CURRENT_TIMESTAMP WHERE domain = ?`).run(domain);
        const $ = LANG.ru;
        await this.bot!.sendMessage(
          this.ownerId,
          `${$.contentReportsAlertTitle}\n\n${this.domainFieldLabel($, domain)}: <a href="tonsite://${domain}">${domain}</a>\n${$.fieldReportCount}: <b>${updated.reportCount}</b>\n\n${$.fieldTime}: ${new Date().toLocaleString('ru-RU')}`,
          { parse_mode: 'HTML' }
        );
      }
    } catch (error) {
      console.error('❌ Ошибка при обработке жалобы на контент:', error);
    }
  }

  private async handleReplyCallbackData(data: string, chatId: number, messageId: number): Promise<void> {
    const parts = data.split('_');
    if (parts.length !== 2 || parts[0] !== 'reply') {
      console.error('❌ Неверный формат callback_data:', data);
      return;
    }

    const contextId = parts[1];
    if (!contextId) {
      console.error('❌ contextId не определен');
      return;
    }
    const context = this.messageContexts.get(contextId);

    if (!context) {
      console.error('❌ Контекст не найден для ID:', contextId);
      if (this.bot) {
        await this.bot.sendMessage(chatId, LANG.ru.replyNotFound, { parse_mode: 'HTML' });
      }
      return;
    }

    const $ = this.t(chatId.toString());

    if (this.replyContextTimeouts.has(chatId)) {
      clearTimeout(this.replyContextTimeouts.get(chatId)!);
    }
    this.replyContext.set(chatId, context);
    const timeout = setTimeout(() => {
      console.log(`⏰ Таймаут контекста для чата ${chatId}`);
      this.replyContext.delete(chatId);
      this.replyContextTimeouts.delete(chatId);
      if (this.bot) {
        this.bot.sendMessage(chatId, $.replyTimeout);
      }
    }, 10 * 60 * 1000);
    this.replyContextTimeouts.set(chatId, timeout);

    if (isBugReportContext(context)) {
      console.log(`💬 Обработка ответа на баг-репорт от ${context.bugReportUsername} (${context.bugReportChatId})`);
      const instruction = `
${$.replyInstruction}

${$.reportBugFrom}: ${context.bugReportUsername}

${$.replyPrompt}
      `.trim();
      if (this.bot) {
        await this.bot.sendMessage(chatId, instruction, { parse_mode: 'HTML', reply_to_message_id: messageId });
      }
      return;
    }

    const { domain, userAddress, isTestnet } = context;
    console.log(`💬 Обработка ответа для: ${domain} - ${userAddress} (${isTestnet ? 'testnet' : 'mainnet'})`);

    const instruction = `
${$.replyInstruction}

${$.replyDomain}: <code>${domain}</code>
${$.replyAddress}: <code>${userAddress}</code>
${$.replyNetwork}: ${isTestnet ? 'Testnet' : 'Mainnet'}

${$.replyPrompt}
    `.trim();

    if (this.bot) {
      await this.bot.sendMessage(chatId, instruction, {
        parse_mode: 'HTML',
        reply_to_message_id: messageId
      });
    }
  }

  private async handleSupportReply(msg: any): Promise<void> {
    try {
      const chatId = msg.chat.id;
      const replyText = msg.text;
      const $ = this.t(chatId.toString());

      if (!replyText) {
        if (this.bot) await this.bot.sendMessage(chatId, $.replyNoText);
        return;
      }

      const context = this.replyContext.get(chatId);
      if (!context) {
        if (this.bot) {
          await this.bot.sendMessage(chatId, $.replyNoContext);
        }
        return;
      }

      if (isBugReportContext(context)) {
        if (this.bot) {
          await this.bot.sendMessage(context.bugReportChatId, `${$.reportBugReplyPrefix}\n\n${replyText}`, { parse_mode: 'HTML' });
          await this.bot.sendMessage(chatId, `${$.replySuccess}\n\n${$.reportBugFrom}: ${context.bugReportUsername}\n\n${$.replyText}:\n${replyText}`, { parse_mode: 'HTML' });
        }
        this.replyContext.delete(chatId);
        if (this.replyContextTimeouts.has(chatId)) {
          clearTimeout(this.replyContextTimeouts.get(chatId)!);
          this.replyContextTimeouts.delete(chatId);
        }
        return;
      }

      const { domain, userAddress, isTestnet } = context;

      const success = await this.saveOperatorReplyToDatabase(domain, userAddress, replyText, isTestnet);

      if (success) {
        if (this.bot) {
          await this.bot.sendMessage(chatId, `
${$.replySuccess}

${$.replyDomain}: <code>${domain}</code>
${$.replyAddress}: <code>${userAddress}</code>
${$.replyNetwork}: ${isTestnet ? 'Testnet' : 'Mainnet'}

${$.replyText}:
${replyText}

${$.replySaved}: ${new Date().toLocaleString('ru-RU')}
          `.trim(), { parse_mode: 'HTML' });
        }

        this.replyContext.delete(chatId);
        if (this.replyContextTimeouts.has(chatId)) {
          clearTimeout(this.replyContextTimeouts.get(chatId)!);
          this.replyContextTimeouts.delete(chatId);
        }
      } else {
        if (this.bot) await this.bot.sendMessage(chatId, $.replyDbError);
      }

    } catch (error) {
      console.error('❌ Ошибка при обработке ответа техподдержки:', error);
    }
  }

  // ==================== РАБОТА С БД (ЧАТЫ) ====================

  private async saveOperatorReplyToDatabase(
    domain: string, userAddress: string, replyText: string, isTestnet: boolean
  ): Promise<boolean> {
    try {
      const db = this.getDatabase(isTestnet);
      let chat = db.prepare('SELECT * FROM chats WHERE domain = ? AND userAddress = ?').get(domain, userAddress) as any;

      if (!chat) {
        const stmt = db.prepare(`INSERT INTO chats (domain, userAddress) VALUES (?, ?) RETURNING *`);
        chat = stmt.get(domain, userAddress);
      }

      const messageId = Math.random().toString(36).substring(2, 15);
      db.prepare('INSERT INTO messages (id, chatId, sender, text) VALUES (?, ?, ?, ?)').run(messageId, chat.id, 'operator', replyText);
      db.prepare('UPDATE chats SET updatedAt = CURRENT_TIMESTAMP WHERE id = ?').run(chat.id);
      return true;
    } catch (error) {
      console.error('❌ Ошибка при сохранении ответа оператора в БД:', error);
      return false;
    }
  }

  // ==================== УВЕДОМЛЕНИЯ ДЛЯ ВЛАДЕЛЬЦА ====================

  async sendNewMessageNotification(domain: string, userAddress: string, messageText: string, isTestnet: boolean = true): Promise<void> {
    if (!this.isBotAvailable()) return;

    try {
      const $ = LANG.ru;
      const network = this.formatNetwork(isTestnet);
      const messageId = this.generateMessageId(domain, userAddress);

      this.messageContexts.set(messageId, { domain, userAddress, isTestnet });

      if (this.messageContexts.size > 100) {
        const keys = Array.from(this.messageContexts.keys());
        for (let i = 0; i < 50; i++) {
          const key = keys[i];
          if (key) this.messageContexts.delete(key);
        }
      }

      const message = `
${$.newMessage}

${network}
${$.fieldDomain}: <code>${domain}</code>
${$.fieldAddress}: ${await this.formatTonviewerLink(userAddress, isTestnet)}

💬 Сообщение:
${messageText.substring(0, 500)}${messageText.length > 500 ? '...' : ''}
      `.trim();

      const inlineKeyboard = [[{ text: $.btnReply, callback_data: `reply_${messageId}` }]];

      await this.bot!.sendMessage(this.ownerId, message, {
        parse_mode: 'HTML',
        reply_markup: { inline_keyboard: inlineKeyboard }
      });
    } catch (error) {
      console.error('❌ Ошибка при отправке уведомления в Telegram:', error);
    }
  }

  async sendNewChatNotification(domain: string, userAddress: string, isTestnet: boolean = true): Promise<void> {
    if (!this.isBotAvailable()) return;

    try {
      const $ = LANG.ru;
      const network = this.formatNetwork(isTestnet);
      const chatIdHash = this.generateMessageId(domain, userAddress);

      this.messageContexts.set(`chat_${chatIdHash}`, { domain, userAddress, isTestnet });

      const message = `
${$.newChat}

${network}
${$.fieldDomain}: <code>${domain}</code>
${$.fieldAddress}: ${await this.formatTonviewerLink(userAddress, isTestnet)}

${$.fieldCreatedAt}: ${new Date().toLocaleString('ru-RU')}
      `.trim();

      const inlineKeyboard = [[{ text: $.btnReply, callback_data: `reply_${chatIdHash}` }]];

      await this.bot!.sendMessage(this.ownerId, message, {
        parse_mode: 'HTML',
        reply_markup: { inline_keyboard: inlineKeyboard }
      });
    } catch (error) {
      console.error('❌ Ошибка при отправке уведомления в Telegram:', error);
    }
  }

  // ==================== ОТПРАВКА В ГРУППУ (ВСЕМ PUBLIC-ПОДПИСЧИКАМ) ====================

  private async sendGroupNotification(
    getMessage: (lang: string) => string | Promise<string>,
    inlineKeyboard?: any,
    photoUrl?: string | null
  ): Promise<boolean> {
    const publicSubs = this.subscriptions.filter(s => s.subscriptionType === 'public' && s.isActive);

    if (publicSubs.length === 0) {
      console.warn('⚠️ Нет активных public-подписок. Пропускаем отправку.');
      return false;
    }

    let sent = false;
    for (const sub of publicSubs) {
      try {
        const lang = sub.lang || 'ru';
        const message = await getMessage(lang);
        if (photoUrl) {
          await this.sendPhotoWithCaption(sub.chatId, photoUrl, message, inlineKeyboard);
        } else {
          const options: any = { parse_mode: 'HTML' };
          if (inlineKeyboard) options.reply_markup = { inline_keyboard: inlineKeyboard };
          await this.bot!.sendMessage(sub.chatId, message, options);
        }
        sent = true;
      } catch (e) {
        console.error(`❌ Не удалось отправить в чат ${sub.chatId}`);
      }
    }
    return sent;
  }

  // ==================== PUBLIC УВЕДОМЛЕНИЯ ====================

  // --- PROXY ЗОНА ---
  async sendPublicProxyZoneCreatedNotification(name: string, address: string, owner: string, price: number, isTestnet: boolean = true): Promise<boolean> {
    try {
      const network = this.formatNetwork(isTestnet);
      const miniAppLink = DeeplinkUtils.generateAddSubdomainLink(name, '');
      const inlineKeyboard = [[{ text: LANG.ru.btnCreateSubdomain, url: miniAppLink }]];

      return await this.sendGroupNotification(async (lang) => {
        const $ = LANG[lang as 'ru' | 'en'] || LANG.ru;
        return `
${$.proxyZoneCreated}

${network}
${$.fieldName}: *.<code>${name}</code>
${$.fieldDomainAddress}: ${await this.formatTonviewerLink(address, isTestnet)}
${$.fieldOwner}: ${await this.formatTonviewerLink(owner, isTestnet)}
${$.fieldPrice}: ${price} GRAM
${$.fieldType}: ${$.fieldTypeProxy}
${$.fieldCreatedAt}: ${new Date().toLocaleString('ru-RU')}

${$.hintProxyZone}
        `.trim();
      }, inlineKeyboard, this.getNotificationImageUrl(name, true));
    } catch (error) {
      console.error('❌ Ошибка при отправке публичного уведомления о Proxy зоне:', error);
      return false;
    }
  }

  // --- ПРОДАЖА СУБДОМЕНА (single-sale) ---
  async sendPublicSubdomainSaleNotification(itemName: string, itemAddress: string, seller: string, price: number, listingId: number, isTestnet: boolean = true): Promise<boolean> {
    try {
      const network = this.formatNetwork(isTestnet);
      const miniAppLink = DeeplinkUtils.generateMarketSaleLink(listingId);
      const inlineKeyboard = [[{ text: LANG.ru.btnViewInMarket, url: miniAppLink }]];

      return await this.sendGroupNotification(async (lang) => {
        const $ = LANG[lang as 'ru' | 'en'] || LANG.ru;
        return `
${$.subdomainSaleCreated}

${network}
${$.fieldName}: <code>${itemName}</code>
${$.fieldDomainAddress}: ${await this.formatTonviewerLink(itemAddress, isTestnet)}
${$.fieldOwner}: ${await this.formatTonviewerLink(seller, isTestnet)}
${$.fieldPrice}: ${price} GRAM

${$.hintSubdomainSale}
        `.trim();
      }, inlineKeyboard, this.getNotificationImageUrl(itemName, true));
    } catch (error) {
      console.error('❌ Ошибка при отправке уведомления о продаже субдомена:', error);
      return false;
    }
  }

  // --- ПРОДАЖА НАБОРА (bulk-sale) ---
  async sendPublicBulkSaleNotification(name: string, seller: string, price: number, itemCount: number, listingId: number, isTestnet: boolean = true, itemNames: string[] = []): Promise<boolean> {
    try {
      const network = this.formatNetwork(isTestnet);
      const miniAppLink = DeeplinkUtils.generateMarketSetLink(listingId);
      const inlineKeyboard = [[{ text: LANG.ru.btnViewInMarket, url: miniAppLink }]];
      const itemsList = itemNames.length
        ? '\n' + itemNames.map((n) => `• <code>${n}</code>`).join('\n')
        : '';

      return await this.sendGroupNotification(async (lang) => {
        const $ = LANG[lang as 'ru' | 'en'] || LANG.ru;
        return `
${$.bulkSaleCreated}

${network}
${$.fieldSetName}: <code>${name}</code>
${$.fieldItemCount}: ${itemCount}${itemsList}
${$.fieldOwner}: ${await this.formatTonviewerLink(seller, isTestnet)}
${$.fieldPrice}: ${price} GRAM

${$.hintSubdomainSale}
        `.trim();
      }, inlineKeyboard);
    } catch (error) {
      console.error('❌ Ошибка при отправке уведомления о продаже набора:', error);
      return false;
    }
  }

  // --- BUNDLE DEPLOYED ---
  async sendPublicBundleDeployedNotification(domain: string, address: string, bundleAddress: string, isTestnet: boolean = true): Promise<boolean> {
    try {
      const network = this.formatNetwork(isTestnet);
      const miniAppLink = DeeplinkUtils.generateAddSubdomainLink(domain, '');
      const inlineKeyboard = [[{ text: LANG.ru.btnCreateSubdomain, url: miniAppLink }]];

      return await this.sendGroupNotification(async (lang) => {
        const $ = LANG[lang as 'ru' | 'en'] || LANG.ru;
        return `
${$.bundleDeployed}

${network}
${$.fieldDomain}: <code>${domain}</code>
${$.fieldCollectionAddress}: ${await this.formatTonviewerLink(bundleAddress, isTestnet)}
${$.fieldOwner}: ${await this.formatTonviewerLink(address, isTestnet)}

${$.fieldDeployedAt}: ${new Date().toLocaleString('ru-RU')}
${$.hintProxyZone}
        `.trim();
      }, inlineKeyboard);
    } catch (error) {
      console.error('❌ Ошибка при отправке уведомления о Bundle:', error);
      return false;
    }
  }

  // --- SBT ЗОНА ---
  async sendPublicSBTZoneCreatedNotification(name: string, address: string, owner: string, price: number, bundleAddress: string, currentID: number, isTestnet: boolean = true): Promise<boolean> {
    try {
      const network = this.formatNetwork(isTestnet);
      // Без кнопки "Создать субдомен" — SBT-зона личная, субдомен на ней
      // может создать только её владелец, показывать эту кнопку всей
      // публичной аудитории вводит в заблуждение.

      return await this.sendGroupNotification(async (lang) => {
        const $ = LANG[lang as 'ru' | 'en'] || LANG.ru;
        return `
${$.sbtZoneCreated}

${network}
${$.fieldName}: <a href="tonsite://${name}">.${name}</a>
${$.fieldCollectionAddress}: ${await this.formatTonviewerLink(bundleAddress, isTestnet)}
${$.fieldDomainAddress}: ${await this.formatTonviewerLink(address, isTestnet)}
${$.fieldOwner}: ${await this.formatTonviewerLink(owner, isTestnet)}
${$.fieldPrice}: ${price} GRAM
${$.fieldType}: ${$.fieldTypeSBT}

${currentID + 1} ${$.hintZoneNumber}
        `.trim();
      }, undefined, this.getNotificationImageUrl(name, false));
    } catch (error) {
      console.error('❌ Ошибка при отправке публичного уведомления о SBT зоне:', error);
      return false;
    }
  }

  // --- ZONE STATUS CHANGED (только владельцу) ---
  async sendZoneStatusChangedNotification(name: string, address: string, status: string, isTestnet: boolean = true): Promise<void> {
    if (!this.isBotAvailable()) return;

    try {
      const $ = LANG.ru;
      const network = this.formatNetwork(isTestnet);
      const message = `
${$.sbtZoneDeactivated}

${network}
${$.fieldName}: <code>${name}</code>
${$.fieldAddress}: ${await this.formatTonviewerLink(address, isTestnet)}
${$.fieldStatus}: <code>${status}</code>

${$.fieldDeactivatedAt}: ${new Date().toLocaleString('ru-RU')}
      `.trim();

      await this.bot!.sendMessage(this.ownerId, message, { parse_mode: 'HTML' });
    } catch (error) {
      console.error('❌ Ошибка при отправке уведомления о SBT зоне:', error);
    }
  }

  // Юзер кликнул "Деактивировать" на своей зоне, но change_content на
  // SBT-коллекции может вызвать только адрес площадки — сама транзакция
  // не уходит с клиента, вместо неё пишется заявка в pending_admin_actions
  // (см. server-sqlite.ts) и владельцу площадки прилетает это уведомление
  // с кнопкой в админку, где он сам подписывает транзакцию своим кошельком.
  async sendPendingDeactivationNotification(name: string, address: string, requestedBy: string, isTestnet: boolean = true): Promise<void> {
    if (!this.isBotAvailable()) return;

    try {
      const $ = LANG.ru;
      const network = this.formatNetwork(isTestnet);
      const message = `
${$.deactivationRequested}

${network}
${$.fieldName}: <code>${name}</code>
${$.fieldAddress}: ${await this.formatTonviewerLink(address, isTestnet)}
${$.fieldRequestedBy}: ${await this.formatTonviewerLink(requestedBy, isTestnet)}

${$.fieldTime}: ${new Date().toLocaleString('ru-RU')}
      `.trim();

      const inlineKeyboard = [[{ text: $.btnReviewDeactivation, url: DeeplinkUtils.generateAdminPendingActionsLink() }]];

      await this.bot!.sendMessage(this.ownerId, message, {
        parse_mode: 'HTML',
        reply_markup: { inline_keyboard: inlineKeyboard }
      });
    } catch (error) {
      console.error('❌ Ошибка при отправке уведомления о заявке на деактивацию:', error);
    }
  }

  // Юзер принял оффер/забрал листинг на продажу бенефициарства (Market ->
  // Коллекции) и оплатил P2P-переводом — но change_partner_share на
  // Proxy-коллекции может вызвать только адрес площадки, поэтому смена
  // бенефициара идёт через ту же очередь pending_admin_actions, что и
  // деактивация зоны (см. server-sqlite.ts, actionType='transfer_beneficiary').
  async sendPendingBeneficiaryTransferNotification(name: string, address: string, requestedBy: string, newPartnerAddress: string, isTestnet: boolean = true, oldPartnerAddress?: string | null): Promise<void> {
    if (!this.isBotAvailable()) return;

    try {
      const $ = LANG.ru;
      const network = this.formatNetwork(isTestnet);
      const oldBeneficiaryLine = oldPartnerAddress
        ? `\n${$.fieldOldBeneficiary}: ${await this.formatTonviewerLink(oldPartnerAddress, isTestnet)}`
        : '';
      const message = `
${$.beneficiaryTransferRequested}

${network}
${$.fieldName}: <code>.${name}</code>
${$.fieldAddress}: ${await this.formatTonviewerLink(address, isTestnet)}
${$.fieldRequestedBy}: ${await this.formatTonviewerLink(requestedBy, isTestnet)}${oldBeneficiaryLine}
${$.fieldNewBeneficiary}: ${await this.formatTonviewerLink(newPartnerAddress, isTestnet)}

${$.fieldTime}: ${new Date().toLocaleString('ru-RU')}
      `.trim();

      const inlineKeyboard = [[{ text: $.btnReviewBeneficiaryTransfer, url: DeeplinkUtils.generateAdminPendingActionsLink() }]];

      await this.bot!.sendMessage(this.ownerId, message, {
        parse_mode: 'HTML',
        reply_markup: { inline_keyboard: inlineKeyboard }
      });
    } catch (error) {
      console.error('❌ Ошибка при отправке уведомления о заявке на смену бенефициара:', error);
    }
  }

  // Заявка на смену бенефициара реально исполнена на чейне (площадка
  // кликнула "исполнить" в PendingActionsPanel, см. server-sqlite.ts,
  // /api/admin/pending-actions/:id/complete) — раньше тут не было вообще
  // никакого уведомления после исполнения (только запрос ДО, см. метод
  // выше), юзер явно попросил публичное объявление о продаже
  // бенефициарства в дополнение к личному, тем же паттерном, что
  // sendPaymentConsumedNotification/sendPublicPaymentConsumedNotification.
  async sendBeneficiaryTransferCompletedNotification(name: string, address: string, newPartnerAddress: string, isTestnet: boolean = true, oldPartnerAddress?: string | null): Promise<void> {
    const network = this.formatNetwork(isTestnet);

    if (this.isBotAvailable()) {
      try {
        const $ = LANG.ru;
        const oldBeneficiaryLine = oldPartnerAddress
          ? `\n${$.fieldOldBeneficiary}: ${await this.formatTonviewerLink(oldPartnerAddress, isTestnet)}`
          : '';
        const message = `
${$.beneficiaryTransferCompleted}

${network}
${$.fieldName}: <code>.${name}</code>
${$.fieldAddress}: ${await this.formatTonviewerLink(address, isTestnet)}${oldBeneficiaryLine}
${$.fieldNewBeneficiary}: ${await this.formatTonviewerLink(newPartnerAddress, isTestnet)}

${$.fieldTime}: ${new Date().toLocaleString('ru-RU')}
        `.trim();

        await this.bot!.sendMessage(this.ownerId, message, { parse_mode: 'HTML' });
      } catch (error) {
        console.error('❌ Ошибка при отправке личного уведомления об исполнении смены бенефициара:', error);
      }
    }

    try {
      await this.sendGroupNotification(async (lang) => {
        const $ = LANG[lang as 'ru' | 'en'] || LANG.ru;
        const oldBeneficiaryLine = oldPartnerAddress
          ? `\n${$.fieldOldBeneficiary}: ${await this.formatTonviewerLink(oldPartnerAddress, isTestnet)}`
          : '';
        return `
${$.beneficiaryTransferCompleted}

${network}
${$.fieldName}: <code>.${name}</code>
${$.fieldAddress}: ${await this.formatTonviewerLink(address, isTestnet)}${oldBeneficiaryLine}
${$.fieldNewBeneficiary}: ${await this.formatTonviewerLink(newPartnerAddress, isTestnet)}

${$.fieldTime}: ${new Date().toLocaleString('ru-RU')}
        `.trim();
      });
    } catch (error) {
      console.error('❌ Ошибка при отправке публичного уведомления об исполнении смены бенефициара:', error);
    }
  }

  // "sub.zone.ton" (3+ части) — субдомен, "zone.ton" (2 части) — домен/зона.
  // Та же логика, что уже используется на фронте (LupaButton.isSubdomainItem) —
  // юзер попросил не подписывать субдомены как "Домен" в уведомлениях.
  private domainFieldLabel($: typeof LANG.ru, domain: string): string {
    return domain.split('.').filter(Boolean).length >= 3 ? $.fieldSubdomain : $.fieldDomain;
  }

  // --- ПРИВЯЗКА DNS-ЗАПИСИ (в личку владельцу + паблик) ---
  // Значение записи (адрес кошелька, ADNL, bagID) сознательно не публикуется
  // и на бэкенд вообще не передаётся с фронта (см. /api/notifications/dns-record
  // в server-sqlite.ts, "decentralization-миграция") — но кнопка всё равно
  // может вести на реальное содержимое, потому что все три варианта
  // резолвятся получателем САМ, по одному только domain, без участия бэкенда:
  // гейтвей ton.run — по имени, а диплинк на скачивание торрента передаёт
  // domain вместо bagID — фронт (CreateTorrentPage) сам умеет резолвить и то,
  // и то в одном и том же поле. Кнопка на Tonviewer — исключение: Tonviewer
  // резолвит диплинком только .ton-имена, а у платформы есть и другие TLD
  // (.gram и т.д.), для которых такой диплинк не поддерживается и ведёт в
  // никуда — поэтому она строится по адресу итема, с которым совершена
  // операция (nftAddress), а не по имени домена, как остальные кнопки здесь.
  private dnsRecordActionButton(domain: string, nftAddress: string | undefined, recordFormat: 'address' | 'adnl' | 'bagId', action: 'set' | 'delete', isTestnet: boolean): any[][] | undefined {
    if (action === 'delete') return undefined; // нечего смотреть — запись удалена
    if (recordFormat === 'address') {
      if (!nftAddress) return undefined;
      return [[{ text: LANG.ru.btnViewOnTonviewer, url: `${this.getTonviewerUrl(isTestnet)}/${nftAddress}` }]];
    }
    if (recordFormat === 'adnl') {
      // Юзер поймал вживую: гейтвей ton.run из ТГ открывает внешний браузер —
      // внутри Telegram .ton-домены резолвятся нативно самим клиентом без
      // всякой приписки, обычная https-ссылка на голый домен работает.
      return [[{ text: LANG.ru.btnViewSite, url: `https://${domain}` }]];
    }
    return [[{ text: LANG.ru.btnDownloadTorrent, url: DeeplinkUtils.generateTorrentDownloadLinkForDomain(domain) }]];
  }

  // Значение записи в текст не льём вслепую с фронта (см. комментарий у
  // dnsRecordActionButton) — но раз бэкенд всё равно читает site/storage с
  // чейна для самой кнопки, заодно показываем ADNL/bagID текстом над ней,
  // чтобы зрителям в паблик-чате было понятно, на что вообще ведёт кнопка
  // (иначе "Посмотреть сайт"/"Скачать" без значения ничего не говорит).
  // nftAddress опционален — если не передан или чтение не удалось, просто
  // не показываем строку со значением, кнопка всё равно строится по domain.
  private async dnsRecordValue(nftAddress: string | undefined, recordFormat: 'address' | 'adnl' | 'bagId', action: 'set' | 'delete', isTestnet: boolean): Promise<string | null> {
    if (action === 'delete' || !nftAddress || recordFormat === 'address') return null;
    try {
      const { siteAdnl, storageBagId } = await fetchSiteAndStorageRecords(nftAddress, isTestnet);
      if (recordFormat === 'adnl') return siteAdnl;
      if (recordFormat === 'bagId') return storageBagId;
      return null;
    } catch {
      return null;
    }
  }

  async sendDnsRecordUpdatedNotification(domain: string, nftAddress: string | undefined, recordFormat: 'address' | 'adnl' | 'bagId', action: 'set' | 'delete', isTestnet: boolean = true, silent: boolean = false): Promise<void> {
    if (!this.isBotAvailable()) return;

    try {
      const $ = LANG.ru;
      const network = this.formatNetwork(isTestnet);
      const formatLabel = recordFormat === 'adnl'
        ? $.recordFormatAdnl
        : recordFormat === 'bagId'
          ? $.recordFormatBagId
          : $.recordFormatAddress;
      const recordValue = await this.dnsRecordValue(nftAddress, recordFormat, action, isTestnet);
      const valueFieldLabel = recordFormat === 'adnl' ? $.fieldAdnl : $.fieldBagId;

      const message = `
${action === 'set' ? $.dnsRecordSet : $.dnsRecordDeleted}

${network}
${this.domainFieldLabel($, domain)}: <a href="tonsite://${domain}">${domain}</a>
${$.fieldRecordType}: ${formatLabel}
${recordValue ? `${valueFieldLabel}: <code>${recordValue}</code>\n` : ''}
${$.fieldTime}: ${new Date().toLocaleString('ru-RU')}
      `.trim();

      const inlineKeyboard = this.dnsRecordActionButton(domain, nftAddress, recordFormat, action, isTestnet);

      await this.bot!.sendMessage(this.ownerId, message, {
        parse_mode: 'HTML',
        ...(inlineKeyboard ? { reply_markup: { inline_keyboard: inlineKeyboard } } : {}),
      });

      // silent — юзер выключил галочку "Отключить публичное уведомление об
      // этом действии" на ManageDomainPage (по умолчанию выключена = идёт).
      // Гасит только паблик-рассылку, владельцу площадки в личку выше уже ушло.
      if (!silent) {
        await this.sendPublicDnsRecordUpdatedNotification(domain, recordFormat, action, isTestnet, recordValue, inlineKeyboard);
      }
    } catch (error) {
      console.error('❌ Ошибка при отправке уведомления о DNS-записи:', error);
    }
  }

  // --- ПРИВЯЗКА DNS-ЗАПИСИ (публично) ---
  // Раньше шло только владельцу в личку — юзер попросил тот же паритет
  // паблик/личка, что уже есть у sendContentUpdatedNotification. valueLine/
  // inlineKeyboard приходят уже готовые от sendDnsRecordUpdatedNotification —
  // не резолвим site/storage с чейна повторно.
  async sendPublicDnsRecordUpdatedNotification(domain: string, recordFormat: 'address' | 'adnl' | 'bagId', action: 'set' | 'delete', isTestnet: boolean = true, recordValue?: string | null, inlineKeyboard?: any[][]): Promise<boolean> {
    try {
      const network = this.formatNetwork(isTestnet);
      // nftAddress тут не в скоупе — этот вызов доходит только если функцию
      // дёрнут напрямую без готовой inlineKeyboard, единственный текущий
      // вызывающий (sendDnsRecordUpdatedNotification) всегда передаёт готовую.
      const baseKeyboard = inlineKeyboard ?? this.dnsRecordActionButton(domain, undefined, recordFormat, action, isTestnet);
      // Кнопка жалобы — только паблик (владельцу площадки в личку она не
      // нужна) и только когда есть что смотреть (action==='set', delete
      // и так уже без кнопок вообще, см. dnsRecordActionButton).
      const resolvedKeyboard = action === 'set'
        ? [...(baseKeyboard || []), [{ text: LANG.ru.btnReportContent, callback_data: `report_${domain}` }]]
        : baseKeyboard;

      return await this.sendGroupNotification(async (lang) => {
        const $ = LANG[lang as 'ru' | 'en'] || LANG.ru;
        const formatLabel = recordFormat === 'adnl'
          ? $.recordFormatAdnl
          : recordFormat === 'bagId'
            ? $.recordFormatBagId
            : $.recordFormatAddress;
        const valueFieldLabel = recordFormat === 'adnl' ? $.fieldAdnl : $.fieldBagId;

        return `
${action === 'set' ? $.dnsRecordSet : $.dnsRecordDeleted}

${network}
${this.domainFieldLabel($, domain)}: <a href="tonsite://${domain}">${domain}</a>
${$.fieldRecordType}: ${formatLabel}
${recordValue ? `${valueFieldLabel}: <code>${recordValue}</code>\n` : ''}
${$.fieldTime}: ${new Date().toLocaleString('ru-RU')}
        `.trim();
      }, resolvedKeyboard);
    } catch (error) {
      console.error('❌ Ошибка при отправке публичного уведомления о DNS-записи:', error);
      return false;
    }
  }

  // --- ОПЛАТА ХРАНЕНИЯ ТОРРЕНТА (публично, в паблик-чаты) ---
  async sendPublicStorageDealCreatedNotification(
    bagId: string,
    contractAddress: string,
    providerCount: number,
    fileSizeBytes: number,
    storageDays: number,
    totalCostTon: string,
    ownerAddress: string,
    boundTo: string | undefined,
    isTestnet: boolean = true,
    fileCount: number = 1,
    // Заготовка под будущую фичу монетизации (артист заливает альбом под
    // паролем, продаёт доступ в своих пабликах) — реального шифрования пока
    // нет, параметр всегда false на всех текущих вызовах (см. CreateTorrentPage.tsx).
    hasPassword: boolean = false
  ): Promise<boolean> {
    try {
      const network = this.formatNetwork(isTestnet);
      const sizeMb = (fileSizeBytes / (1024 * 1024)).toFixed(2);

      return await this.sendGroupNotification(async (lang) => {
        const $ = LANG[lang as 'ru' | 'en'] || LANG.ru;
        const daysUnit = lang === 'en' ? 'days' : 'дней';
        const passwordLabel = hasPassword ? (lang === 'en' ? 'Yes' : 'Да') : (lang === 'en' ? 'No' : 'Нет');
        return `
${$.storageDealCreated}

${network}
${$.fieldBagId}: <code>${bagId}</code>
${$.fieldContractAddress}: ${await this.formatTonviewerLink(contractAddress, isTestnet)}
${$.fieldOwner}: ${await this.formatTonviewerLink(ownerAddress, isTestnet)}
${boundTo ? `${$.fieldBoundDomain}: ${boundTo}\n` : ''}${$.fieldProviders}: ${providerCount}
${$.fieldFileCount}: ${fileCount}
${$.fieldFileSize}: ${sizeMb} MB
${$.fieldHasPassword}: ${passwordLabel}
${$.fieldStorageDays}: ${storageDays} ${daysUnit}
${$.fieldPrice}: ${totalCostTon} GRAM

${$.fieldTime}: ${new Date().toLocaleString('ru-RU')}
        `.trim();
      }, [[{ text: LANG.ru.btnShareTorrent, url: DeeplinkUtils.generateTorrentDownloadLink(bagId) }]]);
    } catch (error) {
      console.error('❌ Ошибка при отправке публичного уведомления об оплате хранения торрента:', error);
      return false;
    }
  }

  // --- ОПЛАТА ХРАНЕНИЯ ТОРРЕНТА (в личку владельцу + паблик) ---
  // boundTo — как есть из поля привязки на фронте (имя домена/субдомена или
  // сырой NFT-адрес), undefined если юзер не привязывал bagId сразу.
  async sendStorageDealCreatedNotification(
    bagId: string,
    contractAddress: string,
    providerCount: number,
    fileSizeBytes: number,
    storageDays: number,
    totalCostTon: string,
    ownerAddress: string,
    boundTo: string | undefined,
    isTestnet: boolean = true,
    fileCount: number = 1,
    hasPassword: boolean = false
  ): Promise<void> {
    if (!this.isBotAvailable()) return;

    try {
      const $ = LANG.ru;
      const network = this.formatNetwork(isTestnet);
      const sizeMb = (fileSizeBytes / (1024 * 1024)).toFixed(2);
      const passwordLabel = hasPassword ? 'Да' : 'Нет';

      const message = `
${$.storageDealCreated}

${network}
${$.fieldBagId}: <code>${bagId}</code>
${$.fieldContractAddress}: ${await this.formatTonviewerLink(contractAddress, isTestnet)}
${$.fieldOwner}: ${await this.formatTonviewerLink(ownerAddress, isTestnet)}
${boundTo ? `${$.fieldBoundDomain}: ${boundTo}\n` : ''}${$.fieldProviders}: ${providerCount}
${$.fieldFileCount}: ${fileCount}
${$.fieldFileSize}: ${sizeMb} MB
${$.fieldHasPassword}: ${passwordLabel}
${$.fieldStorageDays}: ${storageDays} дней
${$.fieldPrice}: ${totalCostTon} GRAM

${$.fieldTime}: ${new Date().toLocaleString('ru-RU')}
      `.trim();

      await this.bot!.sendMessage(this.ownerId, message, {
        parse_mode: 'HTML',
        reply_markup: { inline_keyboard: [[{ text: $.btnShareTorrent, url: DeeplinkUtils.generateTorrentDownloadLink(bagId) }]] }
      });

      await this.sendPublicStorageDealCreatedNotification(
        bagId, contractAddress, providerCount, fileSizeBytes, storageDays, totalCostTon, ownerAddress, boundTo, isTestnet,
        fileCount, hasPassword
      );
    } catch (error) {
      console.error('❌ Ошибка при отправке уведомления об оплате хранения торрента:', error);
    }
  }

  // --- ОБНОВЛЕНИЕ АВАТАРКИ/КОНТЕНТА ДОМЕНА (публично) ---
  // В отличие от sendDnsRecordUpdatedNotification (там значение записи
  // сознательно скрыто) — title/description/category это публичный профиль,
  // и так видимый в dApp (см. комментарий у роута /api/notifications/content-updated
  // в server-sqlite.ts), поэтому наравне с личкой владельцу шлём и в паблик-чаты.
  // editorAddress — кошелёк, который реально сохранил правку (уже проверен
  // как владелец на фронте, см. AvatarSecretPage isOwner) — показывается
  // ПЕРВОЙ строкой ("кто"), domain — отдельно ("что отредактировано"), это
  // не всегда один и тот же адрес визуально (домен-формат владельца может
  // отличаться от конкретного отредактированного домена/субдомена).
  async sendPublicContentUpdatedNotification(
    domain: string,
    editorAddress: string,
    isTestnet: boolean = true,
    pictureUrl?: string | null,
    currentFields?: { title?: string | null; description?: string | null; category?: string | null },
    actionButton?: any[][],
    siteAdnl?: string | null,
    storageBagId?: string | null
  ): Promise<boolean> {
    try {
      const network = this.formatNetwork(isTestnet);
      const editorLink = await this.formatTonviewerLink(editorAddress, isTestnet);
      // Кнопка жалобы — только паблик, community-модерация (см. handleContentReport).
      const resolvedKeyboard = [...(actionButton || []), [{ text: LANG.ru.btnReportContent, callback_data: `report_${domain}` }]];

      return await this.sendGroupNotification(async (lang) => {
        const $ = LANG[lang as 'ru' | 'en'] || LANG.ru;
        const fieldLines = [
          currentFields?.title ? `${$.fieldTitle}: ${currentFields.title}` : null,
          currentFields?.description ? `${$.fieldDescription}: ${currentFields.description}` : null,
          currentFields?.category ? `${$.fieldCategory}: ${currentFields.category}` : null,
          // В порядке кнопок ниже (сайт первым рядом, торрент вторым) —
          // чтобы зрителям в чате было понятно, на что вообще ведёт кнопка.
          siteAdnl ? `${$.fieldAdnl}: <code>${siteAdnl}</code>` : null,
          storageBagId ? `${$.fieldBagId}: <code>${storageBagId}</code>` : null,
        ].filter(Boolean);

        return `
${$.contentUpdated}

${network}
${$.fieldEditedBy}: ${editorLink}
${this.domainFieldLabel($, domain)}: ${domain}
${fieldLines.length ? fieldLines.join('\n') + '\n' : ''}
${$.fieldTime}: ${new Date().toLocaleString('ru-RU')}
        `.trim();
      }, resolvedKeyboard, pictureUrl || this.getNotificationImageUrl(domain, false));
    } catch (error) {
      console.error('❌ Ошибка при отправке публичного уведомления об обновлении аватарки/контента:', error);
      return false;
    }
  }

  // --- ОБНОВЛЕНИЕ АВАТАРКИ/КОНТЕНТА ДОМЕНА (в личку владельцу) ---
  async sendContentUpdatedNotification(
    domain: string,
    nftAddress: string,
    editorAddress: string,
    isTestnet: boolean = true,
    pictureUrl?: string | null,
    changedFields?: { title?: string; description?: string; category?: string },
    silent: boolean = false
  ): Promise<void> {
    if (!this.isBotAvailable()) return;

    try {
      const $ = LANG.ru;
      const network = this.formatNetwork(isTestnet);
      const editorLink = await this.formatTonviewerLink(editorAddress, isTestnet);

      // Читаем title/description/category/picture напрямую с чейна одним
      // вызовом — раньше показывали только то, что фронт посчитал
      // "изменившимся" (сравнение со старым значением на AvatarSecretPage),
      // из-за чего юзер, поменявший например только аватарку, не видел в
      // уведомлении остальные уже заполненные поля вообще. Теперь показываем
      // полный текущий профиль, а не дельту. changedFields от фронта —
      // только фолбэк на случай, если чтение с чейна не удалось целиком.
      let resolvedPicture: string | null = pictureUrl || null;
      let resolvedFields: { title?: string | null; description?: string | null; category?: string | null } = changedFields || {};
      try {
        const chainText = await fetchAllOwnerDnsText(nftAddress, isTestnet);
        resolvedFields = {
          title: chainText.title ?? changedFields?.title ?? null,
          description: chainText.description ?? changedFields?.description ?? null,
          category: chainText.category ?? changedFields?.category ?? null,
        };
        if (chainText.picture || chainText.icon) resolvedPicture = chainText.picture || chainText.icon;
      } catch {
        /* остаёмся на том, что передал фронт (если передал) */
      }

      // Кнопки зависят от того, что РЕАЛЬНО привязано к этому домену/
      // субдомену — раньше "Посмотреть сайт" была захардкожена всегда,
      // юзер поймал вживую случай субдомена с привязанным торрентом (bagID),
      // а не сайтом (adnl): кнопка вела в никуда осмысленно. Если привязаны
      // оба сразу — показываем обе, отдельными рядами (не сжимаем в один
      // ряд — так проще попасть пальцем на мобильном), и значения (ADNL/
      // bagID) текстом над ними в том же порядке, чтобы было понятно, на
      // что кнопка ведёт.
      let inlineKeyboard: any[][] | undefined;
      let siteAdnl: string | null = null;
      let storageBagId: string | null = null;
      try {
        const records = await fetchSiteAndStorageRecords(nftAddress, isTestnet);
        siteAdnl = records.siteAdnl;
        storageBagId = records.storageBagId;
        const rows: any[][] = [];
        if (siteAdnl) rows.push([{ text: $.btnViewSite, url: `https://${domain}` }]);
        if (storageBagId) rows.push([{ text: $.btnDownloadTorrent, url: DeeplinkUtils.generateTorrentDownloadLinkForDomain(domain) }]);
        if (rows.length > 0) inlineKeyboard = rows;
      } catch {
        /* ни сайта, ни торрента не определили — обойдёмся без кнопки */
      }

      const fieldLines = [
        resolvedFields.title ? `${$.fieldTitle}: ${resolvedFields.title}` : null,
        resolvedFields.description ? `${$.fieldDescription}: ${resolvedFields.description}` : null,
        resolvedFields.category ? `${$.fieldCategory}: ${resolvedFields.category}` : null,
        siteAdnl ? `${$.fieldAdnl}: <code>${siteAdnl}</code>` : null,
        storageBagId ? `${$.fieldBagId}: <code>${storageBagId}</code>` : null,
      ].filter(Boolean);

      const message = `
${$.contentUpdated}

${network}
${$.fieldEditedBy}: ${editorLink}
${this.domainFieldLabel($, domain)}: ${domain}
${fieldLines.length ? fieldLines.join('\n') + '\n' : ''}
${$.fieldTime}: ${new Date().toLocaleString('ru-RU')}
      `.trim();

      await this.sendPhotoWithCaption(
        this.ownerId,
        resolvedPicture || this.getNotificationImageUrl(domain, false),
        message,
        inlineKeyboard
      );

      // silent — юзер выключил галочку "Отключить публичное уведомление об
      // этом действии" на AvatarSecretPage (по умолчанию выключена = идёт).
      if (!silent) {
        await this.sendPublicContentUpdatedNotification(domain, editorAddress, isTestnet, resolvedPicture, resolvedFields, inlineKeyboard, siteAdnl, storageBagId);
      }
    } catch (error) {
      console.error('❌ Ошибка при отправке уведомления об обновлении аватарки/контента:', error);
    }
  }

  // --- АУКЦИОН ---
  async sendPublicAuctionStartedNotification(domain: string, address: string, price: number, isTestnet: boolean = true, bidder?: string): Promise<boolean> {
    try {
      const network = this.formatNetwork(isTestnet);
      const [subdomainName, zoneName] = DeeplinkUtils.formatDomainForUrl(domain);
      const miniAppLink = DeeplinkUtils.generateAddSubdomainLink(zoneName as string, subdomainName as string);
      const inlineKeyboard = [[{ text: LANG.ru.btnPlaceBid, url: miniAppLink }]];

      return await this.sendGroupNotification(async (lang) => {
        const $ = LANG[lang as 'ru' | 'en'] || LANG.ru;
        const bidderLine = bidder ? `\n${$.fieldBidder}: ${await this.formatTonviewerLink(bidder, isTestnet)}` : '';
        return `
${$.auctionStarted}

${network}
${$.fieldDomain}: <code>${domain}</code>
${$.fieldAddress}: ${await this.formatTonviewerLink(address, isTestnet)}${bidderLine}
${$.fieldPrice}: ${price} GRAM
${$.fieldAuctionType}: ${$.fieldAuctionTypeProxy}

${$.fieldStartTime}: ${new Date().toLocaleString('ru-RU')}
${$.fieldEndTime}: ${$.hintAuctionEnds}

${$.hintHurryUp}
        `.trim();
      }, inlineKeyboard, this.getNotificationImageUrl(domain, true));
    } catch (error) {
      console.error('❌ Ошибка при отправке публичного уведомления об аукционе:', error);
      return false;
    }
  }

  // --- НОВАЯ СТАВКА ---
  async sendPublicNewBidNotification(domain: string, bidder: string, amount: number, previousBidder: string, isTestnet: boolean = true): Promise<boolean> {
    try {
      const network = this.formatNetwork(isTestnet);
      const [subdomainName, zoneName] = DeeplinkUtils.formatDomainForUrl(domain);
      const miniAppLink = DeeplinkUtils.generateAddSubdomainLink(zoneName as string, subdomainName as string);
      const inlineKeyboard = [[{ text: LANG.ru.btnPlaceBid, url: miniAppLink }]];

      return await this.sendGroupNotification(async (lang) => {
        const $ = LANG[lang as 'ru' | 'en'] || LANG.ru;
        const previousBidderInfo = previousBidder
          ? `\n${$.fieldPreviousBidder}: ${await this.formatTonviewerLink(previousBidder, isTestnet)}`
          : '';

        return `
${$.newBid}

${network}
${$.fieldDomain}: <code>${domain}</code>
${$.fieldBidder}: ${await this.formatTonviewerLink(bidder, isTestnet)}
${$.fieldAmount}: ${amount} GRAM${previousBidderInfo}
${$.fieldAuctionType}: ${$.fieldAuctionTypeProxy}

${$.fieldBidTime}: ${new Date().toLocaleString('ru-RU')}
        `.trim();
      }, inlineKeyboard, this.getNotificationImageUrl(domain, true));
    } catch (error) {
      console.error('❌ Ошибка при отправке публичного уведомления о ставке:', error);
      return false;
    }
  }

  // --- SBT СУБДОМЕН СМИНЧЕН ---
  async sendPublicSBTSubdomainMintedNotification(domain: string, address: string, owner: string, price: number, isTestnet: boolean = true): Promise<boolean> {
    try {
      const network = this.formatNetwork(isTestnet);

      return await this.sendGroupNotification(async (lang) => {
        const $ = LANG[lang as 'ru' | 'en'] || LANG.ru;
        return `
${$.sbtSubdomainMinted}

${network}
${this.domainFieldLabel($, domain)}: <a href="tonsite://${domain}">${domain}</a>
${$.fieldAddress}: ${await this.formatTonviewerLink(address, isTestnet)}
${$.fieldOwner}: ${await this.formatTonviewerLink(owner, isTestnet)}
${$.fieldPrice}: ${price} GRAM
${$.fieldType}: ${$.fieldTypeSBT}
${$.fieldMintTime}: ${new Date().toLocaleString('ru-RU')}

${$.hintCongrats}
        `.trim();
      }, undefined, this.getNotificationImageUrl(domain, false));
    } catch (error) {
      console.error('❌ Ошибка при отправке публичного уведомления о SBT субдомене:', error);
      return false;
    }
  }

  // --- АУКЦИОН ЗАВЕРШЕН ---
  async sendPublicAuctionEndedNotification(domain: string, winner: string, finalPrice: number, isTestnet: boolean = true, itemAddress?: string, collectionAddress?: string, ownerCommission?: number): Promise<boolean> {
    try {
      const network = this.formatNetwork(isTestnet);
      const miniAppLink = DeeplinkUtils.generateMarketLink(domain);
      const inlineKeyboard = [[{ text: LANG.ru.btnViewMarket, url: miniAppLink }]];
      // Вторая кнопка — на getgems.io, только если знаем оба адреса (нужны
      // и коллекция, и сам итем). Тот же URL-формат, что уже строит фронт
      // (MarketPage.tsx createGetGemsLink) для карточек в маркете.
      if (itemAddress && collectionAddress) {
        const getGemsUrl = this.getGetGemsLink(collectionAddress, itemAddress, isTestnet);
        if (getGemsUrl) inlineKeyboard[0]!.push({ text: LANG.ru.btnViewGetGems, url: getGemsUrl });
      }

      return await this.sendGroupNotification(async (lang) => {
        const $ = LANG[lang as 'ru' | 'en'] || LANG.ru;
        const commissionLine = ownerCommission !== undefined ? `\n${$.fieldOwnerCommission}: ${ownerCommission} GRAM` : '';
        return `
${$.auctionEnded}

${network}
${this.domainFieldLabel($, domain)}: <a href="tonsite://${domain}">${domain}</a>
${itemAddress ? `${$.fieldAddress}: ${await this.formatTonviewerLink(itemAddress, isTestnet)}\n` : ''}${$.fieldWinner}: ${await this.formatTonviewerLink(winner, isTestnet)}
${$.fieldFinalPrice}: ${finalPrice} GRAM${commissionLine}

${$.fieldEndedAt}: ${new Date().toLocaleString('ru-RU')}

${$.hintCongratsWinner}
        `.trim();
      }, inlineKeyboard, this.getNotificationImageUrl(domain, true));
    } catch (error) {
      console.error('❌ Ошибка при отправке публичного уведомления о завершении аукциона:', error);
      return false;
    }
  }

  // --- НОВЫЙ ПОЛЬЗОВАТЕЛЬ ---
  async sendPublicNewUserNotification(address: string, isTestnet: boolean = true): Promise<boolean> {
    try {
      const network = this.formatNetwork(isTestnet);

      return await this.sendGroupNotification(async (lang) => {
        const $ = LANG[lang as 'ru' | 'en'] || LANG.ru;
        return `
${$.newUser}

${network}
${$.fieldAddress}: ${await this.formatTonviewerLink(address, isTestnet)}

${$.fieldRegisteredAt}: ${new Date().toLocaleString('ru-RU')}
        `.trim();
      });
    } catch (error) {
      console.error('❌ Ошибка при отправке публичного уведомления о пользователе:', error);
      return false;
    }
  }

  // --- ВЫДАНА ПРОМО-ПОПЫТКА (регистрация нового юзера, см. POST /api/users) ---
  async sendPublicPromoGrantedNotification(address: string, length: string, isTestnet: boolean = true): Promise<boolean> {
    try {
      const network = this.formatNetwork(isTestnet);

      return await this.sendGroupNotification(async (lang) => {
        const $ = LANG[lang as 'ru' | 'en'] || LANG.ru;
        return `
${$.promoGranted}

${network}
${$.fieldAddress}: ${await this.formatTonviewerLink(address, isTestnet)}
${$.fieldLength}: ${length} символов
        `.trim();
      }, [[{ text: LANG.ru.btnRegisterPromo, url: DeeplinkUtils.generateHomeLink() }]]);
    } catch (error) {
      console.error('❌ Ошибка при отправке публичного уведомления о промо-попытке:', error);
      return false;
    }
  }

  // --- ЗАВЕРШЕНИЕ ОБУЧАЛКИ (см. POST /api/tutorial/complete) ---
  // Публично, тем же паттерном, что и sendPublicPromoGrantedNotification —
  // это отдельная вторая награда (за реально пройденные шаги), не промо при
  // регистрации, и её тоже стоит показывать в паблик-чате как соц.доказательство.
  async sendTutorialCompletedNotification(
    address: string,
    length: string,
    isTestnet: boolean = true,
    completedSteps: string[] = [],
    stepDetails: Record<string, string> = {}
  ): Promise<boolean> {
    try {
      return await this.sendGroupNotification(async (lang) => {
        const $ = LANG[lang as 'ru' | 'en'] || LANG.ru;
        // completedSteps — уже id-шаги из TUTORIAL_STEPS (не позиционные
        // булевы флаги, как раньше) — сматчиваем по id и с лейблом, и с
        // деталью (stepDetails[id]), порядок совпадений не важен, потому
        // что каждый шаг ищется по собственному ключу, а не по индексу.
        const stepsList = completedSteps
          .map((stepId) => {
            const label = $.tutorialStepLabels[stepId] || stepId;
            const detail = stepDetails[stepId];
            return `✅ ${label}${detail ? `: ${detail}` : ''}`;
          })
          .join('\n');
        const lengthUnit = lang === 'en' ? 'characters' : 'символов';
        // Домен-формат имени юзера + ссылка на тонвьювер зашита прямо в
        // приветственную строку (formatTonviewerLink уже резолвит адрес →
        // привязанный домен и оборачивает в <a href>) — отдельная строка с
        // сырым адресом ниже больше не нужна, домены дальше по тексту (в
        // деталях шагов) идут plain-текстом, чтобы их линковал сам Telegram
        // как .ton-сайт, а не тонвьювер.
        const domainLink = await this.formatTonviewerLink(address, isTestnet);
        // Сеть в явном виде убрана из мокапа юзера (адрес/сеть дублировали то,
        // что уже видно по ссылке-домену) — но testnet-прохождения всё равно
        // помечаем отдельной строкой, чтобы паблик-чат не путал их с реальными.
        const testnetNote = isTestnet ? `\n${this.formatNetwork(isTestnet)}\n` : '';
        return `
🎓 ${domainLink} ${$.tutorialGraduateSuffix}
${testnetNote}
${$.tutorialResistanceLine}

${$.tutorialRewardGranted}: ${length} ${lengthUnit}.

${$.fieldStepsCompleted} (${completedSteps.length}/9):
${stepsList}
        `.trim();
      }, [[{ text: LANG.ru.btnLearnToo, url: DeeplinkUtils.generateTutorialLink() }]]);
    } catch (error) {
      console.error('❌ Ошибка при отправке уведомления о завершении обучалки:', error);
      return false;
    }
  }

  // --- ПРОМО-РАССЫЛКА (раз в 24 часа, см. таймер в initializeBot) ---
  // Тот же баннер, что и в /start, но отдельным сообщением во все чаты с
  // активной public-подпиской — юзеры, уже видевшие /start один раз, тоже
  // периодически получают напоминание.
  async sendPublicPromoNotification(): Promise<boolean> {
    try {
      return await this.sendGroupNotification(
        (lang) => {
          const $ = LANG[lang as 'ru' | 'en'] || LANG.ru;
          return $.promoBanner;
        },
        [[{ text: LANG.ru.btnRegisterPromo, url: DeeplinkUtils.generateHomeLink() }]]
      );
    } catch (error) {
      console.error('❌ Ошибка при отправке промо-рассылки:', error);
      return false;
    }
  }

  // ==================== СТАРЫЕ МЕТОДЫ (ВЛАДЕЛЕЦ + ГРУППА) ====================

  async sendProxyZoneCreatedNotification(name: string, address: string, owner: string, price: number, isTestnet: boolean = true): Promise<void> {
    if (!this.isBotAvailable()) return;

    try {
      const $ = LANG.ru;
      const network = this.formatNetwork(isTestnet);
      const message = `
${$.proxyZoneCreated}

${network}
${$.fieldName}: <code>${name}</code>
${$.fieldDomainAddress}: ${await this.formatTonviewerLink(address, isTestnet)}
${$.fieldOwner}: ${await this.formatTonviewerLink(owner, isTestnet)}
${$.fieldPrice}: ${price} GRAM
${$.fieldType}: ${$.fieldTypeProxy}

${$.fieldCreatedAt}: ${new Date().toLocaleString('ru-RU')}

${$.hintProxyZone}
      `.trim();

      const miniAppLink = DeeplinkUtils.generateAddSubdomainLink(name, '');
      const inlineKeyboard = [[{ text: $.btnCreateSubdomain, url: miniAppLink }]];

      await this.sendPhotoWithCaption(
        this.ownerId,
        this.getNotificationImageUrl(name, true),
        message,
        inlineKeyboard
      );

      await this.sendPublicProxyZoneCreatedNotification(name, address, owner, price, isTestnet);
    } catch (error) {
      console.error('❌ Ошибка при отправке уведомления о Proxy зоне:', error);
    }
  }

  async sendSBTZoneCreatedNotification(name: string, address: string, owner: string, price: number, bundleAddress: string, currentID: number, isTestnet: boolean = true): Promise<void> {
    if (!this.isBotAvailable()) return;

    try {
      const $ = LANG.ru;
      const network = this.formatNetwork(isTestnet);

      const message = `
${$.sbtZoneCreated}

${network}
${$.fieldName}: <a href="tonsite://${name}">.${name}</a>
${$.fieldCollectionAddress}: ${await this.formatTonviewerLink(bundleAddress, isTestnet)}
${$.fieldDomainAddress}: ${await this.formatTonviewerLink(address, isTestnet)}
${$.fieldOwner}: ${await this.formatTonviewerLink(owner, isTestnet)}
${$.fieldPrice}: ${price} GRAM
${$.fieldType}: ${$.fieldTypeSBT}

${currentID + 1} ${$.hintZoneNumber}

${$.fieldCreatedAt}: ${new Date().toLocaleString('ru-RU')}
      `.trim();

      // Без кнопки "Создать субдомен" — получатель этого уведомления не
      // владелец зоны (это платформенный админ-чат/паблик), кнопка вела бы
      // на страницу, где реально ничего создать нельзя.
      await this.sendPhotoWithCaption(
        this.ownerId,
        this.getNotificationImageUrl(name, false),
        message
      );

      await this.sendPublicSBTZoneCreatedNotification(name, address, owner, price, bundleAddress, currentID, isTestnet);
    } catch (error) {
      console.error('❌ Ошибка при отправке уведомления о SBT зоне:', error);
    }
  }

  async sendAuctionStartedNotification(domain: string, address: string, price: number, isTestnet: boolean = true, bidder?: string): Promise<void> {
    if (!this.isBotAvailable()) return;

    try {
      const $ = LANG.ru;
      const network = this.formatNetwork(isTestnet);
      const [subdomainName, zoneName] = DeeplinkUtils.formatDomainForUrl(domain);
      const bidderLine = bidder ? `\n${$.fieldBidder}: ${await this.formatTonviewerLink(bidder, isTestnet)}` : '';

      const message = `
${$.auctionStarted}

${network}
${$.fieldDomain}: <code>${domain}</code>
${$.fieldOwner}: ${await this.formatTonviewerLink(address, isTestnet)}${bidderLine}
${$.fieldPrice}: ${price} GRAM
${$.fieldAuctionType}: ${$.fieldAuctionTypeProxy}

${$.fieldStartTime}: ${new Date().toLocaleString('ru-RU')}
${$.fieldEndTime}: ${$.hintAuctionEnds}

${$.hintHurryUp}
      `.trim();

      const miniAppLink = DeeplinkUtils.generateAddSubdomainLink(zoneName as string, subdomainName as string);
      const inlineKeyboard = [[{ text: $.btnPlaceBid, url: miniAppLink }]];

      await this.sendPhotoWithCaption(
        this.ownerId,
        this.getNotificationImageUrl(domain, true),
        message,
        inlineKeyboard
      );

      await this.sendPublicAuctionStartedNotification(domain, address, price, isTestnet, bidder);
    } catch (error) {
      console.error('❌ Ошибка при отправке уведомления о старте аукциона:', error);
    }
  }

  async sendNewBidNotification(domain: string, bidder: string, amount: number, previousBidder: string, isTestnet: boolean = true): Promise<void> {
    if (!this.isBotAvailable()) return;

    try {
      const $ = LANG.ru;
      const network = this.formatNetwork(isTestnet);
      const [subdomainName, zoneName] = DeeplinkUtils.formatDomainForUrl(domain);
      const previousBidderInfo = previousBidder
        ? `\n${$.fieldPreviousBidder}: ${await this.formatTonviewerLink(previousBidder, isTestnet)}`
        : '';

      const message = `
${$.newBid}

${network}
${$.fieldDomain}: <code>${domain}</code>
${$.fieldBidder}: ${await this.formatTonviewerLink(bidder, isTestnet)}
${$.fieldAmount}: ${amount} GRAM${previousBidderInfo}

${$.fieldBidTime}: ${new Date().toLocaleString('ru-RU')}
      `.trim();

      const miniAppLink = DeeplinkUtils.generateAddSubdomainLink(zoneName as string, subdomainName as string);
      const inlineKeyboard = [[{ text: $.btnPlaceBid, url: miniAppLink }]];

      await this.sendPhotoWithCaption(
        this.ownerId,
        this.getNotificationImageUrl(domain, true),
        message,
        inlineKeyboard
      );

      await this.sendPublicNewBidNotification(domain, bidder, amount, previousBidder, isTestnet);
    } catch (error) {
      console.error('❌ Ошибка при отправке уведомления о ставке:', error);
    }
  }

  async sendSBTSubdomainMintedNotification(domain: string, address: string, owner: string, price: number, isTestnet: boolean = true): Promise<void> {
    if (!this.isBotAvailable()) return;

    try {
      const $ = LANG.ru;
      const network = this.formatNetwork(isTestnet);

      const message = `
${$.sbtSubdomainMinted}

${network}
${this.domainFieldLabel($, domain)}: <a href="tonsite://${domain}">${domain}</a>
${$.fieldAddress}: ${await this.formatTonviewerLink(address, isTestnet)}
${$.fieldOwner}: ${await this.formatTonviewerLink(owner, isTestnet)}
${$.fieldPrice}: ${price} GRAM

${$.fieldMintTime}: ${new Date().toLocaleString('ru-RU')}
      `.trim();

      await this.sendPhotoWithCaption(
        this.ownerId,
        this.getNotificationImageUrl(domain, false),
        message
      );

      await this.sendPublicSBTSubdomainMintedNotification(domain, address, owner, price, isTestnet);
    } catch (error) {
      console.error('❌ Ошибка при отправке уведомления о SBT субдомене:', error);
    }
  }

  async sendAuctionEndedNotification(domain: string, winner: string, finalPrice: number, isTestnet: boolean = true, itemAddress?: string, collectionAddress?: string, ownerCommission?: number): Promise<void> {
    if (!this.isBotAvailable()) return;

    try {
      const $ = LANG.ru;
      const network = this.formatNetwork(isTestnet);
      const commissionLine = ownerCommission !== undefined ? `\n${$.fieldOwnerCommission}: ${ownerCommission} GRAM` : '';

      const message = `
${$.auctionEnded}

${network}
${this.domainFieldLabel($, domain)}: <a href="tonsite://${domain}">${domain}</a>
${itemAddress ? `${$.fieldAddress}: ${await this.formatTonviewerLink(itemAddress, isTestnet)}\n` : ''}${$.fieldWinner}: ${await this.formatTonviewerLink(winner, isTestnet)}
${$.fieldFinalPrice}: ${finalPrice} GRAM${commissionLine}

${$.fieldEndedAt}: ${new Date().toLocaleString('ru-RU')}
      `.trim();

      const miniAppLink = DeeplinkUtils.generateMarketLink(domain);
      const inlineKeyboard = [[{ text: $.btnViewMarket, url: miniAppLink }]];
      if (itemAddress && collectionAddress) {
        const getGemsUrl = this.getGetGemsLink(collectionAddress, itemAddress, isTestnet);
        if (getGemsUrl) inlineKeyboard[0]!.push({ text: $.btnViewGetGems, url: getGemsUrl });
      }

      await this.sendPhotoWithCaption(
        this.ownerId,
        this.getNotificationImageUrl(domain, true),
        message,
        inlineKeyboard
      );

      await this.sendPublicAuctionEndedNotification(domain, winner, finalPrice, isTestnet, itemAddress, collectionAddress, ownerCommission);
    } catch (error) {
      console.error('❌ Ошибка при отправке уведомления о завершении аукциона:', error);
    }
  }

  async sendNewUserNotification(address: string, isTestnet: boolean = true): Promise<void> {
    if (!this.isBotAvailable()) return;

    try {
      const $ = LANG.ru;
      const network = this.formatNetwork(isTestnet);

      const message = `
${$.newUser}

${network}
${$.fieldAddress}: ${await this.formatTonviewerLink(address, isTestnet)}

${$.fieldRegisteredAt}: ${new Date().toLocaleString('ru-RU')}
      `.trim();

      await this.bot!.sendMessage(this.ownerId, message, { parse_mode: 'HTML' });

      await this.sendPublicNewUserNotification(address, isTestnet);
    } catch (error) {
      console.error('❌ Ошибка при отправке уведомления о пользователе:', error);
    }
  }

  // ==================== МЕТОДЫ ДЛЯ РАБОТЫ С ЧАТАМИ ====================

  getChatHistory(domain: string, userAddress: string, isTestnet: boolean = true): any[] {
    try {
      const db = this.getDatabase(isTestnet);
      const chat = db.prepare('SELECT * FROM chats WHERE domain = ? AND userAddress = ?').get(domain, userAddress) as any;
      if (!chat) return [];
      return db.prepare('SELECT * FROM messages WHERE chatId = ? ORDER BY timestamp ASC').all(chat.id) as any[];
    } catch (error) {
      console.error('❌ Ошибка при получении истории чата:', error);
      return [];
    }
  }

  saveUserMessage(domain: string, userAddress: string, messageText: string, isTestnet: boolean = true): boolean {
    try {
      const db = this.getDatabase(isTestnet);
      let chat = db.prepare('SELECT * FROM chats WHERE domain = ? AND userAddress = ?').get(domain, userAddress) as any;

      if (!chat) {
        const stmt = db.prepare(`INSERT INTO chats (domain, userAddress) VALUES (?, ?) RETURNING *`);
        chat = stmt.get(domain, userAddress);
      }

      const messageId = Math.random().toString(36).substring(2, 15);
      db.prepare('INSERT INTO messages (id, chatId, sender, text) VALUES (?, ?, ?, ?)')
        .run(messageId, chat.id, 'user', messageText);
      db.prepare('UPDATE chats SET updatedAt = CURRENT_TIMESTAMP WHERE id = ?').run(chat.id);

      return true;
    } catch (error) {
      console.error('❌ Ошибка при сохранении сообщения пользователя в БД:', error);
      return false;
    }
  }

  getActiveChats(isTestnet: boolean = true): any[] {
    try {
      const db = this.getDatabase(isTestnet);
      return db.prepare(`
        SELECT c.*,
               (SELECT COUNT(*) FROM messages m WHERE m.chatId = c.id) as messageCount,
               (SELECT MAX(timestamp) FROM messages m WHERE m.chatId = c.id) as lastMessageTime
        FROM chats c
        WHERE c.status = 'active'
        ORDER BY c.updatedAt DESC
      `).all() as any[];
    } catch (error) {
      console.error('❌ Ошибка при получении активных чатов:', error);
      return [];
    }
  }

  closeChat(domain: string, userAddress: string, isTestnet: boolean = true): boolean {
    try {
      const db = this.getDatabase(isTestnet);
      const result = db.prepare(
        'UPDATE chats SET status = "closed", updatedAt = CURRENT_TIMESTAMP WHERE domain = ? AND userAddress = ?'
      ).run(domain, userAddress);
      return result.changes > 0;
    } catch (error) {
      console.error('❌ Ошибка при закрытии чата:', error);
      return false;
    }
  }

  // ==================== УВЕДОМЛЕНИЯ О ПЛАТЕЖАХ ====================

  // Личное ЛС юзеру, чей кошелёк привязан к chat_id (см.
  // telegram_wallet_links/verifyTelegramInitData) — продавцу бенефициарства
  // пришёл оффер. В отличие от остальных Notification-методов выше это не
  // широковещательная рассылка по подпискам, а разовое сообщение конкретному
  // chat_id, поэтому не проверяем subscriptions и шлём напрямую.
  // Личное сообщение владельцу bagID с настоящей инлайн-кнопкой (не
  // нативный share sheet мини-аппы) — тот же паттерн, что уже используется
  // в Operator-меню (generateTorrentDownloadLinkForDomain) и в публичных
  // уведомлениях об оплате хранения (generateTorrentDownloadLink), только
  // адресовано конкретному юзеру, чтобы он сам переслал сообщение, кому
  // нужно. domain — если bagId был привязан к DNS-записи, ссылка ведёт по
  // имени домена (человекочитаемо), иначе — по голому bagID.
  async sendTorrentShareMessage(chatId: string, bagId: string, domain?: string): Promise<boolean> {
    if (!this.isBotAvailable()) return false;
    try {
      const $ = this.t(chatId);
      const link = domain
        ? DeeplinkUtils.generateTorrentDownloadLinkForDomain(domain)
        : DeeplinkUtils.generateTorrentDownloadLink(bagId);
      const message = `${$.torrentShareReady}\n\n${domain ? domain : `<code>${bagId}</code>`}`;
      await this.bot!.sendMessage(chatId, message, {
        parse_mode: 'HTML',
        reply_markup: { inline_keyboard: [[{ text: $.btnShareTorrent, url: link }]] },
      });
      return true;
    } catch (error) {
      console.error('❌ Ошибка при отправке личного сообщения для шеринга торрента:', error);
      return false;
    }
  }

  async sendBeneficiaryOfferNotification(chatId: string, zoneName: string, priceTon: number): Promise<void> {
    if (!this.isBotAvailable()) return;
    try {
      const $ = this.t(chatId);
      const message = `${$.beneficiaryOfferNotifTitle}\n\n${zoneName}: <b>${priceTon} TON</b>`;
      await this.bot!.sendMessage(chatId, message, {
        parse_mode: 'HTML',
        reply_markup: { inline_keyboard: [[{ text: $.btnOpenSubdom, url: DeeplinkUtils.generateMarketLink() }]] },
      });
    } catch (error) {
      console.error('❌ Ошибка при отправке личного уведомления об оффере:', error);
    }
  }

  async sendPaymentRecordedNotification(address: string, zoneType: string, length: number, isTestnet: boolean = true, price?: number): Promise<void> {
    if (!this.isBotAvailable()) return;

    try {
      const $ = LANG.ru;
      const network = this.formatNetwork(isTestnet);
      const zoneTypeText = zoneType === 'proxy' ? 'Proxy' : 'SBT';
      const formattedLength = length === 9 ? '9+' : String(length);
      const priceLine = price !== undefined ? `\n${$.fieldPrice}: ${price} GRAM` : '';

      const message = `
${$.paymentRecorded}

${network}
${$.fieldAddress}: ${await this.formatTonviewerLink(address, isTestnet)}
${$.fieldZoneType}: ${zoneTypeText}
${$.fieldLength}: ${formattedLength} символов${priceLine}

${$.fieldTime}: ${new Date().toLocaleString('ru-RU')}

💡 ${zoneType === 'proxy' ? $.hintPaymentProxy : $.hintPaymentSBT} ${formattedLength} символов.
      `.trim();

      await this.bot!.sendMessage(this.ownerId, message, { parse_mode: 'HTML' });

      await this.sendPublicPaymentRecordedNotification(address, zoneType, length, isTestnet, price);
    } catch (error) {
      console.error('❌ Ошибка при отправке уведомления об оплаченной попытке:', error);
    }
  }

  async sendPublicPaymentRecordedNotification(address: string, zoneType: string, length: number, isTestnet: boolean = true, price?: number): Promise<boolean> {
    try {
      const network = this.formatNetwork(isTestnet);

      return await this.sendGroupNotification(async (lang) => {
        const $ = LANG[lang as 'ru' | 'en'] || LANG.ru;
        const zoneTypeText = zoneType === 'proxy' ? 'Proxy' : 'SBT';
        const formattedLength = length === 9 ? '9+' : String(length);
        const priceLine = price !== undefined ? `\n${$.fieldPrice}: ${price} GRAM` : '';

        return `
${$.paymentRecorded}

${network}
${$.fieldAddress}: ${await this.formatTonviewerLink(address, isTestnet)}
${$.fieldZoneType}: ${zoneTypeText}
${$.fieldLength}: ${formattedLength} символов${priceLine}

${$.fieldTime}: ${new Date().toLocaleString('ru-RU')}

🎯 ${zoneType === 'proxy' ? $.hintPaymentProxy : $.hintPaymentSBT}!
        `.trim();
      });
    } catch (error) {
      console.error('❌ Ошибка при отправке публичного уведомления об оплаченной попытке:', error);
      return false;
    }
  }

  // ==================== ОБСЕРВАБИЛИТИ: ОШИБКИ КЛИЕНТА (TG Mini App) ====================
  // Фронтенд не может писать в docker-логи (браузер, не контейнер) — вместо
  // грепа логов этот relay-эндпоинт (POST /api/notifications/client-error,
  // см. server-sqlite.ts) шлёт структурированную ошибку сюда, боту, тем же
  // паттерном, что и остальные админ-уведомления. Не персистится в БД —
  // это алерт, не история; при нужде в истории см. Plausible/структурные
  // console.log на фронте (structuredLog.ts).

  async sendClientErrorNotification(
    event: string,
    errorMessage: string,
    context: Record<string, unknown> | undefined,
    isTestnet: boolean = true
  ): Promise<void> {
    if (!this.isBotAvailable()) return;

    const escapeHtml = (s: string): string =>
      s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

    try {
      const network = this.formatNetwork(isTestnet);
      const contextText = context && Object.keys(context).length > 0
        ? `\n\n📎 Контекст:\n<code>${escapeHtml(JSON.stringify(context)).slice(0, 500)}</code>`
        : '';

      const message = `
🚨 <b>Ошибка на клиенте</b>

${network}
Событие: <code>${escapeHtml(event).slice(0, 120)}</code>
Ошибка: ${escapeHtml(errorMessage).slice(0, 500)}${contextText}

Время: ${new Date().toLocaleString('ru-RU')}
      `.trim();

      await this.bot!.sendMessage(this.ownerId, message, { parse_mode: 'HTML' });
    } catch (error) {
      console.error('❌ Ошибка при отправке уведомления об ошибке клиента:', error);
    }
  }

  async sendPaymentConsumedNotification(address: string, zoneType: string, length: number, isTestnet: boolean = true, price?: number): Promise<void> {
    if (!this.isBotAvailable()) return;

    try {
      const $ = LANG.ru;
      const network = this.formatNetwork(isTestnet);
      const zoneTypeText = zoneType === 'proxy' ? 'Proxy' : 'SBT';
      const formattedLength = length === 9 ? '9+' : String(length);
      const priceLine = price !== undefined ? `\n${$.fieldPrice}: ${price} GRAM` : '';

      const message = `
${$.paymentConsumed}

${network}
${$.fieldAddress}: ${await this.formatTonviewerLink(address, isTestnet)}
${$.fieldZoneType}: ${zoneTypeText}
${$.fieldLength}: ${formattedLength} символов${priceLine}

${$.fieldTime}: ${new Date().toLocaleString('ru-RU')}

✅ ${$.hintPaymentUsed} ${zoneTypeText.toLowerCase()}-зоны.
      `.trim();

      await this.bot!.sendMessage(this.ownerId, message, { parse_mode: 'HTML' });

      await this.sendPublicPaymentConsumedNotification(address, zoneType, length, isTestnet, price);
    } catch (error) {
      console.error('❌ Ошибка при отправке уведомления об использовании оплаченной попытки:', error);
    }
  }

  async sendPublicPaymentConsumedNotification(address: string, zoneType: string, length: number, isTestnet: boolean = true, price?: number): Promise<boolean> {
    try {
      const network = this.formatNetwork(isTestnet);

      return await this.sendGroupNotification(async (lang) => {
        const $ = LANG[lang as 'ru' | 'en'] || LANG.ru;
        const zoneTypeText = zoneType === 'proxy' ? 'Proxy' : 'SBT';
        const priceLine = price !== undefined ? `\n${$.fieldPrice}: ${price} GRAM` : '';

        return `
${$.paymentConsumed}

${network}
${$.fieldAddress}: ${await this.formatTonviewerLink(address, isTestnet)}
${$.fieldZoneType}: ${zoneTypeText}
${$.fieldLength}: ${length} символов${priceLine}

${$.fieldTime}: ${new Date().toLocaleString('ru-RU')}

✅ ${$.hintPaymentCreated} ${zoneTypeText.toLowerCase()}-зону используя оплаченную попытку!
        `.trim();
      });
    } catch (error) {
      console.error('❌ Ошибка при отправке публичного уведомления об использовании оплаченной попытки:', error);
      return false;
    }
  }

  async sendPaymentErrorNotification(address: string, zoneType: string, length: number, errorMessage: string, isTestnet: boolean = true): Promise<void> {
    if (!this.isBotAvailable()) return;

    try {
      const $ = LANG.ru;
      const network = this.formatNetwork(isTestnet);
      const zoneTypeText = zoneType === 'proxy' ? 'Proxy' : 'SBT';

      const message = `
${$.paymentError}

${network}
${$.fieldAddress}: ${await this.formatTonviewerLink(address, isTestnet)}
${$.fieldZoneType}: ${zoneTypeText}
${$.fieldLength}: ${length} символов

${$.fieldError}: ${errorMessage}

${$.fieldTime}: ${new Date().toLocaleString('ru-RU')}
      `.trim();

      await this.bot!.sendMessage(this.ownerId, message, { parse_mode: 'HTML' });
    } catch (error) {
      console.error('❌ Ошибка при отправке уведомления об ошибке оплаты:', error);
    }
  }

  // ==================== СТАТИСТИКА ====================

  getChatStats(isTestnet: boolean = true): any {
    try {
      const db = this.getDatabase(isTestnet);
      return db.prepare(`
        SELECT
          COUNT(*) as totalChats,
          SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) as activeChats,
          SUM(CASE WHEN status = 'closed' THEN 1 ELSE 0 END) as closedChats,
          (SELECT COUNT(*) FROM messages) as totalMessages,
          (SELECT COUNT(*) FROM messages WHERE sender = 'user') as userMessages,
          (SELECT COUNT(*) FROM messages WHERE sender = 'operator') as operatorMessages
        FROM chats
      `).get() as any;
    } catch (error) {
      console.error('❌ Ошибка при получении статистики чатов:', error);
      return { totalChats: 0, activeChats: 0, closedChats: 0, totalMessages: 0, userMessages: 0, operatorMessages: 0 };
    }
  }

  // Этот класс держит СВОИ независимые коннекшны к тем же .db-файлам
  // (this.testnetDb/this.mainnetDb, отдельно от тех, что открывает
  // server-sqlite.ts) — их WAL тоже нужно сливать в основной файл на
  // остановке контейнера, иначе теряются записи чатов/подписок.
  checkpointAndClose(): void {
    try {
      this.testnetDb.pragma('wal_checkpoint(TRUNCATE)');
      this.mainnetDb.pragma('wal_checkpoint(TRUNCATE)');
      this.testnetDb.close();
      this.mainnetDb.close();
    } catch (error) {
      console.error('❌ Ошибка при чекпоинте/закрытии баз бота:', error);
    }
  }
}

// Создаем и экспортируем экземпляр бота
const telegramBotService = new TelegramBotService();
export default telegramBotService;
