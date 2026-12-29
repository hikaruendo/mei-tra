import { useCallback } from 'react';
import { useTranslations } from 'next-intl';
import { serverErrorTranslation } from '@meitra/game-client/server-errors';

/** Turns a message the server sent in English into the viewer's language, when this app knows it. */
export function useServerErrorText(): (message: string) => string {
  const t = useTranslations('serverErrors');

  return useCallback(
    (message) => {
      const translation = serverErrorTranslation(message);
      if (!translation) return message;
      return t(translation.key as 'internalServerError', translation.params);
    },
    [t],
  );
}
