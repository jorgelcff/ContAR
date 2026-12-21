import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Header from '../components/ui/Header';
import ReachPanel from '../components/ui/ReachPanel';
import MediatorsPanel from '../components/groups/MediatorsPanel';
import UserListPanel from '../components/ui/UserListPanel';
import DeleteAccountSection from '../components/ui/DeleteAccountSection';
import { useAuth } from '../auth/AuthContext';
import { updateAccount, changePassword, getStats } from '../api/sceneApi';
import { useTranslation } from 'react-i18next';

export default function AccountPage() {
  const { t } = useTranslation();
  const { user, refreshUser } = useAuth();

  // Reach numbers, for the account that deployed this. The endpoint answers 403
  // for everyone else, so a null here simply means "not for you" and the panel
  // never renders.
  const [stats, setStats] = useState(null);
  // Exposed so the panel can refresh itself: the same request that updates the
  // numbers is also the traffic that keeps a free host from going to sleep.
  const loadStats = useCallback(
    () => getStats().then((data) => { setStats(data); return data; }),
    [],
  );
  useEffect(() => {
    let active = true;
    getStats()
      .then((data) => { if (active) setStats(data); })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  const [name, setName]           = useState(user?.name || '');
  const [nameMsg, setNameMsg]     = useState('');
  const [nameSaving, setNameSaving] = useState(false);

  const [currentPw, setCurrentPw]   = useState('');
  const [newPw, setNewPw]           = useState('');
  const [confirmPw, setConfirmPw]   = useState('');
  const [pwMsg, setPwMsg]           = useState('');
  const [pwError, setPwError]       = useState('');
  const [pwSaving, setPwSaving]     = useState(false);

  const saveName = async (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    setNameSaving(true);
    setNameMsg('');
    try {
      await updateAccount({ name: name.trim() });
      await refreshUser();
      setNameMsg(t('accountProfileSuccess'));
      setTimeout(() => setNameMsg(''), 3000);
    } catch (err) {
      setNameMsg(err?.response?.data?.error || t('accountProfileSuccess'));
    } finally {
      setNameSaving(false);
    }
  };

  const savePassword = async (e) => {
    e.preventDefault();
    setPwError('');
    setPwMsg('');
    if (newPw !== confirmPw) { setPwError(t('accountPasswordMismatch')); return; }
    if (newPw.length < 6)    { setPwError(t('accountPasswordTooShort')); return; }
    setPwSaving(true);
    try {
      await changePassword(currentPw, newPw);
      setPwMsg(t('accountPasswordSuccess'));
      setCurrentPw(''); setNewPw(''); setConfirmPw('');
      setTimeout(() => setPwMsg(''), 4000);
    } catch (err) {
      setPwError(err?.response?.data?.error || t('accountPasswordSuccess'));
    } finally {
      setPwSaving(false);
    }
  };

  return (
    <div className="flex flex-col h-dvh bg-gray-900 text-white overflow-hidden">
      <Header />
      <div className="flex-1 overflow-y-auto">
      <div className="mx-auto flex w-full max-w-4xl flex-col gap-10 px-4 py-8 md:px-8">

        <div>
          <h1 className="text-3xl font-bold md:text-4xl">{t('accountTitle')}</h1>
          <p className="mt-1 text-gray-400">{user?.email}</p>
        </div>

        <ReachPanel stats={stats} onRefresh={loadStats} />
        {/* Same gate as the numbers: a non-null stats means this account is on ADMIN_EMAILS. */}
        {stats && <UserListPanel />}
        {user?.isAdmin && <MediatorsPanel />}

        {/* Nome */}
        <section className="grid gap-4 border-t border-gray-700 pt-6 md:grid-cols-[14rem_1fr] md:gap-8">
          <h2 className="text-lg font-semibold">{t('accountProfileSection')}</h2>
          <form onSubmit={saveName} className="flex flex-col gap-3">
            <label className="flex flex-col gap-1">
              <span className="text-sm text-gray-300">{t('accountProfileName')}</span>
              <input
                type="text" value={name} onChange={(e) => setName(e.target.value)}
                className="w-full rounded-lg bg-gray-800 border border-gray-600 text-white px-3 py-2.5 placeholder-gray-500 focus:outline-none focus:border-cyan-500"
                required
              />
            </label>
            <div className="flex items-center gap-3">
              <button type="submit" disabled={nameSaving}
                className="px-4 py-2 min-h-11 rounded-lg border border-gray-500 hover:bg-gray-800 disabled:opacity-50 text-gray-100 text-sm font-semibold transition-colors">
                {nameSaving ? t('accountProfileSaving') : t('accountProfileSave')}
              </button>
              {nameMsg && <span className="text-sm text-emerald-400">{nameMsg}</span>}
            </div>
          </form>
        </section>

        {/* Senha */}
        <section className="grid gap-4 border-t border-gray-700 pt-6 md:grid-cols-[14rem_1fr] md:gap-8">
          <h2 className="text-lg font-semibold">{t('accountPasswordSection')}</h2>
          <div className="flex flex-col gap-3">
          {pwError && (
            <div className="rounded-md border border-red-700/60 bg-red-950/70 px-3 py-2 text-sm text-red-200">
              {pwError}
            </div>
          )}
          {pwMsg && (
            <div className="rounded-md border border-emerald-700/60 bg-emerald-950/50 px-3 py-2 text-sm text-emerald-300">
              {pwMsg}
            </div>
          )}
          <form onSubmit={savePassword} className="flex flex-col gap-3">
            <label className="flex flex-col gap-1">
              <span className="text-sm text-gray-300">{t('accountPasswordCurrent')}</span>
              <input type="password" value={currentPw} onChange={(e) => setCurrentPw(e.target.value)}
                autoComplete="current-password" required
                className="w-full rounded-lg bg-gray-800 border border-gray-600 text-white px-3 py-2.5 focus:outline-none focus:border-cyan-500"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-sm text-gray-300">{t('accountPasswordNew')}</span>
              <input type="password" value={newPw} onChange={(e) => setNewPw(e.target.value)}
                autoComplete="new-password" required minLength={6}
                className="w-full rounded-lg bg-gray-800 border border-gray-600 text-white px-3 py-2.5 focus:outline-none focus:border-cyan-500"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-sm text-gray-300">{t('accountPasswordConfirm')}</span>
              <input type="password" value={confirmPw} onChange={(e) => setConfirmPw(e.target.value)}
                autoComplete="new-password" required
                className="w-full rounded-lg bg-gray-800 border border-gray-600 text-white px-3 py-2.5 focus:outline-none focus:border-cyan-500"
              />
            </label>
            <button type="submit" disabled={pwSaving}
              className="self-start px-4 py-2 min-h-11 rounded-lg border border-gray-500 hover:bg-gray-800 disabled:opacity-50 text-gray-100 text-sm font-semibold transition-colors">
              {pwSaving ? t('accountPasswordSaving') : t('accountPasswordSave')}
            </button>
          </form>
          </div>
        </section>

        <DeleteAccountSection />

        <div className="border-t border-gray-700 pt-6">
          <Link to="/privacidade" className="text-sm text-gray-300 underline underline-offset-4 hover:text-white">{t('headerPrivacy')}</Link>
        </div>
      </div>
      </div>
    </div>
  );
}
