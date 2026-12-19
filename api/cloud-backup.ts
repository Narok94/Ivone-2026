import {pool} from './db.js';
import {requireSession} from '../server/lib/session.js';
import {FINANCIAL_LOCK} from '../server/lib/financial.js';
import {artifacts, BackupError, getArtifact, latestBackup, prepare, restoreStatus, startBackup, startRestore, verify} from '../server/lib/cloud-backup.js';

export default async function handler(req:any,res:any) {
  const session=await requireSession(req,res);
  if (!session) return;
  if ((pool as any).sandboxOnly || (process.env.VERCEL_ENV && process.env.VERCEL_ENV !== 'production'))
    return res.status(503).json({message:'O backup de produção está disponível apenas no aplicativo oficial.'});
  try {
    if (req.method==='GET') {
      if (req.query?.mode==='restore') return res.json({restore:await restoreStatus(pool)});
      const [files,backup,restore]=await Promise.all([artifacts(),latestBackup(),restoreStatus(pool)]);
      return res.json({files,backup,restore});
    }
    if (req.method!=='POST') return res.status(405).json({message:'Método não permitido.'});
    const {action,artifactId}=req.body??{};
    if (action==='prepare') {
      const file=await getArtifact(artifactId);
      return res.json({file,challenge:prepare(file.id,session.csrfToken)});
    }
    if (action!=='backup' && action!=='restore') throw new BackupError('Ação inválida.',400);
    const nonce=action==='restore' ? verify(artifactId,session.csrfToken,req.body) : '';
    const db=await pool.connect();
    try {
      await db.query(action==='backup'?'BEGIN READ ONLY':'BEGIN');
      let run;
      if (action==='backup') run=await startBackup(db);
      else {
        await db.query('SELECT pg_advisory_xact_lock($1)',[FINANCIAL_LOCK]);
        run=await startRestore(db,artifactId,nonce,String(session.user.id));
      }
      await db.query('COMMIT');
      return res.status(202).json({run});
    } catch(error) {await db.query('ROLLBACK');throw error;}
    finally {db.release();}
  } catch(error) {
    return res.status(error instanceof BackupError?error.status:503).json({message:error instanceof BackupError?error.message:'Não foi possível consultar a operação. Confira o andamento antes de repetir.'});
  }
}
