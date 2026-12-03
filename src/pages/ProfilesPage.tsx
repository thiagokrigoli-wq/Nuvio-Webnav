import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Plus,
  Pencil,
  Trash2,
  Check,
  Sparkles,
  Cloud,
  LogOut,
  LogIn,
  Loader2,
  ChevronDown,
  ChevronUp,
  Lock,
  Unlock,
  Delete,
  KeyRound,
} from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { DEFAULT_AVATARS } from '../services/storageService';
import {
  OFFICIAL_NUVIO_SUPABASE_ANON_KEY,
  OFFICIAL_NUVIO_SUPABASE_URL,
} from '../services/nuvioSyncService';
import type { UserProfile } from '../types/app';
import { Modal } from '../components/ui/Modal';

export function ProfilesPage() {
  const profiles = useAppStore((s) => s.profiles);
  const nuvioSession = useAppStore((s) => s.nuvioSession);
  const cloudSyncing = useAppStore((s) => s.cloudSyncing);
  const selectProfile = useAppStore((s) => s.selectProfile);
  const setProfilePin = useAppStore((s) => s.setProfilePin);
  const removeProfilePin = useAppStore((s) => s.removeProfilePin);
  const unlockProfileWithAccountPassword = useAppStore(
    (s) => s.unlockProfileWithAccountPassword,
  );
  const createProfile = useAppStore((s) => s.createProfile);
  const updateProfile = useAppStore((s) => s.updateProfile);
  const deleteProfile = useAppStore((s) => s.deleteProfile);
  const loginNuvio = useAppStore((s) => s.loginNuvio);
  const registerNuvio = useAppStore((s) => s.registerNuvio);
  const logoutNuvio = useAppStore((s) => s.logoutNuvio);
  const pushToast = useAppStore((s) => s.pushToast);

  const [manageMode, setManageMode] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [nameInput, setNameInput] = useState('');
  const [avatarIdx, setAvatarIdx] = useState(0);

  // Edit Profile PIN controls
  const [newPinInput, setNewPinInput] = useState('');
  const [currentPinForEdit, setCurrentPinForEdit] = useState('');
  const [pinSaving, setPinSaving] = useState(false);

  // PIN Unlock Prompt Modal
  const [pinPromptProfile, setPinPromptProfile] = useState<UserProfile | null>(null);
  const [pinEntry, setPinEntry] = useState('');
  const [pinVerifying, setPinVerifying] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);
  const [forgotPinMode, setForgotPinMode] = useState(false);
  const [accountPasswordInput, setAccountPasswordInput] = useState('');

  // Nuvio Auth Modal
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showAdvancedServer, setShowAdvancedServer] = useState(false);
  const [backendUrl, setBackendUrl] = useState(OFFICIAL_NUVIO_SUPABASE_URL);
  const [anonKey, setAnonKey] = useState(OFFICIAL_NUVIO_SUPABASE_ANON_KEY);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const editingProfile = editingId
    ? profiles.find((p) => p.id === editingId) ?? null
    : null;

  const openCreateModal = () => {
    setEditingId(null);
    setNameInput('');
    setNewPinInput('');
    setCurrentPinForEdit('');
    setAvatarIdx(profiles.length % DEFAULT_AVATARS.length);
    setModalOpen(true);
  };

  const openEditModal = (id: string, currentName: string, currentEmoji: string) => {
    setEditingId(id);
    setNameInput(currentName);
    setNewPinInput('');
    setCurrentPinForEdit('');
    const foundIdx = DEFAULT_AVATARS.findIndex((a) => a.emoji === currentEmoji);
    setAvatarIdx(foundIdx >= 0 ? foundIdx : 0);
    setModalOpen(true);
  };

  const handleSelectProfileCard = (profile: UserProfile) => {
    if (manageMode) {
      openEditModal(profile.id, profile.name, profile.avatarEmoji);
      return;
    }

    if (profile.pinEnabled) {
      setPinPromptProfile(profile);
      setPinEntry('');
      setPinError(null);
      setForgotPinMode(false);
      setAccountPasswordInput('');
      return;
    }

    void selectProfile(profile.id).catch((err) => {
      pushToast(err instanceof Error ? err.message : 'Falha ao abrir perfil.', 'error');
    });
  };

  const submitPinUnlock = async (pinToCheck: string) => {
    if (!pinPromptProfile || pinToCheck.length !== 4 || pinVerifying) return;
    setPinVerifying(true);
    setPinError(null);
    try {
      await selectProfile(pinPromptProfile.id, pinToCheck);
      setPinPromptProfile(null);
      setPinEntry('');
    } catch (err) {
      setPinError(err instanceof Error ? err.message : 'PIN incorreto.');
      setPinEntry('');
    } finally {
      setPinVerifying(false);
    }
  };

  useEffect(() => {
    if (pinPromptProfile && !forgotPinMode && pinEntry.length === 4 && !pinVerifying) {
      void submitPinUnlock(pinEntry);
    }
  }, [pinEntry, pinPromptProfile, forgotPinMode]);

  const handleForgotPinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pinPromptProfile || !accountPasswordInput) return;
    setPinVerifying(true);
    setPinError(null);
    try {
      await unlockProfileWithAccountPassword(pinPromptProfile.id, accountPasswordInput);
      pushToast('PIN removido e perfil desbloqueado!', 'success');
      setPinPromptProfile(null);
      setAccountPasswordInput('');
    } catch (err) {
      setPinError(err instanceof Error ? err.message : 'Senha da conta incorreta.');
    } finally {
      setPinVerifying(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = nameInput.trim();
    if (!trimmed) return;
    const avatar = DEFAULT_AVATARS[avatarIdx];

    try {
      if (editingId) {
        await updateProfile(editingId, {
          name: trimmed,
          avatarColor: avatar.color,
          avatarEmoji: avatar.emoji,
        });
        pushToast('Perfil atualizado!', 'success');
      } else {
        const created = await createProfile(trimmed, avatarIdx);
        pushToast(`Perfil "${created.name}" criado!`, 'success');
      }
      setModalOpen(false);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Erro ao salvar perfil.', 'error');
    }
  };

  const handleUpdatePinFromModal = async () => {
    if (!editingProfile) return;
    if (!/^[0-9]{4}$/.test(newPinInput)) {
      pushToast('Digite um novo PIN de exatamente 4 dígitos.', 'error');
      return;
    }
    setPinSaving(true);
    try {
      await setProfilePin(
        editingProfile.id,
        newPinInput,
        editingProfile.pinEnabled ? currentPinForEdit : undefined,
      );
      setNewPinInput('');
      setCurrentPinForEdit('');
      pushToast('PIN de 4 dígitos salvo no perfil!', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Erro ao salvar PIN.', 'error');
    } finally {
      setPinSaving(false);
    }
  };

  const handleRemovePinFromModal = async () => {
    if (!editingProfile) return;
    setPinSaving(true);
    try {
      await removeProfilePin(editingProfile.id, currentPinForEdit || undefined);
      setNewPinInput('');
      setCurrentPinForEdit('');
      pushToast('PIN removido deste perfil.', 'info');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Erro ao remover PIN.', 'error');
    } finally {
      setPinSaving(false);
    }
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) return;
    setAuthLoading(true);
    setAuthError(null);
    try {
      if (authMode === 'login') {
        await loginNuvio(email, password, backendUrl, anonKey);
        pushToast('Conectado à conta Nuvio! Selecione seu perfil.', 'success');
        setAuthModalOpen(false);
        setPassword('');
      } else {
        const res = await registerNuvio(email, password, backendUrl, anonKey);
        if (res.requiresEmailConfirmation) {
          pushToast('Conta criada! Verifique seu e-mail para confirmar o cadastro.', 'info');
          setAuthMode('login');
        } else {
          pushToast('Conta Nuvio criada e conectada!', 'success');
          setAuthModalOpen(false);
        }
        setPassword('');
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Falha na autenticação Nuvio.');
    } finally {
      setAuthLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#09090B] flex flex-col items-center justify-center px-6 py-12 relative overflow-hidden">
      {/* Subtle OLED Ambient Glow */}
      <div className="pointer-events-none absolute -top-40 left-1/2 -translate-x-1/2 w-[620px] h-[360px] bg-violet-600/15 blur-[130px] rounded-full" />
      <div className="pointer-events-none absolute bottom-0 right-1/4 w-[400px] h-[280px] bg-cyan-500/10 blur-[120px] rounded-full" />

      <motion.div
        initial={{ opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        className="relative z-10 w-full max-w-4xl text-center"
      >
        {nuvioSession ? (
          <div className="inline-flex items-center gap-2.5 px-3.5 py-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-200 mb-6">
            <Cloud className="w-3.5 h-3.5 text-emerald-400" />
            <span>
              Nuvio Cloud: <strong>{nuvioSession.user.email}</strong>
            </span>
            <button
              type="button"
              onClick={() => void logoutNuvio()}
              className="ml-1 inline-flex items-center gap-1 text-zinc-300 hover:text-white underline"
            >
              <LogOut className="w-3 h-3" /> Sair
            </button>
          </div>
        ) : (
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/[0.04] border border-white/[0.08] text-xs text-zinc-300 mb-6">
            <Sparkles className="w-3.5 h-3.5 text-violet-400" />
            Nuvio Web — Modo Local ou Conta Nuvio Cloud
          </div>
        )}

        <h1 className="font-display text-3xl sm:text-4xl font-bold text-white tracking-tight">
          Quem está assistindo?
        </h1>
        <p className="text-zinc-400 text-sm mt-2">
          {nuvioSession
            ? 'Perfis sincronizados diretamente com a base oficial do Nuvio.'
            : 'Entre com sua conta Nuvio oficial para sincronizar perfis, addons e progresso, ou use perfis locais.'}
        </p>

        {cloudSyncing && (
          <div className="mt-4 inline-flex items-center gap-2 text-xs text-violet-300">
            <Loader2 className="w-4 h-4 animate-spin" /> Sincronizando dados com Nuvio Cloud...
          </div>
        )}

        <div className="mt-10 flex flex-wrap items-center justify-center gap-6">
          {profiles.map((profile) => (
            <div key={profile.id} className="group relative flex flex-col items-center">
              <button
                type="button"
                data-nav-item
                disabled={cloudSyncing}
                onClick={() => handleSelectProfileCard(profile)}
                className="nv-focusable relative w-28 h-28 sm:w-32 sm:h-32 rounded-3xl bg-[#121216] border border-white/10 p-1.5 transition-all duration-200 hover:scale-105 hover:border-violet-500/60 shadow-2xl disabled:opacity-60"
              >
                {profile.avatarUrl ? (
                  <img
                    src={profile.avatarUrl}
                    alt={profile.name}
                    className="w-full h-full rounded-2xl object-cover"
                  />
                ) : (
                  <div
                    className={`w-full h-full rounded-2xl ${
                      profile.avatarHex ? '' : `bg-gradient-to-br ${profile.avatarColor}`
                    } flex items-center justify-center text-4xl sm:text-5xl shadow-inner`}
                    style={
                      profile.avatarHex
                        ? {
                            background: `linear-gradient(135deg, ${profile.avatarHex}, #09090B)`,
                          }
                        : undefined
                    }
                  >
                    {profile.avatarEmoji}
                  </div>
                )}

                {profile.pinEnabled && (
                  <span
                    title="Perfil protegido por PIN"
                    className="absolute -bottom-1.5 -right-1.5 w-8 h-8 rounded-full bg-[#121216] border border-amber-500/45 flex items-center justify-center shadow-lg"
                  >
                    <Lock className="w-4 h-4 text-amber-400" />
                  </span>
                )}

                {manageMode && (
                  <div className="absolute inset-0 rounded-3xl bg-black/60 flex items-center justify-center">
                    <Pencil className="w-6 h-6 text-white" />
                  </div>
                )}
              </button>

              <span className="mt-3 text-sm font-medium text-zinc-200 group-hover:text-white flex items-center gap-1.5">
                {profile.name}
              </span>

              {manageMode && profiles.length > 1 && profile.cloudProfileIndex !== 1 && (
                <button
                  type="button"
                  onClick={() => void deleteProfile(profile.id)}
                  className="mt-1.5 inline-flex items-center gap-1 text-xs text-rose-400 hover:text-rose-300"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Excluir
                </button>
              )}
            </div>
          ))}

          {/* Add Profile Button */}
          {(!nuvioSession || profiles.length < 6) && (
            <div className="flex flex-col items-center">
              <button
                type="button"
                data-nav-item
                onClick={openCreateModal}
                className="nv-focusable w-28 h-28 sm:w-32 sm:h-32 rounded-3xl bg-[#121216]/70 border border-dashed border-white/20 hover:border-violet-400/70 hover:bg-white/[0.04] flex items-center justify-center transition-all hover:scale-105"
              >
                <Plus className="w-9 h-9 text-zinc-400" />
              </button>
              <span className="mt-3 text-sm font-medium text-zinc-400">Adicionar</span>
            </div>
          )}
        </div>

        <div className="mt-10 flex flex-wrap items-center justify-center gap-3">
          {!nuvioSession && (
            <button
              type="button"
              onClick={() => {
                setAuthError(null);
                setAuthModalOpen(true);
              }}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 text-white shadow-lg shadow-violet-600/25 transition-all"
            >
              <LogIn className="w-4 h-4" />
              Entrar com Conta Nuvio
            </button>
          )}

          <button
            type="button"
            onClick={() => setManageMode((v) => !v)}
            className="px-5 py-2.5 rounded-xl text-sm font-medium bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-zinc-200 transition-colors"
          >
            {manageMode ? 'Concluir edição' : 'Gerenciar perfis'}
          </button>
        </div>
      </motion.div>

      {/* PIN Unlock Modal */}
      <Modal
        open={Boolean(pinPromptProfile)}
        onClose={() => {
          setPinPromptProfile(null);
          setPinEntry('');
          setPinError(null);
        }}
        title={`Desbloquear "${pinPromptProfile?.name ?? 'Perfil'}"`}
        maxWidthClass="max-w-sm"
      >
        {pinPromptProfile && !forgotPinMode ? (
          <div className="space-y-5 text-center">
            <div className="flex flex-col items-center gap-2">
              <div className="w-12 h-12 rounded-2xl bg-amber-500/15 border border-amber-500/35 flex items-center justify-center">
                <Lock className="w-6 h-6 text-amber-400" />
              </div>
              <p className="text-xs text-zinc-400">
                Digite o PIN de 4 dígitos para acessar este perfil.
              </p>
            </div>

            {pinError && (
              <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/35 text-xs text-rose-200">
                {pinError}
              </div>
            )}

            {/* 4-digit visual slots + hidden/accessible numeric input */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void submitPinUnlock(pinEntry);
              }}
              className="space-y-4"
            >
              <input
                type="password"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={4}
                autoFocus
                value={pinEntry}
                disabled={pinVerifying}
                onChange={(e) => setPinEntry(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder="••••"
                className="w-44 mx-auto block text-center tracking-[0.65em] text-2xl font-bold px-4 py-3 rounded-2xl bg-[#09090B] border border-white/15 text-white focus:outline-none focus:border-violet-500"
              />

              {/* Numeric Keypad */}
              <div className="grid grid-cols-3 gap-2 max-w-[240px] mx-auto">
                {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
                  <button
                    key={digit}
                    type="button"
                    disabled={pinVerifying}
                    onClick={() =>
                      setPinEntry((prev) => (prev.length < 4 ? prev + digit : prev))
                    }
                    className="py-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-white font-semibold text-base transition-colors"
                  >
                    {digit}
                  </button>
                ))}
                <button
                  type="button"
                  disabled={pinVerifying}
                  onClick={() => setPinEntry('')}
                  className="py-2.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.1] text-zinc-400 text-xs font-medium"
                >
                  Limpar
                </button>
                <button
                  type="button"
                  disabled={pinVerifying}
                  onClick={() =>
                    setPinEntry((prev) => (prev.length < 4 ? prev + '0' : prev))
                  }
                  className="py-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-white font-semibold text-base"
                >
                  0
                </button>
                <button
                  type="button"
                  disabled={pinVerifying}
                  onClick={() => setPinEntry((prev) => prev.slice(0, -1))}
                  className="py-2.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.1] text-zinc-300 flex items-center justify-center"
                  aria-label="Apagar dígito"
                >
                  <Delete className="w-4 h-4" />
                </button>
              </div>

              <button
                type="submit"
                disabled={pinEntry.length !== 4 || pinVerifying}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white text-sm font-semibold"
              >
                {pinVerifying ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Unlock className="w-4 h-4" />
                )}
                Desbloquear
              </button>
            </form>

            {nuvioSession && pinPromptProfile.cloudProfileIndex && (
              <button
                type="button"
                onClick={() => {
                  setForgotPinMode(true);
                  setPinError(null);
                }}
                className="text-xs text-zinc-400 hover:text-violet-300 underline"
              >
                Esqueci o PIN (desbloquear com senha da conta)
              </button>
            )}
          </div>
        ) : pinPromptProfile && forgotPinMode ? (
          <form onSubmit={handleForgotPinSubmit} className="space-y-4">
            <p className="text-xs text-zinc-400 leading-relaxed">
              Informe a senha da sua conta Nuvio (<strong className="text-zinc-200">{nuvioSession?.user.email}</strong>) para remover o PIN deste perfil e entrar.
            </p>
            {pinError && (
              <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/35 text-xs text-rose-200">
                {pinError}
              </div>
            )}
            <input
              type="password"
              value={accountPasswordInput}
              onChange={(e) => setAccountPasswordInput(e.target.value)}
              placeholder="Senha da conta Nuvio"
              autoFocus
              required
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#09090B] border border-white/10 text-sm text-white focus:outline-none focus:border-violet-500"
            />
            <div className="flex justify-between items-center pt-1">
              <button
                type="button"
                onClick={() => {
                  setForgotPinMode(false);
                  setPinError(null);
                }}
                className="text-xs text-zinc-400 hover:text-white"
              >
                Voltar para PIN
              </button>
              <button
                type="submit"
                disabled={pinVerifying}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold"
              >
                {pinVerifying && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Remover PIN e Entrar
              </button>
            </div>
          </form>
        ) : null}
      </Modal>

      {/* Create / Edit Profile Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingId ? 'Editar Perfil' : 'Novo Perfil'}
      >
        <form onSubmit={handleSave} className="space-y-5">
          <div>
            <label className="block text-xs font-medium text-zinc-400 mb-2">Nome do perfil</label>
            <input
              type="text"
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              placeholder="Ex: Thiago, Sala, Kids..."
              maxLength={24}
              autoFocus
              required
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#09090B] border border-white/10 text-white text-sm focus:outline-none focus:border-violet-500"
            />
          </div>

          {!nuvioSession && (
            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-2">Avatar</label>
              <div className="grid grid-cols-6 gap-2.5">
                {DEFAULT_AVATARS.map((av, idx) => (
                  <button
                    key={av.emoji}
                    type="button"
                    onClick={() => setAvatarIdx(idx)}
                    className={`relative aspect-square rounded-xl bg-gradient-to-br ${av.color} flex items-center justify-center text-2xl transition-transform ${
                      avatarIdx === idx ? 'ring-2 ring-white scale-105' : 'opacity-70 hover:opacity-100'
                    }`}
                  >
                    {av.emoji}
                    {avatarIdx === idx && (
                      <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-violet-500 flex items-center justify-center">
                        <Check className="w-2.5 h-2.5 text-white" />
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}

          {editingProfile && (
            <div className="p-3.5 rounded-xl bg-[#09090B] border border-white/10 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-zinc-200 flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5 text-amber-400" />
                  PIN de Bloqueio (4 dígitos)
                </span>
                <span className="text-[11px] text-zinc-400">
                  {editingProfile.pinEnabled ? 'Ativo' : 'Desativado'}
                </span>
              </div>

              {editingProfile.pinEnabled && (
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  value={currentPinForEdit}
                  onChange={(e) =>
                    setCurrentPinForEdit(e.target.value.replace(/\D/g, '').slice(0, 4))
                  }
                  placeholder="PIN atual (4 dígitos)"
                  className="w-full px-3 py-2 rounded-lg bg-[#121216] border border-white/10 text-xs text-white"
                />
              )}

              <div className="flex gap-2">
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  value={newPinInput}
                  onChange={(e) =>
                    setNewPinInput(e.target.value.replace(/\D/g, '').slice(0, 4))
                  }
                  placeholder="Novo PIN (4 dígitos)"
                  className="flex-1 px-3 py-2 rounded-lg bg-[#121216] border border-white/10 text-xs text-white"
                />
                <button
                  type="button"
                  disabled={pinSaving || newPinInput.length !== 4}
                  onClick={() => void handleUpdatePinFromModal()}
                  className="px-3 py-2 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 disabled:opacity-40 border border-amber-500/35 text-xs font-semibold text-amber-200"
                >
                  {editingProfile.pinEnabled ? 'Alterar PIN' : 'Definir PIN'}
                </button>
                {editingProfile.pinEnabled && (
                  <button
                    type="button"
                    disabled={pinSaving}
                    onClick={() => void handleRemovePinFromModal()}
                    className="px-3 py-2 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-xs font-semibold text-rose-300"
                  >
                    Remover
                  </button>
                )}
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 rounded-xl text-sm text-zinc-300 hover:bg-white/[0.06]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl text-sm font-semibold bg-violet-600 hover:bg-violet-500 text-white transition-colors"
            >
              Salvar
            </button>
          </div>
        </form>
      </Modal>

      {/* Nuvio Cloud Login / Signup Modal */}
      <Modal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        title={authMode === 'login' ? 'Entrar com Conta Nuvio' : 'Criar Conta Nuvio'}
      >
        <form onSubmit={handleAuthSubmit} className="space-y-4">
          <div className="flex p-1 rounded-xl bg-[#09090B] border border-white/10">
            <button
              type="button"
              onClick={() => {
                setAuthMode('login');
                setAuthError(null);
              }}
              className={`flex-1 py-2 rounded-lg text-xs font-semibold transition-colors ${
                authMode === 'login' ? 'bg-violet-600 text-white' : 'text-zinc-400 hover:text-white'
              }`}
            >
              Já tenho conta
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthMode('signup');
                setAuthError(null);
              }}
              className={`flex-1 py-2 rounded-lg text-xs font-semibold transition-colors ${
                authMode === 'signup' ? 'bg-violet-600 text-white' : 'text-zinc-400 hover:text-white'
              }`}
            >
              Criar conta
            </button>
          </div>

          <p className="text-xs text-zinc-400 leading-relaxed">
            Conecte-se diretamente à base de usuários do <strong>Nuvio</strong> (<code className="text-zinc-300">api.nuvio.tv</code>) para importar e sincronizar seus perfis, addons, favoritos e progresso.
          </p>

          {authError && (
            <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/35 text-xs text-rose-200">
              {authError}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-zinc-400 mb-1.5">E-mail</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="seu@email.com"
              autoFocus
              required
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#09090B] border border-white/10 text-sm text-white focus:outline-none focus:border-violet-500"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-400 mb-1.5">Senha</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              required
              minLength={6}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#09090B] border border-white/10 text-sm text-white focus:outline-none focus:border-violet-500"
            />
          </div>

          {/* Optional Self-Host Backend Toggle */}
          <div className="pt-1">
            <button
              type="button"
              onClick={() => setShowAdvancedServer((v) => !v)}
              className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-zinc-200"
            >
              {showAdvancedServer ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              Servidor customizado / Self-Host (opcional)
            </button>

            {showAdvancedServer && (
              <div className="mt-3 space-y-3 p-3 rounded-xl bg-[#09090B] border border-white/10">
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">Nuvio Supabase URL</label>
                  <input
                    type="url"
                    value={backendUrl}
                    onChange={(e) => setBackendUrl(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-[#121216] border border-white/10 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">Supabase Anon Key</label>
                  <input
                    type="text"
                    value={anonKey}
                    onChange={(e) => setAnonKey(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-[#121216] border border-white/10 text-xs text-white font-mono"
                  />
                </div>
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setAuthModalOpen(false)}
              className="px-4 py-2 rounded-xl text-sm text-zinc-300 hover:bg-white/[0.06]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={authLoading}
              className="inline-flex items-center gap-2 px-5 py-2 rounded-xl text-sm font-semibold bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white transition-colors"
            >
              {authLoading && <Loader2 className="w-4 h-4 animate-spin" />}
              {authMode === 'login' ? 'Entrar' : 'Cadastrar'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
