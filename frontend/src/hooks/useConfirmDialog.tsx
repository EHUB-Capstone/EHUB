import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import type { ButtonVariant } from '../components/ui/Button';

export interface ConfirmOptions {
  description: string;
  /** Defaults to a generic "Please confirm" heading. */
  title?: string;
  /** Defaults to "Delete" for the danger variant and "Confirm" otherwise. */
  confirmText?: string;
  cancelText?: string;
  /** Defaults to `danger`. Use `primary` for actions that are not destructive. */
  variant?: ButtonVariant;
}

export interface ReasonOptions extends ConfirmOptions {
  reasonLabel?: string;
  defaultReason?: string;
}

interface PendingDialog extends ReasonOptions {
  withReason: boolean;
  resolve: (value: boolean | string | null) => void;
}

/**
 * Replaces `window.confirm` / `window.prompt` with the shared ConfirmDialog.
 * Render the returned `confirmDialog` once in the component's JSX, then `await confirm(...)`.
 */
export function useConfirmDialog() {
  const { t } = useTranslation('common');
  const [pending, setPending] = useState<PendingDialog | null>(null);
  const [reason, setReason] = useState('');
  const pendingRef = useRef<PendingDialog | null>(null);
  pendingRef.current = pending;

  // Settle an unanswered dialog if the owner unmounts, so no caller waits forever.
  useEffect(() => () => pendingRef.current?.resolve(pendingRef.current.withReason ? null : false), []);

  const open = useCallback((options: ReasonOptions, withReason: boolean) =>
    new Promise<boolean | string | null>((resolve) => {
      pendingRef.current?.resolve(pendingRef.current.withReason ? null : false);
      setReason(options.defaultReason ?? '');
      setPending({ ...options, withReason, resolve });
    }), []);

  const confirm = useCallback((options: ConfirmOptions) => open(options, false) as Promise<boolean>, [open]);
  const promptReason = useCallback((options: ReasonOptions) => open(options, true) as Promise<string | null>, [open]);

  const settle = (accepted: boolean) => {
    if (!pending) return;
    pending.resolve(pending.withReason ? (accepted ? reason.trim() : null) : accepted);
    setPending(null);
  };

  const variant = pending?.variant ?? 'danger';
  const confirmDialog: ReactElement = (
    <ConfirmDialog
      isOpen={pending !== null}
      onClose={() => settle(false)}
      onConfirm={() => settle(true)}
      title={pending?.title ?? t('dialog.confirmTitle')}
      description={pending?.description ?? ''}
      confirmText={pending?.confirmText ?? (variant === 'danger' ? t('actions.delete') : t('actions.confirm'))}
      cancelText={pending?.cancelText}
      confirmVariant={variant}
      {...(pending?.withReason ? {
        reason,
        onReasonChange: setReason,
        reasonLabel: pending.reasonLabel,
        reasonRequired: true,
      } : {})}
    />
  );

  return { confirm, promptReason, confirmDialog };
}
