import React from 'react';
import { House, UsersRound, MessagesSquare, ChartNoAxesColumnIncreasing } from 'lucide-react';
import './mobile-tab-bar.css';

const tabs = [
  { page: 'home', label: 'Início', Icon: House },
  { page: 'clients', label: 'Clientes', Icon: UsersRound },
  { page: 'chat', label: 'Conversar', Icon: MessagesSquare },
  { page: 'reports', label: 'Relatórios', Icon: ChartNoAxesColumnIncreasing },
] as const;

export type MobileTab = typeof tabs[number]['page'];

export function MobileTabBar({ active, onNavigate, disabled }: {
  active: MobileTab;
  onNavigate: (page: MobileTab) => void;
  disabled?: boolean;
}) {
  return <nav className="mobile-tab-bar" aria-label="Navegação principal">
    {tabs.map(({ page, label, Icon }) =>
      <button key={page} type="button" disabled={disabled} aria-current={active === page ? 'page' : undefined}
        onClick={() => onNavigate(page)}>
        <Icon size={21} aria-hidden="true" />
        {label}
      </button>
    )}
  </nav>;
}
