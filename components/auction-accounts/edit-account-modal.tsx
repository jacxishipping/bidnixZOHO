'use client';

import { FormEvent, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Loader2, X } from 'lucide-react';
import { usePatch } from '@/hooks/useApi';

type EditAccountModalProps = {
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;
  account: any;
};

type EditAccountModalContentProps = Omit<EditAccountModalProps, 'open'> & {
  account: any;
};

function EditAccountModalContent({ onClose, onSuccess, account }: EditAccountModalContentProps) {
  const [platform, setPlatform] = useState(account.platform || 'copart');
  const [email, setEmail] = useState(account.email || '');
  const [password, setPassword] = useState('');
  const [status, setStatus] = useState(account.status || 'active');

  const { execute, loading, error } = usePatch<any>(`/auction-accounts/${account.id}`);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();

    try {
      const payload: any = {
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
    } catch (err) {
      // Error handled by hook
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm" onClick={onClose}>
      <div 
        className="w-full max-w-md rounded-xl border border-border bg-card shadow-2xl relative" 
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 bg-background/95 backdrop-blur z-10 p-5 border-b border-border flex justify-between items-center">
          <h2 className="text-xl font-bold tracking-tight">Edit Auction Account</h2>
          <Button variant="ghost" size="icon" onClick={onClose} className="opacity-70 hover:opacity-100">
            <X size={20} />
          </Button>
        </div>

        <div className="p-6">
          <form onSubmit={handleSubmit} className="space-y-5">
            {error && (
              <div className="p-3 rounded bg-danger/10 border border-danger/30 text-danger text-sm">
                {error}
              </div>
            )}

            <div className="space-y-2">
              <label className="text-sm font-medium">Platform</label>
              <div className="flex bg-background border border-border rounded p-1">
                <button
                  type="button"
                  className={`flex-1 text-sm py-1.5 rounded transition-colors ${platform === 'copart' ? 'bg-card text-gold shadow-sm font-semibold border border-border' : 'text-textSecondary hover:text-textPrimary'}`}
                  onClick={() => setPlatform('copart')}
                >
                  Copart
                </button>
                <button
                  type="button"
                  className={`flex-1 text-sm py-1.5 rounded transition-colors ${platform === 'iaai' ? 'bg-card text-gold shadow-sm font-semibold border border-border' : 'text-textSecondary hover:text-textPrimary'}`}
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
                onChange={e => setStatus(e.target.value)}
                className="w-full rounded border border-border bg-background p-2.5 text-sm outline-none focus:border-gold focus:ring-1 focus:ring-gold"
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
                onChange={e => setEmail(e.target.value)}
                className="w-full rounded border border-border bg-background p-2.5 text-sm outline-none focus:border-gold focus:ring-1 focus:ring-gold"
              />
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium">Update Password (Optional)</label>
              <input
                type="password"
                placeholder="Leave blank to keep unchanged"
                value={password}
                onChange={e => setPassword(e.target.value)}
                className="w-full rounded border border-border bg-background p-2.5 text-sm outline-none focus:border-gold focus:ring-1 focus:ring-gold"
              />
            </div>

            <div className="pt-4">
              <Button type="submit" className="w-full" disabled={loading}>
                {loading ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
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

  return <EditAccountModalContent key={account.id} onClose={onClose} onSuccess={onSuccess} account={account} />;
}