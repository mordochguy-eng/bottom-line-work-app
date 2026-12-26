// שם להצגה: השם באלפון שלי; אם אין — מספר טלפון, ושם התצוגה מוואטסאפ רק מתחתיו.
const norm = (s) => String(s || '').trim().toLowerCase();
const digits = (s) => String(s || '').replace(/\D/g, '');
const isPhoneLike = (s) => /^\+?[\d\s-]{9,}$/.test(String(s || '').trim());

export function formatPhone(phone) {
  const d = digits(phone);
  if (/^9725\d{8}$/.test(d)) return `0${d.slice(3, 5)}-${d.slice(5)}`;
  return d ? `+${d}` : '';
}

function findPerson(item, name, people) {
  const chatId = String(item.chat_id);
  if (!chatId.endsWith('@g.us')) return people.find(p => p.ids.includes(chatId));
  const wanted = norm(name);
  const matches = people.filter(p => norm(p.savedName) === wanted || norm(p.displayName) === wanted
    || (isPhoneLike(name) && p.phone && p.phone === digits(name)));
  const inChat = matches.filter(p => p.chats.includes(chatId));
  // שני אנשים עם אותו שם — לא מנחשים
  const found = inChat.length ? inChat : matches;
  return found.length === 1 ? found[0] : null;
}

/** name = the name the task currently carries. Returns { title, sub }. */
export function resolvePerson(item, name, people) {
  const chatId = String(item.chat_id);
  if (!people.length || chatId === 'manual') return { title: name, sub: '' };
  const person = findPerson(item, name, people);
  if (person?.savedName) return { title: person.savedName, sub: '' };
  const phone = person?.phone || (chatId.endsWith('@c.us') ? digits(chatId) : '');
  if (!phone) return { title: name, sub: '' };
  const display = person?.displayName || (isPhoneLike(name) ? '' : name);
  return { title: formatPhone(phone), sub: display || '' };
}
