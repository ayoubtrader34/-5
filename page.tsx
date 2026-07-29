import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { num, arDate, arTime, cn } from '@/lib/utils';
import type { Prisma } from '@prisma/client';

export const metadata = { title: 'سجل التدقيق' };
export const dynamic = 'force-dynamic';

const ACTION_LABEL: Record<string, string> = {
  CREATE: 'إنشاء',
  UPDATE: 'تعديل',
  DELETE: 'حذف',
  RESTORE: 'استرجاع',
  LOGIN: 'دخول',
  REFUND: 'استرجاع مبلغ',
  VOID: 'إلغاء',
};

const ENTITY_LABEL: Record<string, string> = {
  orders: 'الفواتير',
  products: 'الأصناف',
  categories: 'الفئات',
  ingredients: 'المخزون',
  recipe_items: 'الوصفات',
  purchases: 'المشتريات',
  suppliers: 'الموردون',
  supplier_payments: 'تسديد موردين',
  customers: 'العملاء',
  employees: 'الموظفون',
  attendance: 'الحضور',
  employee_adjustments: 'تسويات الأجور',
  payroll_runs: 'الرواتب',
  expenses: 'المصروفات',
  expense_categories: 'تصنيفات المصروفات',
  daily_closings: 'الإقفال اليومي',
  shifts: 'الورديات',
  users: 'المستخدمون',
  restaurants: 'الإعدادات',
  settings: 'الإعدادات',
  media: 'الصور',
  reports: 'التقارير',
  backups: 'النسخ الاحتياطي',
};

const SENSITIVE = new Set(['DELETE', 'REFUND', 'VOID']);

export default async function AuditPage({
  searchParams,
}: {
  searchParams: Promise<{ entity?: string; action?: string; user?: string }>;
}) {
  const me = await getCurrentUser();
  if (!me) redirect('/login');
  if (!me.permissions.has('audit:view')) {
    return <p className="text-muted">لا تملك صلاحية عرض سجل التدقيق.</p>;
  }

  const sp = await searchParams;

  const where: Prisma.AuditLogWhereInput = {
    ...(sp.entity ? { entity: sp.entity } : {}),
    ...(sp.action ? { action: sp.action } : {}),
    ...(sp.user ? { userId: sp.user } : {}),
  };

  const [logs, users] = await Promise.all([
    prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 200,
      include: { user: { select: { id: true, fullName: true } } },
    }),
    prisma.user.findMany({
      where: { deletedAt: null },
      select: { id: true, fullName: true },
      orderBy: { fullName: 'asc' },
    }),
  ]);

  const link = (patch: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    const merged = { ...sp, ...patch };
    for (const [k, v] of Object.entries(merged)) if (v) p.set(k, v);
    return `/audit${p.toString() ? `?${p}` : ''}`;
  };

  return (
    <div className="mx-auto max-w-7xl">
      <header className="mb-7">
        <div className="sadu-band--thin mb-5 w-16 rounded-full" />
        <h1 className="font-display text-3xl leading-snug text-ink">سجل التدقيق</h1>
        <p className="mt-1 text-sm text-muted">
          كل تغيير حسّاس مسجّل: من فعله، ومتى، وما القيمة قبله وبعده. السجل لا
          يُعدَّل ولا يُحذف.
        </p>
      </header>

      <div className="mb-6 flex flex-wrap gap-2">
        <Link
          href="/audit"
          className={cn(
            'h-10 rounded-full border px-4 text-sm leading-10',
            !sp.entity && !sp.action && !sp.user
              ? 'border-tent bg-tent text-sand'
              : 'border-sand-2 bg-white',
          )}
        >
          الكل
        </Link>

        {['DELETE', 'REFUND', 'LOGIN'].map((a) => (
          <Link
            key={a}
            href={link({ action: sp.action === a ? undefined : a })}
            className={cn(
              'h-10 rounded-full border px-4 text-sm leading-10',
              sp.action === a
                ? 'border-tent bg-tent text-sand'
                : 'border-sand-2 bg-white hover:border-saffron',
            )}
          >
            {ACTION_LABEL[a]}
          </Link>
        ))}

        <form className="ms-auto flex gap-2" action="/audit">
          <select
            name="user"
            defaultValue={sp.user ?? ''}
            className="h-10 rounded-xl border border-sand-2 bg-white px-3 text-sm"
          >
            <option value="">كل المستخدمين</option>
            {users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.fullName}
              </option>
            ))}
          </select>
          <button className="h-10 rounded-xl border border-sand-2 bg-white px-4 text-sm">
            تصفية
          </button>
        </form>
      </div>

      {logs.length === 0 ? (
        <div className="card grid place-items-center px-6 py-20 text-center">
          <p className="font-display text-2xl text-ink">لا سجلات مطابقة</p>
        </div>
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-sand-2 text-right text-xs text-muted">
              <tr>
                <th className="px-4 py-3 font-medium">الوقت</th>
                <th className="px-4 py-3 font-medium">المستخدم</th>
                <th className="px-4 py-3 font-medium">الإجراء</th>
                <th className="px-4 py-3 font-medium">الجهة</th>
                <th className="px-4 py-3 font-medium">التفاصيل</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-sand-2/70">
              {logs.map((l) => (
                <tr key={l.id} className="align-top transition hover:bg-sand-3">
                  <td className="whitespace-nowrap px-4 py-3 text-muted">
                    <span className="tnum font-num">{arTime(l.createdAt)}</span>
                    <span className="ms-2 text-xs">{arDate(l.createdAt)}</span>
                  </td>
                  <td className="px-4 py-3">{l.user?.fullName ?? 'النظام'}</td>
                  <td className="px-4 py-3">
                    <span
                      className={cn(
                        'rounded-lg px-2 py-1 text-xs',
                        SENSITIVE.has(l.action)
                          ? 'bg-madder/12 text-madder'
                          : 'bg-sand-2 text-muted',
                      )}
                    >
                      {ACTION_LABEL[l.action] ?? l.action}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-muted">
                    {ENTITY_LABEL[l.entity] ?? l.entity}
                  </td>
                  <td className="px-4 py-3">
                    <Diff before={l.before} after={l.after} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <p className="border-t border-sand-2 px-4 py-3 text-xs text-muted">
            آخر {num(logs.length)} سجل
          </p>
        </div>
      )}
    </div>
  );
}

/** يعرض ما تغيّر فقط — لا JSON كامل يغرق القارئ. */
function Diff({ before, after }: { before: unknown; after: unknown }) {
  const b = (before ?? {}) as Record<string, unknown>;
  const a = (after ?? {}) as Record<string, unknown>;

  const keys = [...new Set([...Object.keys(b), ...Object.keys(a)])]
    .filter((k) => JSON.stringify(b[k]) !== JSON.stringify(a[k]))
    .filter((k) => !['updatedAt', 'createdAt', 'id'].includes(k))
    .slice(0, 5);

  if (keys.length === 0) {
    return <span className="text-xs text-muted">—</span>;
  }

  return (
    <ul className="space-y-0.5">
      {keys.map((k) => (
        <li key={k} className="text-xs">
          <span className="text-muted">{k}: </span>
          {k in b && (
            <span className="text-madder line-through">{format(b[k])}</span>
          )}
          {k in b && k in a && <span className="text-muted"> ← </span>}
          {k in a && <span className="text-sage">{format(a[k])}</span>}
        </li>
      ))}
    </ul>
  );
}

function format(v: unknown) {
  if (v === null || v === undefined) return 'فارغ';
  if (typeof v === 'boolean') return v ? 'نعم' : 'لا';
  const s = String(v);
  return s.length > 40 ? `${s.slice(0, 40)}…` : s;
}
