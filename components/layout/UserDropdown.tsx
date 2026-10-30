"use client";

import { useState, useRef, useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { triggerSegmentTransition } from "@/components/common/GlobalSegmentTransition";
import { ChevronDown } from "lucide-react";

export default function UserDropdown({ fullName, username }: { fullName: string; username: string }) {
  const [isOpen, setIsOpen] = useState(false);
  const router = useRouter();
  const supabase = createClient();
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleLogout = async () => {
    triggerSegmentTransition();
    localStorage.removeItem('airq_admin_last_activity');
    document.cookie = 'airq_last_activity=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT';
    await supabase.auth.signOut();
    router.push("/login");
  };


  // Initial letter for avatar
  const initial = (fullName || username || '?')[0].toUpperCase()

  return (
    <div className="relative h-full flex items-center" ref={dropdownRef}>
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center gap-2.5 text-left"
      >
        {/* Avatar — initial letter */}
        <div className="h-7 w-7 rounded-sm bg-[#E7E5E1] border border-[#DCD9D4] flex items-center justify-center shrink-0">
          <span className="font-mono text-[11px] font-semibold text-[#2A2A2A]">{initial}</span>
        </div>
        <div className="hidden sm:flex flex-col items-start">
          <p className="font-sans text-[13px] font-medium text-[#2A2A2A] leading-tight">{fullName}</p>
          <p className="font-mono text-[11px] text-[#8C8C8C] leading-tight tracking-wide">{username}</p>
        </div>
        <ChevronDown
          className={`h-3.5 w-3.5 text-[#8C8C8C] hidden sm:block transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`}
        />
      </button>

      <div className={`absolute right-0 top-full mt-0 w-44 bg-[#F7F5F2] border border-[#E5E2DC] z-50 overflow-hidden origin-top-right transition-all duration-200 ${isOpen ? 'opacity-100 scale-100 translate-y-0 pointer-events-auto' : 'opacity-0 scale-95 -translate-y-1 pointer-events-none'}`}>
        <div className="px-4 py-3 border-b border-[#E5E2DC] sm:hidden">
          <p className="text-[13px] font-medium text-[#2A2A2A]">{fullName}</p>
          <p className="font-mono text-[11px] text-[#8C8C8C]">{username}</p>
        </div>
        <Link
          href="/admin/profil"
          onClick={() => setIsOpen(false)}
          className="w-full text-left px-4 py-2.5 text-[13px] text-[#2A2A2A] hover:bg-[#EAE8E4] flex items-center gap-2 transition-colors duration-150 block"
        >
          Profil
        </Link>
        <button
          onClick={handleLogout}
          className="w-full text-left px-4 py-2.5 text-[13px] text-red-500 hover:bg-red-50 flex items-center gap-2 transition-colors duration-150 border-t border-[#E5E2DC]"
        >
          Keluar
        </button>
      </div>
    </div>
  );
}
