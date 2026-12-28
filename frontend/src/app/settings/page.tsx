'use client';

import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Lock, Save, Sliders } from 'lucide-react';
import { api } from '@/utils/api';
import { StudyMateShell } from '@/components/StudyMateShell';
import { LanguageSelector } from '@/components/LanguageSelector';
import { useLanguage } from '@/contexts/LanguageContext';
import { normalizeQuestionLanguage, type SupportedLanguageCode } from '@/utils/i18n';
import { SpotlightCard } from '@/components/ui/MotionPrimitives';

export default function SettingsPage() {
  const { language, setLanguage } = useLanguage();
  const [preferredDifficulty, setPreferredDifficulty] = useState<'EASY' | 'MEDIUM' | 'HARD'>(
    'MEDIUM',
  );
  const [preferredLanguage, setPreferredLanguage] = useState<SupportedLanguageCode>(
    normalizeQuestionLanguage(language),
  );
  const [progressiveMode, setProgressiveMode] = useState(false);
  const [negativeMarking, setNegativeMarking] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [prefsMsg, setPrefsMsg] = useState<string | null>(null);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [savingPwd, setSavingPwd] = useState(false);
  const [pwdMsg, setPwdMsg] = useState<string | null>(null);

  useEffect(() => {
    api.get('/profile/me').then((res) => {
      const p = res.data;
      if (p?.preferredDifficulty) setPreferredDifficulty(p.preferredDifficulty);
      if (p?.preferredLanguage) {
        setPreferredLanguage(normalizeQuestionLanguage(p.preferredLanguage));
      }
      if (typeof p?.progressiveMode === 'boolean') setProgressiveMode(p.progressiveMode);
      if (typeof p?.negativeMarking === 'boolean') setNegativeMarking(p.negativeMarking);
      if (typeof p?.soundEnabled === 'boolean') setSoundEnabled(p.soundEnabled);
    });
  }, []);

  const handleSavePrefs = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPrefs(true);
    setPrefsMsg(null);
    try {
      await api.patch('/profile/me', {
        preferredDifficulty,
        preferredLanguage,
        progressiveMode,
        negativeMarking,
        soundEnabled,
      });
      await setLanguage(preferredLanguage, false);
      setPrefsMsg('Study preferences saved ✓');
    } catch {
      setPrefsMsg('Could not save preferences.');
    } finally {
      setSavingPrefs(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPwd(true);
    setPwdMsg(null);
    try {
      const res = await api.post('/auth/change-password', {
        currentPassword,
        newPassword,
      });
      setCurrentPassword('');
      setNewPassword('');
      setPwdMsg(res.data?.message || 'Password updated successfully.');
    } catch (err) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setPwdMsg(msg || 'Failed to update password.');
    } finally {
      setSavingPwd(false);
    }
  };

  return (
    <StudyMateShell
      title="Settings & Quiz Defaults"
      subtitle="Customize your AI difficulty preferences, default question language, and account security"
    >
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <SpotlightCard hoverLift={false}>
          <form onSubmit={handleSavePrefs} className="p-6 space-y-5">
            <h2 className="font-bold text-white flex items-center gap-2">
              <Sliders className="w-4 h-4 text-[#C4B5FD]" />
              Quiz &amp; Battle Preferences
            </h2>

            <AnimatePresence>
              {prefsMsg && (
                <motion.div
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  className="p-3 rounded-xl bg-[#9146FF]/12 border border-[#9146FF]/30 text-xs text-[#C4B5FD]"
                >
                  {prefsMsg}
                </motion.div>
              )}
            </AnimatePresence>

            <div>
              <label className="text-[11px] uppercase font-bold tracking-wider text-slate-400 block mb-2">
                Default Difficulty
              </label>
              <div className="relative grid grid-cols-3 gap-1 p-1 rounded-xl bg-white/[0.04] border border-white/10">
                {(['EASY', 'MEDIUM', 'HARD'] as const).map((lvl) => {
                  const active = preferredDifficulty === lvl;
                  return (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => setPreferredDifficulty(lvl)}
                      className={`relative z-10 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                        active ? 'text-white' : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="settings-difficulty-pill"
                          transition={{ type: 'spring', stiffness: 440, damping: 32 }}
                          className="absolute inset-0 rounded-lg bg-gradient-to-r from-[#9146FF] to-[#397BFF] hover:from-[#A15CFF] hover:to-[#4D89FF] shadow-md -z-10"
                        />
                      )}
                      {lvl}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="text-[11px] uppercase font-bold tracking-wider text-slate-400 block mb-2">
                Default Question Language (Questions Only)
              </label>
              <LanguageSelector
                value={preferredLanguage}
                onChange={(code) => setPreferredLanguage(code)}
                ariaLabel="Default question language between English and Hindi"
              />
              <p className="text-[11px] text-slate-400 mt-1.5">
                App menus stay in English; only quiz &amp; battle questions switch between English
                and Hindi.
              </p>
            </div>

            <label className="flex items-center justify-between p-3.5 rounded-xl bg-white/[0.03] border border-white/10 hover:border-[#9146FF]/30 transition-colors text-xs cursor-pointer">
              <span>Enable Progressive Difficulty Mode by default</span>
              <input
                type="checkbox"
                checked={progressiveMode}
                onChange={(e) => setProgressiveMode(e.target.checked)}
                className="w-4 h-4 accent-[#9146FF]"
              />
            </label>

            <label className="flex items-center justify-between p-3.5 rounded-xl bg-white/[0.03] border border-white/10 hover:border-[#9146FF]/30 transition-colors text-xs cursor-pointer">
              <span>Enable Negative Marking (-25%) by default</span>
              <input
                type="checkbox"
                checked={negativeMarking}
                onChange={(e) => setNegativeMarking(e.target.checked)}
                className="w-4 h-4 accent-[#9146FF]"
              />
            </label>

            <label className="flex items-center justify-between p-3.5 rounded-xl bg-white/[0.03] border border-white/10 hover:border-[#9146FF]/30 transition-colors text-xs cursor-pointer">
              <span>Battle Timer &amp; Sound Effects</span>
              <input
                type="checkbox"
                checked={soundEnabled}
                onChange={(e) => setSoundEnabled(e.target.checked)}
                className="w-4 h-4 accent-[#9146FF]"
              />
            </label>

            <motion.button
              type="submit"
              whileHover={{ scale: savingPrefs ? 1 : 1.02 }}
              whileTap={{ scale: savingPrefs ? 1 : 0.98 }}
              disabled={savingPrefs}
              className="btn-shimmer px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#9146FF] to-[#397BFF] hover:from-[#A15CFF] hover:to-[#4D89FF] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Save className="w-4 h-4" />
              {savingPrefs ? 'Saving...' : 'Save Preferences'}
            </motion.button>
          </form>
        </SpotlightCard>

        <SpotlightCard hoverLift={false}>
          <form onSubmit={handleChangePassword} className="p-6 space-y-4">
            <h2 className="font-bold text-white flex items-center gap-2">
              <Lock className="w-4 h-4 text-[#C4B5FD]" />
              Security &amp; Password
            </h2>

            <AnimatePresence>
              {pwdMsg && (
                <motion.div
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  className="p-3 rounded-xl bg-[#9146FF]/12 border border-[#9146FF]/30 text-xs text-[#C4B5FD]"
                >
                  {pwdMsg}
                </motion.div>
              )}
            </AnimatePresence>

            <div>
              <label className="text-[11px] uppercase font-bold tracking-wider text-slate-400 block mb-1.5">
                Current Password
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="w-full h-10 px-3 rounded-xl glass-input text-sm text-white"
              />
            </div>

            <div>
              <label className="text-[11px] uppercase font-bold tracking-wider text-slate-400 block mb-1.5">
                New Password
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full h-10 px-3 rounded-xl glass-input text-sm text-white"
              />
            </div>

            <motion.button
              type="submit"
              whileHover={{ scale: savingPwd ? 1 : 1.02 }}
              whileTap={{ scale: savingPwd ? 1 : 0.98 }}
              disabled={savingPwd}
              className="px-5 py-2.5 rounded-xl bg-white/10 hover:bg-[#9146FF] text-white text-xs font-bold transition-colors cursor-pointer"
            >
              {savingPwd ? 'Updating...' : 'Update Password'}
            </motion.button>
          </form>
        </SpotlightCard>
      </div>
    </StudyMateShell>
  );
}
