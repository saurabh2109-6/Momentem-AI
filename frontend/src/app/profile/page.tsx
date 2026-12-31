'use client';

import { useEffect, useRef, useState } from 'react';
import { Award, Camera, Check, Copy, Flame, Loader2, Save, Trophy, User, Zap } from 'lucide-react';
import { api } from '@/utils/api';
import { StudyMateShell } from '@/components/StudyMateShell';
import { UserAvatar, formatDisplayName } from '@/components/ui/UiKit';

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

async function resizeAvatar(file: File, maxDim = 256): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('Choose a valid image file.');
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode image.'));
      el.src = url;
    });
    const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable.');
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.82);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export default function ProfilePage() {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [profile, setProfile] = useState<ProfilePayload | null>(null);
  const [exams, setExams] = useState<ExamSummary[]>([]);
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [bio, setBio] = useState('');
  const [selectedExams, setSelectedExams] = useState<string[]>([]);
  const [subjectsInput, setSubjectsInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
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

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPhoto(true);
    setMessage(null);
    try {
      const dataUrl = await resizeAvatar(file, 256);
      const res = await api.patch('/profile/me', { avatarUrl: dataUrl });
      setProfile(res.data);
      setMessage('Profile photo updated ✓');
    } catch {
      setMessage('Could not upload profile photo.');
    } finally {
      setUploadingPhoto(false);
      e.target.value = '';
    }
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
        <div className="h-64 rounded-2xl bg-[#171E2E] border border-white/[0.08] animate-pulse flex items-center justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-[#7C9BFF]" />
        </div>
      </StudyMateShell>
    );
  }

  const s = profile.statistics;
  const studyMins = Math.round((s.totalStudyTimeSec || 0) / 60);

  return (
    <StudyMateShell
      title="My Profile & Performance"
      subtitle="Manage your student identity, profile picture, target exams, and statistics"
    >
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Summary & Stats Card */}
        <div className="space-y-5">
          <div className="rounded-2xl p-6 bg-[#171E2E] border border-white/[0.08] text-center space-y-4">
            <div className="relative inline-flex mx-auto">
              <UserAvatar
                name={profile.displayName}
                src={profile.avatarUrl}
                size="xl"
                borderTone="border-[#171E2E]"
              />
              <button
                type="button"
                disabled={uploadingPhoto}
                onClick={() => fileRef.current?.click()}
                className="absolute -bottom-1 -right-1 w-8 h-8 rounded-full bg-[#7C9BFF] hover:bg-[#93AEFF] text-[#0F141E] flex items-center justify-center shadow-lg border-2 border-[#171E2E] transition-all active:scale-95 cursor-pointer"
                title="Change profile photo"
                aria-label="Change profile photo"
              >
                {uploadingPhoto ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Camera className="w-3.5 h-3.5" />
                )}
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                onChange={handlePhotoChange}
                className="hidden"
              />
            </div>

            <div>
              <h2 className="text-lg font-bold text-[#E2E8F0]">
                {formatDisplayName(profile.displayName)}
              </h2>
              <p className="text-xs text-[#94A3B8]">@{profile.username}</p>
              <p className="text-xs text-[#718096] mt-0.5">{profile.email}</p>
            </div>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(profile.friendCode);
                setCopied(true);
                setTimeout(() => setCopied(false), 1800);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#0F141E] border border-white/[0.08] text-xs font-mono text-[#7C9BFF] hover:border-[#7C9BFF]/35 cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-[#6EE7B7]" /> : <Copy className="w-3.5 h-3.5" />}
              {profile.friendCode}
            </button>
          </div>

          <div className="rounded-2xl p-5 bg-[#171E2E] border border-white/[0.08] grid grid-cols-2 gap-3 text-xs">
            <div className="p-3 rounded-xl bg-[#0F141E] border border-white/[0.06]">
              <p className="text-[#94A3B8] flex items-center gap-1">
                <Zap className="w-3.5 h-3.5 text-[#E6CFA8]" /> Level &amp; XP
              </p>
              <p className="text-base font-extrabold text-[#E6CFA8] mt-1">
                Lv.{s.level} &middot; {s.xp}
              </p>
            </div>
            <div className="p-3 rounded-xl bg-[#0F141E] border border-white/[0.06]">
              <p className="text-[#94A3B8] flex items-center gap-1">
                <Flame className="w-3.5 h-3.5 text-[#F6C87E]" /> Streak
              </p>
              <p className="text-base font-extrabold text-[#E2E8F0] mt-1">{s.currentStreak} days</p>
            </div>
            <div className="p-3 rounded-xl bg-[#0F141E] border border-white/[0.06]">
              <p className="text-[#94A3B8] flex items-center gap-1">
                <Trophy className="w-3.5 h-3.5 text-[#F6C87E]" /> Record
              </p>
              <p className="text-base font-extrabold text-[#E2E8F0] mt-1">
                {s.totalWins}W / {s.totalLosses}L
              </p>
            </div>
            <div className="p-3 rounded-xl bg-[#0F141E] border border-white/[0.06]">
              <p className="text-[#94A3B8] flex items-center gap-1">
                <Award className="w-3.5 h-3.5 text-[#6EE7B7]" /> Accuracy
              </p>
              <p className="text-base font-extrabold text-[#6EE7B7] mt-1">{s.averageAccuracy}%</p>
            </div>
            <div className="p-3 rounded-xl bg-[#0F141E] border border-white/[0.06]">
              <p className="text-[#94A3B8]">Quizzes Done</p>
              <p className="text-base font-extrabold text-[#E2E8F0] mt-1">
                {s.totalQuizzesCompleted}
              </p>
            </div>
            <div className="p-3 rounded-xl bg-[#0F141E] border border-white/[0.06]">
              <p className="text-[#94A3B8]">Study Time</p>
              <p className="text-base font-extrabold text-[#E2E8F0] mt-1">{studyMins} mins</p>
            </div>
          </div>
        </div>

        {/* Edit Profile Form */}
        <form
          onSubmit={handleSave}
          className="lg:col-span-2 rounded-2xl p-6 bg-[#171E2E] border border-white/[0.08] space-y-5"
        >
          <h2 className="font-bold text-[#E2E8F0] flex items-center gap-2">
            <User className="w-4 h-4 text-[#7C9BFF]" />
            Edit Student Profile
          </h2>

          {message && (
            <div className="p-3 rounded-xl bg-[#7C9BFF]/12 border border-[#7C9BFF]/30 text-xs text-[#E2E8F0]">
              {message}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="text-[11px] uppercase font-bold text-[#94A3B8] block mb-1.5">
                Full Display Name
              </label>
              <input
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full h-10 px-3 rounded-xl glass-input text-sm text-[#E2E8F0]"
              />
            </div>
            <div>
              <label className="text-[11px] uppercase font-bold text-[#94A3B8] block mb-1.5">
                Username
              </label>
              <input
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="w-full h-10 px-3 rounded-xl glass-input text-sm text-[#E2E8F0]"
              />
            </div>
          </div>

          <div>
            <label className="text-[11px] uppercase font-bold text-[#94A3B8] block mb-1.5">
              Bio
            </label>
            <textarea
              rows={2}
              maxLength={160}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Target exams, study goals, or preparation motto..."
              className="w-full p-3 rounded-xl glass-input text-sm text-[#E2E8F0] placeholder-[#718096]"
            />
          </div>

          <div>
            <label className="text-[11px] uppercase font-bold text-[#94A3B8] block mb-2">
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
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#7C9BFF]/20 border-[#7C9BFF]/45 text-[#E2E8F0]'
                        : 'bg-[#0F141E] border-white/[0.08] text-[#94A3B8] hover:text-[#E2E8F0]'
                    }`}
                  >
                    {ex.name}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="text-[11px] uppercase font-bold text-[#94A3B8] block mb-1.5">
              Focus Subjects (comma separated)
            </label>
            <input
              type="text"
              value={subjectsInput}
              onChange={(e) => setSubjectsInput(e.target.value)}
              placeholder="e.g. Indian Polity, Algorithms, DBMS"
              className="w-full h-10 px-3 rounded-xl glass-input text-sm text-[#E2E8F0] placeholder-[#718096]"
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="px-6 h-10 rounded-xl bg-[#7C9BFF] hover:bg-[#93AEFF] text-[#0F141E] text-xs font-bold flex items-center gap-1.5 transition-all active:scale-95 disabled:opacity-50 cursor-pointer"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            Save Profile Changes
          </button>
        </form>
      </div>
    </StudyMateShell>
  );
}
