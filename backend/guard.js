// השרת פתוח רק למחשב עצמו: אין בו הזדהות, ולכן חוסמים אתרים זרים (Origin) ו-DNS rebinding (Host).
const LOCAL_HOST = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i;
const LOCAL_ORIGIN = /^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i;
// דשבורד "שחר און" נפתח כקובץ מקומי (Origin הוא null) — רק לנתיב הזה
const FILE_ORIGIN_PATHS = new Set(['/api/shachar/replies']);

export function isAllowed({ host, origin, path }) {
  if (!LOCAL_HOST.test(host || '')) return false;
  if (!origin || LOCAL_ORIGIN.test(origin)) return true;
  return origin === 'null' && FILE_ORIGIN_PATHS.has(path.toLowerCase().replace(/\/+$/, ''));
}

export function localOnly(req, res, next) {
  if (isAllowed({ host: req.headers.host, origin: req.headers.origin, path: req.path })) return next();
  res.status(403).json({ error: 'forbidden' });
}
