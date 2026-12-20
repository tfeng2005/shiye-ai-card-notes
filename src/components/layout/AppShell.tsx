import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  LibraryBig,
  Shapes,
  Sparkles,
  Tags,
  Settings as SettingsIcon,
  ShieldCheck,
} from 'lucide-react';
import { cn } from '@/components/ui';
import { APP_TAGLINE } from '@/core/types';

const primaryNav = [
  { to: '/cards', label: '卡片库', icon: LibraryBig },
  { to: '/ai', label: 'AI 整理', icon: Sparkles },
  { to: '/tags', label: '标签', icon: Tags },
  { to: '/types', label: '卡片类型', icon: Shapes },
];

const mobileNav = [...primaryNav, { to: '/settings', label: '设置', icon: SettingsIcon }];

function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <Link to="/cards" className="group flex min-w-0 items-center gap-3 outline-none">
      <span className="relative flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-[14px] border border-white/10 bg-white/[0.07] shadow-inner">
        <img src="./icons/icon-192.png" alt="" className="h-full w-full object-cover" />
        <span className="pointer-events-none absolute inset-0 rounded-[14px] ring-1 ring-inset ring-white/10" />
      </span>
      <span className={cn('min-w-0', compact && 'block')}>
        <span className="block font-serif text-[22px] font-semibold leading-tight tracking-[0.08em] text-white">
          拾页
        </span>
        <span className="mt-0.5 block text-[10px] font-medium uppercase tracking-[0.22em] text-white/40">
          AI 卡片笔记
        </span>
      </span>
    </Link>
  );
}

function DesktopNavLink({
  to,
  label,
  icon: Icon,
}: {
  to: string;
  label: string;
  icon: typeof LibraryBig;
}) {
  return (
    <NavLink
      to={to}
      className={({ isActive }) =>
        cn(
          'group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13.5px] font-medium transition-all duration-150',
          isActive
            ? 'bg-white/[0.095] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]'
            : 'text-white/55 hover:bg-white/[0.055] hover:text-white/90',
        )
      }
    >
      {({ isActive }) => (
        <>
          <span
            className={cn(
              'flex h-7 w-7 items-center justify-center rounded-lg transition-colors',
              isActive ? 'bg-white/10 text-[#b5acff]' : 'text-white/45 group-hover:text-white/75',
            )}
          >
            <Icon size={17} strokeWidth={1.9} />
          </span>
          <span>{label}</span>
          {isActive ? (
            <span className="absolute right-3 h-1.5 w-1.5 rounded-full bg-[#9f95ff] shadow-[0_0_10px_rgba(159,149,255,0.8)]" />
          ) : null}
        </>
      )}
    </NavLink>
  );
}

export function AppShell() {
  const location = useLocation();
  const inCardDetail = location.pathname.startsWith('/cards/');

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-paper text-ink">
      <aside className="sidebar-atmosphere hidden w-[232px] shrink-0 flex-col px-4 pb-5 pt-6 md:flex">
        <div className="px-2">
          <Brand />
        </div>
        <div className="mt-10 px-3 text-[10px] font-semibold uppercase tracking-[0.2em] text-white/25">
          工作台
        </div>
        <nav aria-label="主导航" className="mt-2.5 flex flex-col gap-1">
          {primaryNav.map((item) => (
            <DesktopNavLink key={item.to} {...item} />
          ))}
        </nav>

        <div className="mt-auto">
          <div className="mb-3 h-px bg-white/[0.07]" />
          <div className="flex flex-col gap-1">
            <DesktopNavLink to="/settings" label="设置" icon={SettingsIcon} />
          </div>
          <div className="mt-5 flex items-start gap-2.5 rounded-2xl border border-white/[0.06] bg-white/[0.035] px-3 py-3 text-[11px] leading-[1.65] text-white/40">
            <ShieldCheck size={15} className="mt-0.5 shrink-0 text-[#7fd1c3]" />
            <div>
              <div className="font-medium text-white/60">本地优先</div>
              <div>数据保存在这台设备，不经过应用服务器。</div>
            </div>
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center justify-between border-b border-[#e9e4da] bg-[#fbfaf7]/90 px-4 backdrop-blur md:hidden">
          <div className="flex items-center gap-3">
            <span className="flex h-8 w-8 items-center justify-center rounded-[11px] border border-white/10 bg-[#1a1e28]">
              <img src="./icons/icon-192.png" alt="" className="h-full w-full rounded-[11px] object-cover" />
            </span>
            <div>
              <div className="font-serif text-lg font-semibold leading-tight tracking-[0.08em] text-[#1d2430]">
                拾页
              </div>
              <div className="text-[9px] font-medium uppercase tracking-[0.2em] text-[#9b9387]">
                {APP_TAGLINE}
              </div>
            </div>
          </div>
          <Link
            to="/ai"
            className="focus-ring inline-flex items-center gap-1.5 rounded-full border border-[#e3ded4] bg-white px-3 py-1.5 text-[11px] font-medium text-[#5f5a52] shadow-sm"
          >
            <Sparkles size={13} className="text-[#6d5ae6]" />
            AI 整理
          </Link>
        </header>

        <main className="min-h-0 flex-1 overflow-hidden">
          <Outlet />
        </main>

        <nav
          aria-label="移动端主导航"
          className="safe-bottom flex shrink-0 items-stretch border-t border-[#e9e4da] bg-[#fffdf9]/95 px-1 pb-0.5 pt-1.5 backdrop-blur md:hidden"
        >
          {mobileNav.map((item) => {
            const Icon = item.icon;
            const active =
              location.pathname === item.to ||
              (item.to !== '/cards' && location.pathname.startsWith(`${item.to}/`)) ||
              (item.to === '/cards' && inCardDetail);
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={cn(
                  'focus-ring flex flex-1 flex-col items-center gap-0.5 rounded-xl px-1 py-1 text-[10px] font-medium transition-colors',
                  active ? 'text-[#4338ca]' : 'text-[#8b8f98]',
                )}
              >
                <span
                  className={cn(
                    'flex h-7 w-9 items-center justify-center rounded-lg transition-colors',
                    active && 'bg-[#eef0ff]',
                  )}
                >
                  <Icon size={18} strokeWidth={active ? 2.2 : 1.85} />
                </span>
                {item.label}
              </NavLink>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
