'use client';

import React, { useState } from 'react';
import {
  createOrganisation,
  uploadAuctionMedia,
  type OrganisationRow,
} from '@/lib/auction-api';
import { supabase } from '@/lib/supabase';
import { ComicIcon } from './ComicIcons';

interface OrganisationsViewProps {
  organisations: OrganisationRow[];
  activeOrgId: string;
  onSelectOrg: (orgId: string) => void;
  onRefresh: () => Promise<void>;
}

export function OrganisationsView({
  organisations,
  activeOrgId,
  onSelectOrg,
  onRefresh,
}: OrganisationsViewProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [primaryColor, setPrimaryColor] = useState('#0284c7');
  const [billingEmail, setBillingEmail] = useState('');
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // Invite org member by email lookup or settings update
  const activeOrg = organisations.find((o) => o.id === activeOrgId) || null;
  const [editOrgName, setEditOrgName] = useState('');

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    setError(null);
    setStatusMsg(null);
    try {
      let logoUrl: string | undefined;
      if (logoFile) {
        logoUrl = await uploadAuctionMedia('auction-org-logos', 'orgs', logoFile);
      }
      const created = await createOrganisation({
        name,
        description,
        primary_color: primaryColor,
        billing_email: billingEmail,
        logo_url: logoUrl,
      });
      setName('');
      setDescription('');
      setBillingEmail('');
      setLogoFile(null);
      await onRefresh();
      onSelectOrg(created.id);
      setStatusMsg(`Organisation "${created.name}" created with isolated workspace!`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to create organisation');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateBranding = async () => {
    if (!activeOrg) return;
    setSaving(true);
    setError(null);
    try {
      const { error: upErr } = await supabase
        .from('auction_organisations')
        .update({
          name: editOrgName.trim() || activeOrg.name,
          updated_at: new Date().toISOString(),
        })
        .eq('id', activeOrg.id);
      if (upErr) throw new Error(upErr.message);
      await onRefresh();
      setStatusMsg('Organisation details updated.');
      setEditOrgName('');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Update failed');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="comic-card-blue bg-[#0284c7] comic-halftone-blue p-5 text-white flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="w-12 h-12 rounded-2xl bg-[#FEF08A] text-slate-950 border-2 border-black flex items-center justify-center shadow-[3px_3px_0px_#000]">
            <ComicIcon name="organisations" size={26} />
          </span>
          <div>
            <h2 className="font-comic text-2xl uppercase">ORGANISATIONS & MULTI-TENANT SAAS</h2>
            <p className="font-bebas text-sm text-cyan-100">
              ISOLATED CRICKET ASSOCIATIONS • BRANDING • SUBSCRIPTION PLANS
            </p>
          </div>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-2xl bg-rose-500 text-white border-2 border-black font-bold text-xs shadow-[3px_3px_0px_#000]">
          {error}
        </div>
      )}
      {statusMsg && (
        <div className="p-3 rounded-2xl bg-[#4ade80] text-slate-950 border-2 border-black font-bold text-xs shadow-[3px_3px_0px_#000]">
          {statusMsg}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Create Organisation Form */}
        <form
          onSubmit={handleCreate}
          className="lg:col-span-5 comic-card-yellow bg-[#FEF08A] dark:bg-slate-900 comic-halftone-yellow dark:bg-none p-5 text-slate-950 dark:text-white space-y-3"
        >
          <h3 className="font-comic text-lg uppercase border-b-2 border-black dark:border-slate-700 pb-2">
            + REGISTER NEW ORGANISATION
          </h3>

          <div>
            <label className="block font-comic text-[11px] uppercase mb-1">Organisation Name</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Metro Cricket Council"
              className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-800 border-2 border-black text-sm font-bold"
            />
          </div>

          <div>
            <label className="block font-comic text-[11px] uppercase mb-1">Description</label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="State association, academy, or private franchise league..."
              className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-800 border-2 border-black text-sm font-bold"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-comic text-[11px] uppercase mb-1">Brand Color</label>
              <input
                type="color"
                value={primaryColor}
                onChange={(e) => setPrimaryColor(e.target.value)}
                className="w-full h-10 rounded-xl bg-white border-2 border-black p-1 cursor-pointer"
              />
            </div>
            <div>
              <label className="block font-comic text-[11px] uppercase mb-1">Billing Email</label>
              <input
                type="email"
                value={billingEmail}
                onChange={(e) => setBillingEmail(e.target.value)}
                placeholder="billing@org.com"
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-800 border-2 border-black text-xs font-bold"
              />
            </div>
          </div>

          <div>
            <label className="block font-comic text-[11px] uppercase mb-1">Organisation Logo (Optional)</label>
            <input
              type="file"
              accept="image/*"
              onChange={(e) => setLogoFile(e.target.files?.[0] || null)}
              className="w-full text-xs file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-2 file:border-black file:bg-cyan-200 file:font-comic"
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="comic-button w-full py-2.5 rounded-xl bg-[#4ade80] hover:bg-emerald-400 text-slate-950 font-comic text-sm uppercase"
          >
            {saving ? 'CREATING...' : '+ CREATE ORGANISATION'}
          </button>
        </form>

        {/* Organisation List & Settings */}
        <div className="lg:col-span-7 space-y-4">
          <div className="comic-card-cyan bg-white dark:bg-slate-900 p-5 text-slate-950 dark:text-white space-y-3">
            <h3 className="font-comic text-lg uppercase border-b-2 border-black dark:border-slate-700 pb-2">
              YOUR ORGANISATIONS ({organisations.length})
            </h3>

            {organisations.length === 0 ? (
              <p className="font-bebas text-sm text-slate-600 dark:text-slate-400 py-6 text-center">
                NO ORGANISATIONS YET. REGISTER YOUR FIRST CRICKET ORGANISATION ON THE LEFT.
              </p>
            ) : (
              <div className="space-y-2.5">
                {organisations.map((org) => {
                  const selected = org.id === activeOrgId;
                  return (
                    <div
                      key={org.id}
                      onClick={() => onSelectOrg(org.id)}
                      className={`p-3.5 rounded-2xl border-2 border-black cursor-pointer transition flex items-center justify-between gap-3 ${
                        selected
                          ? 'bg-[#FEF08A] text-slate-950 shadow-[3px_3px_0px_#000]'
                          : 'bg-slate-50 dark:bg-slate-800 hover:bg-cyan-50 dark:hover:bg-slate-700'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {org.logo_url ? (
                          <img
                            src={org.logo_url}
                            alt={org.name}
                            className="w-11 h-11 rounded-xl border-2 border-black object-cover bg-white shrink-0"
                          />
                        ) : (
                          <div
                            className="w-11 h-11 rounded-xl border-2 border-black flex items-center justify-center font-comic text-lg text-white shrink-0"
                            style={{ backgroundColor: org.primary_color || '#0284c7' }}
                          >
                            {org.name.slice(0, 2).toUpperCase()}
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="font-comic text-base truncate">{org.name}</p>
                          <p className="font-mono text-[10px] text-slate-600 dark:text-slate-400 truncate">
                            PLAN: {org.plan_id.toUpperCase()} • SLUG: {org.slug}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`px-2.5 py-1 rounded-xl border-2 border-black font-comic text-[11px] shrink-0 ${
                          selected ? 'bg-[#0284c7] text-white' : 'bg-white text-slate-950'
                        }`}
                      >
                        {selected ? 'ACTIVE' : 'SELECT'}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {activeOrg && (
            <div className="comic-card-green bg-[#86efac] dark:bg-slate-900 p-4 text-slate-950 dark:text-white space-y-3">
              <h4 className="font-comic text-sm uppercase">
                ACTIVE ORGANISATION SETTINGS: {activeOrg.name}
              </h4>
              <div className="flex flex-wrap gap-2">
                <input
                  type="text"
                  value={editOrgName}
                  onChange={(e) => setEditOrgName(e.target.value)}
                  placeholder="Rename active organisation..."
                  className="flex-1 min-w-[180px] px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 border-2 border-black text-xs font-bold"
                />
                <button
                  type="button"
                  onClick={handleUpdateBranding}
                  disabled={saving}
                  className="comic-button px-4 py-1.5 rounded-xl bg-[#FEF08A] text-slate-950 font-comic text-xs"
                >
                  SAVE NAME
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
