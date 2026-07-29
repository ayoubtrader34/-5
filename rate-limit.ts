import 'server-only';

/**
 * تحديد المعدّل — نافذة زمنية منزلقة في ذاكرة العملية.
 *
 * ⚠ قيد معروف: الذاكرة محلية لكل نسخة من الخادم. على نسخة واحدة (وهو
 * حال مطعم واحد) هذا كافٍ تماماً. عند التوسّع لعدة نسخ يجب استبدال
 * التخزين بـ Redis أو Upstash، وإلا صار الحدّ مضروباً في عدد النسخ.
 *
 * ذكرتُ القيد هنا لأن الحدّ الصامت المكسور أسوأ من عدم وجود حدّ:
 * يعطي طمأنينة كاذبة.
 */

interface Bucket {
  hits: number[];
  blockedUntil?: number;
}

const buckets = new Map<string, Bucket>();
let lastSweep = Date.now();

/** تنظيف دوري حتى لا تتضخّم الخريطة مع الوقت. */
function sweep(now: number) {
  if (now - lastSweep < 60_000) return;
  lastSweep = now;
  for (const [key, bucket] of buckets) {
    const fresh = bucket.hits.filter((t) => now - t < 3_600_000);
    if (fresh.length === 0 && (bucket.blockedUntil ?? 0) < now) {
      buckets.delete(key);
    } else {
      bucket.hits = fresh;
    }
  }
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

export function rateLimit(
  key: string,
  opts: { limit: number; windowMs: number; blockMs?: number },
): RateLimitResult {
  const now = Date.now();
  sweep(now);

  const bucket = buckets.get(key) ?? { hits: [] };
  buckets.set(key, bucket);

  if (bucket.blockedUntil && bucket.blockedUntil > now) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.ceil((bucket.blockedUntil - now) / 1000),
    };
  }

  bucket.hits = bucket.hits.filter((t) => now - t < opts.windowMs);

  if (bucket.hits.length >= opts.limit) {
    if (opts.blockMs) bucket.blockedUntil = now + opts.blockMs;
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.ceil((opts.blockMs ?? opts.windowMs) / 1000),
    };
  }

  bucket.hits.push(now);
  return {
    allowed: true,
    remaining: opts.limit - bucket.hits.length,
    retryAfterSeconds: 0,
  };
}

/** يُصفّر العدّاد بعد نجاح العملية — الدخول الصحيح يمسح المحاولات الفاشلة. */
export function resetLimit(key: string) {
  buckets.delete(key);
}

export function clientKey(req: Request, scope: string) {
  const ip =
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    req.headers.get('x-real-ip') ??
    'local';
  return `${scope}:${ip}`;
}
