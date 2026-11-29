import { useState, useEffect, useRef, lazy, Suspense, useCallback } from 'react';
import { useLocation, useInRouterContext } from 'react-router-dom';
import Sidebar from './Sidebar';
import HeaderBar from './HeaderBar';
import MobileBottomNav from './MobileBottomNav';
import { X, MessageCircle } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useSettings } from '../contexts/SettingsContext';
import { useDialogFocusTrap } from '../hooks/useDialogFocusTrap';

const AiAssistantDrawer = lazy(() => import('./AiAssistantDrawer'));

function RouteFocusSync({ mainRef }) {
  const location = useLocation();
  const prevPathRef = useRef(location.pathname);

  useEffect(() => {
    if (prevPathRef.current !== location.pathname) {
      prevPathRef.current = location.pathname;
      if (mainRef.current) {
        mainRef.current.scrollTop = 0;
        mainRef.current.focus({ preventScroll: true });
      }
    }
  }, [location.pathname, mainRef]);

  return null;
}

export default function Layout({ children }) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [assistantMounted, setAssistantMounted] = useState(false);
  const [pendingAssistantDetail, setPendingAssistantDetail] = useState(null);
  const { profile = {} } = useAuth() || {};
  const { lang = 'th' } = useSettings() || {};
  const activeAccountKey = String(profile?.email || '').toLowerCase().trim() || 'guest';
  const inRouter = useInRouterContext();
  const mobileDrawerRef = useRef(null);
  const mainRef = useRef(null);

  const openAssistant = useCallback((detail = null) => {
    setAssistantMounted((alreadyMounted) => {
      if (!alreadyMounted && detail) {
        setPendingAssistantDetail(detail);
      }
      return true;
    });
    setAssistantOpen(true);
  }, []);

  const clearPendingAssistantDetail = useCallback(() => {
    setPendingAssistantDetail(null);
  }, []);

  useDialogFocusTrap(mobileMenuOpen, mobileDrawerRef, {
    onClose: () => setMobileMenuOpen(false),
  });

  useEffect(() => {
    const handleOpenAssistantEvent = (event) => {
      openAssistant(event?.detail || null);
    };
    window.addEventListener('classroom_hub_open_assistant', handleOpenAssistantEvent);
    return () => window.removeEventListener('classroom_hub_open_assistant', handleOpenAssistantEvent);
  }, [openAssistant]);

  return (
    <div className="flex h-screen h-dvh w-full overflow-hidden bg-[var(--app-bg)] text-[var(--text-primary)]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[100] focus:px-4 focus:py-2.5 focus:rounded-lg focus:bg-[var(--primary)] focus:text-white focus:text-xs focus:font-medium focus:outline-none focus:ring-2 focus:ring-[var(--primary-bright)]"
      >
        {lang === 'en' ? 'Skip to main content' : 'ข้ามไปยังเนื้อหาหลัก'}
      </a>

      {inRouter && <RouteFocusSync mainRef={mainRef} />}

      <div className="hidden md:block h-full shrink-0">
        <Sidebar />
      </div>

      {mobileMenuOpen && (
        <div
          ref={mobileDrawerRef}
          role="dialog"
          aria-modal="true"
          aria-label="Mobile Navigation"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMobileMenuOpen(false);
          }}
          className="fixed inset-0 z-50 flex md:hidden bg-black/60"
        >
          <div className="h-full w-72 max-w-[82vw] bg-[var(--sidebar-bg)] border-r border-[var(--border)]">
            <Sidebar onLinkClick={() => setMobileMenuOpen(false)} />
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close Mobile Menu"
            className="w-11 h-11 flex items-center justify-center text-[var(--text-primary)] hover:bg-[var(--surface-hover)] absolute top-3 right-3 bg-[var(--surface)] rounded-lg border border-[var(--border)] cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
          >
            <X size={18} strokeWidth={1.5} />
          </button>
        </div>
      )}

      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        <HeaderBar
          setMobileMenuOpen={setMobileMenuOpen}
          onOpenAssistant={() => openAssistant()}
        />

        <main
          ref={mainRef}
          id="main-content"
          tabIndex={-1}
          className="main-scroll-container flex-1 overflow-y-auto overflow-x-hidden bg-[var(--app-bg)] px-4 pt-4 pb-[max(6rem,env(safe-area-inset-bottom))] sm:px-6 sm:py-6 lg:px-7 xl:px-8 xl:py-8 md:pb-[max(5.5rem,env(safe-area-inset-bottom))] focus:outline-none"
        >
          <div className="max-w-[var(--page-max-width)] mx-auto w-full">
            {children}
          </div>
        </main>
      </div>

      {!assistantOpen && (
        <button
          type="button"
          data-testid="floating-assistant-trigger"
          onClick={() => openAssistant()}
          aria-label={lang === 'en' ? 'Open Study Assistant chat' : 'เปิดแชทผู้ช่วยวางแผนการเรียน'}
          className="fixed bottom-[max(5rem,calc(env(safe-area-inset-bottom)+4.5rem))] md:bottom-[max(1.5rem,calc(env(safe-area-inset-bottom)+0.75rem))] right-4 md:right-6 z-40 h-12 pl-2 pr-4 rounded-full bg-[var(--surface-elevated)] hover:bg-[var(--surface-hover)] border border-[var(--border-strong)] shadow-[0_8px_28px_rgba(0,0,0,0.45)] text-[var(--text-heading)] flex items-center gap-2.5 transition-all duration-150 active:scale-[0.97] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0084FF]"
        >
          <span className="relative w-8 h-8 rounded-full bg-[#0084FF] text-white flex items-center justify-center shrink-0">
            <MessageCircle size={17} strokeWidth={1.75} />
            <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-[#31A24C] ring-2 ring-[var(--surface-elevated)]" />
          </span>
          <span className="text-[13px] font-medium tracking-[-0.01em]">
            {lang === 'en' ? 'Messages' : 'แชทผู้ช่วย'}
          </span>
        </button>
      )}

      {assistantMounted && (
        <Suspense fallback={null}>
          <AiAssistantDrawer
            key={activeAccountKey}
            isOpen={assistantOpen}
            onClose={() => setAssistantOpen(false)}
            initialOpenDetail={pendingAssistantDetail}
            onConsumeInitialOpenDetail={clearPendingAssistantDetail}
          />
        </Suspense>
      )}

      <MobileBottomNav onOpenMenu={() => setMobileMenuOpen(true)} />
    </div>
  );
}
