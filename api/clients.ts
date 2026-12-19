import { requireSession } from '../server/lib/session.js';
import { clientRow, FinancialError, withFinancialLock } from '../server/lib/financial.js';
import { pool } from './db.js';
import { searchClients } from '../server/lib/client-search.js';
import { clientFields, fieldValue, validateClientData } from '../src/lib/client-fields.js';
export default async function handler(req: any, res: any) {
  if (!await requireSession(req, res)) return;
  const id = req.query.id ?? req.params?.id;
  try {
    if (req.method === 'GET' && req.query.q !== undefined) return res.json(await searchClients(pool, req.query.q, req.query.offset ?? 0));
    if (req.method === 'GET' && req.query.mode === 'list') {
      const offset = Number(req.query.offset ?? 0);
      if (!Number.isSafeInteger(offset) || offset < 0) throw new FinancialError('Página inválida.');
      const rows = (await pool.query('SELECT * FROM clientes ORDER BY full_name,id LIMIT 9 OFFSET $1', [offset])).rows;
      return res.json({ clients: rows.slice(0, 8).map(clientRow), hasMore: rows.length > 8 });
    }
    if (req.method === 'GET' && id) return res.json((await pool.query('SELECT * FROM clientes WHERE id=$1', [id])).rows.map(clientRow));
    if (req.method === 'GET') return res.json((await pool.query('SELECT * FROM clientes ORDER BY full_name,id')).rows.map(clientRow));
    if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) return res.status(405).json({ message: 'Método não permitido.' });
    if (req.method !== 'POST' && (typeof id !== 'string' || !/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(id))) throw new FinancialError('Cliente inválida.');
    const c = req.body;
    if (req.method === 'DELETE' && c?.confirmed !== true) throw new FinancialError('Confirme a exclusão da cliente sem lançamentos.');
    if (['POST', 'PUT'].includes(req.method) && (typeof c?.fullName !== 'string' || !c.fullName.trim() || c.fullName.length > 300)) throw new FinancialError('Informe o nome da cliente.');
    if (['POST', 'PUT'].includes(req.method)) {
      try {
        for (const key of ['cpf','cep'] as const) {
          const value=c[key] ?? '';
          if (typeof value !== 'string' || fieldValue(key,value) !== value.trim()) throw new Error('Confira o CPF e o CEP.');
        }
      } catch (error) { throw new FinancialError((error as Error).message); }
    }
    if (c?.conversational === true && ['POST', 'PUT'].includes(req.method)) { try { validateClientData(Object.fromEntries(clientFields.map(([field]) => [field, c[field] ?? ''])) as any); } catch (e) { throw new FinancialError(e instanceof Error ? e.message : 'Confira os campos do cadastro.'); } }
    const result = await withFinancialLock(pool, async db => {
      if (req.method === 'PATCH') {
        const columns = { fullName: 'full_name', phone: 'phone', cpf: 'cpf', cep: 'cep', street: 'street', number: 'number', neighborhood: 'neighborhood', complement: 'complement' } as const;
        const keys = Object.keys(c?.changes ?? {});
        if (c?.confirmed !== true || !keys.length || keys.some(k => !Object.hasOwn(columns, k))) throw new FinancialError('Confira as alterações.');
        const row = (await db.query('SELECT * FROM clientes WHERE id=$1 FOR UPDATE', [id])).rows[0];
        if (!row) throw new FinancialError('Cliente não encontrada.', 404);
        const fields = keys as (keyof typeof columns)[];
        const values = fields.map(key => {
          if (c.expected?.[key] !== (row[columns[key]] ?? '')) throw new FinancialError('Esse campo mudou. Reabra o cadastro para conferir.', 409);
          if (typeof c.changes[key] !== 'string') throw new FinancialError('Confira os campos alterados.');
          try { fieldValue(key, c.changes[key]); } catch (e) { throw new FinancialError((e as Error).message); }
          return c.changes[key].trim();
        });
        if (fields.includes('fullName')) {
          const duplicate = await db.query('SELECT id FROM clientes WHERE id<>$1 AND public.ivone_client_name(full_name)=public.ivone_client_name($2) AND public.ivone_client_name($2)<>public.ivone_client_name($3) LIMIT 1', [id, c.changes.fullName, row.full_name]);
          if (duplicate.rows.length) throw new FinancialError('Já existe uma cliente com esse nome.', 409);
        }
        const assignments = fields.map((key, i) => columns[key] + '=$' + (i + 2));
        return clientRow((await db.query('UPDATE clientes SET ' + assignments.join(',') + ' WHERE id=$1 RETURNING *', [id, ...values])).rows[0]);
      }
      if (['POST', 'PUT'].includes(req.method) && c.conversational === true) {
        if (c.confirmed !== true) throw new FinancialError('Confirme o cadastro antes de salvar.');
        const duplicate = (await db.query('SELECT id FROM clientes WHERE public.ivone_client_name(full_name)=public.ivone_client_name($1) AND ($2::uuid IS NULL OR (id<>$2::uuid AND EXISTS (SELECT 1 FROM clientes original WHERE original.id=$2::uuid AND public.ivone_client_name(original.full_name)<>public.ivone_client_name($1)))) LIMIT 1', [c.fullName, req.method === 'PUT' ? id : null])).rows[0];
        if (duplicate) throw new FinancialError('Já existe uma cliente com esse nome. Consulte o cadastro antes de criar outra.', 409);
        if (req.method === 'PUT' && c.expected) {
          const row = (await db.query('SELECT * FROM clientes WHERE id=$1', [id])).rows[0];
          if (!row) throw new FinancialError('Cliente não encontrada.', 404);
          const person = clientRow(row);
          if (!clientFields.every(([field]) => (person[field] ?? '') === (c.expected[field] ?? ''))) throw new FinancialError('Esse cadastro mudou enquanto você editava. Reabra o formulário para conferir os dados atuais.', 409);
        }
      }
      if (req.method === 'DELETE') {
        // Every client deletion must preserve financial history, regardless of
        // request flags. Lock the parent row as well as financial operations.
        if (!(await db.query('SELECT id FROM clientes WHERE id=$1 FOR UPDATE', [id])).rows.length) throw new FinancialError('Cliente não encontrada.', 404);
        const linked = (await db.query('SELECT EXISTS (SELECT 1 FROM vendas WHERE client_id=$1) OR EXISTS (SELECT 1 FROM pagamentos WHERE client_id=$1) AS linked', [id])).rows[0]?.linked;
        if (linked) throw new FinancialError('Esta cliente possui lançamentos. Exclusão bloqueada para preservar o histórico.', 409);
        await db.query('DELETE FROM clientes WHERE id=$1', [id]); return { success: true };
      }
      const values = [c.fullName.trim(), c.phone ?? '', c.email ?? '', c.street ?? '', c.neighborhood ?? '', c.city ?? '', c.state ?? '', c.cep ?? '', c.number ?? '', c.complement ?? '', c.cpf ?? '', c.observation ?? ''];
      const query = req.method === 'POST' ? 'INSERT INTO clientes (full_name,phone,email,street,neighborhood,city,state,cep,number,complement,cpf,observation) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *' : 'UPDATE clientes SET full_name=$1,phone=$2,email=$3,street=$4,neighborhood=$5,city=$6,state=$7,cep=$8,number=$9,complement=$10,cpf=$11,observation=$12 WHERE id=$13 RETURNING *';
      const row = (await db.query(query, req.method === 'POST' ? values : [...values, id])).rows[0];
      if (!row) throw new FinancialError('Cliente não encontrada.', 404); return clientRow(row);
    });
    return res.json(result);
  } catch (error: any) { return res.status(error instanceof FinancialError ? error.status : 503).json({ message: error instanceof FinancialError ? error.message : 'Não foi possível concluir a alteração da cliente.' }); }
}
