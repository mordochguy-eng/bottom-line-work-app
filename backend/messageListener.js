import * as db from './database.js';
import * as wa from './baileysClient.js';
import { draftAutoReply } from './gemini.js';

// Polling loop over the in-memory notification queue (filled by baileysClient) that drafts
// auto-replies (1:1 only, contact/FAQ-gated) into the approval queue.
// Task tracking is done per conversation in tracker.js.
//
// While the computer is off nothing is collected; WhatsApp usually redelivers recent
// missed messages when the connection comes back (they arrive through the same queue).

const IDLE_INTERVAL_MS = 4000; // how often we check when the queue was empty last time
const BUSY_DELAY_MS = 250;     // how fast we drain back-to-back when there's a backlog
const DRAIN_SAFETY_CAP = 300;  // hard stop for a manual "sync now" so it can't run forever

let polling = false;
let timer = null;

function isEligibleContact(contacts, chatId) {
  return contacts.some(c => c.chat_id === chatId);
}

// Naive keyword-overlap FAQ match. Good enough as a pre-filter since every
// draft still requires human approval before anything is sent.
function matchFaq(faqs, text) {
  const lower = (text || '').toLowerCase();
  let best = null;
  let bestScore = 0;
  for (const f of faqs) {
    const qWords = f.question.toLowerCase().split(/\s+/).filter(Boolean);
    const score = qWords.filter(w => lower.includes(w)).length / Math.max(qWords.length, 1);
    if (score > bestScore) { bestScore = score; best = f; }
  }
  return bestScore >= 0.5 ? best : null;
}

async function runAutoReply(settings, parsed) {
  if (parsed.isGroup || !settings.autoReplyEnabled) return false;
  const [contacts, faqs] = await Promise.all([db.getContacts(), db.getFaqs()]);
  const known = isEligibleContact(contacts, parsed.chatId);
  const faqMatch = known ? null : matchFaq(faqs, parsed.text);
  if (!known && !faqMatch) return false;

  const draft = await draftAutoReply(settings.geminiApiKey, {
    senderName: parsed.senderName,
    incomingMessage: parsed.text,
    faqs,
    isKnownContact: known
  });
  await db.addToApprovalQueue({
    chat_id: parsed.chatId,
    sender_name: parsed.senderName,
    incoming_message: parsed.text,
    draft_reply: draft,
    match_reason: known ? 'איש קשר מאושר' : `שאלה נפוצה: ${faqMatch.question}`
  });
  return true;
}

/** Pops and processes exactly one notification. Returns whether one was found (i.e. whether the queue might have more). */
async function processOneNotification() {
  const settings = await db.getSettings();
  if (!settings.autoReplyEnabled) return { found: false };

  const notification = await wa.receiveNotification();
  if (!notification) return { found: false };

  let replyQueued = false;
  try {
    const parsed = notification.parsed;
    if (parsed && settings.geminiApiKey) {
      replyQueued = await runAutoReply(settings, parsed).catch(err => { console.error('[messageListener] auto-reply error:', err.message); return false; });
    }
  } catch (err) {
    console.error('[messageListener] Error processing notification:', err.message);
  }
  return { found: true, replyQueued };
}

export function startMessageListener() {
  if (polling) return;
  polling = true;
  const loop = async () => {
    if (!polling) return;
    let found = false;
    try {
      ({ found } = await processOneNotification());
    } catch (err) {
      console.error('[messageListener] poll error:', err.message);
    }
    timer = setTimeout(loop, found ? BUSY_DELAY_MS : IDLE_INTERVAL_MS);
  };
  loop();
}

export function stopMessageListener() {
  polling = false;
  if (timer) clearTimeout(timer);
}

/** Manually drains whatever is currently queued, right now, instead of waiting for the background loop. */
export async function drainQueueNow() {
  let consumed = 0;
  let repliesQueued = 0;
  for (let i = 0; i < DRAIN_SAFETY_CAP; i++) {
    const result = await processOneNotification();
    if (!result.found) break;
    consumed++;
    if (result.replyQueued) repliesQueued++;
  }
  return { consumed, repliesQueued, hitSafetyCap: consumed === DRAIN_SAFETY_CAP };
}
