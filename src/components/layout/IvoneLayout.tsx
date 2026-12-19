import { BackupButton } from '../CloudBackup';
import { apiFetch } from '../../lib/api';
import React, { FC, useState } from 'react';
import {
    HomeIcon,
    UsersIcon,
    ShoppingCartIcon,
    CreditCardIcon,
    LogOutIcon,
    ArrowLeftIcon,
    SettingsIcon,
    DatabaseIcon,
    PaletteIcon,
    XIcon
} from '../ui';
import { BarChartIcon, CalendarIcon, ClockIcon } from '../ui/Icons';
import './desktop.css';
import { Toast } from '../ui';
import { View } from '../../types';
import { useData } from '../../contexto/DataContext';

interface IvoneLayoutProps {
    children: React.ReactNode;
    activeView: View;
    setActiveView: (view: View) => void;
    onBack: () => void;
    toast: string | null;
    setToast: (msg: string | null) => void;
}

export const IvoneLayout: FC<IvoneLayoutProps> = ({ children, activeView, setActiveView, onBack, toast, setToast }) => {
    const { logout, refreshData, user } = useData();
    const [restoring, setRestoring] = useState(false);
    const handleLogout = async () => {
        try { await logout(); }
        catch { setToast('Não foi possível encerrar a sessão. Tente novamente.'); }
    };
    const [isConfigOpen, setIsConfigOpen] = useState(false);
    const [isDarkMode, setIsDarkMode] = useState(() => {
        const saved = localStorage.getItem('ivone_theme');
        if (saved) return saved === 'dark';
        return window.matchMedia('(prefers-color-scheme: dark)').matches;
    });

    React.useEffect(() => {
        if (isDarkMode) {
            document.documentElement.classList.add('dark');
            localStorage.setItem('ivone_theme', 'dark');
        } else {
            document.documentElement.classList.remove('dark');
            localStorage.setItem('ivone_theme', 'light');
        }
    }, [isDarkMode]);

    const handleBackup = async () => {
        try {
            const res = await apiFetch('/api/backup');
            const data = await res.json();
            if (!data?.data || !data.counts || !['clients', 'sales', 'payments'].every(table => Array.isArray(data.data[table]) && data.data[table].length === data.counts[table])) throw new Error('Backup incompleto.');
            const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `backup_ivone_${new Date().toISOString().split('T')[0]}.json`;
            a.click();
            URL.revokeObjectURL(url);
            return data.fingerprint as string;
        } catch (e) {
            setToast('Erro ao realizar backup ❌');
            return false;
        }
    };

    const handleRestore = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0]; e.target.value = '';
        if (!file || restoring) return;
        setRestoring(true);
        const key = `ivone_pending_restore:${user!.id}`;
        try {
            const content = JSON.parse(await file.text());
            const data = content.data ?? content;
            if (!Array.isArray(data.clients) || !Array.isArray(data.sales) || !Array.isArray(data.payments)) throw new Error('Arquivo incompleto: confira clientes, vendas e pagamentos.');
            const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(data))))).map(byte => byte.toString(16).padStart(2, '0')).join('');
            const pending = JSON.parse(sessionStorage.getItem(key) ?? 'null');
            if (pending && pending.hash !== hash) throw new Error('Há uma restauração pendente. Escolha o mesmo arquivo para verificar seu resultado sem substituir os dados novamente.');
            // Every attempt uses a fresh, verified backup, without changing its restore ID.
            const backupFingerprint = await handleBackup();
            if (!backupFingerprint) throw new Error('Não consegui gerar o backup recuperável. Nenhum dado será substituído.');
            if (!pending) {
                if (!confirm(`Um backup dos registros atuais foi baixado. A restauração substituirá clientes, vendas e pagamentos por ${data.clients.length} clientes, ${data.sales.length} vendas e ${data.payments.length} pagamentos. Usuários e configurações serão preservados. Confirmar?`)) return;
            } else if (!confirm('Reenviar a mesma confirmação de restauração para verificar seu resultado, sem repetir a substituição?')) return;
            const restoreId = pending?.restoreId ?? crypto.randomUUID();
            sessionStorage.setItem(key, JSON.stringify({ restoreId, hash }));
            await apiFetch('/api/backup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ data, confirmed: true, restoreId, backupFingerprint }) });
            sessionStorage.removeItem(key); setToast('Backup restaurado com sucesso! ✨');
            await refreshData();
        } catch (error: any) { setToast(error.message || 'Não consegui concluir a restauração. Escolha o mesmo arquivo e tente novamente.'); }
        finally { setRestoring(false); }
    };

    const navigation = [
        { id: 'dashboard', icon: HomeIcon, label: 'Início' },
        { id: 'clients', icon: UsersIcon, label: 'Clientes' },
        { id: 'sales_view', icon: ShoppingCartIcon, label: 'Vendas' },
        { id: 'all_payments', icon: CreditCardIcon, label: 'Pagamentos' },
        { id: 'reports', icon: BarChartIcon, label: 'Relatórios' },
        { id: 'history', icon: ClockIcon, label: 'Histórico' },
    ] as const;
    const now = new Date();

    return (
        <div className="iv-desktop">
            <aside className="iv-sidebar">
                <svg className="iv-brand" role="img" aria-label="Passione Beleza" viewBox="140 284 980 598">
                    <defs><filter id="passione-wine" colorInterpolationFilters="sRGB">
                        <feColorMatrix type="matrix" values="0 0 0 0 .5451  0 0 0 0 .0824  0 0 0 0 .2196  -.299 -.587 -.114 1 0" />
                    </filter></defs>
                    <image href="/passione-beleza.png" width="1254" height="1254" filter="url(#passione-wine)" />
                </svg>
                <nav aria-label="Menu principal">
                    {navigation.map(({ id, icon: Icon, label }) => (
                        <button key={id} aria-current={activeView === id ? 'page' : undefined}
                            onClick={() => { setIsConfigOpen(false); setActiveView(id); }}>
                            <Icon />{label}
                        </button>
                    ))}
                </nav>
                <div className="iv-settings">
                    <button title="Configurações" aria-expanded={isConfigOpen} onClick={() => setIsConfigOpen(!isConfigOpen)}>
                        <SettingsIcon />Configurações
                    </button>
                    {isConfigOpen && (
                        <div className="absolute bottom-full left-0 mb-2 w-64 bg-white rounded-[24px] shadow-2xl border border-rose-50 p-4 z-[60] animate-view-enter">
                            <div className="flex items-center justify-between mb-4 pb-2 border-b border-rose-50">
                                <span className="font-black text-rose-800 text-xs uppercase tracking-widest">Configurações</span>
                                <button aria-label="Fechar configurações" onClick={() => setIsConfigOpen(false)} className="text-gray-300 hover:text-rose-500">
                                    <XIcon className="w-4 h-4" />
                                </button>
                            </div>

                            <div className="space-y-2">
                                {/* Theme Toggle */}
                                <button
                                    onClick={() => setIsDarkMode(!isDarkMode)}
                                    className="w-full flex items-center justify-between p-3 hover:bg-rose-50 rounded-2xl transition-colors group"
                                >
                                    <div className="flex items-center gap-3">
                                        <PaletteIcon className="w-5 h-5 text-rose-400 group-hover:text-rose-600" />
                                        <span className="text-sm font-bold text-gray-700">Tema Escuro</span>
                                    </div>
                                    <div className={`w-10 h-5 rounded-full relative transition-colors ${isDarkMode ? 'bg-[#e91e63]' : 'bg-gray-200'}`}>
                                        <div className={`absolute top-1 w-3 h-3 bg-white rounded-full transition-transform ${isDarkMode ? 'translate-x-6' : 'translate-x-1'}`} />
                                    </div>
                                </button>

                                <div className="h-px bg-rose-50 my-2" />

                                <BackupButton />
                                <small>Avançado · arquivos manuais</small>
                                <button
                                    onClick={handleBackup}
                                    className="w-full flex items-center gap-3 p-3 hover:bg-rose-50 rounded-2xl transition-colors group"
                                >
                                    <DatabaseIcon className="w-5 h-5 text-rose-400 group-hover:text-rose-600" />
                                    <div className="text-left">
                                        <span className="block text-sm font-bold text-gray-700">Realizar Backup</span>
                                        <span className="text-[10px] text-gray-400 font-medium tracking-tight">Baixar todos os seus dados</span>
                                    </div>
                                </button>

                                {/* Restore Action */}
                                <label className="w-full flex items-center gap-3 p-3 hover:bg-rose-50 rounded-2xl transition-colors group cursor-pointer">
                                    <CreditCardIcon className="w-5 h-5 text-rose-400 group-hover:text-rose-600" />
                                    <div className="text-left">
                                        <span className="block text-sm font-bold text-gray-700">Subir Backup</span>
                                        <span className="text-[10px] text-gray-400 font-medium tracking-tight">Restaurar de arquivo .json</span>
                                    </div>
                                    <input type="file" accept=".json" onChange={handleRestore} disabled={restoring} className="hidden" />
                                </label>
                            </div>
                        </div>
                    )}
                </div>
            </aside>
            <div className="iv-content">
                <header className="iv-header">
                    {activeView === 'dashboard' ? <div>
                        <h1>Olá, <em>Ivone!</em> <span aria-hidden="true">♡</span></h1>
                        <p>Visão geral do seu negócio.</p>
                    </div> : <button title="Voltar" onClick={onBack}><ArrowLeftIcon /> Voltar</button>}
                    <div className="iv-account">
                        <span className="iv-date"><CalendarIcon />{now.toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' })}</span>
                        <button className="iv-profile" title="Sair do Caderninho" aria-label="Sair do Caderninho" onClick={handleLogout}><LogOutIcon /></button>
                    </div>
                </header>
                <main>{children}</main>
            </div>
            {toast && <Toast message={toast} onClose={() => setToast(null)} />}
        </div>
    );
};
