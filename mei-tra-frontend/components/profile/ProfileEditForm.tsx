'use client';

import { defaultPointsToWin, parsePointsToWinInput } from '@meitra/game-client/room-preferences';
import { useState, useRef, useCallback, useEffect } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { UserProfile, UserPreferences } from '@/types/user.types';
import { getExistingSocket } from '@/app/socket';
import { useTranslations } from 'next-intl';
import {
  updateUserProfileViaApi,
  uploadUserAvatarViaApi,
} from '@/lib/api/user-profile';
import {
  optimizeImage,
  validateImageFile,
  cleanupPreviewUrl,
  formatFileSize
} from '@/lib/utils/imageOptimizer';
import { clearPlayerProfileCache } from '@/lib/utils/profileUtils';
import { normalizeUserPreferences } from '@/lib/preferences';
import { HandSortPicker } from './HandSortPicker';
import { CardDesignPicker } from './CardDesignPicker';
import styles from './ProfileEditForm.module.scss';

interface ProfileEditFormProps {
  profile: UserProfile;
  onSave: (updatedProfile: UserProfile) => void;
  onCancel: () => void;
  focusGameLogLearning?: boolean;
}

interface FormData {
  displayName: string;
  preferences: UserPreferences;
}

export function ProfileEditForm({ profile, onSave, onCancel, focusGameLogLearning = false }: ProfileEditFormProps) {
  const { user, refreshUserProfile, getAccessToken } = useAuth();
  // Guest uploads would outlive the account on a public bucket; see
  // 20260819000000_block_guest_avatar_upload.sql for the matching RLS rule.
  const isGuest = Boolean(user?.isAnonymous);
  const t = useTranslations('profile');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const gameLogLearningRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!focusGameLogLearning) return;
    gameLogLearningRef.current?.scrollIntoView({ block: 'center' });
    gameLogLearningRef.current?.focus({ preventScroll: true });
  }, [focusGameLogLearning]);

  const [formData, setFormData] = useState<FormData>({
    displayName: profile.displayName,
    preferences: normalizeUserPreferences(profile.preferences),
  });

  const [defaultPointsInput, setDefaultPointsInput] = useState(String(defaultPointsToWin(profile.preferences.defaultPointsToWin)));

  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState<{
    original?: number;
    optimized?: number;
    message?: string;
  }>({});

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value, type, checked } = e.target;

    if (name.startsWith('preferences.')) {
      const prefKey = name.split('.')[1] as keyof UserPreferences;
      setFormData(prev => ({
        ...prev,
        preferences: {
          ...prev.preferences,
          [prefKey]: type === 'checkbox' ? checked : value,
        },
      }));
    } else {
      setFormData(prev => ({ ...prev, [name]: value }));
    }
  };

  const handleAvatarSelect = useCallback(async (file: File) => {
    setError(null);
    setIsUploading(true);
    setUploadProgress({ message: t('imageProcessing') });

    try {
      // バリデーション
      const validation = validateImageFile(file);
      if (!validation.isValid) {
        setError(validation.error || t('invalidFile'));
        return;
      }

      setUploadProgress({
        original: file.size,
        message: t('optimizing')
      });

      // 画像を最適化
      const optimized = await optimizeImage(file);

      setUploadProgress({
        original: optimized.originalSize,
        optimized: optimized.optimizedSize,
        message: t('optimized'),
      });

      // 前のプレビューをクリーンアップ
      if (avatarPreview) {
        cleanupPreviewUrl(avatarPreview);
      }

      setAvatarFile(optimized.file);
      setAvatarPreview(optimized.preview);
    } catch (error) {
      setError(error instanceof Error ? error.message : t('imageProcessingFailed'));
    } finally {
      setIsUploading(false);
    }
  }, [avatarPreview, t]);

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      handleAvatarSelect(file);
    }
  };

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    const file = e.dataTransfer.files[0];
    if (file) {
      handleAvatarSelect(file);
    }
  }, [handleAvatarSelect]);

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };

  const uploadAvatar = async (): Promise<string | null> => {
    if (!avatarFile || !user) return null;
    const accessToken = await getAccessToken();

    if (!accessToken) {
      throw new Error(t('userNotFound'));
    }

    const formData = new FormData();
    formData.append('avatar', avatarFile);

    return uploadUserAvatarViaApi(user.id, accessToken, formData);
  };

  const updateProfile = async (): Promise<UserProfile> => {
    if (!user) throw new Error(t('userNotFound'));
    const accessToken = await getAccessToken();

    if (!accessToken) {
      throw new Error(t('userNotFound'));
    }

    return updateUserProfileViaApi(user.id, accessToken, {
      // username is auto-assigned by the DB and no longer user-editable; send the
      // existing value unchanged so the update never clears it.
      username: profile.username,
      displayName: formData.displayName,
      preferences: {
        ...formData.preferences,
        // この画面に無い項目。編集中に右上のボタンで変えた値を、開いたときの値で戻さない。
        theme: undefined,
        fontSize: undefined,
        defaultPointsToWin: isGuest ? undefined : parsePointsToWinInput(defaultPointsInput) ?? undefined,
      },
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsSaving(true);

    try {
      // バリデーション
      if (!formData.displayName.trim()) {
        setError(t('enterDisplayName'));
        return;
      }

      if (!isGuest && parsePointsToWinInput(defaultPointsInput) === null) {
        setError(t('invalidVictoryPoints'));
        return;
      }

      // アバター画像をアップロード（あれば）
      if (avatarFile) {
        await uploadAvatar();
      }

      // プロフィールを更新
      const updatedProfile = await updateProfile();
      clearPlayerProfileCache(updatedProfile.id);
      onSave(updatedProfile);

      // Refresh user profile in AuthContext to update avatar in header
      await refreshUserProfile();

      const socket = getExistingSocket();
      const token = await getAccessToken();

      if (socket?.connected && token) {
        socket.emit('update-auth', { token });
        socket.emit('profile-updated');
      }
    } catch (error) {
      setError(error instanceof Error ? error.message : t('saveFailed'));
    } finally {
      setIsSaving(false);
    }
  };

  const currentAvatarUrl = avatarPreview || profile.avatarUrl;

  const handleCancel = () => {
    onCancel();
  };

  return (
    <form onSubmit={handleSubmit} className={styles.form}>
      <div className={styles.formSection}>
        <h3 className={styles.sectionTitle}>{t('profileImage')}</h3>

        <div className={styles.avatarSection}>
          <div className={styles.avatarContainer}>
            {currentAvatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={currentAvatarUrl}
                alt={t('profileImage')}
                className={styles.avatarImage}
              />
            ) : (
              <div className={styles.avatarPlaceholder}>
                <span className={styles.avatarText}>
                  {formData.displayName?.charAt(0).toUpperCase() || '?'}
                </span>
              </div>
            )}
            {isUploading && (
              <div className={styles.uploadingOverlay}>
                <div className={styles.spinner}></div>
              </div>
            )}
          </div>

          {isGuest ? (
            <p className={styles.avatarGuestNote}>{t('avatarGuestBlocked')}</p>
          ) : (
            <div className={styles.avatarControls}>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isUploading || isSaving}
                className={styles.uploadButton}
              >
                {isUploading ? t('processing') : t('selectImage')}
              </button>

              <div
                className={styles.dropZone}
                onDrop={handleDrop}
                onDragOver={handleDragOver}
              >
                <p>{t('dragDrop')}</p>
                <small>JPEG, PNG, WebP (最大2MB)</small>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/jpg,image/png,image/webp"
                onChange={handleFileInputChange}
                className={styles.hiddenInput}
              />
            </div>
          )}

          {uploadProgress.original && (
            <div className={styles.uploadProgress}>
              <p>{uploadProgress.message}</p>
              {uploadProgress.optimized && (
                <p className={styles.sizeInfo}>
                  {formatFileSize(uploadProgress.original)} → {formatFileSize(uploadProgress.optimized)}
                </p>
              )}
            </div>
          )}
        </div>
      </div>

      <div className={styles.formSection}>
        <h3 className={styles.sectionTitle}>{t('basicInfo')}</h3>

        <div className={styles.inputGroup}>
          <label htmlFor="displayName" className={styles.label}>
            {t('displayName')}
          </label>
          <input
            type="text"
            id="displayName"
            name="displayName"
            value={formData.displayName}
            onChange={handleInputChange}
            disabled={isSaving}
            className={styles.input}
            required
          />
        </div>

      </div>

      <div className={styles.formSection}>
        <h3 className={styles.sectionTitle}>{t('settings')}</h3>
        {!isGuest ? (
          <div className={styles.inputGroup}>
            <label htmlFor="defaultVictoryPoints" className={styles.label}>{t('defaultVictoryPoints')}</label>
            <input id="defaultVictoryPoints" type="text" inputMode="numeric" value={defaultPointsInput}
              disabled={isSaving} onChange={(event) => setDefaultPointsInput(event.target.value)} className={styles.input}
              aria-describedby="defaultVictoryPointsHint" />
            <p id="defaultVictoryPointsHint">{t('defaultVictoryPointsHint')}</p>
          </div>
        ) : null}


        <div className={styles.checkboxGroup}>
          <label className={styles.checkboxLabel}>
            <input
              type="checkbox"
              name="preferences.sound"
              checked={formData.preferences.sound}
              onChange={handleInputChange}
              disabled={isSaving}
              className={styles.checkbox}
            />
            <span className={styles.checkboxText}>{t('soundEffects')}</span>
          </label>
        </div>

        <div className={styles.checkboxGroup}>
          <label className={styles.checkboxLabel}>
            <input
              type="checkbox"
              name="preferences.startPlayerAnimation"
              checked={formData.preferences.startPlayerAnimation}
              onChange={handleInputChange}
              disabled={isSaving}
              className={styles.checkbox}
            />
            <span className={styles.checkboxText}>{t('startPlayerAnimation')}</span>
          </label>
        </div>
      </div>

      <div className={styles.formSection}>
        <label className={styles.checkboxLabel}>
          <input ref={gameLogLearningRef} type="checkbox" name="preferences.gameLogLearningEnabled"
            checked={formData.preferences.gameLogLearningEnabled !== false}
            onChange={handleInputChange} disabled={isSaving} className={styles.checkbox} />
          <span className={styles.checkboxText}>{t('gameLogLearning')}</span>
        </label>
        <p>{t('gameLogLearningHint')}</p>
      </div>

      <div className={styles.formSection}>
        <CardDesignPicker
          value={formData.preferences.cardDesign ?? 'standard'}
          disabled={isSaving}
          onChange={(cardDesign) => setFormData(prev => ({
            ...prev,
            preferences: { ...prev.preferences, cardDesign },
          }))}
        />
      </div>

      <div className={styles.formSection}>
        <HandSortPicker
          value={formData.preferences.handSortDirection ?? 'strong-right'}
          disabled={isSaving}
          onChange={(handSortDirection) => setFormData(prev => ({
            ...prev,
            preferences: { ...prev.preferences, handSortDirection },
          }))}
        />
      </div>

      {error && (
        <div className={styles.error}>
          {error}
        </div>
      )}

      <div className={styles.actions}>
        <button
          type="button"
          onClick={handleCancel}
          disabled={isSaving}
          className={styles.cancelButton}
        >
          {t('cancel')}
        </button>
        <button
          type="submit"
          disabled={isSaving || isUploading}
          className={styles.saveButton}
        >
          {isSaving ? t('saving') : t('save')}
        </button>
      </div>
    </form>
  );
}
