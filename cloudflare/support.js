import { safeNotice } from './email-template.js';
export async function supportApi(req, env, ctx) {
  const {json, requireUser, requireAdmin, readBody, findUser} = ctx;
  const DB = env.DB;
  const path = new URL(req.url).pathname;
  const method = req.method;
  const admin = path.startsWith('/api/admin/support/');
  const base = admin ? '/api/admin/support/tickets' : '/api/support/tickets';

  if (path !== base && !path.startsWith(base + '/')) {
    return json({message:'Not found'},404);
  }

  const auth = admin
    ? await requireAdmin(req,env)
    : await requireUser(req,env);

  if (auth.error) return auth.error;

  const uid = admin ? null : auth.user.id;
  const timestamp = Date.now();
  const role = admin ? 'admin' : 'user';

  if (method === 'POST') {
    const rate = await env.AUTH_LIMITER.limit({
      key: admin ? 'support:admin' : 'support:'+uid
    });
    if (!rate.success) {
      return json({message:'Too many requests'},429);
    }
  }

  if (path === base && method === 'GET') {
    const result = admin
      ? await DB.prepare(
          'SELECT * FROM support_tickets ORDER BY updated_at DESC LIMIT 200'
        ).all()
      : await DB.prepare(
          'SELECT * FROM support_tickets WHERE user_id=? ORDER BY updated_at DESC LIMIT 100'
        ).bind(uid).all();

    return json({tickets:result.results || []});
  }

  if (path === base && method === 'POST' && !admin) {
    const body = await readBody(req);
    const category = body?.category;
    const subject = typeof body?.subject === 'string'
      ? body.subject.trim() : '';
    const message = typeof body?.message === 'string'
      ? body.message.trim() : '';

    if (!['deposit','withdrawal','kyc','account','trade','other'].includes(category)
        || !subject || subject.length > 120
        || !message || message.length > 4000) {
      return json({message:'Invalid ticket information'},400);
    }

    const ticketId = 'VX-' + crypto.randomUUID();
    const messageId = crypto.randomUUID();

    await DB.batch([
      DB.prepare(`
        INSERT INTO support_tickets
        (id,user_id,category,subject,status,created_at,updated_at)
        VALUES (?,?,?,?,'open',?,?)
      `).bind(ticketId,uid,category,subject,timestamp,timestamp),

      DB.prepare(`
        INSERT INTO support_messages
        (id,ticket_id,sender_role,message,created_at)
        VALUES (?,?,'user',?,?)
      `).bind(messageId,ticketId,message,timestamp)
    ]);

    await safeNotice(env,auth.user.email,{
      title:'Support Ticket Received',
      message:'Your support request has been received. Our support team will review your request.',
      details:{'Ticket ID':ticketId}
    });

    return json({
      message:'Ticket created',
      ticketId
    },201);
  }

  const parts = path.slice(base.length+1).split('/');
  const ticketId = parts[0];

  if (!ticketId || ticketId.length > 80) {
    return json({message:'Invalid ticket'},400);
  }

  const ticket = admin
    ? await DB.prepare(
        'SELECT * FROM support_tickets WHERE id=?'
      ).bind(ticketId).first()
    : await DB.prepare(
        'SELECT * FROM support_tickets WHERE id=? AND user_id=?'
      ).bind(ticketId,uid).first();

  if (!ticket) {
    return json({message:'Ticket not found'},404);
  }

  if (method === 'GET' && parts.length === 1) {
    const result = await DB.prepare(`
      SELECT id,sender_role,message,created_at
      FROM support_messages
      WHERE ticket_id=?
      ORDER BY created_at DESC,id DESC
      LIMIT 200
    `).bind(ticketId).all();

    return json({
      ticket,
      messages:(result.results || []).reverse()
    });
  }

  if (method === 'POST' &&
      parts.length === 2 &&
      parts[1] === 'messages') {

    if (ticket.status === 'closed') {
      return json({message:'Ticket is closed'},409);
    }

    const body = await readBody(req);
    const message = typeof body?.message === 'string'
      ? body.message.trim() : '';

    if (!message || message.length > 4000) {
      return json({message:'Invalid message'},400);
    }

    const messageId = crypto.randomUUID();

    const result = await DB.batch([
      DB.prepare(`
        INSERT INTO support_messages
        (id,ticket_id,sender_role,message,created_at)
        SELECT ?,id,?,?,?
        FROM support_tickets
        WHERE id=? AND status!='closed'
        AND (?=1 OR user_id=?)
      `).bind(
        messageId,role,message,timestamp,
        ticketId,admin?1:0,uid
      ),

      DB.prepare(`
        UPDATE support_tickets
        SET status=?,updated_at=?
        WHERE id=? AND status!='closed'
        AND EXISTS (
          SELECT 1 FROM support_messages WHERE id=?
        )
      `).bind(
        admin?'answered':'open',
        timestamp,ticketId,messageId
      )
    ]);

    if (result[0].meta.changes !== 1) {
      return json({message:'Ticket unavailable'},409);
    }

    if(admin){
      try{
        const customer=await findUser(DB,ticket.user_id);
        if(customer?.email){
          await safeNotice(env,customer.email,{
            title:'New Support Reply',
            message:'Our support team has replied to your ticket. Sign in to your account to read the response.',
            details:{'Ticket ID':ticketId}
          });
        }
      }catch{
        console.error('Support notification failed');
      }
    }

    return json({message:'Message sent'},201);
  }

  if (admin && method === 'POST' &&
      parts.length === 2 &&
      parts[1] === 'close') {

    await DB.prepare(`
      UPDATE support_tickets
      SET status='closed',updated_at=?
      WHERE id=?
    `).bind(timestamp,ticketId).run();

    return json({message:'Ticket closed'});
  }

  return json({message:'Not found'},404);
}
