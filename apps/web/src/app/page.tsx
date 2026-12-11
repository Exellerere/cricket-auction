'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { ThemeProvider } from '@/components/ThemeContext';
import { Sidebar, type AuctionNavTab } from '@/components/Sidebar';
import { Header } from '@/components/Header';
import { AuthModal } from '@/components/AuthModal';
import { OverviewDashboard } from '@/components/OverviewDashboard';
import { OrganisationsView } from '@/components/OrganisationsView';
import { TournamentsView } from '@/components/TournamentsView';
import { TeamsView } from '@/components/TeamsView';
import { PlayersView } from '@/components/PlayersView';
import { AuctionSetupView } from '@/components/AuctionSetupView';
import { LiveAuctionCockpit } from '@/components/LiveAuctionCockpit';
import { SquadsView } from '@/components/SquadsView';
import { AnalyticsReportsView } from '@/components/AnalyticsReportsView';
import { SettingsView } from '@/components/SettingsView';
import { ShareLedModal } from '@/components/ShareLedModal';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import {
  fetchOrganisations,
  fetchTournaments,
  fetchTeams,
  fetchCategories,
  fetchTournamentRegistrations,
  fetchAuctionConfig,
  fetchAuctionSessions,
  toEngineRules,
  type OrganisationRow,
  type TournamentRow,
  type TeamRow,
  type PlayerCategoryRow,
  type RegistrationWithPlayer,
  type AuctionConfigRow,
  type AuctionSessionRow,
} from '@/lib/auction-api';

function AuctionAppShell() {
  const [activeTab, setActiveTab] = useState<AuctionNavTab>('overview');
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [shareLedOpen, setShareLedOpen] = useState(false);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [userRoleLabel, setUserRoleLabel] = useState<string>('VIEWER');

  const [organisations, setOrganisations] = useState<OrganisationRow[]>([]);
  const [activeOrgId, setActiveOrgId] = useState<string>('');
  const [tournaments, setTournaments] = useState<TournamentRow[]>([]);
  const [activeTournamentId, setActiveTournamentId] = useState<string>('');
  const [teams, setTeams] = useState<TeamRow[]>([]);
  const [categories, setCategories] = useState<PlayerCategoryRow[]>([]);
  const [registrations, setRegistrations] = useState<RegistrationWithPlayer[]>([]);
  const [config, setConfig] = useState<AuctionConfigRow | null>(null);
  const [sessions, setSessions] = useState<AuctionSessionRow[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string>('');

  const activeOrg = useMemo(
    () => organisations.find((o) => o.id === activeOrgId) || organisations[0] || null,
    [organisations, activeOrgId]
  );

  const activeTournament = useMemo(
    () => tournaments.find((t) => t.id === activeTournamentId) || tournaments[0] || null,
    [tournaments, activeTournamentId]
  );

  const loadWorkspaceData = useCallback(
    async (overrideOrgId?: string, overrideTrnId?: string, overrideSessionId?: string) => {
      if (!isSupabaseConfigured) return;
      try {
        const orgs = await fetchOrganisations();
        setOrganisations(orgs);
        const preferredOrgId = overrideOrgId ?? activeOrgId;
        const targetOrgId = orgs.find((o) => o.id === preferredOrgId)?.id || orgs[0]?.id || '';
        if (targetOrgId !== activeOrgId) setActiveOrgId(targetOrgId);

        if (!targetOrgId) {
          setTournaments([]);
          setTeams([]);
          setCategories([]);
          setRegistrations([]);
          setConfig(null);
          setSessions([]);
          return;
        }

        const trns = await fetchTournaments(targetOrgId);
        setTournaments(trns);
        const preferredTrnId = overrideTrnId ?? activeTournamentId;
        const targetTrnId = trns.find((t) => t.id === preferredTrnId)?.id || trns[0]?.id || '';
        if (targetTrnId !== activeTournamentId) setActiveTournamentId(targetTrnId);

        if (!targetTrnId) {
          setTeams([]);
          setCategories([]);
          setRegistrations([]);
          setConfig(null);
          setSessions([]);
          return;
        }

        const [tList, cList, rList, cfg, sList] = await Promise.all([
          fetchTeams(targetTrnId),
          fetchCategories(targetTrnId),
          fetchTournamentRegistrations(targetTrnId),
          fetchAuctionConfig(targetTrnId),
          fetchAuctionSessions(targetTrnId),
        ]);

        setTeams(tList);
        setCategories(cList);
        setRegistrations(rList);
        setConfig(cfg);
        setSessions(sList);
        const preferredSessionId = overrideSessionId ?? activeSessionId;
        if (preferredSessionId && sList.some((s) => s.id === preferredSessionId)) {
          setActiveSessionId(preferredSessionId);
        } else if (sList.length > 0 && !sList.some((s) => s.id === activeSessionId)) {
          setActiveSessionId(sList[0].id);
        }
      } catch (err) {
        console.warn('Workspace load note:', err);
      }
    },
    [activeOrgId, activeTournamentId, activeSessionId]
  );

  useEffect(() => {
    const ensureProfile = async (u: { id: string; email?: string; user_metadata?: Record<string, unknown> }) => {
      try {
        const { data: existing } = await supabase
          .from('auction_profiles')
          .select('id')
          .eq('id', u.id)
          .maybeSingle();
        if (!existing) {
          await supabase.from('auction_profiles').insert({
            id: u.id,
            email: u.email || null,
            full_name: (u.user_metadata?.full_name as string) || u.email?.split('@')[0] || 'Cricket User',
          });
        }
      } catch {}
    };

    supabase.auth.getUser().then(({ data }) => {
      setUserEmail(data.user?.email || null);
      if (data.user) {
        setUserRoleLabel('ORG ADMIN');
        ensureProfile(data.user).then(() => loadWorkspaceData());
      }
    });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      setUserEmail(session?.user?.email || null);
      if (session?.user) {
        setUserRoleLabel('ORG ADMIN');
        ensureProfile(session.user).then(() => loadWorkspaceData());
      } else {
        setUserRoleLabel('GUEST');
        setOrganisations([]);
        setTournaments([]);
      }
    });

    return () => sub.subscription.unsubscribe();
  }, [loadWorkspaceData]);

  useEffect(() => {
    if (userEmail) {
      loadWorkspaceData();
    }
  }, [activeOrgId, activeTournamentId, userEmail, loadWorkspaceData]);

  const currency = useMemo(
    () =>
      config
        ? toEngineRules(config).currency
        : { code: 'INR' as const, symbol: '₹', notation: 'indian_cr_lakh' as const },
    [config]
  );

  const liveSession = sessions.find((s) => s.status === 'live' || s.status === 'paused') || sessions[0] || null;

  return (
    <div className="min-h-screen flex bg-[#BAE6FD] dark:bg-[#0B1120] comic-halftone-sky dark:bg-none">
      <Sidebar
        activeTab={activeTab}
        onTabChange={setActiveTab}
        isOpenMobile={mobileSidebarOpen}
        onCloseMobile={() => setMobileSidebarOpen(false)}
        liveSessionId={liveSession?.id || null}
        onOpenQuickSession={() => setActiveTab('live')}
      />

      <div className="flex-1 flex flex-col min-w-0">
        <Header
          orgName={activeOrg?.name}
          tournamentName={activeTournament?.name}
          userEmail={userEmail}
          userRoleLabel={userRoleLabel}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          onOpenMobileSidebar={() => setMobileSidebarOpen(true)}
          onOpenAuthModal={() => setAuthModalOpen(true)}
          onOpenShareLed={() => setShareLedOpen(true)}
          onSignOut={async () => {
            await supabase.auth.signOut();
            setUserEmail(null);
          }}
          liveSessionId={liveSession?.id || null}
        />

        {!isSupabaseConfigured && (
          <div className="mx-4 sm:mx-6 mt-4 p-3 rounded-2xl bg-amber-300 border-3 border-black text-slate-950 font-bold text-xs shadow-[4px_4px_0px_#000]">
            Supabase environment variables (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`) are pending configuration.
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          {activeTab === 'overview' && (
            <OverviewDashboard
              organisations={organisations}
              activeOrg={activeOrg}
              tournaments={tournaments}
              activeTournament={activeTournament}
              teams={teams}
              registrations={registrations}
              sessions={sessions}
              currency={currency}
              userEmail={userEmail}
              onNavigate={setActiveTab}
              onOpenAuth={() => setAuthModalOpen(true)}
              onOpenShareLed={() => setShareLedOpen(true)}
            />
          )}

          {activeTab === 'organisations' && (
            <OrganisationsView
              organisations={organisations}
              activeOrgId={activeOrg?.id || ''}
              onSelectOrg={(id) => setActiveOrgId(id)}
              onRefresh={loadWorkspaceData}
            />
          )}

          {activeTab === 'tournaments' && (
            <TournamentsView
              activeOrg={activeOrg}
              tournaments={tournaments}
              activeTournamentId={activeTournament?.id || ''}
              categories={categories}
              currency={currency}
              onSelectTournament={(id) => setActiveTournamentId(id)}
              onRefresh={loadWorkspaceData}
            />
          )}

          {activeTab === 'teams' && (
            <TeamsView
              activeOrg={activeOrg}
              tournamentId={activeTournament?.id || ''}
              teams={teams}
              categories={categories}
              registrations={registrations}
              currency={currency}
              defaultPurse={config?.default_team_purse ?? 100000000}
              userEmail={userEmail}
              onOpenAuth={() => setAuthModalOpen(true)}
              onWorkspaceCreated={(orgId, trnId) => {
                setActiveOrgId(orgId);
                setActiveTournamentId(trnId);
              }}
              onRefresh={loadWorkspaceData}
            />
          )}

          {activeTab === 'players' && (
            <PlayersView
              activeOrg={activeOrg}
              tournamentId={activeTournament?.id || ''}
              categories={categories}
              registrations={registrations}
              teams={teams}
              currency={currency}
              searchQuery={searchQuery}
              userEmail={userEmail}
              onOpenAuth={() => setAuthModalOpen(true)}
              onWorkspaceCreated={(orgId, trnId) => {
                setActiveOrgId(orgId);
                setActiveTournamentId(trnId);
              }}
              onRefresh={loadWorkspaceData}
            />
          )}

          {activeTab === 'setup' && (
            <AuctionSetupView
              activeOrg={activeOrg}
              tournamentId={activeTournament?.id || ''}
              config={config}
              sessions={sessions}
              teams={teams}
              categories={categories}
              registrations={registrations}
              userEmail={userEmail}
              onOpenAuth={() => setAuthModalOpen(true)}
              onWorkspaceCreated={(orgId, trnId) => {
                setActiveOrgId(orgId);
                setActiveTournamentId(trnId);
              }}
              onSelectSessionAndLaunch={(sid) => {
                setActiveSessionId(sid);
                setActiveTab('live');
              }}
              onRefresh={loadWorkspaceData}
            />
          )}

          {activeTab === 'live' && (
            <LiveAuctionCockpit
              tournamentId={activeTournament?.id || ''}
              config={config}
              sessions={sessions}
              activeSessionId={activeSessionId || sessions[0]?.id || ''}
              teams={teams}
              registrations={registrations}
              onSelectSession={(sid) => setActiveSessionId(sid)}
              onNavigateToSetup={() => setActiveTab('setup')}
              onRefresh={loadWorkspaceData}
            />
          )}

          {activeTab === 'squads' && (
            <SquadsView
              tournamentId={activeTournament?.id || ''}
              teams={teams}
              currency={currency}
              onRefresh={loadWorkspaceData}
            />
          )}

          {(activeTab === 'analytics' || activeTab === 'reports') && (
            <AnalyticsReportsView
              tournamentId={activeTournament?.id || ''}
              tournamentName={activeTournament?.name || 'Tournament'}
              teams={teams}
              registrations={registrations}
              currency={currency}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsView
              activeOrg={activeOrg}
              activeTournamentId={activeTournament?.id || ''}
            />
          )}
        </main>
      </div>

      <AuthModal
        isOpen={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onSuccess={loadWorkspaceData}
      />

      {liveSession && (
        <ShareLedModal
          isOpen={shareLedOpen}
          onClose={() => setShareLedOpen(false)}
          sessionId={liveSession.id}
          sessionTitle={liveSession.title}
        />
      )}
    </div>
  );
}

export default function HomePage() {
  return (
    <ThemeProvider>
      <AuctionAppShell />
    </ThemeProvider>
  );
}
