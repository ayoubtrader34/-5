import { NextResponse, type NextRequest } from 'next/server';
import { jwtVerify } from 'jose';

const SECRET = new TextEncoder().encode(
  process.env.JWT_SECRET ?? 'dev-only-change-me',
);

const PUBLIC_PATHS = [
  '/login',
  '/api/auth/login',
  '/manifest.json',
  '/.well-known/',
];

const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  /**
   * منع تزوير الطلبات عبر المواقع (CSRF).
   *
   * كوكي الجلسة SameSite=Lax يمنع إرسالها مع POST من نطاق آخر، لكن
   * الاعتماد على ذلك وحده هشّ. لذلك نتحقّق صراحةً أن مصدر أي طلب
   * مُعدِّل هو نطاقنا نفسه.
   *
   * Next.js يفحص المصدر في Server Actions تلقائياً؛ هذا يغطّي مسارات
   * API التي نكتبها بأيدينا.
   */
  if (MUTATING.has(req.method)) {
    const origin = req.headers.get('origin');
    const host = req.headers.get('host');

    if (origin) {
      let originHost: string;
      try {
        originHost = new URL(origin).host;
      } catch {
        return NextResponse.json({ error: 'مصدر غير صالح.' }, { status: 403 });
      }
      if (originHost !== host) {
        return NextResponse.json(
          { error: 'الطلب من مصدر غير مصرّح به.' },
          { status: 403 },
        );
      }
    }
  }

  if (PUBLIC_PATHS.some((p) => pathname.startsWith(p))) {
    return NextResponse.next();
  }

  const token = req.cookies.get('khaimah_session')?.value;
  if (!token) return redirectToLogin(req);

  try {
    await jwtVerify(token, SECRET);
    return NextResponse.next();
  } catch {
    const res = redirectToLogin(req);
    res.cookies.delete('khaimah_session');
    return res;
  }
}

function redirectToLogin(req: NextRequest) {
  if (req.nextUrl.pathname.startsWith('/api')) {
    return NextResponse.json({ error: 'انتهت الجلسة' }, { status: 401 });
  }
  const url = req.nextUrl.clone();
  url.pathname = '/login';
  url.searchParams.set('next', req.nextUrl.pathname);
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|icons|images).*)'],
};
