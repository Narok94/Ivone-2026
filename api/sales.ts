import { requireSession } from '../server/lib/session.js';
import { validDate } from '../src/lib/finance.js';
import { FinancialError, withFinancialLock, saleRow } from '../server/lib/financial.js';
import { legacyFinancial } from '../server/lib/legacy-financial.js';
import { pool } from './db.js';
export default async function handler(req: any, res: any) {
  const session = await requireSession(req, res);
  if (!session) return;
  if (req.method === 'GET') {
    try { return res.json((await pool.query('SELECT *,due_date::text AS due_date,sale_date::text AS sale_date FROM vendas ORDER BY vendas.sale_date DESC,vendas.id')).rows.map(saleRow)); }
    catch { return res.status(503).json({ message: 'Não foi possível consultar as vendas.' }); }
  }
  if (req.method === 'PATCH') {
    const { dueDate, expectedDate, clientId } = req.body ?? {};
    const id = req.query?.id ?? req.params?.id;
    if (![id,clientId].every(v => typeof v === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(v)) ||
        !validDate(expectedDate) || (dueDate !== null && !validDate(dueDate))) return res.status(400).json({message:'Confira a venda e a data combinada.'});
    try {
      await withFinancialLock(pool, async db => {
        const current = (await db.query('SELECT due_date::text FROM vendas WHERE client_id=$1 AND id=$2 FOR UPDATE', [clientId,id])).rows[0];
        if (!current) throw new FinancialError('Venda não encontrada.',404);
        if (current.due_date === dueDate) return;
        if (current.due_date !== expectedDate) throw new FinancialError('A data mudou. Reabra a ficha para conferir.',409);
        // One guided sale can contain several product rows in its original receipt.
        const receipt = await db.query(`SELECT result->'saleIds' AS ids FROM operacoes_financeiras
          WHERE result->>'kind'='sale' AND (result->'saleIds') ? $1 LIMIT 1`, [id]);
        await db.query('UPDATE vendas SET due_date=$1 WHERE id=ANY($2::uuid[]) AND client_id=$3 AND due_date=$4',
          [dueDate,receipt.rows[0]?.ids ?? [id],clientId,expectedDate]);
      });
      return res.json({success:true});
    } catch (error) { return res.status(error instanceof FinancialError ? error.status : 503).json({message:error instanceof FinancialError ? error.message : 'Não consegui atualizar a data.'}); }
  }
  if (['POST', 'PUT', 'DELETE'].includes(req.method)) return legacyFinancial(pool, String(session.user.id), req, res, 'sale');
  return res.status(405).json({ message: 'Método não permitido.' });
}
