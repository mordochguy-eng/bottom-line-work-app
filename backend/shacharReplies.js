// תשובות מתאמות לבקשות שדרוג, בשביל דשבורד "שחר און": רק הודעות נכנסות שמזכירות אורח או מספר הזמנה שממתינים,
// ורק משולחים שהוגדרו. פונקציה טהורה — בלי גישה לרשת או לקבצים.
const norm = (t) => String(t || '').replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069"'`׳״]/g, '').replace(/[^0-9A-Za-zא-ת]+/g, ' ').trim().toLowerCase();
const hasTerm = (text, term) => {
  const words = norm(text).split(' ');
  const tokens = norm(term).split(' ').filter((w) => w.length > 1).map((w) => (w.length > 3 && w.startsWith('ו') ? w.slice(1) : w));
  return !!tokens.length && (tokens.length > 1 || tokens[0].length >= 3)
    && tokens.every((t) => words.some((w) => w === t || (w.length === t.length + 1 && 'ולמב'.includes(w[0]) && w.slice(1) === t)));
};

export function findReplies(list, { names = [], bookings = [], senders = [], days = 30 } = {}, now = Date.now()) {
  const terms = [...names, ...bookings.filter((b) => /^\d{6,}$/.test(String(b)))].map(String);
  const allowed = senders.map(norm).filter(Boolean);
  const cutoff = now / 1000 - days * 86400;
  const recent = list.filter((m) => m.timestamp >= cutoff).sort((a, b) => a.timestamp - b.timestamp);
  const messages = [], others = new Set();
  recent.forEach((m, i) => {
    let text = m.text;
    const own = terms.filter((t) => hasTerm(m.text, t));
    if (!own.length) {   // תשובה על הודעה מצוטטת ("אושר") — מצרפים את האורח שבציטוט, אם הוא יחיד
      const byName = names.filter((t) => hasTerm(m.quoted, t));
      const quoted = byName.length ? byName : terms.filter((t) => hasTerm(m.quoted, t));
      if (quoted.length !== 1) return;
      text = `${quoted[0]} — ${m.text}`;
    }
    if (!allowed.some((s) => norm(m.senderName).includes(s))) { others.add(m.senderName); return; }
    // השם בהודעה אחת והתשובה בהודעה שאחריה מאותו שולח (עד 10 דקות)
    const next = recent.slice(i + 1).find((n) => n.chatId === m.chatId && n.senderName === m.senderName);
    if (next && next.timestamp - m.timestamp <= 600 && !terms.some((t) => hasTerm(next.text, t))) text += `\n${next.text}`;
    messages.push({ from: `${m.senderName} (וואטסאפ)`, at: m.timestamp * 1000, text });
  });
  return { messages: messages.slice(-60), otherSenders: [...others].slice(0, 8) };
}
