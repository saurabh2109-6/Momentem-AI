'use client';

import { useEffect, useState } from 'react';
import { Award, Check, Copy, Flame, Loader2, Save, Trophy, User, Zap } from 'lucide-react';
import { api } from '@/utils/api';
import { StudyMateShell } from '@/components/StudyMateShell';

interface ProfilePayload {
  userId: string;
  username: string;
  email: string;
  displayName: string;
  bio: string | null;
  avatarUrl: string | null;
  friendCode: string;
  selectedExams: string[];
  selectedSubjects: string[];
  statistics: {
    xp: number;
    level: number;
    currentStreak: number;
    longestStreak: number;
    totalQuizzesCompleted: number;
    totalQuestionsSolved: number;
    totalWins: number;
    totalLosses: number;
    totalStudyTimeSec: number;
    averageAccuracy: number;
  };
}

interface ExamSummary {
  id: string;
  name: string;
}

export default function ProfilePage() {
  const [profile, setProfile] = useState<ProfilePayload | null>(null);
  const [exams, setExams] = useState<ExamSummary[]>([]);
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [bio, setBio] = useState('');
  const [selectedExams, setSelectedExams] = useState<string[]>([]);
  const [subjectsInput, setSubjectsInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([api.get('/profile/me'), api.get('/studymate/exams')]).then(([pRes, eRes]) => {
      const p = pRes.data as ProfilePayload;
      setProfile(p);
      setDisplayName(p.displayName || '');
      setUsername(p.username || '');
      setBio(p.bio || '');
      setSelectedExams(Array.isArray(p.selectedExams) ? p.selectedExams : []);
      setSubjectsInput(Array.isArray(p.selectedSubjects) ? p.selectedSubjects.join(', ') : '');
      setExams(Array.isArray(eRes.data) ? eRes.data : []);
    });
  }, []);

  const toggleExam = (name: string) => {
    setSelectedExams((prev) =>
      prev.includes(name) ? prev.filter((x) => x !== name) : [...prev, name],
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMessage(null);
    try {
      const subjects = subjectsInput
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await api.patch('/profile/me', {
        displayName: displayName.trim(),
        username: username.trim().toLowerCase(),
        bio: bio.trim(),
        selectedExams,
        selectedSubjects: subjects,
      });
      setProfile(res.data);
      setMessage('Profile updated successfully ✓');
    } catch (err) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setMessage(msg || 'Failed to update profile.');
    } finally {
      setSaving(false);
    }
  };

  if (!profile) {
    return (
      <StudyMateShell title="My Profile & Performance">
        <div className="h-64 rounded-2xl bg-white/5 border border-white/10 animate-pulse flex items-center justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-primary" />
        </div>
      </StudyMateShell>
    );
  }

  const s = profile.statistics;
  const studyMins = Math.round((s.totalStudyTimeSec || 0) / 60);

  return (
    <StudyMateShell
      title="My Profile & Performance"
      subtitle="Manage your student identity, target exams, and track your competitive statistics"
    >
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Summary & Stats Card */}
        <div className="space-y-5">
          <div className="glass-panel rounded-2xl p-6 border border-white/10 text-center space-y-3">
            <div className="w-20 h-20 rounded-2xl bg-gradient-to-r from-[#9146FF] to-[#397BFF] mx-auto flex items-center justify-center text-2xl font-extrabold text-white">
              {profile.displayName.charAt(0).toUpperCase()}
            </div>
            <div>
              <h2 className="text-lg font-bold text-white">{profile.displayName}</h2>
              <p className="text-xs text-slate-400">@{profile.username}</p>
              <p className="text-xs text-slate-400 mt-0.5">{profile.email}</p>
            </div>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(profile.friendCode);
                setCopied(true);
                setTimeout(() => setCopied(false), 1800);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 border border-white/10 text-xs font-mono text-primary hover:bg-white/10"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              {profile.friendCode}
            </button>
          </div>

          <div className="glass-panel rounded-2xl p-5 border border-white/10 grid grid-cols-2 gap-3 text-xs">
            <div className="p-3 rounded-xl bg-white/[0.03] border border-white/10">
              <p className="text-slate-400 flex items-center gap-1"><Zap className="w-3.5 h-3.5 text-[#C4B5FD]" /> Level &amp; XP</p>
              <p className="text-base font-extrabold text-white mt-1">Lv.{s.level} &middot; {s.xp}</p>
            </div>
            <div className="p-3 rounded-xl bg-white/[0.03] border border-white/10">
              <p className="text-slate-400 flex items-center gap-1"><Flame className="w-3.5 h-3.5 text-orange-400" /> Streak</p>
              <p className="text-base font-extrabold text-white mt-1">{s.currentStreak} days</p>
            </div>
            <div className="p-3 rounded-xl bg-white/[0.03] border border-white/10">
              <p className="text-slate-400 flex items-center gap-1"><Trophy className="w-3.5 h-3.5 text-amber-400" /> Record</p>
              <p className="text-base font-extrabold text-white mt-1">{s.totalWins}W / {s.totalLosses}L</p>
            </div>
            <div className="p-3 rounded-xl bg-white/[0.03] border border-white/10">
              <p className="text-slate-400 flex items-center gap-1"><Award className="w-3.5 h-3.5 text-emerald-400" /> Accuracy</p>
              <p className="text-base font-extrabold text-emerald-400 mt-1">{s.averageAccuracy}%</p>
            </div>
            <div className="p-3 rounded-xl bg-white/[0.03] border border-white/10">
              <p className="text-slate-400">Quizzes Done</p>
              <p className="text-base font-extrabold text-white mt-1">{s.totalQuizzesCompleted}</p>
            </div>
            <div className="p-3 rounded-xl bg-white/[0.03] border border-white/10">
              <p className="text-slate-400">Study Time</p>
              <p className="text-base font-extrabold text-white mt-1">{studyMins} mins</p>
            </div>
          </div>
        </div>

        {/* Edit Profile Form */}
        <form
          onSubmit={handleSave}
          className="lg:col-span-2 glass-panel rounded-2xl p-6 border border-white/10 space-y-5"
        >
          <h2 className="font-bold text-white flex items-center gap-2">
            <User className="w-4 h-4 text-primary" />
            Edit Student Profile
          </h2>

          {message && (
            <div className="p-3 rounded-xl bg-primary/15 border border-primary/30 text-xs text-[#C4B5FD]">
              {message}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="text-[11px] uppercase font-bold text-slate-400 block mb-1.5">
                Full Display Name
              </label>
              <input
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full h-10 px-3 rounded-xl glass-input text-sm text-white"
              />
            </div>
            <div>
              <label className="text-[11px] uppercase font-bold text-slate-400 block mb-1.5">
                Username
              </label>
              <input
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="w-full h-10 px-3 rounded-xl glass-input text-sm text-white"
              />
            </div>
          </div>

          <div>
            <label className="text-[11px] uppercase font-bold text-slate-400 block mb-1.5">
              Bio
            </label>
            <textarea
              rows={2}
              maxLength={160}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Target exams, study goals, or preparation motto..."
              className="w-full p-3 rounded-xl glass-input text-sm text-white"
            />
          </div>

          <div>
            <label className="text-[11px] uppercase font-bold text-slate-400 block mb-2">
              Target Examinations
            </label>
            <div className="flex flex-wrap gap-2">
              {exams.map((ex) => {
                const active = selectedExams.includes(ex.name);
                return (
                  <button
                    key={ex.id}
                    type="button"
                    onClick={() => toggleExam(ex.name)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold border ${
                      active
                        ? 'bg-primary/25 border-primary text-white'
                        : 'bg-white/5 border-white/10 text-slate-300'
                    }`}
                  >
                    {ex.name}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="text-[11px] uppercase font-bold text-slate-400 block mb-1.5">
              Focus Subjects (comma separated)
            </label>
            <input
              type="text"
              value={subjectsInput}
              onChange={(e) => setSubjectsInput(e.target.value)}
              placeholder="e.g. Indian Polity, Algorithms, DBMS"
              className="w-full h-10 px-3 rounded-xl glass-input text-sm text-white"
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-[#9146FF] to-[#397BFF] hover:from-[#A15CFF] hover:to-[#4D89FF] text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            Save Profile Changes
          </button>
        </form>
      </div>
    </StudyMateShell>
  );
}
