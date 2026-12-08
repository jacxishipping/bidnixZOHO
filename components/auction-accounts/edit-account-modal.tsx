'use client';

import { FormEvent, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Loader2, X } from 'lucide-react';
import { usePatch } from '@/hooks/useApi';

type EditableAuctionAccount = {
  id: string;
  platform?: string | null;
  email?: string | null;
  status?: string | null;
};

type EditAccountUpdatePayload = {
  platform: string;
  email: string;
  status: string;
  password?: string;
};

type EditAccountModalProps = {
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;
  account: EditableAuctionAccount | null;
};

type EditAccountModalContentProps = Omit<EditAccountModalProps, 'open' | 'account'> & {
  account: EditableAuctionAccount;
};

function EditAccountModalContent({ onClose, onSuccess, account }: EditAccountModalContentProps) {
  const [platform, setPlatform] = useState(account.platform || 'copart');
  const [email, setEmail] = useState(account.email || '');
  const [password, setPassword] = useState('');
  const [status, setStatus] = useState(account.status || 'active');

  const { execute, loading, error } = usePatch<unknown, EditAccountUpdatePayload>(
    `/auction-accounts/${account.id}`,
  );

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();

    try {
      const payload: EditAccountUpdatePayload = {
        platform,
        email,
        status,
      };

      if (password) {
        payload.password = password;
      }

      await execute(payload);
      onSuccess();
      onClose();
    } catch {
      // Error handled by hook
    }
  };

  return (
    <div
      className="bg-background/80 fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="border-border bg-card relative w-full max-w-md rounded-xl border shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="border-border bg-background/95 sticky top-0 z-10 flex items-center justify-between border-b p-5 backdrop-blur">
          <h2 className="text-xl font-bold tracking-tight">Edit Auction Account</h2>
          <Button
            variant="ghost"
            size="icon"
            onClick={onClose}
            className="opacity-70 hover:opacity-100"
          >
            <X size={20} />
          </Button>
        </div>

        <div className="p-6">
          <form onSubmit={handleSubmit} className="space-y-5">
            {error && (
              <div className="bg-danger/10 border-danger/30 text-danger rounded border p-3 text-sm">
                {error}
              </div>
            )}

            <div className="space-y-2">
              <label className="text-sm font-medium">Platform</label>
              <div className="border-border bg-background flex rounded border p-1">
                <button
                  type="button"
                  className={`flex-1 rounded py-1.5 text-sm transition-colors ${platform === 'copart' ? 'border-border bg-card text-gold border font-semibold shadow-sm' : 'text-textSecondary hover:text-textPrimary'}`}
                  onClick={() => setPlatform('copart')}
                >
                  Copart
                </button>
                <button
                  type="button"
                  className={`flex-1 rounded py-1.5 text-sm transition-colors ${platform === 'iaai' ? 'border-border bg-card text-gold border font-semibold shadow-sm' : 'text-textSecondary hover:text-textPrimary'}`}
                  onClick={() => setPlatform('iaai')}
                >
                  IAAI
                </button>
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium">Status</label>
              <select
                required
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                className="border-border bg-background focus:border-gold focus:ring-gold w-full rounded border p-2.5 text-sm outline-none focus:ring-1"
              >
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
                <option value="suspended">Suspended</option>
              </select>
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium">Login Email</label>
              <input
                required
                type="email"
                placeholder="buyer@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="border-border bg-background focus:border-gold focus:ring-gold w-full rounded border p-2.5 text-sm outline-none focus:ring-1"
              />
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium">Update Password (Optional)</label>
              <input
                type="password"
                placeholder="Leave blank to keep unchanged"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="border-border bg-background focus:border-gold focus:ring-gold w-full rounded border p-2.5 text-sm outline-none focus:ring-1"
              />
            </div>

            <div className="pt-4">
              <Button type="submit" className="w-full" disabled={loading}>
                {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                {loading ? 'Saving...' : 'Save Changes'}
              </Button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}

export function EditAccountModal({ open, onClose, onSuccess, account }: EditAccountModalProps) {
  if (!open || !account) return null;

  return (
    <EditAccountModalContent
      key={account.id}
      onClose={onClose}
      onSuccess={onSuccess}
      account={account}
    />
  );
}
