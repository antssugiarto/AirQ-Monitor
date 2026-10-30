"use client";

import Link from 'next/link';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import { LayoutDashboard, Radio, ChevronLeft, ChevronRight, X, MapPin } from 'lucide-react';
import { triggerSegmentTransition } from '@/components/common/GlobalSegmentTransition';

interface AdminSidebarProps {
  isCollapsed: boolean;
  onToggleCollapse: () => void;
  isMobile?: boolean;
  isHidden?: boolean;
  onClose?: () => void;
}

export default function AdminSidebar({
  isCollapsed,
  onToggleCollapse,
  isMobile = false,
  isHidden = false,
  onClose,
}: AdminSidebarProps) {
  const pathname = usePathname();

  const navItems = [
    { name: 'Beranda', href: '/admin', icon: LayoutDashboard },
    { name: 'Lokasi', href: '/admin/lokasi', icon: MapPin },
    { name: 'Perangkat', href: '/admin/perangkat', icon: Radio },
  ];

  return (
    <aside
      className={`flex flex-col h-screen sticky top-0 shrink-0 bg-[#F7F5F2] border-[#E5E2DC] transition-all duration-300 overflow-hidden animate-fade-in ${
        isHidden ? 'w-0 border-r-0' : isMobile ? 'w-60 border-r' : isCollapsed ? 'w-16 border-r' : 'w-56 border-r'
      }`}
    >
      {/* Wordmark */}
      <div className="flex items-center h-14 md:h-16 px-4 relative overflow-hidden whitespace-nowrap shrink-0">
        <Link href="/" onClick={() => triggerSegmentTransition()} className="flex w-full items-center gap-1">
          {/* Logo Wrapper (32px wide to perfectly fill the collapsed state inner width) */}
          <div className="w-8 flex items-center justify-center shrink-0">
            <Image src="/blogo.png" alt="Logo" width={22} height={22} className="object-contain" />
          </div>
          <span
            className={`font-mono text-[11px] font-semibold tracking-[0.2em] text-[#2A2A2A] uppercase select-none transition-opacity duration-200 ${
              isHidden || (!isMobile && isCollapsed) ? 'opacity-0' : 'opacity-100'
            }`}
          >
            AirQ Monitor
          </span>
        </Link>

        {/* Close button — mobile only */}
        {isMobile && onClose && (
          <button
            onClick={onClose}
            className="absolute right-4 top-1/2 -translate-y-1/2 text-[#8C8C8C] hover:text-[#2A2A2A] transition-colors"
            aria-label="Tutup menu"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Nav */}
      <div className="flex-1 overflow-y-auto py-4 px-3">
        <nav className="flex flex-col gap-0.5">
          {navItems.map((item) => {
            const isActive =
              pathname === item.href ||
              (item.href !== '/admin' && pathname.startsWith(item.href));
            return (
              <Link
                key={item.name}
                href={item.href}
                onClick={isMobile ? onClose : undefined}
                title={!isMobile && isCollapsed ? item.name : undefined}
                className={`flex items-center py-2.5 rounded-sm text-[13px] font-medium transition-colors duration-200 overflow-hidden whitespace-nowrap ${
                  isActive
                    ? 'text-[#2A2A2A] bg-[#E7E5E1]'
                    : 'text-[#8C8C8C] hover:text-[#2A2A2A] hover:bg-[#EAE8E4]'
                }`}
              >
                <div className="w-10 flex items-center justify-center shrink-0">
                  <item.icon className={`h-4 w-4 ${isActive ? 'text-[#2A2A2A]' : 'text-[#8C8C8C]'}`} />
                </div>
                <span
                  className={`transition-opacity duration-200 ${
                    !isMobile && isCollapsed ? 'opacity-0' : 'opacity-100'
                  }`}
                >
                  {item.name}
                </span>
              </Link>
            );
          })}
        </nav>

        {/* Toggle Button — desktop/tablet only */}
        {!isMobile && (
          <div className="mt-6 flex justify-center">
            <button
              onClick={onToggleCollapse}
              className="flex items-center justify-center h-8 w-8 border border-[#E5E2DC] text-[#8C8C8C] hover:text-[#2A2A2A] hover:border-[#2A2A2A] rounded-sm transition-colors duration-200"
            >
              {isCollapsed ? (
                <ChevronRight className="h-4 w-4" />
              ) : (
                <ChevronLeft className="h-4 w-4" />
              )}
            </button>
          </div>
        )}
      </div>

    </aside>
  );
}
