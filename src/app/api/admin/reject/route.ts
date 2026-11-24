import { DECIDABLE, getApplication, rejectAndRefund } from '@/lib/server/applications'
import { isAdmin, json, userFrom } from '@/lib/server/supabaseAdmin'

// REJECT + REFUND from the admin page, and RETRY REFUND for refund_failed (CLAUDE.md 5E-B).
// ACCEPT is /api/admin/approve (it sends the "you're in" email). A rejection sends no email from us, by decision.

export async function POST(req: Request) {
  const user = await userFrom(req)
  if (!user) return json({ error: 'signed_out' }, 401)
  if (!(await isAdmin(user.id))) return json({ error: 'not_admin' }, 403)

  const { id, reason } = (await req.json().catch(() => ({}))) as { id?: string; reason?: string }
  if (!id) return json({ error: 'bad_request' }, 400)
  const app = await getApplication(id)
  if (!app) return json({ error: 'missing' }, 404)
  // already decided: the same answer as losing the race in rejectAndRefund
  if (!(DECIDABLE as readonly string[]).includes(app.status)) return json({ ok: false, status: 'conflict', decided: app.status }, 409)

  const note = (reason ?? app.reason ?? '').trim()
  const r = await rejectAndRefund(app, note, user.id)
  // conflict: another reviewer decided it after we read it, and their decision stands
  return json(r, r.ok ? 200 : r.status === 'conflict' ? 409 : 502)
}
