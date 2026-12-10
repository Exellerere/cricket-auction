'use client';

import React, { useState } from 'react';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { ComicIcon } from './ComicIcons';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

export function AuthModal({ isOpen, onClose, onSuccess }: AuthModalProps) {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);

    if (!isSupabaseConfigured) {
      setError('Supabase environment variables are not configured yet.');
      return;
    }

    setLoading(true);
    try {
      if (mode === 'signup') {
        const { data, error: signUpErr } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: {
              full_name: fullName.trim() || email.split('@')[0],
            },
          },
        });
        if (signUpErr) {
          setError(signUpErr.message);
        } else if (data.session) {
          await supabase.from('auction_profiles').upsert({
            id: data.session.user.id,
            email: data.session.user.email,
            full_name: fullName.trim() || email.split('@')[0],
          });
          onSuccess?.();
          onClose();
        } else {
          setInfo('Account created! Please check your email to confirm your address, then sign in.');
          setMode('signin');
        }
      } else {
        const { data: signInData, error: signInErr } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (signInErr) {
          setError(signInErr.message);
        } else {
          if (signInData.user) {
            await supabase.from('auction_profiles').upsert({
              id: signInData.user.id,
              email: signInData.user.email,
              full_name:
                (signInData.user.user_metadata?.full_name as string) ||
                signInData.user.email?.split('@')[0] ||
                'Cricket User',
            });
          }
          onSuccess?.();
          onClose();
        }
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    if (!isSupabaseConfigured) {
      setError('Supabase environment variables are not configured yet.');
      return;
    }
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const { error: oauthErr } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: `${origin}/`,
      },
    });
    if (oauthErr) setError(oauthErr.message);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/75 backdrop-blur-xs">
      <div className="bg-[#FEF08A] dark:bg-slate-900 comic-halftone-yellow dark:bg-none border-t-3 sm:border-3 border-black rounded-t-3xl sm:rounded-3xl w-full max-w-md p-5 sm:p-6 shadow-[0_-4px_0px_#000] sm:shadow-[8px_8px_0px_#000] space-y-4 text-slate-950 dark:text-white safe-bottom">
        <div className="w-12 h-1.5 bg-black/30 rounded-full mx-auto sm:hidden" />

        <div className="flex items-center justify-between pb-3 border-b-2 border-black dark:border-slate-700">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-xl bg-[#0284c7] text-white border-2 border-black flex items-center justify-center shadow-[2px_2px_0px_#000]">
              <ComicIcon name="gavel" size={18} />
            </span>
            <div>
              <h3 className="font-comic text-xl uppercase leading-none">
                {mode === 'signin' ? 'SIGN IN TO AUCTION HQ' : 'CREATE AUCTION ACCOUNT'}
              </h3>
              <p className="font-bebas text-xs text-slate-700 dark:text-slate-300 mt-0.5">
                ORGANISATIONS • AUCTIONEERS • TEAM REPS
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-xl bg-white dark:bg-slate-800 border-2 border-black font-comic text-sm hover:bg-rose-500 hover:text-white shadow-[2px_2px_0px_#000]"
          >
            ✕
          </button>
        </div>

        <div className="flex bg-white dark:bg-slate-800 border-2 border-black rounded-xl p-1 text-xs font-comic shadow-[2px_2px_0px_#000]">
          <button
            type="button"
            onClick={() => { setMode('signin'); setError(null); }}
            className={`flex-1 py-1.5 rounded-lg transition ${
              mode === 'signin' ? 'bg-[#0284c7] text-white' : 'text-slate-800 dark:text-slate-200'
            }`}
          >
            SIGN IN
          </button>
          <button
            type="button"
            onClick={() => { setMode('signup'); setError(null); }}
            className={`flex-1 py-1.5 rounded-lg transition ${
              mode === 'signup' ? 'bg-[#0284c7] text-white' : 'text-slate-800 dark:text-slate-200'
            }`}
          >
            REGISTER
          </button>
        </div>

        {error && (
          <div className="p-2.5 rounded-xl bg-rose-500 text-white border-2 border-black text-xs font-bold shadow-[2px_2px_0px_#000]">
            {error}
          </div>
        )}
        {info && (
          <div className="p-2.5 rounded-xl bg-emerald-400 text-slate-950 border-2 border-black text-xs font-bold shadow-[2px_2px_0px_#000]">
            {info}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3">
          {mode === 'signup' && (
            <div>
              <label className="block font-comic text-[11px] uppercase mb-1">Full Name</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g. Gaurav Makhija"
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-800 border-2 border-black text-sm font-bold focus:outline-hidden focus:ring-2 focus:ring-sky-500"
              />
            </div>
          )}

          <div>
            <label className="block font-comic text-[11px] uppercase mb-1">Email Address</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="organiser@league.com"
              className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-800 border-2 border-black text-sm font-bold focus:outline-hidden focus:ring-2 focus:ring-sky-500"
            />
          </div>

          <div>
            <label className="block font-comic text-[11px] uppercase mb-1">Password</label>
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimum 6 characters"
              className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-800 border-2 border-black text-sm font-bold focus:outline-hidden focus:ring-2 focus:ring-sky-500"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="comic-button w-full py-2.5 rounded-xl bg-[#4ade80] hover:bg-emerald-400 text-slate-950 font-comic text-sm uppercase"
          >
            {loading ? 'AUTHENTICATING...' : mode === 'signin' ? 'SIGN IN NOW' : 'CREATE ACCOUNT'}
          </button>
        </form>

        <div className="relative flex py-1 items-center">
          <div className="flex-grow border-t-2 border-black/20 dark:border-slate-700" />
          <span className="shrink mx-3 font-bebas text-xs uppercase text-slate-600 dark:text-slate-400">
            OR CONTINUE WITH
          </span>
          <div className="flex-grow border-t-2 border-black/20 dark:border-slate-700" />
        </div>

        <button
          type="button"
          onClick={handleGoogleSignIn}
          className="comic-button w-full py-2.5 rounded-xl bg-white hover:bg-cyan-50 text-slate-950 font-comic text-xs uppercase flex items-center justify-center gap-2"
        >
          <span>G</span>
          <span>CONTINUE WITH GOOGLE</span>
        </button>
      </div>
    </div>
  );
}
