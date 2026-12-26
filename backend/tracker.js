// מעקב "מה אני חייב / מה חייבים לי": מנתח שיחה שלמה (כולל ההודעות שלי) אחרי שנרגעה.
// קריאה בלבד: עובד על ההודעות שכבר שמורות בזיכרון, לא שולח ולא פונה לוואטסאפ.
import * as db from './database.js';
import * as wa from './baileysClient.js';
import { findCommitments } from './gemini.js';

const INTERVAL_MS = 3 * 60 * 1000;
const QUIET_SEC = 2 * 60;        // ממתינים שהשיחה תירגע לפני ניתוח
const FIRST_LOOKBACK_SEC = 3 * 86400;
const CONTEXT_MESSAGES = 10;     // הודעות קודמות להקשר
const MAX_NEW_MESSAGES = 40;
const MAX_CHATS_PER_RUN = 8;     // תקרה לקריאות Gemini בכל סבב

let running = null;

export function planChat(messages, cursor, nowSec, quietSec = QUIET_SEC) {
  const fresh = messages.filter(m => m.ts > cursor && m.text);
  if (!fresh.length) return null;
  const last = fresh[fresh.length - 1].ts;
  if (nowSec - last < quietSec && fresh.length < MAX_NEW_MESSAGES) return null;
  const batch = fresh.slice(0, MAX_NEW_MESSAGES); // הישנות קודם; השאר בסבב הבא
  const context = messages.filter(m => m.ts <= cursor && m.text).slice(-CONTEXT_MESSAGES);
  return { context, batch, newCursor: batch[batch.length - 1].ts };
}

async function analyzeAll({ quietSec }) {
  const totals = { analyzed: 0, added: 0 };
  const settings = await db.getSettings();
  if (!settings.liveInsightsEnabled || !settings.geminiApiKey) return totals;

  const [chats, cursors, items] = await Promise.all([db.getChats(), db.getTrackerState(), db.getActionItems()]);
  const nowSec = Math.floor(Date.now() / 1000);
  const plans = [];
  for (const { chatId, contactName, messages } of wa.getStoredConversations()) {
    const chat = chats.find(c => c.chat_id === chatId);
    if (chat?.profile_type === 'info') continue;
    const plan = planChat(messages, cursors[chatId] ?? nowSec - FIRST_LOOKBACK_SEC, nowSec, quietSec);
    if (plan) plans.push({ chatId, contactName, chat, ...plan });
  }
  plans.sort((a, b) => a.newCursor - b.newCursor);

  for (const p of plans.slice(0, MAX_CHATS_PER_RUN)) {
    const isGroup = p.chatId.endsWith('@g.us');
    const chatName = p.chat?.name || p.contactName || 'שיחה פרטית';
    const all = [...p.context, ...p.batch];
    try {
      const found = await findCommitments(settings.geminiApiKey, {
        chatName,
        isGroup,
        messages: all.map((m, i) => ({ n: i + 1, isNew: i >= p.context.length, from: m.fromMe ? 'אני' : m.senderName, text: m.text, ts: m.ts })),
        openTasks: items.filter(t => t.chat_id === p.chatId && !t.completed).map(t => t.task)
      });
      const rows = found.filter(f => f?.task).map(f => {
        const source = all[Number(f.messageNumber) - 1] || p.batch[p.batch.length - 1];
        return {
          task: f.task,
          direction: f.direction,
          person: (isGroup ? f.person : p.contactName || f.person) || chatName,
          assignee: f.person || '',
          category: f.category || null,
          deadline: f.deadline || null,
          quote: `${source.fromMe ? 'אני' : source.senderName}: ${source.text}`.slice(0, 500),
          created_at: new Date(source.ts * 1000).toISOString()
        };
      });
      if (rows.length) totals.added += (await db.insertActionItems(p.chatId, rows)).length;
      // מתקדמים רק אחרי הצלחה, כדי ששגיאת Gemini לא תאבד בקשה
      await db.setTrackerCursor(p.chatId, p.newCursor);
      totals.analyzed += p.batch.length;
    } catch (err) {
      console.error('[tracker] analysis failed:', err.message);
    }
  }
  return totals;
}

export function runTracker(opts = {}) {
  if (!running) running = analyzeAll(opts).finally(() => { running = null; });
  return running;
}

export function startTracker() {
  setInterval(() => runTracker().catch(err => console.error('[tracker]', err.message)), INTERVAL_MS);
}
